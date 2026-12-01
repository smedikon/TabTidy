# TabTidy

TabTidy is a lightweight, zero-dependency Manifest V3 browser extension for **Google Chrome** and **Microsoft Edge** (from the exact same codebase). It organizes open tabs into named, coloured, emoji-prefixed tab groups, closes duplicate tabs, parks inactive tabs to save memory, lets you expand/collapse/ungroup all groups at once, and learns from your manual corrections — 100% locally on your machine.

> **Full Documentation & Interactive Simulator**: Browse the [TabTidy Documentation Portal](./docs/README.md) on GitHub or open [docs/index.html](./docs/index.html) locally in Chrome/Edge for step-by-step installation, usage examples, and an interactive tab-tidying simulator.

---

## ASSUMPTIONS

1. **Same-codebase Chrome & Edge compatibility**: Uses standard Manifest V3 `chrome.*` APIs only (`tabs`, `tabGroups`, `storage`, `commands`, `windows`, `runtime`, and optional `permissions`/`scripting`), which Microsoft Edge supports natively.
2. **Default keyboard shortcuts**: Assigned `Ctrl+Shift+Y` (`Command+Shift+Y` on macOS) for **Tidy tabs**, `Ctrl+Shift+U` (`Command+Shift+U`) for **Close duplicates**, and `Ctrl+Shift+H` (`Command+Shift+H`) for **Park inactive tabs**. You can rebind any of these (or bind **Expand all**, **Collapse all**, and **Ungroup all**) in `chrome://extensions/shortcuts` or `edge://extensions/shortcuts`.
3. **Smart sub-grouping threshold & naming**: When **4 or more** ungrouped tabs share the same SharePoint site, GitHub/GitLab/Bitbucket repository, or repeated `🔖 Other` domain, TabTidy splits them into their own sub-group (`🗂️ <Site name>`, `💻 <repo>`, or `<auto-emoji> <SiteName>`). Once a smart sub-group exists in the window, subsequent tidy runs reuse that existing group even for fewer than 4 new tabs.
4. **Learning when a user ungroups a tab**: If you drag a tab out of a TabTidy-created group into **another group**, TabTidy learns `domain → that target group/category`. If you drag a tab out of a TabTidy group so it becomes **ungrouped** (`groupId === -1`), TabTidy remembers to leave that domain ungrouped on future tidy runs (and lists it as `Leave ungrouped` in Options where you can delete the rule anytime). If you click the **"Ungroup all"** button, TabTidy treats it as an explicit extension action and does **not** create learned rules.
5. **Tracking persistence across service worker restarts**: Manifest V3 service workers can sleep between interactions, so TabTidy stores its own group/tab ownership map in `chrome.storage.local` to ensure drag-based learning keeps working reliably after the browser idles.
6. **Duplicate URL normalization**: Strips `#fragments`, lowercases hostnames, removes a trailing slash from the path, strips `utm_*` and common ad/click tracking parameters (`fbclid`, `gclid`, `dclid`, `gbraid`, `wbraid`, `mc_cid`, `mc_eid`, `msclkid`, `_hsenc`, `_hsmi`, `igshid`), and keeps all other query parameters sorted for comparison.
7. **Unsaved-form title indicators**: When parking inactive tabs, TabTidy skips any tab whose title starts with common dirty-state markers (`●`, `•`, `◦`, `◉`, `⬤`, `*`, `✱`, `🔴`, `🟠`, `🟡`) or contains `(unsaved)`, `[unsaved]`, `(modified)`, `(edited)`, `(draft)`, or the word `unsaved`.
8. **Local-only SharePoint test simulation**: Because local test pages (`file://` or `localhost`) do not carry a `*.sharepoint.com` host, TabTidy includes conservative SharePoint title/path pattern matching (`<List/Library> - <Site name>`, document extensions, and meeting/recording timestamps) while keeping `localhost` out of the built-in domain table so local tests behave cleanly.
9. **Deep Classify execution**: When enabled by the user, Deep Classify uses `chrome.scripting.executeScript` in the `MAIN` world on demand during **Tidy tabs** for `*.sharepoint.com`, `*.office.com`, and `*.microsoft.com` tabs only, reading `window._spPageContextInfo` and `<meta>` tags without injecting persistent content scripts into every page.

