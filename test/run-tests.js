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

let assertionCount = 0;

function assert(condition, message) {
  assertionCount += 1;
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertEqual(actual, expected, message) {
  assertionCount += 1;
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
    tabsOnActivated: [],
    tabsOnRemoved: [],
    tabGroupsOnRemoved: [],
    tabGroupsOnUpdated: []
  };
  const activeAlarms = new Map();
  let storageGetCalls = 0;
  let tabGroupsMoveCalls = 0;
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
      onActivated: { addListener: (fn) => listeners.tabsOnActivated.push(fn) },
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
        if (ids.length === 0) {
          if (cb) cb(clone(tabs));
          return;
        }
        const firstTab = tabs.find((t) => t.id === ids[0]);
        const wid = (props && props.windowId != null) ? props.windowId : (firstTab ? firstTab.windowId : 1);
        const winTabs = tabs.filter((t) => t.windowId === wid);
        const otherTabs = tabs.filter((t) => t.windowId !== wid);
        let targetIdx = typeof (props && props.index) === 'number' ? props.index : winTabs.length;
        if (targetIdx < 0) targetIdx = winTabs.length;
        for (const id of ids) {
          const curIdx = winTabs.findIndex((t) => t.id === id);
          if (curIdx === -1) continue;
          const [item] = winTabs.splice(curIdx, 1);
          const bounded = Math.max(0, Math.min(targetIdx, winTabs.length));
          winTabs.splice(bounded, 0, item);
          targetIdx = bounded + 1;
        }
        winTabs.forEach((t, i) => { t.index = i; });
        tabs.length = 0;
        tabs.push(...winTabs, ...otherTabs);
        if (cb) cb(clone(winTabs));
      },
      create: (props, cb) => {
        const wid = props.windowId || 1;
        const winCount = tabs.filter((t) => t.windowId === wid).length;
        const tab = {
          id: nextTabId++,
          windowId: wid,
          index: winCount,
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
      },
      move: (gid, props, cb) => {
        tabGroupsMoveCalls += 1;
        const g = groups.find((x) => x.id === gid);
        if (!g) {
          if (cb) cb(null);
          return;
        }
        const groupTabIds = tabs
          .filter((t) => t.groupId === gid && t.windowId === g.windowId)
          .map((t) => t.id);
        if (groupTabIds.length > 0) {
          chrome.tabs.move(groupTabIds, { windowId: g.windowId, index: props && props.index });
        }
        if (cb) cb(clone(g));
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

  function simulateTabActivated(tabId) {
    const tab = tabs.find((t) => t.id === tabId);
    assert(tab, `Tab ${tabId} must exist to simulate activation`);
    for (const t of tabs) {
      if (t.windowId === tab.windowId) {
        t.active = t.id === tabId;
      }
    }
    for (const fn of listeners.tabsOnActivated) {
      fn({ tabId: tab.id, windowId: tab.windowId });
    }
  }

  function createManualGroup(windowId, title, color, tabIds, collapsed) {
    const gid = nextGroupId++;
    const grp = {
      id: gid,
      windowId: windowId || 1,
      title: title || '',
      color: color || 'grey',
      collapsed: Boolean(collapsed)
    };
    groups.push(grp);
    for (const tid of tabIds || []) {
      const t = tabs.find((x) => x.id === tid);
      if (t) t.groupId = gid;
    }
    return grp;
  }

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      const handler = listeners.onMessage[0];
      if (!handler) {
        reject(new Error('No onMessage listener registered'));
        return;
      }
      handler(message, {}, (response) => resolve(response));
    });
  }

  function resetAllStorage() {
    for (const k of Object.keys(storageData)) delete storageData[k];
    for (const k of Object.keys(sessionData)) delete sessionData[k];
    storageGetCalls = 0;
    tabGroupsMoveCalls = 0;
  }

  return {
    chrome,
    tabs,
    groups,
    storageData,
    sessionData,
    mockMetadataByTabId,
    setGrantedPermissions: (val) => { grantedPermissions = val; },
    getStorageGetCalls: () => storageGetCalls,
    resetStorageGetCalls: () => { storageGetCalls = 0; },
    getTabGroupsMoveCalls: () => tabGroupsMoveCalls,
    resetTabGroupsMoveCalls: () => { tabGroupsMoveCalls = 0; },
    getAlarms: () => activeAlarms,
    resetWindow,
    simulateUserDrag,
    simulateTabActivated,
    createManualGroup,
    sendMessage,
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
assertEqual(C.BUILTIN_CATEGORIES.length, 21, 'Should have 21 built-in categories');
const searchBuiltinIdx = C.BUILTIN_CATEGORIES.findIndex((c) => c.id === 'search');
const otherBuiltinIdx = C.BUILTIN_CATEGORIES.findIndex((c) => c.id === 'other');
assert(searchBuiltinIdx !== -1 && searchBuiltinIdx === otherBuiltinIdx - 1, 'Search built-in category placed immediately before Other');
assertEqual(C.BUILTIN_CATEGORIES[searchBuiltinIdx].emoji, '🔍', 'Search emoji is 🔍');
assertEqual(C.BUILTIN_CATEGORIES[searchBuiltinIdx].name, 'Search', 'Search name is Search');
assertEqual(C.BUILTIN_CATEGORIES[searchBuiltinIdx].color, 'cyan', 'Search color is cyan');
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

// =========================================================================
// Test 12: v1.4.0 Classifier Overhaul (Search, Domain Fixes, Multi-Purpose, Hostname-Only & __ungrouped__)
// =========================================================================
mock.resetAllStorage();
const st12 = await S.loadState();

// 12a. New 🔍 Search category vs preserved specialized Google domains/paths
assertEqual(C.classifyTab({ url: 'https://www.google.com/search?q=tabtidy', title: 'tabtidy - Google Search' }, st12).categoryId, 'search', 'google.com/search -> search');
assertEqual(C.classifyTab({ url: 'https://www.bing.com/search?q=chrome+extensions', title: 'Bing' }, st12).categoryId, 'search', 'bing.com -> search');
assertEqual(C.classifyTab({ url: 'https://duckduckgo.com/?q=privacy', title: 'DuckDuckGo' }, st12).categoryId, 'search', 'duckduckgo.com -> search');
assertEqual(C.classifyTab({ url: 'https://kagi.com/search?q=web', title: 'Kagi Search' }, st12).categoryId, 'search', 'kagi.com -> search');
assertEqual(C.classifyTab({ url: 'https://search.brave.com/search?q=fast', title: 'Brave Search' }, st12).categoryId, 'search', 'search.brave.com -> search');

assertEqual(C.classifyTab({ url: 'https://www.google.com/travel/hotels', title: 'Google Travel' }, st12).categoryId, 'travel', 'google.com/travel preserved -> travel');
assertEqual(C.classifyTab({ url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Gmail' }, st12).categoryId, 'email', 'mail.google.com preserved -> email');
assertEqual(C.classifyTab({ url: 'https://scholar.google.com/scholar?q=transformers', title: 'Google Scholar' }, st12).categoryId, 'research', 'scholar.google.com preserved -> research');
assertEqual(C.classifyTab({ url: 'https://maps.google.com/maps?q=tokyo', title: 'Google Maps' }, st12).categoryId, 'travel', 'maps.google.com preserved -> travel');
assertEqual(C.classifyTab({ url: 'https://calendar.google.com/calendar/r', title: 'Google Calendar' }, st12).categoryId, 'work', 'calendar.google.com -> work');
assertEqual(C.classifyTab({ url: 'https://gemini.google.com/app', title: 'Gemini' }, st12).categoryId, 'ai', 'gemini.google.com preserved -> ai');
assertEqual(C.classifyTab({ url: 'https://docs.google.com/document/d/1', title: 'Doc' }, st12).categoryId, 'documents', 'docs.google.com preserved -> documents');

// 12b. Audited DOMAIN_TABLE fixes: Atlassian split, localhost/127.0.0.1, modern AI/dev/social domains
assertEqual(C.classifyTab({ url: 'https://acme.atlassian.net/browse/PROJ-42', title: 'PROJ-42' }, st12).categoryId, 'work', 'atlassian.net Jira -> work');
assertEqual(C.classifyTab({ url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/1', title: 'Confluence' }, st12).categoryId, 'sharepoint', 'subdomain atlassian.net/wiki -> sharepoint');
assertEqual(C.classifyTab({ url: 'https://atlassian.net/wiki', title: 'Wiki' }, st12).categoryId, 'sharepoint', 'root atlassian.net/wiki -> sharepoint');
assertEqual(C.classifyTab({ url: 'http://localhost:3000/dashboard', title: 'Local App' }, st12).categoryId, 'dev', 'localhost -> dev');
assertEqual(C.classifyTab({ url: 'http://127.0.0.1:8080/health', title: 'Local API' }, st12).categoryId, 'dev', '127.0.0.1 -> dev');

for (const aiUrl of ['https://x.ai/', 'https://grok.com/chat', 'https://chat.deepseek.com/']) {
  assertEqual(C.classifyTab({ url: aiUrl, title: 'AI' }, st12).categoryId, 'ai', `${aiUrl} -> ai`);
}
for (const devUrl of ['https://cursor.com/', 'https://v0.dev/', 'https://supabase.com/dashboard', 'https://dash.cloudflare.com/', 'https://aws.amazon.com/s3/', 'https://cloud.google.com/run']) {
  assertEqual(C.classifyTab({ url: devUrl, title: 'Dev' }, st12).categoryId, 'dev', `${devUrl} -> dev`);
}
for (const socUrl of ['https://whatsapp.com/', 'https://web.whatsapp.com/', 'https://web.telegram.org/']) {
  assertEqual(C.classifyTab({ url: socUrl, title: 'Chat' }, st12).categoryId, 'social', `${socUrl} -> social`);
}

// 12c. MULTI_PURPOSE_DOMAINS + isMultiPurposeDomain
assert(C.MULTI_PURPOSE_DOMAINS instanceof Set, 'MULTI_PURPOSE_DOMAINS is a Set');
assert(C.MULTI_PURPOSE_DOMAINS.size >= 20, 'MULTI_PURPOSE_DOMAINS contains curated broad hosts');
for (const mp of ['google.com', 'www.google.com', 'youtube.com', 'm.youtube.com', 'reddit.com', 'docs.google.com', 'github.com', 'amazon.com', 'wikipedia.org', 'x.com', 'kagi.com']) {
  assertEqual(C.isMultiPurposeDomain(mp), true, `isMultiPurposeDomain(${mp}) is true`);
}
for (const focused of ['mail.google.com', 'chase.com', 'obscure-vendor.example', 'linear.app', '', null]) {
  assertEqual(C.isMultiPurposeDomain(focused), false, `isMultiPurposeDomain(${focused}) is false`);
}

// 12d. Hostname-only domain custom rule matching (must NOT match URL path or query)
const hostOnlyState = {
  ...st12,
  customRules: [{ id: 'r-host', type: 'domain', pattern: 'acme', categoryId: 'work' }]
};
assertEqual(C.classifyTab({ url: 'https://portal.acme.com/home', title: 'Portal' }, hostOnlyState).categoryId, 'work', 'domain custom rule matches hostname');
assertEqual(C.classifyTab({ url: 'https://example.org/acme/docs', title: 'Path Only' }, hostOnlyState).categoryId, 'other', 'domain custom rule must NOT match URL path');
assertEqual(C.classifyTab({ url: 'https://example.org/search?q=acme', title: 'Query Only' }, hostOnlyState).categoryId, 'other', 'domain custom rule must NOT match URL query');

// 12e. Custom rule categoryId: '__ungrouped__' + explainTabClassification
const ungroupRuleState = {
  ...st12,
  customRules: [{ id: 'r-ungroup', type: 'domain', pattern: 'keep-loose.example', categoryId: '__ungrouped__' }],
  learnedRules: { 'learned-loose.example': { domain: 'learned-loose.example', categoryId: '__ungrouped__', updatedAt: Date.now() } }
};
const clsUngroup = C.classifyTab({ url: 'https://keep-loose.example/page', title: 'Loose' }, ungroupRuleState);
assertEqual(clsUngroup.categoryId, '__ungrouped__', 'Custom __ungrouped__ rule returns __ungrouped__');
assertEqual(clsUngroup.source, 'custom', 'Custom __ungrouped__ rule has source custom');
assertEqual(C.isTabTidyable({ url: 'https://keep-loose.example/page', title: 'Loose', pinned: false, groupId: -1 }, ungroupRuleState), false, 'isTabTidyable excludes custom __ungrouped__ tabs');
const planUngroup = C.planGrouping([{ id: 1, url: 'https://keep-loose.example/page', title: 'Loose', pinned: false, groupId: -1 }], ungroupRuleState, [], null);
assertEqual(planUngroup.assignments.length, 0, 'planGrouping skips custom __ungrouped__ tabs');

const exCustomUngroup = C.explainTabClassification('https://keep-loose.example/page', 'Loose', ungroupRuleState);
assertEqual(exCustomUngroup.skipped, true, 'explainTabClassification marks custom __ungrouped__ as skipped');
assertEqual(exCustomUngroup.categoryId, '__ungrouped__', 'explainTabClassification keeps __ungrouped__ categoryId');
assertEqual(exCustomUngroup.source, 'custom', 'explainTabClassification source is custom');
assertEqual(exCustomUngroup.reason, 'Custom rule: Leave ungrouped', 'explainTabClassification reason for custom __ungrouped__');

const exLearnedUngroup = C.explainTabClassification('https://learned-loose.example/page', 'Loose', ungroupRuleState);
assertEqual(exLearnedUngroup.skipped, true, 'explainTabClassification marks learned __ungrouped__ as skipped');
assertEqual(exLearnedUngroup.source, 'learned', 'explainTabClassification source is learned');
assertEqual(exLearnedUngroup.reason, 'Learned rule: Leave ungrouped', 'explainTabClassification reason for learned __ungrouped__');

// =========================================================================
// Test 13: v1.4.0 Storage Upgrades (mergeCategories, Stash Pin/Remove, Learned Edit/Promote, Backup Merge)
// =========================================================================
mock.resetAllStorage();

// 13a. mergeCategories upgrades v1.3.0 categories to include search & preserves customizations
const legacyV13Categories = C.BUILTIN_CATEGORIES
  .filter((c) => c.id !== 'search')
  .map((c) => (c.id === 'email' ? { ...c, emoji: '📧', color: 'purple' } : { ...c }));
legacyV13Categories.push({ id: 'custom-side-project', name: 'Side Project', emoji: '🚀', color: 'pink', builtin: false });

const mergedCats = S.mergeCategories(legacyV13Categories);
assertEqual(mergedCats.length, 22, 'mergeCategories upgrades 20 built-ins + 1 custom to 21 built-ins + 1 custom');
const mergedSearchIdx = mergedCats.findIndex((c) => c.id === 'search');
const mergedOtherIdx = mergedCats.findIndex((c) => c.id === 'other');
assert(mergedSearchIdx !== -1 && mergedSearchIdx === mergedOtherIdx - 1, 'mergeCategories inserts search right before other');
assertEqual(mergedCats.find((c) => c.id === 'email').emoji, '📧', 'mergeCategories preserves custom emoji on existing built-in');
assertEqual(mergedCats.find((c) => c.id === 'email').color, 'purple', 'mergeCategories preserves custom color on existing built-in');
assert(mergedCats.some((c) => c.id === 'custom-side-project' && !c.builtin), 'mergeCategories preserves custom categories');

mock.storageData.initialized = true;
mock.storageData.categories = legacyV13Categories;
await S.initDefaults();
assert(mock.storageData.categories.some((c) => c.id === 'search'), 'initDefaults persists newly added search built-in category');

// 13b. pinned on stashed groups + togglePinStashedGroup + removeTabFromStashedGroup
mock.resetAllStorage();
const stashDefault = await S.addStashedGroup({
  id: 'stash-ws-1',
  title: '☀️ Morning Standup',
  color: 'yellow',
  tabs: [
    { url: 'https://linear.app/team/board', title: 'Board' },
    { url: 'https://calendar.google.com/calendar/r', title: 'Calendar' }
  ]
});
assertEqual(stashDefault.pinned, false, 'Stashed group defaults to pinned: false');
const pinnedOn = await S.togglePinStashedGroup('stash-ws-1');
assert(pinnedOn && pinnedOn.pinned === true, 'togglePinStashedGroup pins stash');
const pinnedOff = await S.togglePinStashedGroup('stash-ws-1');
assert(pinnedOff && pinnedOff.pinned === false, 'togglePinStashedGroup unpins stash');
assertEqual(await S.togglePinStashedGroup('nonexistent-id'), null, 'togglePinStashedGroup returns null for unknown ID');

const rmFirst = await S.removeTabFromStashedGroup('stash-ws-1', 0);
assert(rmFirst && !rmFirst.deletedGroup && rmFirst.group.tabs.length === 1, 'removeTabFromStashedGroup removes single tab');
assertEqual(rmFirst.removedTab.url, 'https://linear.app/team/board', 'removeTabFromStashedGroup returns removed tab');
assertEqual(await S.removeTabFromStashedGroup('stash-ws-1', 5), null, 'removeTabFromStashedGroup rejects out-of-range index');
const rmLast = await S.removeTabFromStashedGroup('stash-ws-1', 0);
assert(rmLast && rmLast.deletedGroup === true && rmLast.group === null, 'Removing last tab deletes stashed group');
assertEqual((await S.loadState()).stashedGroups.length, 0, 'Empty stashed group removed from storage');

// 13c. updateLearnedRule + promoteLearnedRuleToCustom
mock.resetAllStorage();
await S.setLearnedRule('vendor.example', { categoryId: 'other', customGroupTitle: '✨ Temp', customGroupColor: 'pink' });
const updatedLearned = await S.updateLearnedRule('vendor.example', { categoryId: 'dev' });
assert(updatedLearned && updatedLearned.categoryId === 'dev', 'updateLearnedRule updates categoryId');
assertEqual(updatedLearned.customGroupTitle, '', 'updateLearnedRule clears stale customGroupTitle when changing categoryId');
assertEqual(updatedLearned.customGroupColor, '', 'updateLearnedRule clears stale customGroupColor when changing categoryId');
assertEqual(await S.updateLearnedRule('missing.example', { categoryId: 'work' }), null, 'updateLearnedRule returns null for missing domain');

await S.updateLearnedRule('vendor.example', { categoryId: '__ungrouped__' });
const promotedRule = await S.promoteLearnedRuleToCustom('vendor.example');
assert(promotedRule && promotedRule.type === 'domain' && promotedRule.pattern === 'vendor.example' && promotedRule.categoryId === '__ungrouped__', 'promoteLearnedRuleToCustom creates domain custom rule preserving __ungrouped__');
let stProm = await S.loadState();
assert(!stProm.learnedRules['vendor.example'], 'promoteLearnedRuleToCustom removes learned rule');
assert(stProm.customRules.some((r) => r.type === 'domain' && r.pattern === 'vendor.example' && r.categoryId === '__ungrouped__'), 'Promoted custom rule persisted');

// Re-promoting updates existing domain custom rule rather than duplicating
await S.setLearnedRule('vendor.example', { categoryId: 'work' });
const promotedUpdate = await S.promoteLearnedRuleToCustom('vendor.example');
assertEqual(promotedUpdate.categoryId, 'work', 'promoteLearnedRuleToCustom updates existing custom rule categoryId');
stProm = await S.loadState();
assertEqual(stProm.customRules.filter((r) => r.type === 'domain' && r.pattern === 'vendor.example').length, 1, 'No duplicate domain custom rules created on re-promote');
assertEqual(await S.promoteLearnedRuleToCustom('missing.example'), null, 'promoteLearnedRuleToCustom returns null for missing domain');

// Promoting an ephemeral custom-group learned rule creates/reuses a matching category instead of downgrading to 'other'
const catCountBeforeProm = (await S.loadState()).categories.length;
await S.setLearnedRule('japan-hotels.example', { categoryId: 'other', customGroupTitle: '🗼 Trip to Japan', customGroupColor: 'orange' });
const promotedEph1 = await S.promoteLearnedRuleToCustom('japan-hotels.example');
assert(promotedEph1 && promotedEph1.categoryId !== 'other' && promotedEph1.categoryId.startsWith('custom-'), 'Promoting ephemeral learned rule creates a custom category instead of downgrading to other');
let stEphProm = await S.loadState();
assertEqual(stEphProm.categories.length, catCountBeforeProm + 1, 'One matching custom category created on promote');
const createdTripCat = stEphProm.categories.find((c) => c.id === promotedEph1.categoryId);
assert(createdTripCat && createdTripCat.name === 'Trip to Japan' && createdTripCat.emoji === '🗼' && createdTripCat.color === 'orange', 'Created category preserves stripped name, emoji, and color');

await S.setLearnedRule('japan-rail.example', { categoryId: 'other', customGroupTitle: '🗼 Trip to Japan', customGroupColor: 'orange' });
const promotedEph2 = await S.promoteLearnedRuleToCustom('japan-rail.example');
assertEqual(promotedEph2.categoryId, promotedEph1.categoryId, 'Promoting a second domain with the same customGroupTitle reuses existing category');
stEphProm = await S.loadState();
assertEqual(stEphProm.categories.length, catCountBeforeProm + 1, 'No duplicate category created when reusing matching category on promote');

// 13d. importBackupMerge handling __ungrouped__ custom rules and pinned stashed groups
mock.resetAllStorage();
const base13 = await S.loadState();
const v14Backup = S.exportBackup({
  settings: base13.settings,
  categories: base13.categories,
  customRules: [
    { id: 'imp-ungroup', type: 'domain', pattern: 'always-loose.example', categoryId: '__ungrouped__' }
  ],
  learnedRules: {},
  stashedGroups: [
    {
      id: 'stash-pinned-1',
      title: '🚀 Daily Launch',
      color: 'blue',
      createdAt: Date.now(),
      pinned: true,
      tabs: [{ url: 'https://github.com/', title: 'GitHub' }]
    },
    {
      id: 'stash-unpinned-1',
      title: '📦 Temp',
      color: 'grey',
      createdAt: Date.now(),
      pinned: false,
      tabs: [{ url: 'https://example.org/', title: 'Example' }]
    }
  ]
});
const merge14 = await S.importBackupMerge(v14Backup);
assert(merge14.ok && merge14.addedRules === 1 && merge14.addedStashed === 2, 'importBackupMerge imports __ungrouped__ rule and pinned/unpinned stashes');
const afterMerge14 = await S.loadState();
assert(afterMerge14.customRules.some((r) => r.pattern === 'always-loose.example' && r.categoryId === '__ungrouped__'), '__ungrouped__ custom rule imported cleanly');
assertEqual(afterMerge14.stashedGroups.find((g) => g.id === 'stash-pinned-1').pinned, true, 'Imported pinned workspace keeps pinned: true');
assertEqual(afterMerge14.stashedGroups.find((g) => g.id === 'stash-unpinned-1').pinned, false, 'Imported unpinned stash keeps pinned: false');

// =========================================================================
// Test 14: v1.4.0 moveTab, Multi-Purpose Learning Guards, Multi-Window Controls & Group Actions
// =========================================================================
mock.resetAllStorage();
mock.resetWindow([
  { id: 1401, url: 'https://focused-app.example/1', title: 'Focused 1' },
  { id: 1402, url: 'https://focused-app.example/2', title: 'Focused 2' },
  { id: 1403, url: 'https://www.google.com/search?q=flights', title: 'Google Search' },
  { id: 1404, url: 'https://trip-hotel.example/tokyo', title: 'Tokyo Hotel' },
  { id: 1405, url: 'https://client-portal.example/acme', title: 'Client Portal' },
  { id: 1406, url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Gmail' }
]);
await BG.tidyTabs(1);
const emailGrp14 = mock.groups.find((g) => g.title === '✉️ Email');
assert(emailGrp14, 'Email group created');

// 14a-i. Move to open group with learn: false
res = await BG.moveTab({ windowId: 1, tabId: 1401, targetGroupId: emailGrp14.id, learn: false });
assert(res.ok && res.groupId === emailGrp14.id && res.learnedDomain === '', 'moveTab learn: false moves tab without learning');
assert(!((await S.loadState()).learnedRules['focused-app.example']), 'learn: false writes no learnedRule');

// 14a-ii. Move to unopened targetCategoryId (auto-creates Chromium group) with learn: true
assert(!mock.groups.some((g) => g.title === '🤖 AI Tools'), 'AI Tools not yet open');
res = await BG.moveTab({ windowId: 1, tabId: 1402, targetCategoryId: 'ai', learn: true });
assert(res.ok && res.categoryId === 'ai' && res.groupTitle === '🤖 AI Tools' && res.learnedDomain === 'focused-app.example', 'moveTab targetCategoryId auto-creates group and returns learnedDomain');
const aiGrp14 = mock.groups.find((g) => g.id === res.groupId);
assert(aiGrp14 && aiGrp14.title === '🤖 AI Tools' && aiGrp14.color === 'purple', 'Auto-created group has formatted title and category color');
assertEqual((await S.loadState()).tracking.ownedGroups[String(aiGrp14.id)].categoryId, 'ai', 'Auto-created category group recorded in ownedGroups');
assertEqual((await S.loadState()).learnedRules['focused-app.example'].categoryId, 'ai', 'Learned rule saved for focused-app.example');

// Moving another tab to already-open targetCategoryId reuses the open group
const reuseRes = await BG.moveTab({ windowId: 1, tabId: 1401, targetCategoryId: 'ai', learn: false });
assertEqual(reuseRes.groupId, aiGrp14.id, 'targetCategoryId reuses existing open group');

// 14a-iii. deleteLearnedRule (direct & via runtime.onMessage) forgets rule without reverting tab group
const forgetRes = await mock.sendMessage({ action: 'deleteLearnedRule', domain: 'focused-app.example' });
assert(forgetRes.ok, 'deleteLearnedRule message succeeds');
assert(!((await S.loadState()).learnedRules['focused-app.example']), 'deleteLearnedRule removes learned rule');
assertEqual(mock.tabs.find((t) => t.id === 1402).groupId, aiGrp14.id, 'deleteLearnedRule does NOT revert tab move');

// 14a-iv. Multi-purpose domain default (learn omitted -> false) vs explicit learn: true
res = await BG.moveTab({ windowId: 1, tabId: 1403, targetCategoryId: 'travel' });
assert(res.ok && res.learnedDomain === '', 'Multi-purpose domain google.com skips learning by default');
assert(!((await S.loadState()).learnedRules['google.com']), 'google.com not added to learnedRules by default');
res = await BG.moveTab({ windowId: 1, tabId: 1403, targetCategoryId: 'travel', learn: true });
assert(res.ok && res.learnedDomain === 'google.com', 'Multi-purpose domain learns when learn: true explicitly set');
assertEqual((await S.loadState()).learnedRules['google.com'].categoryId, 'travel', 'Explicit learn: true writes learnedRule for google.com');
await BG.deleteLearnedRule('google.com');

// 14a-v. newGroup ephemeral (saveAsCategory: false) vs persistent (saveAsCategory: true)
const catCountBefore = (await S.loadState()).categories.length;
const ephRes = await BG.moveTab({
  windowId: 1,
  tabId: 1404,
  newGroup: { name: 'Trip to Japan', color: 'orange', emoji: '🗼', saveAsCategory: false },
  learn: true
});
assert(ephRes.ok && ephRes.groupTitle === '🗼 Trip to Japan' && ephRes.learnedDomain === 'trip-hotel.example', 'Ephemeral newGroup created');
let st14 = await S.loadState();
assertEqual(st14.categories.length, catCountBefore, 'Ephemeral newGroup does NOT add a permanent Category');
assert(!st14.tracking.ownedGroups[String(ephRes.groupId)], 'Ephemeral newGroup is NOT added to ownedGroups');
assertEqual(st14.learnedRules['trip-hotel.example'].customGroupTitle, '🗼 Trip to Japan', 'Ephemeral learned rule stores customGroupTitle');
assertEqual(st14.learnedRules['trip-hotel.example'].customGroupColor, 'orange', 'Ephemeral learned rule stores customGroupColor');

const persRes = await BG.moveTab({
  windowId: 1,
  tabId: 1405,
  newGroup: { name: 'Client Ops', color: 'green', emoji: '💼', saveAsCategory: true },
  learn: true
});
assert(persRes.ok && persRes.groupTitle === '💼 Client Ops' && persRes.categoryId.startsWith('custom-'), 'Persistent newGroup creates custom category');
st14 = await S.loadState();
assertEqual(st14.categories.length, catCountBefore + 1, 'saveAsCategory: true adds permanent Category');
assertEqual(st14.tracking.ownedGroups[String(persRes.groupId)].categoryId, persRes.categoryId, 'saveAsCategory: true records group in ownedGroups');
assertEqual(st14.learnedRules['client-portal.example'].categoryId, persRes.categoryId, 'saveAsCategory: true learns new custom categoryId');

// 14b. handleUserGroupChange (tab-strip drag) skips MULTI_PURPOSE_DOMAINS, learns focused domains
mock.resetAllStorage();
mock.resetWindow([
  { id: 1421, url: 'https://www.youtube.com/watch?v=abc', title: 'Tutorial' },
  { id: 1422, url: 'https://custom-erp.example/orders', title: 'ERP' },
  { id: 1423, url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Gmail' }
]);
await BG.tidyTabs(1);
const emailGrpDrag = mock.groups.find((g) => g.title === '✉️ Email');
mock.simulateUserDrag(1421, emailGrpDrag.id);
mock.simulateUserDrag(1422, emailGrpDrag.id);
await flushAsync();
const stDrag = await S.loadState();
assert(!stDrag.learnedRules['youtube.com'], 'Tab-strip drag skips auto-learning MULTI_PURPOSE_DOMAINS (youtube.com)');
assert(stDrag.learnedRules['custom-erp.example'] && stDrag.learnedRules['custom-erp.example'].categoryId === 'email', 'Tab-strip drag still auto-learns focused domains');

// 14c. Multi-window expandAll, collapseAll, ungroupAll & setCollapseInactive
mock.resetAllStorage();
mock.resetWindow([
  { id: 1431, windowId: 1, url: 'https://mail.google.com/', title: 'Gmail W1', active: true },
  { id: 1432, windowId: 1, url: 'https://www.youtube.com/', title: 'YT W1' },
  { id: 1433, windowId: 2, url: 'https://github.com/a/b', title: 'GH W2', active: true },
  { id: 1434, windowId: 2, url: 'https://www.amazon.com/dp/1', title: 'AMZ W2' }
]);
await BG.tidyTabs(1, 'all');
assertEqual(mock.groups.length, 4, '4 groups created across 2 windows');

res = await BG.collapseAll(1, 'window');
assertEqual(res.collapsedCount, 2, 'collapseAll scope: window collapses only window 1 groups');
assert(mock.groups.filter((g) => g.windowId === 2).every((g) => !g.collapsed), 'Window 2 groups untouched by scope: window');

res = await BG.collapseAll(1, 'all');
assertEqual(res.collapsedCount, 2, 'collapseAll scope: all collapses remaining window 2 groups');
assert(mock.groups.every((g) => g.collapsed === true), 'All groups across both windows collapsed');

res = await BG.expandAll(1, 'all');
assertEqual(res.expandedCount, 4, 'expandAll scope: all expands all 4 groups across both windows');
assert(mock.groups.every((g) => g.collapsed === false), 'All groups across both windows expanded');

const ciMsg = await mock.sendMessage({ action: 'setCollapseInactive', windowId: 1, scope: 'all', value: true });
assert(ciMsg.ok, 'setCollapseInactive scope: all succeeds');
const w1Inactive = mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === 1432).groupId);
const w2Inactive = mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === 1434).groupId);
assert(w1Inactive.collapsed === true && w2Inactive.collapsed === true, 'setCollapseInactive scope: all collapses inactive groups in both windows');

res = await BG.ungroupAll(1, 'all');
assertEqual(res.ungroupedCount, 4, 'ungroupAll scope: all ungroups all 4 tabs across both windows');
assert(mock.tabs.every((t) => t.groupId === -1), 'All tabs across windows 1 and 2 ungrouped');

// 14d. renameGroup, parkGroup, closeGroup
mock.resetAllStorage();
mock.resetWindow([
  { id: 1441, url: 'https://github.com/org/repo1', title: 'Repo Active', active: true },
  { id: 1442, url: 'https://github.com/org/repo2', title: 'Repo Idle' },
  { id: 1443, url: 'https://github.com/org/repo3', title: '● Unsaved PR' },
  { id: 1444, url: 'https://github.com/org/repo4', title: 'Repo Audible', audible: true },
  { id: 1445, url: 'https://mail.google.com/', title: 'Other Group Idle' }
]);
await BG.tidyTabs(1);
const devGrp14 = mock.groups.find((g) => g.title === '💻 Dev & Code');
const mailGrp14 = mock.groups.find((g) => g.title === '✉️ Email');

const renRes = await BG.renameGroup(1, devGrp14.id, '🛠️ Sprint 12', 'orange');
assert(renRes.ok && renRes.title === '🛠️ Sprint 12' && renRes.color === 'orange', 'renameGroup succeeds');
assertEqual(mock.groups.find((g) => g.id === devGrp14.id).title, '🛠️ Sprint 12', 'Chrome group title updated');
assertEqual(mock.groups.find((g) => g.id === devGrp14.id).color, 'orange', 'Chrome group color updated');
assertEqual((await S.loadState()).tracking.ownedGroups[String(devGrp14.id)].title, '🛠️ Sprint 12', 'tracking.ownedGroups synced on renameGroup');

const parkGrpRes = await BG.parkGroup(1, devGrp14.id);
assert(parkGrpRes.ok && parkGrpRes.parkedCount === 1, 'parkGroup discards only eligible inactive tab in target group');
assertEqual(mock.tabs.find((t) => t.id === 1442).discarded, true, 'Idle tab in target group parked');
assertEqual(mock.tabs.find((t) => t.id === 1441).discarded, false, 'Active tab not parked');
assertEqual(mock.tabs.find((t) => t.id === 1443).discarded, false, 'Unsaved tab not parked');
assertEqual(mock.tabs.find((t) => t.id === 1444).discarded, false, 'Audible tab not parked');
assertEqual(mock.tabs.find((t) => t.id === 1445).discarded, false, 'Idle tab in OTHER group untouched by parkGroup');

// closeGroup on remaining single-group window creates about:blank fallback
const closeGrp1 = await BG.closeGroup(1, devGrp14.id);
assert(closeGrp1.ok && closeGrp1.closedCount === 4, 'closeGroup closes all 4 tabs in Sprint 12');
assertEqual(mock.tabs.length, 1, 'Only Email tab remains');

const closeGrpLast = await BG.closeGroup(1, mailGrp14.id);
assert(closeGrpLast.ok && closeGrpLast.closedCount === 1, 'closeGroup closes last group in window safely');
assertEqual(mock.tabs.length, 1, 'Fallback tab opened so window does not close');
assertEqual(mock.tabs[0].url, 'about:blank', 'Fallback tab is about:blank');

// =========================================================================
// Test 15: v1.4.0 5-Step Session Undo Stack (All 9 Action Types + Auto-Tidy Isolation)
// =========================================================================
mock.resetAllStorage();

// 15a. 5-step cap + getPopupState metadata
mock.resetWindow([
  { id: 1501, url: 'https://example.com/1', title: 'Tab 1' },
  { id: 1502, url: 'https://example.com/2', title: 'Tab 2' },
  { id: 1503, url: 'https://example.com/3', title: 'Tab 3' },
  { id: 1504, url: 'https://example.com/4', title: 'Tab 4' },
  { id: 1505, url: 'https://example.com/5', title: 'Tab 5' },
  { id: 1506, url: 'https://example.com/6', title: 'Tab 6' }
]);
for (const tid of [1501, 1502, 1503, 1504, 1505, 1506]) {
  await BG.closeTab(tid);
}
assertEqual((await BG.getUndoStack()).length, 5, 'Undo stack caps at MAX_UNDO_STACK (5)');
let popupSt = await mock.sendMessage({ action: 'getPopupState' });
assert(popupSt.ok && popupSt.undoAvailable === true && popupSt.undoCount === 5 && popupSt.undoLabel === 'Undo close tab', 'getPopupState exposes undoAvailable, undoCount, undoLabel');

// Undoing 5 times restores tabs 6..2 in LIFO order, then stack is empty
const restoredOrder = [];
for (let i = 0; i < 5; i++) {
  const u = await BG.undoLastAction(1);
  assert(u.ok && u.actionType === 'closeTab' && u.restoredCount === 1, `Undo closeTab step ${i + 1} succeeds`);
  assertEqual(u.undoCount, 4 - i, `Remaining undoCount decrements to ${4 - i}`);
  restoredOrder.push(mock.tabs.find((t) => t.id === u.tabId).url);
}
assertEqual(restoredOrder[0], 'https://example.com/6', 'LIFO undo restores most recent closeTab first');
assertEqual(restoredOrder[4], 'https://example.com/2', 'LIFO undo restores 5th-most-recent closeTab last');
assertEqual((await BG.undoLastAction(1)).ok, false, '6th undo fails gracefully when stack empty');

// 15b. Exercise all 9 undoable action types cleanly
// (1) tidy multi-window
mock.resetAllStorage();
mock.resetWindow([
  { id: 1511, windowId: 1, url: 'https://mail.google.com/', title: 'Gmail W1' },
  { id: 1512, windowId: 2, url: 'https://github.com/a/b', title: 'GH W2' }
]);
await BG.tidyTabs(1, 'all');
assert(mock.tabs.every((t) => t.groupId !== -1), 'Multi-window tidy grouped tabs in both windows');
let uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'tidy' && uRes.undoneCount === 2, 'Undo tidy ungroups across both windows');
assert(mock.tabs.every((t) => t.groupId === -1), 'Both windows tabs ungrouped after undo tidy');

// (2) closeDuplicates multi-window into existing groups
mock.resetAllStorage();
mock.resetWindow([
  { id: 1521, windowId: 1, url: 'https://github.com/org/repo', title: 'GH Keeper', active: true },
  { id: 1522, windowId: 2, url: 'https://github.com/org/repo?utm_source=x', title: 'GH Dup W2' },
  { id: 1523, windowId: 2, url: 'https://github.com/org/other', title: 'GH Other W2' }
]);
await BG.tidyTabs(1, 'all');
const w2GhGrpId = mock.tabs.find((t) => t.id === 1522).groupId;
await BG.closeDuplicates(1, 'all');
assertEqual(mock.tabs.length, 2, 'Cross-window duplicate closed');
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'closeDuplicates' && uRes.restoredCount === 1, 'Undo closeDuplicates restores cross-window duplicate');
const restoredDupTab = mock.tabs.find((t) => t.url.includes('utm_source=x'));
assert(restoredDupTab && restoredDupTab.windowId === 2 && restoredDupTab.groupId === w2GhGrpId, 'Restored duplicate returns to window 2 and its original live group');

// (3) ungroupAll multi-window & (4) ungroupGroup
mock.resetAllStorage();
mock.resetWindow([
  { id: 1531, windowId: 1, url: 'https://mail.google.com/', title: 'Gmail W1' },
  { id: 1532, windowId: 2, url: 'https://www.youtube.com/watch?v=1', title: 'YT W2' }
]);
await BG.tidyTabs(1, 'all');
await BG.collapseAll(1, 'all');
await BG.ungroupAll(1, 'all');
assert(mock.tabs.every((t) => t.groupId === -1), 'ungroupAll ungrouped both windows');
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'ungroupAll' && uRes.restoredGroups === 2 && uRes.restoredTabs === 2, 'Undo ungroupAll recreates both groups across windows');
assert(mock.tabs.every((t) => t.groupId !== -1), 'Both tabs re-grouped by Undo ungroupAll');
const w1RestoredGrp = mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === 1531).groupId);
assert(w1RestoredGrp && w1RestoredGrp.title === '✉️ Email' && w1RestoredGrp.collapsed === true, 'Undo ungroupAll restores title and collapsed state');

