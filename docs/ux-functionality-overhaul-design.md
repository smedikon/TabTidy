# TabTidy UX & Functionality Overhaul — Design Specification

This specification defines a comprehensive UX, reliability, and functionality overhaul of the TabTidy Chrome & Edge extension, designed to be executed by Swarm across the extension (`background.js`, `classifier.js`, `storage.js`, `popup.*`, `options.*`, `manifest.json`), automated tests (`test/run-tests.js`), and documentation (`README.md`, `docs/*`). It resolves the inability to move tabs into unopened categories or new custom groups, introduces smart domain-learning safeguards, completes `All windows` support across the UI and background actions, disambiguates browser tab-strip vs. popup drawer collapse controls, protects manual groups during `Re-sort`, upgrades Stashed groups with inspection and reusable Pinned workspaces, adds live tab-switch auto-collapse, fixes 380px popup row density and title truncation, adds clickable duplicate-pair inspection, introduces a `🔍 Search` category alongside built-in domain fixes, simplifies `options.html` into a 4-tab layout with a unified rule builder, surfaces Pinned tabs, and expands Undo to a 5-step session stack. An interactive Hallmark Ink light/dark prototype of the redesigned Popup, `All windows` view, and 4-tab Settings is exported alongside this document at [docs/ux-functionality-overhaul-visual.html](./ux-functionality-overhaul-visual.html).

---

## Terms

- **Open group**: A live Chromium tab group currently present in a browser window's tab strip. *(Avoid: category, bucket)*
- **Category**: A TabTidy classification target (built-in or custom) with a name, emoji, and Chromium group color that may or may not have an open group right now. *(Avoid: live group, folder)*
- **Learned rule**: An automatic domain-to-group mapping stored in `learnedRules` after a user manually moves or ungroups a tab. *(Avoid: custom rule)*
- **Multi-purpose domain**: A broad host like `google.com`, `youtube.com`, `reddit.com`, or `docs.google.com` whose tabs span unrelated topics and should not be silently locked to one group. *(Avoid: stranger domain)*
- **Pinned workspace**: A stashed group marked as pinned so restoring opens a fresh copy of its tabs while keeping the template saved in the Stashed tray. *(Avoid: bookmark folder, permanent stash)*

---

## Why

TabTidy's core tab-grouping engine is solid, but everyday workflows hit sharp edges in both the popup and Settings:

1. **Moving tabs to non-existent groups:** When viewing a tab in `🔖 Other` (such as a `google.com` search tab), the `Move…` `<select>` only lists currently open window groups (`💻 Dev & Code`, `✉️ Email`, `💰 Finance & Banking`, `Ungroup`). Users cannot move a tab into an existing TabTidy category that has no open group yet (e.g., `🤖 AI Tools` or `📚 Research & Reference`) or into a brand-new group.
2. **Silent over-learning:** Manually moving or dragging a tab from a broad multi-purpose domain (e.g., `google.com`, `youtube.com`, `reddit.com`) unconditionally writes a `learnedRules` entry, silently routing all future tabs from that domain into the chosen group.
3. **Incomplete `All windows` & Side Panel polish:** Switching to `All windows` updates header metrics, yet the list still renders only the current window and bulk toolbar actions (`Expand`, `Collapse`, `Ungroup`) ignore `scope`. In Side Panel mode, background tab updates wipe open menus mid-interaction.
4. **Overwhelming Settings page:** `options.html` currently stacks 7 full sections vertically (7 preference rows, Suggested sites, Learned corrections, Rule tester + 3 separate rule forms, a 21-item category grid, Backup, and Shortcuts) on one long scrolling page.
5. **Safety & feedback gaps:** `Re-sort` dismantles manual Chrome groups, `stashGroup` can close unsaved `chrome://` tabs or the last tab in a window, Undo is limited to 1 slot across 3 actions and gets overwritten by background `Auto-tidy`, and hidden `Move…`/`×` buttons reserve ~102px of blank space on tab rows, prematurely truncating titles.

The goal is to address all of these UX, functionality, and reliability gaps cleanly so Swarm can implement the changes, update tests, and update docs without further design ambiguity.

---

## Locked decisions

### 1. Moving tabs to non-existent groups (`popup.js`, `popup.css`, `background.js`)

