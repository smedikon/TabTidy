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

  async function tidyTabs(rawWindowId) {
    if (!isTabGroupsAvailable()) {
      return {
        ok: false,
        error: 'Tab groups are not supported in this browser window.',
        message: 'Tab groups are not available in this browser.'
      };
    }

    const windowId = await resolveWindowId(rawWindowId);
    const state = await S.loadState();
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
      return {
        ok: true,
        groupedTabs: 0,
        groupCount: 0,
        message: 'All eligible tabs are already grouped.'
      };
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

    const groupCount = touchedGroupIds.size;
    const tabWord = groupedTabs === 1 ? 'tab' : 'tabs';
    const groupWord = groupCount === 1 ? 'group' : 'groups';
    return {
      ok: true,
      groupedTabs,
      groupCount,
      message: `Grouped ${groupedTabs} ${tabWord} into ${groupCount} ${groupWord}`
    };
  }

  async function closeDuplicates(rawWindowId) {
    const windowId = await resolveWindowId(rawWindowId);
    const tabs = await tabsQuery({ windowId });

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
    for (const group of byNormalized.values()) {
      if (group.length < 2) continue;
      const keeper = C.pickDuplicateKeeper(group);
      for (const tab of group) {
        if (keeper && tab.id !== keeper.id) {
          toClose.push(tab.id);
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
    const noun = toClose.length === 1 ? 'duplicate' : 'duplicates';
    return {
      ok: true,
      closedCount: toClose.length,
      message: `Closed ${toClose.length} ${noun}`
    };
  }

  async function parkInactiveTabs(rawWindowId) {
    const windowId = await resolveWindowId(rawWindowId);
    const tabs = await tabsQuery({ windowId });

    let parkedCount = 0;
    for (const tab of tabs) {
      if (!tab || tab.active || tab.pinned || tab.audible || tab.discarded) continue;
      const url = tab.url || tab.pendingUrl || '';
      if (C.isInternalUrl(url)) continue;
      if (C.hasUnsavedIndicator(tab.title)) continue;

      const discarded = await tabsDiscard(tab.id);
      if (discarded) {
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

  async function handleUserGroupChange(tabId, newGroupId) {
    if (isSelfActionActive > 0 || consumeSelfMove(tabId, newGroupId)) {
      return;
    }

    await withTrackingLock(async () => {
      const state = await S.loadState();
      const tracking = {
        ownedGroups: { ...state.tracking.ownedGroups },
        tabLastGroup: { ...state.tracking.tabLastGroup }
      };

      const prev = tracking.tabLastGroup[String(tabId)];
      if (!prev || !prev.managed) {
        return;
      }
      if (prev.groupId === newGroupId) {
        return;
      }

      const tab = await tabsGet(tabId);
      const url = tab ? (tab.url || tab.pendingUrl || '') : '';
      const domain = C.extractDomain(url);

      if (newGroupId === -1) {
        if (domain) {
          await S.setLearnedRule(domain, {
            categoryId: '__ungrouped__'
          });
        }
        tracking.tabLastGroup[String(tabId)] = {
          groupId: -1,
          categoryId: '__ungrouped__',
          groupTitle: '',
          managed: true
        };
        await S.saveState({ tracking });
        return;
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
    });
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
      S.initDefaults().then(() => pruneStaleTracking()).catch(() => {});
    });

    if (chrome.runtime.onStartup) {
      chrome.runtime.onStartup.addListener(() => {
        pruneStaleTracking().catch(() => {});
      });
    }

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || !message.action) return false;

      (async () => {
        try {
          if (message.action === 'tidy') {
            return await tidyTabs(message.windowId);
          }
          if (message.action === 'closeDuplicates') {
            return await closeDuplicates(message.windowId);
          }
          if (message.action === 'parkInactive') {
            return await parkInactiveTabs(message.windowId);
          }
          if (message.action === 'ungroupAll') {
            return await ungroupAll(message.windowId);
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
            const state = await S.loadState();
            return {
              ok: true,
              tabGroupsAvailable: isTabGroupsAvailable(),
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
      chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
        if (changeInfo && typeof changeInfo.groupId === 'number') {
          handleUserGroupChange(tabId, changeInfo.groupId).catch(() => {});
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
    expandAll,
    collapseAll,
    handleUserGroupChange,
    pruneStaleTracking,
    isTabGroupsAvailable,
    collapseInactiveInWindow
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
