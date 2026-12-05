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
  const tabs = [];
  const groups = [];
  const listeners = {
    onInstalled: [],
    onStartup: [],
    onMessage: [],
    onCommand: [],
    tabsOnUpdated: [],
    tabsOnRemoved: [],
    tabGroupsOnRemoved: [],
    tabGroupsOnUpdated: []
  };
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
      }
    },
    windows: {
      getLastFocused: (_opts, cb) => cb({ id: 1 }),
      getCurrent: (_opts, cb) => cb({ id: 1 })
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
        windowId: 1,
        index: idx,
        url: def.url,
        title: def.title || '',
        pinned: Boolean(def.pinned),
        active: Boolean(def.active),
        audible: Boolean(def.audible),
        discarded: Boolean(def.discarded),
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

print('ALL TABTIDY AUTOMATED TESTS PASSED!');
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  if (typeof process !== 'undefined' && typeof process.exit === 'function') {
    process.exit(1);
  }
  throw err;
});