**Decision:** Replace the native `<select class="tab-move-select">` with a custom searchable **Move popover** (`Option A`). The popover displays:
1. **Open groups** in the tab's window (excluding the tab's current group), each with its Chromium color chip, emoji, and name.
2. **Other categories** from `state.categories` that do not currently have an open group in that window; clicking one auto-creates the Chromium tab group using `C.formatGroupTitle(cat)` and `cat.color` and moves the tab into it.
3. **`+ New group…`** inline creator with a name input, 9-color Chromium swatch picker, optional emoji (auto-picked via `C.autoPickEmoji` if blank), and an optional `Save as reusable category` checkbox (see Decision 3).
4. **`Remember for <domain>`** toggle (see Decision 2).
5. **`Ungroup`** action (shown when the tab is currently grouped).

Extend `background.js` `moveTab` to accept `{ tabId, windowId, targetGroupId, targetCategoryId, newGroup: { name, color, emoji, saveAsCategory }, learn }` so it can move into an existing `groupId`, auto-create a group for a `categoryId`, or create a brand-new group. The popover must support full keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`), focus trapping/restoration, dynamic viewport-flip positioning inside the 380px popup, and protection against Side Panel live-refresh teardown while open.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Custom searchable Move popover (Open groups, Other categories, `+ New group…`, Ungroup)** | **good** | **mixed** | **good** | **good** |
| B: Native `<select>` with `<optgroup>` + inline `+ New group…` bar | mixed | good | good | good |
| C: Add missing categories to `<select>` only; create groups elsewhere | poor | good | good | good |

**Trade-off & rejected options:** Option A's weakest axis is **Technical correctness**, because a custom popover requires careful keyboard navigation, focus management, and viewport-flip positioning inside a 380px popup instead of delegating to the OS menu. Option B lost because a native `<select>` cannot render color dots, filter 20+ categories by typing, or host an inline `Remember for <domain>` toggle, and Side Panel DOM refreshes dismiss OS select menus. Option C lost because it forces users out of the popup into Chrome's tab strip or Options just to create a new group.

---

### 2. Smart domain learning on manual tab moves (`background.js`, `classifier.js`, `popup.js`)

**Decision:** Use **smart defaults with explicit control** (`Option A`).
- Define a curated `MULTI_PURPOSE_DOMAINS` set in `classifier.js` covering broad multi-topic hosts (`google.com`, `bing.com`, `duckduckgo.com`, `search.brave.com`, `kagi.com`, `youtube.com`, `youtu.be`, `m.youtube.com`, `reddit.com`, `old.reddit.com`, `docs.google.com`, `drive.google.com`, `notion.so`, `github.com`, `x.com`, `twitter.com`, `medium.com`, `substack.com`, `wikipedia.org`, `en.wikipedia.org`, `amazon.com`).
- In the Move popover, show a `Remember for <domain>` checkbox (hidden when the tab has no web domain): **checked by default** for focused domains, **unchecked by default** for `MULTI_PURPOSE_DOMAINS`.
- When a move creates or updates a learned rule, display `"Moved → <Group> · Learned <domain>"` in the footer with a one-click **`Don't learn`** button that calls a `deleteLearnedRule` background action without reverting the tab move.
- For manual Chrome tab-strip drags (`handleUserGroupChange` in `background.js`), continue auto-learning for focused domains and **skip auto-learning** for `MULTI_PURPOSE_DOMAINS`.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Smart default + explicit `Remember for <domain>` toggle + `Don't learn` footer link** | **good** | **good** | **mixed** | **good** |
| B: Move-only by default (never learn unless explicitly checked) | mixed | good | good | good |
| C: Always auto-learn (current behavior) + `Don't learn` undo link | poor | mixed | poor | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because a curated multi-purpose domain list can miss niche shared hubs (such as a company intranet); this is mitigated by the visible toggle in the Move popover and the instant `Don't learn` link in the footer. Option B lost because it removes TabTidy's zero-friction drag-to-learn workflow in Chrome's tab strip. Option C lost because silently locking broad domains like `google.com` or `youtube.com` on a one-off move is a frequent source of misrouting.

---

### 3. Persistence of `+ New group…` created in the Move popover (`popup.js`, `background.js`, `storage.js`)