---

## Features

- **Tidy tabs**: Classifies every ungrouped, non-pinned, non-internal tab in the current window into 20 built-in categories with exact colours and emoji prefixes (plus smart sub-groups).
- **Close duplicates**: Finds equal normalized URLs, keeps the pinned → active → leftmost copy, and closes the rest.
- **Park inactive tabs**: Unloads (`chrome.tabs.discard`) background tabs that are not active, not pinned, not playing audio, and have no unsaved-form title indicators.
- **Expand all / Collapse all / Ungroup all**: One-click buttons in the popup to expand every group, collapse every group, or ungroup all tabs in the current window at once.
- **Collapse groups I'm not in**: Optional persisted checkbox that collapses every tab group except the active tab's group.
- **Local learning & suggestions**: Learns from tab drags between groups and surfaces domains that show up uncategorized in **3 or more** tidy sessions.

---

## Installation (Google Chrome & Microsoft Edge)

### Before You Begin (If Downloading from Google Drive)
1. Download the **TabTidy** folder from Google Drive.
2. If it downloads as a `.zip` file, extract it to a permanent folder on your computer (for example, `Documents/TabTidy`) so that `manifest.json` sits directly inside `TabTidy/`.
3. Keep that folder in place — Chrome and Edge read unpacked extensions directly from that folder on disk.

### Installing in Google Chrome
1. Open Chrome and navigate to `chrome://extensions` in the address bar.
2. Turn on **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked** (top-left).
4. Select the `TabTidy` folder (the folder containing `manifest.json`).
5. Click the **Extensions** puzzle-piece icon in Chrome's toolbar and click the **Pin** icon next to **TabTidy** so it stays visible on your toolbar.

### Installing in Microsoft Edge
1. Open Microsoft Edge and navigate to `edge://extensions` in the address bar.
2. Turn on **Developer mode** using the toggle in the left sidebar (or top-right, depending on window width).
3. Click **Load unpacked**.
4. Select the exact same `TabTidy` folder (no build step or separate Edge manifest is needed).
5. Click the **Extensions** icon in Edge's toolbar and click the **Show in toolbar** (eye) icon next to **TabTidy** for one-click access.

---

## How to Use TabTidy (Chrome & Edge)

The extension works identically in both Google Chrome and Microsoft Edge:

1. **Open the popup**: Click the **TabTidy** icon in your browser toolbar (or trigger any action directly via keyboard shortcut). The header shows a live window count (`X open tabs · Y duplicates`).
2. **Tidy now**: Click **Tidy now** (the primary button, showing the number of ungrouped tabs ready to sort) to classify every ungrouped tab in the current window into named, coloured, emoji-prefixed tab groups.
   - Pinned tabs and browser-internal pages (`chrome://`, `edge://`, `about:`) are safely skipped.
   - Tabs already inside a group stay where they are, and existing groups with matching titles are reused rather than duplicated.
3. **Park inactive & Close duplicates**: Use the two quieter action buttons beneath **Tidy now** (each displays its live count when nonzero):
   - **Park inactive**: Unloads background tabs (`chrome.tabs.discard`) to free memory without closing them. Active tabs, pinned tabs, tabs playing audio, already-discarded tabs, internal pages, and tabs with unsaved-form indicators in their titles (such as a leading `●` or `(unsaved)`) are never parked.
   - **Close duplicates**: Closes duplicate tabs with matching normalized URLs (ignoring `#fragments`, trailing slashes, `utm_*`, `fbclid`, `gclid`, and other tracking parameters while keeping distinct query parameters). If a copy is pinned it is kept first, otherwise the active copy, otherwise the leftmost tab.
