/**
 * Automated verification suite for TabTidy running in Node.js (Windows/macOS/Linux)
 * or macOS JavaScriptCore (jsc).
 * Exercises classifier.js, storage.js, and background.js with an in-memory chrome.* mock
 * covering all Acceptance Tests plus performance & hygiene checks.
 */

const print = typeof globalThis.print === 'function'
  ? globalThis.print
  : (...args) => console.log(...args);

function loadFile(relativePath) {
  if (typeof globalThis.load === 'function') {
    globalThis.load(relativePath);
    return;
  }
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const rootDir = path.resolve(__dirname, '..');
  const fullPath = path.join(rootDir, relativePath);
  const code = fs.readFileSync(fullPath, 'utf8');
  vm.runInThisContext(code, { filename: fullPath });
}

async function flushAsync() {
  if (typeof drainMicrotasks === 'function') {
    drainMicrotasks();
  }
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`ASSERTION FAILED: ${message}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
}

// Lightweight URL + URLSearchParams polyfill if JSC environment lacks them
if (typeof URL === 'undefined' || typeof URLSearchParams === 'undefined') {
  globalThis.URLSearchParams = class URLSearchParams {
    constructor(search) {
      this._pairs = [];
      const raw = (search || '').replace(/^\?/, '');
      if (raw) {
        for (const part of raw.split('&')) {
          if (!part) continue;
          const eq = part.indexOf('=');
          const k = eq === -1 ? part : part.slice(0, eq);
          const v = eq === -1 ? '' : part.slice(eq + 1);
          this._pairs.push([decodeURIComponent(k.replace(/\+/g, ' ')), decodeURIComponent(v.replace(/\+/g, ' '))]);
        }
      }
    }
    forEach(cb) {
      for (const [k, v] of this._pairs) cb(v, k);
    }
  };

  globalThis.URL = class URL {
    constructor(input) {
      const m = String(input).match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/);
      if (!m) throw new TypeError(`Invalid URL: ${input}`);
      this.protocol = m[1].toLowerCase();
      const authority = m[2] || '';
      const hostPort = authority.split('@').pop();
      const colonIdx = hostPort.lastIndexOf(':');
      if (colonIdx !== -1 && !hostPort.includes(']')) {
        this.hostname = hostPort.slice(0, colonIdx);
        this.port = hostPort.slice(colonIdx + 1);
      } else {
        this.hostname = hostPort;
        this.port = '';
      }
      this.pathname = m[3] || (authority ? '/' : '');
      this.search = m[4] || '';
      this.hash = m[5] || '';
      this.href = input;
      this.searchParams = new URLSearchParams(this.search);
    }
  };
}

// Minimal setTimeout/clearTimeout for JSC
if (typeof setTimeout === 'undefined') {
  globalThis.setTimeout = () => 0;
  globalThis.clearTimeout = () => {};
}

function createChromeMock() {
  let nextTabId = 100;
  let nextGroupId = 500;
  const storageData = {};
  const sessionData = {};
  const tabs = [];
  const groups = [];
  const listeners = {
    onInstalled: [],
    onStartup: [],
    onMessage: [],
    onCommand: [],
    onAlarm: [],
    tabsOnUpdated: [],
    tabsOnRemoved: [],
    tabGroupsOnRemoved: [],
    tabGroupsOnUpdated: []
  };
  const activeAlarms = new Map();
  let storageGetCalls = 0;
  let grantedPermissions = false;
  const mockMetadataByTabId = {};

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function fireTabGroupUpdate(tabId, groupId) {
    for (const fn of listeners.tabsOnUpdated) {
      fn(tabId, { groupId }, clone(tabs.find((t) => t.id === tabId)));
    }
  }

  const chrome = {
    runtime: {
      lastError: null,
      onInstalled: { addListener: (fn) => listeners.onInstalled.push(fn) },
      onStartup: { addListener: (fn) => listeners.onStartup.push(fn) },
      onMessage: { addListener: (fn) => listeners.onMessage.push(fn) }
    },
    storage: {
      local: {
        get: (keys, cb) => {
          storageGetCalls += 1;
          const out = {};
          if (Array.isArray(keys)) {
            for (const k of keys) {
              if (Object.prototype.hasOwnProperty.call(storageData, k)) {
                out[k] = clone(storageData[k]);
              }
            }
          } else if (keys && typeof keys === 'object') {
            for (const [k, def] of Object.entries(keys)) {
              out[k] = Object.prototype.hasOwnProperty.call(storageData, k) ? clone(storageData[k]) : def;
            }
          } else {
            Object.assign(out, clone(storageData));
          }
          cb(out);
        },
        set: (obj, cb) => {
          for (const [k, v] of Object.entries(obj)) {
            storageData[k] = clone(v);
          }
          if (cb) cb();
        }
      },
      session: {
        get: (key, cb) => {
          const out = {};
          if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(sessionData, key)) {
            out[key] = clone(sessionData[key]);
          }
          cb(out);
        },
        set: (obj, cb) => {
          for (const [k, v] of Object.entries(obj)) {
            sessionData[k] = clone(v);
          }
          if (cb) cb();
        },
        remove: (key, cb) => {
          delete sessionData[key];
          if (cb) cb();
        }
      }
    },
    windows: {
      getLastFocused: (_opts, cb) => cb({ id: 1 }),
      getCurrent: (_opts, cb) => cb({ id: 1 }),
      getAll: (_opts, cb) => {
        const winIds = Array.from(new Set(tabs.map((t) => t.windowId)));
        if (winIds.length === 0) winIds.push(1);
        cb(winIds.map((id) => ({ id, type: 'normal' })));
      }
    },
    alarms: {
      create: (name, info) => { activeAlarms.set(name, info || {}); },
      clear: (name) => { activeAlarms.delete(name); },
      onAlarm: { addListener: (fn) => listeners.onAlarm.push(fn) }
    },
    tabs: {
      onUpdated: { addListener: (fn) => listeners.tabsOnUpdated.push(fn) },
      onRemoved: { addListener: (fn) => listeners.tabsOnRemoved.push(fn) },
      query: (q, cb) => {
        const res = tabs.filter((t) => (q.windowId == null || t.windowId === q.windowId));
        cb(clone(res));
      },
      get: (tabId, cb) => {
        const found = tabs.find((t) => t.id === tabId);
        cb(found ? clone(found) : null);
      },
      group: (opts, cb) => {
        let gid = opts.groupId;
        if (gid == null) {
          gid = nextGroupId++;
          groups.push({
            id: gid,
            windowId: (opts.createProperties && opts.createProperties.windowId) || 1,
            title: '',
            color: 'grey',
            collapsed: false
          });
        }
        const ids = Array.isArray(opts.tabIds) ? opts.tabIds : [opts.tabIds];
        for (const id of ids) {
          const tab = tabs.find((t) => t.id === id);
          if (tab) {
            tab.groupId = gid;
            fireTabGroupUpdate(tab.id, gid);
          }
        }
        cb(gid);
      },
      ungroup: (tabIds, cb) => {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const id of ids) {
          const tab = tabs.find((t) => t.id === id);
          if (tab) {
            tab.groupId = -1;
            fireTabGroupUpdate(tab.id, -1);
          }
        }
        if (cb) cb();
      },
      remove: (tabIds, cb) => {
        const ids = new Set(Array.isArray(tabIds) ? tabIds : [tabIds]);
        for (let i = tabs.length - 1; i >= 0; i--) {
          if (ids.has(tabs[i].id)) {
            const removed = tabs.splice(i, 1)[0];
            for (const fn of listeners.tabsOnRemoved) fn(removed.id);
          }
        }
        // Mirror Chromium: a tab group with 0 remaining tabs is removed automatically.
        for (let i = groups.length - 1; i >= 0; i--) {
          const gid = groups[i].id;
          if (!tabs.some((t) => t.groupId === gid)) {
            const removedGroup = groups.splice(i, 1)[0];
            for (const fn of listeners.tabGroupsOnRemoved) fn(clone(removedGroup));
          }
        }
        if (cb) cb();
      },
      discard: (tabId, cb) => {
        const tab = tabs.find((t) => t.id === tabId);
        if (!tab) {
          cb(null);
          return;
        }
        tab.discarded = true;
        cb(clone(tab));
      },
      move: (tabIds, props, cb) => {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        let targetIdx = typeof (props && props.index) === 'number' ? props.index : tabs.length;
        for (const id of ids) {
          const curIdx = tabs.findIndex((t) => t.id === id);
          if (curIdx === -1) continue;
          const [item] = tabs.splice(curIdx, 1);
          const bounded = Math.max(0, Math.min(targetIdx, tabs.length));
          tabs.splice(bounded, 0, item);
          targetIdx = bounded + 1;
        }
        tabs.forEach((t, i) => { t.index = i; });
        if (cb) cb(clone(tabs));
      },
      create: (props, cb) => {
        const tab = {
          id: nextTabId++,
          windowId: props.windowId || 1,
          index: tabs.length,
          url: props.url || 'about:blank',
          title: props.title || '',
          pinned: Boolean(props.pinned),
          active: Boolean(props.active),
          audible: false,
          discarded: false,
          lastAccessed: Date.now(),
          groupId: -1
        };
        tabs.push(tab);
        cb(clone(tab));
      }
    },
    tabGroups: {
      onRemoved: { addListener: (fn) => listeners.tabGroupsOnRemoved.push(fn) },
      onUpdated: { addListener: (fn) => listeners.tabGroupsOnUpdated.push(fn) },
      query: (q, cb) => {
        const res = groups.filter((g) => (q.windowId == null || g.windowId === q.windowId));
        cb(clone(res));
      },
      get: (gid, cb) => {
        const g = groups.find((x) => x.id === gid);
        cb(g ? clone(g) : null);
      },
      update: (gid, props, cb) => {
        const g = groups.find((x) => x.id === gid);
        if (g) {
          if (props.title !== undefined) g.title = props.title;
          if (props.color !== undefined) g.color = props.color;
          if (props.collapsed !== undefined) g.collapsed = props.collapsed;
          for (const fn of listeners.tabGroupsOnUpdated) fn(clone(g));
        }
        cb(g ? clone(g) : null);
      }
    },
    commands: {
      onCommand: { addListener: (fn) => listeners.onCommand.push(fn) }
    },
    action: {
      setBadgeBackgroundColor: () => {},
      setBadgeText: () => {}
    },
    permissions: {
      contains: (_perms, cb) => cb(grantedPermissions),
      request: (_perms, cb) => { grantedPermissions = true; cb(true); },
      remove: (_perms, cb) => { grantedPermissions = false; cb(true); }
    },
    scripting: {
      executeScript: async ({ target }) => {
        const meta = mockMetadataByTabId[target.tabId];
        return meta ? [{ result: meta }] : [];
      }
    }
  };

  function resetWindow(tabDefs) {
    tabs.length = 0;
    groups.length = 0;
    for (const k of Object.keys(mockMetadataByTabId)) delete mockMetadataByTabId[k];
    tabDefs.forEach((def, idx) => {
      tabs.push({
        id: def.id || nextTabId++,
        windowId: def.windowId || 1,
        index: idx,
        url: def.url,
        title: def.title || '',
        pinned: Boolean(def.pinned),
        active: Boolean(def.active),
        audible: Boolean(def.audible),
        discarded: Boolean(def.discarded),
        lastAccessed: typeof def.lastAccessed === 'number' ? def.lastAccessed : Date.now(),
        groupId: def.groupId != null ? def.groupId : -1
      });
    });
    return tabs;
  }

  function simulateUserDrag(tabId, targetGroupId) {
    const tab = tabs.find((t) => t.id === tabId);
    assert(tab, `Tab ${tabId} must exist to simulate drag`);
    tab.groupId = targetGroupId;
    fireTabGroupUpdate(tabId, targetGroupId);
  }

  function resetAllStorage() {
    for (const k of Object.keys(storageData)) delete storageData[k];
    for (const k of Object.keys(sessionData)) delete sessionData[k];
    storageGetCalls = 0;
  }

  return {
    chrome,
    tabs,
    groups,
    storageData,
    mockMetadataByTabId,
    setGrantedPermissions: (val) => { grantedPermissions = val; },
    getStorageGetCalls: () => storageGetCalls,
    resetStorageGetCalls: () => { storageGetCalls = 0; },
    getAlarms: () => activeAlarms,
    resetWindow,
    simulateUserDrag,
    resetAllStorage
  };
}

const mock = createChromeMock();
globalThis.chrome = mock.chrome;

loadFile('classifier.js');
loadFile('storage.js');
loadFile('background.js');

const C = globalThis.TabTidyClassifier;
const S = globalThis.TabTidyStorage;
const BG = globalThis.TabTidyBackground;

async function main() {
// =========================================================================
// Test 0: Built-in categories, colors, and domain table integrity
// =========================================================================
assertEqual(C.BUILTIN_CATEGORIES.length, 20, 'Should have 20 built-in categories');
for (const cat of C.BUILTIN_CATEGORIES) {
  assert(C.VALID_GROUP_COLORS.includes(cat.color), `Invalid color ${cat.color} for ${cat.id}`);
  if (cat.id !== 'other') {
    const list = C.DOMAIN_TABLE[cat.id];
    assert(Array.isArray(list) && list.length >= 10, `Category ${cat.id} must have >= 10 domains (has ${list ? list.length : 0})`);
  }
}

// =========================================================================
// Acceptance Test 1: Standard sites + pinned tab
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Inbox - Gmail' },
  { url: 'https://docs.google.com/document/d/123/edit', title: 'Q4 Plan - Google Docs' },
  { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'YouTube Video' },
  { url: 'https://x.com/home', title: 'Home / X' },
  { url: 'https://www.amazon.com/dp/B00012345', title: 'Amazon.com: Mechanical Keyboard' },
  { url: 'https://slickdeals.net/f/17890-ssd-deal', title: '2TB NVMe SSD Deal' },
  { url: 'https://calendar.google.com/calendar/r', title: 'Pinned Calendar', pinned: true, active: true }
]);

let res = await BG.tidyTabs(1);
assert(res.ok, 'Acceptance Test 1 tidy should succeed');
assertEqual(res.groupedTabs, 6, 'Should group 6 ungrouped tabs');
assertEqual(res.groupCount, 6, 'Should create 6 groups');
assertEqual(res.message, 'Grouped 6 tabs into 6 groups', 'Exact status message');

const expectedGroups1 = [
  ['✉️ Email', 'blue'],
  ['📄 Documents & Office', 'cyan'],
  ['🎬 Video & Streaming', 'red'],
  ['💬 Social', 'pink'],
  ['🛒 Shopping', 'orange'],
  ['🏷️ Deals', 'green']
];
for (const [title, color] of expectedGroups1) {
  const g = mock.groups.find((x) => x.title === title);
  assert(g, `Group "${title}" must exist`);
  assertEqual(g.color, color, `Group "${title}" color`);
}
const pinnedTab = mock.tabs.find((t) => t.pinned);
assertEqual(pinnedTab.groupId, -1, 'Pinned tab must stay ungrouped');

// =========================================================================
// Acceptance Test 2: Duplicates normalization & keeper priority
// =========================================================================
mock.resetWindow([
  { url: 'https://example.com/article/slug/?utm_source=newsletter&utm_medium=email#top', title: 'Article UTM' },
  { url: 'https://Example.COM/article/slug/', title: 'Article Active', active: true },
  { url: 'https://example.com/article/slug?fbclid=abc123', title: 'Article FB' },
  { url: 'https://example.com/article/slug?page=2', title: 'Page 2 (must stay!)' }
]);
res = await BG.closeDuplicates(1);
assert(res.ok, 'Acceptance Test 2 closeDuplicates should succeed');
assertEqual(res.closedCount, 2, 'Should close 2 duplicate copies');
assertEqual(res.message, 'Closed 2 duplicates', 'Status should say Closed 2 duplicates');
assertEqual(mock.tabs.length, 2, '2 tabs should remain (active keeper + ?page=2)');
assert(mock.tabs.some((t) => t.active && t.title === 'Article Active'), 'Active tab should be kept');
assert(mock.tabs.some((t) => t.url.includes('page=2')), 'Distinct query param page=2 must remain');

// Also verify pinned beats active, and leftmost beats non-pinned/non-active
mock.resetWindow([
  { url: 'https://news.ycombinator.com/item?id=1', title: 'Leftmost' },
  { url: 'https://news.ycombinator.com/item?id=1&utm_campaign=x', title: 'Active', active: true },
  { url: 'https://news.ycombinator.com/item?id=1#comments', title: 'Pinned', pinned: true }
]);
res = await BG.closeDuplicates(1);
assertEqual(res.closedCount, 2, 'Should close 2 non-pinned duplicates');
assertEqual(mock.tabs[0].title, 'Pinned', 'Pinned copy must win over active');

// =========================================================================
// Acceptance Test 3: Simulated SharePoint local pages + Deep Classify
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/Q4_Budget_Report.html', title: 'Q4_Budget_Report.xlsx - Project Apollo' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/Weekly_Sync_Recording.html', title: 'Weekly Sync-20261115_140000-Meeting Recording.mp4' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/site-home.html', title: 'Home - Project Apollo' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/site-news.html', title: 'News - Project Apollo' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/site-tasks.html', title: 'Tasks - Project Apollo' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/site-calendar.html', title: 'Calendar - Project Apollo' },
  { url: 'file:///Users/test/TabTidy/test/sharepoint-sim/site-directory.html', title: 'Team Directory - Project Apollo' }
]);
res = await BG.tidyTabs(1);
assertEqual(res.groupedTabs, 7, 'All 7 SharePoint sim tabs grouped');
assertEqual(res.groupCount, 3, 'Should form 3 groups (Documents, Meetings, Project Apollo)');

const docGroup = mock.groups.find((g) => g.title === '📄 Documents & Office');
const recGroup = mock.groups.find((g) => g.title === '🎥 Meetings & Recordings');
const apolloGroup = mock.groups.find((g) => g.title === '🗂️ Project Apollo');
assert(docGroup && docGroup.color === 'cyan', 'Documents & Office group created');
assert(recGroup && recGroup.color === 'yellow', 'Meetings & Recordings group created');
assert(apolloGroup && apolloGroup.color === 'yellow', 'Project Apollo smart sub-group created');
assertEqual(mock.tabs.filter((t) => t.groupId === apolloGroup.id).length, 5, '5 tabs in Project Apollo group');

// Verify real *.sharepoint.com + Deep Classify metadata override
mock.resetAllStorage();
mock.setGrantedPermissions(true);
await S.saveState({ settings: { collapseInactiveGroups: false, deepClassifyEnabled: true } });
const spTabs = mock.resetWindow([
  { id: 901, url: 'https://contoso.sharepoint.com/sites/eng/CustomPage.aspx', title: 'Overview' },
  { id: 902, url: 'https://contoso.sharepoint.com/sites/eng/Shared%20Documents/Spec.docx', title: 'Spec' },
  { id: 903, url: 'https://contoso.sharepoint.com/sites/eng/Recordings/standup.mp4', title: 'Standup' }
]);
mock.mockMetadataByTabId[901] = { siteTitle: 'Engineering Hub', listTitle: '', pageTitle: 'Overview' };
res = await BG.tidyTabs(1);
assertEqual(res.groupedTabs, 3, 'Real sharepoint.com tabs grouped');
assertEqual(mock.groups.find((g) => g.id === spTabs[1].groupId).title, '📄 Documents & Office', 'SP doc path');
assertEqual(mock.groups.find((g) => g.id === spTabs[2].groupId).title, '🎥 Meetings & Recordings', 'SP recording path');
assertEqual(mock.groups.find((g) => g.id === spTabs[0].groupId).title, '🗂️ SharePoint & Work Sites', 'SP deep classify metadata');

// =========================================================================
// Acceptance Test 4: Drag-based learning & self-grouping exclusion
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { id: 201, url: 'https://obscure-webmail-vendor.example/inbox', title: 'Webmail' },
  { id: 202, url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Gmail' }
]);
await BG.tidyTabs(1);
let stAfterTidy = await S.loadState();
assertEqual(Object.keys(stAfterTidy.learnedRules).length, 0, 'Self-grouping must NEVER create learned rules');

const emailGroup = mock.groups.find((g) => g.title === '✉️ Email');
const otherGroup = mock.groups.find((g) => g.title === '🔖 Other');
assert(emailGroup && otherGroup, 'Both Email and Other groups exist');
assertEqual(mock.tabs[0].groupId, otherGroup.id, 'Unknown domain starts in Other');

// Simulate user dragging tab 201 from Other into Email
mock.simulateUserDrag(201, emailGroup.id);
await flushAsync();

stAfterTidy = await S.loadState();
assert(stAfterTidy.learnedRules['obscure-webmail-vendor.example'], 'Learned rule saved for domain');
assertEqual(stAfterTidy.learnedRules['obscure-webmail-vendor.example'].categoryId, 'email', 'Learned rule points to email');

// Open a new tab from the same domain and tidy again -> goes straight to Email
mock.resetWindow([
  { id: 203, url: 'https://obscure-webmail-vendor.example/compose', title: 'Compose' }
]);
await BG.tidyTabs(1);
assertEqual(mock.groups.find((g) => g.id === mock.tabs[0].groupId).title, '✉️ Email', 'New tab goes straight to learned Email group');

// Delete learned rule and verify it falls back to Other
await S.deleteLearnedRule('obscure-webmail-vendor.example');
mock.resetWindow([
  { id: 204, url: 'https://obscure-webmail-vendor.example/settings', title: 'Settings' }
]);
await BG.tidyTabs(1);
assertEqual(mock.groups.find((g) => g.id === mock.tabs[0].groupId).title, '🔖 Other', 'Deleted learned rule reverts to Other');

// =========================================================================
// Acceptance Test 5: Frequent stranger suggestion after 3 tidy sessions
// =========================================================================
mock.resetAllStorage();
for (let session = 1; session <= 3; session++) {
  mock.resetWindow([
    { url: `https://intranet-unknown.org/page-${session}`, title: `Page ${session}` }
  ]);
  await BG.tidyTabs(1);
  const st = await S.loadState();
  const suggestions = S.getSuggestions(st);
  if (session < 3) {
    assertEqual(suggestions.length, 0, `No suggestion yet after session ${session}`);
  } else {
    assertEqual(suggestions.length, 1, 'Suggestion appears after 3rd tidy session');
    assertEqual(suggestions[0].domain, 'intranet-unknown.org', 'Correct suggested domain');
  }
}