await BG.ungroupGroup(1, w1RestoredGrp.id);
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'ungroupGroup' && uRes.restoredTabs === 1, 'Undo ungroupGroup recreates single group');
const w1ReRestored = mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === 1531).groupId);
assert(w1ReRestored && w1ReRestored.title === '✉️ Email' && w1ReRestored.collapsed === true, 'Undo ungroupGroup preserves title and collapsed state');

// (5) stashGroup & (6) deleteStashedGroup (preserving pinned flag)
mock.resetAllStorage();
mock.resetWindow([
  { id: 1541, url: 'https://mail.google.com/', title: 'Gmail' },
  { id: 1542, url: 'https://docs.google.com/document/d/1', title: 'Doc' }
]);
await BG.tidyTabs(1);
const mailGrp15 = mock.groups.find((g) => g.title === '✉️ Email');
const stashRes15 = await BG.stashGroup(1, mailGrp15.id);
await BG.togglePinStashedGroup(stashRes15.stashId);
await BG.deleteStashedGroup(stashRes15.stashId);
assertEqual((await S.loadState()).stashedGroups.length, 0, 'Stashed group deleted');
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'deleteStashedGroup', 'Undo deleteStashedGroup restores stash');
const stAfterDelUndo = await S.loadState();
assertEqual(stAfterDelUndo.stashedGroups.length, 1, 'Deleted stash back in tray');
assertEqual(stAfterDelUndo.stashedGroups[0].pinned, true, 'Undo deleteStashedGroup preserves pinned workspace flag');

