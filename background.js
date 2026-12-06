/**
 * TabTidy MV3 service worker (Chrome & Edge compatible).
 */
if (typeof importScripts === 'function' && (!globalThis.TabTidyClassifier || !globalThis.TabTidyStorage)) {
  importScripts('classifier.js', 'storage.js');
}

(function (root) {
  'use strict';

  const C = root.TabTidyClassifier;
  const S = root.TabTidyStorage;

  // Ephemeral guard so TabTidy never learns from its own grouping/ungrouping calls.
  const selfMovingTabs = new Map();
  let isSelfActionActive = 0;

  // Serialized async queue for tracking state updates so rapid events never race.
  let trackingQueue = Promise.resolve();
  function withTrackingLock(fn) {
    const next = trackingQueue.then(fn, fn);
    trackingQueue = next.catch(() => {});
    return next;
  }

  function markSelfMove(tabIds, expectedGroupId) {
    const expiresAt = Date.now() + 8000;
    for (const tabId of tabIds) {
      selfMovingTabs.set(tabId, { expectedGroupId, expiresAt });
    }
  }

  function consumeSelfMove(tabId, newGroupId) {
    const entry = selfMovingTabs.get(tabId);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      selfMovingTabs.delete(tabId);
      return false;
    }
    if (entry.expectedGroupId === null || entry.expectedGroupId === newGroupId) {
      selfMovingTabs.delete(tabId);
      return true;
    }
    // Tab moved to a different group than TabTidy placed it in -> treat as user drag.
    selfMovingTabs.delete(tabId);
    return false;
  }

  function isTabGroupsAvailable() {
    return Boolean(
      typeof chrome !== 'undefined' &&
      chrome.tabGroups &&
      typeof chrome.tabs.group === 'function' &&
      typeof chrome.tabGroups.update === 'function'
    );
  }

  function tabsQuery(queryInfo) {
    return new Promise((resolve, reject) => {
      chrome.tabs.query(queryInfo, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(tabs || []);
      });
    });
  }

  function tabsGet(tabId) {
    return new Promise((resolve) => {
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(tab || null);
      });
    });
  }

  function tabGroupsQuery(queryInfo) {
    return new Promise((resolve, reject) => {
      chrome.tabGroups.query(queryInfo, (groups) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(groups || []);
      });
    });
  }

  function tabGroupsGet(groupId) {
    return new Promise((resolve) => {
      chrome.tabGroups.get(groupId, (group) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(group || null);
      });
    });
  }

  function tabsGroup(options) {
    return new Promise((resolve, reject) => {
      chrome.tabs.group(options, (groupId) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(groupId);
      });
    });
  }

  function tabsUngroup(tabIds) {
    return new Promise((resolve, reject) => {
      chrome.tabs.ungroup(tabIds, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  function tabGroupsUpdate(groupId, updateProperties) {
    return new Promise((resolve, reject) => {
      chrome.tabGroups.update(groupId, updateProperties, (group) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(group || null);
      });
    });
  }

  function tabsRemove(tabIds) {
    return new Promise((resolve, reject) => {
      chrome.tabs.remove(tabIds, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  const LAST_UNDO_KEY = 'tabtidy_last_undo_v1';
  let memoryUndo = null;

  function sessionGet(key) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session &&
          typeof chrome.storage.session.get === 'function') {
        chrome.storage.session.get(key, (res) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(memoryUndo);
            return;
          }
          resolve((res && res[key]) || null);
        });
        return;
      }
      resolve(memoryUndo);
    });
  }

  function sessionSet(key, val) {
    memoryUndo = val;
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session &&
          typeof chrome.storage.session.set === 'function') {
        chrome.storage.session.set({ [key]: val }, () => resolve());
        return;
      }
      resolve();
    });
  }

  function sessionRemove(key) {
    memoryUndo = null;
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session &&
          typeof chrome.storage.session.remove === 'function') {
        chrome.storage.session.remove(key, () => resolve());
        return;
      }
      resolve();
    });
  }

  async function getLastUndo(windowId) {
    const entry = await sessionGet(LAST_UNDO_KEY);
    if (!entry || typeof entry !== 'object') return null;
    if (typeof windowId === 'number' && entry.windowId !== windowId) return null;
    return entry;
  }

  async function setLastUndo(entry) {
    await sessionSet(LAST_UNDO_KEY, { ...entry, createdAt: Date.now() });
  }

  async function clearLastUndo() {
    await sessionRemove(LAST_UNDO_KEY);
  }

  function tabsDiscard(tabId) {
    return new Promise((resolve) => {
      chrome.tabs.discard(tabId, (tab) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(tab || null);
      });
    });
  }

  function tabsCreate(createProperties) {
    return new Promise((resolve, reject) => {
      chrome.tabs.create(createProperties, (tab) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(tab || null);
      });
    });
  }

  function tabsMove(tabIds, moveProperties) {
    return new Promise((resolve) => {
      if (!chrome.tabs || typeof chrome.tabs.move !== 'function') {
        resolve(null);
        return;
      }
      chrome.tabs.move(tabIds, moveProperties, (res) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(res || null);
      });
    });
  }

  function windowsGetAll() {
    return new Promise((resolve) => {
      if (!chrome.windows || typeof chrome.windows.getAll !== 'function') {
        resolve([]);
        return;
      }
      chrome.windows.getAll({ populate: false, windowTypes: ['normal'] }, (wins) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(Array.isArray(wins) ? wins : []);
      });
    });
  }

  async function getTargetWindowIds(rawWindowId, scope) {
    if (scope === 'all') {
      const wins = await windowsGetAll();
      const ids = wins.filter((w) => w && typeof w.id === 'number').map((w) => w.id);
      if (ids.length > 0) return ids;
    }
    return [await resolveWindowId(rawWindowId)];
  }

  function permissionsContains(perms) {
    return new Promise((resolve) => {
      if (!chrome.permissions || typeof chrome.permissions.contains !== 'function') {
        resolve(false);
        return;
      }
      chrome.permissions.contains(perms, (granted) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(false);
          return;
        }
        resolve(Boolean(granted));
      });
    });
  }

  async function resolveWindowId(windowId) {
    if (typeof windowId === 'number' && windowId >= 0) {
      return windowId;
    }
    return new Promise((resolve, reject) => {
      chrome.windows.getLastFocused({ populate: false }, (win) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!win || typeof win.id !== 'number') {
          reject(new Error('No active browser window found.'));
          return;
        }
        resolve(win.id);
      });
    });
  }

  async function collectDeepMetadata(tabs) {
    const metadataByTabId = {};
    if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
      return metadataByTabId;
    }

    const granted = await permissionsContains({
      permissions: ['scripting'],
      origins: ['*://*.sharepoint.com/*', '*://*.office.com/*', '*://*.microsoft.com/*']
    });
    if (!granted) {
      return metadataByTabId;
    }

    const targets = tabs.filter((tab) => {
      if (!tab || tab.pinned) return false;
      if (typeof tab.groupId === 'number' && tab.groupId !== -1) return false;
      const url = tab.url || tab.pendingUrl || '';
      return C.isDeepClassifyEligibleUrl(url);
    });

    await Promise.all(
      targets.map(async (tab) => {
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['deep-classify.js'],
            world: 'MAIN'
          });
          if (Array.isArray(results) && results[0] && results[0].result) {
            metadataByTabId[tab.id] = results[0].result;
          }
        } catch (_) {
          try {
            const fallbackResults = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['deep-classify.js']
            });
            if (Array.isArray(fallbackResults) && fallbackResults[0] && fallbackResults[0].result) {
              metadataByTabId[tab.id] = fallbackResults[0].result;
            }
          } catch (_err) {
            // Skip inaccessible/discarded tabs gracefully
          }
        }
      })
    );

    return metadataByTabId;
  }

  async function collapseInactiveInWindow(windowId) {
    if (!isTabGroupsAvailable()) return;
    const [tabs, groups] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsQuery({ windowId })
    ]);
    const activeTab = tabs.find((t) => t.active);
    const activeGroupId = activeTab && typeof activeTab.groupId === 'number' ? activeTab.groupId : -1;

    for (const group of groups) {
      const shouldCollapse = group.id !== activeGroupId;
      if (Boolean(group.collapsed) !== shouldCollapse) {
        try {
          await tabGroupsUpdate(group.id, { collapsed: shouldCollapse });
        } catch (_) {
          // Ignore transient group update failures
        }
      }
    }
  }

  async function tidySingleWindow(windowId, state) {
    const [tabs, existingGroups] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsQuery({ windowId })
    ]);

    const metadataByTabId = state.settings.deepClassifyEnabled
      ? await collectDeepMetadata(tabs)
      : {};

    const plan = C.planGrouping(tabs, state, existingGroups, metadataByTabId);

    if (plan.strangerDomains.length > 0) {
      await S.recordStrangerSession(plan.strangerDomains);
    }

    if (plan.assignments.length === 0) {
      if (state.settings.collapseInactiveGroups) {
        await collapseInactiveInWindow(windowId);
      }
      return { groupedTabs: 0, groupCount: 0, newlyGroupedTabIds: [] };
    }

    const existingGroupByTitle = new Map();
    for (const group of existingGroups) {
      if (group && group.title) {
        existingGroupByTitle.set(group.title.trim(), group);
      }
    }

    let groupedTabs = 0;
    const touchedGroupIds = new Set();
    const trackingUpdates = [];
    const newlyGroupedTabIds = [];

    isSelfActionActive += 1;
    try {
      for (const assignment of plan.assignments) {
        if (!assignment.tabIds || assignment.tabIds.length === 0) continue;
        const existingGroup = existingGroupByTitle.get(assignment.title.trim());

        let groupId;
        if (existingGroup) {
          markSelfMove(assignment.tabIds, existingGroup.id);
          groupId = await tabsGroup({
            groupId: existingGroup.id,
            tabIds: assignment.tabIds
          });
        } else {
          markSelfMove(assignment.tabIds, null);
          groupId = await tabsGroup({
            createProperties: { windowId },
            tabIds: assignment.tabIds
          });
          markSelfMove(assignment.tabIds, groupId);
          await tabGroupsUpdate(groupId, {
            title: assignment.title,
            color: assignment.color
          });
          existingGroupByTitle.set(assignment.title.trim(), {
            id: groupId,
            title: assignment.title,
            color: assignment.color
          });
        }

        touchedGroupIds.add(groupId);
        groupedTabs += assignment.tabIds.length;
        newlyGroupedTabIds.push(...assignment.tabIds);
        trackingUpdates.push({
          groupId,
          title: assignment.title,
          categoryId: assignment.categoryId,
          tabIds: assignment.tabIds
        });
      }
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    await withTrackingLock(async () => {
      const latest = await S.loadState();
      const tracking = {
        ownedGroups: { ...latest.tracking.ownedGroups },
        tabLastGroup: { ...latest.tracking.tabLastGroup }
      };
      for (const item of trackingUpdates) {
        tracking.ownedGroups[String(item.groupId)] = {
          title: item.title,
          categoryId: item.categoryId
        };
        for (const tabId of item.tabIds) {
          tracking.tabLastGroup[String(tabId)] = {
            groupId: item.groupId,
            categoryId: item.categoryId,
            groupTitle: item.title,
            managed: true
          };
        }
      }
      await S.saveState({ tracking });
    });

    if (state.settings.collapseInactiveGroups) {
      await collapseInactiveInWindow(windowId);
    }

    return { groupedTabs, groupCount: touchedGroupIds.size, newlyGroupedTabIds };
  }

  async function tidyTabs(rawWindowId, scope) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const state = await S.loadState();
    const activeScope = scope || state.settings.actionScope || 'window';
    const windowIds = await getTargetWindowIds(rawWindowId, activeScope);

    let totalGrouped = 0;
    let totalGroups = 0;
    const allNewIds = [];
    for (const wid of windowIds) {
      const r = await tidySingleWindow(wid, state);
      totalGrouped += r.groupedTabs;
      totalGroups += r.groupCount;
      allNewIds.push(...r.newlyGroupedTabIds);
    }

    if (totalGrouped === 0) {
      return {
        ok: true,
        groupedTabs: 0,
        groupCount: 0,
        message: 'All eligible tabs are already grouped.'
      };
    }

    const activeWid = await resolveWindowId(rawWindowId).catch(() => windowIds[0]);
    if (allNewIds.length > 0 && typeof activeWid === 'number') {
      await setLastUndo({
        type: 'tidy',
        windowId: activeWid,
        tabIds: allNewIds
      });
    }

    const tabWord = totalGrouped === 1 ? 'tab' : 'tabs';
    const groupWord = totalGroups === 1 ? 'group' : 'groups';
    const msg = windowIds.length > 1
      ? `Grouped ${totalGrouped} ${tabWord} into ${totalGroups} ${groupWord} across ${windowIds.length} windows`
      : `Grouped ${totalGrouped} ${tabWord} into ${totalGroups} ${groupWord}`;
    return {
      ok: true,
      groupedTabs: totalGrouped,
      groupCount: totalGroups,
      windowCount: windowIds.length,
      message: msg
    };
  }

  async function closeDuplicates(rawWindowId, scope) {
    const state = await S.loadState();
    const activeScope = scope || state.settings.actionScope || 'window';
    const windowIds = await getTargetWindowIds(rawWindowId, activeScope);
    let tabs;
    if (activeScope === 'all' && windowIds.length > 1) {
      const winSet = new Set(windowIds);
      tabs = (await tabsQuery({})).filter((t) => winSet.has(t.windowId));
    } else {
      tabs = await tabsQuery({ windowId: windowIds[0] });
    }

    const byNormalized = new Map();
    for (const tab of tabs) {
      const url = tab.url || tab.pendingUrl || '';
      const norm = C.normalizeUrlForDuplicate(url);
      if (!norm) continue;
      if (!byNormalized.has(norm)) {
        byNormalized.set(norm, []);
      }
      byNormalized.get(norm).push(tab);
    }

    const toClose = [];
    const closedTabs = [];
    for (const group of byNormalized.values()) {
      if (group.length < 2) continue;
      const keeper = C.pickDuplicateKeeper(group);
      for (const tab of group) {
        if (keeper && tab.id !== keeper.id) {
          toClose.push(tab.id);
          const rawUrl = tab.url || tab.pendingUrl || '';
          if (rawUrl && !C.isInternalUrl(rawUrl)) {
            closedTabs.push({
              url: rawUrl,
              pinned: Boolean(tab.pinned),
              groupId: typeof tab.groupId === 'number' ? tab.groupId : -1,
              windowId: tab.windowId
            });
          }
        }
      }
    }

    if (toClose.length === 0) {
      return {
        ok: true,
        closedCount: 0,
        message: 'No duplicate tabs found.'
      };
    }

    await tabsRemove(toClose);
    const activeWid = await resolveWindowId(rawWindowId).catch(() => windowIds[0]);
    if (closedTabs.length > 0 && typeof activeWid === 'number') {
      await setLastUndo({
        type: 'closeDuplicates',
        windowId: activeWid,
        closedTabs
      });
    }
    const noun = toClose.length === 1 ? 'duplicate' : 'duplicates';
    return {
      ok: true,
      closedCount: toClose.length,
      message: `Closed ${toClose.length} ${noun}`
    };
  }

  async function parkInactiveTabs(rawWindowId, scope, minThresholdFloorMinutes) {
    const state = await S.loadState();
    const activeScope = scope || state.settings.actionScope || 'window';
    const windowIds = await getTargetWindowIds(rawWindowId, activeScope);
    let tabs;
    if (activeScope === 'all' && windowIds.length > 1) {
      const winSet = new Set(windowIds);
      tabs = (await tabsQuery({})).filter((t) => winSet.has(t.windowId));
    } else {
      tabs = await tabsQuery({ windowId: windowIds[0] });
    }
    const baseThreshold = (state && state.settings && state.settings.parkThresholdMinutes) || 0;
    const threshold = Math.max(baseThreshold, Number(minThresholdFloorMinutes) || 0);
    const nowMs = Date.now();
    const eligible = tabs.filter((tab) => C.isTabParkable(tab, threshold, nowMs));

    const settled = await Promise.allSettled(eligible.map((tab) => tabsDiscard(tab.id)));
    let parkedCount = 0;
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        parkedCount += 1;
      }
    }

    if (parkedCount === 0) {
      return {
        ok: true,
        parkedCount: 0,
        message: 'No inactive tabs to park.'
      };
    }

    const noun = parkedCount === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      parkedCount,
      message: `Parked ${parkedCount} ${noun}`
    };
  }

  async function ungroupAll(rawWindowId) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const tabs = await tabsQuery({ windowId });
    const groupedTabIds = tabs
      .filter((t) => typeof t.groupId === 'number' && t.groupId !== -1)
      .map((t) => t.id);

    if (groupedTabIds.length === 0) {
      return {
        ok: true,
        ungroupedCount: 0,
        message: 'No grouped tabs to ungroup.'
      };
    }

    isSelfActionActive += 1;
    try {
      markSelfMove(groupedTabIds, -1);
      await tabsUngroup(groupedTabIds);
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };
      for (const tabId of groupedTabIds) {
        delete tracking.tabLastGroup[String(tabId)];
      }
      await S.saveState({ tracking });
    });

    const noun = groupedTabIds.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      ungroupedCount: groupedTabIds.length,
      message: `Ungrouped ${groupedTabIds.length} ${noun}`
    };
  }

  async function setAllGroupsCollapsed(rawWindowId, collapsed) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const groups = await tabGroupsQuery({ windowId });

    if (groups.length === 0) {
      return {
        ok: true,
        ...(collapsed ? { collapsedCount: 0 } : { expandedCount: 0 }),
        message: 'No tab groups in this window.'
      };
    }

    const targets = groups.filter((g) => Boolean(g.collapsed) !== collapsed);
    if (targets.length === 0) {
      return {
        ok: true,
        ...(collapsed ? { collapsedCount: 0 } : { expandedCount: 0 }),
        message: collapsed ? 'All groups are already collapsed.' : 'All groups are already expanded.'
      };
    }

    let changedCount = 0;
    for (const group of targets) {
      try {
        const updated = await tabGroupsUpdate(group.id, { collapsed });
        if (!updated || Boolean(updated.collapsed) === collapsed) {
          changedCount += 1;
        }
      } catch (_) {
        // Ignore transient group update failures (e.g., focused active group)
      }
    }

    if (collapsed) {
      if (changedCount === 0) {
        return {
          ok: true,
          collapsedCount: 0,
          message: 'Active group stays open while focused.'
        };
      }
      const noun = changedCount === 1 ? 'group' : 'groups';
      return {
        ok: true,
        collapsedCount: changedCount,
        message: `Collapsed ${changedCount} ${noun}`
      };
    }

    const noun = changedCount === 1 ? 'group' : 'groups';
    return {
      ok: true,
      expandedCount: changedCount,
      message: `Expanded ${changedCount} ${noun}`
    };
  }

  function expandAll(rawWindowId) {
    return setAllGroupsCollapsed(rawWindowId, false);
  }

  function collapseAll(rawWindowId) {
    return setAllGroupsCollapsed(rawWindowId, true);
  }

  async function recordGroupChangeLocked(tabId, newGroupId, preloadedTab) {
    const state = await S.loadState();
    const tracking = {
      ownedGroups: { ...state.tracking.ownedGroups },
      tabLastGroup: { ...state.tracking.tabLastGroup }
    };

    const tab = preloadedTab || await tabsGet(tabId);
    const url = tab ? (tab.url || tab.pendingUrl || '') : '';
    const domain = C.extractDomain(url);

    if (newGroupId === -1) {
      if (domain) {
        await S.setLearnedRule(domain, { categoryId: '__ungrouped__' });
      }
      tracking.tabLastGroup[String(tabId)] = {
        groupId: -1,
        categoryId: '__ungrouped__',
        groupTitle: '',
        managed: true
      };
      await S.saveState({ tracking });
      return { groupTitle: '', domain };
    }

    const targetGroup = await tabGroupsGet(newGroupId);
    const targetTitle = targetGroup && targetGroup.title ? targetGroup.title.trim() : '';
    const targetColor = targetGroup && targetGroup.color ? targetGroup.color : 'grey';

    let targetCategoryId = null;
    const ownedInfo = tracking.ownedGroups[String(newGroupId)];
    if (ownedInfo && ownedInfo.categoryId) {
      targetCategoryId = ownedInfo.categoryId;
    } else if (targetTitle) {
      targetCategoryId = C.resolveGroupTitleToCategory(targetTitle, state.categories);
    }

    if (domain) {
      if (targetCategoryId) {
        await S.setLearnedRule(domain, { categoryId: targetCategoryId });
      } else if (targetTitle) {
        await S.setLearnedRule(domain, {
          categoryId: 'other',
          customGroupTitle: targetTitle,
          customGroupColor: targetColor
        });
      }
    }

    tracking.tabLastGroup[String(tabId)] = {
      groupId: newGroupId,
      categoryId: targetCategoryId || 'other',
      groupTitle: targetTitle,
      managed: true
    };
    await S.saveState({ tracking });
    return { groupTitle: targetTitle, domain };
  }

  async function handleUserGroupChange(tabId, newGroupId) {
    if (isSelfActionActive > 0 || consumeSelfMove(tabId, newGroupId)) {
      return;
    }

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const prev = state.tracking.tabLastGroup[String(tabId)];
      if (!prev || !prev.managed || prev.groupId === newGroupId) {
        return;
      }
      await recordGroupChangeLocked(tabId, newGroupId, null);
    });
  }

  async function ungroupGroup(rawWindowId, groupId) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const targetGroupId = Number(groupId);
    if (!Number.isFinite(targetGroupId) || targetGroupId < 0) {
      return { ok: false, error: 'Invalid tab group.' };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const [tabs, groupInfo] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsGet(targetGroupId)
    ]);
    const tabIds = tabs.filter((t) => t.groupId === targetGroupId).map((t) => t.id);

    if (tabIds.length === 0) {
      return {
        ok: true,
        ungroupedCount: 0,
        message: 'No tabs in that group.'
      };
    }

    isSelfActionActive += 1;
    try {
      markSelfMove(tabIds, -1);
      await tabsUngroup(tabIds);
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };
      delete tracking.ownedGroups[String(targetGroupId)];
      for (const tid of tabIds) {
        delete tracking.tabLastGroup[String(tid)];
      }
      await S.saveState({ tracking });
    });

    const rawName = groupInfo && groupInfo.title ? C.stripEmojiPrefix(groupInfo.title.trim()) : '';
    const noun = tabIds.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      ungroupedCount: tabIds.length,
      message: rawName ? `Ungrouped ${tabIds.length} ${noun} from ${rawName}` : `Ungrouped ${tabIds.length} ${noun}`
    };
  }

  async function moveTab(_rawWindowId, rawTabId, rawTargetGroupId) {
    const tabId = Number(rawTabId);
    const targetGroupId = Number(rawTargetGroupId);
    if (!Number.isFinite(tabId) || !Number.isFinite(targetGroupId)) {
      return { ok: false, error: 'Invalid move target.' };
    }

    const tab = await tabsGet(tabId);
    if (!tab) {
      return { ok: false, error: 'Tab not found.' };
    }

    if (targetGroupId !== -1 && !isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }

    isSelfActionActive += 1;
    try {
      markSelfMove([tabId], targetGroupId);
      if (targetGroupId === -1) {
        await tabsUngroup([tabId]);
      } else {
        await tabsGroup({ groupId: targetGroupId, tabIds: [tabId] });
      }
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    const info = await withTrackingLock(() => recordGroupChangeLocked(tabId, targetGroupId, tab));
    if (targetGroupId === -1) {
      return {
        ok: true,
        groupTitle: '',
        message: `Ungrouped "${(tab.title || 'tab').slice(0, 32)}"`
      };
    }
    return {
      ok: true,
      groupTitle: info.groupTitle,
      message: info.groupTitle ? `Moved tab → ${info.groupTitle}` : 'Moved tab'
    };
  }

  async function undoLastAction(rawWindowId) {
    const windowId = await resolveWindowId(rawWindowId);
    const entry = await getLastUndo(windowId);
    if (!entry) {
      return { ok: false, error: 'Nothing to undo.' };
    }

    await clearLastUndo();

    if (entry.type === 'tidy') {
      if (!isTabGroupsAvailable()) {
        return { ok: false, error: 'Tab groups are not supported in this browser window.' };
      }
      const tabs = await tabsQuery({ windowId });
      const idSet = new Set(Array.isArray(entry.tabIds) ? entry.tabIds : []);
      const stillGrouped = tabs
        .filter((t) => idSet.has(t.id) && typeof t.groupId === 'number' && t.groupId !== -1)
        .map((t) => t.id);

      if (stillGrouped.length === 0) {
        return { ok: true, actionType: 'tidy', undoneCount: 0, message: 'Nothing left to undo.' };
      }

      isSelfActionActive += 1;
      try {
        markSelfMove(stillGrouped, -1);
        await tabsUngroup(stillGrouped);
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      await withTrackingLock(async () => {
        const state = await S.loadState();
        const tracking = {
          ownedGroups: { ...state.tracking.ownedGroups },
          tabLastGroup: { ...state.tracking.tabLastGroup }
        };
        for (const tid of stillGrouped) {
          delete tracking.tabLastGroup[String(tid)];
        }
        await S.saveState({ tracking });
      });

      const noun = stillGrouped.length === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: 'tidy',
        undoneCount: stillGrouped.length,
        message: `Undid tidy — ungrouped ${stillGrouped.length} ${noun}`
      };
    }

    if (entry.type === 'closeDuplicates') {
      const items = Array.isArray(entry.closedTabs) ? entry.closedTabs : [];
      if (items.length === 0) {
        return { ok: true, actionType: 'closeDuplicates', restoredCount: 0, message: 'Nothing left to restore.' };
      }

      const settled = await Promise.allSettled(
        items.map((item) => tabsCreate({
          windowId: typeof item.windowId === 'number' ? item.windowId : windowId,
          url: item.url,
          active: false,
          pinned: Boolean(item.pinned)
        }))
      );

      let restoredCount = 0;
      const regroupByGid = new Map();
      settled.forEach((outcome, idx) => {
        if (outcome.status === 'fulfilled' && outcome.value && typeof outcome.value.id === 'number') {
          restoredCount += 1;
          const origGid = items[idx] ? items[idx].groupId : -1;
          if (typeof origGid === 'number' && origGid !== -1 && !items[idx].pinned) {
            if (!regroupByGid.has(origGid)) regroupByGid.set(origGid, []);
            regroupByGid.get(origGid).push(outcome.value.id);
          }
        }
      });

      if (regroupByGid.size > 0 && isTabGroupsAvailable()) {
        const liveGroups = await tabGroupsQuery({ windowId });
        const liveGroupIds = new Set(liveGroups.map((g) => g.id));
        isSelfActionActive += 1;
        try {
          for (const [origGid, newTabIds] of regroupByGid.entries()) {
            if (!liveGroupIds.has(origGid) || newTabIds.length === 0) continue;
            markSelfMove(newTabIds, origGid);
            await tabsGroup({ groupId: origGid, tabIds: newTabIds }).catch(() => {});
          }
        } finally {
          isSelfActionActive = Math.max(0, isSelfActionActive - 1);
        }
      }

      const noun = restoredCount === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: 'closeDuplicates',
        restoredCount,
        message: `Reopened ${restoredCount} duplicate ${noun}`
      };
    }

    if (entry.type === 'stashGroup') {
      const stillInStash = entry.stashId ? await S.removeStashedGroup(entry.stashId) : null;
      const source = stillInStash || entry;
      const recreated = await recreateTabsAsGroup(windowId, source.title, source.color, source.tabs || []);
      const displayName = C.stripEmojiPrefix(source.title || '') || source.title || 'group';
      const noun = recreated.restoredCount === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: 'stashGroup',
        restoredCount: recreated.restoredCount,
        groupId: recreated.groupId,
        message: `Restored ${displayName} (${recreated.restoredCount} ${noun})`
      };
    }

    return { ok: false, error: 'Nothing to undo.' };
  }

  async function recreateTabsAsGroup(windowId, title, color, tabItems) {
    const items = Array.isArray(tabItems) ? tabItems.filter((t) => t && t.url && !C.isInternalUrl(t.url)) : [];
    if (items.length === 0) return { restoredCount: 0, groupId: -1 };

    const settled = await Promise.allSettled(
      items.map((item) => tabsCreate({ windowId, url: item.url, active: false }))
    );
    const createdIds = [];
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled' && outcome.value && typeof outcome.value.id === 'number') {
        createdIds.push(outcome.value.id);
      }
    }

    let groupId = -1;
    if (createdIds.length > 0 && isTabGroupsAvailable()) {
      const safeTitle = (title || 'Saved group').trim();
      const safeColor = C.VALID_GROUP_COLORS.includes(color) ? color : 'grey';
      isSelfActionActive += 1;
      try {
        markSelfMove(createdIds, null);
        groupId = await tabsGroup({ createProperties: { windowId }, tabIds: createdIds });
        markSelfMove(createdIds, groupId);
        await tabGroupsUpdate(groupId, { title: safeTitle, color: safeColor });
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      await withTrackingLock(async () => {
        const state = await S.loadState();
        const categoryId = C.resolveGroupTitleToCategory(safeTitle, state.categories) || 'other';
        const tracking = {
          ownedGroups: {
            ...state.tracking.ownedGroups,
            [String(groupId)]: { title: safeTitle, categoryId }
          },
          tabLastGroup: { ...state.tracking.tabLastGroup }
        };
        for (const tid of createdIds) {
          tracking.tabLastGroup[String(tid)] = {
            groupId,
            categoryId,
            groupTitle: safeTitle,
            managed: true
          };
        }
        await S.saveState({ tracking });
      });
    }

    return { restoredCount: createdIds.length, groupId };
  }

  async function stashGroup(rawWindowId, groupId) {
    if (!isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }
    const targetGroupId = Number(groupId);
    if (!Number.isFinite(targetGroupId) || targetGroupId < 0) {
      return { ok: false, error: 'Invalid tab group.' };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const [tabs, groupInfo] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsGet(targetGroupId)
    ]);
    const groupTabs = tabs.filter((t) => t.groupId === targetGroupId);
    if (groupTabs.length === 0) {
      return { ok: false, error: 'No tabs in that group.' };
    }

    const stashableTabs = [];
    for (const t of groupTabs) {
      const url = t.url || t.pendingUrl || '';
      if (!url || C.isInternalUrl(url)) continue;
      stashableTabs.push({
        url,
        title: t.title || url,
        favIconUrl: t.favIconUrl || ''
      });
    }
    if (stashableTabs.length === 0) {
      return { ok: false, error: 'No stashable web tabs in that group.' };
    }

    const title = (groupInfo && groupInfo.title ? groupInfo.title.trim() : '') || 'Saved group';
    const color = groupInfo && C.VALID_GROUP_COLORS.includes(groupInfo.color) ? groupInfo.color : 'grey';
    const record = await S.addStashedGroup({ title, color, tabs: stashableTabs });
    if (!record) {
      return { ok: false, error: 'Could not stash group.' };
    }

    const tabIds = groupTabs.map((t) => t.id);
    await tabsRemove(tabIds);

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };
      delete tracking.ownedGroups[String(targetGroupId)];
      for (const tid of tabIds) {
        delete tracking.tabLastGroup[String(tid)];
      }
      await S.saveState({ tracking });
    });

    await setLastUndo({
      type: 'stashGroup',
      windowId,
      stashId: record.id,
      title: record.title,
      color: record.color,
      tabs: record.tabs
    });

    const displayName = C.stripEmojiPrefix(record.title) || record.title;
    const noun = record.tabs.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      stashId: record.id,
      closedCount: tabIds.length,
      message: `Stashed ${displayName} (${record.tabs.length} ${noun})`
    };
  }

  async function restoreStashedGroup(rawWindowId, stashId) {
    const state = await S.loadState();
    const record = (state.stashedGroups || []).find((g) => g.id === stashId);
    if (!record) {
      return { ok: false, error: 'Stashed group not found.' };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const recreated = await recreateTabsAsGroup(windowId, record.title, record.color, record.tabs);
    await S.removeStashedGroup(stashId);

    const displayName = C.stripEmojiPrefix(record.title) || record.title;
    const noun = recreated.restoredCount === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      restoredCount: recreated.restoredCount,
      groupId: recreated.groupId,
      message: `Restored ${displayName} (${recreated.restoredCount} ${noun})`
    };
  }

  async function deleteStashedGroup(stashId) {
    const removed = await S.removeStashedGroup(stashId);
    if (!removed) {
      return { ok: false, error: 'Stashed group not found.' };
    }
    return { ok: true, message: 'Removed stashed group' };
  }

  async function closeTab(rawTabId) {
    const tabId = Number(rawTabId);
    if (!Number.isFinite(tabId) || tabId < 0) {
      return { ok: false, error: 'Invalid tab.' };
    }
    await tabsRemove([tabId]);
    return { ok: true };
  }

  async function acceptSuggestion(_rawWindowId, domain, categoryId) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain || !categoryId) {
      return { ok: false, error: 'Invalid suggestion.' };
    }
    await S.assignStranger(cleanDomain, categoryId);
    const state = await S.loadState();
    const cat = state.categories.find((c) => c.id === categoryId);
    const groupTitle = cat ? C.formatGroupTitle(cat) : categoryId;
    const groupColor = cat && C.VALID_GROUP_COLORS.includes(cat.color) ? cat.color : 'grey';

    if (!isTabGroupsAvailable()) {
      return { ok: true, movedCount: 0, message: `Assigned ${cleanDomain} → ${groupTitle}` };
    }

    const allTabs = await tabsQuery({});
    const matchingByWin = new Map();
    for (const tab of allTabs) {
      if (!tab || tab.pinned) continue;
      const d = C.extractDomain(tab.url || tab.pendingUrl || '');
      if (d !== cleanDomain) continue;
      if (!matchingByWin.has(tab.windowId)) matchingByWin.set(tab.windowId, []);
      matchingByWin.get(tab.windowId).push(tab.id);
    }

    let movedCount = 0;
    const trackingUpdates = [];
    for (const [wid, tabIds] of matchingByWin.entries()) {
      const winGroups = await tabGroupsQuery({ windowId: wid });
      const existing = winGroups.find((g) => g && g.title && g.title.trim() === groupTitle.trim());
      isSelfActionActive += 1;
      let gid;
      try {
        if (existing) {
          markSelfMove(tabIds, existing.id);
          gid = await tabsGroup({ groupId: existing.id, tabIds });
        } else {
          markSelfMove(tabIds, null);
          gid = await tabsGroup({ createProperties: { windowId: wid }, tabIds });
          markSelfMove(tabIds, gid);
          await tabGroupsUpdate(gid, { title: groupTitle, color: groupColor });
        }
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }
      movedCount += tabIds.length;
      trackingUpdates.push({ groupId: gid, title: groupTitle, categoryId, tabIds });
    }

    if (trackingUpdates.length > 0) {
      await withTrackingLock(async () => {
        const latest = await S.loadState();
        const tracking = {
          ownedGroups: { ...latest.tracking.ownedGroups },
          tabLastGroup: { ...latest.tracking.tabLastGroup }
        };
        for (const item of trackingUpdates) {
          tracking.ownedGroups[String(item.groupId)] = { title: item.title, categoryId: item.categoryId };
          for (const tid of item.tabIds) {
            tracking.tabLastGroup[String(tid)] = {
              groupId: item.groupId,
              categoryId: item.categoryId,
              groupTitle: item.title,
              managed: true
            };
          }
        }
        await S.saveState({ tracking });
      });
    }

    const noun = movedCount === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      movedCount,
      message: movedCount > 0
        ? `Assigned ${cleanDomain} → ${groupTitle} (moved ${movedCount} ${noun})`
        : `Assigned ${cleanDomain} → ${groupTitle}`
    };
  }

  async function reSortWindow(rawWindowId, scope) {
    if (!isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }
    const state = await S.loadState();
    const activeScope = scope || state.settings.actionScope || 'window';
    const windowIds = await getTargetWindowIds(rawWindowId, activeScope);

    let totalTabs = 0;
    let totalGroups = 0;

    for (const wid of windowIds) {
      const [tabs, existingGroups] = await Promise.all([
        tabsQuery({ windowId: wid }),
        tabGroupsQuery({ windowId: wid })
      ]);
      const metadataByTabId = state.settings.deepClassifyEnabled
        ? await collectDeepMetadata(tabs)
        : {};

      const plan = C.planGrouping(tabs, state, [], metadataByTabId, { includeGrouped: true });
      const assignments = [...plan.assignments].sort((a, b) => {
        const an = C.stripEmojiPrefix(a.title).toLowerCase();
        const bn = C.stripEmojiPrefix(b.title).toLowerCase();
        return an.localeCompare(bn);
      });

      const tabById = new Map(tabs.map((t) => [t.id, t]));
      const existingByTitle = new Map();
      for (const g of existingGroups) {
        if (g && g.title) existingByTitle.set(g.title.trim(), g);
      }

      const pinnedCount = tabs.filter((t) => t && t.pinned).length;
      let cursorIndex = pinnedCount;
      const trackingUpdates = [];

      isSelfActionActive += 1;
      try {
        for (const assignment of assignments) {
          const sortedIds = [...assignment.tabIds].sort((aId, bId) => {
            const ta = tabById.get(aId);
            const tb = tabById.get(bId);
            const sa = ((ta && (ta.title || ta.url)) || '').toLowerCase();
            const sb = ((tb && (tb.title || tb.url)) || '').toLowerCase();
            return sa.localeCompare(sb);
          });
          if (sortedIds.length === 0) continue;

          const existing = existingByTitle.get(assignment.title.trim());
          let gid;
          if (existing) {
            markSelfMove(sortedIds, existing.id);
            gid = await tabsGroup({ groupId: existing.id, tabIds: sortedIds });
            if (existing.title !== assignment.title || existing.color !== assignment.color) {
              await tabGroupsUpdate(gid, { title: assignment.title, color: assignment.color });
            }
          } else {
            markSelfMove(sortedIds, null);
            gid = await tabsGroup({ createProperties: { windowId: wid }, tabIds: sortedIds });
            markSelfMove(sortedIds, gid);
            await tabGroupsUpdate(gid, { title: assignment.title, color: assignment.color });
          }

          await tabsMove(sortedIds, { index: cursorIndex });
          cursorIndex += sortedIds.length;
          totalTabs += sortedIds.length;
          totalGroups += 1;
          trackingUpdates.push({
            groupId: gid,
            title: assignment.title,
            categoryId: assignment.categoryId,
            tabIds: sortedIds
          });
        }
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      await withTrackingLock(async () => {
        const latest = await S.loadState();
        const tracking = {
          ownedGroups: { ...latest.tracking.ownedGroups },
          tabLastGroup: { ...latest.tracking.tabLastGroup }
        };
        for (const item of trackingUpdates) {
          tracking.ownedGroups[String(item.groupId)] = { title: item.title, categoryId: item.categoryId };
          for (const tid of item.tabIds) {
            tracking.tabLastGroup[String(tid)] = {
              groupId: item.groupId,
              categoryId: item.categoryId,
              groupTitle: item.title,
              managed: true
            };
          }
        }
        await S.saveState({ tracking });
      });

      if (state.settings.collapseInactiveGroups) {
        await collapseInactiveInWindow(wid);
      }
    }

    const tabWord = totalTabs === 1 ? 'tab' : 'tabs';
    const groupWord = totalGroups === 1 ? 'group' : 'groups';
    return {
      ok: true,
      sortedTabs: totalTabs,
      groupCount: totalGroups,
      message: totalTabs > 0
        ? `Re-sorted ${totalTabs} ${tabWord} into ${totalGroups} ${groupWord}`
        : 'Nothing to re-sort.'
    };
  }

  const AUTO_PARK_ALARM = 'tabtidy-auto-park';
  const autoTidyTimers = new Map();

  async function syncAutoParkAlarm(enabled) {
    if (typeof chrome === 'undefined' || !chrome.alarms) return;
    if (enabled) {
      if (typeof chrome.alarms.create === 'function') {
        chrome.alarms.create(AUTO_PARK_ALARM, { periodInMinutes: 5 });
      }
    } else if (typeof chrome.alarms.clear === 'function') {
      chrome.alarms.clear(AUTO_PARK_ALARM);
    }
  }

  async function handleAutoParkAlarm() {
    const state = await S.loadState();
    if (!state.settings.autoParkEnabled) {
      return { ok: true, parkedCount: 0 };
    }
    return parkInactiveTabs(null, 'all', 15);
  }

  function scheduleAutoTidyForWindow(windowId) {
    if (typeof windowId !== 'number' || windowId < 0) return;
    const prev = autoTidyTimers.get(windowId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(async () => {
      autoTidyTimers.delete(windowId);
      try {
        const state = await S.loadState();
        if (!state.settings.autoTidyEnabled) return;
        await tidyTabs(windowId, 'window');
      } catch (_) {
        // Ignore transient window/tab errors during auto-tidy
      }
    }, 800);
    autoTidyTimers.set(windowId, timer);
  }

  async function pruneStaleTracking() {
    if (typeof chrome === 'undefined' || !chrome.tabs || typeof chrome.tabs.query !== 'function') {
      return { prunedTabs: 0, prunedGroups: 0 };
    }
    return withTrackingLock(async () => {
      const hasGroupsApi = isTabGroupsAvailable() && typeof chrome.tabGroups.query === 'function';
      const [allTabs, allGroups, state] = await Promise.all([
        tabsQuery({}),
        hasGroupsApi ? tabGroupsQuery({}) : Promise.resolve([]),
        S.loadState()
      ]);

      const openTabIds = new Set(allTabs.map((t) => String(t.id)));
      const openGroupIds = new Set(allGroups.map((g) => String(g.id)));
      const nextOwnedGroups = {};
      const nextTabLastGroup = {};
      let prunedGroups = 0;
      let prunedTabs = 0;

      for (const [gid, info] of Object.entries(state.tracking.ownedGroups || {})) {
        if (!hasGroupsApi || openGroupIds.has(gid)) {
          nextOwnedGroups[gid] = info;
        } else {
          prunedGroups += 1;
        }
      }

      for (const [tid, info] of Object.entries(state.tracking.tabLastGroup || {})) {
        if (openTabIds.has(tid)) {
          nextTabLastGroup[tid] = info;
        } else {
          prunedTabs += 1;
        }
      }

      if (prunedGroups > 0 || prunedTabs > 0) {
        await S.saveState({
          tracking: {
            ownedGroups: nextOwnedGroups,
            tabLastGroup: nextTabLastGroup
          }
        });
      }

      return { prunedTabs, prunedGroups };
    });
  }

  function showActionBadge(text) {
    if (!chrome.action || typeof chrome.action.setBadgeText !== 'function') return;
    try {
      chrome.action.setBadgeBackgroundColor({ color: '#4F46E5' });
      chrome.action.setBadgeText({ text: String(text || '') });
      setTimeout(() => {
        try {
          chrome.action.setBadgeText({ text: '' });
        } catch (_) {}
      }, 2500);
    } catch (_) {
      // Ignore badge errors
    }
  }

  function registerListeners() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    chrome.runtime.onInstalled.addListener(() => {
      S.initDefaults()
        .then(async () => {
          await pruneStaleTracking();
          const st = await S.loadState();
          await syncAutoParkAlarm(Boolean(st.settings.autoParkEnabled));
        })
        .catch(() => {});
    });

    if (chrome.runtime.onStartup) {
      chrome.runtime.onStartup.addListener(() => {
        pruneStaleTracking()
          .then(async () => {
            const st = await S.loadState();
            await syncAutoParkAlarm(Boolean(st.settings.autoParkEnabled));
          })
          .catch(() => {});
      });
    }

    if (chrome.alarms && chrome.alarms.onAlarm) {
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm && alarm.name === AUTO_PARK_ALARM) {
          handleAutoParkAlarm().catch(() => {});
        }
      });
    }

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || !message.action) return false;

      (async () => {
        try {
          if (message.action === 'tidy') {
            return await tidyTabs(message.windowId, message.scope);
          }
          if (message.action === 'closeDuplicates') {
            return await closeDuplicates(message.windowId, message.scope);
          }
          if (message.action === 'parkInactive') {
            return await parkInactiveTabs(message.windowId, message.scope);
          }
          if (message.action === 'reSort') {
            return await reSortWindow(message.windowId, message.scope);
          }
          if (message.action === 'acceptSuggestion') {
            return await acceptSuggestion(message.windowId, message.domain, message.categoryId);
          }
          if (message.action === 'setActionScope') {
            const state = await S.loadState();
            const nextScope = message.value === 'all' ? 'all' : 'window';
            const nextSettings = { ...state.settings, actionScope: nextScope };
            await S.saveState({ settings: nextSettings });
            return { ok: true, settings: nextSettings };
          }
          if (message.action === 'syncAlarms') {
            const st = await S.loadState();
            await syncAutoParkAlarm(Boolean(st.settings.autoParkEnabled));
            return { ok: true };
          }
          if (message.action === 'ungroupAll') {
            return await ungroupAll(message.windowId);
          }
          if (message.action === 'ungroupGroup') {
            return await ungroupGroup(message.windowId, message.groupId);
          }
          if (message.action === 'moveTab') {
            return await moveTab(message.windowId, message.tabId, message.targetGroupId);
          }
          if (message.action === 'undoLast') {
            return await undoLastAction(message.windowId);
          }
          if (message.action === 'stashGroup') {
            return await stashGroup(message.windowId, message.groupId);
          }
          if (message.action === 'restoreStashedGroup') {
            return await restoreStashedGroup(message.windowId, message.stashId);
          }
          if (message.action === 'deleteStashedGroup') {
            return await deleteStashedGroup(message.stashId);
          }
          if (message.action === 'closeTab') {
            return await closeTab(message.tabId);
          }
          if (message.action === 'expandAll') {
            return await expandAll(message.windowId);
          }
          if (message.action === 'collapseAll') {
            return await collapseAll(message.windowId);
          }
          if (message.action === 'setCollapseInactive') {
            const state = await S.loadState();
            const nextSettings = {
              ...state.settings,
              collapseInactiveGroups: Boolean(message.value)
            };
            await S.saveState({ settings: nextSettings });
            if (nextSettings.collapseInactiveGroups) {
              const wid = await resolveWindowId(message.windowId);
              await collapseInactiveInWindow(wid);
            }
            return { ok: true, settings: nextSettings };
          }
          if (message.action === 'getPopupState') {
            const wid = await resolveWindowId(message.windowId).catch(() => null);
            const [state, undoEntry] = await Promise.all([
              S.loadState(),
              getLastUndo(wid)
            ]);
            return {
              ok: true,
              tabGroupsAvailable: isTabGroupsAvailable(),
              undoAvailable: Boolean(undoEntry),
              settings: state.settings,
              categories: state.categories,
              suggestions: S.getSuggestions(state)
            };
          }
          return { ok: false, error: 'Unknown action.' };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      })().then(sendResponse);

      return true;
    });

    if (chrome.commands && chrome.commands.onCommand) {
      chrome.commands.onCommand.addListener(async (command) => {
        try {
          if (command === 'tidy-tabs') {
            const res = await tidyTabs();
            showActionBadge(res.groupedTabs ? String(res.groupedTabs) : 'OK');
          } else if (command === 'close-duplicates') {
            const res = await closeDuplicates();
            showActionBadge(res.closedCount ? String(res.closedCount) : '0');
          } else if (command === 'park-inactive') {
            const res = await parkInactiveTabs();
            showActionBadge(res.parkedCount ? String(res.parkedCount) : '0');
          } else if (command === 'expand-all') {
            const res = await expandAll();
            showActionBadge(res.expandedCount ? String(res.expandedCount) : 'OK');
          } else if (command === 'collapse-all') {
            const res = await collapseAll();
            showActionBadge(res.collapsedCount ? String(res.collapsedCount) : 'OK');
          } else if (command === 'ungroup-all') {
            const res = await ungroupAll();
            showActionBadge(res.ungroupedCount ? String(res.ungroupedCount) : '0');
          }
        } catch (_) {
          // Ignore command execution failures if no window is focused
        }
      });
    }

    if (chrome.tabs && chrome.tabs.onUpdated) {
      chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
        if (changeInfo && typeof changeInfo.groupId === 'number') {
          handleUserGroupChange(tabId, changeInfo.groupId).catch(() => {});
        }
        if (
          changeInfo &&
          changeInfo.status === 'complete' &&
          tab &&
          !tab.pinned &&
          (typeof tab.groupId !== 'number' || tab.groupId === -1) &&
          !C.isInternalUrl(tab.url || tab.pendingUrl || '')
        ) {
          scheduleAutoTidyForWindow(tab.windowId);
        }
      });
    }

    if (chrome.tabs && chrome.tabs.onRemoved) {
      chrome.tabs.onRemoved.addListener((tabId) => {
        selfMovingTabs.delete(tabId);
        withTrackingLock(async () => {
          const state = await S.loadState();
          if (state.tracking.tabLastGroup[String(tabId)]) {
            const tracking = {
              ownedGroups: { ...state.tracking.ownedGroups },
              tabLastGroup: { ...state.tracking.tabLastGroup }
            };
            delete tracking.tabLastGroup[String(tabId)];
            await S.saveState({ tracking });
          }
        }).catch(() => {});
      });
    }

    if (chrome.tabGroups && chrome.tabGroups.onRemoved) {
      chrome.tabGroups.onRemoved.addListener((group) => {
        if (!group) return;
        withTrackingLock(async () => {
          const state = await S.loadState();
          if (state.tracking.ownedGroups[String(group.id)]) {
            const tracking = {
              ownedGroups: { ...state.tracking.ownedGroups },
              tabLastGroup: { ...state.tracking.tabLastGroup }
            };
            delete tracking.ownedGroups[String(group.id)];
            await S.saveState({ tracking });
          }
        }).catch(() => {});
      });
    }

    if (chrome.tabGroups && chrome.tabGroups.onUpdated) {
      chrome.tabGroups.onUpdated.addListener((group) => {
        if (!group) return;
        withTrackingLock(async () => {
          const state = await S.loadState();
          const key = String(group.id);
          if (state.tracking.ownedGroups[key]) {
            const title = (group.title || '').trim();
            const resolvedCategoryId = C.resolveGroupTitleToCategory(title, state.categories) ||
              state.tracking.ownedGroups[key].categoryId;
            const tracking = {
              ownedGroups: {
                ...state.tracking.ownedGroups,
                [key]: { title, categoryId: resolvedCategoryId }
              },
              tabLastGroup: { ...state.tracking.tabLastGroup }
            };
            await S.saveState({ tracking });
          }
        }).catch(() => {});
      });
    }
  }

  registerListeners();

  root.TabTidyBackground = {
    tidyTabs,
    closeDuplicates,
    parkInactiveTabs,
    ungroupAll,
    ungroupGroup,
    moveTab,
    stashGroup,
    restoreStashedGroup,
    deleteStashedGroup,
    closeTab,
    acceptSuggestion,
    reSortWindow,
    syncAutoParkAlarm,
    handleAutoParkAlarm,
    undoLastAction,
    getLastUndo,
    expandAll,
    collapseAll,
    handleUserGroupChange,
    pruneStaleTracking,
    isTabGroupsAvailable,
    collapseInactiveInWindow
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