await S.assignStranger('intranet-unknown.org', 'work');
const stAssigned = await S.loadState();
assertEqual(S.getSuggestions(stAssigned).length, 0, 'Assigning removes suggestion');
mock.resetWindow([{ url: 'https://intranet-unknown.org/dash', title: 'Dash' }]);
await BG.tidyTabs(1);
assertEqual(mock.groups.find((g) => g.id === mock.tabs[0].groupId).title, '🤝 Work & Collaboration', 'Assigned stranger uses new custom rule');

// =========================================================================
// Acceptance Test 7: Internal pages (chrome://, edge://, about:) skipped safely
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { id: 301, url: 'chrome://extensions', title: 'Extensions' },
  { id: 302, url: 'edge://settings', title: 'Settings' },
  { id: 303, url: 'about:blank', title: 'Blank' },
  { id: 304, url: 'https://github.com/openai/whisper', title: 'GitHub - openai/whisper' }
]);
res = await BG.tidyTabs(1);
assert(res.ok, 'Tidy with internal tabs succeeds');
assertEqual(res.groupedTabs, 1, 'Only non-internal tab grouped');
assertEqual(mock.tabs[0].groupId, -1, 'chrome://extensions stays ungrouped');
assertEqual(mock.tabs[1].groupId, -1, 'edge://settings stays ungrouped');
assertEqual(mock.tabs[2].groupId, -1, 'about:blank stays ungrouped');
assert(mock.tabs[3].groupId !== -1, 'github.com tab grouped');

