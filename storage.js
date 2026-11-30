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

  const DEFAULT_SETTINGS = {
    collapseInactiveGroups: false,
    deepClassifyEnabled: false
  };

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

    const storedMap = new Map();
    const customList = [];
    for (const item of storedCategories) {
      if (!item || !item.id) continue;
      storedMap.set(item.id, item);
      if (!item.builtin) {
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
      'tracking'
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

    if (Object.keys(updates).length > 0) {
      await storageSet(updates);
    }
  }

  async function loadState() {
    await initDefaults();
    const raw = await storageGet([
      'categories',
      'customRules',
      'learnedRules',
      'strangerCounts',
      'settings',
      'tracking'
    ]);

    return {
      categories: mergeCategories(raw.categories),
      customRules: Array.isArray(raw.customRules) ? raw.customRules : [],
      learnedRules: raw.learnedRules && typeof raw.learnedRules === 'object' ? raw.learnedRules : {},
      strangerCounts: raw.strangerCounts && typeof raw.strangerCounts === 'object' ? raw.strangerCounts : {},
      settings: {
        ...DEFAULT_SETTINGS,
        ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {})
      },
      tracking: {
        ownedGroups: (raw.tracking && raw.tracking.ownedGroups) || {},
        tabLastGroup: (raw.tracking && raw.tracking.tabLastGroup) || {}
      }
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
    const learned = state.learnedRules || {};
    const customRules = state.customRules || [];

    const suggestions = [];
    for (const [domain, entry] of Object.entries(state.strangerCounts)) {
      if (!entry || entry.dismissed) continue;
      if ((entry.count || 0) < SUGGESTION_THRESHOLD) continue;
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

  root.TabTidyStorage = {
    DEFAULT_CUSTOM_RULES,
    DEFAULT_SETTINGS,
    SUGGESTION_THRESHOLD,
    initDefaults,
    loadState,
    saveState,
    recordStrangerSession,
    getSuggestions,
    assignStranger,
    dismissStranger,
    setLearnedRule,
    deleteLearnedRule,
    resetLearned,
    addCustomRule,
    updateCustomRule,
    deleteCustomRule,
    updateCategory,
    addCategory,
    deleteCategory
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