// Next undo on stack is stashGroup!
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'stashGroup' && uRes.restoredCount === 1, 'Undo stashGroup reopens group and pops stash');
assertEqual((await S.loadState()).stashedGroups.length, 0, 'Stash tray emptied after undo stashGroup');

// (7) closeTab inside a group & (8) closeGroup
const mailGrp15b = mock.groups.find((g) => g.title === '✉️ Email');
const mailTab15b = mock.tabs.find((t) => t.groupId === mailGrp15b.id);
await BG.closeTab(mailTab15b.id);
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'closeTab' && uRes.restoredCount === 1, 'Undo closeTab reopens tab');
assertEqual(mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === uRes.tabId).groupId).title, '✉️ Email', 'Undo closeTab puts tab back into Email group');

const docsGrp15 = mock.groups.find((g) => g.title === '📄 Documents & Office');
await BG.collapseAll(1, 'window');
await BG.closeGroup(1, docsGrp15.id);
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'closeGroup' && uRes.restoredCount === 1, 'Undo closeGroup recreates closed group');
const reopenedDocsGrp = mock.groups.find((g) => g.id === uRes.groupId);
assert(reopenedDocsGrp && reopenedDocsGrp.title === '📄 Documents & Office' && reopenedDocsGrp.collapsed === true, 'Undo closeGroup restores title, color, and collapsed state');

