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

  function tabGroupsMove(groupId, moveProperties) {
    return new Promise((resolve) => {
      if (!chrome.tabGroups || typeof chrome.tabGroups.move !== 'function') {
        resolve(null);
        return;
      }
      chrome.tabGroups.move(groupId, moveProperties, (group) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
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

  const UNDO_STACK_KEY = 'tabtidy_undo_stack_v2';
  const MAX_UNDO_STACK = 5;
  let memoryUndoStack = [];

  function sessionGet(key) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session &&
          typeof chrome.storage.session.get === 'function') {
        chrome.storage.session.get(key, (res) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(memoryUndoStack);
            return;
          }
          resolve((res && res[key]) || null);
        });
        return;
      }
      resolve(memoryUndoStack);
    });
  }

  function sessionSet(key, val) {
    memoryUndoStack = Array.isArray(val) ? val : [];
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
    memoryUndoStack = [];
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session &&
          typeof chrome.storage.session.remove === 'function') {
        chrome.storage.session.remove(key, () => resolve());
        return;
      }
      resolve();
    });
  }

  async function getUndoStack() {
    const raw = await sessionGet(UNDO_STACK_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter((e) => e && typeof e === 'object').slice(-MAX_UNDO_STACK);
  }

  async function saveUndoStack(stack) {
    const trimmed = Array.isArray(stack) ? stack.slice(-MAX_UNDO_STACK) : [];
    if (trimmed.length === 0) {
      await sessionRemove(UNDO_STACK_KEY);
    } else {
      await sessionSet(UNDO_STACK_KEY, trimmed);
    }
  }

  async function pushUndo(entry) {
    if (!entry || typeof entry !== 'object') return;
    const stack = await getUndoStack();
    stack.push({ ...entry, createdAt: Date.now() });
    await saveUndoStack(stack);
  }

  async function getLastUndo(_windowId) {
    const stack = await getUndoStack();
    return stack.length > 0 ? stack[stack.length - 1] : null;
  }

  async function clearUndoStack() {
    await sessionRemove(UNDO_STACK_KEY);
  }

  async function tabsCreateWithFallback(preferredWindowId, fallbackWindowId, props) {
    const targetWid = typeof preferredWindowId === 'number' && preferredWindowId >= 0
      ? preferredWindowId
      : fallbackWindowId;
    try {
      return await tabsCreate({ ...props, windowId: targetWid });
    } catch (err) {
      if (targetWid !== fallbackWindowId && typeof fallbackWindowId === 'number' && fallbackWindowId >= 0) {
        return await tabsCreate({ ...props, windowId: fallbackWindowId });
      }
      throw err;
    }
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

  async function collectDeepMetadata(tabs, options) {
    const includeGrouped = Boolean(options && options.includeGrouped);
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
      if (!includeGrouped && typeof tab.groupId === 'number' && tab.groupId !== -1) return false;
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

  async function tidyTabs(rawWindowId, scope, options) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const recordUndo = !(options && options.recordUndo === false);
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
    if (recordUndo && allNewIds.length > 0 && typeof activeWid === 'number') {
      await pushUndo({
        type: 'tidy',
        label: 'Undo tidy',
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

    const groupById = new Map();
    if (isTabGroupsAvailable()) {
      const allGroups = activeScope === 'all' && windowIds.length > 1
        ? await tabGroupsQuery({})
        : await tabGroupsQuery({ windowId: windowIds[0] });
      for (const g of allGroups) {
        if (g && typeof g.id === 'number') groupById.set(g.id, g);
      }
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
            const gInfo = typeof tab.groupId === 'number' && tab.groupId !== -1 ? groupById.get(tab.groupId) : null;
            closedTabs.push({
              url: rawUrl,
              pinned: Boolean(tab.pinned),
              groupId: typeof tab.groupId === 'number' ? tab.groupId : -1,
              groupTitle: gInfo && gInfo.title ? gInfo.title.trim() : '',
              groupColor: gInfo && C.VALID_GROUP_COLORS.includes(gInfo.color) ? gInfo.color : 'grey',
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
      await pushUndo({
        type: 'closeDuplicates',
        label: 'Undo close duplicates',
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

  async function ungroupAll(rawWindowId, scope) {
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
    const winSet = new Set(windowIds);

    const [tabs, groups] = activeScope === 'all' && windowIds.length > 1
      ? await Promise.all([
          tabsQuery({}).then((all) => all.filter((t) => winSet.has(t.windowId))),
          tabGroupsQuery({}).then((all) => all.filter((g) => winSet.has(g.windowId)))
        ])
      : await Promise.all([
          tabsQuery({ windowId: windowIds[0] }),
          tabGroupsQuery({ windowId: windowIds[0] })
        ]);

    const groupedTabs = tabs.filter((t) => typeof t.groupId === 'number' && t.groupId !== -1);
    const groupedTabIds = groupedTabs.map((t) => t.id);

    if (groupedTabIds.length === 0) {
      return {
        ok: true,
        ungroupedCount: 0,
        message: 'No grouped tabs to ungroup.'
      };
    }

    const tabsByGroup = new Map();
    for (const t of groupedTabs) {
      if (!tabsByGroup.has(t.groupId)) tabsByGroup.set(t.groupId, []);
      tabsByGroup.get(t.groupId).push(t.id);
    }
    const undoGroups = [];
    const affectedGroupIds = new Set();
    for (const g of groups) {
      const gTabIds = tabsByGroup.get(g.id);
      if (!gTabIds || gTabIds.length === 0) continue;
      affectedGroupIds.add(String(g.id));
      const ownedInfo = state.tracking.ownedGroups[String(g.id)];
      undoGroups.push({
        windowId: g.windowId,
        title: g.title ? g.title.trim() : '',
        color: C.VALID_GROUP_COLORS.includes(g.color) ? g.color : 'grey',
        collapsed: Boolean(g.collapsed),
        owned: Boolean(ownedInfo),
        categoryId: (ownedInfo && ownedInfo.categoryId)
          || C.resolveGroupTitleToCategory(g.title || '', state.categories)
          || 'other',
        tabIds: gTabIds
      });
    }

    isSelfActionActive += 1;
    try {
      markSelfMove(groupedTabIds, -1);
      await tabsUngroup(groupedTabIds);
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    await withTrackingLock(async () => {
      const latest = await S.loadState();
      const tracking = {
        ownedGroups: { ...latest.tracking.ownedGroups },
        tabLastGroup: { ...latest.tracking.tabLastGroup }
      };
      for (const gidStr of affectedGroupIds) {
        delete tracking.ownedGroups[gidStr];
      }
      for (const tabId of groupedTabIds) {
        delete tracking.tabLastGroup[String(tabId)];
      }
      await S.saveState({ tracking });
    });

    const activeWid = await resolveWindowId(rawWindowId).catch(() => windowIds[0]);
    if (undoGroups.length > 0) {
      await pushUndo({
        type: 'ungroupAll',
        label: 'Undo ungroup all',
        windowId: activeWid,
        groups: undoGroups
      });
    }

    const noun = groupedTabIds.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      ungroupedCount: groupedTabIds.length,
      message: `Ungrouped ${groupedTabIds.length} ${noun}`
    };
  }

  async function setAllGroupsCollapsed(rawWindowId, collapsed, scope) {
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
    const winSet = new Set(windowIds);
    const groups = activeScope === 'all' && windowIds.length > 1
      ? (await tabGroupsQuery({})).filter((g) => winSet.has(g.windowId))
      : await tabGroupsQuery({ windowId: windowIds[0] });

    if (groups.length === 0) {
      return {
        ok: true,
        ...(collapsed ? { collapsedCount: 0 } : { expandedCount: 0 }),
        message: windowIds.length > 1 ? 'No tab groups across open windows.' : 'No tab groups in this window.'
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

  function expandAll(rawWindowId, scope) {
    return setAllGroupsCollapsed(rawWindowId, false, scope);
  }

  function collapseAll(rawWindowId, scope) {
    return setAllGroupsCollapsed(rawWindowId, true, scope);
  }

  async function recordGroupChangeLocked(tabId, newGroupId, preloadedTab, options) {
    const state = await S.loadState();
    const tracking = {
      ownedGroups: { ...state.tracking.ownedGroups },
      tabLastGroup: { ...state.tracking.tabLastGroup }
    };

    const tab = preloadedTab || await tabsGet(tabId);
    const url = tab ? (tab.url || tab.pendingUrl || '') : '';
    const domain = C.extractDomain(url);
    const shouldLearn = options && typeof options.learn === 'boolean'
      ? (options.learn && Boolean(domain))
      : (Boolean(domain) && !C.isMultiPurposeDomain(domain));
    let learnedDomain = '';

    if (newGroupId === -1) {
      if (shouldLearn) {
        await S.setLearnedRule(domain, { categoryId: '__ungrouped__' });
        learnedDomain = domain;
      }
      tracking.tabLastGroup[String(tabId)] = {
        groupId: -1,
        categoryId: '__ungrouped__',
        groupTitle: '',
        managed: true
      };
      await S.saveState({ tracking });
      return { groupTitle: '', categoryId: '__ungrouped__', domain, learnedDomain };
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

    if (shouldLearn) {
      if (targetCategoryId) {
        await S.setLearnedRule(domain, { categoryId: targetCategoryId });
        learnedDomain = domain;
      } else if (targetTitle) {
        await S.setLearnedRule(domain, {
          categoryId: 'other',
          customGroupTitle: targetTitle,
          customGroupColor: targetColor
        });
        learnedDomain = domain;
      }
    }

    tracking.tabLastGroup[String(tabId)] = {
      groupId: newGroupId,
      categoryId: targetCategoryId || 'other',
      groupTitle: targetTitle,
      managed: true
    };
    await S.saveState({ tracking });
    return { groupTitle: targetTitle, categoryId: targetCategoryId || 'other', domain, learnedDomain };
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
    const [tabs, groupInfo, preState] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsGet(targetGroupId),
      S.loadState()
    ]);
    const tabIds = tabs.filter((t) => t.groupId === targetGroupId).map((t) => t.id);

    if (tabIds.length === 0) {
      return {
        ok: true,
        ungroupedCount: 0,
        message: 'No tabs in that group.'
      };
    }

    const ownedInfo = preState.tracking.ownedGroups[String(targetGroupId)];
    const undoTitle = groupInfo && groupInfo.title ? groupInfo.title.trim() : '';
    const undoColor = groupInfo && C.VALID_GROUP_COLORS.includes(groupInfo.color) ? groupInfo.color : 'grey';
    const undoCollapsed = Boolean(groupInfo && groupInfo.collapsed);
    const undoCategoryId = (ownedInfo && ownedInfo.categoryId)
      || C.resolveGroupTitleToCategory(undoTitle, preState.categories)
      || 'other';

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

    await pushUndo({
      type: 'ungroupGroup',
      label: 'Undo ungroup',
      windowId,
      title: undoTitle,
      color: undoColor,
      collapsed: undoCollapsed,
      owned: Boolean(ownedInfo),
      categoryId: undoCategoryId,
      tabIds
    });

    const rawName = groupInfo && groupInfo.title ? C.stripEmojiPrefix(groupInfo.title.trim()) : '';
    const noun = tabIds.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      ungroupedCount: tabIds.length,
      message: rawName ? `Ungrouped ${tabIds.length} ${noun} from ${rawName}` : `Ungrouped ${tabIds.length} ${noun}`
    };
  }

  async function moveTab(arg1, arg2, arg3) {
    let opts;
    if (arg1 && typeof arg1 === 'object') {
      opts = arg1;
    } else if (arg3 && typeof arg3 === 'object') {
      opts = { ...arg3, windowId: arg1, tabId: arg2 };
    } else {
      opts = { windowId: arg1, tabId: arg2, targetGroupId: arg3 };
    }

    const tabId = Number(opts.tabId);
    if (!Number.isFinite(tabId) || tabId < 0) {
      return { ok: false, error: 'Invalid tab.' };
    }

    const tab = await tabsGet(tabId);
    if (!tab) {
      return { ok: false, error: 'Tab not found.' };
    }

    const windowId = typeof tab.windowId === 'number' && tab.windowId >= 0
      ? tab.windowId
      : await resolveWindowId(opts.windowId);
    const url = tab.url || tab.pendingUrl || '';
    const domain = C.extractDomain(url);
    const shouldLearn = typeof opts.learn === 'boolean'
      ? (opts.learn && Boolean(domain))
      : (Boolean(domain) && !C.isMultiPurposeDomain(domain));

    const hasNewGroup = Boolean(opts.newGroup && typeof opts.newGroup === 'object');
    const hasCategory = typeof opts.targetCategoryId === 'string' && opts.targetCategoryId.length > 0;
    const isUngroup = (!hasNewGroup && opts.targetCategoryId === '__ungrouped__') ||
      (!hasNewGroup && !hasCategory && Number(opts.targetGroupId) === -1);

    if (isUngroup) {
      isSelfActionActive += 1;
      try {
        markSelfMove([tabId], -1);
        await tabsUngroup([tabId]);
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }
      const info = await withTrackingLock(() => recordGroupChangeLocked(tabId, -1, tab, { learn: shouldLearn }));
      return {
        ok: true,
        groupId: -1,
        groupTitle: '',
        categoryId: '__ungrouped__',
        learnedDomain: info.learnedDomain,
        message: `Ungrouped "${(tab.title || 'tab').slice(0, 32)}"`
      };
    }

    if (!isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }

    if (hasNewGroup) {
      const rawName = String(opts.newGroup.name || '').trim();
      if (!rawName) {
        return { ok: false, error: 'Group name is required.' };
      }
      const color = C.VALID_GROUP_COLORS.includes(opts.newGroup.color) ? opts.newGroup.color : 'grey';
      const customEmoji = typeof opts.newGroup.emoji === 'string' ? opts.newGroup.emoji.trim() : '';
      const emoji = customEmoji || C.autoPickEmoji(rawName, domain);
      const saveAsCategory = Boolean(opts.newGroup.saveAsCategory);

      let groupTitle;
      let groupColor = color;
      let categoryId = 'other';

      if (saveAsCategory) {
        const newCat = await S.addCategory(rawName, emoji, color);
        if (!newCat) {
          return { ok: false, error: 'Could not create category.' };
        }
        groupTitle = C.formatGroupTitle(newCat);
        groupColor = newCat.color;
        categoryId = newCat.id;
      } else {
        const stripped = C.stripEmojiPrefix(rawName);
        groupTitle = stripped !== rawName ? rawName : `${emoji} ${rawName}`;
      }

      let gid;
      isSelfActionActive += 1;
      try {
        markSelfMove([tabId], null);
        gid = await tabsGroup({ createProperties: { windowId }, tabIds: [tabId] });
        markSelfMove([tabId], gid);
        await tabGroupsUpdate(gid, { title: groupTitle, color: groupColor });
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      let learnedDomain = '';
      await withTrackingLock(async () => {
        const latest = await S.loadState();
        const tracking = {
          ownedGroups: { ...latest.tracking.ownedGroups },
          tabLastGroup: { ...latest.tracking.tabLastGroup }
        };
        if (saveAsCategory) {
          tracking.ownedGroups[String(gid)] = { title: groupTitle, categoryId };
        }
        tracking.tabLastGroup[String(tabId)] = {
          groupId: gid,
          categoryId,
          groupTitle,
          managed: true
        };
        if (shouldLearn) {
          if (saveAsCategory) {
            await S.setLearnedRule(domain, { categoryId });
          } else {
            await S.setLearnedRule(domain, {
              categoryId: 'other',
              customGroupTitle: groupTitle,
              customGroupColor: groupColor
            });
          }
          learnedDomain = domain;
        }
        await S.saveState({ tracking });
      });

      return {
        ok: true,
        groupId: gid,
        groupTitle,
        categoryId,
        learnedDomain,
        message: `Moved tab → ${groupTitle}`
      };
    }

    if (hasCategory) {
      const state = await S.loadState();
      const cat = state.categories.find((c) => c.id === opts.targetCategoryId);
      if (!cat) {
        return { ok: false, error: 'Category not found.' };
      }
      const targetTitle = C.formatGroupTitle(cat);
      const targetColor = C.VALID_GROUP_COLORS.includes(cat.color) ? cat.color : 'grey';
      const existingGroups = await tabGroupsQuery({ windowId });
      const matchingGroup = existingGroups.find((g) => {
        if (!g) return false;
        const owned = state.tracking.ownedGroups[String(g.id)];
        if (owned && owned.categoryId === cat.id) return true;
        const gTitle = (g.title || '').trim();
        return gTitle === targetTitle.trim() || C.resolveGroupTitleToCategory(gTitle, state.categories) === cat.id;
      });

      let gid;
      let groupTitle = targetTitle;
      isSelfActionActive += 1;
      try {
        if (matchingGroup) {
          markSelfMove([tabId], matchingGroup.id);
          gid = await tabsGroup({ groupId: matchingGroup.id, tabIds: [tabId] });
          groupTitle = (matchingGroup.title || targetTitle).trim();
        } else {
          markSelfMove([tabId], null);
          gid = await tabsGroup({ createProperties: { windowId }, tabIds: [tabId] });
          markSelfMove([tabId], gid);
          await tabGroupsUpdate(gid, { title: targetTitle, color: targetColor });
        }
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      let learnedDomain = '';
      await withTrackingLock(async () => {
        const latest = await S.loadState();
        const tracking = {
          ownedGroups: {
            ...latest.tracking.ownedGroups,
            [String(gid)]: { title: groupTitle, categoryId: cat.id }
          },
          tabLastGroup: {
            ...latest.tracking.tabLastGroup,
            [String(tabId)]: {
              groupId: gid,
              categoryId: cat.id,
              groupTitle,
              managed: true
            }
          }
        };
        if (shouldLearn) {
          await S.setLearnedRule(domain, { categoryId: cat.id });
          learnedDomain = domain;
        }
        await S.saveState({ tracking });
      });

      return {
        ok: true,
        groupId: gid,
        groupTitle,
        categoryId: cat.id,
        learnedDomain,
        message: `Moved tab → ${groupTitle}`
      };
    }

    const targetGroupId = Number(opts.targetGroupId);
    if (!Number.isFinite(targetGroupId) || targetGroupId < 0) {
      return { ok: false, error: 'Invalid move target.' };
    }

    isSelfActionActive += 1;
    try {
      markSelfMove([tabId], targetGroupId);
      await tabsGroup({ groupId: targetGroupId, tabIds: [tabId] });
    } finally {
      isSelfActionActive = Math.max(0, isSelfActionActive - 1);
    }

    const info = await withTrackingLock(() => recordGroupChangeLocked(tabId, targetGroupId, tab, { learn: shouldLearn }));
    return {
      ok: true,
      groupId: targetGroupId,
      groupTitle: info.groupTitle,
      categoryId: info.categoryId,
      learnedDomain: info.learnedDomain,
      message: info.groupTitle ? `Moved tab → ${info.groupTitle}` : 'Moved tab'
    };
  }

  async function deleteLearnedRuleAction(domain) {
    const clean = (domain || '').trim().toLowerCase();
    if (!clean) {
      return { ok: false, error: 'Invalid domain.' };
    }
    await S.deleteLearnedRule(clean);
    return { ok: true, domain: clean, message: `Forgot learned rule for ${clean}` };
  }

  async function renameGroup(_rawWindowId, groupId, title, color) {
    if (!isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }
    const gid = Number(groupId);
    if (!Number.isFinite(gid) || gid < 0) {
      return { ok: false, error: 'Invalid tab group.' };
    }
    const existing = await tabGroupsGet(gid);
    if (!existing) {
      return { ok: false, error: 'Tab group not found.' };
    }

    const updateProps = {};
    if (typeof title === 'string') {
      updateProps.title = title.trim();
    }
    if (color && C.VALID_GROUP_COLORS.includes(color)) {
      updateProps.color = color;
    }
    if (Object.keys(updateProps).length === 0) {
      return { ok: false, error: 'No group changes provided.' };
    }

    const updated = await tabGroupsUpdate(gid, updateProps);
    const nextTitle = updated && typeof updated.title === 'string'
      ? updated.title.trim()
      : (updateProps.title !== undefined ? updateProps.title : (existing.title || '').trim());
    const nextColor = updated && updated.color
      ? updated.color
      : (updateProps.color || existing.color || 'grey');

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const key = String(gid);
      if (state.tracking.ownedGroups[key]) {
        const resolvedCat = C.resolveGroupTitleToCategory(nextTitle, state.categories)
          || state.tracking.ownedGroups[key].categoryId;
        const tracking = {
          ownedGroups: {
            ...state.tracking.ownedGroups,
            [key]: { title: nextTitle, categoryId: resolvedCat }
          },
          tabLastGroup: { ...state.tracking.tabLastGroup }
        };
        await S.saveState({ tracking });
      }
    });

    return {
      ok: true,
      groupId: gid,
      title: nextTitle,
      color: nextColor,
      message: nextTitle ? `Updated group "${nextTitle}"` : 'Updated group'
    };
  }

  async function parkGroup(rawWindowId, groupId) {
    const gid = Number(groupId);
    if (!Number.isFinite(gid) || gid < 0) {
      return { ok: false, error: 'Invalid tab group.' };
    }
    const windowId = await resolveWindowId(rawWindowId);
    const tabs = await tabsQuery({ windowId });
    const groupTabs = tabs.filter((t) => t.groupId === gid);
    const eligible = groupTabs.filter((tab) => C.isTabParkable(tab, 0));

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
        message: 'No inactive tabs to park in this group.'
      };
    }

    const noun = parkedCount === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      parkedCount,
      message: `Parked ${parkedCount} ${noun}`
    };
  }

  async function closeGroup(rawWindowId, groupId) {
    if (!isTabGroupsAvailable()) {
      return { ok: false, error: 'Tab groups are not supported in this browser window.' };
    }
    const gid = Number(groupId);
    if (!Number.isFinite(gid) || gid < 0) {
      return { ok: false, error: 'Invalid tab group.' };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const [tabs, groupInfo] = await Promise.all([
      tabsQuery({ windowId }),
      tabGroupsGet(gid)
    ]);
    const groupTabs = tabs.filter((t) => t.groupId === gid);
    if (groupTabs.length === 0) {
      return { ok: false, error: 'No tabs in that group.' };
    }

    const restorableTabs = [];
    for (const t of groupTabs) {
      const url = t.url || t.pendingUrl || '';
      if (!url || C.isInternalUrl(url)) continue;
      restorableTabs.push({
        url,
        title: t.title || url,
        favIconUrl: t.favIconUrl || ''
      });
    }

    const preState = await S.loadState();
    const wasOwned = Boolean(preState.tracking.ownedGroups && preState.tracking.ownedGroups[String(gid)]);

    const tabIds = groupTabs.map((t) => t.id);
    if (tabIds.length >= tabs.length) {
      await tabsCreate({ windowId, url: 'about:blank', active: true });
    }
    await tabsRemove(tabIds);

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };
      delete tracking.ownedGroups[String(gid)];
      for (const tid of tabIds) {
        delete tracking.tabLastGroup[String(tid)];
      }
      await S.saveState({ tracking });
    });

    const title = (groupInfo && groupInfo.title ? groupInfo.title.trim() : '') || 'Closed group';
    const color = groupInfo && C.VALID_GROUP_COLORS.includes(groupInfo.color) ? groupInfo.color : 'grey';
    if (restorableTabs.length > 0) {
      await pushUndo({
        type: 'closeGroup',
        label: 'Undo close group',
        windowId,
        title,
        color,
        collapsed: Boolean(groupInfo && groupInfo.collapsed),
        owned: wasOwned,
        tabs: restorableTabs
      });
    }

    const displayName = C.stripEmojiPrefix(title) || title;
    const noun = tabIds.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      closedCount: tabIds.length,
      message: `Closed ${displayName} (${tabIds.length} ${noun})`
    };
  }

  async function undoLastAction(rawWindowId) {
    const windowId = await resolveWindowId(rawWindowId);
    const stack = await getUndoStack();
    if (stack.length === 0) {
      return { ok: false, error: 'Nothing to undo.' };
    }

    const entry = stack.pop();
    await saveUndoStack(stack);
    const nextTop = stack.length > 0 ? stack[stack.length - 1] : null;
    const undoMeta = {
      undoAvailable: stack.length > 0,
      undoCount: stack.length,
      undoLabel: nextTop ? (nextTop.label || 'Undo') : ''
    };

    if (entry.type === 'tidy') {
      if (!isTabGroupsAvailable()) {
        return { ok: false, error: 'Tab groups are not supported in this browser window.', ...undoMeta };
      }
      const tabs = await tabsQuery({});
      const idSet = new Set(Array.isArray(entry.tabIds) ? entry.tabIds : []);
      const stillGrouped = tabs
        .filter((t) => idSet.has(t.id) && typeof t.groupId === 'number' && t.groupId !== -1)
        .map((t) => t.id);

      if (stillGrouped.length === 0) {
        return { ok: true, actionType: 'tidy', undoneCount: 0, message: 'Nothing left to undo.', ...undoMeta };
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
        message: `Undid tidy — ungrouped ${stillGrouped.length} ${noun}`,
        ...undoMeta
      };
    }

    if (entry.type === 'closeDuplicates') {
      const items = Array.isArray(entry.closedTabs) ? entry.closedTabs : [];
      if (items.length === 0) {
        return { ok: true, actionType: 'closeDuplicates', restoredCount: 0, message: 'Nothing left to restore.', ...undoMeta };
      }

      const settled = await Promise.allSettled(
        items.map((item) => tabsCreateWithFallback(item.windowId, windowId, {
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
          const createdWinId = typeof outcome.value.windowId === 'number' ? outcome.value.windowId : windowId;
          if (typeof origGid === 'number' && origGid !== -1 && !items[idx].pinned) {
            if (!regroupByGid.has(origGid)) {
              regroupByGid.set(origGid, { windowId: createdWinId, tabIds: [] });
            }
            regroupByGid.get(origGid).tabIds.push(outcome.value.id);
          }
        }
      });

      if (regroupByGid.size > 0 && isTabGroupsAvailable()) {
        const liveGroups = await tabGroupsQuery({});
        const liveGroupMap = new Map(liveGroups.map((g) => [g.id, g]));
        isSelfActionActive += 1;
        try {
          for (const [origGid, info] of regroupByGid.entries()) {
            const liveGroup = liveGroupMap.get(origGid);
            if (!liveGroup || liveGroup.windowId !== info.windowId || info.tabIds.length === 0) continue;
            markSelfMove(info.tabIds, origGid);
            await tabsGroup({ groupId: origGid, tabIds: info.tabIds }).catch(() => {});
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
        message: `Reopened ${restoredCount} duplicate ${noun}`,
        ...undoMeta
      };
    }

    if (entry.type === 'stashGroup') {
      const stillInStash = entry.stashId ? await S.removeStashedGroup(entry.stashId) : null;
      const source = stillInStash || entry;
      const recreated = await recreateTabsAsGroup(
        entry.windowId,
        source.title,
        source.color,
        source.tabs || [],
        windowId,
        { owned: Boolean(entry.owned) }
      );
      const displayName = C.stripEmojiPrefix(source.title || '') || source.title || 'group';
      const noun = recreated.restoredCount === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: 'stashGroup',
        restoredCount: recreated.restoredCount,
        groupId: recreated.groupId,
        message: `Restored ${displayName} (${recreated.restoredCount} ${noun})`,
        ...undoMeta
      };
    }

    if (entry.type === 'deleteStashedGroup') {
      const restored = entry.record ? await S.addStashedGroup(entry.record) : null;
      if (!restored) {
        return { ok: true, actionType: 'deleteStashedGroup', message: 'Nothing left to restore.', ...undoMeta };
      }
      const displayName = C.stripEmojiPrefix(restored.title || '') || restored.title || 'stashed group';
      return {
        ok: true,
        actionType: 'deleteStashedGroup',
        stashId: restored.id,
        message: `Restored stashed group "${displayName}"`,
        ...undoMeta
      };
    }

    if (entry.type === 'ungroupAll' || entry.type === 'ungroupGroup') {
      if (!isTabGroupsAvailable()) {
        return { ok: false, error: 'Tab groups are not supported in this browser window.', ...undoMeta };
      }
      const savedGroups = entry.type === 'ungroupAll'
        ? (Array.isArray(entry.groups) ? entry.groups : [])
        : [entry];
      const allTabs = await tabsQuery({});
      const tabById = new Map(allTabs.map((t) => [t.id, t]));

      let restoredGroups = 0;
      let restoredTabs = 0;
      let lastGroupId = -1;
      const trackingUpdates = [];

      isSelfActionActive += 1;
      try {
        for (const sg of savedGroups) {
          const liveIds = (Array.isArray(sg.tabIds) ? sg.tabIds : [])
            .filter((tid) => {
              const t = tabById.get(tid);
              return t && !t.pinned;
            });
          if (liveIds.length === 0) continue;
          const byWin = new Map();
          for (const tid of liveIds) {
            const wid = tabById.get(tid).windowId;
            if (!byWin.has(wid)) byWin.set(wid, []);
            byWin.get(wid).push(tid);
          }
          for (const [wid, winTabIds] of byWin.entries()) {
            markSelfMove(winTabIds, null);
            const gid = await tabsGroup({ createProperties: { windowId: wid }, tabIds: winTabIds });
            markSelfMove(winTabIds, gid);
            await tabGroupsUpdate(gid, {
              title: sg.title || '',
              color: C.VALID_GROUP_COLORS.includes(sg.color) ? sg.color : 'grey',
              collapsed: Boolean(sg.collapsed)
            });
            lastGroupId = gid;
            restoredGroups += 1;
            restoredTabs += winTabIds.length;
            trackingUpdates.push({
              groupId: gid,
              title: sg.title || '',
              categoryId: sg.categoryId || 'other',
              owned: Boolean(sg.owned),
              tabIds: winTabIds
            });
          }
        }
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      if (trackingUpdates.length > 0) {
        await withTrackingLock(async () => {
          const state = await S.loadState();
          const tracking = {
            ownedGroups: { ...state.tracking.ownedGroups },
            tabLastGroup: { ...state.tracking.tabLastGroup }
          };
          for (const item of trackingUpdates) {
            if (item.owned) {
              tracking.ownedGroups[String(item.groupId)] = { title: item.title, categoryId: item.categoryId };
            }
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

      const noun = restoredTabs === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: entry.type,
        restoredGroups,
        restoredTabs,
        groupId: lastGroupId,
        message: restoredTabs > 0
          ? `Restored ${restoredTabs} ${noun} into ${restoredGroups} ${restoredGroups === 1 ? 'group' : 'groups'}`
          : 'Nothing left to restore.',
        ...undoMeta
      };
    }

    if (entry.type === 'reSort') {
      if (!isTabGroupsAvailable()) {
        return { ok: false, error: 'Tab groups are not supported in this browser window.', ...undoMeta };
      }
      const winSnaps = Array.isArray(entry.windows) ? entry.windows : [];
      let restoredTabs = 0;
      const trackingUpdates = [];
      const ungroupedIds = [];

      for (const ws of winSnaps) {
        const [liveTabs, liveGroups] = await Promise.all([
          tabsQuery({ windowId: ws.windowId }),
          tabGroupsQuery({ windowId: ws.windowId })
        ]);
        if (liveTabs.length === 0) continue;
        const liveTabMap = new Map(liveTabs.map((t) => [t.id, t]));
        const liveGroupIds = new Set(liveGroups.map((g) => g.id));
        const snapTabs = Array.isArray(ws.tabs) ? ws.tabs : [];
        const snapGroups = Array.isArray(ws.groups) ? ws.groups : [];

        isSelfActionActive += 1;
        try {
          const toUngroup = snapTabs
            .filter((st) => st.groupId === -1)
            .map((st) => liveTabMap.get(st.id))
            .filter((lt) => lt && !lt.pinned && typeof lt.groupId === 'number' && lt.groupId !== -1)
            .map((lt) => lt.id);
          if (toUngroup.length > 0) {
            markSelfMove(toUngroup, -1);
            await tabsUngroup(toUngroup);
            ungroupedIds.push(...toUngroup);
            restoredTabs += toUngroup.length;
          }

          for (const sg of snapGroups) {
            const memberIds = snapTabs
              .filter((st) => st.groupId === sg.id)
              .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
              .map((st) => st.id)
              .filter((id) => {
                const lt = liveTabMap.get(id);
                return lt && !lt.pinned;
              });
            if (memberIds.length === 0) continue;

            let gid;
            if (liveGroupIds.has(sg.id)) {
              try {
                markSelfMove(memberIds, sg.id);
                gid = await tabsGroup({ groupId: sg.id, tabIds: memberIds });
              } catch (_) {
                markSelfMove(memberIds, null);
                gid = await tabsGroup({ createProperties: { windowId: ws.windowId }, tabIds: memberIds });
                markSelfMove(memberIds, gid);
              }
            } else {
              markSelfMove(memberIds, null);
              gid = await tabsGroup({ createProperties: { windowId: ws.windowId }, tabIds: memberIds });
              markSelfMove(memberIds, gid);
            }
            await tabGroupsUpdate(gid, {
              title: sg.title || '',
              color: C.VALID_GROUP_COLORS.includes(sg.color) ? sg.color : 'grey',
              collapsed: Boolean(sg.collapsed)
            });
            restoredTabs += memberIds.length;
            trackingUpdates.push({
              groupId: gid,
              title: sg.title || '',
              categoryId: sg.categoryId || 'other',
              owned: Boolean(sg.owned),
              tabIds: memberIds
            });
          }

          const pinnedCount = liveTabs.filter((t) => t && t.pinned).length;
          const orderedIds = snapTabs
            .filter((st) => !st.pinned && liveTabMap.has(st.id))
            .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
            .map((st) => st.id);
          if (orderedIds.length > 0) {
            await tabsMove(orderedIds, { index: pinnedCount });
          }
        } finally {
          isSelfActionActive = Math.max(0, isSelfActionActive - 1);
        }
      }

      await withTrackingLock(async () => {
        const state = await S.loadState();
        const tracking = {
          ownedGroups: { ...state.tracking.ownedGroups },
          tabLastGroup: { ...state.tracking.tabLastGroup }
        };
        for (const tid of ungroupedIds) {
          delete tracking.tabLastGroup[String(tid)];
        }
        for (const item of trackingUpdates) {
          if (item.owned) {
            tracking.ownedGroups[String(item.groupId)] = { title: item.title, categoryId: item.categoryId };
          }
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

      return {
        ok: true,
        actionType: 'reSort',
        restoredTabs,
        message: restoredTabs > 0 ? 'Undid re-sort' : 'Nothing left to undo.',
        ...undoMeta
      };
    }

    if (entry.type === 'closeTab') {
      const t = entry.tab;
      if (!t || !t.url || C.isInternalUrl(t.url)) {
        return { ok: true, actionType: 'closeTab', restoredCount: 0, message: 'Nothing left to restore.', ...undoMeta };
      }
      const created = await tabsCreateWithFallback(entry.windowId, windowId, {
        url: t.url,
        pinned: Boolean(t.pinned),
        active: false
      });
      const createdWid = created && typeof created.windowId === 'number' ? created.windowId : windowId;
      if (created && typeof created.id === 'number' && !t.pinned && t.groupId !== -1 && isTabGroupsAvailable()) {
        const liveGroups = await tabGroupsQuery({ windowId: createdWid });
        const byId = liveGroups.find((g) => g.id === t.groupId);
        const byTitle = !byId && t.groupTitle
          ? liveGroups.find((g) => g && g.title && g.title.trim() === t.groupTitle.trim())
          : null;
        const targetGrp = byId || byTitle;
        isSelfActionActive += 1;
        try {
          if (targetGrp) {
            markSelfMove([created.id], targetGrp.id);
            await tabsGroup({ groupId: targetGrp.id, tabIds: [created.id] });
          } else if (t.groupTitle) {
            markSelfMove([created.id], null);
            const gid = await tabsGroup({ createProperties: { windowId: createdWid }, tabIds: [created.id] });
            markSelfMove([created.id], gid);
            await tabGroupsUpdate(gid, {
              title: t.groupTitle,
              color: C.VALID_GROUP_COLORS.includes(t.groupColor) ? t.groupColor : 'grey'
            });
          }
        } finally {
          isSelfActionActive = Math.max(0, isSelfActionActive - 1);
        }
      }
      return {
        ok: true,
        actionType: 'closeTab',
        restoredCount: created ? 1 : 0,
        tabId: created ? created.id : null,
        message: 'Reopened closed tab',
        ...undoMeta
      };
    }

    if (entry.type === 'closeGroup') {
      const recreated = await recreateTabsAsGroup(
        entry.windowId,
        entry.title,
        entry.color,
        entry.tabs || [],
        windowId,
        { owned: Boolean(entry.owned) }
      );
      if (recreated.groupId !== -1 && entry.collapsed && isTabGroupsAvailable()) {
        await tabGroupsUpdate(recreated.groupId, { collapsed: true }).catch(() => {});
      }
      const displayName = C.stripEmojiPrefix(entry.title || '') || entry.title || 'group';
      const noun = recreated.restoredCount === 1 ? 'tab' : 'tabs';
      return {
        ok: true,
        actionType: 'closeGroup',
        restoredCount: recreated.restoredCount,
        groupId: recreated.groupId,
        message: `Reopened ${displayName} (${recreated.restoredCount} ${noun})`,
        ...undoMeta
      };
    }

    return { ok: false, error: 'Nothing to undo.', ...undoMeta };
  }

  async function recreateTabsAsGroup(preferredWindowId, title, color, tabItems, fallbackWindowId, options) {
    const items = Array.isArray(tabItems) ? tabItems.filter((t) => t && t.url && !C.isInternalUrl(t.url)) : [];
    if (items.length === 0) return { restoredCount: 0, groupId: -1 };

    const fbWid = typeof fallbackWindowId === 'number' ? fallbackWindowId : preferredWindowId;
    const settled = await Promise.allSettled(
      items.map((item) => tabsCreateWithFallback(preferredWindowId, fbWid, { url: item.url, active: false }))
    );
    const createdIds = [];
    let actualWindowId = typeof preferredWindowId === 'number' ? preferredWindowId : fbWid;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled' && outcome.value && typeof outcome.value.id === 'number') {
        createdIds.push(outcome.value.id);
        if (typeof outcome.value.windowId === 'number') {
          actualWindowId = outcome.value.windowId;
        }
      }
    }

    let groupId = -1;
    if (createdIds.length > 0 && isTabGroupsAvailable()) {
      const safeTitle = (title || 'Saved group').trim();
      const safeColor = C.VALID_GROUP_COLORS.includes(color) ? color : 'grey';
      isSelfActionActive += 1;
      try {
        markSelfMove(createdIds, null);
        groupId = await tabsGroup({ createProperties: { windowId: actualWindowId }, tabIds: createdIds });
        markSelfMove(createdIds, groupId);
        await tabGroupsUpdate(groupId, { title: safeTitle, color: safeColor });
      } finally {
        isSelfActionActive = Math.max(0, isSelfActionActive - 1);
      }

      const explicitOwned = Boolean(options && options.owned);
      await withTrackingLock(async () => {
        const state = await S.loadState();
        const resolvedCategoryId = C.resolveGroupTitleToCategory(safeTitle, state.categories);
        const categoryId = resolvedCategoryId || 'other';
        const nextOwnedGroups = { ...state.tracking.ownedGroups };
        if (resolvedCategoryId || explicitOwned) {
          nextOwnedGroups[String(groupId)] = { title: safeTitle, categoryId };
        }
        const tracking = {
          ownedGroups: nextOwnedGroups,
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
    const stashableTabIds = [];
    for (const t of groupTabs) {
      const url = t.url || t.pendingUrl || '';
      if (!url || C.isInternalUrl(url)) continue;
      stashableTabs.push({
        url,
        title: t.title || url,
        favIconUrl: t.favIconUrl || ''
      });
      stashableTabIds.push(t.id);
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

    const preState = await S.loadState();
    const wasOwned = Boolean(preState.tracking.ownedGroups && preState.tracking.ownedGroups[String(targetGroupId)]);

    if (stashableTabIds.length >= tabs.length) {
      await tabsCreate({ windowId, url: 'about:blank', active: true });
    }
    await tabsRemove(stashableTabIds);

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };
      if (stashableTabIds.length === groupTabs.length) {
        delete tracking.ownedGroups[String(targetGroupId)];
      }
      for (const tid of stashableTabIds) {
        delete tracking.tabLastGroup[String(tid)];
      }
      await S.saveState({ tracking });
    });

    await pushUndo({
      type: 'stashGroup',
      label: 'Undo stash',
      windowId,
      stashId: record.id,
      title: record.title,
      color: record.color,
      owned: wasOwned,
      tabs: record.tabs
    });

    const displayName = C.stripEmojiPrefix(record.title) || record.title;
    const noun = record.tabs.length === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      stashId: record.id,
      closedCount: stashableTabIds.length,
      skippedInternalCount: groupTabs.length - stashableTabIds.length,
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
    if (!record.pinned) {
      await S.removeStashedGroup(stashId);
    }

    const displayName = C.stripEmojiPrefix(record.title) || record.title;
    const noun = recreated.restoredCount === 1 ? 'tab' : 'tabs';
    return {
      ok: true,
      restoredCount: recreated.restoredCount,
      groupId: recreated.groupId,
      pinned: Boolean(record.pinned),
      message: record.pinned
        ? `Opened ${displayName} (${recreated.restoredCount} ${noun})`
        : `Restored ${displayName} (${recreated.restoredCount} ${noun})`
    };
  }

  async function deleteStashedGroup(stashId) {
    const removed = await S.removeStashedGroup(stashId);
    if (!removed) {
      return { ok: false, error: 'Stashed group not found.' };
    }
    await pushUndo({
      type: 'deleteStashedGroup',
      label: 'Undo delete stash',
      record: removed
    });
    return { ok: true, message: 'Removed stashed group' };
  }

  async function togglePinStashedGroup(stashId) {
    const updated = await S.togglePinStashedGroup(stashId);
    if (!updated) {
      return { ok: false, error: 'Stashed group not found.' };
    }
    return {
      ok: true,
      stash: updated,
      pinned: Boolean(updated.pinned),
      message: updated.pinned ? 'Pinned workspace' : 'Unpinned stash'
    };
  }

  async function openStashedTab(rawWindowId, _stashId, rawUrl) {
    const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!url || C.isInternalUrl(url)) {
      return { ok: false, error: 'Invalid stashed tab URL.' };
    }
    const windowId = await resolveWindowId(rawWindowId);
    const created = await tabsCreate({ windowId, url, active: true });
    return {
      ok: true,
      tabId: created ? created.id : null,
      message: 'Opened stashed tab'
    };
  }

  async function removeStashedTab(stashId, index) {
    const res = await S.removeTabFromStashedGroup(stashId, index);
    if (!res) {
      return { ok: false, error: 'Stashed tab not found.' };
    }
    return {
      ok: true,
      deletedGroup: res.deletedGroup,
      group: res.group,
      message: res.deletedGroup ? 'Removed stashed group' : 'Removed tab from stash'
    };
  }

  async function closeTab(rawTabId) {
    const tabId = Number(rawTabId);
    if (!Number.isFinite(tabId) || tabId < 0) {
      return { ok: false, error: 'Invalid tab.' };
    }
    const tab = await tabsGet(tabId);
    let groupInfo = null;
    if (tab && typeof tab.groupId === 'number' && tab.groupId !== -1 && isTabGroupsAvailable()) {
      groupInfo = await tabGroupsGet(tab.groupId);
    }

    await tabsRemove([tabId]);

    if (tab) {
      const url = tab.url || tab.pendingUrl || '';
      if (url && !C.isInternalUrl(url)) {
        await pushUndo({
          type: 'closeTab',
          label: 'Undo close tab',
          windowId: tab.windowId,
          tab: {
            url,
            title: tab.title || '',
            pinned: Boolean(tab.pinned),
            index: tab.index,
            groupId: typeof tab.groupId === 'number' ? tab.groupId : -1,
            groupTitle: groupInfo && groupInfo.title ? groupInfo.title.trim() : '',
            groupColor: groupInfo && C.VALID_GROUP_COLORS.includes(groupInfo.color) ? groupInfo.color : 'grey'
          }
        });
      }
    }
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
    const undoWindows = [];

    for (const wid of windowIds) {
      const [tabs, existingGroups] = await Promise.all([
        tabsQuery({ windowId: wid }),
        tabGroupsQuery({ windowId: wid })
      ]);

      undoWindows.push({
        windowId: wid,
        groups: existingGroups.map((g) => {
          const ownedInfo = state.tracking.ownedGroups[String(g.id)];
          return {
            id: g.id,
            title: g.title ? g.title.trim() : '',
            color: C.VALID_GROUP_COLORS.includes(g.color) ? g.color : 'grey',
            collapsed: Boolean(g.collapsed),
            owned: Boolean(ownedInfo),
            categoryId: (ownedInfo && ownedInfo.categoryId)
              || C.resolveGroupTitleToCategory(g.title || '', state.categories)
              || 'other'
          };
        }),
        tabs: tabs.map((t) => ({
          id: t.id,
          index: t.index,
          groupId: typeof t.groupId === 'number' ? t.groupId : -1,
          pinned: Boolean(t.pinned)
        }))
      });

      const manualGroupIds = new Set();
      const manualGroups = [];
      const existingManagedByTitle = new Map();

      for (const g of existingGroups) {
        if (!g) continue;
        const gTitle = (g.title || '').trim();
        const isOwned = Boolean(state.tracking.ownedGroups && state.tracking.ownedGroups[String(g.id)]);
        const matchesCat = Boolean(gTitle && C.resolveGroupTitleToCategory(gTitle, state.categories));
        if (isOwned || matchesCat) {
          if (gTitle) existingManagedByTitle.set(gTitle, g);
        } else {
          manualGroupIds.add(g.id);
          manualGroups.push(g);
        }
      }

      const reclassifiableTabs = tabs.filter((t) => t && !manualGroupIds.has(t.groupId));
      const metadataByTabId = state.settings.deepClassifyEnabled
        ? await collectDeepMetadata(reclassifiableTabs, { includeGrouped: true })
        : {};

      const plan = C.planGrouping(reclassifiableTabs, state, [], metadataByTabId, { includeGrouped: true });
      const plannedTabIdSet = new Set();
      for (const a of plan.assignments) {
        for (const tid of a.tabIds) plannedTabIdSet.add(tid);
      }

      const tabById = new Map(tabs.map((t) => [t.id, t]));
      const tabsToUngroup = [];
      for (const t of reclassifiableTabs) {
        if (!t || t.pinned) continue;
        if (typeof t.groupId !== 'number' || t.groupId === -1) continue;
        if (plannedTabIdSet.has(t.id)) continue;
        const rawUrl = t.url || t.pendingUrl || '';
        if (C.isInternalUrl(rawUrl)) continue;
        const cls = C.classifyTab(t, state, metadataByTabId[t.id] || null);
        if (cls.categoryId === '__ungrouped__') {
          tabsToUngroup.push(t.id);
        }
      }

      const sortableGroups = [];
      for (const a of plan.assignments) {
        if (!a.tabIds || a.tabIds.length === 0) continue;
        sortableGroups.push({
          kind: 'managed',
          title: a.title,
          color: a.color,
          categoryId: a.categoryId,
          tabIds: a.tabIds
        });
      }
      for (const mg of manualGroups) {
        const mgTabIds = tabs
          .filter((t) => t && !t.pinned && t.groupId === mg.id)
          .map((t) => t.id);
        if (mgTabIds.length === 0) continue;
        sortableGroups.push({
          kind: 'manual',
          groupId: mg.id,
          title: (mg.title || '').trim(),
          color: mg.color || 'grey',
          tabIds: mgTabIds
        });
      }

      sortableGroups.sort((a, b) => {
        const an = (C.stripEmojiPrefix(a.title) || a.title || '').toLowerCase();
        const bn = (C.stripEmojiPrefix(b.title) || b.title || '').toLowerCase();
        return an.localeCompare(bn);
      });

      const pinnedCount = tabs.filter((t) => t && t.pinned).length;
      let cursorIndex = pinnedCount;
      const trackingUpdates = [];

      isSelfActionActive += 1;
      try {
        if (tabsToUngroup.length > 0) {
          markSelfMove(tabsToUngroup, -1);
          await tabsUngroup(tabsToUngroup);
        }

        for (const item of sortableGroups) {
          const sortedIds = [...item.tabIds].sort((aId, bId) => {
            const ta = tabById.get(aId);
            const tb = tabById.get(bId);
            const sa = ((ta && (ta.title || ta.url)) || '').toLowerCase();
            const sb = ((tb && (tb.title || tb.url)) || '').toLowerCase();
            return sa.localeCompare(sb);
          });
          if (sortedIds.length === 0) continue;

          let gid;
          if (item.kind === 'manual') {
            gid = item.groupId;
          } else {
            const existing = existingManagedByTitle.get(item.title.trim());
            if (existing) {
              try {
                markSelfMove(sortedIds, existing.id);
                gid = await tabsGroup({ groupId: existing.id, tabIds: sortedIds });
                if (existing.title !== item.title || existing.color !== item.color) {
                  await tabGroupsUpdate(gid, { title: item.title, color: item.color });
                }
              } catch (_) {
                markSelfMove(sortedIds, null);
                gid = await tabsGroup({ createProperties: { windowId: wid }, tabIds: sortedIds });
                markSelfMove(sortedIds, gid);
                await tabGroupsUpdate(gid, { title: item.title, color: item.color });
              }
            } else {
              markSelfMove(sortedIds, null);
              gid = await tabsGroup({ createProperties: { windowId: wid }, tabIds: sortedIds });
              markSelfMove(sortedIds, gid);
              await tabGroupsUpdate(gid, { title: item.title, color: item.color });
            }
          }

          if (chrome.tabGroups && typeof chrome.tabGroups.move === 'function') {
            await tabGroupsMove(gid, { index: cursorIndex });
            if (sortedIds.length > 1) {
              await tabsMove(sortedIds, { index: cursorIndex });
            }
          } else {
            await tabsMove(sortedIds, { index: cursorIndex });
          }

          cursorIndex += sortedIds.length;
          totalTabs += sortedIds.length;
          totalGroups += 1;
          if (item.kind === 'managed') {
            trackingUpdates.push({
              groupId: gid,
              title: item.title,
              categoryId: item.categoryId,
              tabIds: sortedIds
            });
          }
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
        for (const tid of tabsToUngroup) {
          delete tracking.tabLastGroup[String(tid)];
        }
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

    if (totalTabs > 0 && undoWindows.length > 0) {
      const activeWid = await resolveWindowId(rawWindowId).catch(() => windowIds[0]);
      await pushUndo({
        type: 'reSort',
        label: 'Undo re-sort',
        windowId: activeWid,
        windows: undoWindows
      });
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
  const collapseActivateTimers = new Map();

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
        await tidyTabs(windowId, 'window', { recordUndo: false });
      } catch (_) {
        // Ignore transient window/tab errors during auto-tidy
      }
    }, 800);
    autoTidyTimers.set(windowId, timer);
  }

  async function handleTabActivated(activeInfo) {
    if (!activeInfo || typeof activeInfo.tabId !== 'number') return;
    if (isSelfActionActive > 0) return;
    const state = await S.loadState();
    if (!state.settings.collapseInactiveGroups) return;
    const tab = await tabsGet(activeInfo.tabId);
    if (!tab || tab.pinned) return;
    if (typeof tab.groupId !== 'number' || tab.groupId === -1) return;
    const targetWid = typeof tab.windowId === 'number' ? tab.windowId : activeInfo.windowId;
    if (typeof targetWid === 'number' && targetWid >= 0) {
      await collapseInactiveInWindow(targetWid);
    }
  }

  function scheduleCollapseOnTabActivated(activeInfo) {
    if (!activeInfo || typeof activeInfo.tabId !== 'number') return;
    const wid = typeof activeInfo.windowId === 'number' ? activeInfo.windowId : -1;
    const prev = collapseActivateTimers.get(wid);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      collapseActivateTimers.delete(wid);
      handleTabActivated(activeInfo).catch(() => {});
    }, 150);
    collapseActivateTimers.set(wid, timer);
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
          if (message.action === 'setTheme') {
            return await setTheme(message.value);
          }
          if (message.action === 'syncAlarms') {
            const st = await S.loadState();
            await syncAutoParkAlarm(Boolean(st.settings.autoParkEnabled));
            return { ok: true };
          }
          if (message.action === 'ungroupAll') {
            return await ungroupAll(message.windowId, message.scope);
          }
          if (message.action === 'ungroupGroup') {
            return await ungroupGroup(message.windowId, message.groupId);
          }
          if (message.action === 'moveTab') {
            return await moveTab(message);
          }
          if (message.action === 'deleteLearnedRule') {
            return await deleteLearnedRuleAction(message.domain);
          }
          if (message.action === 'renameGroup') {
            return await renameGroup(message.windowId, message.groupId, message.title, message.color);
          }
          if (message.action === 'parkGroup') {
            return await parkGroup(message.windowId, message.groupId);
          }
          if (message.action === 'closeGroup') {
            return await closeGroup(message.windowId, message.groupId);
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
          if (message.action === 'togglePinStashedGroup') {
            return await togglePinStashedGroup(message.stashId);
          }
          if (message.action === 'openStashedTab') {
            return await openStashedTab(message.windowId, message.stashId, message.url);
          }
          if (message.action === 'removeStashedTab') {
            return await removeStashedTab(message.stashId, message.index);
          }
          if (message.action === 'closeTab') {
            return await closeTab(message.tabId);
          }
          if (message.action === 'expandAll') {
            return await expandAll(message.windowId, message.scope);
          }
          if (message.action === 'collapseAll') {
            return await collapseAll(message.windowId, message.scope);
          }
          if (message.action === 'setCollapseInactive') {
            const state = await S.loadState();
            const nextSettings = {
              ...state.settings,
              collapseInactiveGroups: Boolean(message.value)
            };
            await S.saveState({ settings: nextSettings });
            if (nextSettings.collapseInactiveGroups) {
              const activeScope = message.scope || nextSettings.actionScope || 'window';
              const windowIds = await getTargetWindowIds(message.windowId, activeScope);
              for (const wid of windowIds) {
                await collapseInactiveInWindow(wid);
              }
            }
            return { ok: true, settings: nextSettings };
          }
          if (message.action === 'getPopupState') {
            const [state, undoStack] = await Promise.all([
              S.loadState(),
              getUndoStack()
            ]);
            const topUndo = undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;
            return {
              ok: true,
              tabGroupsAvailable: isTabGroupsAvailable(),
              undoAvailable: Boolean(topUndo),
              undoCount: undoStack.length,
              undoLabel: topUndo ? (topUndo.label || 'Undo') : '',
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

    if (chrome.tabs && chrome.tabs.onActivated) {
      chrome.tabs.onActivated.addListener((activeInfo) => {
        scheduleCollapseOnTabActivated(activeInfo);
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

  async function setTheme(value) {
    const state = await S.loadState();
    const nextTheme = S.VALID_THEMES.includes(value) ? value : 'auto';
    const nextSettings = { ...state.settings, theme: nextTheme };
    await S.saveState({ settings: nextSettings });
    return { ok: true, settings: nextSettings };
  }

  registerListeners();

  root.TabTidyBackground = {
    UNDO_STACK_KEY,
    MAX_UNDO_STACK,
    setTheme,
    tidyTabs,
    closeDuplicates,
    parkInactiveTabs,
    ungroupAll,
    ungroupGroup,
    moveTab,
    deleteLearnedRule: deleteLearnedRuleAction,
    renameGroup,
    parkGroup,
    closeGroup,
    stashGroup,
    restoreStashedGroup,
    deleteStashedGroup,
    togglePinStashedGroup,
    openStashedTab,
    removeStashedTab,
    closeTab,
    acceptSuggestion,
    reSortWindow,
    syncAutoParkAlarm,
    handleAutoParkAlarm,
    scheduleAutoTidyForWindow,
    undoLastAction,
    getLastUndo,
    getUndoStack,
    clearUndoStack,
    expandAll,
    collapseAll,
    handleUserGroupChange,
    handleTabActivated,
    scheduleCollapseOnTabActivated,
    pruneStaleTracking,
    isTabGroupsAvailable,
    collapseInactiveInWindow
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
