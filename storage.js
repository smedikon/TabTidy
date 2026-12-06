/**
 * TabTidy local-only storage layer built strictly on chrome.storage.local.
 * Nothing is ever synced, sent, or analysed off the user's machine.
 */
(function (root) {
  'use strict';

  const C = root.TabTidyClassifier;

  const DEFAULT_CUSTOM_RULES = [
    {
      id: 'example-sp-recordings',
      type: 'path',
      pattern: '/Recordings/',
      categoryId: 'meetings'
    },
    {
      id: 'example-sp-site',
      type: 'title',
      pattern: 'Contoso Intranet',
      categoryId: 'sharepoint'
    }
  ];

  const VALID_PARK_THRESHOLDS = [0, 15, 30, 60, 240];
  const VALID_SUGGESTION_THRESHOLDS = [0, 2, 3, 5];
  const VALID_SUBGROUP_THRESHOLDS = [0, 3, 4, 6];
  const VALID_ACTION_SCOPES = ['window', 'all'];
  const VALID_THEMES = ['auto', 'light', 'dark'];

  const DEFAULT_SETTINGS = {
    collapseInactiveGroups: false,
    deepClassifyEnabled: false,
    parkThresholdMinutes: 0,
    suggestionThreshold: 3,
    smartSubgroupThreshold: 4,
    autoTidyEnabled: false,
    autoParkEnabled: false,
    actionScope: 'window',
    theme: 'auto'
  };

  function normalizeSettings(rawSettings) {
    const src = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    const park = Number(src.parkThresholdMinutes);
    const sug = src.suggestionThreshold === 0 ? 0 : Number(src.suggestionThreshold);
    const sub = src.smartSubgroupThreshold === 0 ? 0 : Number(src.smartSubgroupThreshold);
    const scope = typeof src.actionScope === 'string' ? src.actionScope : 'window';
    const theme = typeof src.theme === 'string' ? src.theme : 'auto';
    return {
      collapseInactiveGroups: Boolean(src.collapseInactiveGroups),
      deepClassifyEnabled: Boolean(src.deepClassifyEnabled),
      parkThresholdMinutes: VALID_PARK_THRESHOLDS.includes(park) ? park : 0,
      suggestionThreshold: VALID_SUGGESTION_THRESHOLDS.includes(sug) ? sug : 3,
      smartSubgroupThreshold: VALID_SUBGROUP_THRESHOLDS.includes(sub) ? sub : 4,
      autoTidyEnabled: Boolean(src.autoTidyEnabled),
      autoParkEnabled: Boolean(src.autoParkEnabled),
      actionScope: VALID_ACTION_SCOPES.includes(scope) ? scope : 'window',
      theme: VALID_THEMES.includes(theme) ? theme : 'auto'
    };
  }

  const DEFAULT_TRACKING = {
    ownedGroups: {},
    tabLastGroup: {}
  };

  const SUGGESTION_THRESHOLD = 3;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function mergeCategories(storedCategories) {
    const builtins = C.BUILTIN_CATEGORIES.map((c) => ({ ...c }));
    if (!Array.isArray(storedCategories) || storedCategories.length === 0) {
      return builtins;
    }

    const builtinIds = new Set(builtins.map((b) => b.id));
    const storedMap = new Map();
    const customList = [];
    for (const item of storedCategories) {
      if (!item || !item.id) continue;
      storedMap.set(item.id, item);
      if (!item.builtin && !builtinIds.has(item.id)) {
        customList.push({
          id: String(item.id),
          name: String(item.name || item.id),
          emoji: String(item.emoji || '🔖'),
          color: C.VALID_GROUP_COLORS.includes(item.color) ? item.color : 'grey',
          builtin: false
        });
      }
    }

    const merged = builtins.map((b) => {
      const saved = storedMap.get(b.id);
      if (!saved) return b;
      return {
        ...b,
        emoji: typeof saved.emoji === 'string' && saved.emoji.trim() ? saved.emoji.trim() : b.emoji,
        color: C.VALID_GROUP_COLORS.includes(saved.color) ? saved.color : b.color
      };
    });

    return merged.concat(customList);
  }

  function storageGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (result) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(result || {});
      });
    });
  }

  function storageSet(obj) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(obj, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  async function initDefaults() {
    const raw = await storageGet([
      'initialized',
      'categories',
      'customRules',
      'learnedRules',
      'strangerCounts',
      'settings',
      'tracking',
      'stashedGroups'
    ]);

    const updates = {};
    if (!raw.initialized) {
      updates.initialized = true;
      if (!Array.isArray(raw.customRules)) {
        updates.customRules = clone(DEFAULT_CUSTOM_RULES);
      }
    }
    if (!Array.isArray(raw.categories) || raw.categories.length === 0) {
      updates.categories = mergeCategories(null);
    } else {
      const storedIds = new Set(raw.categories.filter((c) => c && c.id).map((c) => c.id));
      if (C.BUILTIN_CATEGORIES.some((b) => !storedIds.has(b.id))) {
        updates.categories = mergeCategories(raw.categories);
      }
    }
    if (!raw.learnedRules || typeof raw.learnedRules !== 'object') {
      updates.learnedRules = {};
    }
    if (!raw.strangerCounts || typeof raw.strangerCounts !== 'object') {
      updates.strangerCounts = {};
    }
    if (!raw.settings || typeof raw.settings !== 'object') {
      updates.settings = { ...DEFAULT_SETTINGS };
    }
    if (!raw.tracking || typeof raw.tracking !== 'object') {
      updates.tracking = clone(DEFAULT_TRACKING);
    }
    if (!Array.isArray(raw.stashedGroups)) {
      updates.stashedGroups = [];
    }

    if (Object.keys(updates).length > 0) {
      await storageSet(updates);
    }
    return { ...raw, ...updates };
  }

  async function loadState() {
    const raw = await initDefaults();

    return {
      categories: mergeCategories(raw.categories),
      customRules: Array.isArray(raw.customRules) ? raw.customRules : [],
      learnedRules: raw.learnedRules && typeof raw.learnedRules === 'object' ? raw.learnedRules : {},
      strangerCounts: raw.strangerCounts && typeof raw.strangerCounts === 'object' ? raw.strangerCounts : {},
      settings: normalizeSettings(raw.settings),
      tracking: {
        ownedGroups: (raw.tracking && raw.tracking.ownedGroups) || {},
        tabLastGroup: (raw.tracking && raw.tracking.tabLastGroup) || {}
      },
      stashedGroups: Array.isArray(raw.stashedGroups)
        ? raw.stashedGroups.filter(Boolean).map((g) => ({ ...g, pinned: Boolean(g.pinned) }))
        : []
    };
  }

  async function saveState(partial) {
    await storageSet(partial);
  }

  async function recordStrangerSession(domains) {
    if (!Array.isArray(domains) || domains.length === 0) return;
    const state = await loadState();
    const counts = { ...state.strangerCounts };
    const now = Date.now();
    const uniqueDomains = Array.from(new Set(domains.map((d) => (d || '').toLowerCase()).filter(Boolean)));

    for (const domain of uniqueDomains) {
      if (state.learnedRules[domain]) continue;
      const prev = counts[domain] || { count: 0, lastSeen: 0, dismissed: false };
      counts[domain] = {
        count: (prev.count || 0) + 1,
        lastSeen: now,
        dismissed: Boolean(prev.dismissed)
      };
    }
    await storageSet({ strangerCounts: counts });
  }

  function getSuggestions(state) {
    if (!state || !state.strangerCounts) return [];
    const rawThreshold = state.settings && typeof state.settings.suggestionThreshold === 'number'
      ? state.settings.suggestionThreshold
      : SUGGESTION_THRESHOLD;
    if (rawThreshold <= 0) return [];
    const learned = state.learnedRules || {};
    const customRules = state.customRules || [];

    const suggestions = [];
    for (const [domain, entry] of Object.entries(state.strangerCounts)) {
      if (!entry || entry.dismissed) continue;
      if ((entry.count || 0) < rawThreshold) continue;
      if (learned[domain]) continue;
      const alreadyHasCustomRule = customRules.some(
        (r) => r.type === 'domain' && r.pattern && r.pattern.toLowerCase() === domain.toLowerCase()
      );
      if (alreadyHasCustomRule) continue;

      suggestions.push({
        domain,
        count: entry.count,
        lastSeen: entry.lastSeen || 0
      });
    }

    suggestions.sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen);
    return suggestions;
  }

  async function assignStranger(domain, categoryId) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain || !categoryId) return;
    const state = await loadState();
    const customRules = [...state.customRules];
    const exists = customRules.some(
      (r) => r.type === 'domain' && r.pattern.toLowerCase() === cleanDomain
    );
    if (!exists) {
      customRules.push({
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'domain',
        pattern: cleanDomain,
        categoryId
      });
    }
    const strangerCounts = { ...state.strangerCounts };
    delete strangerCounts[cleanDomain];
    await storageSet({ customRules, strangerCounts });
  }

  async function dismissStranger(domain) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain) return;
    const state = await loadState();
    const strangerCounts = { ...state.strangerCounts };
    if (strangerCounts[cleanDomain]) {
      strangerCounts[cleanDomain] = { ...strangerCounts[cleanDomain], dismissed: true };
      await storageSet({ strangerCounts });
    }
  }

  async function setLearnedRule(domain, rule) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain) return;
    const state = await loadState();
    const learnedRules = { ...state.learnedRules };
    learnedRules[cleanDomain] = {
      domain: cleanDomain,
      categoryId: rule.categoryId || 'other',
      customGroupTitle: rule.customGroupTitle || '',
      customGroupColor: rule.customGroupColor || '',
      updatedAt: Date.now()
    };
    const strangerCounts = { ...state.strangerCounts };
    delete strangerCounts[cleanDomain];
    await storageSet({ learnedRules, strangerCounts });
  }

  async function deleteLearnedRule(domain) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain) return;
    const state = await loadState();
    const learnedRules = { ...state.learnedRules };
    delete learnedRules[cleanDomain];
    await storageSet({ learnedRules });
  }

  async function updateLearnedRule(domain, patch) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain || !patch || typeof patch !== 'object') return null;
    const state = await loadState();
    const existing = state.learnedRules[cleanDomain];
    if (!existing) return null;

    const nextCategoryId = typeof patch.categoryId === 'string' && patch.categoryId
      ? patch.categoryId
      : existing.categoryId;
    const clearingCustom = typeof patch.categoryId === 'string' && patch.customGroupTitle === undefined;
    const nextCustomTitle = clearingCustom
      ? ''
      : (typeof patch.customGroupTitle === 'string' ? patch.customGroupTitle : (existing.customGroupTitle || ''));
    const nextCustomColor = clearingCustom
      ? ''
      : (patch.customGroupColor !== undefined
          ? (C.VALID_GROUP_COLORS.includes(patch.customGroupColor) ? patch.customGroupColor : '')
          : (existing.customGroupColor || ''));

    const updated = {
      ...existing,
      domain: cleanDomain,
      categoryId: nextCategoryId || 'other',
      customGroupTitle: nextCustomTitle,
      customGroupColor: nextCustomColor,
      updatedAt: Date.now()
    };
    const learnedRules = { ...state.learnedRules, [cleanDomain]: updated };
    await storageSet({ learnedRules });
    return updated;
  }

  async function promoteLearnedRuleToCustom(domain) {
    const cleanDomain = (domain || '').trim().toLowerCase();
    if (!cleanDomain) return null;
    const state = await loadState();
    const learned = state.learnedRules[cleanDomain];
    if (!learned) return null;

    let targetCategoryId = learned.categoryId || 'other';
    const rawCustomTitle = typeof learned.customGroupTitle === 'string' ? learned.customGroupTitle.trim() : '';
    if (rawCustomTitle && (!learned.categoryId || learned.categoryId === 'other')) {
      const resolvedId = C.resolveGroupTitleToCategory(rawCustomTitle, state.categories);
      if (resolvedId) {
        targetCategoryId = resolvedId;
      } else {
        const strippedName = C.stripEmojiPrefix(rawCustomTitle) || rawCustomTitle;
        const existingCat = state.categories.find(
          (c) => c && c.name && c.name.toLowerCase() === strippedName.toLowerCase()
        );
        if (existingCat) {
          targetCategoryId = existingCat.id;
        } else {
          const leadingEmoji = strippedName !== rawCustomTitle
            ? rawCustomTitle.slice(0, rawCustomTitle.length - strippedName.length).trim()
            : '';
          const color = C.VALID_GROUP_COLORS.includes(learned.customGroupColor) ? learned.customGroupColor : 'grey';
          const createdCat = await addCategory(strippedName, leadingEmoji, color);
          if (createdCat && createdCat.id) {
            targetCategoryId = createdCat.id;
          }
        }
      }
    }

    const customRules = [...state.customRules];
    const existingIdx = customRules.findIndex(
      (r) => r && r.type === 'domain' && String(r.pattern || '').trim().toLowerCase() === cleanDomain
    );
    let rule;
    if (existingIdx !== -1) {
      rule = { ...customRules[existingIdx], categoryId: targetCategoryId };
      customRules[existingIdx] = rule;
    } else {
      rule = {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'domain',
        pattern: cleanDomain,
        categoryId: targetCategoryId
      };
      customRules.push(rule);
    }

    const learnedRules = { ...state.learnedRules };
    delete learnedRules[cleanDomain];
    await storageSet({ customRules, learnedRules });
    return rule;
  }

  async function resetLearned() {
    await storageSet({
      learnedRules: {},
      strangerCounts: {}
    });
  }

  async function addCustomRule(rule) {
    if (!rule || !rule.type || !rule.pattern || !rule.categoryId) return null;
    const state = await loadState();
    const newRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: rule.type,
      pattern: rule.pattern.trim(),
      categoryId: rule.categoryId
    };
    const customRules = [...state.customRules, newRule];
    await storageSet({ customRules });
    return newRule;
  }

  async function updateCustomRule(id, patch) {
    const state = await loadState();
    const customRules = state.customRules.map((r) => {
      if (r.id !== id) return r;
      return {
        ...r,
        ...(patch.type ? { type: patch.type } : {}),
        ...(typeof patch.pattern === 'string' ? { pattern: patch.pattern.trim() } : {}),
        ...(patch.categoryId ? { categoryId: patch.categoryId } : {})
      };
    });
    await storageSet({ customRules });
  }

  async function deleteCustomRule(id) {
    const state = await loadState();
    const customRules = state.customRules.filter((r) => r.id !== id);
    await storageSet({ customRules });
  }

  async function updateCategory(id, patch) {
    const state = await loadState();
    const categories = state.categories.map((cat) => {
      if (cat.id !== id) return cat;
      const next = { ...cat };
      if (typeof patch.emoji === 'string' && patch.emoji.trim()) {
        next.emoji = patch.emoji.trim();
      }
      if (patch.color && C.VALID_GROUP_COLORS.includes(patch.color)) {
        next.color = patch.color;
      }
      if (!cat.builtin && typeof patch.name === 'string' && patch.name.trim()) {
        next.name = patch.name.trim();
      }
      return next;
    });
    await storageSet({ categories });
  }

  async function addCategory(name, emoji, color) {
    const cleanName = (name || '').trim();
    if (!cleanName) return null;
    const state = await loadState();
    const pickedEmoji = (emoji || '').trim() || C.autoPickEmoji(cleanName, '');
    const pickedColor = C.VALID_GROUP_COLORS.includes(color) ? color : 'grey';
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
    const id = `custom-${slug}-${Date.now().toString(36)}`;
    const newCat = {
      id,
      name: cleanName,
      emoji: pickedEmoji,
      color: pickedColor,
      builtin: false
    };
    const categories = [...state.categories, newCat];
    await storageSet({ categories });
    return newCat;
  }

  async function deleteCategory(id) {
    const state = await loadState();
    const target = state.categories.find((c) => c.id === id);
    if (!target || target.builtin) return;
    const categories = state.categories.filter((c) => c.id !== id);
    const customRules = state.customRules.filter((r) => r.categoryId !== id);
    const learnedRules = { ...state.learnedRules };
    for (const [domain, rule] of Object.entries(learnedRules)) {
      if (rule.categoryId === id) {
        delete learnedRules[domain];
      }
    }
    await storageSet({ categories, customRules, learnedRules });
  }

  function normalizeStashedGroup(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rawTabs = Array.isArray(raw.tabs) ? raw.tabs : [];
    const tabs = [];
    for (const t of rawTabs) {
      if (!t || typeof t.url !== 'string') continue;
      const url = t.url.trim();
      if (!url || C.isInternalUrl(url)) continue;
      tabs.push({
        url,
        title: typeof t.title === 'string' && t.title.trim() ? t.title.trim() : url,
        favIconUrl: typeof t.favIconUrl === 'string' && /^(?:https?:|data:)/i.test(t.favIconUrl) ? t.favIconUrl : ''
      });
    }
    if (tabs.length === 0) return null;
    const id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `stash-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return {
      id,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Saved group',
      color: C.VALID_GROUP_COLORS.includes(raw.color) ? raw.color : 'grey',
      createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now(),
      pinned: Boolean(raw.pinned),
      tabs
    };
  }

  async function addStashedGroup(entry) {
    const record = normalizeStashedGroup(entry);
    if (!record) return null;
    const state = await loadState();
    const stashedGroups = [record, ...(state.stashedGroups || []).filter((g) => g.id !== record.id)];
    await storageSet({ stashedGroups });
    return record;
  }

  async function removeStashedGroup(stashId) {
    if (!stashId) return null;
    const state = await loadState();
    const existing = state.stashedGroups || [];
    const removed = existing.find((g) => g.id === stashId) || null;
    if (!removed) return null;
    const stashedGroups = existing.filter((g) => g.id !== stashId);
    await storageSet({ stashedGroups });
    return removed;
  }

  async function togglePinStashedGroup(stashId) {
    if (!stashId) return null;
    const state = await loadState();
    let updated = null;
    const stashedGroups = (state.stashedGroups || []).map((g) => {
      if (g.id !== stashId) return g;
      updated = { ...g, pinned: !g.pinned };
      return updated;
    });
    if (!updated) return null;
    await storageSet({ stashedGroups });
    return updated;
  }

  async function removeTabFromStashedGroup(stashId, tabIndex) {
    const idx = Number(tabIndex);
    if (!stashId || !Number.isInteger(idx) || idx < 0) return null;
    const state = await loadState();
    const existing = state.stashedGroups || [];
    const target = existing.find((g) => g.id === stashId);
    if (!target || !Array.isArray(target.tabs) || idx >= target.tabs.length) return null;

    const removedTab = target.tabs[idx];
    const nextTabs = target.tabs.filter((_, i) => i !== idx);
    let stashedGroups;
    let updated = null;
    if (nextTabs.length === 0) {
      stashedGroups = existing.filter((g) => g.id !== stashId);
    } else {
      updated = { ...target, tabs: nextTabs };
      stashedGroups = existing.map((g) => (g.id === stashId ? updated : g));
    }
    await storageSet({ stashedGroups });
    return { removedTab, group: updated, deletedGroup: nextTabs.length === 0 };
  }

  function exportBackup(state) {
    const settings = normalizeSettings(state && state.settings);
    return {
      app: 'TabTidy',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        collapseInactiveGroups: settings.collapseInactiveGroups,
        parkThresholdMinutes: settings.parkThresholdMinutes,
        suggestionThreshold: settings.suggestionThreshold,
        smartSubgroupThreshold: settings.smartSubgroupThreshold,
        autoTidyEnabled: settings.autoTidyEnabled,
        autoParkEnabled: settings.autoParkEnabled,
        actionScope: settings.actionScope,
        theme: settings.theme
      },
      categories: clone((state && state.categories) || []),
      customRules: clone((state && state.customRules) || []),
      learnedRules: clone((state && state.learnedRules) || {}),
      stashedGroups: clone((state && state.stashedGroups) || [])
    };
  }

  async function exportBackupFromStorage() {
    const state = await loadState();
    return exportBackup(state);
  }

  async function importBackupMerge(payload) {
    if (!payload || typeof payload !== 'object' || payload.app !== 'TabTidy') {
      throw new Error('Invalid TabTidy backup file.');
    }

    const state = await loadState();
    const inSettings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};
    const nextSettings = normalizeSettings({
      ...state.settings,
      ...(typeof inSettings.collapseInactiveGroups === 'boolean'
        ? { collapseInactiveGroups: inSettings.collapseInactiveGroups }
        : {}),
      ...(inSettings.parkThresholdMinutes !== undefined
        ? { parkThresholdMinutes: inSettings.parkThresholdMinutes }
        : {}),
      ...(inSettings.suggestionThreshold !== undefined
        ? { suggestionThreshold: inSettings.suggestionThreshold }
        : {}),
      ...(inSettings.smartSubgroupThreshold !== undefined
        ? { smartSubgroupThreshold: inSettings.smartSubgroupThreshold }
        : {}),
      ...(typeof inSettings.autoTidyEnabled === 'boolean'
        ? { autoTidyEnabled: inSettings.autoTidyEnabled }
        : {}),
      ...(typeof inSettings.autoParkEnabled === 'boolean'
        ? { autoParkEnabled: inSettings.autoParkEnabled }
        : {}),
      ...(typeof inSettings.actionScope === 'string'
        ? { actionScope: inSettings.actionScope }
        : {}),
      ...(typeof inSettings.theme === 'string' && VALID_THEMES.includes(inSettings.theme)
        ? { theme: inSettings.theme }
        : {}),
      deepClassifyEnabled: state.settings.deepClassifyEnabled
    });

    const mergedCategories = clone(state.categories);
    const catById = new Map(mergedCategories.map((c) => [c.id, c]));
    const customNamesLower = new Set(mergedCategories.filter((c) => !c.builtin).map((c) => c.name.toLowerCase()));
    let addedCategories = 0;

    if (Array.isArray(payload.categories)) {
      for (const item of payload.categories) {
        if (!item || !item.id) continue;
        const id = String(item.id);
        const existing = catById.get(id);
        if (existing) {
          if (typeof item.emoji === 'string' && item.emoji.trim()) existing.emoji = item.emoji.trim();
          if (C.VALID_GROUP_COLORS.includes(item.color)) existing.color = item.color;
          continue;
        }
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (item.builtin || !name || customNamesLower.has(name.toLowerCase())) continue;
        const newCat = {
          id,
          name,
          emoji: typeof item.emoji === 'string' && item.emoji.trim() ? item.emoji.trim() : C.autoPickEmoji(name, ''),
          color: C.VALID_GROUP_COLORS.includes(item.color) ? item.color : 'grey',
          builtin: false
        };
        mergedCategories.push(newCat);
        catById.set(id, newCat);
        customNamesLower.add(name.toLowerCase());
        addedCategories += 1;
      }
    }

    const validCategoryIds = new Set(mergedCategories.map((c) => c.id));
    const mergedCustomRules = clone(state.customRules);
    const ruleKeys = new Set(
      mergedCustomRules.map((r) => `${r.type}|${String(r.pattern || '').toLowerCase()}|${r.categoryId}`)
    );
    let addedRules = 0;

    if (Array.isArray(payload.customRules)) {
      for (const r of payload.customRules) {
        if (!r || !['domain', 'path', 'title'].includes(r.type)) continue;
        const pattern = typeof r.pattern === 'string' ? r.pattern.trim() : '';
        const categoryId = typeof r.categoryId === 'string' ? r.categoryId : '';
        if (!pattern || (categoryId !== '__ungrouped__' && !validCategoryIds.has(categoryId))) continue;
        const key = `${r.type}|${pattern.toLowerCase()}|${categoryId}`;
        if (ruleKeys.has(key)) continue;
        ruleKeys.add(key);
        mergedCustomRules.push({
          id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: r.type,
          pattern,
          categoryId
        });
        addedRules += 1;
      }
    }

    const mergedLearned = clone(state.learnedRules);
    let addedLearned = 0;
    if (payload.learnedRules && typeof payload.learnedRules === 'object' && !Array.isArray(payload.learnedRules)) {
      for (const [rawDomain, entry] of Object.entries(payload.learnedRules)) {
        const domain = (rawDomain || '').trim().toLowerCase();
        if (!domain || !entry || typeof entry !== 'object') continue;
        const categoryId = String(entry.categoryId || '');
        if (categoryId !== '__ungrouped__' && !validCategoryIds.has(categoryId)) continue;
        const prev = mergedLearned[domain];
        const nextUpdatedAt = Number(entry.updatedAt) || Date.now();
        if (!prev) {
          addedLearned += 1;
        } else if ((prev.updatedAt || 0) >= nextUpdatedAt) {
          continue;
        }
        mergedLearned[domain] = {
          domain,
          categoryId,
          customGroupTitle: typeof entry.customGroupTitle === 'string' ? entry.customGroupTitle : '',
          customGroupColor: C.VALID_GROUP_COLORS.includes(entry.customGroupColor) ? entry.customGroupColor : '',
          updatedAt: nextUpdatedAt
        };
      }
    }

    const mergedStashed = clone(state.stashedGroups || []);
    const stashedIds = new Set(mergedStashed.map((g) => g.id));
    let addedStashed = 0;
    if (Array.isArray(payload.stashedGroups)) {
      for (const item of payload.stashedGroups) {
        const normalized = normalizeStashedGroup(item);
        if (!normalized || stashedIds.has(normalized.id)) continue;
        stashedIds.add(normalized.id);
        mergedStashed.push(normalized);
        addedStashed += 1;
      }
    }

    await storageSet({
      settings: nextSettings,
      categories: mergedCategories,
      customRules: mergedCustomRules,
      learnedRules: mergedLearned,
      stashedGroups: mergedStashed
    });

    return { ok: true, addedCategories, addedRules, addedLearned, addedStashed };
  }

  root.TabTidyStorage = {
    VALID_PARK_THRESHOLDS,
    VALID_SUGGESTION_THRESHOLDS,
    VALID_SUBGROUP_THRESHOLDS,
    VALID_ACTION_SCOPES,
    VALID_THEMES,
    DEFAULT_CUSTOM_RULES,
    DEFAULT_SETTINGS,
    SUGGESTION_THRESHOLD,
    normalizeSettings,
    initDefaults,
    mergeCategories,
    normalizeStashedGroup,
    loadState,
    saveState,
    recordStrangerSession,
    getSuggestions,
    assignStranger,
    dismissStranger,
    setLearnedRule,
    updateLearnedRule,
    promoteLearnedRuleToCustom,
    deleteLearnedRule,
    resetLearned,
    addCustomRule,
    updateCustomRule,
    deleteCustomRule,
    updateCategory,
    addCategory,
    deleteCategory,
    addStashedGroup,
    removeStashedGroup,
    togglePinStashedGroup,
    removeTabFromStashedGroup,
    exportBackup,
    exportBackupFromStorage,
    importBackupMerge
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