// (9) reSort undo
mock.resetAllStorage();
mock.resetWindow([
  { id: 1551, url: 'https://www.youtube.com/watch?v=1', title: 'Video' },
  { id: 1552, url: 'https://mail.google.com/', title: 'Gmail' }
]);
// Start with only YouTube grouped, Gmail ungrouped
const ytManualInit = mock.createManualGroup(1, '🎬 Video & Streaming', 'red', [1551]);
await BG.reSortWindow(1, 'window');
assertEqual(mock.tabs.find((t) => t.id === 1552).groupId !== -1, true, 'reSortWindow grouped previously ungrouped Gmail tab');
assertEqual(mock.tabs[0].id, 1552, 'reSortWindow ordered Email before Video');
uRes = await BG.undoLastAction(1);
assert(uRes.ok && uRes.actionType === 'reSort', 'Undo reSort succeeds');
assertEqual(mock.tabs.find((t) => t.id === 1552).groupId, -1, 'Undo reSort returns previously ungrouped tab to ungrouped');
assertEqual(mock.tabs[0].id, 1551, 'Undo reSort restores original tab order');
assert(mock.tabs.find((t) => t.id === 1551).groupId !== -1, 'Undo reSort keeps originally grouped tab grouped');

// 15c. Auto-tidy (recordUndo: false & scheduleAutoTidyForWindow) must NOT overwrite user Undo
mock.resetAllStorage();
mock.resetWindow([
  { id: 1561, url: 'https://example.com/user-tab', title: 'User Tab' },
  { id: 1562, url: 'https://mail.google.com/', title: 'Gmail' }
]);
await BG.closeTab(1561);
assertEqual((await BG.getLastUndo(1)).type, 'closeTab', 'User closeTab sits at top of Undo stack');
await BG.tidyTabs(1, 'window', { recordUndo: false });
assertEqual((await BG.getUndoStack()).length, 1, 'tidyTabs({ recordUndo: false }) does not push undo');
assertEqual((await BG.getLastUndo(1)).type, 'closeTab', 'User Undo entry preserved after recordUndo: false');