// =========================================================================
// Additional Tests: Park inactive, Collapse inactive, Ungroup all, Smart sub-groups, Auto-emoji
// =========================================================================
// Park inactive tabs
mock.resetWindow([
  { id: 401, url: 'https://example.com/1', title: 'Normal Inactive' },
  { id: 402, url: 'https://example.com/2', title: 'Active Tab', active: true },
  { id: 403, url: 'https://example.com/3', title: 'Pinned Tab', pinned: true },
  { id: 404, url: 'https://example.com/4', title: 'Playing Audio', audible: true },
  { id: 405, url: 'https://example.com/5', title: '● Unsaved Form' },
  { id: 406, url: 'https://example.com/6', title: 'Report (unsaved)' },
  { id: 407, url: 'chrome://settings', title: 'Chrome Settings' }
]);
res = await BG.parkInactiveTabs(1);
assertEqual(res.parkedCount, 1, 'Only Normal Inactive should be parked');
assertEqual(res.message, 'Parked 1 tab', 'Park message');
assert(mock.tabs[0].discarded === true, 'Normal inactive tab discarded');
assert(mock.tabs[4].discarded === false, 'Leading bullet unsaved tab not discarded');
assert(mock.tabs[5].discarded === false, '(unsaved) tab not discarded');

// Collapse inactive groups + Expand all + Collapse all + Ungroup all (must not learn)
mock.resetAllStorage();
mock.resetWindow([{ id: 500, url: 'https://mail.google.com/', title: 'Gmail', active: true }]);
res = await BG.expandAll(1);
assertEqual(res.message, 'No tab groups in this window.', 'expandAll with no groups');
res = await BG.collapseAll(1);
assertEqual(res.message, 'No tab groups in this window.', 'collapseAll with no groups');

