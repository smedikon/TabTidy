# TabTidy Documentation

> **Interactive HTML Docs**: Open [docs/index.html](./index.html) in Chrome or Edge for the interactive TabTidy Simulator, live category chips, and theme switcher — or browse the complete guide right here on GitHub.

![TabTidy before and after: eight loose tabs with two duplicates become six colour-coded groups after one click of Tidy now](images/before-after.svg)

## Contents

- [Step-by-Step Tutorial (Windows & macOS)](#step-by-step-tutorial-windows--macos)
- [Installation (Google Chrome & Microsoft Edge)](#installation-google-chrome--microsoft-edge)
- [Popup Controls & Keyboard Shortcuts](#popup-controls--keyboard-shortcuts)
- [5 Concrete Usage Examples](#5-concrete-usage-examples)
- [How Classification Works](#how-classification-works)
- [All 20 Built-in Categories](#all-20-built-in-categories)
- [Custom Rules, Adaptation & Drag Learning](#custom-rules-adaptation--drag-learning)
- [Deep Classify & Privacy](#deep-classify--privacy)
- [Troubleshooting & FAQ](#troubleshooting--faq)

---

## Step-by-Step Tutorial (Windows & macOS)

New to TabTidy? Follow these four quick steps to install the extension, tidy your first window, teach TabTidy your favorite domains, and tune your preferences on either **Windows** or **macOS**.

### Step 1 — Download, Extract, and Load Unpacked (Windows & macOS)

![Step 1 diagram: preparing the TabTidy folder on Windows or macOS and loading it unpacked in Chrome or Edge](images/tutorial-install-win-mac.svg)

1. **Get the extension folder** (keep it somewhere permanent — deleting or moving the folder later removes the unpacked extension):
   - **Windows 10 / 11:** Download the repository ZIP from GitHub, right-click it in File Explorer → **Extract All…**, and move the extracted folder to `C:\Users\<YourName>\Documents\TabTidy` (make sure `manifest.json` sits directly inside it).
   - **macOS:** Double-click the downloaded `.zip` in Finder (or clone the repo) and move the `TabTidy` folder to `~/Documents/TabTidy` (or keep it in a stable folder outside transient cleanup scripts).
2. **Load into Chrome or Edge:**
   - Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
   - Enable **Developer mode** (top-right toggle in Chrome; left sidebar in Edge).
   - Click **Load unpacked** and select your `TabTidy` folder.
   - Pin **TabTidy** to your toolbar (puzzle icon → pin in Chrome; Extensions icon → eye icon **Show in toolbar** in Edge).

### Step 2 — Run Your First Tidy (Light & Dark Modes)

Click the **TabTidy** icon in your toolbar (or press **`Ctrl+Shift+Y`** on Windows / **`Command+Shift+Y`** on macOS) and click **Tidy now**. Loose tabs sort into colour-coded browser tab groups while the header displays open tabs and detected duplicate counts.

<table>
  <tr>
    <td align="center">
      <img src="images/popup-light.png" alt="TabTidy popup in light mode showing header counts, Tidy now button, Park inactive and Close duplicates actions, and expanded colour-coded groups" width="340" /><br />
      <sub><strong>Light mode:</strong> Tidy now, secondary actions, and expandable group rows</sub>
    </td>
    <td align="center">
      <img src="images/popup-dark.png" alt="TabTidy popup in dark mode automatically matching OS color scheme" width="340" /><br />
      <sub><strong>Dark mode:</strong> Automatically follows Windows and macOS dark theme</sub>
    </td>
  </tr>
</table>

- **Secondary actions:** Click **Park inactive** to snapshot stale tabs into a restorable bookmark folder, or **Close duplicates** to clean identical open URLs.
- **Bulk controls:** Use **Expand**, **Collapse**, **Ungroup**, or toggle **Collapse groups I'm not in** to focus on your active group.
- **Custom suggestions:** When you visit an ungrouped domain often, TabTidy displays an inline **Accept** / **Dismiss** suggestion card at the top of the group list.

### Step 3 — Keyboard Shortcuts & Drag-to-Learn

![Step 3 diagram: Windows vs macOS keyboard shortcuts and dragging a tab row to teach TabTidy a permanent domain rule](images/tutorial-shortcuts-and-drag.svg)

- **Windows & macOS shortcuts:** Use **`Ctrl+Shift+Y`** (Win) / **`⌘+⇧+Y`** (Mac) to tidy, **`Ctrl+Shift+U`** / **`⌘+⇧+U`** to close duplicates, and **`Ctrl+Shift+H`** / **`⌘+⇧+H`** to park inactive tabs. *(On macOS Chrome, `⌘+⇧+H` may be reserved for Hide Window — rebind it in `chrome://extensions/shortcuts` or `edge://extensions/shortcuts`.)*
- **Drag-to-learn in 2 seconds:** Expand any group (such as `🔖 Other`), grab a tab row by its 6-dot drag grip, and drop it onto another group row (or use its **`Move…`** dropdown). TabTidy immediately moves the tab and saves a local `domain → group` rule so future tabs from that site sort automatically.

### Step 4 — Tune Preferences & Review Learned Rules in Options

Click the **gear icon** in the top-right corner of the popup (or right-click the toolbar icon → **Options**) to open TabTidy's Options page.

<p align="center">
  <img src="images/options-light.png" alt="TabTidy Extension Options page showing Deep Classify toggle, Park inactive threshold, Suggestion sensitivity, Learned corrections list, and Keyboard shortcuts reference" width="720" />
</p>

- **Deep Classify:** Turn on to read page metadata/keywords when a URL alone isn't specific enough (100% local — nothing leaves your browser).
- **Park inactive tabs after / Suggestion sensitivity:** Choose how long an untouched tab stays open before **Park inactive** scoops it up, and how many visits trigger a new group suggestion.
- **Learned corrections:** Review or delete saved `domain → group` rules at any time with the **Remove** button.

---

## Installation (Google Chrome & Microsoft Edge)

TabTidy uses a single Manifest V3 codebase with zero build step and zero external dependencies.

### 1. Get the `TabTidy` Folder
Clone the repository (or download and extract the ZIP):

```bash
git clone https://github.com/smedikon/TabTidy.git
```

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

---

## Popup Controls & Keyboard Shortcuts

| Control | What It Does | Default Shortcut |
|---|---|---|
| **Tidy now** | Classifies every ungrouped, non-pinned, non-internal tab in the current window into named, coloured, emoji-prefixed groups (shows live count badge) | `Ctrl+Shift+Y` / `Command+Shift+Y` |
| **Park inactive** | Unloads (`chrome.tabs.discard`) background tabs to save memory while skipping active, pinned, audible, and unsaved-form tabs (shows live count badge) | `Ctrl+Shift+H` / `Command+Shift+H` |
| **Close duplicates** | Closes tabs with equal normalized URLs, keeping **pinned → active → leftmost** (shows live count badge) | `Ctrl+Shift+U` / `Command+Shift+U` |
| **Groups list** | Expandable group rows (colour chip, emoji, name, tabular count) revealing tab favicons, titles, drag grips, and per-group Collapse/Ungroup buttons | — |
| **Expand / Collapse / Ungroup** | Bulk toolbar controls to expand all groups, collapse all groups, or ungroup all tabs in the current window without creating learned rules | *(Rebindable in shortcuts)* |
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

Open **Options** via the **⚙️** button or **Rules & settings** link in the popup (or right-click the TabTidy toolbar icon → **Options** / **Extension options**):

- **Custom Rules**: Add, edit, or delete rules for `Domain contains`, `URL path contains`, and `Title contains`. Pre-seeded with two editable SharePoint examples (`/Recordings/` and `Contoso Intranet`).
- **Categories**: Change the emoji or colour of any built-in category, or add custom categories (if you leave the emoji blank, TabTidy picks one automatically from a built-in keyword dictionary and falls back to `🔖`).
- **Learned Rules**: Inspect every domain learned from your drags, delete individual entries, or click **Reset everything learned**.

---

## Deep Classify & Privacy

- **Base permissions (`tabs`, `tabGroups`, `storage`)**: Zero host permissions on install. TabTidy works completely without optional permissions.
- **Optional Deep Classify (`scripting` + `*.sharepoint.com`, `*.office.com`, `*.microsoft.com`)**: Off by default. Only when enabled on the Options page does TabTidy ask for host access so it can read `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` tags during tidying.
- **Zero telemetry, zero network calls**: All rules, counts, and settings stay strictly in `chrome.storage.local` on your device.

---

## Troubleshooting & FAQ

- **Why didn't Collapse all collapse the active tab's group?**
  Chromium automatically keeps a group containing the currently focused tab expanded, or expands it if you switch to a tab inside it. All other groups collapse.
- **Why did a site stay ungrouped when I clicked Tidy tabs?**
  TabTidy intentionally skips **pinned tabs**, **browser-internal pages** (`chrome://`, `edge://`, `about:`), and tabs **already inside a group** (or domains you explicitly dragged out of all groups to learn `Leave ungrouped`).
- **How do I undo a learned rule?**
  Open **Options** (`⚙️`), find the domain under **Learned Rules**, and click **Delete** (or click **Reset everything learned**).
