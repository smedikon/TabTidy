# Privacy Policy for TabTidy

**Effective Date:** December 5, 2026

TabTidy is designed to organize your browser tabs completely locally on your device.

## 1. Summary

- **Zero data collection:** TabTidy does not collect, store remotely, share, analyze, monetize, or sell any personal data or browsing history.
- **Zero network requests:** The extension contains no analytics SDKs, no telemetry, no remote configuration fetches, and no external API calls.
- **Zero remote code:** All scripts, stylesheets, icons, and classification rules ship locally inside the extension package.

## 2. Data Stored Locally on Your Device

TabTidy uses Chromium's local extension storage (`chrome.storage.local`) and the popup's local UI storage (`localStorage`) strictly on your computer to remember:

- Category customizations (names, emojis, tab-group colours)
- Your custom classification rules (`Domain contains`, `URL path contains`, `Title contains`)
- Learned domain rules created when you manually drag a tab into or out of a TabTidy group
- Aggregated counts of unmatched domains seen across tidy sessions (for optional group suggestions)
- Active tab/group ID mappings used only to distinguish manual drags from automated grouping
- Stashed tab groups saved when you click **Stash** on a group
- User preferences (such as `Collapse groups I'm not in`, `Park threshold`, `Suggestion sensitivity`, and `Deep Classify`) and the last status summary line

This data never uses `chrome.storage.sync` and never leaves your browser profile. You can clear learned rules anytime inside **TabTidy Settings** or remove all stored extension data by uninstalling TabTidy.

## 3. Permissions Used

### Base Permissions (Granted on Install)
- **`tabs`**: Reads open tab URLs and titles in your window to group tabs, detect duplicate URLs, and discard (`chrome.tabs.discard`) inactive tabs when you trigger **Park inactive**.
- **`tabGroups`**: Creates, names, colours, expands, collapses, and ungroups browser tab groups, and listens for manual tab-group drags so TabTidy can learn your preferences.
- **`storage`**: Persists your rules, categories, stashed groups, and preferences in `chrome.storage.local`.
- **`sidePanel`**: Lets you optionally open TabTidy in Chrome or Edge's persistent Side Panel from the popup header.
- **`alarms`**: Used strictly locally only if you enable optional **Scheduled Auto-Park** in **TabTidy Settings**.

TabTidy requests **zero host permissions** on install.

### Optional Permission (`Deep Classify — Microsoft 365`)
- **`scripting`** + optional host access for `*://*.sharepoint.com/*`, `*://*.office.com/*`, and `*://*.microsoft.com/*`.
- **Disabled by default.** The browser prompts for this permission only if you explicitly enable **Deep Classify** inside **TabTidy Settings**.
- When enabled and you run **Tidy now**, `deep-classify.js` runs on demand on matching Microsoft 365 tabs to read only `window._spPageContextInfo` (`webTitle`, `siteTitle`, `listTitle`) and standard `<meta>` title/site tags (`og:title`, `og:site_name`, `og:type`, `application-name`).
- It **never** reads page body text or document contents, **never** modifies pages, and **never** transmits data outside your browser.
- You can revoke this toggle and its optional permission at any time from **TabTidy Settings**.

## 4. Contact & Source Code

TabTidy is open-source under the [MIT License](./LICENSE). Questions or privacy reports can be opened on the [TabTidy GitHub repository](https://github.com/smedikon/TabTidy/issues).