await S.saveState({ settings: { collapseInactiveGroups: true, deepClassifyEnabled: false } });
mock.resetWindow([
  { id: 501, url: 'https://mail.google.com/', title: 'Gmail', active: true },
  { id: 502, url: 'https://www.youtube.com/', title: 'YouTube' }
]);
await BG.tidyTabs(1);
const activeGrpId = mock.tabs[0].groupId;
const inactiveGrpId = mock.tabs[1].groupId;
assertEqual(mock.groups.find((g) => g.id === activeGrpId).collapsed, false, 'Active tab group stays expanded');
assertEqual(mock.groups.find((g) => g.id === inactiveGrpId).collapsed, true, 'Inactive group is collapsed');

res = await BG.expandAll(1);
assertEqual(res.expandedCount, 1, 'expandAll expands the 1 collapsed group');
assertEqual(res.message, 'Expanded 1 group', 'expandAll message');
assert(mock.groups.every((g) => g.collapsed === false), 'All groups expanded');

res = await BG.expandAll(1);
assertEqual(res.expandedCount, 0, 'expandAll is idempotent');
assertEqual(res.message, 'All groups are already expanded.', 'expandAll already expanded message');

res = await BG.collapseAll(1);
assertEqual(res.collapsedCount, 2, 'collapseAll collapses both groups');
assertEqual(res.message, 'Collapsed 2 groups', 'collapseAll message');
assert(mock.groups.every((g) => g.collapsed === true), 'All groups collapsed');

