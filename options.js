(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const COLOR_HEX = {
    grey: '#5f6368',
    blue: '#1a73e8',
    red: '#d93025',
    yellow: '#f9ab00',
    green: '#1e8e3e',
    pink: '#d01884',
    purple: '#9334e6',
    cyan: '#007b83',
    orange: '#e8710a'
  };

  const DEEP_CLASSIFY_PERMISSIONS = {
    permissions: ['scripting'],
    origins: ['*://*.sharepoint.com/*', '*://*.office.com/*', '*://*.microsoft.com/*']
  };

  const toastEl = document.getElementById('toast');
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
  const chkDeepClassify = document.getElementById('chk-deep-classify');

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

      const label = document.createElement('div');
      label.textContent = `You open ${item.domain} a lot (${item.count} sessions) — which category?`;

      const controls = document.createElement('div');
      controls.className = 'rule-actions';

      const select = document.createElement('select');
      select.className = 'input';
      buildCategoryOptions(select, state.categories, null, false);

      const assignBtn = document.createElement('button');
      assignBtn.type = 'button';
      assignBtn.className = 'btn btn-primary btn-small';
      assignBtn.textContent = 'Assign';
      assignBtn.addEventListener('click', async () => {
        await S.assignStranger(item.domain, select.value);
        showToast(`Rule added for ${item.domain}`);
        await renderAll();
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
      controls.appendChild(assignBtn);
      controls.appendChild(dismissBtn);

      row.appendChild(label);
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
      empty.className = 'empty-note';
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
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        await S.deleteCustomRule(rule.id);
        showToast('Rule deleted');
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

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = COLOR_HEX[cat.color] || COLOR_HEX.grey;

      const emojiInput = document.createElement('input');
      emojiInput.type = 'text';
      emojiInput.className = 'input emoji-input';
      emojiInput.value = cat.emoji;
      emojiInput.maxLength = 8;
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
      buildColorOptions(colorSelect, cat.color);
      colorSelect.addEventListener('change', async () => {
        await S.updateCategory(cat.id, { color: colorSelect.value });
        dot.style.backgroundColor = COLOR_HEX[colorSelect.value] || COLOR_HEX.grey;
        showToast(`Updated ${cat.name}`);
      });

      row.appendChild(dot);
      row.appendChild(emojiInput);
      row.appendChild(nameSpan);
      row.appendChild(colorSelect);

      if (!cat.builtin) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-small';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          await S.deleteCategory(cat.id);
          showToast(`Deleted ${cat.name}`);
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

      const targetSpan = document.createElement('span');
      if (entry.categoryId === '__ungrouped__') {
        targetSpan.textContent = 'Leave ungrouped';
      } else if (entry.customGroupTitle) {
        targetSpan.textContent = entry.customGroupTitle;
      } else {
        const cat = catMap.get(entry.categoryId);
        targetSpan.textContent = cat ? C.formatGroupTitle(cat) : entry.categoryId;
      }

      main.appendChild(domSpan);
      main.appendChild(arrow);
      main.appendChild(targetSpan);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        await S.deleteLearnedRule(entry.domain);
        showToast(`Forgot ${entry.domain}`);
        await renderAll();
      });

      li.appendChild(main);
      li.appendChild(delBtn);
      learnedList.appendChild(li);
    }
  }

  function syncDeepClassifyCheckbox(settings) {
    if (!chrome.permissions || typeof chrome.permissions.contains !== 'function') {
      chkDeepClassify.checked = Boolean(settings.deepClassifyEnabled);
      return;
    }
    chrome.permissions.contains(DEEP_CLASSIFY_PERMISSIONS, (granted) => {
      chkDeepClassify.checked = Boolean(granted && settings.deepClassifyEnabled);
    });
  }

  async function renderAll() {
    const state = await S.loadState();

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
    syncDeepClassifyCheckbox(state.settings);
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
      newCatEmoji.placeholder = newCatName.value.trim() ? suggested : 'Auto';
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
    newCatEmoji.placeholder = 'Auto';
    delete newCatEmoji.dataset.userEdited;
    showToast(`Added category ${name}`);
    await renderAll();
  });

  btnResetLearned.addEventListener('click', async () => {
    await S.resetLearned();
    showToast('Reset everything learned');
    await renderAll();
  });

  // Request optional host permissions synchronously in the change handler to preserve user gesture.
  chkDeepClassify.addEventListener('change', () => {
    const wantsEnable = chkDeepClassify.checked;

    if (wantsEnable) {
      if (!chrome.permissions || typeof chrome.permissions.request !== 'function') {
        S.loadState().then((st) =>
          S.saveState({ settings: { ...st.settings, deepClassifyEnabled: true } })
        );
        showToast('Deep Classify enabled');
        return;
      }

      chrome.permissions.request(DEEP_CLASSIFY_PERMISSIONS, (granted) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          chkDeepClassify.checked = false;
          showToast('Permission request failed');
          return;
        }
        chkDeepClassify.checked = Boolean(granted);
        S.loadState().then((st) =>
          S.saveState({ settings: { ...st.settings, deepClassifyEnabled: Boolean(granted) } })
        );
        showToast(granted ? 'Deep Classify enabled' : 'Permission not granted');
      });
    } else {
      if (chrome.permissions && typeof chrome.permissions.remove === 'function') {
        chrome.permissions.remove(DEEP_CLASSIFY_PERMISSIONS, () => {
          S.loadState().then((st) =>
            S.saveState({ settings: { ...st.settings, deepClassifyEnabled: false } })
          );
          showToast('Deep Classify disabled');
        });
      } else {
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
})();