await S.saveState({ settings: { ...(await S.loadState()).settings, autoTidyEnabled: true } });
mock.tabs.push({
  id: 1563, windowId: 1, index: mock.tabs.length,
  url: 'https://github.com/org/auto', title: 'Auto Tab',
  pinned: false, active: false, audible: false, discarded: false, lastAccessed: Date.now(), groupId: -1
});
BG.scheduleAutoTidyForWindow(1);
await new Promise((r) => setTimeout(r, 900));
assert(mock.tabs.find((t) => t.id === 1563).groupId !== -1, 'scheduleAutoTidyForWindow grouped new tab');
assertEqual((await BG.getUndoStack()).length, 1, 'scheduleAutoTidyForWindow does NOT overwrite or push onto user Undo stack');
assertEqual((await BG.getLastUndo(1)).type, 'closeTab', 'User Undo remains untouched after Auto-tidy');

// =========================================================================
// Test 16: v1.4.0 Manual-Group-Safe Re-Sort + Deep Classify, Live onActivated Collapse & Stash Safety
// =========================================================================

// 16a. reSortWindow preserves manual Chrome groups, sorts inside them, orders A-Z (tabGroups.move + fallback), runs Deep Classify on grouped tabs
mock.resetAllStorage();
mock.setGrantedPermissions(true);
await S.saveState({ settings: { ...(await S.loadState()).settings, deepClassifyEnabled: true } });
await S.addCustomRule({ type: 'domain', pattern: 'loose-rule.example', categoryId: '__ungrouped__' });
mock.resetWindow([
  { id: 1601, url: 'https://www.youtube.com/watch?v=z', title: 'Zeta Video' },
  { id: 1602, url: 'https://github.com/a/b', title: 'Zebra Manual Tab' },
  { id: 1603, url: 'https://mail.google.com/', title: 'Alpha Manual Tab' },
  { id: 1604, url: 'https://contoso.sharepoint.com/CustomPage.aspx', title: 'Page' },
  { id: 1605, url: 'https://loose-rule.example/x', title: 'Should Ungroup' }
]);
// Put 1602 & 1603 in a manual Chrome group ("🚀 Launch" — NOT in ownedGroups, NOT matching any Category)
const manualGrp = mock.createManualGroup(1, '🚀 Launch', 'pink', [1602, 1603]);
// Put 1601, 1604, 1605 in managed groups via tidyTabs first (1604 initially in SharePoint, then Deep Classify overrides to Meetings!)
const initSpGrp = mock.createManualGroup(1, '🗂️ SharePoint & Work Sites', 'yellow', [1604]);
const initOtherGrp = mock.createManualGroup(1, '🔖 Other', 'grey', [1605]);
await S.saveState({
  tracking: {
    ownedGroups: {
      [String(initSpGrp.id)]: { title: '🗂️ SharePoint & Work Sites', categoryId: 'sharepoint' },
      [String(initOtherGrp.id)]: { title: '🔖 Other', categoryId: 'other' }
    },
    tabLastGroup: {}
  }
});
// Deep Classify metadata on ALREADY-GROUPED SharePoint tab 1604 classifies it as Meetings & Recordings
mock.mockMetadataByTabId[1604] = { siteTitle: 'Eng', listTitle: 'Recordings', pageTitle: 'Demo' };