res = await BG.collapseAll(1);
assertEqual(res.collapsedCount, 0, 'collapseAll is idempotent');
assertEqual(res.message, 'All groups are already collapsed.', 'collapseAll already collapsed message');

res = await BG.ungroupAll(1);
assertEqual(res.ungroupedCount, 2, 'Ungrouped 2 tabs');
assertEqual(res.message, 'Ungrouped 2 tabs', 'ungroupAll message');
assertEqual(Object.keys((await S.loadState()).learnedRules).length, 0, 'Expand/Collapse/Ungroup all must not trigger learning');
res = await BG.ungroupAll(1);
assertEqual(res.message, 'No grouped tabs to ungroup.', 'ungroupAll when none grouped');

// GitHub 4+ repo tabs & Other 4+ same-domain auto-picked emoji
mock.resetAllStorage();
mock.resetWindow([
  { url: 'https://github.com/facebook/react/issues/1', title: 'Issue 1' },
  { url: 'https://github.com/facebook/react/issues/2', title: 'Issue 2' },
  { url: 'https://github.com/facebook/react/pulls', title: 'PRs' },
  { url: 'https://github.com/facebook/react/blob/main/README.md', title: 'README' },
  { url: 'https://mygamehub.example/a', title: 'Game A' },
  { url: 'https://mygamehub.example/b', title: 'Game B' },
  { url: 'https://mygamehub.example/c', title: 'Game C' },
  { url: 'https://mygamehub.example/d', title: 'Game D' }
]);
await BG.tidyTabs(1);
assert(mock.groups.some((g) => g.title === '💻 react'), '4+ GitHub repo tabs form 💻 react');
assert(mock.groups.some((g) => g.title === '🎮 Mygamehub'), '4+ Other domain tabs pick keyword emoji 🎮');
assertEqual(C.autoPickEmoji('RandomThing', 'xyz.example'), '🔖', 'Auto-emoji fallback is 🔖');

// Graceful failure if chrome.tabGroups is missing
const savedTabGroups = globalThis.chrome.tabGroups;
delete globalThis.chrome.tabGroups;
res = await BG.tidyTabs(1);
assert(!res.ok && res.message.includes('not available'), 'Graceful failure for tidyTabs when tabGroups unavailable');
res = await BG.expandAll(1);
assert(!res.ok && res.message.includes('not available'), 'Graceful failure for expandAll when tabGroups unavailable');
res = await BG.collapseAll(1);
assert(!res.ok && res.message.includes('not available'), 'Graceful failure for collapseAll when tabGroups unavailable');
globalThis.chrome.tabGroups = savedTabGroups;

// =========================================================================
// Test 8: Public readiness optimizations (single-read loadState, pre-indexed matcher, tracking pruning)
// =========================================================================
mock.resetAllStorage();
await S.initDefaults();
mock.resetStorageGetCalls();
const loaded = await S.loadState();
assertEqual(mock.getStorageGetCalls(), 1, 'loadState() should use a single chrome.storage.local.get call');

assertEqual(C.classifyTab({ url: 'https://music.youtube.com/watch?v=1', title: 'Mix' }, loaded).categoryId, 'music', 'music.youtube.com beats youtube.com');
assertEqual(C.classifyTab({ url: 'https://www.youtube.com/watch?v=1', title: 'Clip' }, loaded).categoryId, 'video', 'youtube.com matches video');
assertEqual(C.classifyTab({ url: 'https://www.google.com/travel/flights', title: 'Flights' }, loaded).categoryId, 'travel', 'google.com/travel path rule matches travel');
assertEqual(C.classifyTab({ url: 'https://www.reddit.com/r/buildapcsales/', title: 'SSD Sale' }, loaded).categoryId, 'deals', 'reddit buildapcsales override matches deals');
assertEqual(C.classifyTab({ url: 'https://www.reddit.com/r/programming/', title: 'Programming' }, loaded).categoryId, 'social', 'reddit general matches social');