**Decision:** Create an **ephemeral browser group by default** with an optional **`Save as reusable category`** checkbox (unchecked by default) (`Option A`).
- When unchecked, `moveTab` creates a live Chromium tab group only and does not add an entry to `state.categories`. If `Remember for <domain>` is checked, `learnedRules` records `{ categoryId: 'other', customGroupTitle, customGroupColor }`.
- When checked, `moveTab` calls `S.addCategory(name, emoji, color)` first, then creates the Chromium tab group using the formatted category title and records the new `categoryId` in `tracking.ownedGroups`.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Ephemeral by default + optional `Save as reusable category` checkbox** | **good** | **good** | **good** | **good** |
| B: Always save as a permanent Category | mixed | mixed | poor | good |
| C: Always ephemeral only (permanent Categories only in Options) | mixed | good | good | good |

**Trade-off & rejected options:** Option A is **best or tied on every axis**; it costs nothing beyond one checkbox in the inline creator. Option B lost because one-off project groups (e.g., `Trip to Japan`, `Tax Docs`) would permanently clutter Settings `Categories`. Option C lost because users wanting a recurring category would be forced to open the Options page separately.

---

### 4. `All windows` layout and multi-window controls (`popup.js`, `popup.css`, `background.js`)

**Decision:** Render the `All windows` view **sectioned by window** (`Option A`).
- Show **`This window`** first, followed by collapsible **`Window 2`**, **`Window 3`**, … sections with per-window tab and group counts.
- Live search (`#tab-search`) filters across all open normal windows simultaneously.
- Clicking a tab in another window focuses that window (`chrome.windows.update(tab.windowId, { focused: true })`) and activates the tab (`chrome.tabs.update(tab.id, { active: true })`).
- Update `background.js` so `expandAll`, `collapseAll`, `ungroupAll`, and `collapseInactive` all honor `scope` (`'window'` vs `'all'`), and fix multi-window Undo so `tidy` and `closeDuplicates` restore/ungroup tabs across all affected windows rather than querying only the active `windowId`.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Sectioned by window (`This window`, `Window 2`, …)** | **good** | **good** | **good** | **good** |
| B: Merged flat list combining same-named groups across windows | mixed | poor | poor | good |
| C: Window selector dropdown (inspect one window at a time) | mixed | good | good | good |

**Trade-off & rejected options:** Option A is **best on every axis** and maps 1:1 to Chrome's per-window tab-group model. Option B lost because Chrome `groupId`s are strictly per-window; merging identically named groups behind one row breaks drag-and-drop, Stash, Collapse, and Ungroup. Option C lost because it prevents searching and switching to tabs in other windows in a single keystroke.

---

### 5. Resolving conflicting `Expand` / `Collapse` controls (`popup.html`, `popup.js`, `popup.css`)

**Decision:** **Keep popup drawer controls and Chrome tab-strip controls separate, and make them visually unmistakable** (`Option A`).
- Left `▸` chevron on a group row strictly toggles the **popup accordion drawer**; auto-expand the active tab's group when opening the popup or Side Panel.
- Display a subtle **`Collapsed`** badge/dimmed state on any group row whose Chrome tab group currently has `group.collapsed === true`.
- Replace the hover `⌃`/`⌄` chevron in `.group-row-actions` with a distinct tab-bar fold/unfold icon with explicit tooltips (`"Collapse in tab bar"` / `"Expand in tab bar"`).
- Clarify toolbar bulk button labels/tooltips (e.g., `Fold bar` / `Unfold bar` with explicit `"Collapse all groups in browser tab bar"` tooltips) so Chrome tab-strip actions never collide with popup list drawers.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Keep separate, make unmistakable (drawer `▸`, `Collapsed` badge, distinct fold-bar icon)** | **good** | **good** | **mixed** | **good** |
| B: Sync popup drawers with Chrome's tab strip | mixed | poor | mixed | good |
| C: Toolbar controls popup drawers only (remove bulk Chrome-strip fold/unfold) | mixed | good | mixed | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because two separate expand/collapse concepts still exist on the same screen if iconography and labels aren't crystal clear. Option B lost because Chrome forbids collapsing the group containing the active tab, and peeking inside a collapsed group in the popup would unexpectedly expand 10–20 tabs across Chrome's tab strip. Option C lost because it removes 1-click bulk tab-bar folding from the popup and creates a mismatch with `manifest.json` `expand-all` / `collapse-all` shortcuts.

