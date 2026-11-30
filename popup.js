(function () {
  'use strict';

  const C = globalThis.TabTidyClassifier;
  const S = globalThis.TabTidyStorage;

  const btnTidy = document.getElementById('btn-tidy');
  const btnDuplicates = document.getElementById('btn-duplicates');
  const btnPark = document.getElementById('btn-park');
  const btnExpandAll = document.getElementById('btn-expand-all');
  const btnCollapseAll = document.getElementById('btn-collapse-all');
  const btnUngroupAll = document.getElementById('btn-ungroup-all');
  const chkCollapse = document.getElementById('chk-collapse');
  const linkOptions = document.getElementById('link-options');
  const openOptionsBtn = document.getElementById('open-options-btn');
  const unsupportedBanner = document.getElementById('unsupported-banner');
  const suggestionsSection = document.getElementById('suggestions-section');
  const suggestionsList = document.getElementById('suggestions-list');
  const statusLine = document.getElementById('status-line');

  let currentWindowId = null;

  function setStatus(text, isError) {
    if (!text) {
      statusLine.textContent = '';
      statusLine.classList.remove('visible', 'error');
      return;
    }
    statusLine.textContent = text;
    statusLine.classList.add('visible');
    statusLine.classList.toggle('error', Boolean(isError));
  }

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
      card.className = 'suggestion-card';

      const top = document.createElement('div');
      top.className = 'suggestion-top';

      const prompt = document.createElement('div');
      prompt.className = 'suggestion-prompt';
      prompt.append('You open ');
      const domSpan = document.createElement('span');
      domSpan.className = 'suggestion-domain';
      domSpan.textContent = item.domain;
      prompt.appendChild(domSpan);
      prompt.append(' a lot — which category?');

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'suggestion-dismiss';
      dismissBtn.textContent = '×';
      dismissBtn.title = 'Dismiss suggestion';
      dismissBtn.addEventListener('click', async () => {
        await S.dismissStranger(item.domain);
        await refreshState();
      });

      top.appendChild(prompt);
      top.appendChild(dismissBtn);

      const controls = document.createElement('div');
      controls.className = 'suggestion-controls';

      const select = document.createElement('select');
      select.className = 'suggestion-select';
      for (const cat of assignableCategories) {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = C.formatGroupTitle(cat);
        select.appendChild(opt);
      }

      const assignBtn = document.createElement('button');
      assignBtn.type = 'button';
      assignBtn.className = 'btn-assign';
      assignBtn.textContent = 'Assign';
      assignBtn.addEventListener('click', async () => {
        await S.assignStranger(item.domain, select.value);
        setStatus(`Saved rule: ${item.domain}`, false);
        await refreshState();
      });

      controls.appendChild(select);
      controls.appendChild(assignBtn);

      card.appendChild(top);
      card.appendChild(controls);
      suggestionsList.appendChild(card);
    }
  }

  async function refreshState() {
    const state = await S.loadState();
    const tabGroupsOk = Boolean(chrome.tabGroups && typeof chrome.tabs.group === 'function');

    unsupportedBanner.hidden = tabGroupsOk;
    btnTidy.disabled = !tabGroupsOk;
    btnExpandAll.disabled = !tabGroupsOk;
    btnCollapseAll.disabled = !tabGroupsOk;
    btnUngroupAll.disabled = !tabGroupsOk;

    chkCollapse.checked = Boolean(state.settings.collapseInactiveGroups);
    renderSuggestions(S.getSuggestions(state), state.categories);
  }

  async function runAction(actionName) {
    const res = await sendRuntimeMessage({ action: actionName, windowId: currentWindowId });
    if (res && res.ok) {
      setStatus(res.message, false);
    } else {
      setStatus((res && (res.message || res.error)) || 'Action failed.', true);
    }
    await refreshState();
  }

  btnTidy.addEventListener('click', () => runAction('tidy'));
  btnDuplicates.addEventListener('click', () => runAction('closeDuplicates'));
  btnPark.addEventListener('click', () => runAction('parkInactive'));
  btnExpandAll.addEventListener('click', () => runAction('expandAll'));
  btnCollapseAll.addEventListener('click', () => runAction('collapseAll'));
  btnUngroupAll.addEventListener('click', () => runAction('ungroupAll'));

  chkCollapse.addEventListener('change', async () => {
    const res = await sendRuntimeMessage({
      action: 'setCollapseInactive',
      value: chkCollapse.checked,
      windowId: currentWindowId
    });
    if (!res || !res.ok) {
      setStatus((res && res.error) || 'Could not update setting.', true);
    }
  });

  function openOptions(e) {
    if (e) e.preventDefault();
    chrome.runtime.openOptionsPage();
  }

  openOptionsBtn.addEventListener('click', openOptions);
  linkOptions.addEventListener('click', openOptions);

  document.addEventListener('DOMContentLoaded', async () => {
    currentWindowId = await getCurrentWindowId();
    await refreshState();
  });
})();