mock.resetAllStorage();
mock.resetWindow([{ id: 701, url: 'https://mail.google.com/', title: 'Gmail' }]);
await BG.tidyTabs(1);
const openGrpId = mock.tabs[0].groupId;
const beforePrune = await S.loadState();
await S.saveState({
  tracking: {
    ownedGroups: {
      ...beforePrune.tracking.ownedGroups,
      99991: { title: '🗑️ Stale Group', categoryId: 'other' }
    },
    tabLastGroup: {
      ...beforePrune.tracking.tabLastGroup,
      99992: { groupId: 99991, categoryId: 'other', groupTitle: '🗑️ Stale Group', managed: true }
    }
  }
});
const pruneRes = await BG.pruneStaleTracking();
assertEqual(pruneRes.prunedGroups, 1, 'Pruned 1 stale closed group from tracking');
assertEqual(pruneRes.prunedTabs, 1, 'Pruned 1 stale closed tab from tracking');
const afterPrune = await S.loadState();
assert(afterPrune.tracking.ownedGroups[String(openGrpId)], 'Live group preserved during prune');
assert(afterPrune.tracking.tabLastGroup['701'], 'Live tab preserved during prune');
assert(!afterPrune.tracking.ownedGroups['99991'], 'Stale group deleted from tracking');
assert(!afterPrune.tracking.tabLastGroup['99992'], 'Stale tab deleted from tracking');

// =========================================================================
// Test 9: v1.1.0 Hardening, Thresholds, JSON Merge Backup & 1-Click Undo
// =========================================================================
// 9a. Per-group ungroup routed via background must NOT create learned rules
mock.resetAllStorage();
mock.resetWindow([
  { id: 801, url: 'https://mail.google.com/', title: 'Gmail' },
  { id: 802, url: 'https://docs.google.com/', title: 'Docs' },
  { id: 803, url: 'https://unknown-site.example/', title: 'Unknown' }
]);
await BG.tidyTabs(1);
await flushAsync();
const emailGrp8 = mock.groups.find((g) => g.title === '✉️ Email');
const docsGrp8 = mock.groups.find((g) => g.title === '📄 Documents & Office');
assert(emailGrp8 && docsGrp8, 'Groups created before ungroupGroup test');
res = await BG.ungroupGroup(1, emailGrp8.id);
assertEqual(res.ungroupedCount, 1, 'ungroupGroup ungrouped only the 1 Email tab');
assertEqual(mock.tabs[0].groupId, -1, 'Email tab ungrouped');
assertEqual(mock.tabs[1].groupId, docsGrp8.id, 'Docs tab stayed grouped');
assertEqual(Object.keys((await S.loadState()).learnedRules).length, 0, 'Per-group ungroup must NOT create learned rules');

// 9b. BG.moveTab routes popup drag/move cleanly and marks __ungrouped__ invisible to tidyable badge
res = await BG.moveTab(1, 803, emailGrp8.id);
assert(res.ok, 'moveTab into Email succeeds');
let stMove = await S.loadState();
assertEqual(stMove.learnedRules['unknown-site.example'].categoryId, 'email', 'moveTab teaches learned domain -> email');
res = await BG.moveTab(1, 803, -1);
assert(res.ok, 'moveTab ungroup succeeds');
stMove = await S.loadState();
assertEqual(stMove.learnedRules['unknown-site.example'].categoryId, '__ungrouped__', 'moveTab -1 teaches Leave ungrouped');
assertEqual(C.isTabTidyable(mock.tabs[2], stMove), false, 'Tidyable metric excludes __ungrouped__ learned domains');

// 9c. Configurable Park threshold (default Immediate 0 vs 30 min)
mock.resetAllStorage();
const now = Date.now();
await S.saveState({
  settings: { collapseInactiveGroups: false, deepClassifyEnabled: false, parkThresholdMinutes: 30, suggestionThreshold: 3 }
});
mock.resetWindow([
  { id: 811, url: 'https://example.com/recent', title: 'Recent Tab', lastAccessed: now - 5 * 60 * 1000 },
  { id: 812, url: 'https://example.com/stale', title: 'Stale Tab', lastAccessed: now - 45 * 60 * 1000 }
]);
let stPark = await S.loadState();
assertEqual(C.isTabParkable(mock.tabs[0], 30, now), false, '5m old tab not parkable with 30m threshold');
assertEqual(C.isTabParkable(mock.tabs[1], 30, now), true, '45m old tab parkable with 30m threshold');
res = await BG.parkInactiveTabs(1);
assertEqual(res.parkedCount, 1, 'Only tab older than 30m threshold parked');
assertEqual(mock.tabs[0].discarded, false, 'Recent inactive tab stayed loaded');
assertEqual(mock.tabs[1].discarded, true, 'Stale inactive tab discarded in parallel');

// 9d. Configurable Suggestion sensitivity (Off, 2, 3, 5)
mock.resetAllStorage();
for (let s = 1; s <= 2; s++) {
  mock.resetWindow([{ url: `https://two-session.example/${s}`, title: 'Site' }]);
  await BG.tidyTabs(1);
}
let stSug = await S.loadState();
assertEqual(S.getSuggestions(stSug).length, 0, 'Threshold 3 does not show 2-session domain yet');
await S.saveState({ settings: { ...stSug.settings, suggestionThreshold: 2 } });
stSug = await S.loadState();
assertEqual(S.getSuggestions(stSug).length, 1, 'Threshold 2 surfaces 2-session domain');
await S.saveState({ settings: { ...stSug.settings, suggestionThreshold: 0 } });
stSug = await S.loadState();
assertEqual(S.getSuggestions(stSug).length, 0, 'Threshold 0 (Off) disables suggestions');

// 9e. Non-destructive JSON Export & Merge Import
mock.resetAllStorage();
await S.addCustomRule({ type: 'domain', pattern: 'local.example', categoryId: 'work' });
const localBeforeImport = await S.loadState();
const sampleBackup = S.exportBackup({
  settings: { collapseInactiveGroups: true, parkThresholdMinutes: 60, suggestionThreshold: 5 },
  categories: [
    ...localBeforeImport.categories,
    { id: 'custom-gaming-1', name: 'Gaming', emoji: '🎮', color: 'purple', builtin: false }
  ],
  customRules: [
    ...localBeforeImport.customRules,
    { id: 'imp-1', type: 'domain', pattern: 'store.steampowered.com', categoryId: 'custom-gaming-1' }
  ],
  learnedRules: {
    'imported.example': { domain: 'imported.example', categoryId: 'news', updatedAt: Date.now() }
  }
});
const mergeRes = await S.importBackupMerge(sampleBackup);
assert(mergeRes.ok, 'Merge import succeeds');
assertEqual(mergeRes.addedCategories, 1, 'Merge adds missing custom category');
assertEqual(mergeRes.addedRules, 1, 'Merge adds non-duplicate custom rule');
assertEqual(mergeRes.addedLearned, 1, 'Merge adds imported learned rule');
const afterMerge = await S.loadState();
assert(afterMerge.customRules.some((r) => r.pattern === 'local.example'), 'Existing local rule preserved on merge');
assert(afterMerge.customRules.some((r) => r.pattern === 'store.steampowered.com'), 'Imported rule added');
assertEqual(afterMerge.settings.parkThresholdMinutes, 60, 'Imported parkThresholdMinutes merged');
assertEqual(afterMerge.settings.suggestionThreshold, 5, 'Imported suggestionThreshold merged');
let invalidRejected = false;
try {
  await S.importBackupMerge({ app: 'OtherApp' });
} catch (_) {
  invalidRejected = true;
}
assert(invalidRejected, 'Malformed backup payload must be rejected');