---

### 6. `Re-sort` handling of manual Chrome groups, Deep Classify, and Undo (`background.js`, `classifier.js`)

**Decision:** **Preserve manual Chrome tab groups while re-sorting TabTidy-owned groups and ungrouped tabs** (`Option A`).
- Only re-classify tabs that are ungrouped or belong to TabTidy-managed groups (tracked in `tracking.ownedGroups` or whose title matches a known `state.categories` entry).
- Keep manual/ad-hoc Chrome groups (including ephemeral groups created via `+ New group…`) intact: sort their tabs alphabetically inside the group without moving them out, and order all groups (managed + manual) alphabetically A–Z in the tab strip (using `chrome.tabGroups.move` where supported, falling back to `tabsMove`).
- Update `collectDeepMetadata(tabs, { includeGrouped: true })` so `Re-sort` also runs Deep Classify on already-grouped SharePoint/M365 tabs.
- Record a full pre-sort snapshot in the Undo stack so `Re-sort` is completely undoable.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Preserve manual groups, re-sort owned groups + ungrouped, Deep Classify + Undo** | **good** | **good** | **mixed** | **good** |
| B: Re-classify every grouped tab + add Undo | mixed | mixed | poor | good |
| C: Alphabetical reorder only (never re-classify) | poor | mixed | good | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because distinguishing managed vs. manual groups relies on `tracking.ownedGroups` and matching known Category titles (so a manual group given the exact name of a built-in category will be treated as managed). Option B lost because it would destroy ad-hoc groups created with `+ New group…`. Option C lost because it breaks `Re-sort`'s core job of applying newly added rules to existing TabTidy groups.

---

### 7. Expandable Stashed groups, Pinned workspaces, and stash safety (`storage.js`, `background.js`, `popup.js`, `popup.css`)