mock.resetTabGroupsMoveCalls();
res = await BG.reSortWindow(1, 'window');
assert(res.ok, 'reSortWindow succeeds');
assert(mock.getTabGroupsMoveCalls() > 0, 'reSortWindow prefers chrome.tabGroups.move when available');
// Manual group preserved intact (neither github nor gmail tab moved out!)
assertEqual(mock.tabs.find((t) => t.id === 1602).groupId, manualGrp.id, 'Manual group retains GitHub tab');
assertEqual(mock.tabs.find((t) => t.id === 1603).groupId, manualGrp.id, 'Manual group retains Gmail tab');
// Tabs inside manual group sorted A-Z: Alpha Manual Tab (1603) before Zebra Manual Tab (1602)
const idxAlphaManual = mock.tabs.findIndex((t) => t.id === 1603);
const idxZebraManual = mock.tabs.findIndex((t) => t.id === 1602);
assert(idxAlphaManual < idxZebraManual, 'Manual group tabs sorted alphabetically inside group');
// Deep Classify re-classified already-grouped SharePoint tab 1604 -> Meetings & Recordings
assertEqual(mock.groups.find((g) => g.id === mock.tabs.find((t) => t.id === 1604).groupId).title, '🎥 Meetings & Recordings', 'reSortWindow runs Deep Classify on already-grouped SharePoint tabs');
// Tab 1605 matching __ungrouped__ custom rule was ungrouped
assertEqual(mock.tabs.find((t) => t.id === 1605).groupId, -1, 'reSortWindow ungroups managed tab matching __ungrouped__ custom rule');
// Alphabetical group order: Launch < Meetings & Recordings < Video & Streaming
const idxLaunch = mock.tabs.findIndex((t) => t.id === 1603);
const idxMeetings = mock.tabs.findIndex((t) => t.id === 1604);
const idxVideo = mock.tabs.findIndex((t) => t.id === 1601);
assert(idxLaunch < idxMeetings && idxMeetings < idxVideo, 'Managed and manual groups ordered alphabetically A-Z');