// 9f. 1-Click Undo for Tidy and Close Duplicates
mock.resetAllStorage();
mock.resetWindow([
  { id: 831, url: 'https://mail.google.com/', title: 'Gmail' },
  { id: 832, url: 'https://youtube.com/watch?v=1', title: 'Video 1' },
  { id: 833, url: 'https://youtube.com/watch?v=1&utm_source=x', title: 'Video Dup' }
]);
res = await BG.tidyTabs(1);
assertEqual(res.groupedTabs, 3, '3 tabs grouped before undo');
assert(await BG.getLastUndo(1) !== null, 'Undo entry stored after tidyTabs');
res = await BG.undoLastAction(1);
assert(res.ok && res.actionType === 'tidy', 'undoLastAction reverses tidy');
assertEqual(res.undoneCount, 3, 'All 3 tidied tabs ungrouped by Undo');
assertEqual(mock.tabs.filter((t) => t.groupId === -1).length, 3, 'Tabs are actually ungrouped');
assertEqual(Object.keys((await S.loadState()).learnedRules).length, 0, 'Undo tidy must not create learned rules');

res = await BG.closeDuplicates(1);
assertEqual(res.closedCount, 1, '1 duplicate closed before undo');
assertEqual(mock.tabs.length, 2, '2 tabs open after closing duplicate');
res = await BG.undoLastAction(1);
assert(res.ok && res.actionType === 'closeDuplicates', 'undoLastAction reverses closeDuplicates');
assertEqual(res.restoredCount, 1, '1 closed duplicate recreated');
assertEqual(mock.tabs.length, 3, 'Closed duplicate restored to window');

// =========================================================================
// Test 10: v1.2.0 Session Stashing, One-Shot Restore, Undo-Stash, Close Tab & Backup Merge
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { id: 911, url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Gmail Inbox' },
  { id: 912, url: 'https://mail.google.com/mail/u/0/#sent', title: 'Gmail Sent' },
  { id: 913, url: 'https://docs.google.com/document/d/1', title: 'Project Doc' }
]);
await BG.tidyTabs(1);
const emailGrp10 = mock.groups.find((g) => g.title === '✉️ Email');
assert(emailGrp10, 'Email group created before stash test');

// 10a. Stash Email group -> closes only its 2 tabs, stores 1 stash item, creates 0 learned rules
res = await BG.stashGroup(1, emailGrp10.id);
assert(res.ok, 'stashGroup succeeds');
assertEqual(res.closedCount, 2, 'Closed 2 tabs in stashed Email group');
assertEqual(mock.tabs.length, 1, 'Only Docs tab remains open');
let stStash = await S.loadState();
assertEqual(stStash.stashedGroups.length, 1, '1 group saved in stashedGroups');
assertEqual(stStash.stashedGroups[0].tabs.length, 2, '2 tabs saved in stashed group');
assertEqual(Object.keys(stStash.learnedRules).length, 0, 'Stashing creates 0 learned rules');

// 10b. Undo stash -> recreates group & tabs and pops stash item
res = await BG.undoLastAction(1);
assert(res.ok && res.actionType === 'stashGroup', 'undoLastAction reverses stashGroup');
assertEqual(res.restoredCount, 2, 'Undo restored both stashed tabs');
assertEqual(mock.tabs.length, 3, 'All 3 tabs open again after undo');
stStash = await S.loadState();
assertEqual(stStash.stashedGroups.length, 0, 'Undo pops stashed group from tray');

// 10c. Re-stash and test one-shot restoreStashedGroup
const restoredEmailGrp = mock.groups.find((g) => g.title === '✉️ Email');
res = await BG.stashGroup(1, restoredEmailGrp.id);
const stashId = res.stashId;
assertEqual(mock.tabs.length, 1, 'Tabs closed again on re-stash');
res = await BG.restoreStashedGroup(1, stashId);
assert(res.ok, 'restoreStashedGroup succeeds');
assertEqual(res.restoredCount, 2, 'Restored 2 tabs');
assertEqual(mock.tabs.length, 3, 'Tabs reopened in window');
stStash = await S.loadState();
assertEqual(stStash.stashedGroups.length, 0, 'One-shot restore removes item from stash tray');

// 10d. deleteStashedGroup + closeTab + backup merge of stashedGroups
const tempGrp = mock.groups.find((g) => g.title === '✉️ Email');
const tempStash = await BG.stashGroup(1, tempGrp.id);
const delRes = await BG.deleteStashedGroup(tempStash.stashId);
assert(delRes.ok, 'deleteStashedGroup succeeds');
assertEqual((await S.loadState()).stashedGroups.length, 0, 'Deleted stashed group removed');

const closeRes = await BG.closeTab(913);
assert(closeRes.ok, 'closeTab succeeds');
assertEqual(mock.tabs.length, 0, 'closeTab closed targeted tab');

const backupWithStash = S.exportBackup({
  settings: { collapseInactiveGroups: false, parkThresholdMinutes: 0, suggestionThreshold: 3 },
  categories: (await S.loadState()).categories,
  customRules: [],
  learnedRules: {},
  stashedGroups: [
    {
      id: 'stash-import-1',
      title: '🔬 Research',
      color: 'cyan',
      createdAt: Date.now(),
      tabs: [{ url: 'https://arxiv.org/abs/1', title: 'Paper 1' }]
    }
  ]
});
const stashMergeRes = await S.importBackupMerge(backupWithStash);
assertEqual(stashMergeRes.addedStashed, 1, 'Backup merge imports non-duplicate stashedGroups');
const stashDupMerge = await S.importBackupMerge(backupWithStash);
assertEqual(stashDupMerge.addedStashed, 0, 'Backup merge skips duplicate stashedGroup IDs');