**Decision:** Upgrade Stashed groups to be **expandable with an optional `Pin` toggle for reusable Workspaces**, plus data-loss safeguards (`Option A`).
- Add `pinned: boolean` (default `false`) to normalized stashed group records in `storage.js` (preserved in `exportBackup` / `importBackupMerge`).
- Make each stashed group row in `popup.js` expandable to preview its tabs, open a single tab, or remove a single tab from the stash, and display a relative timestamp (from `createdAt`, e.g., `2h ago`).
- Unpinned stashes remain one-shot (`Restore` reopens the group and removes it from the tray). Pinned stashes (**Pinned workspaces**) stay in the tray when restored/opened so recurring tab sets can be launched repeatedly.
- Fix `stashGroup` in `background.js` so it:
  1. Only closes `stashableTabs` (never closing unstashable `chrome://` internal tabs that weren't saved).
  2. Opens a blank tab first if closing the stashed group's tabs would close the last remaining tab in the window.
  3. Pushes `deleteStashedGroup` onto the Undo stack so accidental stash deletion (`×`) is undoable.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Expandable Stash + optional `Pin` (reusable Workspace) + safety fixes** | **good** | **good** | **mixed** | **good** |
| B: Inspectable one-shot only (no pinned Workspace mode) | mixed | good | good | good |
| C: Always keep after restore (Workspace-only) | mixed | good | mixed | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because adding a pin toggle introduces one more state in the compact Stashed tray, which must remain visually quiet. Option B lost because recurring daily workflows (e.g., morning standup tabs) force users to re-stash the same group repeatedly. Option C lost because one-off stashes would pile up in the tray until manually deleted.

---

### 8. Live `"Collapse groups I'm not in"` on tab switch (`background.js`)

**Decision:** Make `Collapse groups I'm not in` **react live on group-to-group tab switches** (`Option A`).
- Register a debounced (~150ms) `chrome.tabs.onActivated` listener in `background.js`.
- When `settings.collapseInactiveGroups` is `true` and the newly activated tab belongs to a group (`typeof tab.groupId === 'number' && tab.groupId !== -1`, and not pinned), call `collapseInactiveInWindow(tab.windowId)`.
- Ignore activations of pinned or ungrouped tabs so glancing at a pinned mail/chat tab does not collapse your active work group.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Live on group-to-group tab switch (~150ms debounce)** | **good** | **good** | **mixed** | **good** |
| B: Live on every tab switch (including pinned/ungrouped) | poor | good | mixed | good |
| C: Keep tidy-only behavior and rename switch | mixed | good | good | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because a user who wants two groups expanded side-by-side while the switch is enabled will see the previous group fold on switch until they toggle the switch off. Option B lost because checking a pinned tab would unexpectedly collapse your active work group. Option C lost because it abandons the focus-mode behavior promised by the label.

---

### 9. 380px Popup row density: group `⋯` overflow menu & tab overlay controls (`popup.js`, `popup.css`, `background.js`)

**Decision:** Use **2 quick hover icons + a `⋯` menu on group rows**, and **surface-matched overlay controls on tab rows** (`Option A`).
- **Group rows:** On hover/focus, show `Fold/Unfold in tab bar`, `Stash`, and `⋯`. The `⋯` overflow menu contains:
  - `Rename & recolor` (inline title + 9-color picker calling `chrome.tabGroups.update` and syncing `tracking.ownedGroups`).
  - `Park group` (new `parkGroup` background action discarding eligible tabs in that group).
  - `Ungroup` (ungroups that group with Undo).
  - `Close group` (new `closeGroup` background action closing the group's tabs with last-tab safety and Undo).
- **Tab rows:** Remove the ~102px of blank reserved space currently held by invisible `.tab-move-select` (`74px`) and `.tab-close-btn` (`28px`). Let `.tab-title` span the full row width at rest alongside compact status indicators (active-tab left accent, `audible` speaker icon, `discarded`/parked subtle sleep badge, `Dup` badge), and reveal `Move` + `×` as a crisp surface-matched right-side overlay on hover or `focus-within`.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: 2 quick icons + `⋯` on groups; overlay-on-hover controls on tabs** | **good** | **good** | **good** | **good** |
| B: All 5–6 icons inline on hover; collapse tab control width to 0 | poor | good | good | good |
| C: Single `⋯` menu only on both groups and tabs | mixed | good | good | good |

**Trade-off & rejected options:** Option A is **best or tied on every axis**; it costs nothing and immediately eliminates the premature title truncation visible in the popup while keeping primary actions one click away. Option B lost because 6 inline icons cover half of a 380px group row and changing control widths on hover causes tab titles to jump. Option C lost because it adds an extra click to the highest-frequency actions (`Move` and `Close`).

---

### 10. Duplicate tab inspection & preview (`popup.js`, `popup.css`)

**Decision:** Add **`Dup` pills on duplicate rows and a clickable `N duplicate(s)` header filter**, keeping **`Close duplicates` instant 1-click** (`Option A`).
- Mark duplicate copies in the popup list with a subtle `Dup` pill.
- Make the header's `N duplicate(s)` text clickable whenever `dupCount > 0`. Clicking it toggles a duplicate-audit view filtering the list to duplicate URL sets, clearly labeling which tab `C.pickDuplicateKeeper` will **`Keep`** (`pinned → active → leftmost`) vs **`Close`**, with direct focus/close actions.
- Keep the `Close duplicates` button 1-click, backed by the upgraded multi-window Undo stack.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: `Dup` badges + clickable `N duplicates` filter, 1-click `Close duplicates`** | **good** | **good** | **mixed** | **good** |
| B: Two-step confirmation drawer on `Close duplicates` | mixed | good | good | good |
| C: Instant 1-click only (current behavior) | poor | good | mixed | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because clicking `Close duplicates` directly still closes tabs immediately without a confirmation gate, relying on fixed multi-window Undo to recover if needed. Option B lost because it adds friction to every routine duplicate cleanup. Option C lost because users have zero visibility into which copy will be kept before closing.

---

### 11. Search engine taxonomy & built-in domain table fixes (`classifier.js`, `storage.js`)

**Decision:** Add a new built-in **`🔍 Search`** category (`Option A`) and fix audited `DOMAIN_TABLE` gaps.
- Add `{ id: 'search', name: 'Search', emoji: '🔍', color: 'cyan', builtin: true }` (placed before `other`; ensure `mergeCategories` in `storage.js` appends any newly added built-in categories for existing users upgrading from v1.3.0).
- Route general web search domains into `search`: `google.com`, `bing.com`, `duckduckgo.com`, `search.brave.com`, `kagi.com`, `search.yahoo.com`, `ecosia.org`, `startpage.com`, `yandex.com`, `baidu.com`. Because `matchDomainTable` picks the longest host/path match, existing specific rules (`mail.google.com`, `docs.google.com`, `scholar.google.com`, `maps.google.com`, `flights.google.com`, `gemini.google.com`, `google.com/travel`, `calendar.google.com`) continue matching their specialized categories.
- Fix audited `DOMAIN_TABLE` bugs and modern gaps:
  - Move `atlassian.net` out of `sharepoint` to `work` (and add `atlassian.net/wiki` → `documents` or `sharepoint` path rule if desired, with `atlassian.net` → `work`).
  - Add `localhost` and `127.0.0.1` → `dev`.
  - Add `calendar.google.com` → `work`.
  - Add modern tools: `x.ai`, `grok.com`, `deepseek.com`, `cursor.com`, `v0.dev` (`ai` / `dev`), `supabase.com`, `cloudflare.com`, `aws.amazon.com`, `cloud.google.com` (`dev`), `whatsapp.com`, `web.whatsapp.com`, `telegram.org` (`social`).

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: New built-in `🔍 Search` category** | — | — | — | — |
| B: Route search engines into `📚 Research & Reference` | — | — | — | — |
| C: Leave search engines in `🔖 Other` | — | — | — | — |

**Trade-off & rejected options:** Option A cleanly separates high-churn search result tabs from curated reference reading (`Research & Reference`) and unmatched sites (`Other`), while Decision 2's `MULTI_PURPOSE_DOMAINS` protection still lets users move a specific search tab into `Dev & Code` without hijacking future searches.

---

### 12. Simplifying TabTidy Settings (`options.html`, `options.js`, `options.css`)

**Decision:** Reorganize `options.html` into **4 clean top-level tabs with an `Advanced` disclosure** (`Option A`).
1. **General:** Everyday preferences (`Collapse inactive groups`, `Auto-tidy new tabs`, `Park threshold` + `Scheduled Auto-Park`), inline **Suggested sites** (when non-empty), and a collapsed **`Advanced`** disclosure housing `Deep Classify (Microsoft 365)`, `Suggestion sensitivity`, and `Smart sub-group threshold`.
2. **Rules & Learned:** Unified custom rule builder, collapsible Rule Tester, searchable custom rules list, and editable learned corrections (see Decision 13).
3. **Categories:** Compact add-category form + searchable category list with inline rename (for custom categories), emoji, color, and safe delete.
4. **Backup & Shortcuts:** Local JSON Export / Merge Import and Keyboard Shortcuts reference.

Also fix the hardcoded `"Domains seen in 3 or more tidy sessions"` text in `options.html` so it dynamically reflects `settings.suggestionThreshold`.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: 4 clean tabs + `Advanced` disclosure on General** | **good** | **good** | **mixed** | **good** |
| B: Single-page accordions | mixed | good | good | good |
| C: 3 tabs (combining Rules, Learned, Tester, and Categories) | mixed | good | good | good |

**Trade-off & rejected options:** Option A's weakest axis is **Risk**, because browser `Cmd+F` only searches the currently active tab; this is offset by fast inline search filters inside both **Rules & Learned** and **Categories**. Option B lost because opening 2–3 accordions recreates the overwhelming scroll wall. Option C lost because combining rules, learned entries, tester, and 22 categories onto one tab remains crowded.

---

### 13. Unified Custom Rules & Editable Learned Corrections (`options.html`, `options.js`, `classifier.js`, `storage.js`)

**Decision:** Replace the 3 separate Custom Rule forms/lists with **one unified rule builder, one searchable list, and editable Learned rules** (`Option A`).
- **Unified Rule Builder:** One row `[Match: Domain | URL path | Title] [Pattern] → [Category or Leave ungrouped] [Add rule]`, feeding a single searchable rules list with type badges (`Domain`, `Path`, `Title`) and inline editing.
- **Hostname-only `domain` matching fix:** Update `matchCustomRules` in `classifier.js` so `domain` rules match `domain.includes(pat)` only — removing `|| urlLower.includes(pat)` so a domain rule never accidentally matches a query string or URL path.
- **`Leave ungrouped` custom rules:** Support `categoryId: '__ungrouped__'` in `customRules` (including in `explainTabClassification`, `options.js` category dropdowns, and `storage.js` `importBackupMerge`).
- **Editable Learned Rules:** Allow changing a learned rule's target category (or `Leave ungrouped`) directly in Settings, or promoting it to a Custom rule.
- **Collapsible Rule Tester & Destructive Confirmations:** Tuck the Rule Tester into a compact collapsible `"Test a URL"` bar above the rules list. Add inline confirmation before `Reset all learned` and before deleting a custom category that has attached custom or learned rules (showing how many rules will be removed). Also allow creating a custom rule for a tab from the popup's Move/overflow flow.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A: Unified Rule builder + single searchable list + editable Learned rules** | **good** | **good** | **good** | **good** |
| B: Keep 3 separate rule forms/lists with bug fixes | poor | good | good | good |
| C: Merge Custom Rules and Learned Corrections into one table | mixed | mixed | mixed | good |

**Trade-off & rejected options:** Option A is **best on every axis**; it eliminates two-thirds of the form clutter in Settings while keeping the strict precedence boundary (`Custom rules` > `Learned rules`) unmistakable. Option B lost because it preserves repetitive 3-form bloat. Option C lost because merging them blurs why Custom rules override Learned rules and complicates `Reset all learned`.

---

## Routine choices

- **Release scope (Q3):** All four audited improvement pillars are in scope alongside UI polish and Settings simplification: (A) All-windows consistency & reliability fixes, (B) Popup & Side Panel UX overhaul, (C) Undo safety & destructive guardrails, and (D) Stashes, live auto-collapse, classification fixes, and simplified Settings.
- **Popup final polish, Pinned tabs, 5-step Undo stack, and Side Panel refresh guard (Q15):**
  - **Pinned tabs drawer:** Show a compact collapsible **`Pinned`** section at the top of the popup list whenever pinned tabs exist (switch and close only; pinned tabs remain excluded from Tidy, Re-sort, and Park).
  - **5-step session Undo stack:** Upgrade `LAST_UNDO_KEY` in `background.js` from a single slot across 3 actions to a **5-step session stack** in `chrome.storage.session` covering `tidy`, `closeDuplicates`, `stashGroup`, `deleteStashedGroup`, `ungroupAll`, `ungroupGroup`, `reSort`, `closeTab`, and `closeGroup`, operating across all affected windows in `All windows` mode and **never overwritten by background `Auto-tidy`** (`scheduleAutoTidyForWindow` passes `{ recordUndo: false }`).
  - **Keyboard search navigation:** Support `ArrowDown` / `ArrowUp` + `Enter` inside `#tab-search` to step through and activate any matching tab.
  - **Drag-to-ungroup:** Add `dragover` / `drop` handlers on the `Ungrouped` drawer row so dragging any grouped tab onto `Ungrouped` ungroups it.
  - **Side Panel live-refresh guard:** Defer `scheduleLiveRefresh` in `popup.js` while a Move popover, `⋯` overflow menu, or inline rename input is open (flushing once closed) so background tab events never destroy active DOM menus.
  - **Fresh footer status:** Replace persistent `localStorage` status concatenation (`tabtidy_last_status_v1`) with session-scoped or short-lived status state so a previous day's `sortedTabs` count never bleeds into a new session's `closedDupes` message.

---

## Verified facts

All facts below were verified directly in the TabTidy repository prior to implementation:

- `popup.js` (`buildTabRow`, lines 513–536) populates `Move…` only from currently open window `groups`, and `background.js` (`moveTab`, lines 916–957) only accepts a numeric `targetGroupId` or `-1`.
- `background.js` (`recordGroupChangeLocked`, lines 783–840) unconditionally calls `S.setLearnedRule(domain, ...)` on every move/drag without checking for multi-purpose domains or allowing opt-out.
- `popup.js` (`refreshState`, lines 942–978) queries `queryAllWindowTabs()` for header metrics when `currentScope === 'all'` but always renders `queryWindowTabs(currentWindowId)` and `queryWindowGroups(currentWindowId)`. `background.js` ignores `scope` in `ungroupAll` (line 659), `expandAll` (line 775), and `collapseAll` (line 779).
- `background.js` (`undoLastAction`, lines 959–1079) only queries `tabsQuery({ windowId })` / `tabGroupsQuery({ windowId })` for a single window, breaking multi-window Undo for `tidy` and `closeDuplicates`, and only supports 3 action types in a single `LAST_UNDO_KEY` slot that `scheduleAutoTidyForWindow` (line 1475) overwrites.
- `background.js` (`reSortWindow`, lines 1328–1442) passes `{ includeGrouped: true }` to `planGrouping` (dismantling manual Chrome groups), while `collectDeepMetadata` (line 329) skips already-grouped tabs (`tab.groupId !== -1`).
- `background.js` has no `chrome.tabs.onActivated` listener for `collapseInactiveGroups`.
- `background.js` (`stashGroup`, lines 1134–1207) skips `C.isInternalUrl` tabs when building `stashableTabs` but removes all `groupTabs` (line 1174), closing unstashable internal tabs without saving them, and has no last-tab window-close guard.
- `popup.js` (`renderGroups`, lines 701–752) has no `drop` handler on `Ungrouped`, hides pinned tabs while header counts include them, and never highlights `tab.active` or `tab.audible`. `popup.css` (lines 673–693, 730–750) keeps hidden `.tab-move-select` (`74px`) and `.tab-close-btn` (`28px`) in layout flow, truncating tab titles at rest.
- `popup.js` (`scheduleLiveRefresh`, lines 1086–1114) unconditionally calls `refreshState()` (which clears `groupsListEl.innerHTML = ''`) on every tab/group update in Side Panel mode, dismissing open menus.
- `classifier.js` (`matchCustomRules`, line 966) checks `domain.includes(pat) || urlLower.includes(pat)` for `domain` rules; `DOMAIN_TABLE` places `atlassian.net` under `sharepoint` (line 95) and omits `google.com` search, `localhost`, `127.0.0.1`, and `calendar.google.com`.
- `options.html` (line 117) hardcodes `"Domains seen in 3 or more tidy sessions"`; `options.js` (`renderCategories`, line 255) renders custom category names as static `<span>` even though `storage.js` (`updateCategory`, line 353) already supports renaming custom categories; `Reset all learned` and `deleteCategory` run without confirmation.
- The extension uses zero external runtime dependencies (plain JS/CSS/HTML on MV3 `manifest.json` v1.3.0, Hallmark Ink tokens in `tokens.css`, and Node-based tests in `test/run-tests.js`).

---

## Risks

- **Popover positioning & focus inside 380px popup:** Chromium extension popups clip overflow at viewport edges; the Move popover and `⋯` overflow menus must dynamically flip upward near the bottom of `.groups-list` and trap/restore keyboard focus cleanly.
- **Multi-purpose domain heuristic gaps:** Shared internal portals or multi-topic sites outside `MULTI_PURPOSE_DOMAINS` could still auto-learn on Chrome tab-strip drags; mitigated by the visible `Remember for <domain>` toggle in the popup and instant footer `Don't learn` link.
- **Live `tabs.onActivated` auto-collapse flicker:** Rapid `Ctrl+Tab` cycling could flicker Chrome's tab strip if not debounced (~150ms) and guarded against `isSelfActionActive`.
- **Hostname-only `domain` rule migration:** Tightening `domain` custom rules from `domain || urlLower` to `domain.includes(pat)` could affect any existing user who put a URL path inside a `domain` rule; document clearly in release notes and helper text.
- **Chrome `tabGroups.move` & multi-window Undo edge cases:** Moving groups during `Re-sort` and replaying Undo entries across windows must handle closed tabs or closed windows gracefully without throwing unhandled promise rejections.
- **Docs & test synchronization:** Updating `README.md`, `docs/README.md`, `docs/tutorial.md`, `docs/index.html` simulator, screenshots, and `test/run-tests.js` must stay aligned with the new `🔍 Search` category, 4-tab Settings, and new `background.js` actions (ideal for parallel Swarm workers).

---

## Deferred

None — all 15 questions across 5 rounds were settled. Potential future follow-ups if requested later:
- Cross-device sync (intentionally kept 100% local in `chrome.storage.local` today).
- Regex or glob pattern matching in Custom Rules.
- Multi-tab checkbox bulk selection inside the popup.

---

## Open threads

None — all discussion points and trade-off explorations resolved into locked decisions.