4. **Browse & manage your Groups**:
   - Click any group row in the popup's **Groups** list to expand it and inspect the tabs inside (favicon + title; click a tab to switch directly to it).
   - Hover or focus a group row for per-group **Collapse/Expand** and **Ungroup** actions, or use **Expand**, **Collapse**, and **Ungroup** in the toolbar to act on all groups at once.
   - Toggle **Collapse groups I'm not in** beneath the group list to automatically collapse every group except the one containing your active tab whenever you tidy or switch it on.
5. **Teach TabTidy as you browse**:
   - **Drag learning**: Drag any expanded tab row onto another group row in the popup (or use the row's **Move…** menu, or drag tabs directly in the browser tab strip). TabTidy remembers that domain and sends it straight to that category next time. Dragging a single tab out of all groups teaches TabTidy to leave that domain ungrouped (while clicking **Ungroup** never creates learned rules).
   - **Frequent stranger suggestions**: When an unmatched site lands in `🔖 Other` across **3 or more** tidy sessions, a suggestion card appears above the group list (`"Opened across N tidy sessions — assign a group?"`) with **Accept** and **Dismiss** buttons.
6. **Open Settings**: Click the **settings sliders icon** in the top-right corner of the popup (or right-click the TabTidy toolbar icon and choose **Options** in Chrome / **Extension options** in Edge) to manage **Preferences** (*Collapse inactive groups*, optional *Deep Classify*, and read-only *Park threshold* / *Suggestion sensitivity* info), **Learned corrections**, **Custom rules**, **Categories**, and the read-only **Keyboard shortcuts** reference.

---

## Keyboard Shortcuts

| Action | Windows / Linux | macOS |
|---|---|---|
| Tidy open tabs into groups | `Ctrl+Shift+Y` | `Command+Shift+Y` |
| Close duplicate tabs | `Ctrl+Shift+U` | `Command+Shift+U` |
| Park inactive tabs | `Ctrl+Shift+H` | `Command+Shift+H` |
| Expand all tab groups | *(unbound by default)* | *(unbound by default)* |
| Collapse all tab groups | *(unbound by default)* | *(unbound by default)* |
| Ungroup all tabs | *(unbound by default)* | *(unbound by default)* |

To change or assign shortcuts:
- **Google Chrome**: visit `chrome://extensions/shortcuts`
- **Microsoft Edge**: visit `edge://extensions/shortcuts`

---

## How Classification & Learning Work

Signals are checked in strict priority order (first match wins):

1. **User Custom Rules** (Options page): `Domain contains` → `URL path contains` → `Title contains`.
2. **Learned Rules**: Created automatically when you drag a tab out of a TabTidy group into another group (or out of groups altogether).
3. **SharePoint & Microsoft 365**: Inspects URL paths (`/Recordings/`, `stream.aspx`, `/Shared Documents/`, `/SitePages/`), SharePoint title patterns (`<File.xlsx> - <Site>`, `<List> - <Site>`, recording timestamps), and (when Deep Classify is enabled) `window._spPageContextInfo` site/list titles.
4. **Built-in Domain Table**: Over 300 well-known domains across 19 categories (at least 10 per category) at the top of `classifier.js`, covering personal staples (`mail.google.com`, `docs.google.com`, `youtube.com`, `amazon.com`, `slickdeals.net`) and work staples (`sharepoint.com`, `onedrive.live.com`, `teams.microsoft.com`, `outlook.office.com`, `github.com`).
5. **URL Path Patterns & Tab Title Keywords**: Catches document filenames, meeting recordings, and SharePoint-style titles.
6. **Page Metadata**: Only when **Deep Classify** is enabled.
7. **Fallback**: Anything unmatched goes into `🔖 Other` so no eligible tab is silently left behind.

### Smart Sub-Grouping
- **4+ tabs** from the same SharePoint site → `🗂️ <Site name>`
- **4+ tabs** from the same GitHub/GitLab/Bitbucket repository → `💻 <repo name>`
- **4+ tabs** from the same unmatched domain in `🔖 Other` → `<auto-picked emoji> <SiteName>` (picking an emoji from domain/site keywords, falling back to `🔖`).

### Frequent Strangers
When an unmatched `http`/`https` domain appears in `🔖 Other` across **3 or more** tidy sessions, the popup and options page show:
> *"You open `<domain>` a lot — which category?"*

Choose a category and click **Assign** to create a permanent custom domain rule.

---

## Adding Custom Rules & Editing Categories

Click the **⚙️** icon in the popup (or **Rules & settings**) to open the Options page:
- **Custom Rules**: Add, edit, or delete `Domain contains`, `URL path contains`, and `Title contains` rules. Two worked SharePoint examples (`/Recordings/` → `🎥 Meetings & Recordings`, and `Contoso Intranet` → `🗂️ SharePoint & Work Sites`) are pre-filled.
- **Categories**: Change the emoji or colour (across all 9 Chromium tab-group colours) of any built-in category, or add your own custom categories (leaving the emoji blank auto-picks one from keywords).
- **Learned Rules**: View every domain TabTidy learned from your drags, delete individual rules, or click **Reset everything learned**.

---

## Deep Classify & Permissions (Plain-Language Privacy Note)

- **Base permissions (`tabs`, `tabGroups`, `storage`)**: TabTidy requests **zero host permissions** on install. It reads only tab URLs, titles, and tab-group state provided by the browser, and stores settings/rules solely in `chrome.storage.local`.
- **Optional Deep Classify (`scripting` + `*://*.sharepoint.com/*`, `*://*.office.com/*`, `*://*.microsoft.com/*`)**: Off by default. Only when you toggle **Enable Deep Classify** on the Options page does the browser prompt you to allow access to Microsoft 365 domains.
- **What Deep Classify reads**: Strictly `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` title/site tags (`og:title`, `og:site_name`, `og:type`, `application-name`). It **never** reads document or page body content, **never** modifies pages, and **never** sends anything off your machine.
- TabTidy works completely without enabling Deep Classify.

---

## Acceptance Test Checklist

1. **Core tidying**: Open Gmail, a Google Doc, a YouTube video, an X feed, an Amazon product, a Slickdeals page, plus one pinned tab → click **Tidy tabs** → 6 named, coloured, emoji-prefixed groups (`✉️ Email`, `📄 Documents & Office`, `🎬 Video & Streaming`, `💬 Social`, `🛒 Shopping`, `🏷️ Deals`), pinned tab untouched, status reports counts.
2. **Duplicates**: Open the same article 3 times (one with `?utm_source=test`) → click **Close duplicates** → 1 copy remains, status reports `Closed 2 duplicates`.
3. **SharePoint simulation**: Open the 7 files inside `test/sharepoint-sim/` in your browser → click **Tidy tabs** → `Q4_Budget_Report.html` goes to `📄 Documents & Office`, `Weekly_Sync_Recording.html` goes to `🎥 Meetings & Recordings`, and the 5 `Project Apollo` pages form `🗂️ Project Apollo`.
4. **Drag learning**: Drag a tab from `🔖 Other` into `✉️ Email`, open another tab from that same domain, click **Tidy tabs** → it goes straight to `✉️ Email`, and the learned rule appears in Options with a Delete button.
5. **Frequent stranger suggestion**: Open tabs from an unknown domain across 3 tidy sessions → the popup shows the suggestion dropdown + Assign button.
6. **Microsoft Edge parity**: Load the same unpacked folder in `edge://extensions` and repeat Test 1 → identical behaviour, zero console errors.
7. **Internal pages safety**: Keep `chrome://extensions` (or `edge://extensions`) open while tidying → no errors; the internal page stays ungrouped.