// Verify fallback when chrome.tabGroups.move is unavailable
const savedMoveFn = mock.chrome.tabGroups.move;
delete mock.chrome.tabGroups.move;
const fallbackResort = await BG.reSortWindow(1, 'window');
assert(fallbackResort.ok && fallbackResort.sortedTabs > 0, 'reSortWindow falls back cleanly to tabsMove when tabGroups.move unavailable');
mock.chrome.tabGroups.move = savedMoveFn;

// 16b. Live tabs.onActivated auto-collapse ignoring pinned & ungrouped tabs
mock.resetAllStorage();
await S.saveState({ settings: { ...(await S.loadState()).settings, collapseInactiveGroups: true } });
mock.resetWindow([
  { id: 1621, url: 'https://calendar.google.com/', title: 'Pinned Cal', pinned: true },
  { id: 1622, url: 'https://mail.google.com/', title: 'Gmail', active: true },
  { id: 1623, url: 'https://github.com/a/b', title: 'GitHub' },
  { id: 1624, url: 'chrome://settings', title: 'Ungrouped Settings' }
]);
await BG.tidyTabs(1);
const mailGrp16 = mock.groups.find((g) => g.title === '✉️ Email');
const devGrp16 = mock.groups.find((g) => g.title === '💻 Dev & Code');
assertEqual(mailGrp16.collapsed, false, 'Active Email group starts expanded');
assertEqual(devGrp16.collapsed, true, 'Inactive Dev group starts collapsed');

// Activating pinned tab must NOT collapse active Email group
mock.simulateTabActivated(1621);
await new Promise((r) => setTimeout(r, 220));
assertEqual(mailGrp16.collapsed, false, 'Activating pinned tab does NOT collapse active group');

// Activating ungrouped tab must NOT collapse active Email group
mock.simulateTabActivated(1624);
await new Promise((r) => setTimeout(r, 220));
assertEqual(mailGrp16.collapsed, false, 'Activating ungrouped tab does NOT collapse open group');

// Activating grouped Dev tab collapses Email and expands Dev (via live debounced tabs.onActivated)
mock.simulateTabActivated(1623);
await new Promise((r) => setTimeout(r, 220));
assertEqual(mailGrp16.collapsed, true, 'Live tabs.onActivated collapses previous Email group');
assertEqual(devGrp16.collapsed, false, 'Live tabs.onActivated keeps newly activated Dev group expanded');

// Turning off collapseInactiveGroups stops live auto-collapse
await S.saveState({ settings: { ...(await S.loadState()).settings, collapseInactiveGroups: false } });
await BG.expandAll(1, 'window');
mock.simulateTabActivated(1622);
await new Promise((r) => setTimeout(r, 220));
assertEqual(devGrp16.collapsed, false, 'Live tabs.onActivated does nothing when collapseInactiveGroups is false');

// 16c. stashGroup safety (preserving chrome:// tabs + last-tab fallback) & Pinned workspaces
mock.resetAllStorage();
mock.resetWindow([
  { id: 1631, url: 'https://github.com/org/a', title: 'Repo A' },
  { id: 1632, url: 'chrome://settings', title: 'Settings' }
]);
const mixedGrp = mock.createManualGroup(1, '💻 Mixed', 'grey', [1631, 1632]);
res = await BG.stashGroup(1, mixedGrp.id);
assert(res.ok && res.closedCount === 1 && res.skippedInternalCount === 1, 'stashGroup closes only web tab and skips internal chrome:// tab');
assertEqual(mock.tabs.length, 1, 'chrome://settings tab preserved open');
assertEqual(mock.tabs[0].url, 'chrome://settings', 'Remaining open tab is chrome://settings');

// Stashing the ONLY tabs in a window creates about:blank fallback first
mock.resetAllStorage();
mock.resetWindow([
  { id: 1641, url: 'https://linear.app/issue/1', title: 'Issue 1' },
  { id: 1642, url: 'https://slack.com/app', title: 'Slack' }
]);
await BG.tidyTabs(1);
const onlyGrp = mock.groups[0];
const onlyStash = await BG.stashGroup(1, onlyGrp.id);
assert(onlyStash.ok && onlyStash.closedCount === 2, 'stashGroup succeeds on sole group in window');
assertEqual(mock.tabs.length, 1, 'Fallback tab prevents window from closing');
assertEqual(mock.tabs[0].url, 'about:blank', 'Fallback tab is about:blank');

// Pinned workspace restore keeps stash in tray; openStashedTab & removeStashedTab work
const pinRes = await BG.togglePinStashedGroup(onlyStash.stashId);
assert(pinRes.ok && pinRes.pinned === true, 'togglePinStashedGroup pins workspace');
const restorePinned = await BG.restoreStashedGroup(1, onlyStash.stashId);
assert(restorePinned.ok && restorePinned.pinned === true && restorePinned.restoredCount === 2, 'Restoring pinned workspace opens its tabs');
assert(restorePinned.message.startsWith('Opened '), 'Pinned workspace restore message says Opened');
assertEqual((await S.loadState()).stashedGroups.length, 1, 'Pinned workspace stays saved in stash tray after restore');

const openOneRes = await BG.openStashedTab(1, onlyStash.stashId, 'https://linear.app/issue/1');
assert(openOneRes.ok && typeof openOneRes.tabId === 'number', 'openStashedTab opens individual stashed tab');

const rmOneRes = await BG.removeStashedTab(onlyStash.stashId, 0);
assert(rmOneRes.ok && !rmOneRes.deletedGroup && rmOneRes.group.tabs.length === 1, 'removeStashedTab removes single tab from workspace');

// Unpin then restore -> one-shot removes stash from tray
await BG.togglePinStashedGroup(onlyStash.stashId);
const restoreUnpinned = await BG.restoreStashedGroup(1, onlyStash.stashId);
assert(restoreUnpinned.ok && restoreUnpinned.pinned === false, 'Unpinned restore succeeds');
assertEqual((await S.loadState()).stashedGroups.length, 0, 'Unpinned one-shot restore removes stash from tray');

