# TabTidy Documentation

> **Start Here — Guided Visual Walkthrough:** New to TabTidy? Follow the **[Step-by-Step Visual Tutorial (Windows & macOS)](./tutorial.md)** on GitHub, or view it on the **[live GitHub Pages site](https://smedikon.github.io/TabTidy/tutorial.html)**.  
> **Live Interactive Simulator:** Try the **[Interactive TabTidy Simulator](https://smedikon.github.io/TabTidy/)** on GitHub Pages (or open `docs/index.html` locally in Chrome or Edge).  
> **Latest Download:** Grab `TabTidy-v1.4.1.zip` from **[GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest)**.

![TabTidy before and after: eight loose tabs with two duplicates become six colour-coded groups after one click of Tidy now](images/before-after.svg)

## Contents

- **[Step-by-Step Visual Tutorial (Windows & macOS) →](./tutorial.md)**
- [Installation (Google Chrome & Microsoft Edge)](#installation-google-chrome--microsoft-edge)
- [Updating TabTidy](#updating-tabtidy)
- [Popup Controls & Keyboard Shortcuts](#popup-controls--keyboard-shortcuts)
- [5 Concrete Usage Examples](#5-concrete-usage-examples)
- [How Classification Works](#how-classification-works)
- [All 21 Built-in Categories](#all-21-built-in-categories)
- [Custom Rules, Adaptation & 4-Tab Settings](#custom-rules-adaptation--4-tab-settings)
- [Deep Classify & Privacy](#deep-classify--privacy)
- [Troubleshooting & FAQ](#troubleshooting--faq)

---

## Installation (Google Chrome & Microsoft Edge)

> Looking for screenshots and folder paths for Windows 10/11 and Finder on macOS? See [Step 1 of the Visual Tutorial](./tutorial.md#step-1--download-clone--load-unpacked-windows--macos).

TabTidy works identically in both Google Chrome and Microsoft Edge from the same folder.

### 1. Get the `TabTidy` Folder

- **Option A — Clone with Git (Recommended for 1-command updates):**
  ```bash
  git clone https://github.com/smedikon/TabTidy.git
  ```
- **Option B — Download Release ZIP (No Git required):** Download **`TabTidy-v1.4.1.zip`** from **[GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest)** and extract it to a permanent folder on disk (make sure `manifest.json` sits directly inside).

Keep the folder in a permanent location on your disk (make sure `manifest.json` sits directly inside `TabTidy/`).

### 2. Load Unpacked in Google Chrome
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** (top-left).
4. Select the `TabTidy` folder.
5. Click the **Extensions** puzzle icon in Chrome's toolbar and click **Pin** next to **TabTidy**.

### 3. Load Unpacked in Microsoft Edge
1. Open `edge://extensions` in Microsoft Edge.
2. Enable **Developer mode** (left sidebar or top-right toggle).
3. Click **Load unpacked**.
4. Select the exact same `TabTidy` folder.
5. Click the **Extensions** icon in Edge's toolbar and click **Show in toolbar** (eye icon) next to **TabTidy**.

### Updating TabTidy
Keep your settings, custom rules, learned corrections, and stashed groups intact when updating:
- **Installed via Git (Recommended):** Run `git pull` inside your `TabTidy` folder (`cd ~/Documents/TabTidy && git pull` on macOS/Linux, or `cd "$HOME\Documents\TabTidy"; git pull` in Windows PowerShell), then open `chrome://extensions` or `edge://extensions` and click the **Reload (`↻`)** icon on the **TabTidy** card.
- **Installed via Release ZIP:** Download the newest `TabTidy-v*.zip` from **[GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest)**, extract it over your **existing** `TabTidy` folder (do not remove the extension first), and click **Reload (`↻`)** on `chrome://extensions` or `edge://extensions`.

---

## Popup Controls & Keyboard Shortcuts

| Control | What It Does | Default Shortcut |
|---|---|---|
| **Tidy now** | Classifies every ungrouped, non-pinned, non-internal tab into named, coloured, emoji-prefixed groups across 21 built-in categories (honors **This window** / **All windows**) | `Ctrl+Shift+Y` / `Command+Shift+Y` |
| **Park inactive** | Unloads inactive background tabs from memory to save RAM while skipping active, pinned, audible, and unsaved-form tabs (honors scope) | `Ctrl+Shift+H` / `Command+Shift+H` |
| **Close duplicates** | Closes tabs with equal normalized URLs, keeping **pinned → active → leftmost**; click **`N duplicates`** in the header first to preview **`Keep`** vs **`Close`** pairs | `Ctrl+Shift+U` / `Command+Shift+U` |
| **Move popover** | Searchable per-tab popover to move into **Open groups**, unopened **Other categories** (auto-creating the group), inline **`+ New group…`** (ephemeral or *Save as reusable category*), or **Ungroup**, with smart **`Remember for <domain>`** & footer **`Don't learn`** | — |
| **Groups, Pinned & Ungrouped** | Collapsible **`Pinned`** drawer, full-width tab rows with active/audible/parked/`Dup` badges and overlay **Move**/`×` controls, popup drawer `▸` separate from tab-bar **`Collapsed`** badge, group hover **Fold bar** + **Stash** + **`⋯`** (**Rename & recolor**, **Park group**, **Ungroup**, **Close group**), and drag-to-**`Ungrouped`** | — |
| **Unfold bar / Fold bar / Ungroup** | Scoped bulk controls to unfold all groups in the browser tab bar, fold all groups in the tab bar, or ungroup tabs without creating learned rules | *(Rebindable in shortcuts)* |
| **Theme switcher (`Auto` / `Dark` / `Light`)** | Header icon cycles between **Auto (System)**, **Dark**, and **Light** modes (or pick directly in **Settings → General → Appearance**), synced live across popup, Side Panel, and Settings | — |
| **Search & Side Panel** | Live-filter open tabs or groups across the current scope (`↑`/`↓` + `Enter` to activate any match), or pop out into the persistent **Side Panel** (live-refresh guarded while menus/inputs are open) | — |
| **Expandable Stashes & Pinned Workspaces** | **Stash** saves a group safely (never closing `chrome://` tabs or the last tab in a window). Expand any stash to preview, open, or remove single tabs with relative timestamps (`2h ago`); toggle **`Pin`** for a reusable **Pinned workspace** (**Open** keeps the template saved; unpinned stashes are one-shot **Restore**) | — |
| **This window / All windows** | Renders **`This window`** plus collapsible **`Window 2`**, **`Window 3`**… sections with cross-window search, tab focusing across windows, and scoped bulk actions & Undo | — |
| **Re-sort** | Preserves manual Chrome tab groups (sorting their tabs alphabetically inside) while re-classifying TabTidy-owned groups & ungrouped tabs (including Deep Classify on grouped M365 tabs) and ordering all groups A–Z | — |
| **Collapse groups I'm not in** | Remembered switch that reacts **live** on group-to-group tab switches (~150ms debounce) while ignoring pinned and ungrouped tabs | — |
| **5-Step Session Undo** | Footer **`Undo`** / **`Undo (N)`** reverses up to 5 actions (`Tidy now`, `Close duplicates`, `Stash`, `Delete stash`, `Ungroup all`, `Ungroup group`, `Re-sort`, `Close tab`, `Close group`) across all affected windows — never overwritten by background **Auto-tidy** | — |

Customize or assign any shortcut at `chrome://extensions/shortcuts` (Chrome) or `edge://extensions/shortcuts` (Edge).

---

## 5 Concrete Usage Examples

### Example 1: Tidying Everyday Tabs Alongside Pinned & Internal Pages
- **Open tabs**: `Calendar` (pinned), `chrome://extensions`, `mail.google.com`, `docs.google.com`, `youtube.com/watch?v=...`, `x.com/home`, `amazon.com/dp/...`, `slickdeals.net/f/...`
- **Action**: Click **Tidy now**
- **Result**: Footer status shows `Sorted 6 tabs into 6 groups`. Six groups appear in the popup list (`✉️ Email`, `📄 Documents & Office`, `🎬 Video & Streaming`, `💬 Social`, `🛒 Shopping`, `🏷️ Deals`) while the pinned tab and `chrome://extensions` remain untouched and ungrouped.

### Example 2: Organizing SharePoint & Microsoft 365 Tabs
- **Open tabs**:
  - `Q4_Budget_Report.xlsx - Project Apollo`
  - `Weekly Sync-20261115_140000-Meeting Recording.mp4`
  - 5 pages from the same team site (`Home - Project Apollo`, `News - Project Apollo`, `Tasks - Project Apollo`, `Calendar - Project Apollo`, `Team Directory - Project Apollo`)
- **Action**: Click **Tidy now**
- **Result**: The spreadsheet lands in `📄 Documents & Office`, the recording lands in `🎥 Meetings & Recordings`, and the 5 team site tabs automatically form their own smart sub-group **`🗂️ Project Apollo`**.

### Example 3: Previewing & Cleaning Up Duplicate Tabs with Tracking Parameters
- **Open tabs**:
  1. `https://example.com/article?utm_source=digest&utm_medium=email#top`
  2. `https://Example.COM/article/` *(active tab)*
  3. `https://example.com/article?fbclid=12345`
  4. `https://example.com/article?page=2`
- **Action**: Click **`2 duplicates`** in the popup header to inspect **`Keep`** (Tab 2) vs **`Close`** (Tabs 1 & 3), then click **Close duplicates**
- **Result**: Status shows `closed 2 duplicates`. Tabs 1 and 3 are closed (reversible via 5-step **Undo**); the active copy (Tab 2) and `?page=2` (Tab 4, distinct query parameter) remain open.

### Example 4: Freeing RAM Safely with "Park inactive"
- **Open tabs**: A silent background article tab, an active tab, a pinned tab, a YouTube tab playing audio, and two tabs with unsaved-form titles (`● Draft Note` and `Timesheet (unsaved)`).
- **Action**: Click **Park inactive** (or open a group's **`⋯`** menu → **Park group**)
- **Result**: Status shows `parked 1`. Only the silent, saved background tab is discarded; active, pinned, audible, and unsaved tabs remain loaded.

### Example 5: Teaching TabTidy New Sites (With Multi-Purpose Protection)
1. **Searchable Move popover**: Open an unrecognized site (`portal.example.org`), click **Move**, pick any open group, auto-create an unopened category (like `🤖 AI Tools`), or click **`+ New group…`** (ephemeral by default, or tick *Save as reusable category*). **`Remember for portal.example.org`** is pre-checked for focused sites and **unchecked by default** for multi-purpose domains (`google.com`, `youtube.com`, `reddit.com`, etc.). Whenever a rule is learned, click **`Don't learn`** in the footer if you change your mind without reverting the move.
2. **Drag-to-learn & frequent suggestions**: Dragging a focused-domain tab onto another group (or onto **Ungrouped** to ungroup) works in the popup or browser tab strip (multi-purpose domains are skipped on tab-strip drags). Unknown domains seen across your configured session threshold (default **3 tidy sessions**) surface an inline **Accept** / **Dismiss** suggestion card.

---

## How Classification Works

Signals are evaluated in strict priority order — the first match wins:

```mermaid
flowchart TD
    T["Open ungrouped tab"] --> P1{"1. User Custom Rule?<br/>(domain → path → title)"}
    P1 -- Yes --> G["Assign matched category"]
    P1 -- No --> P2{"2. Learned Rule?<br/>(from past drag)"}
    P2 -- Yes --> G
    P2 -- No --> P3{"3. SharePoint / M365 or<br/>Built-in Domain Table?"}
    P3 -- Yes --> G
    P3 -- No --> P4{"4. URL Path Patterns?"}
    P4 -- Yes --> G
    P4 -- No --> P5{"5. Tab Title Keywords?"}
    P5 -- Yes --> G
    P5 -- No --> P6{"6. Deep Classify Metadata?<br/>(if enabled)"}
    P6 -- Yes --> G
    P6 -- No --> O["7. Fallback: 🔖 Other<br/>(+ smart sub-group if 4+ from same domain)"]
```

---

## All 21 Built-in Categories

| Category | Group Chip | Chromium Colour | Example Seeded Domains |
|---|---|---|---|
| Email | `✉️ Email` | `blue` | `mail.google.com`, `outlook.office.com`, `proton.me` |
| Documents & Office | `📄 Documents & Office` | `cyan` | `docs.google.com`, `drive.google.com`, `onedrive.live.com` |
| SharePoint & Work Sites | `🗂️ SharePoint & Work Sites` | `yellow` | `*.sharepoint.com`, `atlassian.net/wiki`, `confluence.atlassian.com` |
| Meetings & Recordings | `🎥 Meetings & Recordings` | `yellow` | `meet.google.com`, `zoom.us`, `stream.microsoft.com` |
| Social | `💬 Social` | `pink` | `x.com`, `reddit.com`, `linkedin.com`, `discord.com`, `whatsapp.com`, `telegram.org` |
| Video & Streaming | `🎬 Video & Streaming` | `red` | `youtube.com`, `netflix.com`, `twitch.tv`, `vimeo.com` |
| Music & Audio | `🎵 Music & Audio` | `purple` | `open.spotify.com`, `music.youtube.com`, `bandcamp.com` |
| News & Media | `📰 News & Media` | `grey` | `nytimes.com`, `bbc.com`, `reuters.com`, `theverge.com` |
| Shopping | `🛒 Shopping` | `orange` | `amazon.com`, `ebay.com`, `target.com`, `bestbuy.com` |
| Deals | `🏷️ Deals` | `green` | `slickdeals.net`, `woot.com`, `dealnews.com`, `kinjadeals.com` |
| Finance & Banking | `💰 Finance & Banking` | `green` | `chase.com`, `fidelity.com`, `paypal.com`, `stripe.com` |
| Work & Collaboration | `🤝 Work & Collaboration` | `yellow` | `teams.microsoft.com`, `slack.com`, `atlassian.net`, `calendar.google.com`, `linear.app`, `figma.com` |
| Dev & Code | `💻 Dev & Code` | `grey` | `github.com`, `localhost`, `supabase.com`, `cloudflare.com`, `aws.amazon.com`, `cursor.com`, `vercel.com` |
| AI Tools | `🤖 AI Tools` | `purple` | `chatgpt.com`, `claude.ai`, `gemini.google.com`, `perplexity.ai`, `x.ai`, `deepseek.com` |
| Research & Reference | `📚 Research & Reference` | `cyan` | `wikipedia.org`, `scholar.google.com`, `arxiv.org` |
| Travel | `✈️ Travel` | `orange` | `flights.google.com`, `expedia.com`, `airbnb.com` |
| Food & Recipes | `🍔 Food & Recipes` | `orange` | `allrecipes.com`, `seriouseats.com`, `doordash.com` |
| Health & Fitness | `🏥 Health & Fitness` | `green` | `mayoclinic.org`, `webmd.com`, `strava.com` |
| Sports | `🏀 Sports` | `red` | `espn.com`, `nba.com`, `nfl.com`, `formula1.com` |
| Search | `🔍 Search` | `cyan` | `google.com`, `bing.com`, `duckduckgo.com`, `search.brave.com`, `kagi.com`, `ecosia.org` |
| Other | `🔖 Other` | `grey` | Unmatched domains (always grouped, never left behind) |

---

## Custom Rules, Adaptation & 4-Tab Settings

Open **TabTidy Settings** via the top-right **settings sliders icon** in the popup (or right-click the TabTidy toolbar icon → **Options** / **Extension options**). Settings are organized into **4 focused tabs** (keyboard `←`/`→` accessible):

1. **General**: Everyday preferences (**Appearance / Theme**: `Auto`, `Light`, or `Dark`, **Collapse inactive groups**, **Auto-tidy new tabs**, **Park threshold** `Immediate / 15m / 30m / 1h / 4h`, and **Scheduled Auto-Park**), inline **Suggested sites** (only shown when non-empty, reflecting your configured threshold), and a collapsed **`Advanced`** disclosure housing **Deep Classify (Microsoft 365)**, **Suggestion sensitivity** (`Off / 2 / 3 / 5 sessions`), and **Smart sub-group threshold** (`Off / 3 / 4 / 6 tabs`).
2. **Rules & Learned**:
   - **Unified Rule Builder**: One form `[Match: Domain | URL path | Title] [Pattern] → [Category or Leave ungrouped]`. **`Domain`** rules match hostnames only (never URL paths or query strings).
   - **Collapsible `Test a URL` Rule Tester**: Preview which rule or built-in signal matches any URL/title live.
   - **Searchable Custom Rules & Editable Learned Rules**: Filter custom rules with type badges and inline editing; edit any learned rule's target category (or **`Leave ungrouped`**) inline, **promote** it to a permanent Custom rule, or delete it (with inline confirmation before **Reset all learned**).
3. **Categories**: Compact add-category form (optional auto-picked emoji), searchable list with **inline rename for custom categories**, emoji & colour pickers for all 21 built-in and custom categories, and inline confirmation showing how many attached custom/learned rules will be removed before deleting a custom category.
4. **Backup & Shortcuts**: Local JSON **Export** and **Import (Merge)** (preserving theme preference, pinned workspaces, and `Leave ungrouped` custom rules) plus the Keyboard Shortcuts reference.

---

## Deep Classify & Privacy

- **Base permissions (`tabs`, `tabGroups`, `storage`, `sidePanel`, `alarms`)**: Zero host permissions on install. TabTidy works completely without optional permissions; persistent rules, categories, stashes, and pinned workspaces stay in `chrome.storage.local`, while the 5-step Undo stack and popup status use session-only `chrome.storage.session` and `sessionStorage`.
- **Optional Deep Classify (`scripting` + `*.sharepoint.com`, `*.office.com`, `*.microsoft.com`)**: Off by default. Only when enabled under **Settings → General → Advanced** does TabTidy ask for host access so it can read `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` tags during **Tidy now** or **Re-sort**.
- **Zero telemetry, zero network calls**: All rules, counts, workspaces, and settings stay strictly local on your device.

---

## Troubleshooting & FAQ

- **Why didn't Fold bar collapse the active tab's group?**
  Chromium automatically keeps a group containing the currently focused tab expanded, or expands it if you switch to a tab inside it. All other groups fold in the browser tab bar and display a subtle **`Collapsed`** badge in the popup.
- **Why did a site stay ungrouped when I clicked Tidy now?**
  TabTidy intentionally skips **pinned tabs** (shown in the collapsible **Pinned** section), **browser-internal pages** (`chrome://`, `edge://`, `about:`), tabs **already inside a group**, and sites matched by a **`Leave ungrouped`** custom or learned rule.
- **Why didn't moving a Google or YouTube tab create a learned rule?**
  Multi-purpose domains (`google.com`, `youtube.com`, `reddit.com`, `docs.google.com`, `github.com`, `wikipedia.org`, `amazon.com`, etc.) default **`Remember for <domain>`** to unchecked in the Move popover and are skipped on Chrome tab-strip drags so a one-off move doesn't hijack unrelated future tabs. You can still opt in by checking `Remember for <domain>` or adding a `URL path` / `Title` custom rule in **Settings → Rules & Learned**.
- **How do I undo or edit a learned rule?**
  Right after moving a tab, click **`Don't learn`** in the popup footer. Anytime later, open **TabTidy Settings → Rules & Learned** to edit the learned rule's target category inline, **promote** it to a Custom rule, remove it, or click **Reset all learned**.
