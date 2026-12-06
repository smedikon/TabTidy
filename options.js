(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const DEEP_CLASSIFY_PERMISSIONS = {
    permissions: ['scripting'],
    origins: ['*://*.sharepoint.com/*', '*://*.office.com/*', '*://*.microsoft.com/*']
  };

  const DEFAULT_SHORTCUT_FALLBACK = [
    { name: 'tidy-tabs', description: 'Tidy open tabs into groups', shortcut: 'Ctrl+Shift+Y / Cmd+Shift+Y' },
    { name: 'close-duplicates', description: 'Close duplicate tabs', shortcut: 'Ctrl+Shift+U / Cmd+Shift+U' },
    { name: 'park-inactive', description: 'Park inactive tabs', shortcut: 'Ctrl+Shift+H / Cmd+Shift+H' },
    { name: 'expand-all', description: 'Expand all tab groups in the current window', shortcut: '' },
    { name: 'collapse-all', description: 'Collapse all tab groups in the current window', shortcut: '' },
    { name: 'ungroup-all', description: 'Ungroup all tabs in the current window', shortcut: '' }
  ];

  const toastEl = document.getElementById('toast');
  const chkCollapseOptions = document.getElementById('chk-collapse-options');
  const chkDeepClassify = document.getElementById('chk-deep-classify');
  const selParkThreshold = document.getElementById('sel-park-threshold');
  const selSuggestionThreshold = document.getElementById('sel-suggestion-threshold');
  const selSubgroupThreshold = document.getElementById('sel-subgroup-threshold');
  const chkAutoTidy = document.getElementById('chk-auto-tidy');
  const chkAutoPark = document.getElementById('chk-auto-park');
  const ruleTestUrl = document.getElementById('rule-test-url');
  const ruleTestTitle = document.getElementById('rule-test-title');
  const ruleTestResult = document.getElementById('rule-test-result');
  let latestState = null;
  const btnExportBackup = document.getElementById('btn-export-backup');
  const btnImportBackup = document.getElementById('btn-import-backup');
  const importBackupFile = document.getElementById('import-backup-file');
  const suggestionsSection = document.getElementById('suggestions-section');
  const suggestionsList = document.getElementById('suggestions-list');
  const categoriesList = document.getElementById('categories-list');
  const addCategoryForm = document.getElementById('add-category-form');
  const newCatName = document.getElementById('new-cat-name');
  const newCatEmoji = document.getElementById('new-cat-emoji');
  const newCatColor = document.getElementById('new-cat-color');
  const learnedList = document.getElementById('learned-list');
  const learnedEmpty = document.getElementById('learned-empty');
  const btnResetLearned = document.getElementById('btn-reset-learned');
  const shortcutsListEl = document.getElementById('shortcuts-list');

  let toastTimer = null;
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2400);
  }

  function buildCategoryOptions(selectEl, categories, selectedId, includeOther) {
    selectEl.innerHTML = '';
    for (const cat of categories) {
      if (!includeOther && cat.id === 'other') continue;
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = C.formatGroupTitle(cat);
      if (cat.id === selectedId) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }

  function buildColorOptions(selectEl, selectedColor) {
    selectEl.innerHTML = '';
    for (const color of C.VALID_GROUP_COLORS) {
      const opt = document.createElement('option');
      opt.value = color;
      opt.textContent = color;
      if (color === selectedColor) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }

  function renderSuggestions(state) {
    const suggestions = S.getSuggestions(state);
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
      sub.textContent = `Seen in ${item.count} tidy sessions — choose a category`;

      copy.appendChild(dom);
      copy.appendChild(sub);

      const controls = document.createElement('div');
      controls.className = 'rule-actions';

      const select = document.createElement('select');
      select.className = 'input';
      select.setAttribute('aria-label', `Category for ${item.domain}`);
      buildCategoryOptions(select, state.categories, null, false);

      const acceptBtn = document.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.className = 'btn btn-accept btn-small';
      acceptBtn.textContent = 'Accept';
      acceptBtn.addEventListener('click', async () => {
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
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'btn btn-small';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', async () => {
        await S.dismissStranger(item.domain);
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

  function renderRuleSection(ruleType, listEl, state) {
    listEl.innerHTML = '';
    const rules = state.customRules.filter((r) => r.type === ruleType);
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    if (rules.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'rule-list-empty';
      empty.textContent = 'No rules of this type yet.';
      listEl.appendChild(empty);
      return;
    }

    for (const rule of rules) {
      const li = document.createElement('li');
      li.className = 'rule-item';

      const main = document.createElement('div');
      main.className = 'rule-main';

      const patternInput = document.createElement('input');
      patternInput.type = 'text';
      patternInput.className = 'input rule-pattern';
      patternInput.value = rule.pattern;
      patternInput.title = 'Edit pattern';
      patternInput.setAttribute('aria-label', `Pattern ${rule.pattern}`);
      patternInput.addEventListener('change', async () => {
        const nextVal = patternInput.value.trim();
        if (!nextVal) {
          patternInput.value = rule.pattern;
          return;
        }
        await S.updateCustomRule(rule.id, { pattern: nextVal });
        showToast('Rule updated');
      });

      const arrow = document.createElement('span');
      arrow.className = 'rule-arrow';
      arrow.textContent = '→';

      const catSelect = document.createElement('select');
      catSelect.className = 'input';
      catSelect.setAttribute('aria-label', `Category for ${rule.pattern}`);
      const fallbackCat = catMap.has(rule.categoryId) ? rule.categoryId : 'other';
      buildCategoryOptions(catSelect, state.categories, fallbackCat, true);
      catSelect.addEventListener('change', async () => {
        await S.updateCustomRule(rule.id, { categoryId: catSelect.value });
        showToast('Rule updated');
      });

      main.appendChild(patternInput);
      main.appendChild(arrow);
      main.appendChild(catSelect);

      const actions = document.createElement('div');
      actions.className = 'rule-actions';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', async () => {
        await S.deleteCustomRule(rule.id);
        showToast('Rule removed');
        await renderAll();
      });

      actions.appendChild(delBtn);
      li.appendChild(main);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
  }

  function renderCategories(state) {
    categoriesList.innerHTML = '';
    for (const cat of state.categories) {
      const row = document.createElement('div');
      row.className = 'category-row';

      const chip = document.createElement('span');
      chip.className = 'color-chip';
      chip.setAttribute('data-color', cat.color || 'grey');

      const emojiInput = document.createElement('input');
      emojiInput.type = 'text';
      emojiInput.className = 'input emoji-input';
      emojiInput.value = cat.emoji;
      emojiInput.maxLength = 8;
      emojiInput.setAttribute('aria-label', `Emoji for ${cat.name}`);
      emojiInput.addEventListener('change', async () => {
        const val = emojiInput.value.trim();
        if (!val) {
          emojiInput.value = cat.emoji;
          return;
        }
        await S.updateCategory(cat.id, { emoji: val });
        showToast(`Updated ${cat.name}`);
        await renderAll();
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'cat-name';
      nameSpan.textContent = cat.name;

      const colorSelect = document.createElement('select');
      colorSelect.className = 'input color-select';
      colorSelect.setAttribute('aria-label', `Colour for ${cat.name}`);
      buildColorOptions(colorSelect, cat.color);
      colorSelect.addEventListener('change', async () => {
        await S.updateCategory(cat.id, { color: colorSelect.value });
        chip.setAttribute('data-color', colorSelect.value);
        showToast(`Updated ${cat.name}`);
      });

      row.appendChild(chip);
      row.appendChild(emojiInput);
      row.appendChild(nameSpan);
      row.appendChild(colorSelect);

      if (!cat.builtin) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-small';
        delBtn.textContent = 'Remove';
        delBtn.addEventListener('click', async () => {
          await S.deleteCategory(cat.id);
          showToast(`Removed ${cat.name}`);
          await renderAll();
        });
        row.appendChild(delBtn);
      }

      categoriesList.appendChild(row);
    }
  }

  function renderLearnedRules(state) {
    learnedList.innerHTML = '';
    const entries = Object.values(state.learnedRules || {}).sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    );
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    learnedEmpty.hidden = entries.length > 0;
    learnedList.hidden = entries.length === 0;
    btnResetLearned.disabled = entries.length === 0 && Object.keys(state.strangerCounts || {}).length === 0;

    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'rule-item';

      const main = document.createElement('div');
      main.className = 'rule-main';

      const domSpan = document.createElement('span');
      domSpan.className = 'rule-pattern';
      domSpan.textContent = entry.domain;

      const arrow = document.createElement('span');
      arrow.className = 'rule-arrow';
      arrow.textContent = '→';

      const targetWrap = document.createElement('span');
      targetWrap.className = 'rule-target';

      if (entry.categoryId === '__ungrouped__') {
        targetWrap.textContent = 'Leave ungrouped';
      } else if (entry.customGroupTitle) {
        const chip = document.createElement('span');
        chip.className = 'color-chip';
        chip.setAttribute('data-color', entry.customGroupColor || 'grey');
        targetWrap.appendChild(chip);
        targetWrap.append(entry.customGroupTitle);
      } else {
        const cat = catMap.get(entry.categoryId);
        if (cat) {
          const chip = document.createElement('span');
          chip.className = 'color-chip';
          chip.setAttribute('data-color', cat.color || 'grey');
          targetWrap.appendChild(chip);
          targetWrap.append(C.formatGroupTitle(cat));
        } else {
          targetWrap.textContent = entry.categoryId;
        }
      }

      main.appendChild(domSpan);
      main.appendChild(arrow);
      main.appendChild(targetWrap);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', async () => {
        await S.deleteLearnedRule(entry.domain);
        showToast(`Removed ${entry.domain}`);
        await renderAll();
      });

      li.appendChild(main);
      li.appendChild(delBtn);
      learnedList.appendChild(li);
    }
  }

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
    const chip = document.createElement('span');
    chip.className = 'color-chip';
    chip.setAttribute('data-color', info.color || 'grey');
    const txt = document.createElement('span');
    txt.textContent = `${info.groupTitle} — matched via ${info.reason}`;
    ruleTestResult.appendChild(chip);
    ruleTestResult.appendChild(txt);
  }

  function syncPreferencesSwitches(settings) {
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

  async function renderAll() {
    const state = await S.loadState();
    latestState = state;

    document.querySelectorAll('form[data-rule-type]').forEach((form) => {
      const sel = form.querySelector('.category-select');
      buildCategoryOptions(sel, state.categories, sel.value || state.categories[0].id, true);
    });

    renderSuggestions(state);
    renderRuleSection('domain', document.getElementById('rules-domain'), state);
    renderRuleSection('path', document.getElementById('rules-path'), state);
    renderRuleSection('title', document.getElementById('rules-title'), state);
    renderCategories(state);
    renderLearnedRules(state);
    syncPreferencesSwitches(state.settings);
    renderRuleTester();
    renderShortcuts();
  }

  document.querySelectorAll('form[data-rule-type]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ruleType = form.getAttribute('data-rule-type');
      const patternInput = form.querySelector('.pattern-input');
      const catSelect = form.querySelector('.category-select');
      const pattern = patternInput.value.trim();
      if (!pattern) return;
      await S.addCustomRule({
        type: ruleType,
        pattern,
        categoryId: catSelect.value
      });
      patternInput.value = '';
      showToast('Custom rule added');
      await renderAll();
    });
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

  btnResetLearned.addEventListener('click', async () => {
    await S.resetLearned();
    showToast('Cleared all learned corrections');
    await renderAll();
  });

  chkCollapseOptions.addEventListener('click', async () => {
    const nextVal = chkCollapseOptions.getAttribute('aria-checked') !== 'true';
    chkCollapseOptions.setAttribute('aria-checked', String(nextVal));
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, collapseInactiveGroups: nextVal } });
    showToast(nextVal ? 'Auto-collapse enabled' : 'Auto-collapse disabled');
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

  document.addEventListener('DOMContentLoaded', async () => {
    buildColorOptions(newCatColor, 'blue');
    await renderAll();
  });

  selParkThreshold.addEventListener('change', async () => {
    const val = Number(selParkThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, parkThresholdMinutes: val } });
    showToast(val === 0 ? 'Park threshold set to Immediate' : `Park threshold set to ${selParkThreshold.options[selParkThreshold.selectedIndex].text}`);
  });

  selSuggestionThreshold.addEventListener('change', async () => {
    const val = Number(selSuggestionThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, suggestionThreshold: val } });
    showToast(val === 0 ? 'Suggestions turned off' : `Suggestion sensitivity: ${selSuggestionThreshold.options[selSuggestionThreshold.selectedIndex].text}`);
    await renderAll();
  });

  selSubgroupThreshold.addEventListener('change', async () => {
    const val = Number(selSubgroupThreshold.value);
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, smartSubgroupThreshold: val } });
    showToast(val === 0 ? 'Smart sub-groups turned off' : `Smart sub-group threshold: ${selSubgroupThreshold.options[selSubgroupThreshold.selectedIndex].text}`);
  });

  chkAutoTidy.addEventListener('click', async () => {
    const nextVal = chkAutoTidy.getAttribute('aria-checked') !== 'true';
    chkAutoTidy.setAttribute('aria-checked', String(nextVal));
    const st = await S.loadState();
    await S.saveState({ settings: { ...st.settings, autoTidyEnabled: nextVal } });
    showToast(nextVal ? 'Auto-tidy new tabs enabled' : 'Auto-tidy new tabs disabled');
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

  ruleTestUrl.addEventListener('input', renderRuleTester);
  ruleTestTitle.addEventListener('input', renderRuleTester);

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
})();
