(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const SESSION_STATUS_KEY = 'tabtidy_session_status_v1';
  const THEME_CACHE_KEY = 'tabtidy_theme_v1';
  const THEME_CYCLE = { auto: 'dark', dark: 'light', light: 'auto' };
  const UNGROUPED_PREFIX = '__ungrouped__:';
  const PINNED_PREFIX = '__pinned__:';
  const VALID_COLORS = (C && Array.isArray(C.VALID_GROUP_COLORS) && C.VALID_GROUP_COLORS.length)
    ? C.VALID_GROUP_COLORS
    : ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

  // DOM references
  const windowSummaryEl = document.getElementById('window-summary');
  const btnTidy = document.getElementById('btn-tidy');
  const tidyCountEl = document.getElementById('tidy-count');
  const btnPark = document.getElementById('btn-park');
  const parkCountEl = document.getElementById('park-count');
  const btnDuplicates = document.getElementById('btn-duplicates');
  const dupCountEl = document.getElementById('dup-count');
  const chkCollapse = document.getElementById('chk-collapse');
  const liveCollapsePillEl = document.getElementById('live-collapse-pill');
  const btnExpandAll = document.getElementById('btn-expand-all');
  const btnCollapseAll = document.getElementById('btn-collapse-all');
  const btnUngroupAll = document.getElementById('btn-ungroup-all');
  const btnResort = document.getElementById('btn-resort');
  const btnScopeWindow = document.getElementById('scope-window');
  const btnScopeAll = document.getElementById('scope-all');
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const openSidePanelBtn = document.getElementById('open-sidepanel-btn');
  const openOptionsBtn = document.getElementById('open-options-btn');
  const unsupportedBanner = document.getElementById('unsupported-banner');
  const suggestionsSection = document.getElementById('suggestions-section');
  const suggestionsList = document.getElementById('suggestions-list');
  const groupsHeadingEl = document.getElementById('groups-heading');
  const tabSearchInput = document.getElementById('tab-search');
  const searchClearBtn = document.getElementById('search-clear');
  const dupFilterBarEl = document.getElementById('dup-filter-bar');
  const dupFilterTextEl = document.getElementById('dup-filter-text');
  const dupFilterClearBtn = document.getElementById('dup-filter-clear');
  const groupsListEl = document.getElementById('groups-list');
  const groupsEdgeNoteEl = document.getElementById('groups-edge-note');
  const stashedSection = document.getElementById('stashed-section');
  const stashedToggleBtn = document.getElementById('stashed-toggle');
  const stashedHeadingEl = document.getElementById('stashed-heading');
  const stashedChevronEl = document.getElementById('stashed-chevron');
  const stashedListEl = document.getElementById('stashed-list');
  const statusLineEl = document.getElementById('status-line');
  const btnDontLearn = document.getElementById('btn-dont-learn');
  const btnUndo = document.getElementById('btn-undo');
  const backdropEl = document.getElementById('popover-backdrop');
  const movePopoverEl = document.getElementById('move-popover');
  const groupMenuEl = document.getElementById('group-menu');

  const isSidePanel = new URLSearchParams(window.location.search).get('mode') === 'sidepanel';

  // View & interaction state
  let currentWindowId = null;
  let currentScope = 'window';
  let currentTheme = 'auto';
  let hasAutoExpandedActiveGroup = false;
  const expandedGroupIds = new Set();
  const collapsedWindowIds = new Set();
  const expandedStashIds = new Set();
  let searchQuery = '';
  let isDupFilterActive = false;
  let isStashedExpanded = false;
  let renamingGroupId = null;
  let lastLearnedDomain = null;
  let lastRenderSnapshot = null;

  // Search keyboard navigation state
  let visibleTabEntries = [];
  let kbSelectedIndex = -1;

  // Floating portal state
  let activeMoveContext = null; // { tab, windowGroups, categories, triggerEl }
  let moveState = null;
  let activeMenuContext = null; // { group, groupTabs, triggerEl }
  let lastPortalTriggerEl = null;

  // Side Panel refresh guard state
  let isDraggingTab = false;
  let pendingLiveRefresh = false;
  let liveRefreshTimer = null;

  // ---------------------------------------------------------------------------
  // Chrome API wrappers
  // ---------------------------------------------------------------------------
  function sendRuntimeMessage(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: 'No response from extension.' });
      });
    });
  }

  function getCurrentWindowId() {
    return new Promise((resolve) => {
      if (!chrome.windows || typeof chrome.windows.getCurrent !== 'function') {
        resolve(null);
        return;
      }
      chrome.windows.getCurrent({ populate: false }, (win) => {
        if ((chrome.runtime && chrome.runtime.lastError) || !win) {
          resolve(null);
          return;
        }
        resolve(win.id);
      });
    });
  }

  function queryAllNormalWindows() {
    return new Promise((resolve) => {
      if (!chrome.windows || typeof chrome.windows.getAll !== 'function') {
        resolve([]);
        return;
      }
      chrome.windows.getAll({ windowTypes: ['normal'] }, (wins) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(Array.isArray(wins) ? wins : []);
      });
    });
  }

  function queryWindowTabs(windowId) {
    return new Promise((resolve) => {
      const q = typeof windowId === 'number' ? { windowId } : { currentWindow: true };
      chrome.tabs.query(q, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(tabs || []);
      });
    });
  }

  function queryAllWindowTabs() {
    return new Promise((resolve) => {
      chrome.tabs.query({}, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) {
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
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(groups || []);
      });
    });
  }

  function queryAllWindowGroups() {
    return new Promise((resolve) => {
      if (!chrome.tabGroups || typeof chrome.tabGroups.query !== 'function') {
        resolve([]);
        return;
      }
      chrome.tabGroups.query({}, (groups) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve([]);
          return;
        }
        resolve(groups || []);
      });
    });
  }

  function focusAndActivateTab(tab) {
    if (!tab || typeof tab.id !== 'number') return;
    if (
      typeof tab.windowId === 'number' &&
      chrome.windows &&
      typeof chrome.windows.update === 'function'
    ) {
      try {
        chrome.windows.update(tab.windowId, { focused: true });
      } catch (_) {
        // ignore if window focus fails
      }
    }
    chrome.tabs.update(tab.id, { active: true });
    if (!isSidePanel) {
      window.close();
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers & Status
  // ---------------------------------------------------------------------------
  function isMultiPurposeDomainSafe(domain) {
    if (!domain) return false;
    if (C && typeof C.isMultiPurposeDomain === 'function') {
      return Boolean(C.isMultiPurposeDomain(domain));
    }
    return false;
  }

  function getTabDomain(tab) {
    if (!tab) return '';
    const url = tab.url || tab.pendingUrl || '';
    if (!url || (C && C.isInternalUrl(url))) return '';
    return C && typeof C.extractDomain === 'function' ? C.extractDomain(url) : '';
  }

  function formatRelativeTime(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - num) / 1000));
    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    const diffMo = Math.floor(diffDay / 30);
    return `${diffMo}mo ago`;
  }

  function setStatus(text, isError, options) {
    const opts = options || {};
    const msg = text || (currentScope === 'all' ? 'Ready · all windows' : 'Ready to tidy this window');
    statusLineEl.textContent = msg;
    statusLineEl.title = msg;
    statusLineEl.classList.toggle('error', Boolean(isError));

    if (opts.learnedDomain) {
      lastLearnedDomain = opts.learnedDomain;
      btnDontLearn.hidden = false;
      btnDontLearn.title = `Remove learned rule for ${opts.learnedDomain}`;
    } else if (!opts.preserveLearned) {
      lastLearnedDomain = null;
      btnDontLearn.hidden = true;
    }

    try {
      window.sessionStorage.setItem(
        SESSION_STATUS_KEY,
        JSON.stringify({ text: msg, isError: Boolean(isError) })
      );
    } catch (_) {
      // ignore storage errors
    }
  }

  function loadSessionStatus() {
    try {
      const raw = window.sessionStorage.getItem(SESSION_STATUS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.text === 'string' && parsed.text.trim()) {
        return parsed;
      }
    } catch (_) {
      // ignore
    }
    return null;
  }

  function buildActionSummary(res, actionName) {
    if (!res) return 'Done';
    if (actionName === 'tidy') {
      if (!res.groupedTabs) {
        return 'Nothing new to tidy — all eligible tabs are already grouped';
      }
      return `Sorted ${res.groupedTabs} ${res.groupedTabs === 1 ? 'tab' : 'tabs'} into ${res.groupCount} ${res.groupCount === 1 ? 'group' : 'groups'}`;
    }
    if (actionName === 'closeDuplicates') {
      if (!res.closedCount) {
        return currentScope === 'all' ? '0 duplicate tabs across open windows' : '0 duplicate tabs in this window';
      }
      return `Closed ${res.closedCount} ${res.closedCount === 1 ? 'duplicate' : 'duplicates'}`;
    }
    if (actionName === 'parkInactive') {
      if (!res.parkedCount) {
        return 'No inactive tabs eligible to park';
      }
      return `Parked ${res.parkedCount} inactive ${res.parkedCount === 1 ? 'tab' : 'tabs'}`;
    }
    return res.message || 'Done';
  }

  function computeDuplicateAudit(tabs) {
    const byUrl = new Map();
    for (const tab of tabs) {
      if (!tab) continue;
      const url = tab.url || tab.pendingUrl || '';
      const norm = C.normalizeUrlForDuplicate(url);
      if (!norm) continue;
      if (!byUrl.has(norm)) byUrl.set(norm, []);
      byUrl.get(norm).push(tab);
    }

    const roles = new Map();
    const sets = [];
    let dupCount = 0;

    for (const [key, list] of byUrl.entries()) {
      if (list.length < 2) continue;
      const keeper = (C && typeof C.pickDuplicateKeeper === 'function')
        ? C.pickDuplicateKeeper(list)
        : list[0];
      const keeperId = keeper ? keeper.id : list[0].id;
      const reason = keeper && keeper.pinned
        ? 'Pinned'
        : (keeper && keeper.active ? 'Active' : 'Leftmost');

      for (const tab of list) {
        if (tab.id === keeperId) {
          roles.set(tab.id, { role: 'keep', reason, key });
        } else {
          roles.set(tab.id, { role: 'close', reason: 'Duplicate', key });
          dupCount += 1;
        }
      }

      const sample = keeper || list[0];
      sets.push({
        key,
        domain: getTabDomain(sample) || (sample.url || sample.pendingUrl || key),
        title: sample.title || sample.url || 'Duplicate page',
        tabs: list,
        keeperId
      });
    }

    return { roles, sets, dupCount };
  }

  function computeWindowMetrics(tabs, state, dupCount) {
    let parkCount = 0;
    let tidyableCount = 0;
    const parkThreshold = (state && state.settings && state.settings.parkThresholdMinutes) || 0;
    const nowMs = Date.now();

    for (const tab of tabs) {
      if (!tab) continue;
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

  function getOpenCategoryIdsForWindow(windowGroups, categories) {
    const ids = new Set();
    const cats = Array.isArray(categories) ? categories : [];
    const byFormatted = new Map();
    const byStripped = new Map();
    for (const cat of cats) {
      byFormatted.set(C.formatGroupTitle(cat).trim().toLowerCase(), cat.id);
      byStripped.set(cat.name.trim().toLowerCase(), cat.id);
    }

    for (const g of windowGroups || []) {
      const raw = (g.title || '').trim();
      if (!raw) continue;
      if (C && typeof C.resolveGroupTitleToCategory === 'function') {
        const resolved = C.resolveGroupTitleToCategory(raw, cats);
        if (resolved && resolved.id) {
          ids.add(resolved.id);
          continue;
        }
        if (typeof resolved === 'string' && resolved) {
          ids.add(resolved);
          continue;
        }
      }
      const lower = raw.toLowerCase();
      if (byFormatted.has(lower)) {
        ids.add(byFormatted.get(lower));
        continue;
      }
      const stripped = C.stripEmojiPrefix(raw).trim().toLowerCase();
      if (byStripped.has(stripped)) {
        ids.add(byStripped.get(stripped));
      }
    }
    return ids;
  }

  function tabMatchesQuery(tab, query) {
    if (!query) return true;
    const title = (tab.title || '').toLowerCase();
    const url = (tab.url || tab.pendingUrl || '').toLowerCase();
    return title.includes(query) || url.includes(query);
  }

  // ---------------------------------------------------------------------------
  // SVG Icon Factory
  // ---------------------------------------------------------------------------
  function createSvgIcon(type, opts) {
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
    } else if (type === 'fold-bar') {
      // Distinct horizontal browser tab-bar fold icon (inward arrows between rails)
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '2.5'); l1.setAttribute('y1', '3.5');
      l1.setAttribute('x2', '2.5'); l1.setAttribute('y2', '12.5');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '13.5'); l2.setAttribute('y1', '3.5');
      l2.setAttribute('x2', '13.5'); l2.setAttribute('y2', '12.5');
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M5 6l2 2-2 2M11 6L9 8l2 2');
      svg.append(l1, l2, p);
    } else if (type === 'unfold-bar') {
      // Distinct horizontal browser tab-bar unfold icon (outward arrows between rails)
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '2.5'); l1.setAttribute('y1', '3.5');
      l1.setAttribute('x2', '2.5'); l1.setAttribute('y2', '12.5');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '13.5'); l2.setAttribute('y1', '3.5');
      l2.setAttribute('x2', '13.5'); l2.setAttribute('y2', '12.5');
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M6.5 6L4.5 8l2 2M9.5 6l2 2-2 2');
      svg.append(l1, l2, p);
    } else if (type === 'more') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'none');
      for (const cx of [3.5, 8, 12.5]) {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', String(cx));
        c.setAttribute('cy', '8');
        c.setAttribute('r', '1.25');
        svg.appendChild(c);
      }
    } else if (type === 'stash') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const r1 = document.createElementNS(ns, 'rect');
      r1.setAttribute('x', '2'); r1.setAttribute('y', '3');
      r1.setAttribute('width', '12'); r1.setAttribute('height', '3');
      r1.setAttribute('rx', '1');
      const r2 = document.createElementNS(ns, 'path');
      r2.setAttribute('d', 'M3.5 6v6.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6');
      const l1 = document.createElementNS(ns, 'path');
      l1.setAttribute('d', 'M6.5 9.5h3');
      svg.append(r1, r2, l1);
    } else if (type === 'rename') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M11.5 2.5l2 2L5.5 12.5H3.5v-2l8-8z');
      svg.appendChild(p);
    } else if (type === 'park') {
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      if (opts && opts.size) {
        svg.setAttribute('width', String(opts.size));
        svg.setAttribute('height', String(opts.size));
      }
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M12.5 9.5A5 5 0 0 1 6.5 3.5a5 5 0 1 0 6 6z');
      svg.appendChild(p);
    } else if (type === 'ungroup') {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      const r1 = document.createElementNS(ns, 'rect');
      r1.setAttribute('x', '2.5'); r1.setAttribute('y', '2.5');
      r1.setAttribute('width', '4.5'); r1.setAttribute('height', '4.5'); r1.setAttribute('rx', '1');
      const r2 = document.createElementNS(ns, 'rect');
      r2.setAttribute('x', '9'); r2.setAttribute('y', '9');
      r2.setAttribute('width', '4.5'); r2.setAttribute('height', '4.5'); r2.setAttribute('rx', '1');
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M9.5 3.5h3v3M6.5 12.5h-3v-3');
      svg.append(r1, r2, p);
    } else if (type === 'audio') {
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.setAttribute('stroke-width', '1.6');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M2.5 6.2h2.8L8.8 3v10L5.3 9.8H2.5z');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M11.2 5.8a3.2 3.2 0 0 1 0 4.4');
      svg.append(p1, p2);
    } else if (type === 'pin') {
      svg.setAttribute('width', '13');
      svg.setAttribute('height', '13');
      const filled = opts && opts.filled;
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M5.5 2.5h5l-.8 4.2 2.3 2v1.3H4V8.7l2.3-2-.8-4.2z');
      if (filled) p.setAttribute('fill', 'currentColor');
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', '8'); l.setAttribute('y1', '10');
      l.setAttribute('x2', '8'); l.setAttribute('y2', '14');
      svg.append(p, l);
    } else if (type === 'close') {
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M4 4l8 8m0-8l-8 8');
      svg.appendChild(p1);
    } else if (type === 'grip') {
      svg.setAttribute('width', '10');
      svg.setAttribute('height', '12');
      svg.setAttribute('viewBox', '0 0 10 14');
      svg.classList.add('drag-grip');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'none');
      const coords = [
        [3, 3], [7, 3],
        [3, 7], [7, 7],
        [3, 11], [7, 11]
      ];
      for (const [cx, cy] of coords) {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', String(cx));
        c.setAttribute('cy', String(cy));
        c.setAttribute('r', '1.1');
        svg.appendChild(c);
      }
    } else if (type === 'theme-auto') {
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      const ring = document.createElementNS(ns, 'circle');
      ring.setAttribute('cx', '8');
      ring.setAttribute('cy', '8');
      ring.setAttribute('r', '5.5');
      const half = document.createElementNS(ns, 'path');
      half.setAttribute('d', 'M8 2.5a5.5 5.5 0 0 1 0 11z');
      half.setAttribute('fill', 'currentColor');
      half.setAttribute('stroke', 'none');
      svg.append(ring, half);
    } else if (type === 'theme-dark') {
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      const moon = document.createElementNS(ns, 'path');
      moon.setAttribute('d', 'M12.8 9.8A5.4 5.4 0 0 1 6.2 3.2a5.5 5.5 0 1 0 6.6 6.6z');
      svg.appendChild(moon);
    } else if (type === 'theme-light') {
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      const core = document.createElementNS(ns, 'circle');
      core.setAttribute('cx', '8');
      core.setAttribute('cy', '8');
      core.setAttribute('r', '3');
      svg.appendChild(core);
      const rays = [
        ['8', '2', '8', '3.3'],
        ['8', '12.7', '8', '14'],
        ['2', '8', '3.3', '8'],
        ['12.7', '8', '14', '8'],
        ['3.8', '3.8', '4.7', '4.7'],
        ['11.3', '11.3', '12.2', '12.2'],
        ['12.2', '3.8', '11.3', '4.7'],
        ['4.7', '11.3', '3.8', '12.2']
      ];
      for (const [x1, y1, x2, y2] of rays) {
        const ray = document.createElementNS(ns, 'line');
        ray.setAttribute('x1', x1);
        ray.setAttribute('y1', y1);
        ray.setAttribute('x2', x2);
        ray.setAttribute('y2', y2);
        svg.appendChild(ray);
      }
    } else {
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.classList.add('tab-favicon-fallback');
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', '3'); r.setAttribute('y', '2');
      r.setAttribute('width', '10'); r.setAttribute('height', '12');
      r.setAttribute('rx', '1.5');
      svg.appendChild(r);
    }
    return svg;
  }

  function normalizeTheme(val) {
    const valid = (S && Array.isArray(S.VALID_THEMES) && S.VALID_THEMES.length)
      ? S.VALID_THEMES
      : ['auto', 'light', 'dark'];
    return valid.includes(val) ? val : 'auto';
  }

  function readCachedTheme() {
    try {
      return normalizeTheme(window.localStorage.getItem(THEME_CACHE_KEY));
    } catch (_) {
      return 'auto';
    }
  }

  function themeStatusLabel(theme) {
    if (theme === 'dark') return 'Theme: Dark';
    if (theme === 'light') return 'Theme: Light';
    return 'Theme: Auto (system)';
  }

  function applyTheme(theme) {
    const next = normalizeTheme(theme);
    currentTheme = next;
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem(THEME_CACHE_KEY, next);
    } catch (_) {
      // ignore storage errors
    }
    if (themeToggleBtn) {
      const nextStep = THEME_CYCLE[next] || 'dark';
      const nextStepLabel = nextStep === 'dark' ? 'Dark' : (nextStep === 'light' ? 'Light' : 'Auto');
      const tip = `${themeStatusLabel(next)} — click for ${nextStepLabel}`;
      themeToggleBtn.title = tip;
      themeToggleBtn.setAttribute('aria-label', tip);
      themeToggleBtn.innerHTML = '';
      themeToggleBtn.appendChild(createSvgIcon(`theme-${next}`));
    }
  }

  // Apply cached theme synchronously to avoid flash-of-wrong-theme before storage loads
  applyTheme(readCachedTheme());

  function createFaviconEl(favUrl) {
    if (/^(?:https?:|data:)/i.test(favUrl || '')) {
      const img = document.createElement('img');
      img.className = 'tab-favicon';
      img.width = 14;
      img.height = 14;
      img.alt = '';
      img.src = favUrl;
      img.addEventListener('error', () => {
        img.replaceWith(createSvgIcon('doc'));
      }, { once: true });
      return img;
    }
    return createSvgIcon('doc');
  }

  // ---------------------------------------------------------------------------
  // Side Panel Live-Refresh Guard
  // ---------------------------------------------------------------------------
  function hasActiveInteraction() {
    if (!movePopoverEl.hidden || !groupMenuEl.hidden) return true;
    if (renamingGroupId !== null) return true;
    if (isDraggingTab) return true;
    return false;
  }

  function flushPendingRefreshIfReady() {
    if (pendingLiveRefresh && !hasActiveInteraction()) {
      pendingLiveRefresh = false;
      scheduleLiveRefresh();
    }
  }

  function scheduleLiveRefresh() {
    if (hasActiveInteraction()) {
      pendingLiveRefresh = true;
      return;
    }
    clearTimeout(liveRefreshTimer);
    liveRefreshTimer = setTimeout(() => {
      if (hasActiveInteraction()) {
        pendingLiveRefresh = true;
        return;
      }
      refreshState().catch(() => {});
    }, 140);
  }

  // ---------------------------------------------------------------------------
  // Floating Portals (Viewport-Flip Positioning & Focus Trap)
  // ---------------------------------------------------------------------------
  function getFocusableElements(container) {
    return Array.from(
      container.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => el.offsetParent !== null);
  }

  function trapFocusInContainer(e, container) {
    if (e.key !== 'Tab') return;
    const focusables = getFocusableElements(container);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function placeFloating(el, anchorRect) {
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Measure actual rendered size while hidden visually
    el.style.visibility = 'hidden';
    el.hidden = false;
    const width = el.offsetWidth || 280;
    const height = Math.min(el.offsetHeight || 260, vh - pad * 2);

    let left = anchorRect.right - width;
    if (left < pad) left = pad;
    if (left + width > vw - pad) left = Math.max(pad, vw - width - pad);

    let top = anchorRect.bottom + 4;
    if (top + height > vh - pad) {
      const aboveTop = anchorRect.top - height - 4;
      if (aboveTop >= pad) {
        top = aboveTop;
      } else {
        top = Math.max(pad, vh - height - pad);
      }
    }

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.visibility = '';
  }

  function closePortals(restoreFocus) {
    const triggerToFocus = restoreFocus ? lastPortalTriggerEl : null;
    backdropEl.hidden = true;
    movePopoverEl.hidden = true;
    groupMenuEl.hidden = true;
    movePopoverEl.innerHTML = '';
    groupMenuEl.innerHTML = '';
    activeMoveContext = null;
    moveState = null;
    activeMenuContext = null;
    lastPortalTriggerEl = null;

    document.querySelectorAll('.popover-open').forEach((n) => n.classList.remove('popover-open'));
    document.querySelectorAll('.menu-open').forEach((n) => n.classList.remove('menu-open'));

    if (triggerToFocus && document.contains(triggerToFocus)) {
      triggerToFocus.focus();
    }
    flushPendingRefreshIfReady();
  }

  backdropEl.addEventListener('click', () => closePortals(true));

  document.addEventListener('keydown', (e) => {
    if (!movePopoverEl.hidden) {
      trapFocusInContainer(e, movePopoverEl);
      if (e.key === 'Escape') {
        e.preventDefault();
        if (moveState && moveState.mode !== 'list') {
          const trig = activeMoveContext && activeMoveContext.triggerEl;
          moveState.mode = 'list';
          renderMovePopover();
          if (trig && document.contains(trig)) {
            placeFloating(movePopoverEl, trig.getBoundingClientRect());
          }
          const inp = movePopoverEl.querySelector('.move-search');
          if (inp) inp.focus();
        } else {
          closePortals(true);
        }
      }
      return;
    }
    if (!groupMenuEl.hidden) {
      trapFocusInContainer(e, groupMenuEl);
      if (e.key === 'Escape') {
        e.preventDefault();
        closePortals(true);
      }
    }
  });

  // ---------------------------------------------------------------------------
  // Custom Searchable Move Popover
  // ---------------------------------------------------------------------------
  async function executeMoveRequest(payload, tabTitleFallback) {
    closePortals(false);
    const res = await sendRuntimeMessage({ action: 'moveTab', ...payload });
    if (res && res.ok) {
      if (typeof res.groupId === 'number' && res.groupId !== -1) {
        expandedGroupIds.add(res.groupId);
      }
      if (res.learnedDomain) {
        const dest = res.groupTitle || (payload.targetGroupId === -1 ? 'Ungrouped' : tabTitleFallback || 'group');
        setStatus(`Moved → ${dest} · Learned ${res.learnedDomain}`, false, {
          learnedDomain: res.learnedDomain
        });
      } else {
        const fallback = res.groupTitle
          ? `Moved → ${res.groupTitle}`
          : (payload.targetGroupId === -1 ? 'Ungrouped tab' : 'Moved tab');
        setStatus(res.message || fallback, false);
      }
    } else {
      setStatus((res && (res.error || res.message)) || 'Could not move tab.', true);
    }
    await refreshState();
  }

  function openMovePopover(tab, windowGroups, categories, anchorBtn) {
    closePortals(false);
    const domain = getTabDomain(tab);
    const isMulti = isMultiPurposeDomainSafe(domain);
    const assignable = (categories || []).filter((c) => c.id !== 'other');

    activeMoveContext = {
      tab,
      windowGroups: windowGroups || [],
      categories: categories || [],
      domain,
      isMulti,
      triggerEl: anchorBtn
    };
    lastPortalTriggerEl = anchorBtn;

    moveState = {
      query: '',
      highlightIdx: 0,
      mode: 'list', // 'list' | 'new-group' | 'add-rule'
      newName: '',
      newEmoji: '',
      newColor: 'blue',
      saveAsCategory: false,
      ruleCategoryId: assignable.length ? assignable[0].id : 'other',
      remember: Boolean(domain) && !isMulti
    };

    const row = anchorBtn.closest('.tab-row');
    if (row) row.classList.add('popover-open');

    backdropEl.hidden = false;
    renderMovePopover();
    placeFloating(movePopoverEl, anchorBtn.getBoundingClientRect());
    const searchInp = movePopoverEl.querySelector('.move-search');
    if (searchInp) searchInp.focus();
  }

  function updateMoveHighlight(optionEls) {
    if (!optionEls.length) {
      moveState.highlightIdx = -1;
      return;
    }
    if (moveState.highlightIdx < 0) moveState.highlightIdx = optionEls.length - 1;
    if (moveState.highlightIdx >= optionEls.length) moveState.highlightIdx = 0;

    optionEls.forEach((btn, idx) => {
      const active = idx === moveState.highlightIdx;
      btn.classList.toggle('is-highlighted', active);
      if (active) {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function renderMovePopover() {
    if (!activeMoveContext || !moveState) return;
    const { tab, windowGroups, categories, domain, isMulti, triggerEl } = activeMoveContext;
    const q = moveState.query.trim().toLowerCase();
    const isGrouped = typeof tab.groupId === 'number' && tab.groupId !== -1;
    const tabWinId = typeof tab.windowId === 'number' ? tab.windowId : currentWindowId;
    const getLearnFlag = () => Boolean(domain && moveState && moveState.remember);

    // Exclude tab's current group from Open groups
    const openGroups = windowGroups.filter((g) => {
      if (g.id === tab.groupId) return false;
      if (!q) return true;
      return (g.title || '').toLowerCase().includes(q);
    });

    const openCatIds = getOpenCategoryIdsForWindow(windowGroups, categories);
    const otherCategories = categories.filter((c) => {
      if (openCatIds.has(c.id)) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
    });

    movePopoverEl.innerHTML = '';

    // Search header
    const head = document.createElement('div');
    head.className = 'move-popover-head';
    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'move-search';
    searchInput.placeholder = 'Move to group or category…';
    searchInput.setAttribute('aria-label', 'Search groups and categories');
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    searchInput.value = moveState.query;
    head.appendChild(searchInput);
    movePopoverEl.appendChild(head);

    // Body
    const body = document.createElement('div');
    body.className = 'move-popover-body';
    const optionEls = [];

    if (moveState.mode === 'list') {
      if (openGroups.length > 0) {
        const lbl = document.createElement('div');
        lbl.className = 'move-section-label';
        lbl.textContent = 'Open groups';
        body.appendChild(lbl);

        for (const g of openGroups) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'move-option';

          const chip = document.createElement('span');
          chip.className = 'color-chip';
          chip.setAttribute('data-color', g.color || 'grey');

          const text = document.createElement('span');
          text.className = 'move-option-label';
          text.textContent = g.title || 'Untitled group';

          btn.append(chip, text);
          btn.addEventListener('click', () => {
            executeMoveRequest({
              windowId: tabWinId,
              tabId: tab.id,
              targetGroupId: g.id,
              learn: getLearnFlag()
            }, g.title);
          });
          body.appendChild(btn);
          optionEls.push(btn);
        }
      }

      if (otherCategories.length > 0) {
        const lbl = document.createElement('div');
        lbl.className = 'move-section-label';
        lbl.textContent = 'Other categories';
        body.appendChild(lbl);

        for (const cat of otherCategories) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'move-option';

          const chip = document.createElement('span');
          chip.className = 'color-chip';
          chip.setAttribute('data-color', cat.color || 'grey');

          const text = document.createElement('span');
          text.className = 'move-option-label';
          text.textContent = C.formatGroupTitle(cat);

          const meta = document.createElement('span');
          meta.className = 'move-option-meta';
          meta.textContent = 'Create';

          btn.append(chip, text, meta);
          btn.addEventListener('click', () => {
            executeMoveRequest({
              windowId: tabWinId,
              tabId: tab.id,
              targetCategoryId: cat.id,
              learn: getLearnFlag()
            }, C.formatGroupTitle(cat));
          });
          body.appendChild(btn);
          optionEls.push(btn);
        }
      }

      if (openGroups.length === 0 && otherCategories.length === 0 && q) {
        const empty = document.createElement('div');
        empty.className = 'move-empty';
        empty.textContent = `No matching groups for "${moveState.query.trim()}".`;
        body.appendChild(empty);
      }

      movePopoverEl.appendChild(body);

      // Pinned action strip (always immediately visible below scrollable groups/categories)
      const actionsStrip = document.createElement('div');
      actionsStrip.className = 'move-popover-actions';

      // + New group…
      const newBtn = document.createElement('button');
      newBtn.type = 'button';
      newBtn.className = 'move-option move-option-create';
      const plus = document.createElement('span');
      plus.className = 'move-option-icon';
      plus.textContent = '+';
      const newLbl = document.createElement('span');
      newLbl.className = 'move-option-label';
      newLbl.textContent = q ? `New group "${moveState.query.trim()}"…` : 'New group…';
      newBtn.append(plus, newLbl);
      newBtn.addEventListener('click', () => {
        moveState.mode = 'new-group';
        moveState.newName = moveState.query.trim();
        renderMovePopover();
        if (triggerEl && document.contains(triggerEl)) {
          placeFloating(movePopoverEl, triggerEl.getBoundingClientRect());
        }
        const nameInp = movePopoverEl.querySelector('.new-group-input');
        if (nameInp) nameInp.focus();
      });
      actionsStrip.appendChild(newBtn);
      optionEls.push(newBtn);

      // Ungroup (only when currently grouped)
      if (isGrouped) {
        const ungBtn = document.createElement('button');
        ungBtn.type = 'button';
        ungBtn.className = 'move-option';
        const uChip = document.createElement('span');
        uChip.className = 'ungrouped-chip';
        const uLbl = document.createElement('span');
        uLbl.className = 'move-option-label';
        uLbl.textContent = 'Ungroup';
        ungBtn.append(uChip, uLbl);
        ungBtn.addEventListener('click', () => {
          executeMoveRequest({
            windowId: tabWinId,
            tabId: tab.id,
            targetGroupId: -1,
            learn: getLearnFlag()
          }, 'Ungrouped');
        });
        actionsStrip.appendChild(ungBtn);
        optionEls.push(ungBtn);
      }

      // Add rule for <domain>…
      if (domain) {
        const ruleBtn = document.createElement('button');
        ruleBtn.type = 'button';
        ruleBtn.className = 'move-option move-option-rule';
        const rIcon = document.createElement('span');
        rIcon.className = 'move-option-icon';
        rIcon.textContent = '⚙';
        const rLbl = document.createElement('span');
        rLbl.className = 'move-option-label';
        rLbl.textContent = `Add rule for ${domain}…`;
        ruleBtn.append(rIcon, rLbl);
        ruleBtn.addEventListener('click', () => {
          moveState.mode = 'add-rule';
          renderMovePopover();
          if (triggerEl && document.contains(triggerEl)) {
            placeFloating(movePopoverEl, triggerEl.getBoundingClientRect());
          }
          const sel = movePopoverEl.querySelector('.new-group-select');
          if (sel) sel.focus();
        });
        actionsStrip.appendChild(ruleBtn);
        optionEls.push(ruleBtn);
      }

      movePopoverEl.appendChild(actionsStrip);
      updateMoveHighlight(optionEls);
    } else if (moveState.mode === 'new-group') {
      const card = document.createElement('div');
      card.className = 'new-group-inline';

      const topRow = document.createElement('div');
      topRow.className = 'new-group-row';

      const emojiInp = document.createElement('input');
      emojiInp.type = 'text';
      emojiInp.className = 'new-group-emoji';
      emojiInp.maxLength = 4;
      emojiInp.value = moveState.newEmoji;
      emojiInp.placeholder = C.autoPickEmoji(moveState.newName || 'Group', domain) || '✨';
      emojiInp.title = 'Optional emoji (auto-picked if blank)';
      emojiInp.setAttribute('aria-label', 'Optional emoji');

      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.className = 'new-group-input';
      nameInp.placeholder = 'Group name (e.g. Trip to Japan)';
      nameInp.value = moveState.newName;
      nameInp.setAttribute('aria-label', 'New group name');

      emojiInp.addEventListener('input', () => {
        moveState.newEmoji = emojiInp.value;
      });
      nameInp.addEventListener('input', () => {
        moveState.newName = nameInp.value;
        emojiInp.placeholder = C.autoPickEmoji(moveState.newName || 'Group', domain) || '✨';
      });

      const submitNewGroup = () => {
        const trimmedName = (moveState.newName || '').trim();
        if (!trimmedName) {
          nameInp.focus();
          return;
        }
        const emojiVal = (moveState.newEmoji || '').trim();
        executeMoveRequest({
          windowId: tabWinId,
          tabId: tab.id,
          newGroup: {
            name: trimmedName,
            color: moveState.newColor,
            emoji: emojiVal || undefined,
            saveAsCategory: Boolean(moveState.saveAsCategory)
          },
          learn: getLearnFlag()
        }, trimmedName);
      };

      nameInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitNewGroup();
        }
      });
      emojiInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitNewGroup();
        }
      });

      topRow.append(emojiInp, nameInp);

      const swatches = document.createElement('div');
      swatches.className = 'color-swatches';
      swatches.setAttribute('role', 'radiogroup');
      swatches.setAttribute('aria-label', 'Group color');
      for (const col of VALID_COLORS) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `color-swatch${moveState.newColor === col ? ' is-selected' : ''}`;
        sw.title = col;
        sw.setAttribute('aria-label', `Color ${col}`);
        sw.setAttribute('aria-checked', String(moveState.newColor === col));
        sw.setAttribute('role', 'radio');
        const chip = document.createElement('span');
        chip.className = 'color-chip';
        chip.setAttribute('data-color', col);
        sw.appendChild(chip);
        sw.addEventListener('click', () => {
          moveState.newColor = col;
          swatches.querySelectorAll('.color-swatch').forEach((b) => {
            const on = b === sw;
            b.classList.toggle('is-selected', on);
            b.setAttribute('aria-checked', String(on));
          });
        });
        swatches.appendChild(sw);
      }

      const saveCatLbl = document.createElement('label');
      saveCatLbl.className = 'new-group-check';
      const saveCatChk = document.createElement('input');
      saveCatChk.type = 'checkbox';
      saveCatChk.checked = Boolean(moveState.saveAsCategory);
      saveCatChk.addEventListener('change', () => {
        moveState.saveAsCategory = saveCatChk.checked;
      });
      const saveCatText = document.createElement('span');
      saveCatText.textContent = 'Save as reusable category';
      saveCatLbl.append(saveCatChk, saveCatText);

      const actions = document.createElement('div');
      actions.className = 'new-group-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'group-rename-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        moveState.mode = 'list';
        renderMovePopover();
        if (triggerEl) placeFloating(movePopoverEl, triggerEl.getBoundingClientRect());
        const inp = movePopoverEl.querySelector('.move-search');
        if (inp) inp.focus();
      });

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'group-rename-btn primary';
      createBtn.textContent = 'Create & move';
      createBtn.addEventListener('click', submitNewGroup);

      actions.append(cancelBtn, createBtn);
      card.append(topRow, swatches, saveCatLbl, actions);
      body.appendChild(card);
    } else if (moveState.mode === 'add-rule') {
      const card = document.createElement('div');
      card.className = 'new-group-inline';

      const title = document.createElement('div');
      title.className = 'new-rule-title';
      title.append('Always match domain ');
      const code = document.createElement('code');
      code.textContent = domain;
      title.append(code, ' →');

      const sel = document.createElement('select');
      sel.className = 'new-group-select';
      sel.setAttribute('aria-label', `Target category for ${domain}`);
      for (const cat of categories) {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = C.formatGroupTitle(cat);
        if (cat.id === moveState.ruleCategoryId) opt.selected = true;
        sel.appendChild(opt);
      }
      const ungroupedOpt = document.createElement('option');
      ungroupedOpt.value = '__ungrouped__';
      ungroupedOpt.textContent = 'Leave ungrouped';
      if (moveState.ruleCategoryId === '__ungrouped__') ungroupedOpt.selected = true;
      sel.appendChild(ungroupedOpt);

      sel.addEventListener('change', () => {
        moveState.ruleCategoryId = sel.value;
      });

      const actions = document.createElement('div');
      actions.className = 'new-group-actions';

      const openRulesLink = document.createElement('button');
      openRulesLink.type = 'button';
      openRulesLink.className = 'new-group-link';
      openRulesLink.textContent = 'All rules ↗';
      openRulesLink.title = 'Open Settings → Rules & Learned';
      openRulesLink.addEventListener('click', () => {
        closePortals(false);
        if (chrome.runtime && typeof chrome.runtime.getURL === 'function' && chrome.tabs && typeof chrome.tabs.create === 'function') {
          chrome.tabs.create({ url: chrome.runtime.getURL('options.html#rules') });
        } else {
          chrome.runtime.openOptionsPage();
        }
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'group-rename-btn';
      cancelBtn.textContent = 'Back';
      cancelBtn.addEventListener('click', () => {
        moveState.mode = 'list';
        renderMovePopover();
        if (triggerEl) placeFloating(movePopoverEl, triggerEl.getBoundingClientRect());
        const inp = movePopoverEl.querySelector('.move-search');
        if (inp) inp.focus();
      });

      const saveRuleAction = async () => {
        const targetId = sel.value;
        const created = await S.addCustomRule({
          type: 'domain',
          pattern: domain,
          categoryId: targetId
        });
        if (!created) {
          setStatus(`Could not add rule for ${domain}.`, true);
          return;
        }
        const cat = categories.find((c) => c.id === targetId);
        const label = targetId === '__ungrouped__'
          ? 'Leave ungrouped'
          : (cat ? C.formatGroupTitle(cat) : targetId);
        closePortals(false);
        setStatus(`Added rule: ${domain} → ${label}`, false);
        await refreshState();
      };

      sel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveRuleAction();
        }
      });

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'group-rename-btn primary';
      saveBtn.textContent = 'Save rule';
      saveBtn.addEventListener('click', saveRuleAction);

      actions.append(openRulesLink, cancelBtn, saveBtn);
      card.append(title, sel, actions);
      body.appendChild(card);
      movePopoverEl.appendChild(body);
    }

    if (moveState.mode === 'new-group') {
      movePopoverEl.appendChild(body);
    }

    // Smart Remember for <domain> footer (shown whenever tab has a web domain)
    if (domain && moveState.mode !== 'add-rule') {
      const footer = document.createElement('div');
      footer.className = 'move-popover-footer';

      const lbl = document.createElement('label');
      lbl.className = 'remember-label';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(moveState.remember);
      chk.addEventListener('change', () => {
        moveState.remember = chk.checked;
      });
      const txt = document.createElement('span');
      txt.append('Remember for ');
      const domCode = document.createElement('code');
      domCode.textContent = domain;
      txt.append(domCode);
      lbl.append(chk, txt);
      footer.appendChild(lbl);

      if (isMulti) {
        const note = document.createElement('div');
        note.className = 'remember-note';
        note.textContent = 'Multi-purpose domain — unchecked by default';
        footer.appendChild(note);
      }

      movePopoverEl.appendChild(footer);
    }

    // Wire search input events
    searchInput.addEventListener('input', (e) => {
      moveState.query = e.target.value;
      moveState.highlightIdx = 0;
      if (moveState.mode !== 'list') {
        moveState.mode = 'list';
      }
      const pos = e.target.selectionStart;
      renderMovePopover();
      if (triggerEl && document.contains(triggerEl)) {
        placeFloating(movePopoverEl, triggerEl.getBoundingClientRect());
      }
      const nextInp = movePopoverEl.querySelector('.move-search');
      if (nextInp) {
        nextInp.focus();
        if (typeof pos === 'number') {
          nextInp.setSelectionRange(pos, pos);
        }
      }
    });

    movePopoverEl.onkeydown = (e) => {
      if (moveState.mode !== 'list') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveState.highlightIdx += 1;
        updateMoveHighlight(optionEls);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveState.highlightIdx -= 1;
        updateMoveHighlight(optionEls);
      } else if (e.key === 'Enter' && document.activeElement === searchInput) {
        e.preventDefault();
        const target = optionEls[moveState.highlightIdx] || optionEls[0];
        if (target) target.click();
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Group Overflow Menu (⋯)
  // ---------------------------------------------------------------------------
  function openGroupMenu(group, groupTabs, anchorBtn) {
    closePortals(false);
    activeMenuContext = { group, groupTabs, triggerEl: anchorBtn };
    lastPortalTriggerEl = anchorBtn;

    const row = anchorBtn.closest('.group-row');
    if (row) row.classList.add('menu-open');

    groupMenuEl.innerHTML = '';

    const items = [
      { id: 'rename', label: 'Rename & recolor', icon: 'rename', danger: false },
      { id: 'park', label: 'Park group', icon: 'park', danger: false },
      { id: 'ungroup', label: 'Ungroup', icon: 'ungroup', danger: false },
      { divider: true },
      { id: 'close', label: 'Close group', icon: 'close', danger: true }
    ];

    const menuButtons = [];
    for (const item of items) {
      if (item.divider) {
        const div = document.createElement('div');
        div.className = 'move-divider';
        groupMenuEl.appendChild(div);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `group-menu-item${item.danger ? ' danger' : ''}`;
      btn.setAttribute('role', 'menuitem');
      btn.appendChild(createSvgIcon(item.icon, { size: 14 }));
      const span = document.createElement('span');
      span.textContent = item.label;
      btn.appendChild(span);

      btn.addEventListener('click', () => {
        const targetGroup = group;
        const targetTabs = groupTabs;
        closePortals(false);
        handleGroupMenuAction(targetGroup, targetTabs, item.id);
      });

      groupMenuEl.appendChild(btn);
      menuButtons.push(btn);
    }

    groupMenuEl.onkeydown = (e) => {
      const idx = menuButtons.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = menuButtons[(idx + 1 + menuButtons.length) % menuButtons.length];
        if (next) next.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = menuButtons[(idx - 1 + menuButtons.length) % menuButtons.length];
        if (prev) prev.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        if (menuButtons[0]) menuButtons[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        if (menuButtons[menuButtons.length - 1]) menuButtons[menuButtons.length - 1].focus();
      }
    };

    backdropEl.hidden = false;
    placeFloating(groupMenuEl, anchorBtn.getBoundingClientRect());
    if (menuButtons[0]) menuButtons[0].focus();
  }

  async function handleGroupMenuAction(group, groupTabs, action) {
    const winId = typeof group.windowId === 'number' ? group.windowId : currentWindowId;
    const { name } = splitEmojiAndName(group.title);

    if (action === 'rename') {
      renamingGroupId = group.id;
      rerenderFromSnapshot();
      const inp = groupsListEl.querySelector('.group-rename-input');
      if (inp) {
        inp.focus();
        inp.select();
      }
      return;
    }

    if (action === 'park') {
      const res = await sendRuntimeMessage({
        action: 'parkGroup',
        windowId: winId,
        groupId: group.id
      });
      if (res && res.ok) {
        setStatus(res.message || `Parked tabs in ${name}`, false);
      } else {
        setStatus((res && (res.error || res.message)) || `Could not park ${name}.`, true);
      }
      await refreshState();
      return;
    }

    if (action === 'ungroup') {
      if (!groupTabs || groupTabs.length === 0) return;
      const res = await sendRuntimeMessage({
        action: 'ungroupGroup',
        windowId: winId,
        groupId: group.id
      });
      if (res && res.ok) {
        setStatus(res.message || `Ungrouped ${name}`, false);
      } else {
        setStatus((res && (res.message || res.error)) || 'Could not ungroup tabs.', true);
      }
      await refreshState();
      return;
    }

    if (action === 'close') {
      const res = await sendRuntimeMessage({
        action: 'closeGroup',
        windowId: winId,
        groupId: group.id
      });
      if (res && res.ok) {
        setStatus(res.message || `Closed ${name}`, false);
      } else {
        setStatus((res && (res.error || res.message)) || `Could not close ${name}.`, true);
      }
      await refreshState();
    }
  }

  function buildRenameEditorRow(group) {
    const winId = typeof group.windowId === 'number' ? group.windowId : currentWindowId;
    let chosenColor = group.color || 'grey';

    const wrap = document.createElement('div');
    wrap.className = 'group-rename-row';

    const top = document.createElement('div');
    top.className = 'group-rename-top';

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'group-rename-input';
    inp.value = group.title || '';
    inp.setAttribute('aria-label', 'Group name');

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'group-rename-btn primary';
    saveBtn.textContent = 'Save';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'group-rename-btn';
    cancelBtn.textContent = 'Cancel';

    const cancelEdit = () => {
      renamingGroupId = null;
      rerenderFromSnapshot();
      flushPendingRefreshIfReady();
    };

    const saveEdit = async () => {
      const nextTitle = inp.value.trim();
      renamingGroupId = null;
      if (!nextTitle) {
        rerenderFromSnapshot();
        flushPendingRefreshIfReady();
        return;
      }
      const res = await sendRuntimeMessage({
        action: 'renameGroup',
        windowId: winId,
        groupId: group.id,
        title: nextTitle,
        color: chosenColor
      });
      if (res && res.ok) {
        setStatus(res.message || `Renamed group to ${nextTitle}`, false);
      } else {
        setStatus((res && (res.error || res.message)) || 'Could not rename group.', true);
      }
      await refreshState();
      flushPendingRefreshIfReady();
    };

    saveBtn.addEventListener('click', saveEdit);
    cancelBtn.addEventListener('click', cancelEdit);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEdit();
      }
    });

    top.append(inp, saveBtn, cancelBtn);

    const swatches = document.createElement('div');
    swatches.className = 'color-swatches';
    swatches.setAttribute('role', 'radiogroup');
    swatches.setAttribute('aria-label', 'Group color');

    for (const col of VALID_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `color-swatch${chosenColor === col ? ' is-selected' : ''}`;
      sw.title = col;
      sw.setAttribute('aria-label', `Color ${col}`);
      sw.setAttribute('role', 'radio');
      sw.setAttribute('aria-checked', String(chosenColor === col));
      const chip = document.createElement('span');
      chip.className = 'color-chip';
      chip.setAttribute('data-color', col);
      sw.appendChild(chip);
      sw.addEventListener('click', () => {
        chosenColor = col;
        swatches.querySelectorAll('.color-swatch').forEach((b) => {
          const on = b === sw;
          b.classList.toggle('is-selected', on);
          b.setAttribute('aria-checked', String(on));
        });
      });
      swatches.appendChild(sw);
    }

    wrap.append(top, swatches);
    return wrap;
  }

  // ---------------------------------------------------------------------------
  // Suggestions
  // ---------------------------------------------------------------------------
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

      meta.append(dom, sub);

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
        const res = await sendRuntimeMessage({
          action: 'acceptSuggestion',
          windowId: currentWindowId,
          domain: item.domain,
          categoryId: select.value
        });
        if (res && res.ok) {
          setStatus(res.message || `Assigned ${item.domain}`, false);
        } else {
          await S.assignStranger(item.domain, select.value);
          const cat = assignableCategories.find((c) => c.id === select.value);
          const label = cat ? C.formatGroupTitle(cat) : select.value;
          setStatus(`Assigned ${item.domain} → ${label}`, false);
        }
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

      controls.append(select, acceptBtn, dismissBtn);
      card.append(meta, controls);
      suggestionsList.appendChild(card);
    }
  }

  // ---------------------------------------------------------------------------
  // Tab Row Builder (full-width titles + badges + surface-matched overlay)
  // ---------------------------------------------------------------------------
  function buildTabRow(tab, windowGroups, categories, dupRoles, options) {
    const opts = options || {};
    const isPinned = Boolean(opts.isPinned || tab.pinned);
    const dupInfo = dupRoles ? dupRoles.get(tab.id) : null;
    const isActive = Boolean(tab.active && (currentScope === 'window' || tab.windowId === currentWindowId));

    const entryIndex = visibleTabEntries.length;
    const isKbSelected = entryIndex === kbSelectedIndex;

    const tabRow = document.createElement('div');
    tabRow.className = [
      'tab-row',
      isActive ? 'is-active-tab' : '',
      tab.discarded ? 'discarded' : '',
      isKbSelected ? 'is-kb-selected' : ''
    ].filter(Boolean).join(' ');
    tabRow.dataset.tabId = String(tab.id);

    visibleTabEntries.push({ tab, rowEl: tabRow });

    if (!isPinned && !opts.disableDrag) {
      tabRow.draggable = true;
      tabRow.addEventListener('dragstart', (e) => {
        isDraggingTab = true;
        tabRow.classList.add('dragging');
        e.dataTransfer.setData('text/plain', String(tab.id));
        e.dataTransfer.effectAllowed = 'move';
      });
      tabRow.addEventListener('dragend', () => {
        isDraggingTab = false;
        tabRow.classList.remove('dragging');
        groupsListEl.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));
        flushPendingRefreshIfReady();
      });
      tabRow.appendChild(createSvgIcon('grip'));
    }

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'tab-focus-btn';
    const domain = getTabDomain(tab);
    focusBtn.title = domain
      ? `${tab.title || tab.url || 'Switch to tab'} (${domain})`
      : (tab.title || tab.url || 'Switch to tab');

    focusBtn.appendChild(createFaviconEl(tab.favIconUrl));

    const titleSpan = document.createElement('span');
    titleSpan.className = 'tab-title';
    titleSpan.textContent = tab.title || tab.url || 'Untitled tab';
    focusBtn.appendChild(titleSpan);

    // Compact status badges
    const badgesWrap = document.createElement('span');
    badgesWrap.className = 'tab-badges';
    let hasBadges = false;

    if (tab.audible) {
      const audioBadge = document.createElement('span');
      audioBadge.className = 'tab-badge tab-badge-audio';
      audioBadge.title = 'Playing audio';
      audioBadge.setAttribute('aria-label', 'Playing audio');
      audioBadge.appendChild(createSvgIcon('audio'));
      badgesWrap.appendChild(audioBadge);
      hasBadges = true;
    }

    if (tab.discarded) {
      const parkBadge = document.createElement('span');
      parkBadge.className = 'tab-badge tab-badge-parked';
      parkBadge.title = 'Parked to save memory';
      parkBadge.appendChild(createSvgIcon('park', { size: 10 }));
      badgesWrap.appendChild(parkBadge);
      hasBadges = true;
    }

    if (dupInfo) {
      if (isDupFilterActive) {
        const badge = document.createElement('span');
        if (dupInfo.role === 'keep') {
          badge.className = 'tab-badge tab-badge-keep';
          badge.textContent = `Keep · ${dupInfo.reason}`;
          badge.title = `TabTidy keeps this copy (${dupInfo.reason})`;
        } else {
          badge.className = 'tab-badge tab-badge-close';
          badge.textContent = 'Close';
          badge.title = 'Duplicate copy closed by Close duplicates';
        }
        badgesWrap.appendChild(badge);
        hasBadges = true;
      } else if (dupInfo.role === 'close') {
        const dupBadge = document.createElement('span');
        dupBadge.className = 'tab-badge tab-badge-dup';
        dupBadge.textContent = 'Dup';
        dupBadge.title = 'Duplicate tab — click header duplicate count to inspect';
        badgesWrap.appendChild(dupBadge);
        hasBadges = true;
      }
    }

    if (hasBadges) {
      focusBtn.appendChild(badgesWrap);
    }

    focusBtn.addEventListener('click', () => {
      focusAndActivateTab(tab);
    });

    // Surface-matched hover/focus overlay controls
    const overlay = document.createElement('div');
    overlay.className = 'tab-row-overlay';

    if (!isPinned && !opts.hideMove) {
      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'tab-move-btn';
      moveBtn.textContent = 'Move ▾';
      moveBtn.setAttribute('aria-haspopup', 'dialog');
      moveBtn.setAttribute('aria-label', `Move ${tab.title || 'tab'} to group`);
      moveBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openMovePopover(tab, windowGroups, categories, moveBtn);
      });
      overlay.appendChild(moveBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tab-close-btn';
    closeBtn.title = `Close ${tab.title || 'tab'}`;
    closeBtn.setAttribute('aria-label', `Close ${tab.title || 'tab'}`);
    closeBtn.appendChild(createSvgIcon('close'));
    closeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const res = await sendRuntimeMessage({ action: 'closeTab', tabId: tab.id });
      if (res && res.ok) {
        setStatus(res.message || 'Closed tab', false);
      }
      await refreshState();
    });
    overlay.appendChild(closeBtn);

    tabRow.append(focusBtn, overlay);
    return tabRow;
  }

  // ---------------------------------------------------------------------------
  // Stashed Groups & Pinned Workspaces
  // ---------------------------------------------------------------------------
  function renderStashedGroups(stashedGroups) {
    stashedListEl.innerHTML = '';
    const items = Array.isArray(stashedGroups) ? stashedGroups : [];
    if (items.length === 0) {
      stashedSection.hidden = true;
      return;
    }

    stashedSection.hidden = false;
    stashedHeadingEl.textContent = `Stashed (${items.length})`;
    stashedToggleBtn.setAttribute('aria-expanded', String(isStashedExpanded));
    stashedChevronEl.textContent = '▸';
    stashedListEl.hidden = !isStashedExpanded;
    if (!isStashedExpanded) return;

    for (const item of items) {
      const isItemExpanded = expandedStashIds.has(item.id);
      const isPinnedWorkspace = Boolean(item.pinned);
      const tabCount = Array.isArray(item.tabs) ? item.tabs.length : 0;
      const relTime = formatRelativeTime(item.createdAt);

      const card = document.createElement('div');
      card.className = 'stashed-item';

      const row = document.createElement('div');
      row.className = 'stashed-row';

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'stashed-expand-btn';
      expandBtn.setAttribute('aria-expanded', String(isItemExpanded));
      expandBtn.appendChild(createSvgIcon('chevron'));

      const chip = document.createElement('span');
      chip.className = 'color-chip';
      chip.setAttribute('data-color', item.color || 'grey');
      expandBtn.appendChild(chip);

      const titleWrap = document.createElement('div');
      titleWrap.className = 'stashed-title-wrap';

      const titleLine = document.createElement('div');
      titleLine.className = 'stashed-title-line';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'stashed-title';
      titleSpan.textContent = item.title || 'Saved group';
      titleLine.appendChild(titleSpan);

      if (isPinnedWorkspace) {
        const pill = document.createElement('span');
        pill.className = 'workspace-pill';
        pill.textContent = 'Pinned';
        pill.title = 'Pinned workspace — stays saved when opened';
        titleLine.appendChild(pill);
      }

      const sub = document.createElement('span');
      sub.className = 'stashed-sub num';
      sub.textContent = relTime
        ? `${tabCount} ${tabCount === 1 ? 'tab' : 'tabs'} · ${relTime}`
        : `${tabCount} ${tabCount === 1 ? 'tab' : 'tabs'}`;

      titleWrap.append(titleLine, sub);
      expandBtn.appendChild(titleWrap);

      expandBtn.addEventListener('click', () => {
        if (expandedStashIds.has(item.id)) {
          expandedStashIds.delete(item.id);
        } else {
          expandedStashIds.add(item.id);
        }
        renderStashedGroups(items);
      });

      const actions = document.createElement('div');
      actions.className = 'stashed-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `row-icon-btn${isPinnedWorkspace ? ' is-active' : ''}`;
      pinBtn.title = isPinnedWorkspace
        ? 'Unpin workspace (remove on restore)'
        : 'Pin as reusable workspace (keep on open)';
      pinBtn.setAttribute('aria-label', pinBtn.title);
      pinBtn.setAttribute('aria-pressed', String(isPinnedWorkspace));
      pinBtn.appendChild(createSvgIcon('pin', { filled: isPinnedWorkspace }));
      pinBtn.addEventListener('click', async () => {
        const res = await sendRuntimeMessage({
          action: 'togglePinStashedGroup',
          stashId: item.id
        });
        if (res && res.ok) {
          setStatus(
            res.message || (isPinnedWorkspace ? `Unpinned ${item.title}` : `Pinned ${item.title} as workspace`),
            false
          );
        } else {
          setStatus((res && res.error) || 'Could not update pinned workspace.', true);
        }
        await refreshState();
      });

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn-restore';
      restoreBtn.textContent = isPinnedWorkspace ? 'Open' : 'Restore';
      restoreBtn.title = isPinnedWorkspace
        ? `Open a fresh copy of ${item.title || 'workspace'} (keeps it pinned)`
        : `Restore ${item.title || 'group'} and remove from stash`;
      restoreBtn.addEventListener('click', async () => {
        const res = await sendRuntimeMessage({
          action: 'restoreStashedGroup',
          windowId: currentWindowId,
          stashId: item.id
        });
        if (res && res.ok) {
          setStatus(res.message || (isPinnedWorkspace ? `Opened ${item.title}` : `Restored ${item.title}`), false);
        } else {
          setStatus((res && res.error) || 'Could not restore group.', true);
        }
        await refreshState();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'row-icon-btn danger';
      delBtn.title = `Delete stashed ${item.title || 'group'}`;
      delBtn.setAttribute('aria-label', delBtn.title);
      delBtn.appendChild(createSvgIcon('close'));
      delBtn.addEventListener('click', async () => {
        const res = await sendRuntimeMessage({ action: 'deleteStashedGroup', stashId: item.id });
        if (res && res.ok) {
          setStatus(res.message || `Deleted stashed ${item.title || 'group'}`, false);
        }
        await refreshState();
      });

      actions.append(pinBtn, restoreBtn, delBtn);
      row.append(expandBtn, actions);
      card.appendChild(row);

      if (isItemExpanded && tabCount > 0) {
        const tabsWrap = document.createElement('div');
        tabsWrap.className = 'stashed-tabs';

        item.tabs.forEach((stTab, idx) => {
          const stRow = document.createElement('div');
          stRow.className = 'stashed-tab-row';

          stRow.appendChild(createFaviconEl(stTab.favIconUrl));

          const linkBtn = document.createElement('button');
          linkBtn.type = 'button';
          linkBtn.className = 'stashed-tab-link';
          linkBtn.textContent = stTab.title || stTab.url || 'Saved tab';
          linkBtn.title = `Open ${stTab.title || stTab.url}`;
          linkBtn.addEventListener('click', async () => {
            const res = await sendRuntimeMessage({
              action: 'openStashedTab',
              windowId: currentWindowId,
              stashId: item.id,
              url: stTab.url
            });
            if (res && res.ok) {
              setStatus(res.message || `Opened ${stTab.title || 'tab'}`, false);
            } else {
              setStatus((res && res.error) || 'Could not open stashed tab.', true);
            }
            await refreshState();
          });

          const domSpan = document.createElement('span');
          domSpan.className = 'stashed-tab-domain';
          domSpan.textContent = (C && typeof C.extractDomain === 'function' ? C.extractDomain(stTab.url || '') : '') || '';

          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'row-icon-btn danger stashed-tab-remove';
          rmBtn.title = `Remove ${stTab.title || 'tab'} from stash`;
          rmBtn.setAttribute('aria-label', rmBtn.title);
          rmBtn.appendChild(createSvgIcon('close'));
          rmBtn.addEventListener('click', async () => {
            const res = await sendRuntimeMessage({
              action: 'removeStashedTab',
              stashId: item.id,
              index: idx
            });
            if (res && res.ok) {
              setStatus(res.message || 'Removed tab from stash', false);
            }
            await refreshState();
          });

          stRow.append(linkBtn, domSpan, rmBtn);
          tabsWrap.appendChild(stRow);
        });

        card.appendChild(tabsWrap);
      }

      stashedListEl.appendChild(card);
    }
  }

  // ---------------------------------------------------------------------------
  // Duplicate Audit View Renderer
  // ---------------------------------------------------------------------------
  function renderDuplicateAuditView(snapshot) {
    const { dupAudit, categories, windowSections } = snapshot;
    const query = searchQuery.trim().toLowerCase();

    const groupsByWindow = new Map();
    const labelByWindow = new Map();
    for (const sec of windowSections) {
      groupsByWindow.set(sec.id, sec.groups);
      labelByWindow.set(sec.id, sec.label);
    }

    let renderedSets = 0;
    for (const set of dupAudit.sets) {
      const matching = query
        ? set.tabs.filter((t) => tabMatchesQuery(t, query))
        : set.tabs;
      if (matching.length === 0) continue;

      renderedSets += 1;
      const block = document.createElement('div');
      block.className = 'group-block';

      const hdr = document.createElement('div');
      hdr.className = 'dup-set-header';

      const host = document.createElement('span');
      host.className = 'dup-set-host';
      host.textContent = set.domain;
      host.title = set.key;

      const cnt = document.createElement('span');
      cnt.className = 'dup-set-count num';
      cnt.textContent = `${matching.length} copies`;

      hdr.append(host, cnt);
      block.appendChild(hdr);

      const tabsWrap = document.createElement('div');
      tabsWrap.className = 'group-tabs';
      for (const tab of matching) {
        const winGroups = groupsByWindow.get(tab.windowId) || [];
        const row = buildTabRow(tab, winGroups, categories, dupAudit.roles, {
          disableDrag: true
        });
        if (currentScope === 'all') {
          const wLabel = labelByWindow.get(tab.windowId);
          const focusBtn = row.querySelector('.tab-focus-btn');
          if (wLabel && focusBtn) {
            focusBtn.title = `${wLabel} · ${focusBtn.title}`;
          }
        }
        tabsWrap.appendChild(row);
      }
      block.appendChild(tabsWrap);
      groupsListEl.appendChild(block);
    }

    if (renderedSets === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = query
        ? `No duplicate tabs match "${searchQuery.trim()}".`
        : 'No duplicate tabs found.';
      groupsListEl.appendChild(empty);
    }
  }

  // ---------------------------------------------------------------------------
  // Groups & Windows List Renderer
  // ---------------------------------------------------------------------------
  function renderWindowContents(container, winSection, allTabsLookup, categories, dupRoles, query) {
    const { id: winId, tabs, groups } = winSection;
    const pinnedKey = `${PINNED_PREFIX}${winId}`;
    const ungroupedKey = `${UNGROUPED_PREFIX}${winId}`;

    const pinnedTabs = tabs.filter((t) => t && t.pinned);
    const visiblePinned = query
      ? pinnedTabs.filter((t) => tabMatchesQuery(t, query))
      : pinnedTabs;

    const ungroupedTabs = tabs.filter((t) => {
      if (!t || t.pinned) return false;
      if (typeof t.groupId === 'number' && t.groupId !== -1) return false;
      const url = t.url || t.pendingUrl || '';
      return !C.isInternalUrl(url);
    });
    const visibleUngrouped = query
      ? ungroupedTabs.filter((t) => tabMatchesQuery(t, query))
      : ungroupedTabs;

    const tabsByGroup = new Map();
    for (const g of groups) tabsByGroup.set(g.id, []);
    for (const tab of tabs) {
      if (typeof tab.groupId === 'number' && tab.groupId !== -1 && tabsByGroup.has(tab.groupId)) {
        tabsByGroup.get(tab.groupId).push(tab);
      }
    }

    let renderedBlocks = 0;

    // 1. Collapsible Pinned section (switch & close only)
    if (visiblePinned.length > 0) {
      renderedBlocks += 1;
      const pinnedExpanded = query ? true : expandedGroupIds.has(pinnedKey);

      const pBlock = document.createElement('div');
      pBlock.className = 'group-block';

      const pRow = document.createElement('div');
      pRow.className = 'group-row';

      const pToggle = document.createElement('button');
      pToggle.type = 'button';
      pToggle.className = 'group-toggle';
      pToggle.setAttribute('aria-expanded', String(pinnedExpanded));
      pToggle.appendChild(createSvgIcon('chevron'));

      const pEmoji = document.createElement('span');
      pEmoji.className = 'group-emoji';
      pEmoji.setAttribute('aria-hidden', 'true');
      pEmoji.textContent = '📌';

      const pName = document.createElement('span');
      pName.className = 'group-name';
      pName.textContent = 'Pinned';

      const pCount = document.createElement('span');
      pCount.className = 'group-count num';
      pCount.textContent = String(visiblePinned.length);

      pToggle.append(pEmoji, pName, pCount);
      pToggle.addEventListener('click', () => {
        if (expandedGroupIds.has(pinnedKey)) {
          expandedGroupIds.delete(pinnedKey);
        } else {
          expandedGroupIds.add(pinnedKey);
        }
        rerenderFromSnapshot();
      });

      pRow.appendChild(pToggle);
      pBlock.appendChild(pRow);

      if (pinnedExpanded) {
        const pTabsWrap = document.createElement('div');
        pTabsWrap.className = 'group-tabs';
        for (const tab of visiblePinned) {
          pTabsWrap.appendChild(buildTabRow(tab, groups, categories, dupRoles, { isPinned: true }));
        }
        pBlock.appendChild(pTabsWrap);
      }
      container.appendChild(pBlock);
    }

    // 2. Open Tab Groups
    for (const group of groups) {
      const groupTabs = tabsByGroup.get(group.id) || [];
      const { emoji, name } = splitEmojiAndName(group.title);
      const groupMatchesQuery = query ? (group.title || '').toLowerCase().includes(query) : true;
      const matchingTabs = query && !groupMatchesQuery
        ? groupTabs.filter((t) => tabMatchesQuery(t, query))
        : groupTabs;

      if (query && !groupMatchesQuery && matchingTabs.length === 0) {
        continue;
      }

      renderedBlocks += 1;
      const isExpanded = query ? true : expandedGroupIds.has(group.id);
      const block = document.createElement('div');
      block.className = 'group-block';

      if (renamingGroupId === group.id) {
        block.appendChild(buildRenameEditorRow(group));
      } else {
        const row = document.createElement('div');
        row.className = `group-row${group.collapsed ? ' is-bar-collapsed' : ''}`;

        // Drop tab onto group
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
          const draggedTab = allTabsLookup.get(draggedTabId);
          if (!draggedTab || draggedTab.groupId === group.id) return;
          if (typeof draggedTab.windowId === 'number' && draggedTab.windowId !== winId) return;
          const domain = getTabDomain(draggedTab);
          expandedGroupIds.add(group.id);
          await executeMoveRequest({
            windowId: winId,
            tabId: draggedTab.id,
            targetGroupId: group.id,
            learn: Boolean(domain) && !isMultiPurposeDomainSafe(domain)
          }, group.title);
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

        if (group.collapsed) {
          const pill = document.createElement('span');
          pill.className = 'group-pill';
          pill.textContent = 'Collapsed';
          pill.title = 'Folded in browser tab bar';
          toggleBtn.appendChild(pill);
        }

        const countSpan = document.createElement('span');
        countSpan.className = 'group-count num';
        countSpan.textContent = String(matchingTabs.length);
        toggleBtn.appendChild(countSpan);

        toggleBtn.addEventListener('click', () => {
          if (expandedGroupIds.has(group.id)) {
            expandedGroupIds.delete(group.id);
          } else {
            expandedGroupIds.add(group.id);
          }
          rerenderFromSnapshot();
        });

        // 2 quick hover icons (Fold/Unfold bar, Stash) + ⋯ overflow menu
        const rowActions = document.createElement('div');
        rowActions.className = 'group-row-actions';

        const foldBarBtn = document.createElement('button');
        foldBarBtn.type = 'button';
        foldBarBtn.className = 'row-icon-btn';
        foldBarBtn.title = group.collapsed ? 'Unfold in browser tab bar' : 'Fold in browser tab bar';
        foldBarBtn.setAttribute('aria-label', foldBarBtn.title);
        foldBarBtn.appendChild(createSvgIcon(group.collapsed ? 'unfold-bar' : 'fold-bar'));
        foldBarBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const targetCollapsed = !group.collapsed;
          const result = await new Promise((resolve) => {
            chrome.tabGroups.update(group.id, { collapsed: targetCollapsed }, (updated) => {
              const err = chrome.runtime && chrome.runtime.lastError
                ? chrome.runtime.lastError.message
                : '';
              resolve({ updated, err });
            });
          });
          const failedToCollapse = targetCollapsed && (result.err || !(result.updated && result.updated.collapsed));
          if (failedToCollapse) {
            const hasActive = groupTabs.some((t) => t && t.active);
            setStatus(
              hasActive || !result.err
                ? 'Active group stays open while focused.'
                : result.err,
              Boolean(result.err && !hasActive)
            );
          } else if (result.err) {
            setStatus(result.err, true);
          } else {
            setStatus(`${targetCollapsed ? 'Folded' : 'Unfolded'} ${name} in tab bar`, false);
          }
          await refreshState();
        });

        const stashBtn = document.createElement('button');
        stashBtn.type = 'button';
        stashBtn.className = 'row-icon-btn';
        stashBtn.title = `Stash ${name} & close tabs`;
        stashBtn.setAttribute('aria-label', stashBtn.title);
        stashBtn.appendChild(createSvgIcon('stash'));
        stashBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (groupTabs.length === 0) return;
          const res = await sendRuntimeMessage({
            action: 'stashGroup',
            windowId: winId,
            groupId: group.id
          });
          if (res && res.ok) {
            isStashedExpanded = true;
            setStatus(res.message || `Stashed ${name}`, false);
          } else {
            setStatus((res && res.error) || 'Could not stash group.', true);
          }
          await refreshState();
        });

        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'row-icon-btn';
        moreBtn.title = `More actions for ${name}`;
        moreBtn.setAttribute('aria-label', moreBtn.title);
        moreBtn.setAttribute('aria-haspopup', 'menu');
        moreBtn.appendChild(createSvgIcon('more'));
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openGroupMenu(group, groupTabs, moreBtn);
        });

        rowActions.append(foldBarBtn, stashBtn, moreBtn);
        row.append(toggleBtn, rowActions);
        block.appendChild(row);
      }

      if (isExpanded && matchingTabs.length > 0) {
        const tabsWrap = document.createElement('div');
        tabsWrap.className = 'group-tabs';
        for (const tab of matchingTabs) {
          tabsWrap.appendChild(buildTabRow(tab, groups, categories, dupRoles));
        }
        block.appendChild(tabsWrap);
      }

      container.appendChild(block);
    }

    // 3. Ungrouped drawer (always a drag-to-ungroup drop target when groups exist or ungrouped tabs exist)
    const showUngrouped = visibleUngrouped.length > 0 || (!query && groups.length > 0);
    if (showUngrouped) {
      renderedBlocks += 1;
      const ungroupedExpanded = query ? true : expandedGroupIds.has(ungroupedKey);

      const uBlock = document.createElement('div');
      uBlock.className = 'group-block';

      const uRow = document.createElement('div');
      uRow.className = 'group-row';
      uRow.title = 'Drop a grouped tab here to ungroup it';

      uRow.addEventListener('dragover', (e) => {
        e.preventDefault();
        uRow.classList.add('drag-over');
      });
      uRow.addEventListener('dragleave', () => {
        uRow.classList.remove('drag-over');
      });
      uRow.addEventListener('drop', async (e) => {
        e.preventDefault();
        uRow.classList.remove('drag-over');
        const draggedTabId = Number(e.dataTransfer.getData('text/plain'));
        const draggedTab = allTabsLookup.get(draggedTabId);
        if (!draggedTab) return;
        if (typeof draggedTab.groupId !== 'number' || draggedTab.groupId === -1) return;
        if (typeof draggedTab.windowId === 'number' && draggedTab.windowId !== winId) return;
        const domain = getTabDomain(draggedTab);
        expandedGroupIds.add(ungroupedKey);
        await executeMoveRequest({
          windowId: winId,
          tabId: draggedTab.id,
          targetGroupId: -1,
          learn: Boolean(domain) && !isMultiPurposeDomainSafe(domain)
        }, 'Ungrouped');
      });

      const uToggle = document.createElement('button');
      uToggle.type = 'button';
      uToggle.className = 'group-toggle';
      uToggle.setAttribute('aria-expanded', String(ungroupedExpanded));
      uToggle.appendChild(createSvgIcon('chevron'));

      const uChip = document.createElement('span');
      uChip.className = 'ungrouped-chip';
      uToggle.appendChild(uChip);

      const uName = document.createElement('span');
      uName.className = 'group-name';
      uName.textContent = 'Ungrouped';
      uToggle.appendChild(uName);

      const uCount = document.createElement('span');
      uCount.className = 'group-count num';
      uCount.textContent = String(visibleUngrouped.length);
      uToggle.appendChild(uCount);

      uToggle.addEventListener('click', () => {
        if (expandedGroupIds.has(ungroupedKey)) {
          expandedGroupIds.delete(ungroupedKey);
        } else {
          expandedGroupIds.add(ungroupedKey);
        }
        rerenderFromSnapshot();
      });

      uRow.appendChild(uToggle);
      uBlock.appendChild(uRow);

      if (ungroupedExpanded) {
        const uTabsWrap = document.createElement('div');
        uTabsWrap.className = 'group-tabs';
        if (visibleUngrouped.length > 0) {
          for (const tab of visibleUngrouped) {
            uTabsWrap.appendChild(buildTabRow(tab, groups, categories, dupRoles));
          }
        } else {
          const hint = document.createElement('div');
          hint.className = 'group-tabs-hint';
          hint.textContent = 'Drag a grouped tab here to ungroup it.';
          uTabsWrap.appendChild(hint);
        }
        uBlock.appendChild(uTabsWrap);
      }

      container.appendChild(uBlock);
    }

    return renderedBlocks;
  }

  function renderGroups(snapshot) {
    const { windowSections, scopeTabs, totalGroups, categories, metrics, dupAudit, tabGroupsOk } = snapshot;

    groupsListEl.innerHTML = '';
    groupsEdgeNoteEl.hidden = true;
    groupsEdgeNoteEl.textContent = '';
    visibleTabEntries = [];

    const query = searchQuery.trim().toLowerCase();
    searchClearBtn.hidden = !searchQuery;

    const hasGroups = totalGroups > 0;
    btnExpandAll.disabled = !tabGroupsOk || !hasGroups;
    btnCollapseAll.disabled = !tabGroupsOk || !hasGroups;
    btnUngroupAll.disabled = !tabGroupsOk || !hasGroups;
    if (btnResort) {
      btnResort.disabled = !tabGroupsOk || scopeTabs.length === 0;
    }

    if (currentScope === 'all') {
      groupsHeadingEl.textContent = `All windows (${windowSections.length})`;
    } else {
      groupsHeadingEl.textContent = totalGroups === 1 ? '1 group' : `${totalGroups} groups`;
    }

    // Duplicate audit banner
    if (isDupFilterActive && dupAudit.dupCount > 0) {
      dupFilterBarEl.hidden = false;
      dupFilterTextEl.textContent = `Inspecting ${dupAudit.dupCount} ${dupAudit.dupCount === 1 ? 'duplicate' : 'duplicates'} (Keep vs Close)`;
    } else {
      isDupFilterActive = false;
      dupFilterBarEl.hidden = true;
    }

    if (!tabGroupsOk && !isDupFilterActive) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Tab groups are not supported in this window.';
      groupsListEl.appendChild(empty);
      return;
    }

    if (isDupFilterActive) {
      renderDuplicateAuditView(snapshot);
      syncKbSelectionHighlight();
      return;
    }

    const allTabsLookup = new Map();
    for (const tab of scopeTabs) {
      if (tab && typeof tab.id === 'number') allTabsLookup.set(tab.id, tab);
    }

    let totalRendered = 0;

    if (currentScope === 'all') {
      for (const sec of windowSections) {
        const isWinExpanded = query ? true : !collapsedWindowIds.has(sec.id);
        const secWrap = document.createElement('div');
        secWrap.className = 'window-section-block';

        const hdrBtn = document.createElement('button');
        hdrBtn.type = 'button';
        hdrBtn.className = 'window-section-header';
        hdrBtn.setAttribute('aria-expanded', String(isWinExpanded));

        const left = document.createElement('span');
        left.className = 'window-section-left';
        const chev = document.createElement('span');
        chev.className = 'window-section-chevron';
        chev.setAttribute('aria-hidden', 'true');
        chev.textContent = '▸';
        const title = document.createElement('span');
        title.textContent = sec.label;
        left.append(chev, title);

        const meta = document.createElement('span');
        meta.className = 'window-section-meta num';
        meta.textContent = `${sec.tabs.length} ${sec.tabs.length === 1 ? 'tab' : 'tabs'} · ${sec.groups.length} ${sec.groups.length === 1 ? 'group' : 'groups'}`;

        hdrBtn.append(left, meta);
        hdrBtn.addEventListener('click', () => {
          if (collapsedWindowIds.has(sec.id)) {
            collapsedWindowIds.delete(sec.id);
          } else {
            collapsedWindowIds.add(sec.id);
          }
          rerenderFromSnapshot();
        });

        const bodyFrag = document.createDocumentFragment();
        const count = isWinExpanded
          ? renderWindowContents(bodyFrag, sec, allTabsLookup, categories, dupAudit.roles, query)
          : 0;

        if (query && count === 0) {
          continue;
        }

        secWrap.appendChild(hdrBtn);
        if (isWinExpanded) {
          if (count > 0) {
            secWrap.appendChild(bodyFrag);
          } else {
            const emptyWin = document.createElement('div');
            emptyWin.className = 'group-tabs-hint';
            emptyWin.textContent = 'No web tabs in this window.';
            secWrap.appendChild(emptyWin);
          }
        }
        groupsListEl.appendChild(secWrap);
        totalRendered += Math.max(count, 1);
      }
    } else if (windowSections.length > 0) {
      totalRendered = renderWindowContents(
        groupsListEl,
        windowSections[0],
        allTabsLookup,
        categories,
        dupAudit.roles,
        query
      );
    }

    if (totalRendered === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state num';
      if (query) {
        empty.textContent = `No tabs or groups match "${searchQuery.trim()}".`;
      } else if (metrics.tidyableCount > 0) {
        empty.textContent = `No groups yet — click Tidy now to sort ${metrics.tidyableCount} ${metrics.tidyableCount === 1 ? 'tab' : 'tabs'}.`;
      } else {
        empty.textContent = 'Nothing to tidy — only pinned or browser pages are open.';
      }
      groupsListEl.appendChild(empty);
      return;
    }

    if (!query && currentScope === 'window' && totalGroups === 1) {
      groupsEdgeNoteEl.hidden = false;
      groupsEdgeNoteEl.textContent = metrics.tidyableCount > 0
        ? `Only 1 group in this window · ${metrics.tidyableCount} ungrouped`
        : 'Only 1 group in this window';
    }

    syncKbSelectionHighlight();
  }

  function syncKbSelectionHighlight() {
    if (visibleTabEntries.length === 0) {
      kbSelectedIndex = -1;
      return;
    }
    if (kbSelectedIndex >= visibleTabEntries.length) {
      kbSelectedIndex = visibleTabEntries.length - 1;
    }
    visibleTabEntries.forEach((entry, idx) => {
      const selected = idx === kbSelectedIndex;
      entry.rowEl.classList.toggle('is-kb-selected', selected);
      if (selected) {
        entry.rowEl.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function rerenderFromSnapshot() {
    if (!lastRenderSnapshot) return;
    renderHeaderSummary(lastRenderSnapshot);
    renderGroups(lastRenderSnapshot);
  }

  // ---------------------------------------------------------------------------
  // Header Summary (with clickable N duplicate(s) filter pill)
  // ---------------------------------------------------------------------------
  function renderHeaderSummary(snapshot) {
    const { metrics, windowSections } = snapshot;
    windowSummaryEl.innerHTML = '';

    const mainSpan = document.createElement('span');
    mainSpan.className = 'window-summary-text';
    const tabPart = `${metrics.openCount} open ${metrics.openCount === 1 ? 'tab' : 'tabs'}`;
    const winPart = currentScope === 'all' && windowSections.length > 1
      ? ` · ${windowSections.length} windows`
      : '';
    mainSpan.textContent = `${tabPart}${winPart}`;
    windowSummaryEl.appendChild(mainSpan);

    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    windowSummaryEl.appendChild(sep);

    if (metrics.dupCount > 0) {
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.id = 'hdr-dup-pill';
      dupBtn.className = `dup-header-pill${isDupFilterActive ? ' is-active' : ''}`;
      dupBtn.setAttribute('aria-pressed', String(isDupFilterActive));
      dupBtn.title = isDupFilterActive
        ? 'Exit duplicate inspection'
        : 'Click to inspect duplicate sets (Keep vs Close)';
      dupBtn.textContent = `${metrics.dupCount} ${metrics.dupCount === 1 ? 'duplicate' : 'duplicates'}`;
      dupBtn.addEventListener('click', () => {
        isDupFilterActive = !isDupFilterActive;
        kbSelectedIndex = -1;
        rerenderFromSnapshot();
      });
      windowSummaryEl.appendChild(dupBtn);
    } else {
      const zeroDup = document.createElement('span');
      zeroDup.textContent = '0 duplicates';
      windowSummaryEl.appendChild(zeroDup);
    }
  }

  // ---------------------------------------------------------------------------
  // State Refresh
  // ---------------------------------------------------------------------------
  function syncScopeButtons(scope) {
    currentScope = scope === 'all' ? 'all' : 'window';
    btnScopeWindow.classList.toggle('is-active', currentScope === 'window');
    btnScopeWindow.setAttribute('aria-pressed', String(currentScope === 'window'));
    btnScopeAll.classList.toggle('is-active', currentScope === 'all');
    btnScopeAll.setAttribute('aria-pressed', String(currentScope === 'all'));
  }

  function buildWindowSections(allWindows, allTabs, allGroups) {
    const tabsByWin = new Map();
    const groupsByWin = new Map();

    for (const t of allTabs) {
      if (!t || typeof t.windowId !== 'number') continue;
      if (!tabsByWin.has(t.windowId)) tabsByWin.set(t.windowId, []);
      tabsByWin.get(t.windowId).push(t);
    }
    for (const g of allGroups) {
      if (!g || typeof g.windowId !== 'number') continue;
      if (!groupsByWin.has(g.windowId)) groupsByWin.set(g.windowId, []);
      groupsByWin.get(g.windowId).push(g);
    }

    const normalWinIds = [];
    const seen = new Set();
    if (typeof currentWindowId === 'number') {
      normalWinIds.push(currentWindowId);
      seen.add(currentWindowId);
    }

    const otherWinIds = [];
    for (const w of allWindows) {
      if (w && typeof w.id === 'number' && !seen.has(w.id)) {
        seen.add(w.id);
        otherWinIds.push(w.id);
      }
    }
    // Fallback if windows.getAll was unavailable
    if (allWindows.length === 0) {
      for (const wid of tabsByWin.keys()) {
        if (!seen.has(wid)) {
          seen.add(wid);
          otherWinIds.push(wid);
        }
      }
    }
    otherWinIds.sort((a, b) => a - b);

    const orderedIds = [...normalWinIds, ...otherWinIds];
    const sections = [];
    let otherCounter = 2;

    for (const wid of orderedIds) {
      const label = wid === currentWindowId ? 'This window' : `Window ${otherCounter++}`;
      sections.push({
        id: wid,
        label,
        tabs: tabsByWin.get(wid) || [],
        groups: groupsByWin.get(wid) || []
      });
    }
    return sections;
  }

  async function refreshState() {
    const [state, popupMeta] = await Promise.all([
      S.loadState(),
      sendRuntimeMessage({ action: 'getPopupState', windowId: currentWindowId })
    ]);

    syncScopeButtons(state.settings.actionScope);
    applyTheme(state.settings.theme);

    let windowSections = [];
    let scopeTabs = [];
    let totalGroups = 0;

    if (currentScope === 'all') {
      const [allWindows, allTabs, allGroups] = await Promise.all([
        queryAllNormalWindows(),
        queryAllWindowTabs(),
        queryAllWindowGroups()
      ]);
      windowSections = buildWindowSections(allWindows, allTabs, allGroups);
      scopeTabs = windowSections.reduce((acc, s) => acc.concat(s.tabs), []);
      totalGroups = windowSections.reduce((sum, s) => sum + s.groups.length, 0);
    } else {
      const [tabs, groups] = await Promise.all([
        queryWindowTabs(currentWindowId),
        queryWindowGroups(currentWindowId)
      ]);
      windowSections = [{
        id: currentWindowId,
        label: 'This window',
        tabs,
        groups
      }];
      scopeTabs = tabs;
      totalGroups = groups.length;
    }

    // Auto-expand active tab's group on first open
    if (!hasAutoExpandedActiveGroup && windowSections.length > 0) {
      hasAutoExpandedActiveGroup = true;
      const curSec = windowSections.find((s) => s.id === currentWindowId) || windowSections[0];
      const activeTab = curSec.tabs.find((t) => t && t.active);
      if (activeTab && typeof activeTab.groupId === 'number' && activeTab.groupId !== -1) {
        expandedGroupIds.add(activeTab.groupId);
      }
    }

    // Clear renaming state if the renamed group no longer exists
    if (renamingGroupId !== null) {
      const stillExists = windowSections.some((s) => s.groups.some((g) => g.id === renamingGroupId));
      if (!stillExists) renamingGroupId = null;
    }

    const tabGroupsOk = Boolean(chrome.tabGroups && typeof chrome.tabs.group === 'function');
    const dupAudit = computeDuplicateAudit(scopeTabs);
    const metrics = computeWindowMetrics(scopeTabs, state, dupAudit.dupCount);

    unsupportedBanner.hidden = tabGroupsOk;
    btnTidy.disabled = !tabGroupsOk;
    btnPark.classList.toggle('is-zero', metrics.parkCount === 0);
    btnDuplicates.classList.toggle('is-zero', metrics.dupCount === 0);

    // Undo button with stack depth and tooltip
    const undoAvailable = Boolean(popupMeta && popupMeta.undoAvailable);
    const undoCount = Number(popupMeta && popupMeta.undoCount) || (undoAvailable ? 1 : 0);
    const undoLabel = (popupMeta && popupMeta.undoLabel) || '';
    btnUndo.hidden = !undoAvailable;
    btnUndo.textContent = undoCount > 1 ? `Undo (${undoCount})` : 'Undo';
    btnUndo.title = undoLabel ? `Undo: ${undoLabel}` : 'Undo last action';
    btnUndo.setAttribute('aria-label', btnUndo.title);

    setCountBadge(tidyCountEl, metrics.tidyableCount);
    setCountBadge(parkCountEl, metrics.parkCount);
    setCountBadge(dupCountEl, metrics.dupCount);

    const collapseOn = Boolean(state.settings.collapseInactiveGroups);
    chkCollapse.setAttribute('aria-checked', String(collapseOn));
    if (liveCollapsePillEl) {
      liveCollapsePillEl.hidden = !collapseOn;
    }

    lastRenderSnapshot = {
      windowSections,
      scopeTabs,
      totalGroups,
      categories: state.categories,
      stashedGroups: state.stashedGroups,
      metrics,
      dupAudit,
      tabGroupsOk
    };

    renderHeaderSummary(lastRenderSnapshot);
    renderSuggestions(S.getSuggestions(state), state.categories);
    renderGroups(lastRenderSnapshot);
    renderStashedGroups(state.stashedGroups);
  }

  // ---------------------------------------------------------------------------
  // Action Event Listeners
  // ---------------------------------------------------------------------------
  async function runAction(actionName) {
    closePortals(false);
    const res = await sendRuntimeMessage({
      action: actionName,
      windowId: currentWindowId,
      scope: currentScope
    });
    if (res && res.ok) {
      setStatus(buildActionSummary(res, actionName), false);
    } else {
      setStatus((res && (res.message || res.error)) || 'Action failed.', true);
    }
    await refreshState();
  }

  btnTidy.addEventListener('click', () => runAction('tidy'));
  btnPark.addEventListener('click', () => runAction('parkInactive'));
  btnDuplicates.addEventListener('click', () => runAction('closeDuplicates'));
  btnResort.addEventListener('click', () => runAction('reSort'));
  btnExpandAll.addEventListener('click', () => runAction('expandAll'));
  btnCollapseAll.addEventListener('click', () => runAction('collapseAll'));
  btnUngroupAll.addEventListener('click', () => runAction('ungroupAll'));

  async function setScope(nextScope) {
    closePortals(false);
    syncScopeButtons(nextScope);
    kbSelectedIndex = -1;
    await sendRuntimeMessage({ action: 'setActionScope', value: nextScope });
    await refreshState();
  }

  btnScopeWindow.addEventListener('click', () => setScope('window'));
  btnScopeAll.addEventListener('click', () => setScope('all'));

  btnDontLearn.addEventListener('click', async () => {
    const domain = lastLearnedDomain;
    if (!domain) return;
    const res = await sendRuntimeMessage({ action: 'deleteLearnedRule', domain });
    if (res && res.ok) {
      setStatus(res.message || `Removed learned rule for ${domain}`, false);
    } else {
      setStatus((res && res.error) || `Could not remove learned rule for ${domain}.`, true);
    }
    await refreshState();
  });

  btnUndo.addEventListener('click', async () => {
    closePortals(false);
    const res = await sendRuntimeMessage({ action: 'undoLast', windowId: currentWindowId });
    if (res && res.ok) {
      setStatus(res.message || 'Undone', false);
    } else {
      setStatus((res && res.error) || 'Nothing to undo.', true);
    }
    await refreshState();
  });

  chkCollapse.addEventListener('click', async () => {
    const nextVal = chkCollapse.getAttribute('aria-checked') !== 'true';
    chkCollapse.setAttribute('aria-checked', String(nextVal));
    if (liveCollapsePillEl) liveCollapsePillEl.hidden = !nextVal;
    const res = await sendRuntimeMessage({
      action: 'setCollapseInactive',
      value: nextVal,
      windowId: currentWindowId,
      scope: currentScope
    });
    if (!res || !res.ok) {
      chkCollapse.setAttribute('aria-checked', String(!nextVal));
      if (liveCollapsePillEl) liveCollapsePillEl.hidden = nextVal;
      setStatus((res && res.error) || 'Could not update auto-collapse setting.', true);
    } else {
      await refreshState();
    }
  });

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', async () => {
      const prevTheme = currentTheme;
      const nextTheme = THEME_CYCLE[currentTheme] || 'dark';
      applyTheme(nextTheme);
      const res = await sendRuntimeMessage({ action: 'setTheme', value: nextTheme });
      if (res && res.ok) {
        const confirmed = res.settings && res.settings.theme ? res.settings.theme : nextTheme;
        applyTheme(confirmed);
        setStatus(themeStatusLabel(confirmed), false);
      } else {
        applyTheme(prevTheme);
        setStatus((res && res.error) || 'Could not update theme.', true);
      }
    });
  }

  openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  if (openSidePanelBtn) {
    if (isSidePanel || !chrome.sidePanel || typeof chrome.sidePanel.open !== 'function') {
      openSidePanelBtn.hidden = true;
    } else {
      openSidePanelBtn.addEventListener('click', () => {
        const wid = currentWindowId;
        if (typeof wid !== 'number') return;
        chrome.sidePanel.open({ windowId: wid }).then(() => {
          window.close();
        }).catch(() => {
          setStatus('Could not open Side Panel in this browser.', true);
        });
      });
    }
  }

  // Search input + ↑/↓ + Enter keyboard nav
  tabSearchInput.addEventListener('input', () => {
    searchQuery = tabSearchInput.value || '';
    kbSelectedIndex = searchQuery.trim() ? 0 : -1;
    if (lastRenderSnapshot) {
      renderGroups(lastRenderSnapshot);
    }
  });

  searchClearBtn.addEventListener('click', () => {
    searchQuery = '';
    tabSearchInput.value = '';
    kbSelectedIndex = -1;
    if (lastRenderSnapshot) {
      renderGroups(lastRenderSnapshot);
    }
    tabSearchInput.focus();
  });

  tabSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      if (visibleTabEntries.length === 0) return;
      e.preventDefault();
      kbSelectedIndex = kbSelectedIndex < 0
        ? 0
        : (kbSelectedIndex + 1) % visibleTabEntries.length;
      syncKbSelectionHighlight();
    } else if (e.key === 'ArrowUp') {
      if (visibleTabEntries.length === 0) return;
      e.preventDefault();
      kbSelectedIndex = kbSelectedIndex <= 0
        ? visibleTabEntries.length - 1
        : kbSelectedIndex - 1;
      syncKbSelectionHighlight();
    } else if (e.key === 'Enter') {
      const target = visibleTabEntries[kbSelectedIndex] || visibleTabEntries[0];
      if (target && target.tab) {
        e.preventDefault();
        focusAndActivateTab(target.tab);
      }
    } else if (e.key === 'Escape' && searchQuery) {
      e.preventDefault();
      searchQuery = '';
      tabSearchInput.value = '';
      kbSelectedIndex = -1;
      if (lastRenderSnapshot) {
        renderGroups(lastRenderSnapshot);
      }
    }
  });

  dupFilterClearBtn.addEventListener('click', () => {
    isDupFilterActive = false;
    kbSelectedIndex = -1;
    rerenderFromSnapshot();
  });

  stashedToggleBtn.addEventListener('click', () => {
    isStashedExpanded = !isStashedExpanded;
    stashedToggleBtn.setAttribute('aria-expanded', String(isStashedExpanded));
    stashedListEl.hidden = !isStashedExpanded;
    if (isStashedExpanded && lastRenderSnapshot) {
      renderStashedGroups(lastRenderSnapshot.stashedGroups);
    }
  });

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', async () => {
    if (isSidePanel) {
      document.body.classList.add('sidepanel-mode');
      if (chrome.tabs) {
        ['onCreated', 'onRemoved', 'onUpdated', 'onMoved', 'onActivated'].forEach((ev) => {
          if (chrome.tabs[ev] && typeof chrome.tabs[ev].addListener === 'function') {
            chrome.tabs[ev].addListener(scheduleLiveRefresh);
          }
        });
      }
      if (chrome.tabGroups) {
        ['onCreated', 'onRemoved', 'onUpdated'].forEach((ev) => {
          if (chrome.tabGroups[ev] && typeof chrome.tabGroups[ev].addListener === 'function') {
            chrome.tabGroups[ev].addListener(scheduleLiveRefresh);
          }
        });
      }
      if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(scheduleLiveRefresh);
      }
    }

    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName && areaName !== 'local') return;
        if (changes && changes.settings && changes.settings.newValue && typeof changes.settings.newValue.theme === 'string') {
          applyTheme(changes.settings.newValue.theme);
        }
      });
    }

    currentWindowId = await getCurrentWindowId();
    const prev = loadSessionStatus();
    if (prev) {
      setStatus(prev.text, prev.isError);
    } else {
      setStatus('Ready to tidy this window', false);
    }
    await refreshState();
  });
})();
