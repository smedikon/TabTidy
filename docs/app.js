(function () {
  'use strict';

  const CHROMIUM_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

  const BUILTIN_CATEGORIES = [
    { id: 'email', name: 'Email', emoji: '✉️', color: 'blue', sample: 'mail.google.com, outlook.office.com, proton.me' },
    { id: 'documents', name: 'Documents & Office', emoji: '📄', color: 'cyan', sample: 'docs.google.com, drive.google.com, onedrive.live.com' },
    { id: 'sharepoint', name: 'SharePoint & Work Sites', emoji: '🗂️', color: 'yellow', sample: '*.sharepoint.com, atlassian.net/wiki, confluence.atlassian.com' },
    { id: 'meetings', name: 'Meetings & Recordings', emoji: '🎥', color: 'yellow', sample: 'meet.google.com, zoom.us, stream.microsoft.com' },
    { id: 'social', name: 'Social', emoji: '💬', color: 'pink', sample: 'x.com, reddit.com, linkedin.com, discord.com, whatsapp.com, telegram.org' },
    { id: 'video', name: 'Video & Streaming', emoji: '🎬', color: 'red', sample: 'youtube.com, netflix.com, twitch.tv, vimeo.com' },
    { id: 'music', name: 'Music & Audio', emoji: '🎵', color: 'purple', sample: 'open.spotify.com, music.youtube.com, bandcamp.com' },
    { id: 'news', name: 'News & Media', emoji: '📰', color: 'grey', sample: 'nytimes.com, bbc.com, reuters.com, news.ycombinator.com' },
    { id: 'shopping', name: 'Shopping', emoji: '🛒', color: 'orange', sample: 'amazon.com, ebay.com, target.com, bestbuy.com' },
    { id: 'deals', name: 'Deals', emoji: '🏷️', color: 'green', sample: 'slickdeals.net, woot.com, dealnews.com, kinjadeals.com' },
    { id: 'finance', name: 'Finance & Banking', emoji: '💰', color: 'green', sample: 'chase.com, fidelity.com, paypal.com, stripe.com' },
    { id: 'work', name: 'Work & Collaboration', emoji: '🤝', color: 'yellow', sample: 'teams.microsoft.com, slack.com, atlassian.net, calendar.google.com, linear.app, figma.com' },
    { id: 'dev', name: 'Dev & Code', emoji: '💻', color: 'grey', sample: 'github.com, localhost, supabase.com, cloudflare.com, aws.amazon.com, cursor.com, vercel.com' },
    { id: 'ai', name: 'AI Tools', emoji: '🤖', color: 'purple', sample: 'chatgpt.com, claude.ai, gemini.google.com, perplexity.ai, x.ai, deepseek.com' },
    { id: 'research', name: 'Research & Reference', emoji: '📚', color: 'cyan', sample: 'wikipedia.org, scholar.google.com, arxiv.org' },
    { id: 'travel', name: 'Travel', emoji: '✈️', color: 'orange', sample: 'flights.google.com, expedia.com, airbnb.com' },
    { id: 'food', name: 'Food & Recipes', emoji: '🍔', color: 'orange', sample: 'allrecipes.com, seriouseats.com, doordash.com' },
    { id: 'health', name: 'Health & Fitness', emoji: '🏥', color: 'green', sample: 'mayoclinic.org, webmd.com, strava.com' },
    { id: 'sports', name: 'Sports', emoji: '🏀', color: 'red', sample: 'espn.com, nba.com, nfl.com, formula1.com' },
    { id: 'search', name: 'Search', emoji: '🔍', color: 'cyan', sample: 'google.com, bing.com, duckduckgo.com, search.brave.com, kagi.com' },
    { id: 'other', name: 'Other', emoji: '🔖', color: 'grey', sample: 'Unmatched domains (still grouped, never skipped)' }
  ];

  const MULTI_PURPOSE_DOMAINS = new Set([
    'google.com', 'bing.com', 'duckduckgo.com', 'search.brave.com', 'kagi.com',
    'youtube.com', 'youtu.be', 'm.youtube.com', 'reddit.com', 'old.reddit.com',
    'docs.google.com', 'drive.google.com', 'notion.so', 'github.com',
    'x.com', 'twitter.com', 'medium.com', 'substack.com',
    'wikipedia.org', 'en.wikipedia.org', 'amazon.com'
  ]);

  const INITIAL_TABS = [
    { id: 1, title: 'Pinned Calendar', url: 'https://calendar.google.com/calendar', domain: 'calendar.google.com', pinned: true, active: true, categoryId: null },
    { id: 2, title: 'Inbox (3) - Gmail', url: 'https://mail.google.com/mail/u/0/#inbox', domain: 'mail.google.com', categoryId: 'email' },
    { id: 3, title: 'Q4 Roadmap - Google Docs', url: 'https://docs.google.com/document/d/abc', domain: 'docs.google.com', categoryId: 'documents' },
    { id: 4, title: 'chrome tab groups api - Google Search', url: 'https://www.google.com/search?q=chrome+tab+groups', domain: 'google.com', categoryId: 'search' },
    { id: 5, title: 'TabTidy Demo Video', url: 'https://www.youtube.com/watch?v=demo', domain: 'youtube.com', audible: true, categoryId: 'video' },
    { id: 6, title: 'Tech Article (utm copy)', url: 'https://news.ycombinator.com/item?id=42&utm_source=nl', domain: 'news.ycombinator.com', dupKey: 'hn-42', categoryId: 'news' },
    { id: 7, title: 'Tech Article', url: 'https://news.ycombinator.com/item?id=42', domain: 'news.ycombinator.com', dupKey: 'hn-42', categoryId: 'news' },
    { id: 8, title: '● Unsaved Draft Note', url: 'https://notes.example.org/edit', domain: 'notes.example.org', unsaved: true, defaultCat: 'other' },
    { id: 9, title: 'Extensions', url: 'chrome://extensions', internal: true, categoryId: null }
  ];

  const INITIAL_STASHED = [
    {
      id: 'stash-standup',
      title: '🤝 Morning Standup',
      color: 'yellow',
      pinned: true,
      ageLabel: '2h ago',
      expanded: false,
      tabs: [
        { title: 'Sprint Board - Jira', url: 'https://acme.atlassian.net/jira/board', domain: 'acme.atlassian.net', categoryId: 'work' },
        { title: 'Team Calendar', url: 'https://calendar.google.com/calendar/u/0/r', domain: 'calendar.google.com', categoryId: 'work' }
      ]
    }
  ];

  // Render 21 built-in categories grid
  function renderCategoriesGrid() {
    const grid = document.getElementById('categories-grid');
    if (!grid) return;
    grid.textContent = '';
    for (const cat of BUILTIN_CATEGORIES) {
      const card = document.createElement('div');
      card.className = 'cat-card';

      const row = document.createElement('div');
      row.className = 'cat-chip-row';

      const chip = document.createElement('span');
      chip.className = 'cat-chip';
      chip.setAttribute('data-color', cat.color);
      chip.textContent = `${cat.emoji} ${cat.name}`;

      const colorName = document.createElement('span');
      colorName.className = 'cat-color-name';
      colorName.textContent = cat.color;

      row.appendChild(chip);
      row.appendChild(colorName);

      const domains = document.createElement('div');
      domains.className = 'cat-domains';
      domains.textContent = cat.sample;

      card.appendChild(row);
      card.appendChild(domains);
      grid.appendChild(card);
    }
  }

  // Interactive Simulator State
  let simCategories = [];
  let simTabs = [];
  let simGroups = {};
  let simStashed = [];
  let learnedRules = {};
  let undoStack = [];
  let nextTabId = 100;
  let nextGroupSeq = 1;
  let dupPreviewMode = false;
  let pinnedDrawerOpen = false;
  let openMoveTabId = null;
  let moveSearchQuery = '';
  let moveNewGroupOpen = false;
  let moveNewGroupColor = 'blue';
  let statusState = { text: 'Ready — click "Tidy now" to group tabs.', learnedDomain: null };

  function cloneStateSnapshot(label) {
    return {
      label,
      tabs: simTabs.map((t) => ({ ...t })),
      groups: JSON.parse(JSON.stringify(simGroups)),
      stashed: JSON.parse(JSON.stringify(simStashed)),
      dupPreviewMode
    };
  }

  function pushUndo(label) {
    undoStack.push(cloneStateSnapshot(label));
    if (undoStack.length > 5) undoStack.shift();
  }

  function pickDuplicateKeeperId(tabsForKey) {
    const sorted = tabsForKey.slice().sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
      return simTabs.indexOf(a) - simTabs.indexOf(b);
    });
    return sorted[0] ? sorted[0].id : null;
  }

  function getDuplicateInfo() {
    const byKey = new Map();
    for (const tab of simTabs) {
      if (!tab.dupKey) continue;
      if (!byKey.has(tab.dupKey)) byKey.set(tab.dupKey, []);
      byKey.get(tab.dupKey).push(tab);
    }
    const keeperIds = new Set();
    const closeIds = new Set();
    const sets = [];
    for (const [key, list] of byKey.entries()) {
      if (list.length < 2) continue;
      const keepId = pickDuplicateKeeperId(list);
      keeperIds.add(keepId);
      for (const t of list) {
        if (t.id !== keepId) closeIds.add(t.id);
      }
      sets.push({ key, keepId, tabs: list });
    }
    return { count: closeIds.size, keeperIds, closeIds, sets };
  }

  function pruneEmptyGroups() {
    const activeKeys = new Set(simTabs.map((t) => t.groupKey).filter(Boolean));
    for (const key of Object.keys(simGroups)) {
      if (!activeKeys.has(key)) delete simGroups[key];
    }
  }

  function resetSim() {
    simCategories = BUILTIN_CATEGORIES.map((c) => ({ ...c }));
    simTabs = INITIAL_TABS.map((t) => ({
      ...t,
      groupKey: null,
      parked: false
    }));
    simGroups = {};
    simStashed = JSON.parse(JSON.stringify(INITIAL_STASHED));
    undoStack = [];
    dupPreviewMode = false;
    pinnedDrawerOpen = false;
    openMoveTabId = null;
    moveSearchQuery = '';
    moveNewGroupOpen = false;
    renderSim('Ready — click "Tidy now" to group tabs.');
  }

  function updateLearnedNote() {
    const el = document.getElementById('sim-learned');
    if (!el) return;
    const entries = Object.entries(learnedRules);
    if (entries.length === 0) {
      el.textContent = 'Learned rules: none yet (click Move on any tab to try smart learning).';
      return;
    }
    el.textContent = 'Learned: ' + entries.map(([d, target]) => `${d} → ${target.label}`).join('; ');
  }

  function updateUndoButton() {
    const btn = document.getElementById('sim-undo');
    if (!btn) return;
    btn.disabled = undoStack.length === 0;
    if (undoStack.length === 0) {
      btn.textContent = 'Undo';
      btn.title = 'No actions to undo yet';
    } else {
      const top = undoStack[undoStack.length - 1];
      btn.textContent = undoStack.length > 1 ? `Undo (${undoStack.length})` : 'Undo';
      btn.title = `Undo ${top.label}`;
    }
  }

  function renderSim(statusMsg, learnedDomain) {
    const strip = document.getElementById('sim-tab-strip');
    const statusEl = document.getElementById('sim-status');
    const summaryEl = document.getElementById('sim-summary');
    const stashHost = document.getElementById('sim-stash-tray');
    if (!strip || !statusEl) return;

    if (typeof statusMsg === 'string') {
      statusState = { text: statusMsg, learnedDomain: learnedDomain || null };
    }

    const dupInfo = getDuplicateInfo();
    if (dupInfo.count === 0) dupPreviewMode = false;

    // Header summary + clickable N duplicate(s) preview filter
    if (summaryEl) {
      summaryEl.textContent = '';
      const tabCountSpan = document.createElement('span');
      tabCountSpan.textContent = `${simTabs.length} open tabs`;
      summaryEl.appendChild(tabCountSpan);

      if (dupInfo.count > 0) {
        const sep = document.createElement('span');
        sep.textContent = '·';
        summaryEl.appendChild(sep);

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = `sim-dup-pill${dupPreviewMode ? ' is-active' : ''}`;
        dupBtn.setAttribute('aria-pressed', dupPreviewMode ? 'true' : 'false');
        dupBtn.textContent = `${dupInfo.count} duplicate${dupInfo.count === 1 ? '' : 's'}`;
        dupBtn.title = 'Click to preview Keep vs Close duplicate pairs';
        dupBtn.addEventListener('click', () => {
          dupPreviewMode = !dupPreviewMode;
          openMoveTabId = null;
          renderSim(dupPreviewMode ? 'Duplicate preview active — inspect Keep vs Close copies.' : 'Exited duplicate preview.');
        });
        summaryEl.appendChild(dupBtn);
      }
    }

    // Footer status + one-click Don't learn link
    statusEl.textContent = '';
    const statusText = document.createElement('span');
    statusText.textContent = statusState.text;
    statusEl.appendChild(statusText);
    if (statusState.learnedDomain && learnedRules[statusState.learnedDomain]) {
      const dom = statusState.learnedDomain;
      const dontBtn = document.createElement('button');
      dontBtn.type = 'button';
      dontBtn.className = 'sim-inline-link';
      dontBtn.textContent = "Don't learn";
      dontBtn.addEventListener('click', () => {
        delete learnedRules[dom];
        renderSim(`Removed learned rule for ${dom} (tab stayed put).`);
      });
      statusEl.appendChild(dontBtn);
    }

    updateLearnedNote();
    updateUndoButton();
    strip.textContent = '';

    // Duplicate audit preview mode
    if (dupPreviewMode && dupInfo.sets.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'sim-dup-banner';
      const txt = document.createElement('span');
      txt.textContent = `Previewing ${dupInfo.sets.length} duplicate URL set — keeping pinned → active → leftmost`;
      const exitBtn = document.createElement('button');
      exitBtn.type = 'button';
      exitBtn.className = 'sim-mini-btn';
      exitBtn.textContent = 'Show all';
      exitBtn.addEventListener('click', () => {
        dupPreviewMode = false;
        renderSim('Exited duplicate preview.');
      });
      banner.appendChild(txt);
      banner.appendChild(exitBtn);
      strip.appendChild(banner);

      for (const set of dupInfo.sets) {
        for (const tab of set.tabs) {
          strip.appendChild(renderTabRow(tab, Boolean(tab.groupKey), dupInfo, true));
        }
      }
      renderStashTray(stashHost);
      return;
    }

    // Collapsible Pinned section
    const pinnedTabs = simTabs.filter((t) => t.pinned);
    if (pinnedTabs.length > 0) {
      const pinToggle = document.createElement('button');
      pinToggle.type = 'button';
      pinToggle.className = 'sim-section-head';
      pinToggle.setAttribute('aria-expanded', pinnedDrawerOpen ? 'true' : 'false');
      pinToggle.innerHTML = `<span>${pinnedDrawerOpen ? '▾' : '▸'} Pinned (${pinnedTabs.length})</span><span>Protected from Tidy &amp; Park</span>`;
      pinToggle.addEventListener('click', () => {
        pinnedDrawerOpen = !pinnedDrawerOpen;
        renderSim();
      });
      strip.appendChild(pinToggle);

      if (pinnedDrawerOpen) {
        for (const tab of pinnedTabs) {
          strip.appendChild(renderTabRow(tab, false, dupInfo, false));
        }
      }
    }

    // Grouped tabs
    const ungrouped = simTabs.filter((t) => !t.pinned && !t.groupKey);
    const groupedMap = new Map();
    for (const tab of simTabs) {
      if (tab.pinned || !tab.groupKey) continue;
      if (!groupedMap.has(tab.groupKey)) groupedMap.set(tab.groupKey, []);
      groupedMap.get(tab.groupKey).push(tab);
    }

    for (const [gKey, tabs] of groupedMap.entries()) {
      const gInfo = simGroups[gKey];
      if (!gInfo) continue;
      const grpEl = document.createElement('div');
      grpEl.className = `sim-group${gInfo.drawerOpen === false ? ' drawer-closed' : ''}`;

      const hdr = document.createElement('div');
      hdr.className = 'sim-group-header';
      hdr.setAttribute('data-color', gInfo.color);

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'sim-group-title-btn';
      titleBtn.title = 'Toggle popup drawer';
      titleBtn.setAttribute('aria-expanded', gInfo.drawerOpen === false ? 'false' : 'true');

      const chevron = document.createElement('span');
      chevron.textContent = gInfo.drawerOpen === false ? '▸' : '▾';
      const titleText = document.createElement('span');
      titleText.className = 'sim-group-title-text';
      titleText.textContent = `${gInfo.title} (${tabs.length})`;

      titleBtn.appendChild(chevron);
      titleBtn.appendChild(titleText);

      if (gInfo.barCollapsed) {
        const pill = document.createElement('span');
        pill.className = 'sim-collapsed-pill';
        pill.textContent = 'Collapsed';
        pill.title = 'Collapsed in browser tab bar';
        titleBtn.appendChild(pill);
      }

      titleBtn.addEventListener('click', () => {
        gInfo.drawerOpen = gInfo.drawerOpen === false;
        renderSim();
      });

      const actions = document.createElement('div');
      actions.className = 'sim-group-actions';

      const foldBtn = document.createElement('button');
      foldBtn.type = 'button';
      foldBtn.className = 'sim-hdr-btn';
      foldBtn.textContent = gInfo.barCollapsed ? 'Unfold' : 'Fold';
      foldBtn.title = gInfo.barCollapsed ? 'Expand in browser tab bar' : 'Collapse in browser tab bar';
      foldBtn.addEventListener('click', () => {
        gInfo.barCollapsed = !gInfo.barCollapsed;
        renderSim(`${gInfo.barCollapsed ? 'Collapsed' : 'Expanded'} ${gInfo.title} in tab bar.`);
      });

      const stashBtn = document.createElement('button');
      stashBtn.type = 'button';
      stashBtn.className = 'sim-hdr-btn';
      stashBtn.textContent = 'Stash';
      stashBtn.title = 'Save group to Stashed tray and close its tabs';
      stashBtn.addEventListener('click', () => stashSimGroup(gKey));

      actions.appendChild(foldBtn);
      actions.appendChild(stashBtn);

      hdr.appendChild(titleBtn);
      hdr.appendChild(actions);

      const body = document.createElement('div');
      body.className = 'sim-group-tabs';
      for (const tab of tabs) {
        body.appendChild(renderTabRow(tab, true, dupInfo, false));
      }

      grpEl.appendChild(hdr);
      grpEl.appendChild(body);
      strip.appendChild(grpEl);
    }

    // Ungrouped loose tabs
    for (const tab of ungrouped) {
      strip.appendChild(renderTabRow(tab, false, dupInfo, false));
    }

    renderStashTray(stashHost);
  }

  function stashSimGroup(gKey) {
    const gInfo = simGroups[gKey];
    if (!gInfo) return;
    const groupTabs = simTabs.filter((t) => t.groupKey === gKey);
    const stashable = groupTabs.filter((t) => !t.internal);
    if (stashable.length === 0) {
      renderSim('No stashable web tabs in this group.');
      return;
    }
    pushUndo(`Stash ${gInfo.title}`);
    simStashed.unshift({
      id: `stash-${Date.now()}-${nextGroupSeq++}`,
      title: gInfo.title,
      color: gInfo.color,
      pinned: false,
      ageLabel: 'just now',
      expanded: true,
      tabs: stashable.map((t) => ({
        title: t.title,
        url: t.url,
        domain: t.domain,
        categoryId: t.categoryId || t.defaultCat || 'other'
      }))
    });
    const stashIds = new Set(stashable.map((t) => t.id));
    simTabs = simTabs.filter((t) => !stashIds.has(t.id));
    openMoveTabId = null;
    pruneEmptyGroups();
    renderSim(`Stashed ${gInfo.title} (${stashable.length} tab${stashable.length === 1 ? '' : 's'}).`);
  }

  function restoreSimStash(stashId) {
    const idx = simStashed.findIndex((s) => s.id === stashId);
    if (idx === -1) return;
    const stash = simStashed[idx];
    const gKey = `restored-${nextGroupSeq++}`;
    simGroups[gKey] = {
      title: stash.title,
      color: stash.color,
      barCollapsed: false,
      drawerOpen: true
    };
    for (const st of stash.tabs) {
      simTabs.push({
        id: nextTabId++,
        title: st.title,
        url: st.url,
        domain: st.domain,
        categoryId: st.categoryId,
        groupKey: gKey,
        parked: false
      });
    }
    if (!stash.pinned) {
      simStashed.splice(idx, 1);
      renderSim(`Restored ${stash.title} (${stash.tabs.length} tabs).`);
    } else {
      renderSim(`Opened copy of pinned workspace ${stash.title} (template kept).`);
    }
  }

  function renderStashTray(host) {
    if (!host) return;
    host.textContent = '';
    if (simStashed.length === 0) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    const head = document.createElement('div');
    head.className = 'sim-stash-head';
    head.innerHTML = `<span>Stashed &amp; Pinned Workspaces (${simStashed.length})</span><span>Expand to inspect · Pin to reuse</span>`;
    host.appendChild(head);

    for (const stash of simStashed) {
      const card = document.createElement('div');
      card.className = 'sim-stash-card';

      const row = document.createElement('div');
      row.className = 'sim-stash-row';

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'sim-stash-toggle';
      toggle.setAttribute('aria-expanded', stash.expanded ? 'true' : 'false');

      const dot = document.createElement('span');
      dot.className = 'sim-color-dot';
      dot.setAttribute('data-color', stash.color);

      const label = document.createElement('span');
      label.textContent = `${stash.expanded ? '▾' : '▸'} ${stash.title}`;

      const meta = document.createElement('span');
      meta.className = 'sim-stash-meta';
      meta.textContent = `${stash.tabs.length} · ${stash.ageLabel}`;

      toggle.appendChild(dot);
      toggle.appendChild(label);
      toggle.appendChild(meta);
      toggle.addEventListener('click', () => {
        stash.expanded = !stash.expanded;
        renderSim();
      });

      const acts = document.createElement('div');
      acts.className = 'sim-stash-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `sim-mini-btn${stash.pinned ? ' is-pinned' : ''}`;
      pinBtn.textContent = stash.pinned ? 'Pinned' : 'Pin';
      pinBtn.title = stash.pinned ? 'Unpin to make one-shot Restore' : 'Pin as reusable workspace';
      pinBtn.addEventListener('click', () => {
        stash.pinned = !stash.pinned;
        renderSim(stash.pinned ? `Pinned ${stash.title} as a reusable workspace.` : `Unpinned ${stash.title} (one-shot restore).`);
      });

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'sim-mini-btn';
      openBtn.textContent = stash.pinned ? 'Open' : 'Restore';
      openBtn.addEventListener('click', () => restoreSimStash(stash.id));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'sim-mini-btn';
      delBtn.textContent = '×';
      delBtn.setAttribute('aria-label', `Delete ${stash.title}`);
      delBtn.addEventListener('click', () => {
        pushUndo(`Delete ${stash.title}`);
        simStashed = simStashed.filter((s) => s.id !== stash.id);
        renderSim(`Deleted stashed group ${stash.title}.`);
      });

      acts.appendChild(pinBtn);
      acts.appendChild(openBtn);
      acts.appendChild(delBtn);

      row.appendChild(toggle);
      row.appendChild(acts);
      card.appendChild(row);

      if (stash.expanded) {
        const list = document.createElement('div');
        list.className = 'sim-stash-tabs';
        stash.tabs.forEach((st, idx) => {
          const item = document.createElement('div');
          item.className = 'sim-stash-tab-item';

          const linkBtn = document.createElement('button');
          linkBtn.type = 'button';
          linkBtn.className = 'sim-stash-tab-link';
          linkBtn.textContent = st.title;
          linkBtn.title = `Open single tab: ${st.url}`;
          linkBtn.addEventListener('click', () => {
            simTabs.push({
              id: nextTabId++,
              title: st.title,
              url: st.url,
              domain: st.domain,
              categoryId: st.categoryId,
              groupKey: null,
              parked: false
            });
            renderSim(`Opened "${st.title}" from ${stash.title}.`);
          });

          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'sim-mini-btn';
          rmBtn.textContent = '×';
          rmBtn.title = 'Remove tab from stash';
          rmBtn.addEventListener('click', () => {
            stash.tabs.splice(idx, 1);
            if (stash.tabs.length === 0) {
              simStashed = simStashed.filter((s) => s.id !== stash.id);
            }
            renderSim(`Removed "${st.title}" from ${stash.title}.`);
          });

          item.appendChild(linkBtn);
          item.appendChild(rmBtn);
          list.appendChild(item);
        });
        card.appendChild(list);
      }

      host.appendChild(card);
    }
  }

  function renderTabRow(tab, isGrouped, dupInfo, isDupPreview) {
    const row = document.createElement('div');
    row.className = `sim-tab${tab.parked ? ' parked' : ''}${tab.active ? ' is-active' : ''}`;

    const main = document.createElement('div');
    main.className = 'sim-tab-main';
    main.title = 'Click to focus tab';
    main.addEventListener('click', () => {
      for (const t of simTabs) t.active = t.id === tab.id;
      tab.parked = false;
      const chk = document.getElementById('sim-collapse-inactive');
      if (chk && chk.checked && !tab.pinned && tab.groupKey) {
        for (const [k, g] of Object.entries(simGroups)) {
          g.barCollapsed = k !== tab.groupKey;
        }
        renderSim(`Focused "${tab.title}" · folded inactive groups in tab bar.`);
      } else {
        renderSim(`Focused "${tab.title}".`);
      }
    });

    const textWrap = document.createElement('div');
    textWrap.style.minWidth = '0';

    const title = document.createElement('div');
    title.className = 'sim-tab-title';
    title.textContent = tab.title;

    const url = document.createElement('div');
    url.className = 'sim-tab-url';
    url.textContent = tab.url;

    textWrap.appendChild(title);
    textWrap.appendChild(url);
    main.appendChild(textWrap);
    row.appendChild(main);

    const right = document.createElement('div');
    right.className = 'sim-tab-right';

    if (isDupPreview) {
      if (dupInfo.keeperIds.has(tab.id)) {
        right.appendChild(makeBadge('Keep', 'sim-badge-keep'));
      } else if (dupInfo.closeIds.has(tab.id)) {
        right.appendChild(makeBadge('Close', 'sim-badge-close'));
      }
    } else {
      if (tab.pinned) {
        right.appendChild(makeBadge('Pinned'));
      } else if (tab.internal) {
        right.appendChild(makeBadge('Internal'));
      } else {
        if (tab.active) right.appendChild(makeBadge('Active', 'sim-badge-active'));
        if (tab.audible) right.appendChild(makeBadge('Audio'));
        if (tab.parked) right.appendChild(makeBadge('Parked'));
        if (dupInfo.closeIds.has(tab.id)) right.appendChild(makeBadge('Dup', 'sim-badge-dup'));
      }
    }

    if (!tab.pinned && !tab.internal && !isDupPreview) {
      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'sim-move-btn';
      moveBtn.textContent = 'Move';
      moveBtn.setAttribute('aria-expanded', openMoveTabId === tab.id ? 'true' : 'false');
      moveBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (openMoveTabId === tab.id) {
          openMoveTabId = null;
        } else {
          openMoveTabId = tab.id;
          moveSearchQuery = '';
          moveNewGroupOpen = false;
          moveNewGroupColor = 'blue';
        }
        renderSim();
      });
      right.appendChild(moveBtn);
    }

    row.appendChild(right);

    if (openMoveTabId === tab.id) {
      row.appendChild(buildMovePopover(tab, isGrouped));
    }

    return row;
  }

  function buildMovePopover(tab, isGrouped) {
    const pop = document.createElement('div');
    pop.className = 'sim-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `Move ${tab.title}`);
    pop.addEventListener('click', (e) => e.stopPropagation());

    const isMultiPurpose = Boolean(tab.domain && MULTI_PURPOSE_DOMAINS.has(tab.domain));
    let rememberChecked = Boolean(tab.domain && !isMultiPurpose);

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'sim-pop-search';
    searchInput.placeholder = 'Search groups or categories…';
    searchInput.value = moveSearchQuery;
    pop.appendChild(searchInput);

    const listEl = document.createElement('div');
    listEl.className = 'sim-pop-list';
    pop.appendChild(listEl);

    function applyMove(targetGroupKey, targetGroupLabel, targetColor, categoryId) {
      if (!simGroups[targetGroupKey]) {
        simGroups[targetGroupKey] = {
          title: targetGroupLabel,
          color: targetColor,
          barCollapsed: false,
          drawerOpen: true
        };
      }
      tab.groupKey = targetGroupKey;
      pruneEmptyGroups();
      openMoveTabId = null;

      if (tab.domain && rememberChecked) {
        learnedRules[tab.domain] = { categoryId: categoryId || 'other', label: targetGroupLabel, color: targetColor };
        renderSim(`Moved → ${targetGroupLabel} · Learned ${tab.domain}`, tab.domain);
      } else {
        renderSim(`Moved → ${targetGroupLabel}`);
      }
    }

    function renderList() {
      listEl.textContent = '';
      const q = moveSearchQuery.trim().toLowerCase();

      // Open groups (excluding current group)
      const openKeys = Object.keys(simGroups).filter((k) => {
        if (k === tab.groupKey) return false;
        return !q || simGroups[k].title.toLowerCase().includes(q);
      });
      if (openKeys.length > 0) {
        const sec = document.createElement('div');
        sec.className = 'sim-pop-section';
        sec.textContent = 'Open groups';
        listEl.appendChild(sec);
        for (const k of openKeys) {
          const g = simGroups[k];
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'sim-pop-item';
          const dot = document.createElement('span');
          dot.className = 'sim-color-dot';
          dot.setAttribute('data-color', g.color);
          const lbl = document.createElement('span');
          lbl.textContent = g.title;
          item.appendChild(dot);
          item.appendChild(lbl);
          item.addEventListener('click', () => applyMove(k, g.title, g.color, k));
          listEl.appendChild(item);
        }
      }

      // Unopened categories
      const unopenedCats = simCategories.filter((cat) => {
        if (simGroups[cat.id]) return false;
        return !q || cat.name.toLowerCase().includes(q) || cat.id.includes(q);
      });
      if (unopenedCats.length > 0) {
        const sec = document.createElement('div');
        sec.className = 'sim-pop-section';
        sec.textContent = 'Other categories (auto-creates group)';
        listEl.appendChild(sec);
        for (const cat of unopenedCats) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'sim-pop-item';
          const dot = document.createElement('span');
          dot.className = 'sim-color-dot';
          dot.setAttribute('data-color', cat.color);
          const lbl = document.createElement('span');
          lbl.textContent = `${cat.emoji} ${cat.name}`;
          const sub = document.createElement('span');
          sub.className = 'sim-pop-item-sub';
          sub.textContent = 'New';
          item.appendChild(dot);
          item.appendChild(lbl);
          item.appendChild(sub);
          item.addEventListener('click', () => applyMove(cat.id, `${cat.emoji} ${cat.name}`, cat.color, cat.id));
          listEl.appendChild(item);
        }
      }

      if (openKeys.length === 0 && unopenedCats.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'sim-pop-section';
        empty.textContent = 'No matching groups — create one below.';
        listEl.appendChild(empty);
      }
    }

    searchInput.addEventListener('input', () => {
      moveSearchQuery = searchInput.value;
      renderList();
    });
    renderList();

    // Inline + New group… creator
    if (!moveNewGroupOpen) {
      const newBtn = document.createElement('button');
      newBtn.type = 'button';
      newBtn.className = 'sim-pop-item';
      newBtn.style.fontWeight = '650';
      newBtn.style.color = 'var(--color-cool)';
      newBtn.textContent = '+ New group…';
      newBtn.addEventListener('click', () => {
        moveNewGroupOpen = true;
        renderSim();
      });
      pop.appendChild(newBtn);
    } else {
      const form = document.createElement('div');
      form.className = 'sim-new-group-form';

      const inputRow = document.createElement('div');
      inputRow.className = 'sim-new-group-row';

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.className = 'sim-new-group-input';
      nameIn.placeholder = 'Group name (e.g. Trip to Japan)';
      nameIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          createBtn.click();
        }
      });

      const emojiIn = document.createElement('input');
      emojiIn.type = 'text';
      emojiIn.className = 'sim-new-group-input sim-new-group-emoji';
      emojiIn.placeholder = '🔖';
      emojiIn.maxLength = 4;

      inputRow.appendChild(nameIn);
      inputRow.appendChild(emojiIn);
      form.appendChild(inputRow);

      const swatchRow = document.createElement('div');
      swatchRow.className = 'sim-swatch-row';
      for (const color of CHROMIUM_COLORS) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `sim-swatch${moveNewGroupColor === color ? ' is-selected' : ''}`;
        sw.setAttribute('data-color', color);
        sw.setAttribute('aria-label', color);
        sw.addEventListener('click', () => {
          moveNewGroupColor = color;
          for (const el of swatchRow.querySelectorAll('.sim-swatch')) {
            el.classList.toggle('is-selected', el.getAttribute('data-color') === color);
          }
        });
        swatchRow.appendChild(sw);
      }
      form.appendChild(swatchRow);

      const saveLabel = document.createElement('label');
      saveLabel.className = 'sim-pop-check';
      const saveChk = document.createElement('input');
      saveChk.type = 'checkbox';
      saveChk.checked = false;
      const saveSpan = document.createElement('span');
      saveSpan.textContent = 'Save as reusable category';
      saveLabel.appendChild(saveChk);
      saveLabel.appendChild(saveSpan);
      form.appendChild(saveLabel);

      const actRow = document.createElement('div');
      actRow.className = 'sim-pop-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'sim-mini-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        moveNewGroupOpen = false;
        renderSim();
      });

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'btn btn-primary btn-sm';
      createBtn.textContent = 'Create & move';
      createBtn.addEventListener('click', () => {
        const rawName = nameIn.value.trim();
        if (!rawName) {
          nameIn.focus();
          return;
        }
        const emoji = emojiIn.value.trim() || '🔖';
        const fullTitle = `${emoji} ${rawName}`;
        const gKey = saveChk.checked ? `custom-${nextGroupSeq++}` : `ephemeral-${nextGroupSeq++}`;
        if (saveChk.checked) {
          simCategories.push({ id: gKey, name: rawName, emoji, color: moveNewGroupColor, sample: 'Custom category' });
        }
        moveNewGroupOpen = false;
        applyMove(gKey, fullTitle, moveNewGroupColor, saveChk.checked ? gKey : 'other');
      });

      actRow.appendChild(cancelBtn);
      actRow.appendChild(createBtn);
      form.appendChild(actRow);
      pop.appendChild(form);
    }

    // Smart Remember for <domain> footer + Ungroup
    const footer = document.createElement('div');
    footer.className = 'sim-pop-footer';

    if (tab.domain) {
      const remLabel = document.createElement('label');
      remLabel.className = 'sim-pop-check';
      const remChk = document.createElement('input');
      remChk.type = 'checkbox';
      remChk.checked = rememberChecked;
      remChk.addEventListener('change', () => {
        rememberChecked = remChk.checked;
      });
      const remTxt = document.createElement('span');
      remTxt.textContent = `Remember for ${tab.domain}`;
      if (isMultiPurpose) {
        const hint = document.createElement('small');
        hint.textContent = 'Off by default for multi-purpose domains';
        remTxt.appendChild(hint);
      }
      remLabel.appendChild(remChk);
      remLabel.appendChild(remTxt);
      footer.appendChild(remLabel);
    }

    const footActions = document.createElement('div');
    footActions.className = 'sim-pop-actions';

    if (isGrouped) {
      const ungroupBtn = document.createElement('button');
      ungroupBtn.type = 'button';
      ungroupBtn.className = 'sim-mini-btn';
      ungroupBtn.textContent = 'Ungroup tab';
      ungroupBtn.addEventListener('click', () => {
        tab.groupKey = null;
        pruneEmptyGroups();
        openMoveTabId = null;
        renderSim(`Ungrouped "${tab.title}".`);
      });
      footActions.appendChild(ungroupBtn);
    } else {
      footActions.appendChild(document.createElement('span'));
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sim-mini-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => {
      openMoveTabId = null;
      renderSim();
    });
    footActions.appendChild(closeBtn);

    footer.appendChild(footActions);
    pop.appendChild(footer);

    window.setTimeout(() => {
      if (moveNewGroupOpen) {
        const nameField = pop.querySelector('.sim-new-group-input');
        if (nameField) nameField.focus();
      } else {
        searchInput.focus();
      }
    }, 0);

    return pop;
  }

  function makeBadge(text, extraClass) {
    const span = document.createElement('span');
    span.className = `sim-badge${extraClass ? ` ${extraClass}` : ''}`;
    span.textContent = text;
    return span;
  }

  function bindSimulator() {
    if (!document.getElementById('sim-tidy')) return;
    const chkCollapseInactive = document.getElementById('sim-collapse-inactive');

    document.addEventListener('click', () => {
      if (openMoveTabId !== null) {
        openMoveTabId = null;
        renderSim();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && openMoveTabId !== null) {
        openMoveTabId = null;
        renderSim();
      }
    });

    document.getElementById('sim-tidy').addEventListener('click', () => {
      const eligible = simTabs.filter((t) => !t.pinned && !t.internal && !t.groupKey);
      if (eligible.length === 0) {
        renderSim('All eligible tabs are already grouped.');
        return;
      }
      pushUndo('Tidy now');
      let groupedTabs = 0;
      const touched = new Set();

      for (const tab of eligible) {
        const learned = tab.domain && learnedRules[tab.domain];
        if (learned) {
          const gKey = learned.categoryId || 'other';
          if (!simGroups[gKey]) {
            simGroups[gKey] = {
              title: learned.label,
              color: learned.color || 'grey',
              barCollapsed: false,
              drawerOpen: true
            };
          }
          tab.groupKey = gKey;
          groupedTabs += 1;
          touched.add(gKey);
          continue;
        }
        const catId = tab.categoryId || tab.defaultCat || 'other';
        const cat = simCategories.find((c) => c.id === catId) || simCategories[simCategories.length - 1];
        if (!simGroups[cat.id]) {
          simGroups[cat.id] = {
            title: `${cat.emoji} ${cat.name}`,
            color: cat.color,
            barCollapsed: false,
            drawerOpen: true
          };
        }
        tab.groupKey = cat.id;
        groupedTabs += 1;
        touched.add(cat.id);
      }

      if (chkCollapseInactive.checked) {
        const activeTab = simTabs.find((t) => t.active);
        for (const [k, g] of Object.entries(simGroups)) {
          g.barCollapsed = !activeTab || activeTab.groupKey !== k;
        }
      }

      openMoveTabId = null;
      renderSim(`Grouped ${groupedTabs} tabs into ${touched.size} groups`);
    });

    document.getElementById('sim-dups').addEventListener('click', () => {
      const dupInfo = getDuplicateInfo();
      if (dupInfo.count === 0) {
        renderSim('No duplicate tabs found.');
        return;
      }
      pushUndo('Close duplicates');
      simTabs = simTabs.filter((tab) => !dupInfo.closeIds.has(tab.id));
      dupPreviewMode = false;
      openMoveTabId = null;
      pruneEmptyGroups();
      renderSim(`Closed ${dupInfo.count} duplicate${dupInfo.count === 1 ? '' : 's'}`);
    });

    document.getElementById('sim-park').addEventListener('click', () => {
      let parked = 0;
      for (const tab of simTabs) {
        if (tab.active || tab.pinned || tab.audible || tab.internal || tab.unsaved || tab.parked) continue;
        tab.parked = true;
        parked += 1;
      }
      renderSim(parked ? `Parked ${parked} tab${parked === 1 ? '' : 's'}` : 'No inactive tabs to park.');
    });

    document.getElementById('sim-expand').addEventListener('click', () => {
      const keys = Object.keys(simGroups);
      if (keys.length === 0) return renderSim('No tab groups in this window.');
      let count = 0;
      for (const k of keys) {
        if (simGroups[k].barCollapsed) {
          simGroups[k].barCollapsed = false;
          count += 1;
        }
      }
      renderSim(count ? `Unfolded ${count} group${count === 1 ? '' : 's'} in tab bar.` : 'All groups are already unfolded in tab bar.');
    });

    document.getElementById('sim-collapse').addEventListener('click', () => {
      const keys = Object.keys(simGroups);
      if (keys.length === 0) return renderSim('No tab groups in this window.');
      let count = 0;
      for (const k of keys) {
        if (!simGroups[k].barCollapsed) {
          simGroups[k].barCollapsed = true;
          count += 1;
        }
      }
      renderSim(count ? `Folded ${count} group${count === 1 ? '' : 's'} in tab bar.` : 'All groups are already folded in tab bar.');
    });

    document.getElementById('sim-ungroup').addEventListener('click', () => {
      const groupedCount = simTabs.filter((t) => t.groupKey).length;
      if (groupedCount === 0) return renderSim('No grouped tabs to ungroup.');
      pushUndo('Ungroup all');
      for (const tab of simTabs) {
        tab.groupKey = null;
      }
      simGroups = {};
      openMoveTabId = null;
      renderSim(`Ungrouped ${groupedCount} tabs`);
    });

    const undoBtn = document.getElementById('sim-undo');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if (undoStack.length === 0) return;
        const snap = undoStack.pop();
        simTabs = snap.tabs;
        simGroups = snap.groups;
        simStashed = snap.stashed;
        dupPreviewMode = snap.dupPreviewMode;
        openMoveTabId = null;
        renderSim(`Undid: ${snap.label}`);
      });
    }

    document.getElementById('sim-reset').addEventListener('click', () => {
      learnedRules = {};
      resetSim();
    });
  }

  // Theme Toggle (Studio Dark default, optional Light)
  function bindThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    const STORAGE_KEY = 'tabtidy-docs-theme';
    let mode = 'dark';
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') mode = saved;
    } catch (_) {}

    function applyMode() {
      if (mode === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
        btn.textContent = 'Theme: Light';
      } else {
        document.documentElement.removeAttribute('data-theme');
        btn.textContent = 'Theme: Dark';
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, mode);
      } catch (_) {}
    }

    applyMode();
    btn.addEventListener('click', () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      applyMode();
    });
  }

  // Copy-to-Clipboard Buttons
  function bindCopyButtons() {
    const buttons = Array.from(document.querySelectorAll('.copy-btn[data-copy-target]'));
    for (const btn of buttons) {
      btn.addEventListener('click', async () => {
        const target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (!target) return;
        const text = target.textContent.trim();
        let copied = false;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(text);
            copied = true;
          } catch (_) {}
        }
        if (!copied) {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try {
            copied = document.execCommand('copy');
          } catch (_) {}
          document.body.removeChild(ta);
        }
        btn.textContent = copied ? 'Copied' : 'Copy';
        window.setTimeout(() => {
          btn.textContent = 'Copy';
        }, 1800);
      });
    }
  }

  // Interactive Use-Case Tabs
  function bindUseCaseTabs() {
    const tabs = Array.from(document.querySelectorAll('.tab-btn[data-tab]'));
    const panels = Array.from(document.querySelectorAll('.usecase-panel[data-panel]'));
    if (!tabs.length || !panels.length) return;

    function selectTab(tabId) {
      for (const tab of tabs) {
        const active = tab.getAttribute('data-tab') === tabId;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const panel of panels) {
        panel.classList.toggle('is-active', panel.getAttribute('data-panel') === tabId);
      }
    }

    for (const tab of tabs) {
      tab.addEventListener('click', () => selectTab(tab.getAttribute('data-tab')));
    }
  }

  // Live Documentation Filter
  function bindDocsFilter() {
    const input = document.getElementById('docs-filter');
    const emptyBanner = document.getElementById('empty-filter');
    const clearBtn = document.getElementById('clear-filter');
    if (!input) return;

    const sections = Array.from(document.querySelectorAll('main.content > section.doc-section'));
    const groups = Array.from(document.querySelectorAll('.sidebar details.nav-group'));
    const savedOpenState = new Map(groups.map((g) => [g, g.open]));

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        for (const sec of sections) sec.classList.remove('is-hidden-by-filter');
        for (const link of document.querySelectorAll('.sidebar .side-link')) {
          link.classList.remove('is-hidden-by-filter');
        }
        for (const g of groups) {
          g.classList.remove('is-hidden-by-filter');
          if (savedOpenState.has(g)) g.open = savedOpenState.get(g);
        }
        if (emptyBanner) emptyBanner.classList.remove('is-visible');
        return;
      }

      const visibleSectionIds = new Set();
      for (const sec of sections) {
        const matches = sec.textContent.toLowerCase().includes(q);
        sec.classList.toggle('is-hidden-by-filter', !matches);
        if (matches && sec.id) visibleSectionIds.add(sec.id);
      }

      for (const g of groups) {
        const links = Array.from(g.querySelectorAll('.side-link'));
        let visibleCount = 0;
        for (const link of links) {
          const href = link.getAttribute('href') || '';
          const linkMatches = link.textContent.toLowerCase().includes(q);
          const targetMatch = href.startsWith('#') ? visibleSectionIds.has(href.slice(1)) : linkMatches;
          const show = linkMatches || targetMatch;
          link.classList.toggle('is-hidden-by-filter', !show);
          if (show) visibleCount += 1;
        }
        g.classList.toggle('is-hidden-by-filter', visibleCount === 0);
        if (visibleCount > 0) g.open = true;
      }

      if (emptyBanner) {
        emptyBanner.classList.toggle('is-visible', visibleSectionIds.size === 0);
      }
    }

    input.addEventListener('input', applyFilter);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        input.value = '';
        applyFilter();
        input.focus();
      });
    }
  }

  // Sidebar Navigation: Expand/Collapse All + Auto-Expanding Scroll-Spy + Mobile Collapse
  function bindNavigation() {
    const sidebar = document.querySelector('.sidebar');
    const mobileBtn = document.getElementById('sidebar-mobile-toggle');
    const groups = Array.from(document.querySelectorAll('.sidebar details.nav-group'));
    const toggleAllBtn = document.getElementById('nav-toggle-all');

    function setMobileCollapsed(collapsed) {
      if (!sidebar || !mobileBtn) return;
      sidebar.classList.toggle('is-mobile-collapsed', collapsed);
      mobileBtn.textContent = collapsed ? 'Show menu' : 'Hide menu';
      mobileBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }

    if (sidebar && mobileBtn) {
      const isNarrow = window.matchMedia('(max-width: 960px)').matches;
      setMobileCollapsed(isNarrow);
      mobileBtn.addEventListener('click', () => {
        setMobileCollapsed(!sidebar.classList.contains('is-mobile-collapsed'));
      });
    }

    function syncToggleLabel() {
      if (!toggleAllBtn || !groups.length) return;
      const allOpen = groups.every((g) => g.open);
      toggleAllBtn.textContent = allOpen ? 'Collapse all' : 'Expand all';
      toggleAllBtn.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
    }

    for (const g of groups) {
      g.addEventListener('toggle', syncToggleLabel);
    }

    if (toggleAllBtn && groups.length) {
      toggleAllBtn.addEventListener('click', () => {
        const shouldOpen = !groups.every((g) => g.open);
        for (const g of groups) g.open = shouldOpen;
        syncToggleLabel();
      });
      syncToggleLabel();
    }

    const links = Array.from(document.querySelectorAll('.sidebar a.side-link[href^="#"]'));
    const items = links
      .map((link) => {
        const id = link.getAttribute('href').slice(1);
        const section = document.getElementById(id);
        return section ? { id, link, section } : null;
      })
      .filter(Boolean);

    if (!items.length) return;

    function setActive(id, ensureGroupOpen) {
      for (const item of items) {
        const match = item.id === id;
        item.link.classList.toggle('is-active', match);
        if (match) {
          item.link.setAttribute('aria-current', 'location');
          if (ensureGroupOpen) {
            const parentGroup = item.link.closest('details.nav-group');
            if (parentGroup && !parentGroup.open) {
              parentGroup.open = true;
              syncToggleLabel();
            }
          }
        } else {
          item.link.removeAttribute('aria-current');
        }
      }
    }

    function updateActiveOnScroll() {
      const visibleItems = items.filter((item) => !item.section.classList.contains('is-hidden-by-filter'));
      if (!visibleItems.length) return;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
        setActive(visibleItems[visibleItems.length - 1].id, true);
        return;
      }
      const threshold = Math.min(280, Math.max(150, window.innerHeight * 0.32));
      let currentId = visibleItems[0].id;
      for (const item of visibleItems) {
        if (item.section.getBoundingClientRect().top <= threshold) {
          currentId = item.id;
        }
      }
      setActive(currentId, true);
    }

    let ticking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
          ticking = false;
          updateActiveOnScroll();
        });
      },
      { passive: true }
    );

    for (const item of items) {
      item.link.addEventListener('click', () => setActive(item.id, true));
    }

    window.addEventListener('hashchange', () => {
      const hashId = window.location.hash.slice(1);
      if (items.some((i) => i.id === hashId)) setActive(hashId, true);
    });

    const initialHash = window.location.hash.slice(1);
    if (initialHash && items.some((i) => i.id === initialHash)) {
      setActive(initialHash, true);
    } else {
      updateActiveOnScroll();
    }
  }

  // Accessible Click-to-Zoom Lightbox
  function bindLightbox() {
    const frames = Array.from(document.querySelectorAll('.shot-frame.is-zoomable'));
    if (!frames.length) return;

    const modal = document.createElement('div');
    modal.id = 'lightbox';
    modal.className = 'lightbox';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'lightbox-title');
    modal.hidden = true;

    const bar = document.createElement('div');
    bar.className = 'lightbox-bar';

    const titleEl = document.createElement('div');
    titleEl.id = 'lightbox-title';
    titleEl.className = 'lightbox-title';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-secondary btn-sm lightbox-close';
    closeBtn.textContent = 'Close (Esc)';

    bar.appendChild(titleEl);
    bar.appendChild(closeBtn);

    const stage = document.createElement('div');
    stage.className = 'lightbox-stage';

    modal.appendChild(bar);
    modal.appendChild(stage);
    document.body.appendChild(modal);

    let lastOpener = null;

    function closeModal() {
      modal.hidden = true;
      stage.textContent = '';
      document.body.style.overflow = '';
      if (lastOpener && typeof lastOpener.focus === 'function') {
        lastOpener.focus();
      }
      lastOpener = null;
    }

    function openFrame(frame) {
      lastOpener = frame;
      const label = frame.getAttribute('data-zoom-title') || 'Expanded preview';
      titleEl.textContent = label;
      stage.textContent = '';

      const imgs = Array.from(frame.querySelectorAll('img'));
      const visibleImg = imgs.find((img) => window.getComputedStyle(img).display !== 'none');
      if (visibleImg) {
        const cloneImg = document.createElement('img');
        cloneImg.src = visibleImg.getAttribute('src');
        cloneImg.alt = visibleImg.getAttribute('alt') || label;
        stage.appendChild(cloneImg);
      } else {
        const svg = frame.querySelector('svg');
        if (svg) {
          stage.appendChild(svg.cloneNode(true));
        }
      }

      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    }

    for (const frame of frames) {
      const label = frame.getAttribute('data-zoom-title') || 'preview';
      frame.setAttribute('tabindex', '0');
      frame.setAttribute('role', 'button');
      frame.setAttribute('aria-label', `Expand ${label}`);

      if (!frame.querySelector('.shot-expand-btn')) {
        const hint = document.createElement('span');
        hint.className = 'zoom-hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = 'Expand';
        frame.appendChild(hint);
      }

      frame.addEventListener('click', (e) => {
        if (e.target.closest('.shot-expand-btn')) {
          e.preventDefault();
        }
        openFrame(frame);
      });

      frame.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFrame(frame);
        }
      });
    }

    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (!modal.hidden && e.key === 'Escape') {
        closeModal();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderCategoriesGrid();
    bindSimulator();
    bindThemeToggle();
    bindCopyButtons();
    bindUseCaseTabs();
    bindDocsFilter();
    bindNavigation();
    bindLightbox();
    resetSim();
  });
})();
