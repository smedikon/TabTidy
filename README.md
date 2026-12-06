# TabTidy

**Zero-dependency, 100% local tab organizer for Google Chrome and Microsoft Edge.**

TabTidy sorts open browser tabs into named, coloured, emoji-prefixed tab groups, closes duplicate URLs safely, parks inactive tabs to save memory, and learns from your manual drag corrections — all stored locally on your machine with zero network requests.

[Download v1.4.1 ZIP](https://github.com/smedikon/TabTidy/releases/latest) · [Visual Tutorial (Win & Mac)](./docs/tutorial.md) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Full Documentation](./docs/README.md) · [Privacy Policy](./PRIVACY.md) · [MIT License](./LICENSE)

![TabTidy before and after: eight loose tabs with two duplicates become six colour-coded groups after one click of Tidy now](./docs/images/before-after.svg)

---

## Features

- **Tidy now, Manual-Group-Safe Re-sort & 5-Step Undo:** Classifies ungrouped, non-pinned, non-internal tabs into **21 built-in categories** (including new **`🔍 Search`** plus configurable smart sub-groups). **Re-sort** preserves manual Chrome tab groups (sorting their tabs alphabetically inside) while re-sorting TabTidy-owned groups and ungrouped tabs A–Z with Deep Classify support. A **5-step session Undo stack** (`Undo (N)`) reverses `Tidy now`, `Close duplicates`, `Stash`, `Delete stash`, `Ungroup all`, `Ungroup group`, `Re-sort`, `Close tab`, and `Close group` across all affected windows — and is **never overwritten by background Auto-tidy**.
- **Searchable Move Popover & Smart Domain Learning:** Click **Move** on any tab to filter and move it into **Open groups**, unopened **Other categories** (auto-creating the group on click), or an inline **`+ New group…`** creator (ephemeral by default, with an optional **`Save as reusable category`** checkbox). **`Remember for <domain>`** defaults on for focused sites and **off for multi-purpose domains** (`google.com`, `youtube.com`, `reddit.com`, `docs.google.com`, `github.com`, `wikipedia.org`, `amazon.com`, etc.), Chrome tab-strip drags skip multi-purpose domains automatically, and whenever a move teaches a rule the footer offers one-click **`Don't learn`** without reverting the move.
- **Full `All windows` Sectioned View & Multi-Window Controls:** Switching to **All windows** renders **`This window`** first followed by collapsible **`Window 2`**, **`Window 3`**… sections with per-window counts, cross-window live search (`↑`/`↓` + `Enter` to focus any window/tab), and scoped **Tidy now**, **Close duplicates**, **Park inactive**, **Re-sort**, **Unfold bar**, **Fold bar**, **Ungroup**, **Collapse groups I'm not in**, and multi-window **Undo**.
- **Clarified Controls, 380px Row Density & Duplicate Preview:** Popup drawer chevrons (`▸`) stay distinct from browser tab-strip folding (**`Unfold bar`** / **`Fold bar`**, per-group fold icon, and subtle **`Collapsed`** badge). Group rows pair 2 quick hover icons (**Fold bar**, **Stash**) with a **`⋯` overflow menu** (**Rename & recolor**, **Park group**, **Ungroup**, **Close group**). Full-width tab rows show active, audible, parked, and `Dup` badges with hover/focus overlay **Move** + `×` controls, a collapsible **`Pinned`** section, drag-to-**`Ungrouped`**, and a clickable **`N duplicates`** header filter previewing **`Keep`** (`pinned → active → leftmost`) vs **`Close`** pairs before 1-click **Close duplicates**.
- **Expandable Stashed Groups & Pinned Workspaces:** Expand any stashed group to preview, open, or remove individual tabs with relative timestamps (`2h ago`). Toggle **`Pin`** to turn a stash into a reusable **Pinned workspace** (**Open** launches a fresh copy while keeping the template saved; unpinned stashes remain one-shot **Restore**). Safe stashing never closes internal `chrome://` tabs or the last tab in a window, and stash deletion is undoable.
- **Live Focus Mode, Park Inactive & Opt-In Autopilot:** **`Collapse groups I'm not in`** reacts live on group-to-group tab switches (~150ms debounce) while ignoring pinned and ungrouped tabs. **Park inactive** unloads idle background tabs immediately or after `15m / 30m / 1h / 4h` while protecting active, pinned, audible, and unsaved-form tabs, alongside optional **Auto-tidy new tabs** and **Scheduled Auto-Park** — plus a persistent **Side Panel** that guards open menus against background refreshes.
- **Simplified 4-Tab Settings, Appearance Theme & 100% Local Privacy:** Switch between **`Auto` (System)**, **`Light`**, and **`Dark`** modes from the popup header theme button or **Settings → General** (synced live across popup, Side Panel, and Settings, and preserved in backups). Settings are organized into **General** (everyday controls, **Appearance**, inline suggestions, collapsed **Advanced**), **Rules & Learned** (unified `Domain` / `URL path` / `Title` rule builder with hostname-only `Domain` matching, **`Leave ungrouped`** custom rules, collapsible **`Test a URL`**, and inline-editable/promotable Learned rules), **Categories** (inline custom category rename and rule-count delete confirmation), and **Backup & Shortcuts** (local JSON Export / Merge Import). Zero external dependencies, zero analytics, and zero host permissions requested on install.

---

## Quick Install (Google Chrome & Microsoft Edge)

The same download works identically in both **Google Chrome** and **Microsoft Edge**.

### 1. Get the Extension Folder

- **Option A — Clone with Git (Recommended for 1-command updates):**
  ```bash
  git clone https://github.com/smedikon/TabTidy.git
  ```
- **Option B — Download Release ZIP (No Git required):** Download **`TabTidy-v1.4.1.zip`** from the [latest GitHub Release](https://github.com/smedikon/TabTidy/releases/latest), extract it, and keep the folder in a permanent directory (for example, `C:\Users\<YourName>\Documents\TabTidy` on Windows or `~/Documents/TabTidy` on macOS). *(If using **Code → Download ZIP**, select the inner `TabTidy` folder where `manifest.json` sits directly inside.)*

Keep that folder in place — Chrome and Edge read unpacked extensions directly from disk.

### 2. Load Unpacked

1. Open `chrome://extensions` (Google Chrome) or `edge://extensions` (Microsoft Edge).
2. Turn on **Developer mode** (top-right in Chrome; left sidebar or top-right in Edge).
3. Click **Load unpacked** and select the `TabTidy` folder containing `manifest.json`.
4. Pin **TabTidy** to your toolbar (Extensions puzzle icon → **Pin** in Chrome; Extensions icon → eye icon **Show in toolbar** in Edge).

### 3. Updating TabTidy

- **Installed via Git (Recommended):** Run `git pull` inside your `TabTidy` folder, then click **Reload (`↻`)** on the **TabTidy** card at `chrome://extensions` or `edge://extensions`.
- **Installed via Release ZIP:** Extract the new `TabTidy-v*.zip` over your **existing** `TabTidy` folder (without removing the extension), then click **Reload (`↻`)**. All preferences, rules, learned corrections, and stashed groups stay intact locally.

> Prefer a visual walkthrough with light/dark mode screenshots and Windows vs. macOS folder tips? Follow the **[Visual Step-by-Step Tutorial (Windows & macOS)](./docs/tutorial.md)**.

---

## How to Use & Keyboard Shortcuts

1. Click the **TabTidy** icon in your toolbar to view live counts (`X open tabs · Y duplicates` — click **`Y duplicates`** to preview `Keep` vs `Close` pairs), switch between **This window** and **All windows**, filter tabs with `↑`/`↓` + `Enter`, click **Tidy now**, **Park inactive**, **Close duplicates**, or **Re-sort**, cycle **Auto / Dark / Light** theme via the header theme icon, or pop TabTidy into the persistent **Side Panel**.
2. Expand **Pinned**, **Ungrouped**, or any group row to view, close (`×`), drag tabs between groups (or onto **Ungrouped** to ungroup), click **Move** to open the searchable **Move popover** (open groups, unopened categories, or **`+ New group…`** with smart `Remember for <domain>` and footer **`Don't learn`**), use **`⋯`** on a group for **Rename & recolor / Park group / Ungroup / Close group**, or click **Stash** to save a group (and optionally **Pin** it as a reusable workspace).
3. Click the **settings sliders icon** in the top-right corner of the popup (or right-click the toolbar icon → **Options**) to open the 4-tab **TabTidy Settings** (**General** + **Advanced**, **Rules & Learned**, **Categories**, and **Backup & Shortcuts**).

| Action | Windows / Linux | macOS | Notes |
|---|---|---|---|
| **Tidy now** | `Ctrl+Shift+Y` | `Command+Shift+Y` | Groups eligible ungrouped tabs |
| **Close duplicates** | `Ctrl+Shift+U` | `Command+Shift+U` | Keeps pinned → active → leftmost |
| **Park inactive** | `Ctrl+Shift+H` | `Command+Shift+H`* | *Rebind on macOS Chrome if reserved for *Hide Window* |
| **Expand / Collapse / Ungroup all** | *(unbound by default)* | *(unbound by default)* | Configurable in extensions shortcuts |

Rebind or assign shortcuts anytime at `chrome://extensions/shortcuts` or `edge://extensions/shortcuts`.

---

## How Classification & Smart Sub-Grouping Work

Signals are evaluated in strict priority order (first match wins):

1. **User Custom Rules** (**Settings → Rules & Learned**): Unified builder checking `Domain` (hostname-only — never matches URL paths or query strings) → `URL path` → `Title`, targeting any category or **`Leave ungrouped`**.
2. **Learned Rules**: Saved when you move/drag focused domains (multi-purpose domains like `google.com`, `youtube.com`, and `reddit.com` are skipped by default; toggleable via `Remember for <domain>` and reversible via footer **`Don't learn`**). Editable inline or promotable to Custom rules in Settings. Bulk **Ungroup** never creates learned rules.
3. **SharePoint & Microsoft 365**: URL path signals (`/Recordings/`, `stream.aspx`, `/Shared Documents/`, `/SitePages/`), SharePoint title patterns, and optional on-demand metadata when **Deep Classify** is enabled (including on already-grouped tabs during **Re-sort**).
4. **Built-in Domain Table**: Over 300 pre-indexed domains across **21 built-in categories** (including new **`🔍 Search`** and fallback `🔖 Other`), picking the longest hostname or path match (so `mail.google.com`, `calendar.google.com`, `atlassian.net/wiki`, etc. route accurately).
5. **URL Path Patterns & Tab Title Keywords**: Detects document extensions, meeting recordings, deals, and recipes.
6. **Optional Deep Classify Metadata** *(off by default)*.
7. **Fallback**: Anything unmatched sorts cleanly into `🔖 Other` so no eligible tab is ignored.

### Smart Sub-Grouping
- **4+ tabs** from the same SharePoint site → `🗂️ <Site name>`
- **4+ tabs** from the same GitHub, GitLab, or Bitbucket repo → `💻 <repo>`
- **4+ tabs** from the same unmatched domain in `🔖 Other` → `<auto-emoji> <SiteName>`

---

## Privacy & Permissions

- **Base install (`tabs`, `tabGroups`, `storage`, `sidePanel`, `alarms`):** Zero host permissions requested on install. Persistent settings, rules, stashed groups, and pinned workspaces stay in `chrome.storage.local`; the 5-step Undo stack and popup status use session-only `chrome.storage.session` and `sessionStorage`.
- **Optional Deep Classify (`scripting` + `*://*.sharepoint.com/*`, `*://*.office.com/*`, `*://*.microsoft.com/*`):** Off by default. Reads only page title/context metadata (`window._spPageContextInfo` and `<meta>` tags) on demand during tidying or **Re-sort** — never reads document bodies and never leaves your browser.

See [PRIVACY.md](./PRIVACY.md) for the full plain-language privacy policy.

---

## Development, Testing & Packaging

No npm packages or build tools are required.

- **Run the automated test suite** (Node.js 18+ or macOS `jsc`):
  ```bash
  node test/run-tests.js
  ```
- **Build a clean extension-only ZIP archive** (`dist/TabTidy-v<version>.zip`, excluding docs and tests):
  ```bash
  python3 scripts/package-extension.py
  ```
- **Test SharePoint simulation pages locally:** Open `test/sharepoint-sim/*.html` in Chrome or Edge and run **Tidy now**.

---

## License

Released under the [MIT License](./LICENSE).
