(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const LAST_STATUS_KEY = 'tabtidy_last_status_v1';

  const windowSummaryEl = document.getElementById('window-summary');
  const btnTidy = document.getElementById('btn-tidy');
  const tidyCountEl = document.getElementById('tidy-count');
  const btnPark = document.getElementById('btn-park');
  const parkCountEl = document.getElementById('park-count');
  const btnDuplicates = document.getElementById('btn-duplicates');
  const dupCountEl = document.getElementById('dup-count');
  const chkCollapse = document.getElementById('chk-collapse');
  const btnExpandAll = document.getElementById('btn-expand-all');
  const btnCollapseAll = document.getElementById('btn-collapse-all');
  const btnUngroupAll = document.getElementById('btn-ungroup-all');
  const openOptionsBtn = document.getElementById('open-options-btn');
  const unsupportedBanner = document.getElementById('unsupported-banner');
  const suggestionsSection = document.getElementById('suggestions-section');
  const suggestionsList = document.getElementById('suggestions-list');
  const groupsHeadingEl = document.getElementById('groups-heading');
  const groupsListEl = document.getElementById('groups-list');
  const groupsEdgeNoteEl = document.getElementById('groups-edge-note');
  const statusLineEl = document.getElementById('status-line');
  const btnUndo = document.getElementById('btn-undo');

  let currentWindowId = null;
  const expandedGroupIds = new Set();

  function sendRuntimeMessage(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: 'No response from extension.' });
      });
    });
  }

  function getCurrentWindowId() {
    return new Promise((resolve) => {
      chrome.windows.getCurrent({ populate: false }, (win) => {
        if (chrome.runtime.lastError || !win) {
          resolve(null);
          return;
        }
        resolve(win.id);
      });
    });
  }

  function queryWindowTabs(windowId) {
    return new Promise((resolve) => {
      const q = typeof windowId === 'number' ? { windowId } : { currentWindow: true };
      chrome.tabs.query(q, (tabs) => {
        if (chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(tabs || []);
      });
    });
  }

  function queryWindowGroups(windowId) {
    return new Promise((resolve) => {
      if (!chrome.tabGroups || typeof chrome.tabGroups.query !== 'function') {
        resolve([]);
        return;
      }
      const q = typeof windowId === 'number' ? { windowId } : { windowId: chrome.windows.WINDOW_ID_CURRENT };
      chrome.tabGroups.query(q, (groups) => {
        if (chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(groups || []);
      });
    });
  }

  function setStatus(text, isError) {
    statusLineEl.textContent = text || 'Ready to tidy this window';
    statusLineEl.classList.toggle('error', Boolean(isError));
  }

  function saveLastSessionStats(patch) {
    try {
      const prev = JSON.parse(window.localStorage.getItem(LAST_STATUS_KEY) || '{}');
      const next = { ...prev, ...patch, updatedAt: Date.now() };
      window.localStorage.setItem(LAST_STATUS_KEY, JSON.stringify(next));
      return next;
    } catch (_) {
      return patch;
    }
  }

  function loadLastStatusText() {
    try {
      const raw = window.localStorage.getItem(LAST_STATUS_KEY);
      if (!raw) return 'Ready to tidy this window';
      const data = JSON.parse(raw);
      return data.summary || 'Ready to tidy this window';
    } catch (_) {
      return 'Ready to tidy this window';
    }
  }

  function buildTidySummaryText(res, actionName) {
    if (actionName === 'tidy') {
      if (!res.groupedTabs) {
        return 'Nothing new to tidy — all eligible tabs are already grouped';
      }
      const summary = `Sorted ${res.groupedTabs} ${res.groupedTabs === 1 ? 'tab' : 'tabs'} into ${res.groupCount} ${res.groupCount === 1 ? 'group' : 'groups'}`;
      saveLastSessionStats({ sortedTabs: res.groupedTabs, groupCount: res.groupCount, closedDupes: 0, parkedTabs: 0, summary });
      return summary;
    }

    if (actionName === 'closeDuplicates') {
      if (!res.closedCount) {
        return '0 duplicate tabs in this window';
      }
      const saved = saveLastSessionStats({ closedDupes: res.closedCount });
      const parts = [];
      if (saved.sortedTabs) {
        parts.push(`Sorted ${saved.sortedTabs} ${saved.sortedTabs === 1 ? 'tab' : 'tabs'} into ${saved.groupCount} ${saved.groupCount === 1 ? 'group' : 'groups'}`);
      }
      parts.push(`closed ${res.closedCount} ${res.closedCount === 1 ? 'duplicate' : 'duplicates'}`);
      if (saved.parkedTabs) {
        parts.push(`parked ${saved.parkedTabs}`);
      }
      const summary = parts.join(' · ');
      saveLastSessionStats({ summary });
      return summary;
    }

    if (actionName === 'parkInactive') {
      if (!res.parkedCount) {
        return 'No inactive tabs eligible to park';
      }
      const saved = saveLastSessionStats({ parkedTabs: res.parkedCount });
      const parts = [];
      if (saved.sortedTabs) {
        parts.push(`Sorted ${saved.sortedTabs} ${saved.sortedTabs === 1 ? 'tab' : 'tabs'} into ${saved.groupCount} ${saved.groupCount === 1 ? 'group' : 'groups'}`);
      }
      if (saved.closedDupes) {
        parts.push(`closed ${saved.closedDupes} ${saved.closedDupes === 1 ? 'duplicate' : 'duplicates'}`);
      }
      parts.push(`parked ${res.parkedCount}`);
      const summary = parts.join(' · ');
      saveLastSessionStats({ summary });
      return summary;
    }

    return res.message || 'Done';
  }

  function computeWindowMetrics(tabs, state) {
    let dupCount = 0;
    let parkCount = 0;
    let tidyableCount = 0;
    const seenUrls = new Set();
    const parkThreshold = (state && state.settings && state.settings.parkThresholdMinutes) || 0;
    const nowMs = Date.now();

    for (const tab of tabs) {
      if (!tab) continue;
      const url = tab.url || tab.pendingUrl || '';
      const norm = C.normalizeUrlForDuplicate(url);
      if (norm) {
        if (seenUrls.has(norm)) {
          dupCount += 1;
        } else {
          seenUrls.add(norm);
        }
      }

      if (C.isTabParkable(tab, parkThreshold, nowMs)) {
        parkCount += 1;
      }

      if (C.isTabTidyable(tab, state)) {
        tidyableCount += 1;
      }
    }

    return {
      openCount: tabs.length,
      dupCount,
      parkCount,
      tidyableCount
    };
  }

  function setCountBadge(el, count) {
    if (!el) return;
    if (count > 0) {
      el.textContent = String(count);
      el.hidden = false;
    } else {
      el.textContent = '0';
      el.hidden = true;
    }
  }

  function splitEmojiAndName(rawTitle) {
    const trimmed = (rawTitle || '').trim();
    if (!trimmed) return { emoji: '', name: 'Untitled group' };
    const name = C.stripEmojiPrefix(trimmed);
    const emoji = trimmed.slice(0, trimmed.length - name.length).trim();
    return {
      emoji,
      name: name || trimmed
    };
  }

  function createSvgIcon(type) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    if (type === 'chevron') {
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.classList.add('group-chevron');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M6 4l4 4-4 4');
      svg.appendChild(path);
    } else if (type === 'collapse') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M4 10l4-4 4 4');
      svg.appendChild(p1);
    } else if (type === 'expand') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M4 6l4 4 4-4');
      svg.appendChild(p1);
    } else if (type === 'ungroup') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const r1 = document.createElementNS(ns, 'rect');
      r1.setAttribute('x', '2.5');
      r1.setAttribute('y', '3.5');
      r1.setAttribute('width', '11');
      r1.setAttribute('height', '9');
      r1.setAttribute('rx', '2');
      const l1 = document.createElementNS(ns, 'path');
      l1.setAttribute('d', 'M6 6.5l4 3m0-3l-4 3');
      svg.appendChild(r1);
      svg.appendChild(l1);
    } else if (type === 'grip') {
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.classList.add('drag-grip');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'none');
      const coords = [
        [5, 4], [11, 4],
        [5, 8], [11, 8],
        [5, 12], [11, 12]
      ];
      for (const [cx, cy] of coords) {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', String(cx));
        c.setAttribute('cy', String(cy));
        c.setAttribute('r', '1.1');
        svg.appendChild(c);
      }
    } else {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.classList.add('tab-favicon-fallback');
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', '3');
      r.setAttribute('y', '2');
      r.setAttribute('width', '10');
      r.setAttribute('height', '12');
      r.setAttribute('rx', '1.5');
      svg.appendChild(r);
    }
    return svg;
  }

  function renderSuggestions(suggestions, categories) {
    suggestionsList.innerHTML = '';
    if (!Array.isArray(suggestions) || suggestions.length === 0) {
      suggestionsSection.hidden = true;
      return;
    }

    suggestionsSection.hidden = false;
    const assignableCategories = (categories || []).filter((c) => c.id !== 'other');

    for (const item of suggestions) {
      const card = document.createElement('div');
      card.className = 'suggestion-item';

      const meta = document.createElement('div');
      meta.className = 'suggestion-meta';

      const dom = document.createElement('div');
      dom.className = 'suggestion-domain';
      dom.textContent = item.domain;

      const sub = document.createElement('div');
      sub.className = 'suggestion-sub num';
      sub.textContent = `Opened across ${item.count} tidy sessions — assign a group?`;

      meta.appendChild(dom);
      meta.appendChild(sub);

      const controls = document.createElement('div');
      controls.className = 'suggestion-controls';

      const select = document.createElement('select');
      select.className = 'suggestion-select';
      select.setAttribute('aria-label', `Category for ${item.domain}`);
      for (const cat of assignableCategories) {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = C.formatGroupTitle(cat);
        select.appendChild(opt);
      }

      const acceptBtn = document.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.className = 'btn btn-accept';
      acceptBtn.textContent = 'Accept';
      acceptBtn.addEventListener('click', async () => {
        await S.assignStranger(item.domain, select.value);
        const cat = assignableCategories.find((c) => c.id === select.value);
        const label = cat ? C.formatGroupTitle(cat) : select.value;
        setStatus(`Assigned ${item.domain} → ${label}`, false);
        await refreshState();
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'btn btn-dismiss';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', async () => {
        await S.dismissStranger(item.domain);
        setStatus(`Dismissed suggestion for ${item.domain}`, false);
        await refreshState();
      });

      controls.appendChild(select);
      controls.appendChild(acceptBtn);
      controls.appendChild(dismissBtn);

      card.appendChild(meta);
      card.appendChild(controls);
      suggestionsList.appendChild(card);
    }
  }

  async function moveTabToTarget(tab, targetValue, groups) {
    if (!tab) return;
    let targetGroupId = null;
    if (targetValue === '__ungroup__') {
      targetGroupId = -1;
    } else if (targetValue.startsWith('group:')) {
      const parsedId = Number(targetValue.slice(6));
      if (!Number.isFinite(parsedId) || parsedId === tab.groupId) return;
      targetGroupId = parsedId;
    }
    if (targetGroupId === null) return;

    const res = await sendRuntimeMessage({
      action: 'moveTab',
      windowId: currentWindowId,
      tabId: tab.id,
      targetGroupId
    });
    if (res && res.ok) {
      setStatus(res.message || 'Moved tab', false);
    } else {
      setStatus((res && res.error) || 'Could not move tab.', true);
    }
    await refreshState();
  }

  function renderGroups(groups, tabs, categories, metrics, tabGroupsOk) {
    groupsListEl.innerHTML = '';
    groupsEdgeNoteEl.hidden = true;
    groupsEdgeNoteEl.textContent = '';

    const hasGroups = groups.length > 0;
    btnExpandAll.disabled = !tabGroupsOk || !hasGroups;
    btnCollapseAll.disabled = !tabGroupsOk || !hasGroups;
    btnUngroupAll.disabled = !tabGroupsOk || !hasGroups;

    groupsHeadingEl.textContent = groups.length === 1
      ? '1 group'
      : `${groups.length} groups`;

    if (!tabGroupsOk) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Tab groups are not supported in this window.';
      groupsListEl.appendChild(empty);
      return;
    }

    if (groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state num';
      if (metrics.tidyableCount > 0) {
        empty.textContent = `No groups yet — click Tidy now to sort ${metrics.tidyableCount} ${metrics.tidyableCount === 1 ? 'tab' : 'tabs'}.`;
      } else {
        empty.textContent = 'Nothing to tidy — only pinned or browser pages are open.';
      }
      groupsListEl.appendChild(empty);
      return;
    }

    const tabsByGroup = new Map();
    for (const group of groups) {
      tabsByGroup.set(group.id, []);
    }
    for (const tab of tabs) {
      if (typeof tab.groupId === 'number' && tab.groupId !== -1 && tabsByGroup.has(tab.groupId)) {
        tabsByGroup.get(tab.groupId).push(tab);
      }
    }

    for (const group of groups) {
      const groupTabs = tabsByGroup.get(group.id) || [];
      const { emoji, name } = splitEmojiAndName(group.title);
      const isExpanded = expandedGroupIds.has(group.id);

      const block = document.createElement('div');
      block.className = 'group-block';

      const row = document.createElement('div');
      row.className = 'group-row';

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        row.classList.add('drag-over');
      });
      row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over');
      });
      row.addEventListener('drop', async (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        const draggedTabId = Number(e.dataTransfer.getData('text/plain'));
        const draggedTab = tabs.find((t) => t.id === draggedTabId);
        if (draggedTab && draggedTab.groupId !== group.id) {
          expandedGroupIds.add(group.id);
          await moveTabToTarget(draggedTab, `group:${group.id}`, groups, categories);
        }
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'group-toggle';
      toggleBtn.setAttribute('aria-expanded', String(isExpanded));

      toggleBtn.appendChild(createSvgIcon('chevron'));

      const chip = document.createElement('span');
      chip.className = 'color-chip';
      chip.setAttribute('data-color', group.color || 'grey');
      toggleBtn.appendChild(chip);

      if (emoji) {
        const emojiSpan = document.createElement('span');
        emojiSpan.className = 'group-emoji';
        emojiSpan.setAttribute('aria-hidden', 'true');
        emojiSpan.textContent = emoji;
        toggleBtn.appendChild(emojiSpan);
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = 'group-name';
      nameSpan.textContent = name;
      toggleBtn.appendChild(nameSpan);

      const countSpan = document.createElement('span');
      countSpan.className = 'group-count num';
      countSpan.textContent = String(groupTabs.length);
      toggleBtn.appendChild(countSpan);

      toggleBtn.addEventListener('click', () => {
        if (expandedGroupIds.has(group.id)) {
          expandedGroupIds.delete(group.id);
        } else {
          expandedGroupIds.add(group.id);
        }
        renderGroups(groups, tabs, categories, metrics, tabGroupsOk);
      });

      const rowActions = document.createElement('div');
      rowActions.className = 'group-row-actions';

      const collapseInBrowserBtn = document.createElement('button');
      collapseInBrowserBtn.type = 'button';
      collapseInBrowserBtn.className = 'row-icon-btn';
      collapseInBrowserBtn.title = group.collapsed ? 'Expand group in browser' : 'Collapse group in browser';
      collapseInBrowserBtn.setAttribute('aria-label', collapseInBrowserBtn.title);
      collapseInBrowserBtn.appendChild(createSvgIcon(group.collapsed ? 'expand' : 'collapse'));
      collapseInBrowserBtn.addEventListener('click', async () => {
        await new Promise((resolve) => {
          chrome.tabGroups.update(group.id, { collapsed: !group.collapsed }, resolve);
        });
        await refreshState();
      });

      const ungroupOneBtn = document.createElement('button');
      ungroupOneBtn.type = 'button';
      ungroupOneBtn.className = 'row-icon-btn danger';
      ungroupOneBtn.title = `Ungroup ${name}`;
      ungroupOneBtn.setAttribute('aria-label', ungroupOneBtn.title);
      ungroupOneBtn.appendChild(createSvgIcon('ungroup'));
      ungroupOneBtn.addEventListener('click', async () => {
        if (groupTabs.length === 0) return;
        const res = await sendRuntimeMessage({
          action: 'ungroupGroup',
          windowId: currentWindowId,
          groupId: group.id
        });
        if (res && res.ok) {
          setStatus(res.message || `Ungrouped tabs from ${name}`, false);
        } else {
          setStatus((res && (res.message || res.error)) || 'Could not ungroup tabs.', true);
        }
        await refreshState();
      });

      rowActions.appendChild(collapseInBrowserBtn);
      rowActions.appendChild(ungroupOneBtn);

      row.appendChild(toggleBtn);
      row.appendChild(rowActions);
      block.appendChild(row);

      if (isExpanded && groupTabs.length > 0) {
        const tabsWrap = document.createElement('div');
        tabsWrap.className = 'group-tabs';

        for (const tab of groupTabs) {
          const tabRow = document.createElement('div');
          tabRow.className = `tab-row${tab.discarded ? ' discarded' : ''}`;
          tabRow.draggable = true;
          tabRow.addEventListener('dragstart', (e) => {
            tabRow.classList.add('dragging');
            e.dataTransfer.setData('text/plain', String(tab.id));
            e.dataTransfer.effectAllowed = 'move';
          });
          tabRow.addEventListener('dragend', () => {
            tabRow.classList.remove('dragging');
          });

          tabRow.appendChild(createSvgIcon('grip'));

          const focusBtn = document.createElement('button');
          focusBtn.type = 'button';
          focusBtn.className = 'tab-focus-btn';
          focusBtn.title = tab.title || tab.url || 'Switch to tab';

          const favUrl = tab.favIconUrl || '';
          if (/^(?:https?:|data:)/i.test(favUrl)) {
            const img = document.createElement('img');
            img.className = 'tab-favicon';
            img.width = 14;
            img.height = 14;
            img.alt = '';
            img.src = favUrl;
            img.addEventListener('error', () => {
              img.replaceWith(createSvgIcon('doc'));
            }, { once: true });
            focusBtn.appendChild(img);
          } else {
            focusBtn.appendChild(createSvgIcon('doc'));
          }

          const titleSpan = document.createElement('span');
          titleSpan.className = 'tab-title';
          titleSpan.textContent = tab.title || tab.url || 'Untitled tab';
          focusBtn.appendChild(titleSpan);

          focusBtn.addEventListener('click', () => {
            chrome.tabs.update(tab.id, { active: true });
          });

          const moveSelect = document.createElement('select');
          moveSelect.className = 'tab-move-select';
          moveSelect.setAttribute('aria-label', `Move ${tab.title || 'tab'} to group`);

          const placeholderOpt = document.createElement('option');
          placeholderOpt.value = '';
          placeholderOpt.textContent = 'Move…';
          moveSelect.appendChild(placeholderOpt);

          for (const targetG of groups) {
            if (targetG.id === group.id) continue;
            const opt = document.createElement('option');
            opt.value = `group:${targetG.id}`;
            opt.textContent = targetG.title || 'Untitled group';
            moveSelect.appendChild(opt);
          }

          const ungroupOpt = document.createElement('option');
          ungroupOpt.value = '__ungroup__';
          ungroupOpt.textContent = 'Ungroup';
          moveSelect.appendChild(ungroupOpt);

          moveSelect.addEventListener('change', async () => {
            const val = moveSelect.value;
            moveSelect.value = '';
            if (val) {
              await moveTabToTarget(tab, val, groups, categories);
            }
          });

          tabRow.appendChild(focusBtn);
          tabRow.appendChild(moveSelect);
          tabsWrap.appendChild(tabRow);
        }

        block.appendChild(tabsWrap);
      }

      groupsListEl.appendChild(block);
    }

    if (groups.length === 1) {
      groupsEdgeNoteEl.hidden = false;
      groupsEdgeNoteEl.textContent = metrics.tidyableCount > 0
        ? `Only 1 group in this window · ${metrics.tidyableCount} ungrouped`
        : 'Only 1 group in this window';
    }
  }

  async function refreshState() {
    const [state, tabs, groups, popupMeta] = await Promise.all([
      S.loadState(),
      queryWindowTabs(currentWindowId),
      queryWindowGroups(currentWindowId),
      sendRuntimeMessage({ action: 'getPopupState', windowId: currentWindowId })
    ]);

    const tabGroupsOk = Boolean(chrome.tabGroups && typeof chrome.tabs.group === 'function');
    const metrics = computeWindowMetrics(tabs, state);

    const dupLabel = metrics.dupCount === 0
      ? '0 duplicates'
      : `${metrics.dupCount} ${metrics.dupCount === 1 ? 'duplicate' : 'duplicates'}`;
    windowSummaryEl.textContent = `${metrics.openCount} open ${metrics.openCount === 1 ? 'tab' : 'tabs'} · ${dupLabel}`;

    unsupportedBanner.hidden = tabGroupsOk;
    btnTidy.disabled = !tabGroupsOk;
    btnPark.classList.toggle('is-zero', metrics.parkCount === 0);
    btnDuplicates.classList.toggle('is-zero', metrics.dupCount === 0);
    btnUndo.hidden = !(popupMeta && popupMeta.undoAvailable);

    setCountBadge(tidyCountEl, metrics.tidyableCount);
    setCountBadge(parkCountEl, metrics.parkCount);
    setCountBadge(dupCountEl, metrics.dupCount);

    chkCollapse.setAttribute('aria-checked', String(Boolean(state.settings.collapseInactiveGroups)));

    renderSuggestions(S.getSuggestions(state), state.categories);
    renderGroups(groups, tabs, state.categories, metrics, tabGroupsOk);
  }

  async function runAction(actionName) {
    const res = await sendRuntimeMessage({ action: actionName, windowId: currentWindowId });
    if (res && res.ok) {
      setStatus(buildTidySummaryText(res, actionName), false);
    } else {
      setStatus((res && (res.message || res.error)) || 'Action failed.', true);
    }
    await refreshState();
  }

  btnTidy.addEventListener('click', () => runAction('tidy'));
  btnPark.addEventListener('click', () => runAction('parkInactive'));
  btnDuplicates.addEventListener('click', () => runAction('closeDuplicates'));
  btnExpandAll.addEventListener('click', () => runAction('expandAll'));
  btnCollapseAll.addEventListener('click', () => runAction('collapseAll'));
  btnUngroupAll.addEventListener('click', () => runAction('ungroupAll'));
  btnUndo.addEventListener('click', async () => {
    const res = await sendRuntimeMessage({ action: 'undoLast', windowId: currentWindowId });
    if (res && res.ok) {
      const msg = res.message || 'Undone';
      saveLastSessionStats({ summary: msg });
      setStatus(msg, false);
    } else {
      setStatus((res && res.error) || 'Nothing to undo.', true);
    }
    await refreshState();
  });

  chkCollapse.addEventListener('click', async () => {
    const nextVal = chkCollapse.getAttribute('aria-checked') !== 'true';
    chkCollapse.setAttribute('aria-checked', String(nextVal));
    const res = await sendRuntimeMessage({
      action: 'setCollapseInactive',
      value: nextVal,
      windowId: currentWindowId
    });
    if (!res || !res.ok) {
      chkCollapse.setAttribute('aria-checked', String(!nextVal));
      setStatus((res && res.error) || 'Could not update auto-collapse setting.', true);
    } else {
      await refreshState();
    }
  });

  openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  document.addEventListener('DOMContentLoaded', async () => {
    currentWindowId = await getCurrentWindowId();
    setStatus(loadLastStatusText(), false);
    await refreshState();
  });
})();
