# Privacy Policy for TabTidy

**Effective Date:** December 6, 2026

TabTidy is designed to organize your browser tabs completely locally on your device.

## 1. Summary

- **Zero data collection:** TabTidy does not collect, store remotely, share, analyze, monetize, or sell any personal data or browsing history.
- **Zero network requests:** The extension contains no analytics SDKs, no telemetry, no remote configuration fetches, and no external API calls.
- **Zero remote code:** All scripts, stylesheets, icons, and classification rules ship locally inside the extension package.

## 2. Data Stored Locally on Your Device

TabTidy uses Chromium's local extension storage (`chrome.storage.local`) for persistent settings, session-only storage (`chrome.storage.session` for the 5-step Undo stack and popup/Side Panel `sessionStorage` for temporary status feedback), and a single local-only `localStorage` cache key (`tabtidy_theme_v1`) solely to avoid a flash of the wrong light/dark theme before extension storage loads (never `chrome.storage.sync`) strictly on your computer to remember:

- Category customizations (names, emojis, tab-group colours, and custom categories)
- Your custom classification rules (`Domain` hostname-only, `URL path`, and `Title`, targeting any category or `Leave ungrouped`)
- Learned domain rules created when you move or drag focused-domain tabs (multi-purpose domains are skipped by default, and rules can be undone via **Don't learn**, edited inline, promoted, or reset anytime)
- Aggregated counts of unmatched domains seen across tidy sessions (for optional group suggestions)
- Active tab/group ID mappings used only to distinguish manual Chrome groups and drags from TabTidy-managed groups
- Stashed tab groups and reusable **Pinned workspaces** saved when you click **Stash** (and optionally **Pin**) on a group
- User preferences (such as `Appearance / Theme` (`Auto`, `Light`, or `Dark`), `Collapse groups I'm not in`, `Auto-tidy new tabs`, `Park threshold`, `Scheduled Auto-Park`, `Suggestion sensitivity`, `Smart sub-group threshold`, and `Deep Classify`)
- Up to 5 recent Undo snapshots in `chrome.storage.session` and the current session's popup status text in `sessionStorage` (both cleared automatically when your browser session ends)

This data never uses `chrome.storage.sync` and never leaves your browser profile. You can clear learned rules anytime inside **TabTidy Settings → Rules & Learned** or remove all stored extension data by uninstalling TabTidy.

## 3. Permissions Used

### Base Permissions (Granted on Install)
- **`tabs`**: Reads open tab URLs and titles across your browser window(s) to group tabs, detect duplicate URLs, switch focus across windows, and discard (`chrome.tabs.discard`) inactive tabs when you trigger **Park inactive** or **Park group**.
- **`tabGroups`**: Creates, names, renames, recolours, reorders, expands, collapses, and ungroups browser tab groups, and listens for manual tab-group drags so TabTidy can learn your preferences.
- **`storage`**: Persists your rules, categories, stashed groups, pinned workspaces, and preferences in `chrome.storage.local`, and stores the temporary 5-step Undo stack in `chrome.storage.session`.
- **`sidePanel`**: Lets you optionally open TabTidy in Chrome or Edge's persistent Side Panel from the popup header.
- **`alarms`**: Used strictly locally only if you enable optional **Scheduled Auto-Park** in **TabTidy Settings**.

TabTidy requests **zero host permissions** on install.

### Optional Permission (`Deep Classify — Microsoft 365`)
- **`scripting`** + optional host access for `*://*.sharepoint.com/*`, `*://*.office.com/*`, and `*://*.microsoft.com/*`.
- **Disabled by default.** The browser prompts for this permission only if you explicitly enable **Deep Classify** inside **TabTidy Settings → General → Advanced**.
- When enabled and you run **Tidy now** or **Re-sort**, `deep-classify.js` runs on demand on matching Microsoft 365 tabs to read only `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` title/site tags (`og:title`, `og:site_name`, `og:type`, `application-name`).
- It **never** reads page body text or document contents, **never** modifies pages, and **never** transmits data outside your browser.
- You can revoke this toggle and its optional permission at any time from **TabTidy Settings**.

## 4. Contact & Source Code

TabTidy is open-source under the [MIT License](./LICENSE). Questions or privacy reports can be opened on the [TabTidy GitHub repository](https://github.com/smedikon/TabTidy/issues).
