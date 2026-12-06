(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const UNGROUPED_ID = '__ungrouped__';
  const CUSTOM_GROUP_SENTINEL = '__custom_group__';
  const THEME_CACHE_KEY = 'tabtidy_theme_v1';
  const VALID_THEMES = (S && Array.isArray(S.VALID_THEMES)) ? S.VALID_THEMES : ['auto', 'light', 'dark'];
  const THEME_LABELS = {
    auto: 'Theme: Auto (system)',
    light: 'Theme: Light',
    dark: 'Theme: Dark'
  };
  const VALID_TABS = ['general', 'rules', 'categories', 'backup'];
  const RULE_TYPE_ORDER = { domain: 0, path: 1, title: 2 };
  const RULE_TYPE_LABELS = { domain: 'Domain', path: 'Path', title: 'Title' };

  const DEEP_CLASSIFY_PERMISSIONS = {
    permissions: ['scripting'],
    origins: ['*://*.sharepoint.com/*', '*://*.office.com/*', '*://*.microsoft.com/*']
  };

  const DEFAULT_SHORTCUT_FALLBACK = [
    { name: 'tidy-tabs', description: 'Tidy open tabs into groups', shortcut: 'Ctrl+Shift+Y / Cmd+Shift+Y' },
    { name: 'close-duplicates', description: 'Close duplicate tabs', shortcut: 'Ctrl+Shift+U / Cmd+Shift+U' },
    { name: 'park-inactive', description: 'Park inactive tabs', shortcut: 'Ctrl+Shift+H / Cmd+Shift+H' },
    { name: 'expand-all', description: 'Expand all tab groups in the tab bar', shortcut: '' },
    { name: 'collapse-all', description: 'Collapse all tab groups in the tab bar', shortcut: '' },
    { name: 'ungroup-all', description: 'Ungroup all tabs', shortcut: '' }
  ];

  // Header & Tabs
  const toastEl = document.getElementById('toast');
  const tabListEl = document.querySelector('.settings-tabs');
  const tabButtons = Array.from(document.querySelectorAll('.settings-tab[role="tab"]'));
  const tabPanels = new Map(
    VALID_TABS.map((key) => [key, document.getElementById(`panel-${key}`)])
  );
  const tabSuggestionsCount = document.getElementById('tab-suggestions-count');
  const tabRulesCount = document.getElementById('tab-rules-count');
  const tabCategoriesCount = document.getElementById('tab-categories-count');

  // General tab
  const themeSegmented = document.getElementById('theme-segmented');
  const themeButtons = themeSegmented
    ? Array.from(themeSegmented.querySelectorAll('.theme-segment[role="radio"]'))
    : [];
  const chkCollapseOptions = document.getElementById('chk-collapse-options');
  const chkAutoTidy = document.getElementById('chk-auto-tidy');
  const selParkThreshold = document.getElementById('sel-park-threshold');
  const chkAutoPark = document.getElementById('chk-auto-park');
  const suggestionsSection = document.getElementById('suggestions-section');
  const suggestionsHint = document.getElementById('suggestions-hint');
  const suggestionsList = document.getElementById('suggestions-list');
  const chkDeepClassify = document.getElementById('chk-deep-classify');
  const selSuggestionThreshold = document.getElementById('sel-suggestion-threshold');
  const selSubgroupThreshold = document.getElementById('sel-subgroup-threshold');

  // Rules & Learned tab
  const ruleTestUrl = document.getElementById('rule-test-url');
  const ruleTestTitle = document.getElementById('rule-test-title');
  const ruleTestResult = document.getElementById('rule-test-result');
  const unifiedRuleForm = document.getElementById('unified-rule-form');
  const newRuleType = document.getElementById('new-rule-type');
  const newRulePattern = document.getElementById('new-rule-pattern');
  const newRuleTarget = document.getElementById('new-rule-target');
  const ruleBuilderHelper = document.getElementById('rule-builder-helper');
  const customRulesTypeFilter = document.getElementById('custom-rules-type-filter');
  const customRulesSearch = document.getElementById('custom-rules-search');
  const customRulesList = document.getElementById('custom-rules-list');
  const learnedRulesSearch = document.getElementById('learned-rules-search');
  const resetLearnedWrap = document.getElementById('reset-learned-wrap');
  const learnedEmpty = document.getElementById('learned-empty');
  const learnedList = document.getElementById('learned-list');

  // Categories tab
  const categoriesSearch = document.getElementById('categories-search');
  const addCategoryForm = document.getElementById('add-category-form');
  const newCatName = document.getElementById('new-cat-name');
  const newCatEmoji = document.getElementById('new-cat-emoji');
  const newCatColorChip = document.getElementById('new-cat-color-chip');
  const newCatColor = document.getElementById('new-cat-color');
  const categoriesList = document.getElementById('categories-list');

  // Backup & Shortcuts tab
  const btnExportBackup = document.getElementById('btn-export-backup');
  const btnImportBackup = document.getElementById('btn-import-backup');
  const importBackupFile = document.getElementById('import-backup-file');
  const shortcutsListEl = document.getElementById('shortcuts-list');

  // Local UI state
  let latestState = null;
  let activeTab = 'general';
  let customSearchQuery = '';
  let customTypeFilter = 'all';
  let learnedSearchQuery = '';
  let categorySearchQuery = '';
  let confirmingResetLearned = false;
  let confirmingDeleteCatId = null;

  let toastTimer = null;
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  function normalizeTheme(value) {
    const v = typeof value === 'string' ? value.trim().toLowerCase() : 'auto';
    return VALID_THEMES.includes(v) ? v : 'auto';
  }

  function applyThemeToDom(theme) {
    const normalized = normalizeTheme(theme);
    document.documentElement.setAttribute('data-theme', normalized);
    try {
      localStorage.setItem(THEME_CACHE_KEY, normalized);
    } catch (_err) {
      // Ignore storage access errors in restricted contexts.
    }
    return normalized;
  }

  function syncThemeRadios(theme) {
    const normalized = applyThemeToDom(theme);
    for (const btn of themeButtons) {
      const isSelected = btn.getAttribute('data-theme-value') === normalized;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
      btn.setAttribute('tabindex', isSelected ? '0' : '-1');
    }
    return normalized;
  }

  // Apply cached theme synchronously before storage resolves to prevent flash-of-wrong-theme.
  try {
    const cachedTheme = localStorage.getItem(THEME_CACHE_KEY);
    if (cachedTheme) syncThemeRadios(cachedTheme);
  } catch (_err) {
    // Ignore storage access errors in restricted contexts.
  }

  async function persistThemeFallback(theme) {
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, theme } });
  }

  function setThemePreference(theme) {
    const normalized = syncThemeRadios(theme);
    if (latestState && latestState.settings) {
      latestState = { ...latestState, settings: { ...latestState.settings, theme: normalized } };
    }
    if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      chrome.runtime.sendMessage({ action: 'setTheme', value: normalized }, async (res) => {
        if ((chrome.runtime && chrome.runtime.lastError) || !res || !res.ok) {
          await persistThemeFallback(normalized);
        }
      });
    } else {
      persistThemeFallback(normalized);
    }
    showToast(THEME_LABELS[normalized] || 'Theme updated');
  }

  function capitalize(word) {
    if (!word) return '';
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  function createTargetIndicator(color, isUngrouped) {
    const indicator = document.createElement('span');
    if (isUngrouped) {
      indicator.className = 'ungrouped-chip';
    } else {
      indicator.className = 'color-chip';
      indicator.setAttribute('data-color', color || 'grey');
    }
    indicator.setAttribute('aria-hidden', 'true');
    return indicator;
  }

  function updateTargetIndicator(indicatorEl, targetId, catMap, customColor) {
    if (targetId === UNGROUPED_ID) {
      indicatorEl.className = 'ungrouped-chip';
      indicatorEl.removeAttribute('data-color');
      return;
    }
    indicatorEl.className = 'color-chip';
    if (targetId === CUSTOM_GROUP_SENTINEL) {
      indicatorEl.setAttribute('data-color', customColor || 'grey');
      return;
    }
    const cat = catMap.get(targetId);
    indicatorEl.setAttribute('data-color', (cat && cat.color) || 'grey');
  }

  function buildCategoryOptions(selectEl, categories, selectedId, options) {
    const opts = options || {};
    const includeOther = opts.includeOther !== false;
    const includeUngrouped = Boolean(opts.includeUngrouped);
    const customGroupLabel = opts.customGroupLabel || '';

    selectEl.innerHTML = '';

    if (customGroupLabel) {
      const customOpt = document.createElement('option');
      customOpt.value = CUSTOM_GROUP_SENTINEL;
      customOpt.textContent = `${customGroupLabel} (custom group)`;
      if (selectedId === CUSTOM_GROUP_SENTINEL) customOpt.selected = true;
      selectEl.appendChild(customOpt);
    }

    for (const cat of categories) {
      if (!includeOther && cat.id === 'other') continue;
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = C.formatGroupTitle(cat);
      if (cat.id === selectedId) opt.selected = true;
      selectEl.appendChild(opt);
    }

    if (includeUngrouped) {
      const ungOpt = document.createElement('option');
      ungOpt.value = UNGROUPED_ID;
      ungOpt.textContent = '○ Leave ungrouped';
      if (selectedId === UNGROUPED_ID) ungOpt.selected = true;
      selectEl.appendChild(ungOpt);
    }
  }

  function buildColorOptions(selectEl, selectedColor) {
    selectEl.innerHTML = '';
    for (const color of C.VALID_GROUP_COLORS) {
      const opt = document.createElement('option');
      opt.value = color;
      opt.textContent = capitalize(color);
      if (color === selectedColor) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }

  // ---------------------------------------------------------------------------
  // Accessible 4-Tab Navigation + URL Hash Sync
  // ---------------------------------------------------------------------------

  function parseHashTab() {
    const raw = (window.location.hash || '').replace(/^#/, '').trim().toLowerCase();
    return VALID_TABS.includes(raw) ? raw : 'general';
  }

  function activateTab(tabKey, opts) {
    const key = VALID_TABS.includes(tabKey) ? tabKey : 'general';
    const options = opts || {};
    activeTab = key;

    for (const btn of tabButtons) {
      const isSelected = btn.getAttribute('data-tab') === key;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
      btn.setAttribute('tabindex', isSelected ? '0' : '-1');
      if (isSelected && options.focusTab) {
        btn.focus();
      }
    }

    for (const [panelKey, panelEl] of tabPanels.entries()) {
      if (panelEl) panelEl.hidden = panelKey !== key;
    }

    if (options.updateHash !== false) {
      const nextHash = `#${key}`;
      if (window.location.hash !== nextHash) {
        try {
          history.replaceState(null, '', nextHash);
        } catch (_err) {
          window.location.hash = nextHash;
        }
      }
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activateTab(btn.getAttribute('data-tab'), { updateHash: true, focusTab: false });
    });
  });

  if (tabListEl) {
    tabListEl.addEventListener('keydown', (e) => {
      const currentIdx = VALID_TABS.indexOf(activeTab);
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (currentIdx + 1) % VALID_TABS.length;
        activateTab(VALID_TABS[nextIdx], { updateHash: true, focusTab: true });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (currentIdx - 1 + VALID_TABS.length) % VALID_TABS.length;
        activateTab(VALID_TABS[prevIdx], { updateHash: true, focusTab: true });
      } else if (e.key === 'Home') {
        e.preventDefault();
        activateTab(VALID_TABS[0], { updateHash: true, focusTab: true });
      } else if (e.key === 'End') {
        e.preventDefault();
        activateTab(VALID_TABS[VALID_TABS.length - 1], { updateHash: true, focusTab: true });
      }
    });
  }

  window.addEventListener('hashchange', () => {
    activateTab(parseHashTab(), { updateHash: false, focusTab: false });
  });

  // ---------------------------------------------------------------------------
  // Tab 1: General (Preferences, Suggestions, Advanced Disclosure)
  // ---------------------------------------------------------------------------

  function syncPreferencesSwitches(settings) {
    syncThemeRadios(settings.theme);
    chkCollapseOptions.setAttribute('aria-checked', String(Boolean(settings.collapseInactiveGroups)));
    selParkThreshold.value = String(typeof settings.parkThresholdMinutes === 'number' ? settings.parkThresholdMinutes : 0);
    selSuggestionThreshold.value = String(typeof settings.suggestionThreshold === 'number' ? settings.suggestionThreshold : 3);
    selSubgroupThreshold.value = String(typeof settings.smartSubgroupThreshold === 'number' ? settings.smartSubgroupThreshold : 4);
    chkAutoTidy.setAttribute('aria-checked', String(Boolean(settings.autoTidyEnabled)));
    chkAutoPark.setAttribute('aria-checked', String(Boolean(settings.autoParkEnabled)));

    if (!chrome.permissions || typeof chrome.permissions.contains !== 'function') {
      chkDeepClassify.setAttribute('aria-checked', String(Boolean(settings.deepClassifyEnabled)));
      return;
    }
    chrome.permissions.contains(DEEP_CLASSIFY_PERMISSIONS, (granted) => {
      chkDeepClassify.setAttribute('aria-checked', String(Boolean(granted && settings.deepClassifyEnabled)));
    });
  }

  function renderSuggestions(state) {
    const suggestions = S.getSuggestions(state);
    const threshold = state.settings && typeof state.settings.suggestionThreshold === 'number'
      ? state.settings.suggestionThreshold
      : S.SUGGESTION_THRESHOLD;

    if (suggestionsHint) {
      suggestionsHint.textContent = `Domains seen in ${threshold} or more tidy sessions without a matching category.`;
    }

    if (tabSuggestionsCount) {
      tabSuggestionsCount.textContent = String(suggestions.length);
      tabSuggestionsCount.hidden = suggestions.length === 0;
    }

    suggestionsList.innerHTML = '';
    if (suggestions.length === 0) {
      suggestionsSection.hidden = true;
      return;
    }

    suggestionsSection.hidden = false;
    for (const item of suggestions) {
      const row = document.createElement('div');
      row.className = 'suggestion-row';

      const copy = document.createElement('div');
      copy.className = 'setting-copy';

      const dom = document.createElement('div');
      dom.className = 'setting-title';
      dom.textContent = item.domain;

      const sub = document.createElement('div');
      sub.className = 'setting-desc num';
      sub.textContent = `Seen in ${item.count} tidy session${item.count === 1 ? '' : 's'} — choose a category`;

      copy.appendChild(dom);
      copy.appendChild(sub);

      const controls = document.createElement('div');
      controls.className = 'rule-actions';

      const select = document.createElement('select');
      select.className = 'input input-sm';
      select.setAttribute('aria-label', `Category for ${item.domain}`);
      buildCategoryOptions(select, state.categories, null, { includeOther: false, includeUngrouped: false });

      const acceptBtn = document.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.className = 'btn btn-accept btn-small';
      acceptBtn.textContent = 'Accept';
      acceptBtn.addEventListener('click', async () => {
        if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
          chrome.runtime.sendMessage(
            { action: 'acceptSuggestion', domain: item.domain, categoryId: select.value },
            async (res) => {
              if (chrome.runtime.lastError || !res || !res.ok) {
                await S.assignStranger(item.domain, select.value);
                showToast(`Rule added for ${item.domain}`);
              } else {
                showToast(res.message || `Rule added for ${item.domain}`);
              }
              await renderAll();
            }
          );
        } else {
          await S.assignStranger(item.domain, select.value);
          showToast(`Rule added for ${item.domain}`);
          await renderAll();
        }
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'btn btn-small';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', async () => {
        await S.dismissStranger(item.domain);
        showToast(`Dismissed ${item.domain}`);
        await renderAll();
      });

      controls.appendChild(select);
      controls.appendChild(acceptBtn);
      controls.appendChild(dismissBtn);

      row.appendChild(copy);
      row.appendChild(controls);
      suggestionsList.appendChild(row);
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 2: Rules & Learned (Rule Tester, Unified Custom Rules, Learned Rules)
  // ---------------------------------------------------------------------------

  function updateRuleBuilderHelper() {
    const type = newRuleType.value;
    if (type === 'domain') {
      newRulePattern.placeholder = 'e.g. intranet.company.com';
      ruleBuilderHelper.innerHTML = 'Domain rules match hostnames only (e.g. <code>intranet.company.com</code>) — choose <strong>URL path</strong> for paths or query parameters.';
    } else if (type === 'path') {
      newRulePattern.placeholder = 'e.g. /Recordings/';
      ruleBuilderHelper.innerHTML = 'URL path rules match anywhere in the path or query string (e.g. <code>/Recordings/</code> or <code>?team=core</code>).';
    } else {
      newRulePattern.placeholder = 'e.g. Contoso Intranet';
      ruleBuilderHelper.innerHTML = 'Title rules match any case-insensitive text in the tab\'s page title (e.g. <code>Contoso Intranet</code>).';
    }
  }

  function renderRuleTester() {
    const urlVal = (ruleTestUrl.value || '').trim();
    const titleVal = (ruleTestTitle.value || '').trim();
    if (!urlVal && !titleVal) {
      ruleTestResult.textContent = 'Enter a URL or title above to preview which group and rule matches it.';
      return;
    }
    const info = C.explainTabClassification(urlVal || 'https://example.invalid/', titleVal, latestState);
    if (!info) {
      ruleTestResult.textContent = 'Enter a valid URL or title.';
      return;
    }
    ruleTestResult.innerHTML = '';
    const indicator = createTargetIndicator(info.color, info.categoryId === UNGROUPED_ID);
    const groupSpan = document.createElement('span');
    groupSpan.className = 'rule-test-group';
    groupSpan.textContent = info.groupTitle;
    const reasonSpan = document.createElement('span');
    reasonSpan.textContent = `— matched via ${info.reason}`;
    ruleTestResult.appendChild(indicator);
    ruleTestResult.appendChild(groupSpan);
    ruleTestResult.appendChild(reasonSpan);
  }

  function renderCustomRules(state) {
    customRulesList.innerHTML = '';
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    const allRules = (state.customRules || []).slice().sort((a, b) => {
      const oa = RULE_TYPE_ORDER[a.type] ?? 9;
      const ob = RULE_TYPE_ORDER[b.type] ?? 9;
      return oa - ob;
    });

    const query = customSearchQuery.trim().toLowerCase();
    const filtered = allRules.filter((rule) => {
      if (customTypeFilter !== 'all' && rule.type !== customTypeFilter) return false;
      if (!query) return true;
      const typeLabel = (RULE_TYPE_LABELS[rule.type] || rule.type || '').toLowerCase();
      const targetLabel = rule.categoryId === UNGROUPED_ID
        ? 'leave ungrouped'
        : ((catMap.get(rule.categoryId) && catMap.get(rule.categoryId).name) || '').toLowerCase();
      return (
        String(rule.pattern || '').toLowerCase().includes(query) ||
        typeLabel.includes(query) ||
        targetLabel.includes(query)
      );
    });

    if (filtered.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'rule-list-empty';
      empty.textContent = allRules.length === 0
        ? 'No custom rules yet. Add one above to override learned and built-in grouping.'
        : 'No custom rules match your current filter.';
      customRulesList.appendChild(empty);
      return;
    }

    for (const rule of filtered) {
      const li = document.createElement('li');
      li.className = 'rule-item';

      const main = document.createElement('div');
      main.className = 'rule-main';

      const typeBadge = document.createElement('span');
      typeBadge.className = 'type-badge';
      typeBadge.setAttribute('data-type', rule.type || 'domain');
      typeBadge.textContent = RULE_TYPE_LABELS[rule.type] || capitalize(rule.type);

      const patternInput = document.createElement('input');
      patternInput.type = 'text';
      patternInput.className = 'input input-sm rule-pattern-input';
      patternInput.value = rule.pattern;
      patternInput.title = 'Edit match pattern';
      patternInput.setAttribute('aria-label', `${typeBadge.textContent} pattern ${rule.pattern}`);
      patternInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          patternInput.blur();
        } else if (e.key === 'Escape') {
          patternInput.value = rule.pattern;
          patternInput.blur();
        }
      });
      patternInput.addEventListener('change', async () => {
        const nextVal = patternInput.value.trim();
        if (!nextVal) {
          patternInput.value = rule.pattern;
          return;
        }
        if (nextVal === rule.pattern) return;
        await S.updateCustomRule(rule.id, { pattern: nextVal });
        rule.pattern = nextVal;
        latestState = await S.loadState();
        renderRuleTester();
        showToast('Custom rule updated');
      });

      const arrow = document.createElement('span');
      arrow.className = 'rule-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';

      const targetWrap = document.createElement('div');
      targetWrap.className = 'rule-target-wrap';

      const isUngrouped = rule.categoryId === UNGROUPED_ID;
      const fallbackCat = isUngrouped
        ? UNGROUPED_ID
        : (catMap.has(rule.categoryId) ? rule.categoryId : 'other');
      const targetCat = isUngrouped ? null : catMap.get(fallbackCat);
      const chip = createTargetIndicator(targetCat && targetCat.color, isUngrouped);

      const catSelect = document.createElement('select');
      catSelect.className = 'input input-sm rule-target-select';
      catSelect.setAttribute('aria-label', `Target category for ${rule.pattern}`);
      buildCategoryOptions(catSelect, state.categories, fallbackCat, {
        includeOther: true,
        includeUngrouped: true
      });
      catSelect.addEventListener('change', async () => {
        await S.updateCustomRule(rule.id, { categoryId: catSelect.value });
        updateTargetIndicator(chip, catSelect.value, catMap);
        latestState = await S.loadState();
        renderCategories(latestState);
        renderRuleTester();
        showToast('Custom rule updated');
      });

      targetWrap.appendChild(chip);
      targetWrap.appendChild(catSelect);

      main.appendChild(typeBadge);
      main.appendChild(patternInput);
      main.appendChild(arrow);
      main.appendChild(targetWrap);

      const actions = document.createElement('div');
      actions.className = 'rule-actions';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', async () => {
        await S.deleteCustomRule(rule.id);
        showToast('Custom rule removed');
        await renderAll();
      });

      actions.appendChild(delBtn);
      li.appendChild(main);
      li.appendChild(actions);
      customRulesList.appendChild(li);
    }
  }

  function renderResetLearnedControls(state) {
    const learnedCount = Object.keys(state.learnedRules || {}).length;
    const strangerCount = Object.keys(state.strangerCounts || {}).length;
    const hasAnything = learnedCount > 0 || strangerCount > 0;

    if (!hasAnything) {
      confirmingResetLearned = false;
    }

    resetLearnedWrap.innerHTML = '';
    if (confirmingResetLearned) {
      const box = document.createElement('div');
      box.className = 'inline-confirm';
      box.setAttribute('role', 'alert');

      const label = document.createElement('span');
      label.textContent = learnedCount > 0
        ? `Confirm reset (${learnedCount} learned rule${learnedCount === 1 ? '' : 's'})?`
        : 'Confirm reset learned data?';

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'btn btn-danger btn-small';
      confirmBtn.textContent = 'Confirm reset';
      confirmBtn.addEventListener('click', async () => {
        confirmingResetLearned = false;
        await S.resetLearned();
        showToast('Cleared all learned corrections');
        await renderAll();
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-small';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        confirmingResetLearned = false;
        renderResetLearnedControls(latestState || state);
        const resetBtn = document.getElementById('btn-reset-learned');
        if (resetBtn) resetBtn.focus();
      });

      box.appendChild(label);
      box.appendChild(confirmBtn);
      box.appendChild(cancelBtn);
      resetLearnedWrap.appendChild(box);
    } else {
      const resetBtn = document.createElement('button');
      resetBtn.id = 'btn-reset-learned';
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-danger btn-small';
      resetBtn.textContent = 'Reset all learned';
      resetBtn.disabled = !hasAnything;
      resetBtn.addEventListener('click', () => {
        confirmingResetLearned = true;
        renderResetLearnedControls(latestState || state);
      });
      resetLearnedWrap.appendChild(resetBtn);
    }
  }

  function renderLearnedRules(state) {
    renderResetLearnedControls(state);
    learnedList.innerHTML = '';

    const entries = Object.values(state.learnedRules || {}).sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    );
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    if (entries.length === 0) {
      learnedEmpty.hidden = false;
      learnedList.hidden = true;
      return;
    }

    learnedEmpty.hidden = true;
    learnedList.hidden = false;

    const query = learnedSearchQuery.trim().toLowerCase();
    const filtered = entries.filter((entry) => {
      if (!query) return true;
      const targetName = entry.categoryId === UNGROUPED_ID
        ? 'leave ungrouped'
        : (entry.customGroupTitle || (catMap.get(entry.categoryId) && catMap.get(entry.categoryId).name) || '');
      return (
        String(entry.domain || '').toLowerCase().includes(query) ||
        targetName.toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'rule-list-empty';
      empty.textContent = 'No learned rules match your filter.';
      learnedList.appendChild(empty);
      return;
    }

    for (const entry of filtered) {
      const li = document.createElement('li');
      li.className = 'rule-item';

      const main = document.createElement('div');
      main.className = 'rule-main';

      const domSpan = document.createElement('span');
      domSpan.className = 'rule-pattern';
      domSpan.textContent = entry.domain;

      const arrow = document.createElement('span');
      arrow.className = 'rule-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';

      const targetWrap = document.createElement('div');
      targetWrap.className = 'rule-target-wrap';

      const isUngrouped = entry.categoryId === UNGROUPED_ID;
      const hasCustomGroup = Boolean(entry.customGroupTitle && !isUngrouped);
      const selectedTarget = isUngrouped
        ? UNGROUPED_ID
        : (hasCustomGroup ? CUSTOM_GROUP_SENTINEL : (catMap.has(entry.categoryId) ? entry.categoryId : 'other'));
      const targetCat = !isUngrouped && !hasCustomGroup ? catMap.get(selectedTarget) : null;
      const initialColor = hasCustomGroup ? (entry.customGroupColor || 'grey') : (targetCat && targetCat.color);
      const chip = createTargetIndicator(initialColor, isUngrouped);

      const targetSelect = document.createElement('select');
      targetSelect.className = 'input input-sm rule-target-select';
      targetSelect.setAttribute('aria-label', `Target category for ${entry.domain}`);
      buildCategoryOptions(targetSelect, state.categories, selectedTarget, {
        includeOther: true,
        includeUngrouped: true,
        customGroupLabel: hasCustomGroup ? entry.customGroupTitle : ''
      });
      targetSelect.addEventListener('change', async () => {
        const nextCategoryId = targetSelect.value;
        if (nextCategoryId === CUSTOM_GROUP_SENTINEL) return;
        if (typeof S.updateLearnedRule === 'function') {
          await S.updateLearnedRule(entry.domain, { categoryId: nextCategoryId });
        } else {
          await S.setLearnedRule(entry.domain, { categoryId: nextCategoryId });
        }
        updateTargetIndicator(chip, nextCategoryId, catMap);
        showToast(`Updated learned rule for ${entry.domain}`);
        await renderAll();
      });

      targetWrap.appendChild(chip);
      targetWrap.appendChild(targetSelect);

      main.appendChild(domSpan);
      main.appendChild(arrow);
      main.appendChild(targetWrap);

      const actions = document.createElement('div');
      actions.className = 'rule-actions';

      const promoteBtn = document.createElement('button');
      promoteBtn.type = 'button';
      promoteBtn.className = 'btn btn-small';
      promoteBtn.textContent = 'Promote';
      promoteBtn.title = 'Promote to a higher-priority Custom domain rule';
      promoteBtn.addEventListener('click', async () => {
        if (typeof S.promoteLearnedRuleToCustom === 'function') {
          await S.promoteLearnedRuleToCustom(entry.domain);
        } else {
          const catId = entry.categoryId === UNGROUPED_ID || catMap.has(entry.categoryId) ? entry.categoryId : 'other';
          await S.addCustomRule({ type: 'domain', pattern: entry.domain, categoryId: catId });
          await S.deleteLearnedRule(entry.domain);
        }
        showToast(`Promoted ${entry.domain} to Custom rule`);
        await renderAll();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', async () => {
        await S.deleteLearnedRule(entry.domain);
        showToast(`Removed ${entry.domain}`);
        await renderAll();
      });

      actions.appendChild(promoteBtn);
      actions.appendChild(delBtn);

      li.appendChild(main);
      li.appendChild(actions);
      learnedList.appendChild(li);
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 3: Categories (Search, Inline Custom Rename, Safe Delete)
  // ---------------------------------------------------------------------------

  function countAttachedRules(state, categoryId) {
    const customCount = (state.customRules || []).filter((r) => r.categoryId === categoryId).length;
    const learnedCount = Object.values(state.learnedRules || {}).filter((r) => r.categoryId === categoryId).length;
    return { customCount, learnedCount, total: customCount + learnedCount };
  }

  function renderCategories(state) {
    categoriesList.innerHTML = '';
    const query = categorySearchQuery.trim().toLowerCase();
    const filtered = (state.categories || []).filter((cat) => {
      if (!query) return true;
      return (
        cat.name.toLowerCase().includes(query) ||
        String(cat.emoji || '').toLowerCase().includes(query) ||
        String(cat.color || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'categories-empty';
      empty.textContent = 'No categories match your search.';
      categoriesList.appendChild(empty);
      return;
    }

    for (const cat of filtered) {
      const row = document.createElement('div');
      row.className = 'category-row';

      const mainRow = document.createElement('div');
      mainRow.className = 'category-row-main';

      const chip = document.createElement('span');
      chip.className = 'color-chip';
      chip.setAttribute('data-color', cat.color || 'grey');
      chip.setAttribute('aria-hidden', 'true');

      const emojiInput = document.createElement('input');
      emojiInput.type = 'text';
      emojiInput.className = 'input input-sm emoji-input';
      emojiInput.value = cat.emoji;
      emojiInput.maxLength = 8;
      emojiInput.setAttribute('aria-label', `Emoji for ${cat.name}`);
      emojiInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          emojiInput.blur();
        } else if (e.key === 'Escape') {
          emojiInput.value = cat.emoji;
          emojiInput.blur();
        }
      });
      emojiInput.addEventListener('change', async () => {
        const val = emojiInput.value.trim();
        if (!val) {
          emojiInput.value = cat.emoji;
          return;
        }
        if (val === cat.emoji) return;
        await S.updateCategory(cat.id, { emoji: val });
        showToast(`Updated ${cat.name}`);
        await renderAll();
      });

      let nameEl;
      if (cat.builtin) {
        nameEl = document.createElement('span');
        nameEl.className = 'cat-name';
        nameEl.textContent = cat.name;
        nameEl.title = cat.name;
      } else {
        nameEl = document.createElement('input');
        nameEl.type = 'text';
        nameEl.className = 'input input-sm cat-name-inline';
        nameEl.value = cat.name;
        nameEl.title = 'Rename custom category';
        nameEl.setAttribute('aria-label', `Name for custom category ${cat.name}`);
        nameEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            nameEl.blur();
          } else if (e.key === 'Escape') {
            nameEl.value = cat.name;
            nameEl.blur();
          }
        });
        nameEl.addEventListener('change', async () => {
          const nextName = nameEl.value.trim();
          if (!nextName) {
            nameEl.value = cat.name;
            return;
          }
          if (nextName === cat.name) return;
          await S.updateCategory(cat.id, { name: nextName });
          showToast(`Renamed to ${nextName}`);
          await renderAll();
        });
      }

      const colorSelect = document.createElement('select');
      colorSelect.className = 'input input-sm color-select';
      colorSelect.setAttribute('aria-label', `Colour for ${cat.name}`);
      buildColorOptions(colorSelect, cat.color);
      colorSelect.addEventListener('change', async () => {
        await S.updateCategory(cat.id, { color: colorSelect.value });
        chip.setAttribute('data-color', colorSelect.value);
        latestState = await S.loadState();
        renderCustomRules(latestState);
        renderLearnedRules(latestState);
        renderRuleTester();
        showToast(`Updated ${cat.name}`);
      });

      mainRow.appendChild(chip);
      mainRow.appendChild(emojiInput);
      mainRow.appendChild(nameEl);
      mainRow.appendChild(colorSelect);

      const attached = cat.builtin ? { customCount: 0, learnedCount: 0, total: 0 } : countAttachedRules(state, cat.id);

      if (!cat.builtin) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-small btn-icon-danger';
        delBtn.textContent = '×';
        delBtn.title = `Remove ${cat.name}`;
        delBtn.setAttribute('aria-label', `Remove category ${cat.name}`);
        delBtn.addEventListener('click', async () => {
          if (attached.total > 0) {
            confirmingDeleteCatId = cat.id;
            renderCategories(latestState || state);
            return;
          }
          confirmingDeleteCatId = null;
          await S.deleteCategory(cat.id);
          showToast(`Removed ${cat.name}`);
          await renderAll();
        });
        mainRow.appendChild(delBtn);
      }

      row.appendChild(mainRow);

      if (!cat.builtin && confirmingDeleteCatId === cat.id && attached.total > 0) {
        const confirmBar = document.createElement('div');
        confirmBar.className = 'category-confirm';
        confirmBar.setAttribute('role', 'alert');

        const parts = [];
        if (attached.customCount) parts.push(`${attached.customCount} custom`);
        if (attached.learnedCount) parts.push(`${attached.learnedCount} learned`);
        const detail = parts.length > 0 ? ` (${parts.join(' & ')})` : '';

        const msg = document.createElement('span');
        msg.textContent = `Delete & remove ${attached.total} rule${attached.total === 1 ? '' : 's'}${detail}?`;

        const confirmActions = document.createElement('div');
        confirmActions.className = 'category-confirm-actions';

        const yesBtn = document.createElement('button');
        yesBtn.type = 'button';
        yesBtn.className = 'btn btn-danger btn-small';
        yesBtn.textContent = 'Delete';
        yesBtn.addEventListener('click', async () => {
          confirmingDeleteCatId = null;
          await S.deleteCategory(cat.id);
          showToast(`Removed ${cat.name} and ${attached.total} rule${attached.total === 1 ? '' : 's'}`);
          await renderAll();
        });

        const noBtn = document.createElement('button');
        noBtn.type = 'button';
        noBtn.className = 'btn btn-small';
        noBtn.textContent = 'Cancel';
        noBtn.addEventListener('click', () => {
          confirmingDeleteCatId = null;
          renderCategories(latestState || state);
        });

        confirmActions.appendChild(yesBtn);
        confirmActions.appendChild(noBtn);
        confirmBar.appendChild(msg);
        confirmBar.appendChild(confirmActions);
        row.appendChild(confirmBar);
      }

      categoriesList.appendChild(row);
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 4: Backup & Shortcuts
  // ---------------------------------------------------------------------------

  function renderShortcuts() {
    shortcutsListEl.innerHTML = '';

    function renderRows(commands) {
      shortcutsListEl.innerHTML = '';
      for (const cmd of commands) {
        if (!cmd.name || cmd.name === '_execute_action') continue;
        const row = document.createElement('div');
        row.className = 'setting-row';

        const copy = document.createElement('div');
        copy.className = 'setting-copy';

        const title = document.createElement('div');
        title.className = 'setting-title';
        title.textContent = cmd.description || cmd.name;

        const sub = document.createElement('div');
        sub.className = 'setting-desc';
        sub.textContent = cmd.name;

        copy.appendChild(title);
        copy.appendChild(sub);

        const kbd = document.createElement('span');
        kbd.className = cmd.shortcut ? 'kbd-badge num' : 'value-badge';
        kbd.textContent = cmd.shortcut || 'Not bound';

        row.appendChild(copy);
        row.appendChild(kbd);
        shortcutsListEl.appendChild(row);
      }
    }

    if (chrome.commands && typeof chrome.commands.getAll === 'function') {
      chrome.commands.getAll((commands) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          renderRows(DEFAULT_SHORTCUT_FALLBACK);
          return;
        }
        const filtered = (commands || []).filter((c) => c.name !== '_execute_action');
        renderRows(filtered.length > 0 ? filtered : DEFAULT_SHORTCUT_FALLBACK);
      });
    } else {
      renderRows(DEFAULT_SHORTCUT_FALLBACK);
    }
  }

  // ---------------------------------------------------------------------------
  // Master Render
  // ---------------------------------------------------------------------------

  async function renderAll() {
    const state = await S.loadState();
    latestState = state;

    const totalRules = (state.customRules || []).length + Object.keys(state.learnedRules || {}).length;
    if (tabRulesCount) tabRulesCount.textContent = String(totalRules);
    if (tabCategoriesCount) tabCategoriesCount.textContent = String((state.categories || []).length);

    const prevTarget = newRuleTarget.value;
    const defaultTarget = state.categories[0] ? state.categories[0].id : 'other';
    const hasPrev = prevTarget === UNGROUPED_ID || state.categories.some((c) => c.id === prevTarget);
    buildCategoryOptions(newRuleTarget, state.categories, hasPrev ? prevTarget : defaultTarget, {
      includeOther: true,
      includeUngrouped: true
    });

    syncPreferencesSwitches(state.settings);
    renderSuggestions(state);
    renderCustomRules(state);
    renderLearnedRules(state);
    renderCategories(state);
    renderRuleTester();
    renderShortcuts();
  }

  // ---------------------------------------------------------------------------
  // Event Listeners
  // ---------------------------------------------------------------------------

  // General preferences
  themeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.getAttribute('data-theme-value');
      if (val) setThemePreference(val);
    });
  });

  if (themeSegmented) {
    themeSegmented.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const currentIdx = themeButtons.indexOf(activeEl);
      if (currentIdx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (currentIdx + 1) % themeButtons.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (currentIdx - 1 + themeButtons.length) % themeButtons.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = themeButtons.length - 1;
      }
      if (nextIdx !== -1) {
        e.preventDefault();
        const nextBtn = themeButtons[nextIdx];
        nextBtn.focus();
        setThemePreference(nextBtn.getAttribute('data-theme-value'));
      }
    });
  }

  if (chrome.storage && chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes || !changes.settings || !changes.settings.newValue) return;
      const nextSettings = changes.settings.newValue;
      if (latestState && latestState.settings) {
        latestState = { ...latestState, settings: { ...latestState.settings, ...nextSettings } };
      }
      if (typeof nextSettings.theme === 'string') {
        syncThemeRadios(nextSettings.theme);
      }
      if (typeof nextSettings.collapseInactiveGroups === 'boolean') {
        chkCollapseOptions.setAttribute('aria-checked', String(nextSettings.collapseInactiveGroups));
      }
    });
  }

  chkCollapseOptions.addEventListener('click', async () => {
    const nextVal = chkCollapseOptions.getAttribute('aria-checked') !== 'true';
    chkCollapseOptions.setAttribute('aria-checked', String(nextVal));
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, collapseInactiveGroups: nextVal } });
    showToast(nextVal ? 'Auto-collapse enabled' : 'Auto-collapse disabled');
  });

  chkAutoTidy.addEventListener('click', async () => {
    const nextVal = chkAutoTidy.getAttribute('aria-checked') !== 'true';
    chkAutoTidy.setAttribute('aria-checked', String(nextVal));
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, autoTidyEnabled: nextVal } });
    showToast(nextVal ? 'Auto-tidy new tabs enabled' : 'Auto-tidy new tabs disabled');
  });

  selParkThreshold.addEventListener('change', async () => {
    const val = Number(selParkThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, parkThresholdMinutes: val } });
    showToast(
      val === 0
        ? 'Park threshold set to Immediate'
        : `Park threshold set to ${selParkThreshold.options[selParkThreshold.selectedIndex].text}`
    );
  });

  chkAutoPark.addEventListener('click', async () => {
    const nextVal = chkAutoPark.getAttribute('aria-checked') !== 'true';
    chkAutoPark.setAttribute('aria-checked', String(nextVal));
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, autoParkEnabled: nextVal } });
    if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      chrome.runtime.sendMessage({ action: 'syncAlarms' });
    }
    showToast(nextVal ? 'Scheduled Auto-Park enabled' : 'Scheduled Auto-Park disabled');
  });

  // Request optional host permissions synchronously inside the click handler to preserve user gesture.
  chkDeepClassify.addEventListener('click', () => {
    const wantsEnable = chkDeepClassify.getAttribute('aria-checked') !== 'true';

    if (wantsEnable) {
      if (!chrome.permissions || typeof chrome.permissions.request !== 'function') {
        chkDeepClassify.setAttribute('aria-checked', 'true');
        S.loadState().then((st) =>
          S.saveState({ settings: { ...st.settings, deepClassifyEnabled: true } })
        );
        showToast('Deep Classify enabled');
        return;
      }

      chrome.permissions.request(DEEP_CLASSIFY_PERMISSIONS, (granted) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          chkDeepClassify.setAttribute('aria-checked', 'false');
          showToast('Permission request failed');
          return;
        }
        chkDeepClassify.setAttribute('aria-checked', String(Boolean(granted)));
        S.loadState().then((st) =>
          S.saveState({ settings: { ...st.settings, deepClassifyEnabled: Boolean(granted) } })
        );
        showToast(granted ? 'Deep Classify enabled' : 'Permission not granted');
      });
    } else {
      if (chrome.permissions && typeof chrome.permissions.remove === 'function') {
        chrome.permissions.remove(DEEP_CLASSIFY_PERMISSIONS, () => {
          chkDeepClassify.setAttribute('aria-checked', 'false');
          S.loadState().then((st) =>
            S.saveState({ settings: { ...st.settings, deepClassifyEnabled: false } })
          );
          showToast('Deep Classify disabled');
        });
      } else {
        chkDeepClassify.setAttribute('aria-checked', 'false');
        S.loadState().then((st) =>
          S.saveState({ settings: { ...st.settings, deepClassifyEnabled: false } })
        );
        showToast('Deep Classify disabled');
      }
    }
  });

  selSuggestionThreshold.addEventListener('change', async () => {
    const val = Number(selSuggestionThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, suggestionThreshold: val } });
    showToast(
      val === 0
        ? 'Suggestions turned off'
        : `Suggestion sensitivity: ${selSuggestionThreshold.options[selSuggestionThreshold.selectedIndex].text}`
    );
    await renderAll();
  });

  selSubgroupThreshold.addEventListener('change', async () => {
    const val = Number(selSubgroupThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, smartSubgroupThreshold: val } });
    showToast(
      val === 0
        ? 'Smart sub-groups turned off'
        : `Smart sub-group threshold: ${selSubgroupThreshold.options[selSubgroupThreshold.selectedIndex].text}`
    );
  });

  // Rules & Learned events
  ruleTestUrl.addEventListener('input', renderRuleTester);
  ruleTestTitle.addEventListener('input', renderRuleTester);

  newRuleType.addEventListener('change', updateRuleBuilderHelper);

  unifiedRuleForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pattern = newRulePattern.value.trim();
    if (!pattern) return;
    await S.addCustomRule({
      type: newRuleType.value,
      pattern,
      categoryId: newRuleTarget.value
    });
    newRulePattern.value = '';
    showToast('Custom rule added');
    await renderAll();
  });

  customRulesTypeFilter.addEventListener('change', () => {
    customTypeFilter = customRulesTypeFilter.value;
    if (latestState) renderCustomRules(latestState);
  });

  customRulesSearch.addEventListener('input', () => {
    customSearchQuery = customRulesSearch.value;
    if (latestState) renderCustomRules(latestState);
  });

  learnedRulesSearch.addEventListener('input', () => {
    learnedSearchQuery = learnedRulesSearch.value;
    if (latestState) renderLearnedRules(latestState);
  });

  // Categories events
  categoriesSearch.addEventListener('input', () => {
    categorySearchQuery = categoriesSearch.value;
    confirmingDeleteCatId = null;
    if (latestState) renderCategories(latestState);
  });

  newCatName.addEventListener('input', () => {
    if (!newCatEmoji.dataset.userEdited) {
      const suggested = C.autoPickEmoji(newCatName.value, '');
      newCatEmoji.placeholder = newCatName.value.trim() ? suggested : 'Emoji';
    }
  });

  newCatEmoji.addEventListener('input', () => {
    newCatEmoji.dataset.userEdited = newCatEmoji.value.trim() ? '1' : '';
  });

  newCatColor.addEventListener('change', () => {
    if (newCatColorChip) {
      newCatColorChip.setAttribute('data-color', newCatColor.value);
    }
  });

  addCategoryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = newCatName.value.trim();
    if (!name) return;
    await S.addCategory(name, newCatEmoji.value.trim(), newCatColor.value);
    newCatName.value = '';
    newCatEmoji.value = '';
    newCatEmoji.placeholder = 'Emoji';
    delete newCatEmoji.dataset.userEdited;
    showToast(`Added category ${name}`);
    await renderAll();
  });

  // Backup events
  btnExportBackup.addEventListener('click', async () => {
    const data = await S.exportBackupFromStorage();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tabtidy-backup-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup JSON exported');
  });

  btnImportBackup.addEventListener('click', () => {
    importBackupFile.click();
  });

  importBackupFile.addEventListener('change', async () => {
    const file = importBackupFile.files && importBackupFile.files[0];
    importBackupFile.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await S.importBackupMerge(payload);
      await renderAll();
      const parts = [];
      if (res.addedCategories) parts.push(`+${res.addedCategories} categories`);
      if (res.addedRules) parts.push(`+${res.addedRules} rules`);
      if (res.addedLearned) parts.push(`+${res.addedLearned} learned`);
      if (res.addedStashed) parts.push(`+${res.addedStashed} stashed`);
      showToast(parts.length > 0 ? `Merged backup (${parts.join(', ')})` : 'Backup merged (settings synced)');
    } catch (_err) {
      showToast('Invalid TabTidy backup JSON file');
    }
  });

  // Bootstrap
  document.addEventListener('DOMContentLoaded', async () => {
    buildColorOptions(newCatColor, 'blue');
    if (newCatColorChip) newCatColorChip.setAttribute('data-color', 'blue');
    updateRuleBuilderHelper();
    activateTab(parseHashTab(), { updateHash: false, focusTab: false });
    await renderAll();
  });
})();