// =========================================================================
// Test 11: v1.3.0 Rule Tester, Sub-group Threshold, Instant Accept Move, Re-Sort, Multi-Window & Autopilot
// =========================================================================
mock.resetAllStorage();
await S.addCustomRule({ type: 'domain', pattern: 'corp-wiki.example', categoryId: 'work' });
let st11 = await S.loadState();

// 11a. Rule Tester explainTabClassification
const exCustom = C.explainTabClassification('corp-wiki.example/page', 'Wiki', st11);
assert(!exCustom.skipped && exCustom.categoryId === 'work' && exCustom.reason === 'Custom rule', 'Rule Tester explains custom rule');
const exDomain = C.explainTabClassification('https://mail.google.com/mail/u/0/#inbox', 'Inbox', st11);
assert(!exDomain.skipped && exDomain.categoryId === 'email' && exDomain.reason === 'Built-in domain list', 'Rule Tester explains built-in domain');
const exInternal = C.explainTabClassification('chrome://extensions', 'Extensions', st11);
assert(exInternal.skipped && exInternal.source === 'internal', 'Rule Tester marks internal pages skipped');

// 11b. Configurable smartSubgroupThreshold (0 = Off, 3 = splits at 3)
mock.resetAllStorage();
mock.resetWindow([
  { url: 'https://github.com/vercel/next.js/issues/1', title: 'Issue 1' },
  { url: 'https://github.com/vercel/next.js/issues/2', title: 'Issue 2' },
  { url: 'https://github.com/vercel/next.js/pulls', title: 'PRs' }
]);
await S.saveState({ settings: { ...(await S.loadState()).settings, smartSubgroupThreshold: 0 } });
await BG.tidyTabs(1, 'window');
assert(!mock.groups.some((g) => g.title === '💻 next.js'), 'smartSubgroupThreshold=0 keeps tabs in Dev & Code');
mock.resetWindow([
  { url: 'https://github.com/vercel/next.js/issues/1', title: 'Issue 1' },
  { url: 'https://github.com/vercel/next.js/issues/2', title: 'Issue 2' },
  { url: 'https://github.com/vercel/next.js/pulls', title: 'PRs' }
]);
await S.saveState({ settings: { ...(await S.loadState()).settings, smartSubgroupThreshold: 3 } });
await BG.tidyTabs(1, 'window');
assert(mock.groups.some((g) => g.title === '💻 next.js'), 'smartSubgroupThreshold=3 splits 3 repo tabs');

// 11c. Instant Move on Suggestion Accept
mock.resetAllStorage();
mock.resetWindow([
  { id: 951, url: 'https://newportal.example/a', title: 'Portal A' },
  { id: 952, url: 'https://newportal.example/b', title: 'Portal B' }
]);
await BG.tidyTabs(1, 'window');
assertEqual(mock.groups.find((g) => g.id === mock.tabs[0].groupId).title, '🔖 Other', 'Starts in Other');
const acceptRes = await BG.acceptSuggestion(1, 'newportal.example', 'work');
assert(acceptRes.ok && acceptRes.movedCount === 2, 'acceptSuggestion immediately moves both open matching tabs');
assertEqual(mock.groups.find((g) => g.id === mock.tabs[0].groupId).title, '🤝 Work & Collaboration', 'Tabs moved into Work & Collaboration');

// 11d. Re-sort & Alphabetical ordering after new custom rule
await S.addCustomRule({ type: 'domain', pattern: 'z-docs.example', categoryId: 'documents' });
mock.resetWindow([
  { id: 961, url: 'https://youtube.com/watch?v=1', title: 'Zebra Video' },
  { id: 962, url: 'https://z-docs.example/spec', title: 'Alpha Spec' }
]);
await BG.tidyTabs(1, 'window');
const resortRes = await BG.reSortWindow(1, 'window');
assert(resortRes.ok && resortRes.sortedTabs === 2, 'reSortWindow sorts grouped tabs');
assertEqual(mock.tabs[0].title, 'Alpha Spec', 'Alphabetical Re-sort puts Documents & Office before Video & Streaming');

// 11e. All Windows Close Duplicates + Undo across multiple windows
mock.resetAllStorage();
mock.resetWindow([
  { id: 971, windowId: 1, url: 'https://example.org/shared?utm_source=a', title: 'Win1 Active', active: true },
  { id: 972, windowId: 2, url: 'https://example.org/shared#frag', title: 'Win2 Dup' }
]);
const dupAllRes = await BG.closeDuplicates(1, 'all');
assertEqual(dupAllRes.closedCount, 1, 'All-windows closeDuplicates closes cross-window duplicate');
assertEqual(mock.tabs.length, 1, '1 tab remains after cross-window deduplication');
const undoDupAll = await BG.undoLastAction(1);
assert(undoDupAll.ok && undoDupAll.restoredCount === 1, 'Undo restores cross-window duplicate');
assertEqual(mock.tabs[1].windowId, 2, 'Restored duplicate returns to original windowId 2');

// 11f. Scheduled Auto-Park alarm & 15-minute safety floor
mock.resetAllStorage();
await BG.syncAutoParkAlarm(true);
assert(mock.getAlarms().has('tabtidy-auto-park'), 'syncAutoParkAlarm registers alarm when enabled');
const now11 = Date.now();
await S.saveState({ settings: { ...(await S.loadState()).settings, parkThresholdMinutes: 0, autoParkEnabled: true } });
mock.resetWindow([
  { id: 981, url: 'https://example.com/fresh', title: 'Fresh 5m', lastAccessed: now11 - 5 * 60 * 1000 },
  { id: 982, url: 'https://example.com/old', title: 'Old 25m', lastAccessed: now11 - 25 * 60 * 1000 }
]);
const autoParkRes = await BG.handleAutoParkAlarm();
assertEqual(autoParkRes.parkedCount, 1, 'Scheduled Auto-Park enforces 15m safety floor even when threshold is Immediate');
assertEqual(mock.tabs[0].discarded, false, '5m tab protected by 15m auto-park floor');
assertEqual(mock.tabs[1].discarded, true, '25m tab parked by Scheduled Auto-Park');
await BG.syncAutoParkAlarm(false);
assert(!mock.getAlarms().has('tabtidy-auto-park'), 'syncAutoParkAlarm clears alarm when disabled');

print('ALL TABTIDY AUTOMATED TESTS PASSED!');
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  if (typeof process !== 'undefined' && typeof process.exit === 'function') {
    process.exit(1);
  }
  throw err;
});