// 16d. Regression: Restoring/undoing a manual/ephemeral group keeps it unowned and intact across reSortWindow
mock.resetAllStorage();
mock.resetWindow([
  { id: 1651, url: 'https://github.com/org/trip-planner', title: 'Trip Repo' },
  { id: 1652, url: 'https://mail.google.com/mail/u/0/#flight', title: 'Flight Email' },
  { id: 1653, url: 'https://www.youtube.com/watch?v=1', title: 'Other Video' }
]);
const manualTripGrp = mock.createManualGroup(1, '🗼 Trip to Japan', 'orange', [1651, 1652]);

// Path 1: Stash -> Restore manual group -> stays unowned & preserved across reSortWindow
const tripStash = await BG.stashGroup(1, manualTripGrp.id);
assert(tripStash.ok, 'Stashing manual group succeeds');
const tripRestore = await BG.restoreStashedGroup(1, tripStash.stashId);
assert(tripRestore.ok && tripRestore.groupId !== -1, 'Restoring stashed manual group succeeds');
assert(!((await S.loadState()).tracking.ownedGroups[String(tripRestore.groupId)]), 'Restored manual group is NOT added to tracking.ownedGroups');
await BG.reSortWindow(1, 'window');
const restoredTripTabs = mock.tabs.filter((t) => t.groupId === tripRestore.groupId);
assertEqual(restoredTripTabs.length, 2, 'Restored manual group stays intact across reSortWindow (not dismantled)');

// Path 2: Stash -> Undo stash of manual group -> stays unowned & preserved across reSortWindow
const tripStash2 = await BG.stashGroup(1, tripRestore.groupId);
assert(tripStash2.ok, 'Re-stashing manual group succeeds');
const tripUndoStash = await BG.undoLastAction(1);
assert(tripUndoStash.ok && tripUndoStash.actionType === 'stashGroup' && tripUndoStash.groupId !== -1, 'Undo stash of manual group succeeds');
assert(!((await S.loadState()).tracking.ownedGroups[String(tripUndoStash.groupId)]), 'Undo-stashed manual group stays unowned');
await BG.reSortWindow(1, 'window');
assertEqual(mock.tabs.filter((t) => t.groupId === tripUndoStash.groupId).length, 2, 'Undo-stashed manual group stays intact across reSortWindow');

// Path 3: Close -> Undo closeGroup of manual group -> stays unowned & preserved across reSortWindow
const tripClose = await BG.closeGroup(1, tripUndoStash.groupId);
assert(tripClose.ok, 'Closing manual group succeeds');
const tripUndoClose = await BG.undoLastAction(1);
assert(tripUndoClose.ok && tripUndoClose.actionType === 'closeGroup' && tripUndoClose.groupId !== -1, 'Undo closeGroup of manual group succeeds');
assert(!((await S.loadState()).tracking.ownedGroups[String(tripUndoClose.groupId)]), 'Undo-closed manual group stays unowned');
await BG.reSortWindow(1, 'window');
assertEqual(mock.tabs.filter((t) => t.groupId === tripUndoClose.groupId).length, 2, 'Undo-closed manual group stays intact across reSortWindow');

// =========================================================================
// Test 17: Appearance / Theme Support (Auto, Light, Dark)
// =========================================================================
mock.resetAllStorage();

// 17a. VALID_THEMES, DEFAULT_SETTINGS.theme, and normalizeSettings validation
assert(Array.isArray(S.VALID_THEMES) && S.VALID_THEMES.length === 3, 'VALID_THEMES has 3 entries');
assertEqual(S.VALID_THEMES.join(','), 'auto,light,dark', 'VALID_THEMES contains auto, light, dark');
assertEqual(S.DEFAULT_SETTINGS.theme, 'auto', 'DEFAULT_SETTINGS.theme defaults to auto');

assertEqual(S.normalizeSettings({}).theme, 'auto', 'normalizeSettings defaults missing theme to auto');
assertEqual(S.normalizeSettings(null).theme, 'auto', 'normalizeSettings handles null input');
assertEqual(S.normalizeSettings({ theme: 'light' }).theme, 'light', 'normalizeSettings keeps light');
assertEqual(S.normalizeSettings({ theme: 'dark' }).theme, 'dark', 'normalizeSettings keeps dark');
assertEqual(S.normalizeSettings({ theme: 'auto' }).theme, 'auto', 'normalizeSettings keeps auto');
assertEqual(S.normalizeSettings({ theme: 'sepia' }).theme, 'auto', 'normalizeSettings rejects invalid theme string');
assertEqual(S.normalizeSettings({ theme: 'DARK' }).theme, 'auto', 'normalizeSettings rejects non-lowercase theme string');
assertEqual(S.normalizeSettings({ theme: 42 }).theme, 'auto', 'normalizeSettings rejects non-string theme');

const freshThemeState = await S.loadState();
assertEqual(freshThemeState.settings.theme, 'auto', 'Fresh loadState defaults settings.theme to auto');

// 17b. BG.setTheme & runtime.onMessage { action: 'setTheme', value } + getPopupState sync
let themeMsg = await mock.sendMessage({ action: 'setTheme', value: 'dark' });
assert(themeMsg.ok && themeMsg.settings && themeMsg.settings.theme === 'dark', 'setTheme message sets dark');
assertEqual((await S.loadState()).settings.theme, 'dark', 'setTheme dark persisted to storage');
let popupThemeState = await mock.sendMessage({ action: 'getPopupState' });
assert(popupThemeState.ok && popupThemeState.settings.theme === 'dark', 'getPopupState reflects dark theme');

themeMsg = await mock.sendMessage({ action: 'setTheme', value: 'light' });
assert(themeMsg.ok && themeMsg.settings.theme === 'light', 'setTheme message sets light');
assertEqual((await S.loadState()).settings.theme, 'light', 'setTheme light persisted to storage');

const invalidThemeRes = await BG.setTheme('midnight');
assert(invalidThemeRes.ok && invalidThemeRes.settings.theme === 'auto', 'setTheme normalizes invalid theme to auto');
assertEqual((await S.loadState()).settings.theme, 'auto', 'Normalized auto theme persisted');

// 17c. exportBackup & importBackupMerge theme handling
await BG.setTheme('dark');
const exportedDark = S.exportBackup(await S.loadState());
assertEqual(exportedDark.settings.theme, 'dark', 'exportBackup includes settings.theme');

const exportedInvalidFallback = S.exportBackup({ settings: { theme: 'neon' } });
assertEqual(exportedInvalidFallback.settings.theme, 'auto', 'exportBackup normalizes invalid theme to auto');

// Import valid theme ('light') overwrites current ('dark')
const impLight = await S.importBackupMerge({
  app: 'TabTidy',
  schemaVersion: 1,
  settings: { theme: 'light' }
});
assert(impLight.ok, 'importBackupMerge with valid theme succeeds');
assertEqual((await S.loadState()).settings.theme, 'light', 'importBackupMerge applies valid theme from backup');

// Import invalid theme does NOT clobber existing local theme ('light')
const impInvalidTheme = await S.importBackupMerge({
  app: 'TabTidy',
  schemaVersion: 1,
  settings: { theme: 'sepia' }
});
assert(impInvalidTheme.ok, 'importBackupMerge with invalid theme succeeds safely');
assertEqual((await S.loadState()).settings.theme, 'light', 'importBackupMerge ignores invalid theme without clobbering local theme');

// Import legacy backup without theme preserves existing local theme ('light')
const impLegacyNoTheme = await S.importBackupMerge({
  app: 'TabTidy',
  schemaVersion: 1,
  settings: { collapseInactiveGroups: true }
});
assert(impLegacyNoTheme.ok, 'importBackupMerge without theme succeeds');
assertEqual((await S.loadState()).settings.theme, 'light', 'importBackupMerge preserves local theme when omitted from backup');

print(`ALL TABTIDY AUTOMATED TESTS PASSED! (${assertionCount} assertions across 18 test suites)`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  if (typeof process !== 'undefined' && typeof process.exit === 'function') {
    process.exit(1);
  }
  throw err;
});
