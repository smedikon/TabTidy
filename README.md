# TabTidy

**Zero-dependency, 100% local tab organizer for Google Chrome and Microsoft Edge.**

TabTidy sorts open browser tabs into named, coloured, emoji-prefixed tab groups, closes duplicate URLs safely, parks inactive tabs to save memory, and learns from your manual drag corrections — all stored locally on your machine with zero network requests.

[Download v1.3.0 ZIP](https://github.com/smedikon/TabTidy/releases/latest) · [Visual Tutorial (Win & Mac)](./docs/tutorial.md) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Full Documentation](./docs/README.md) · [Privacy Policy](./PRIVACY.md) · [MIT License](./LICENSE)

![TabTidy before and after: eight loose tabs with two duplicates become six colour-coded groups after one click of Tidy now](./docs/images/before-after.svg)

---

## Features

- **Tidy now, Re-sort & 1-click Undo:** Classifies ungrouped, non-pinned, non-internal tabs into 20 built-in categories (plus configurable smart sub-groups), **Re-sort** updates existing groups alphabetically after rule changes, and footer **Undo** reverses the last tidy, duplicate cleanup, or stash.
- **This window / All windows Scope:** Switch between current-window and all-windows scope for **Tidy now**, **Close duplicates**, **Park inactive**, and **Re-sort**.
- **Close duplicates:** Detects equal normalized URLs (stripping `#fragments`, trailing slashes, `utm_*`, `fbclid`, `gclid`, and common click-tracking params while preserving real query parameters) and keeps **pinned → active → leftmost**.
- **Park inactive & Opt-In Autopilot:** Unloads inactive background tabs immediately or after a `15m / 30m / 1h / 4h` delay, plus optional (off-by-default) **Auto-tidy new tabs** and **Scheduled Auto-Park** in **TabTidy Settings**.
- **Rule Tester & Instant Suggestions:** Preview which rule matches any URL/title live inside **TabTidy Settings**, and clicking **Accept** on a frequent-domain suggestion immediately moves matching open tabs into that group.
- **Groups, Search, Tab Close & Side Panel:** Filter tabs or groups live (press `Enter` to jump to the top match), inspect loose tabs in the collapsible **Ungrouped** drawer, close individual tabs (`×`), or click the header icon to pop TabTidy into the persistent **Side Panel**.
- **Session Stashing (One-Shot):** Click **Stash** on any group to save its colour, title, and tabs locally and close them out of your tab strip (with footer **Undo**); click **Restore** in the **Stashed** tray to reopen the exact group and remove it from the tray.
- **Drag-to-learn & customizable suggestions:** Dragging a tab out of a TabTidy group into another group teaches TabTidy `domain → category` locally; unmatched domains surface an inline **Accept** / **Dismiss** suggestion card after your chosen threshold (`Off / 2 / 3 / 5 sessions`).
- **Backup & 100% Local Privacy:** Export or merge-import your categories, rules, learned corrections, stashed groups, and preferences as local JSON anytime — zero external dependencies, zero analytics, and zero host permissions requested on install.

---

## Quick Install (Google Chrome & Microsoft Edge)

The same download works identically in both **Google Chrome** and **Microsoft Edge**.

### 1. Get the Extension Folder

- **Option A — Clone with Git (Recommended for 1-command updates):**
  ```bash
  git clone https://github.com/smedikon/TabTidy.git
  ```
- **Option B — Download Release ZIP (No Git required):** Download **`TabTidy-v1.3.0.zip`** from the [latest GitHub Release](https://github.com/smedikon/TabTidy/releases/latest), extract it, and keep the folder in a permanent directory (for example, `C:\Users\<YourName>\Documents\TabTidy` on Windows or `~/Documents/TabTidy` on macOS). *(If using **Code → Download ZIP**, select the inner `TabTidy` folder where `manifest.json` sits directly inside.)*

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

1. Click the **TabTidy** icon in your toolbar to view live window counts (`X open tabs · Y duplicates`), filter open tabs, click **Tidy now**, **Park inactive**, or **Close duplicates**, or click the header **Side Panel** icon to keep TabTidy open beside your browser window.
2. Expand **Ungrouped** or any group row to view, close (`×`), or drag tabs between groups (or pick **`Move…`**, or drag directly in the browser tab strip), and click **Stash** on a group to save and close it for later.
3. Click the **settings sliders icon** in the top-right corner of the popup (or right-click the toolbar icon → **Options**) to open **TabTidy Settings** and manage **Preferences** (including **Park threshold** and **Suggestion sensitivity**), **Learned corrections** (**Remove** / **Reset all learned**), **Custom rules**, **Categories**, **Backup & transfer** (local JSON Export / Merge Import), and **Keyboard shortcuts**.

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

1. **User Custom Rules** (**TabTidy Settings**): `Domain contains` → `URL path contains` → `Title contains`.
2. **Learned Rules**: Created automatically when you manually drag a tab from one group to another (or teach `Leave ungrouped` by dragging a single tab out of all groups; clicking bulk **Ungroup** never creates learned rules).
3. **SharePoint & Microsoft 365**: URL path signals (`/Recordings/`, `stream.aspx`, `/Shared Documents/`, `/SitePages/`), SharePoint title patterns, and optional on-demand metadata when **Deep Classify** is enabled.
4. **Built-in Domain Table**: Over 300 pre-indexed domains across 19 categories (plus fallback `🔖 Other`), picking the longest hostname or path match.
5. **URL Path Patterns & Tab Title Keywords**: Detects document extensions, meeting recordings, deals, and recipes.
6. **Optional Deep Classify Metadata** *(off by default)*.
7. **Fallback**: Anything unmatched sorts cleanly into `🔖 Other` so no eligible tab is ignored.

### Smart Sub-Grouping
- **4+ tabs** from the same SharePoint site → `🗂️ <Site name>`
- **4+ tabs** from the same GitHub, GitLab, or Bitbucket repo → `💻 <repo>`
- **4+ tabs** from the same unmatched domain in `🔖 Other` → `<auto-emoji> <SiteName>`

---

## Privacy & Permissions

- **Base install (`tabs`, `tabGroups`, `storage`):** Zero host permissions requested on install. Everything stays in `chrome.storage.local` on your device.
- **Optional Deep Classify (`scripting` + `*://*.sharepoint.com/*`, `*://*.office.com/*`, `*://*.microsoft.com/*`):** Off by default. Reads only page title/context metadata (`window._spPageContextInfo` and `<meta>` tags) on demand during tidying — never reads document bodies and never leaves your browser.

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
