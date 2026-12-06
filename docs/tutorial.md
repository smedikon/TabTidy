[← Documentation Home](./README.md) · [Live HTML Tutorial](https://smedikon.github.io/TabTidy/tutorial.html) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Download v1.4.1 ZIP](https://github.com/smedikon/TabTidy/releases/latest)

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
| **Windows 10 / 11** | Run `git clone https://github.com/smedikon/TabTidy.git` in PowerShell, or download [`TabTidy-v1.4.1.zip` on GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest) → **Extract All…** into a permanent folder outside `Downloads`. | `C:\Users\<YourName>\Documents\TabTidy` |
| **macOS** | Run `git clone https://github.com/smedikon/TabTidy.git` in Terminal, or download [`TabTidy-v1.4.1.zip` on GitHub Releases](https://github.com/smedikon/TabTidy/releases/latest) and move `TabTidy` outside `Downloads` so cleanup scripts never delete it. | `~/Documents/TabTidy` |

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

Click the **TabTidy** icon in your browser toolbar (or press **`Ctrl+Shift+Y`** on Windows / **`Command+Shift+Y`** on macOS) and click **Tidy now**. Every ungrouped, non-pinned, non-internal tab sorts into **21 built-in categories** (including **`🔍 Search`** for Google/Bing/DuckDuckGo/Kagi) while the header tracks live totals (`X open tabs · Y duplicates`) across **This window** or **All windows** (sectioned by **`This window`**, collapsible **`Window 2`**, **`Window 3`**…).

<table>
  <tr>
    <td align="center">
      <img src="images/popup-light.png" alt="TabTidy v1.4.1 popup in light mode showing header theme toggle, clickable duplicate pill, This window and All windows scope, Tidy now, inline suggestion card, Search and Dev groups with Collapsed badges, Pinned workspaces, and Undo" width="340" /><br />
      <sub><strong>Light mode:</strong> Header theme toggle, scope switch, duplicate pill, Search &amp; Dev groups, Pinned workspaces, and Undo</sub>
    </td>
    <td align="center">
      <img src="images/popup-dark.png" alt="TabTidy v1.4.1 popup in dark mode showing header theme toggle, Search and Dev groups, Pinned workspaces, and Undo" width="340" /><br />
      <sub><strong>Dark mode:</strong> Follows Windows/macOS appearance in <strong>Auto</strong> mode, or switch anytime with the header theme icon (<code>Auto → Dark → Light</code>)</sub>
    </td>
  </tr>
</table>

- **Primary action (`Tidy now`) & Manual-Group-Safe `Re-sort`:** **Tidy now** groups ungrouped tabs in priority order while leaving pinned tabs (visible in the collapsible **`Pinned`** section), internal browser pages (`chrome://`, `edge://`), and already-grouped tabs alone. **Re-sort** updates TabTidy-owned groups and ungrouped tabs alphabetically (including Deep Classify on grouped SharePoint/M365 tabs) while keeping your manual Chrome groups intact.
- **Secondary actions & Duplicate Preview:**
  - **Park inactive:** Unloads background tabs from memory immediately (or after `15m–4h`) to free RAM without closing them — automatically protecting active, pinned, audible, and unsaved-form (`●`, `(unsaved)`) tabs.
  - **Close duplicates & `N duplicates` preview:** Click **`N duplicates`** in the header to preview **`Keep`** (`pinned → active → leftmost`) vs **`Close`** pairs before clicking 1-click **Close duplicates**.
- **Clarified Controls, Group `⋯` Menu, Search & Side Panel:** Left `▸` chevrons toggle **popup drawers** while **`Unfold bar`** / **`Fold bar`** (and the subtle **`Collapsed`** badge) control the **browser tab strip**. Group rows show hover **Fold bar**, **Stash**, and **`⋯`** (**Rename & recolor**, **Park group**, **Ungroup**, **Close group**); full-width tab rows show active, audible, parked, and `Dup` badges with hover/focus overlay **`Move ▾`** + `×`. Filter across windows with `↑`/`↓` + `Enter`, toggle live **`Collapse groups I'm not in`** (folds inactive groups on group-to-group tab switches while ignoring pinned/ungrouped tabs), or open the persistent **Side Panel** (menus stay open even during background tab updates).
- **Expandable Stashed Groups & Pinned Workspaces:** Click **Stash** on any group to save it safely (never closing `chrome://` tabs or the last tab in a window). Expand any stash to preview, open, or remove single tabs with relative timestamps (`2h ago`), and toggle **`Pin`** to make it a reusable **Pinned workspace** (**Open** launches a copy while keeping the template; unpinned stashes remain one-shot **Restore**).
- **5-Step Session Undo & Settings:** Made a mistake? Click **`Undo`** / **`Undo (N)`** in the footer to step back through up to **5 actions** (`Tidy now`, `Close duplicates`, `Stash`, `Delete stash`, `Ungroup all`, `Ungroup group`, `Re-sort`, `Close tab`, `Close group`) across all affected windows — never overwritten by background **Auto-tidy**. Click the top-right **settings sliders icon** to open the 4-tab **TabTidy Settings**.

---

## Step 3 — Keyboard Shortcuts & Drag-to-Learn

![Step 3 diagram: Windows vs macOS keyboard shortcuts and dragging a tab row to teach TabTidy a permanent domain rule](images/tutorial-shortcuts-and-drag.svg)

| Action | Windows | macOS | Notes |
|---|---|---|---|
| **Tidy now** | `Ctrl+Shift+Y` | `Command+Shift+Y` (`⌘+⇧+Y`) | Groups eligible ungrouped tabs (honors active window scope) |
| **Close duplicates** | `Ctrl+Shift+U` | `Command+Shift+U` (`⌘+⇧+U`) | Keeps pinned → active → leftmost copy |
| **Park inactive** | `Ctrl+Shift+H` | `Command+Shift+H` (`⌘+⇧+H`)* | *macOS Chrome may reserve `⌘+⇧+H` for *Hide Google Chrome* — rebind in `chrome://extensions/shortcuts` or `edge://extensions/shortcuts` |
| **Expand / Collapse / Ungroup all** | *(unbound by default)* | *(unbound by default)* | Assign custom shortcuts on the browser extensions shortcuts page |

### Move Popover & Smart Drag-to-Learn in 2 Seconds

1. Open the popup and click any group row (such as `🔖 Other`) or **`Ungrouped`** to expand its tabs.
2. Click **`Move ▾`** on any tab row to open the searchable **Move popover**: move into **Open groups**, auto-create an unopened **Category** (like `🤖 AI Tools`), or click **`+ New group…`** to create an ad-hoc group (ephemeral by default, or tick **`Save as reusable category`**). You can also drag a tab row by its **6-dot drag grip** onto another group row (or onto **`Ungrouped`** to ungroup) or drag in your browser's tab strip.
3. **Smart domain learning:** **`Remember for <domain>`** defaults on for focused domains and **off for multi-purpose domains** (`google.com`, `youtube.com`, `reddit.com`, `docs.google.com`, `github.com`, `wikipedia.org`, `amazon.com`, etc.), and Chrome tab-strip drags automatically skip multi-purpose domains. Whenever a move teaches a rule, the footer shows **`Moved → <Group> · Learned <domain>`** with a one-click **`Don't learn`** button that removes the rule without reverting the move.
4. Dragging a single focused-domain tab out of all groups teaches TabTidy to **Leave ungrouped**; clicking the bulk **Ungroup** button never creates learned rules.

---

## Step 4 — Configure TabTidy Settings & Learned Rules

Click the **settings sliders icon** in the top-right corner of the popup (or right-click the toolbar icon → **Options** in Chrome / **Extension options** in Edge) to open **TabTidy Settings**.

<p align="center">
  <img src="images/options-light.png" alt="TabTidy v1.4.1 4-tab Settings page in light mode showing General, Rules &amp; Learned, Categories, and Backup &amp; Shortcuts tabs, Appearance (Auto/Light/Dark) control, Everyday preferences, Suggested sites, and collapsed Advanced disclosure" width="760" />
</p>

- **General (with collapsed `Advanced`):** Choose your **Appearance (Theme)** (**`Auto`** | **`Light`** | **`Dark`** — synced live with the popup header theme button), toggle **Collapse inactive groups**, opt-in **Auto-tidy new tabs**, **Park threshold**, and **Scheduled Auto-Park**, review inline **Suggested sites** (when non-empty, dynamically matching your chosen threshold), and expand **`Advanced`** for optional **Deep Classify (Microsoft 365)**, **Suggestion sensitivity**, and **Smart sub-group threshold**.
- **Rules & Learned:** Create rules in one unified builder (`Domain` hostname-only, `URL path`, or `Title` → any category or **`Leave ungrouped`**), test any URL in the collapsible **`Test a URL`** bar, search custom rules with inline editing, and edit any **Learned correction** inline or **promote** it to a permanent Custom rule (with inline confirmation before **Reset all learned**).
- **Categories:** Add custom categories (with auto-picked emoji), filter all **21 built-in** plus custom categories, **rename custom categories inline**, customize emojis & colours, and get a rule-count confirmation before deleting a custom category.
- **Backup & Shortcuts:** Use **Export JSON** / **Import JSON (Merge)** (preserving pinned workspaces and `Leave ungrouped` custom rules) and review Keyboard shortcuts.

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

[← Documentation Home & Reference](./README.md) · [Live HTML Tutorial](https://smedikon.github.io/TabTidy/tutorial.html) · [Live Interactive Simulator](https://smedikon.github.io/TabTidy/) · [Download v1.4.1 ZIP](https://github.com/smedikon/TabTidy/releases/latest)
