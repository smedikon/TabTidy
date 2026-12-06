# TabTidy Documentation

> **Start Here — Guided Visual Walkthrough:** New to TabTidy? Follow the **[Step-by-Step Visual Tutorial (Windows & macOS)](./tutorial.md)** on GitHub, or view it on the **[live GitHub Pages site](https://smedikon.github.io/TabTidy/tutorial.html)**.  
> **Live Interactive Simulator:** Try the **[Interactive TabTidy Simulator](https://smedikon.github.io/TabTidy/)** on GitHub Pages (or open `docs/index.html` locally in Chrome or Edge).  
> **Latest Download:** Grab `TabTidy-v1.3.0.zip` from **[GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest)**.

![TabTidy before and after: eight loose tabs with two duplicates become six colour-coded groups after one click of Tidy now](images/before-after.svg)

## Contents

- **[Step-by-Step Visual Tutorial (Windows & macOS) →](./tutorial.md)**
- [Installation (Google Chrome & Microsoft Edge)](#installation-google-chrome--microsoft-edge)
- [Updating TabTidy](#updating-tabtidy)
- [Popup Controls & Keyboard Shortcuts](#popup-controls--keyboard-shortcuts)
- [5 Concrete Usage Examples](#5-concrete-usage-examples)
- [How Classification Works](#how-classification-works)
- [All 20 Built-in Categories](#all-20-built-in-categories)
- [Custom Rules, Adaptation & Drag Learning](#custom-rules-adaptation--drag-learning)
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
- **Option B — Download Release ZIP (No Git required):** Download **`TabTidy-v1.3.0.zip`** from **[GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest)** and extract it to a permanent folder on disk (make sure `manifest.json` sits directly inside).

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
| **Tidy now** | Classifies every ungrouped, non-pinned, non-internal tab in the current window into named, coloured, emoji-prefixed groups (shows live count badge) | `Ctrl+Shift+Y` / `Command+Shift+Y` |
| **Park inactive** | Unloads inactive background tabs from memory to save RAM while skipping active, pinned, audible, and unsaved-form tabs (shows live count badge) | `Ctrl+Shift+H` / `Command+Shift+H` |
| **Close duplicates** | Closes tabs with equal normalized URLs, keeping **pinned → active → leftmost** (shows live count badge) | `Ctrl+Shift+U` / `Command+Shift+U` |
| **Groups list** | Expandable group rows (colour chip, emoji, name, tabular count) revealing tab favicons, titles, drag grips, and per-group Collapse/Ungroup buttons | — |
| **Expand / Collapse / Ungroup** | Bulk toolbar controls to expand all groups, collapse all groups, or ungroup all tabs in the current window without creating learned rules | *(Rebindable in shortcuts)* |
| **Search & Ungrouped drawer** | Live-filter open tabs or groups (`Enter` jumps to the top match) and expand **Ungrouped** to inspect, close (`×`), or move loose tabs before tidying | — |
| **Stash / Restore (one-shot)** | Per-group **Stash** saves the group and closes its tabs (with footer **Undo**); **Restore** in the **Stashed** tray reopens the exact coloured group and clears it from the tray | — |
| **Side Panel pop-out** | Header icon opens TabTidy in Chrome or Edge's persistent Side Panel with automatic live tab sync | — |
| **This window / All windows** | Scope switch for **Tidy now**, **Close duplicates**, **Park inactive**, and **Re-sort** | — |
| **Re-sort** | Re-evaluates existing groups against updated rules/colours and sorts groups & tabs alphabetically | — |
| **Collapse groups I'm not in** | Remembered switch that automatically collapses every group except the active tab's group | — |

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

### Example 3: Cleaning Up Duplicate Tabs with Tracking Parameters
- **Open tabs**:
  1. `https://example.com/article?utm_source=digest&utm_medium=email#top`
  2. `https://Example.COM/article/` *(active tab)*
  3. `https://example.com/article?fbclid=12345`
  4. `https://example.com/article?page=2`
- **Action**: Click **Close duplicates**
- **Result**: Status shows `closed 2 duplicates`. Tabs 1 and 3 are closed; the active copy (Tab 2) and `?page=2` (Tab 4, distinct query parameter) remain open.

### Example 4: Freeing RAM Safely with "Park inactive"
- **Open tabs**: A silent background article tab, an active tab, a pinned tab, a YouTube tab playing audio, and two tabs with unsaved-form titles (`● Draft Note` and `Timesheet (unsaved)`).
- **Action**: Click **Park inactive**
- **Result**: Status shows `parked 1`. Only the silent, saved background tab is discarded; active, pinned, audible, and unsaved tabs remain loaded.

### Example 5: Teaching TabTidy New Sites
1. **Drag learning**: Open an unrecognized site (`portal.example.org`), tidy it into `🔖 Other`, expand `🔖 Other` inside the popup, and drag that tab row onto `✉️ Email` (or use its `Move…` dropdown / drag in the browser tab strip). Next time you open any tab on `portal.example.org` and click **Tidy now**, it goes straight to `✉️ Email`.
2. **Frequent strangers**: Open an unknown domain across **3 or more** tidy sessions. A suggestion card appears above the group list (*"Opened across N tidy sessions — assign a group?"*) with a dropdown, **Accept**, and **Dismiss** buttons.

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

## All 20 Built-in Categories

| Category | Group Chip | Chromium Colour | Example Seeded Domains |
|---|---|---|---|
| Email | `✉️ Email` | `blue` | `mail.google.com`, `outlook.office.com`, `proton.me` |
| Documents & Office | `📄 Documents & Office` | `cyan` | `docs.google.com`, `drive.google.com`, `onedrive.live.com` |
| SharePoint & Work Sites | `🗂️ SharePoint & Work Sites` | `yellow` | `*.sharepoint.com`, `confluence.atlassian.com` |
| Meetings & Recordings | `🎥 Meetings & Recordings` | `yellow` | `meet.google.com`, `zoom.us`, `stream.microsoft.com` |
| Social | `💬 Social` | `pink` | `x.com`, `reddit.com`, `linkedin.com`, `discord.com` |
| Video & Streaming | `🎬 Video & Streaming` | `red` | `youtube.com`, `netflix.com`, `twitch.tv`, `vimeo.com` |
| Music & Audio | `🎵 Music & Audio` | `purple` | `open.spotify.com`, `music.youtube.com`, `bandcamp.com` |
| News & Media | `📰 News & Media` | `grey` | `nytimes.com`, `bbc.com`, `reuters.com`, `theverge.com` |
| Shopping | `🛒 Shopping` | `orange` | `amazon.com`, `ebay.com`, `target.com`, `bestbuy.com` |
| Deals | `🏷️ Deals` | `green` | `slickdeals.net`, `woot.com`, `dealnews.com`, `kinjadeals.com` |
| Finance & Banking | `💰 Finance & Banking` | `green` | `chase.com`, `fidelity.com`, `paypal.com`, `stripe.com` |
| Work & Collaboration | `🤝 Work & Collaboration` | `yellow` | `teams.microsoft.com`, `slack.com`, `linear.app`, `figma.com` |
| Dev & Code | `💻 Dev & Code` | `grey` | `github.com`, `stackoverflow.com`, `npmjs.com`, `vercel.com` |
| AI Tools | `🤖 AI Tools` | `purple` | `chatgpt.com`, `claude.ai`, `gemini.google.com`, `perplexity.ai` |
| Research & Reference | `📚 Research & Reference` | `cyan` | `wikipedia.org`, `scholar.google.com`, `arxiv.org` |
| Travel | `✈️ Travel` | `orange` | `flights.google.com`, `expedia.com`, `airbnb.com` |
| Food & Recipes | `🍔 Food & Recipes` | `orange` | `allrecipes.com`, `seriouseats.com`, `doordash.com` |
| Health & Fitness | `🏥 Health & Fitness` | `green` | `mayoclinic.org`, `webmd.com`, `strava.com` |
| Sports | `🏀 Sports` | `red` | `espn.com`, `nba.com`, `nfl.com`, `formula1.com` |
| Other | `🔖 Other` | `grey` | Unmatched domains (always grouped, never left behind) |

---

## Custom Rules, Adaptation & Drag Learning

Open **TabTidy Settings** via the top-right **settings sliders icon** in the popup (or right-click the TabTidy toolbar icon → **Options** / **Extension options**):

- **Custom Rules**: Add, edit, or delete rules for `Domain contains`, `URL path contains`, and `Title contains`. Pre-seeded with two editable SharePoint examples (`/Recordings/` and `Contoso Intranet`).
- **Categories**: Change the emoji or colour of any built-in category, or add custom categories (if you leave the emoji blank, TabTidy picks one automatically from a built-in keyword dictionary and falls back to `🔖`).
- **Learned Rules**: Inspect every domain learned from your drags, delete individual entries, or click **Reset all learned**.
- **Preferences & Backup:** Adjust **Park threshold** (`Immediate` default, `15m`, `30m`, `1h`, `4h`), **Suggestion sensitivity** (`Off / 2 / 3 / 5 sessions`), **Smart sub-group threshold** (`Off / 3 / 4 / 6 tabs`), opt-in **Auto-tidy new tabs** & **Scheduled Auto-Park**, test any URL in the **Rule tester**, and use **Export JSON** / **Import JSON (Merge)** under **Backup & transfer**.

---

## Deep Classify & Privacy

- **Base permissions (`tabs`, `tabGroups`, `storage`)**: Zero host permissions on install. TabTidy works completely without optional permissions.
- **Optional Deep Classify (`scripting` + `*.sharepoint.com`, `*.office.com`, `*.microsoft.com`)**: Off by default. Only when enabled on the Options page does TabTidy ask for host access so it can read `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` tags during tidying.
- **Zero telemetry, zero network calls**: All rules, counts, and settings stay strictly in `chrome.storage.local` on your device.

---

## Troubleshooting & FAQ

- **Why didn't Collapse all collapse the active tab's group?**
  Chromium automatically keeps a group containing the currently focused tab expanded, or expands it if you switch to a tab inside it. All other groups collapse.
- **Why did a site stay ungrouped when I clicked Tidy now?**
  TabTidy intentionally skips **pinned tabs**, **browser-internal pages** (`chrome://`, `edge://`, `about:`), and tabs **already inside a group** (or domains you explicitly dragged out of all groups to learn `Leave ungrouped`).
- **How do I undo a learned rule?**
  Open **TabTidy Settings**, find the domain under **Learned corrections**, and click **Remove** (or click **Reset all learned**).
