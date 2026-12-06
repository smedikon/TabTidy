(function () {
  'use strict';

  const CATEGORIES = [
    { id: 'email', name: 'Email', emoji: '✉️', color: 'blue', sample: 'mail.google.com, outlook.office.com, proton.me' },
    { id: 'documents', name: 'Documents & Office', emoji: '📄', color: 'cyan', sample: 'docs.google.com, drive.google.com, onedrive.live.com' },
    { id: 'sharepoint', name: 'SharePoint & Work Sites', emoji: '🗂️', color: 'yellow', sample: '*.sharepoint.com, confluence.atlassian.com' },
    { id: 'meetings', name: 'Meetings & Recordings', emoji: '🎥', color: 'yellow', sample: 'meet.google.com, zoom.us, stream.microsoft.com' },
    { id: 'social', name: 'Social', emoji: '💬', color: 'pink', sample: 'x.com, reddit.com, linkedin.com, discord.com' },
    { id: 'video', name: 'Video & Streaming', emoji: '🎬', color: 'red', sample: 'youtube.com, netflix.com, twitch.tv, vimeo.com' },
    { id: 'music', name: 'Music & Audio', emoji: '🎵', color: 'purple', sample: 'open.spotify.com, music.youtube.com, bandcamp.com' },
    { id: 'news', name: 'News & Media', emoji: '📰', color: 'grey', sample: 'nytimes.com, bbc.com, reuters.com, theverge.com' },
    { id: 'shopping', name: 'Shopping', emoji: '🛒', color: 'orange', sample: 'amazon.com, ebay.com, target.com, bestbuy.com' },
    { id: 'deals', name: 'Deals', emoji: '🏷️', color: 'green', sample: 'slickdeals.net, woot.com, dealnews.com, kinjadeals.com' },
    { id: 'finance', name: 'Finance & Banking', emoji: '💰', color: 'green', sample: 'chase.com, fidelity.com, paypal.com, stripe.com' },
    { id: 'work', name: 'Work & Collaboration', emoji: '🤝', color: 'yellow', sample: 'teams.microsoft.com, slack.com, linear.app, figma.com' },
    { id: 'dev', name: 'Dev & Code', emoji: '💻', color: 'grey', sample: 'github.com, stackoverflow.com, npmjs.com, vercel.com' },
    { id: 'ai', name: 'AI Tools', emoji: '🤖', color: 'purple', sample: 'chatgpt.com, claude.ai, gemini.google.com, perplexity.ai' },
    { id: 'research', name: 'Research & Reference', emoji: '📚', color: 'cyan', sample: 'wikipedia.org, scholar.google.com, arxiv.org' },
    { id: 'travel', name: 'Travel', emoji: '✈️', color: 'orange', sample: 'flights.google.com, expedia.com, airbnb.com' },
    { id: 'food', name: 'Food & Recipes', emoji: '🍔', color: 'orange', sample: 'allrecipes.com, seriouseats.com, doordash.com' },
    { id: 'health', name: 'Health & Fitness', emoji: '🏥', color: 'green', sample: 'mayoclinic.org, webmd.com, strava.com' },
    { id: 'sports', name: 'Sports', emoji: '🏀', color: 'red', sample: 'espn.com, nba.com, nfl.com, formula1.com' },
    { id: 'other', name: 'Other', emoji: '🔖', color: 'grey', sample: 'Unmatched domains (still grouped, never skipped)' }
  ];

  const INITIAL_TABS = [
    { id: 1, title: 'Pinned Calendar', url: 'https://calendar.google.com/calendar', pinned: true, active: true, categoryId: null },
    { id: 2, title: 'Inbox (3) - Gmail', url: 'https://mail.google.com/mail/u/0/#inbox', categoryId: 'email' },
    { id: 3, title: 'Q4 Roadmap - Google Docs', url: 'https://docs.google.com/document/d/abc', categoryId: 'documents' },
    { id: 4, title: 'TabTidy Demo Video', url: 'https://www.youtube.com/watch?v=demo', audible: true, categoryId: 'video' },
    { id: 5, title: 'Tech Article (utm copy)', url: 'https://news.ycombinator.com/item?id=42&utm_source=nl', dupKey: 'hn-42', categoryId: 'news' },
    { id: 6, title: 'Tech Article', url: 'https://news.ycombinator.com/item?id=42', dupKey: 'hn-42', categoryId: 'news' },
    { id: 7, title: '● Unsaved Draft Note', url: 'https://example-notes.invalid/edit', unsaved: true, domain: 'example-notes.invalid', defaultCat: 'other' },
    { id: 8, title: 'Extensions', url: 'chrome://extensions', internal: true, categoryId: null }
  ];

  // Render 20 built-in categories grid
  function renderCategoriesGrid() {
    const grid = document.getElementById('categories-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const cat of CATEGORIES) {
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
  let simTabs = [];
  let simGroups = {};
  let learnedRules = {};

  function resetSim() {
    simTabs = INITIAL_TABS.map((t) => ({
      ...t,
      groupKey: null,
      parked: false
    }));
    simGroups = {};
    renderSim('Ready — click "Tidy now" to group tabs.');
  }

  function updateLearnedNote() {
    const el = document.getElementById('sim-learned');
    if (!el) return;
    const entries = Object.entries(learnedRules);
    if (entries.length === 0) {
      el.textContent = 'Learned rules: none yet (move a grouped tab below to teach).';
      return;
    }
    el.textContent = 'Learned: ' + entries.map(([d, cid]) => {
      const c = CATEGORIES.find((x) => x.id === cid);
      return `${d} → ${c ? `${c.emoji} ${c.name}` : cid}`;
    }).join('; ');
  }

  function renderSim(statusMsg) {
    const strip = document.getElementById('sim-tab-strip');
    const statusEl = document.getElementById('sim-status');
    if (!strip || !statusEl) return;

    statusEl.textContent = statusMsg;
    updateLearnedNote();
    strip.innerHTML = '';

    const ungrouped = simTabs.filter((t) => !t.groupKey);
    const groupedMap = new Map();
    for (const tab of simTabs) {
      if (!tab.groupKey) continue;
      if (!groupedMap.has(tab.groupKey)) groupedMap.set(tab.groupKey, []);
      groupedMap.get(tab.groupKey).push(tab);
    }

    for (const [gKey, tabs] of groupedMap.entries()) {
      const gInfo = simGroups[gKey];
      const grpEl = document.createElement('div');
      grpEl.className = `sim-group${gInfo.collapsed ? ' collapsed' : ''}`;

      const hdr = document.createElement('div');
      hdr.className = 'sim-group-header';
      hdr.setAttribute('data-color', gInfo.color);
      const titleSpan = document.createElement('span');
      titleSpan.textContent = `${gInfo.title} (${tabs.length})`;
      const chevronSpan = document.createElement('span');
      chevronSpan.textContent = gInfo.collapsed ? '▸' : '▾';
      hdr.appendChild(titleSpan);
      hdr.appendChild(chevronSpan);
      hdr.addEventListener('click', () => {
        gInfo.collapsed = !gInfo.collapsed;
        renderSim(statusEl.textContent);
      });

      const body = document.createElement('div');
      body.className = 'sim-group-tabs';
      for (const tab of tabs) {
        body.appendChild(renderTabRow(tab, true));
      }

      grpEl.appendChild(hdr);
      grpEl.appendChild(body);
      strip.appendChild(grpEl);
    }

    for (const tab of ungrouped) {
      strip.appendChild(renderTabRow(tab, false));
    }
  }

  function renderTabRow(tab, isGrouped) {
    const row = document.createElement('div');
    row.className = `sim-tab${tab.parked ? ' parked' : ''}`;

    const main = document.createElement('div');
    main.className = 'sim-tab-main';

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

    if (tab.pinned) {
      row.appendChild(makeBadge('Pinned'));
    } else if (tab.internal) {
      row.appendChild(makeBadge('Internal'));
    } else if (tab.audible) {
      row.appendChild(makeBadge('Audio'));
    } else if (tab.parked) {
      row.appendChild(makeBadge('Parked'));
    }

    if (isGrouped && tab.domain) {
      const sel = document.createElement('select');
      sel.className = 'sim-move-select';
      sel.title = 'Drag/move to another group to teach TabTidy';
      for (const optId of ['other', 'email', 'documents', 'work', 'dev']) {
        const c = CATEGORIES.find((x) => x.id === optId);
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `Move → ${c.emoji} ${c.name}`;
        if (tab.groupKey === c.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        const nextCat = CATEGORIES.find((x) => x.id === sel.value);
        learnedRules[tab.domain] = nextCat.id;
        simGroups[nextCat.id] = {
          title: `${nextCat.emoji} ${nextCat.name}`,
          color: nextCat.color,
          collapsed: false
        };
        tab.groupKey = nextCat.id;
        renderSim(`Learned: ${tab.domain} → ${nextCat.emoji} ${nextCat.name}`);
      });
      row.appendChild(sel);
    }

    return row;
  }

  function makeBadge(text) {
    const span = document.createElement('span');
    span.className = 'sim-badge';
    span.textContent = text;
    return span;
  }

  function bindSimulator() {
    if (!document.getElementById('sim-tidy')) return;
    const chkCollapseInactive = document.getElementById('sim-collapse-inactive');

    document.getElementById('sim-tidy').addEventListener('click', () => {
      let groupedTabs = 0;
      const touched = new Set();

      for (const tab of simTabs) {
        if (tab.pinned || tab.internal || tab.groupKey) continue;
        const catId = (tab.domain && learnedRules[tab.domain]) || tab.categoryId || tab.defaultCat || 'other';
        const cat = CATEGORIES.find((c) => c.id === catId);
        if (!simGroups[cat.id]) {
          simGroups[cat.id] = {
            title: `${cat.emoji} ${cat.name}`,
            color: cat.color,
            collapsed: false
          };
        }
        tab.groupKey = cat.id;
        groupedTabs += 1;
        touched.add(cat.id);
      }

      if (chkCollapseInactive.checked) {
        for (const g of Object.values(simGroups)) g.collapsed = true;
      }

      if (groupedTabs === 0) {
        renderSim('All eligible tabs are already grouped.');
      } else {
        renderSim(`Grouped ${groupedTabs} tabs into ${touched.size} groups`);
      }
    });

    document.getElementById('sim-dups').addEventListener('click', () => {
      const seen = new Set();
      let closed = 0;
      simTabs = simTabs.filter((tab) => {
        if (!tab.dupKey) return true;
        if (seen.has(tab.dupKey)) {
          closed += 1;
          return false;
        }
        seen.add(tab.dupKey);
        return true;
      });
      renderSim(closed ? `Closed ${closed} duplicate` : 'No duplicate tabs found.');
    });

    document.getElementById('sim-park').addEventListener('click', () => {
      let parked = 0;
      for (const tab of simTabs) {
        if (tab.active || tab.pinned || tab.audible || tab.internal || tab.unsaved || tab.parked) continue;
        tab.parked = true;
        parked += 1;
      }
      renderSim(parked ? `Parked ${parked} tabs` : 'No inactive tabs to park.');
    });

    document.getElementById('sim-expand').addEventListener('click', () => {
      const keys = Object.keys(simGroups);
      if (keys.length === 0) return renderSim('No tab groups in this window.');
      let count = 0;
      for (const k of keys) {
        if (simGroups[k].collapsed) {
          simGroups[k].collapsed = false;
          count += 1;
        }
      }
      renderSim(count ? `Expanded ${count} group${count === 1 ? '' : 's'}` : 'All groups are already expanded.');
    });

    document.getElementById('sim-collapse').addEventListener('click', () => {
      const keys = Object.keys(simGroups);
      if (keys.length === 0) return renderSim('No tab groups in this window.');
      let count = 0;
      for (const k of keys) {
        if (!simGroups[k].collapsed) {
          simGroups[k].collapsed = true;
          count += 1;
        }
      }
      renderSim(count ? `Collapsed ${count} group${count === 1 ? '' : 's'}` : 'All groups are already collapsed.');
    });

    document.getElementById('sim-ungroup').addEventListener('click', () => {
      let count = 0;
      for (const tab of simTabs) {
        if (tab.groupKey) {
          tab.groupKey = null;
          count += 1;
        }
      }
      simGroups = {};
      renderSim(count ? `Ungrouped ${count} tabs` : 'No grouped tabs to ungroup.');
    });

    document.getElementById('sim-reset').addEventListener('click', () => {
      learnedRules = {};
      resetSim();
    });
  }

  // Theme Toggle
  function bindThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    const modes = ['auto', 'light', 'dark'];
    let idx = 0;

    function applyMode() {
      const mode = modes[idx];
      if (mode === 'auto') {
        document.documentElement.removeAttribute('data-theme');
        btn.textContent = 'Theme: Auto';
      } else {
        document.documentElement.setAttribute('data-theme', mode);
        btn.textContent = `Theme: ${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
      }
    }

    btn.addEventListener('click', () => {
      idx = (idx + 1) % modes.length;
      applyMode();
    });
  }

  // Sidebar Navigation: Expand/Collapse All + Scroll-Spy
  function bindNavigation() {
    const groups = Array.from(document.querySelectorAll('.sidebar details.nav-group'));
    const toggleAllBtn = document.getElementById('nav-toggle-all');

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

    const links = Array.from(document.querySelectorAll('.sidebar a.nav-link[href^="#"]'));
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
        item.link.classList.toggle('active', match);
        if (match) {
          item.link.setAttribute('aria-current', 'location');
          if (ensureGroupOpen) {
            const parentGroup = item.link.closest('details.nav-group');
            if (parentGroup && !parentGroup.open) parentGroup.open = true;
          }
        } else {
          item.link.removeAttribute('aria-current');
        }
      }
    }

    function updateActiveOnScroll() {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
        setActive(items[items.length - 1].id, false);
        return;
      }
      let currentId = items[0].id;
      for (const item of items) {
        if (item.section.getBoundingClientRect().top <= 120) {
          currentId = item.id;
        }
      }
      setActive(currentId, false);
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

  document.addEventListener('DOMContentLoaded', () => {
    renderCategoriesGrid();
    bindSimulator();
    bindThemeToggle();
    bindNavigation();
    resetSim();
  });
})();
