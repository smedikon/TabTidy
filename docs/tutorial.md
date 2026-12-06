[← Documentation Home](./README.md) · [Live HTML Tutorial](https://smedikon.github.io/TabTidy/tutorial.html) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Download v1.3.0 ZIP](https://github.com/smedikon/TabTidy/releases/latest)

# TabTidy Step-by-Step Tutorial (Windows & macOS)

New to TabTidy? Follow these five visual steps to install the extension from this repository, tidy your first browser window, teach TabTidy your favorite domains, tune your local preferences, and update in seconds on **Windows** or **macOS**.

## Contents

- [Step 1 — Download, Clone & Load Unpacked (Windows & macOS)](#step-1--download-clone--load-unpacked-windows--macos)
- [Step 2 — Run Your First Tidy (Light & Dark Modes)](#step-2--run-your-first-tidy-light--dark-modes)
- [Step 3 — Keyboard Shortcuts & Drag-to-Learn](#step-3--keyboard-shortcuts--drag-to-learn)
- [Step 4 — Configure TabTidy Settings & Learned Rules](#step-4--configure-tabtidy-settings--learned-rules)
- [Step 5 — Update TabTidy in Seconds (Git Pull + Reload)](#step-5--update-tabtidy-in-seconds-git-pull--reload)
- [Quick Troubleshooting (Windows & macOS)](#quick-troubleshooting-windows--macos)

---

## Step 1 — Download, Clone & Load Unpacked (Windows & macOS)

![Step 1 diagram: preparing the TabTidy folder on Windows or macOS and loading it unpacked in Chrome or Edge](images/tutorial-install-win-mac.svg)

Keep the `TabTidy` folder in a permanent location on your computer — Chrome and Edge read unpacked extensions directly from that folder on disk, so moving or deleting it later removes the extension.

> **Recommended for 1-command updates:** Clone once with `git clone https://github.com/smedikon/TabTidy.git` into your permanent folder so you can update later with `git pull` instead of downloading ZIPs.

| Platform | How to Prepare the Folder | Recommended Folder Path |
|---|---|---|
| **Windows 10 / 11** | Run `git clone https://github.com/smedikon/TabTidy.git` in PowerShell, or download [`TabTidy-v1.3.0.zip` on GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest) → **Extract All…** into a permanent folder outside `Downloads`. | `C:\Users\<YourName>\Documents\TabTidy` |
| **macOS** | Run `git clone https://github.com/smedikon/TabTidy.git` in Terminal, or download [`TabTidy-v1.3.0.zip` on GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest) and move `TabTidy` outside `Downloads` so cleanup scripts never delete it. | `~/Documents/TabTidy` |

### Load into Google Chrome or Microsoft Edge

- **Google Chrome**
  1. Open `chrome://extensions` in your address bar.
  2. Turn on **Developer mode** (top-right toggle).
  3. Click **Load unpacked** (top-left) and select your `TabTidy` folder.
  4. Click the **Extensions** puzzle icon in Chrome's toolbar and click **Pin** next to **TabTidy**.
- **Microsoft Edge**
  1. Open `edge://extensions` in your address bar.
  2. Turn on **Developer mode** (left sidebar or top-right toggle).
  3. Click **Load unpacked** and select the exact same `TabTidy` folder.
  4. Click the **Extensions** icon in Edge's toolbar and click the **Show in toolbar** (eye) icon next to **TabTidy**.

---

## Step 2 — Run Your First Tidy (Light & Dark Modes)

Click the **TabTidy** icon in your browser toolbar (or press **`Ctrl+Shift+Y`** on Windows / **`Command+Shift+Y`** on macOS) and click **Tidy now**. Every ungrouped, non-pinned, non-internal tab in the current window sorts into named, coloured, emoji-prefixed tab groups while the header tracks live window totals (`X open tabs · Y duplicates`).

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

- **Primary action (`Tidy now`):** Groups ungrouped tabs in priority order while leaving pinned tabs, internal browser pages (`chrome://`, `edge://`), and already-grouped tabs alone.
- **Secondary actions:**
  - **Park inactive:** Unloads background tabs from memory immediately to free RAM without closing them — automatically protecting active, pinned, audible, and unsaved-form (`●`, `(unsaved)`) tabs.
  - **Close duplicates:** Closes tabs with matching normalized URLs while keeping **pinned → active → leftmost**.
- **Search, Ungrouped, Stash & Side Panel:** Type in the filter box to search tabs or groups (`Enter` switches to the top match), expand **Ungrouped** to inspect or close (`×`) loose tabs, click **Stash** on any group to save and close it for later (**Restore** pops it back open), or click the header **Side Panel** icon to keep TabTidy pinned beside your browser.
- **Inline suggestions, Undo & settings:** When an unmatched domain lands in `🔖 Other` across enough tidy sessions, a suggestion card with **Accept** and **Dismiss** appears above the group list. Made a mistake? Click **Undo** in the footer after **Tidy now** or **Close duplicates**, or click the top-right **settings sliders icon** (`Options & custom rules`) to open **TabTidy Settings**.

---

## Step 3 — Keyboard Shortcuts & Drag-to-Learn

![Step 3 diagram: Windows vs macOS keyboard shortcuts and dragging a tab row to teach TabTidy a permanent domain rule](images/tutorial-shortcuts-and-drag.svg)

| Action | Windows | macOS | Notes |
|---|---|---|---|
| **Tidy now** | `Ctrl+Shift+Y` | `Command+Shift+Y` (`⌘+⇧+Y`) | Groups ungrouped tabs in current window |
| **Close duplicates** | `Ctrl+Shift+U` | `Command+Shift+U` (`⌘+⇧+U`) | Keeps pinned → active → leftmost copy |
| **Park inactive** | `Ctrl+Shift+H` | `Command+Shift+H` (`⌘+⇧+H`)* | *macOS Chrome may reserve `⌘+⇧+H` for *Hide Google Chrome* — rebind in `chrome://extensions/shortcuts` or `edge://extensions/shortcuts` |
| **Expand / Collapse / Ungroup all** | *(unbound by default)* | *(unbound by default)* | Assign custom shortcuts on the browser extensions shortcuts page |

### Drag-to-Learn in 2 Seconds

1. Open the popup and click any group row (such as `🔖 Other`) to expand its tabs.
2. Grab a tab row by its **6-dot drag grip** and drop it onto another group row (for example, `✉️ Email`) — or pick a group from the row's **`Move…`** dropdown, or drag the tab directly in your browser's tab strip.
3. TabTidy moves the tab immediately and saves a local `domain → category` rule so future tabs from that domain sort into that group automatically.
4. Dragging a single tab out of all groups teaches TabTidy to **Leave ungrouped**; clicking the bulk **Ungroup** button never creates learned rules.

---

## Step 4 — Configure TabTidy Settings & Learned Rules

Click the **settings sliders icon** in the top-right corner of the popup (or right-click the toolbar icon → **Options** in Chrome / **Extension options** in Edge) to open **TabTidy Settings**.

<p align="center">
  <img src="images/options-light.png" alt="TabTidy Settings page showing Preferences, Learned corrections list, Custom rules, Categories, and Keyboard shortcuts" width="720" />
</p>

- **Preferences:** Toggle **Collapse inactive groups**, optional **Deep Classify (Microsoft 365)**, opt-in **Auto-tidy new tabs**, and opt-in **Scheduled Auto-Park**, and choose your **Park threshold**, **Suggestion sensitivity**, and **Smart sub-group threshold**.
- **Rule Tester & Custom Rules:** Test any URL or title live in the **Rule tester** to see which rule matches, or add `Domain contains`, `URL path contains`, or `Title contains` rules.
- **Learned corrections:** Review every saved `domain → group` rule, delete an individual rule, or click **Reset all learned**.
- **Custom rules, Categories & Backup:** Add `Domain contains`, `URL path contains`, or `Title contains` rules, customize category emojis/colours, or use **Export JSON** / **Import JSON (Merge)** under **Backup & transfer** to move your setup safely between browsers.

---

## Step 5 — Update TabTidy in Seconds (Git Pull + Reload)

If you cloned with Git, updating takes one command and one click in Chrome or Edge — no manual ZIP downloads required:

1. Pull the latest version into your `TabTidy` folder:
   - **macOS / Linux (Terminal):**
     ```bash
     cd ~/Documents/TabTidy && git pull
     ```
   - **Windows (PowerShell):**
     ```powershell
     cd "$HOME\Documents\TabTidy"; git pull
     ```
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge) and click the **Reload (`↻`)** icon on the **TabTidy** card.

> **Optional 1-click shortcut:** Save `git -C "%USERPROFILE%\Documents\TabTidy" pull` as `update-tabtidy.bat` (Windows) or `cd ~/Documents/TabTidy && git pull` as `update-tabtidy.command` (macOS) to pull updates with a double-click before hitting **Reload (`↻`)**.  
> **Installed via Release ZIP?** Extract the new `TabTidy-v*.zip` over your **existing** `TabTidy` folder (do not remove the extension first) and click **Reload (`↻`)**. All preferences, custom rules, learned corrections, and stashed groups stay preserved in local browser storage.

---

## Quick Troubleshooting (Windows & macOS)

| Symptom | Fix |
|---|---|
| `Manifest file is missing or unreadable` when loading unpacked | Select the inner `TabTidy` folder containing `manifest.json` directly (ZIP tools on Windows and macOS sometimes create an outer `TabTidy-main/TabTidy/` wrapper folder). |
| `Command+Shift+H` hides Chrome instead of parking inactive tabs on macOS | Open `chrome://extensions/shortcuts` and rebind **Park inactive tabs** (for example to `Option+Shift+H` or `Command+Shift+P`). |
| Extension disappeared after rebooting or clearing `Downloads` | Move the extracted `TabTidy` folder to `C:\Users\<YourName>\Documents\TabTidy` (Windows) or `~/Documents/TabTidy` (macOS) and reload it once via **Load unpacked**. |

---

[← Documentation Home & Reference](./README.md) · [Live HTML Tutorial](https://smedikon.github.io/TabTidy/tutorial.html) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Download v1.3.0 ZIP](https://github.com/smedikon/TabTidy/releases/latest)
