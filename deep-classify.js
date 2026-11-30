/**
 * TabTidy Deep Classify script (runs on demand only when the user enables Deep Classify
 * and grants optional host permissions for Microsoft 365 / SharePoint domains).
 *
 * Reads ONLY page title/context metadata (window._spPageContextInfo and standard <meta> tags).
 * Never reads page body text or document contents, never mutates the DOM, never makes network calls.
 */
(function () {
  'use strict';

  function readMetaContent(selectors) {
    for (const selector of selectors) {
      try {
        const el = document.querySelector(selector);
        if (el) {
          const content = el.getAttribute('content');
          if (content && content.trim()) {
            return content.trim();
          }
        }
      } catch (_) {
        // Ignore DOM query errors on restricted documents
      }
    }
    return '';
  }

  let spContext = null;
  try {
    if (typeof window !== 'undefined' && window._spPageContextInfo && typeof window._spPageContextInfo === 'object') {
      spContext = window._spPageContextInfo;
    }
  } catch (_) {
    spContext = null;
  }

  const siteTitle =
    (spContext && (spContext.webTitle || spContext.siteTitle || spContext.Title)) ||
    readMetaContent(['meta[property="og:site_name"]', 'meta[name="application-name"]']) ||
    '';

  const listTitle = (spContext && spContext.listTitle) || '';
  const pageTitle =
    readMetaContent(['meta[property="og:title"]', 'meta[name="title"]']) ||
    (typeof document !== 'undefined' ? document.title || '' : '');
  const ogType = readMetaContent(['meta[property="og:type"]']);

  return {
    siteTitle: String(siteTitle || '').trim(),
    listTitle: String(listTitle || '').trim(),
    pageTitle: String(pageTitle || '').trim(),
    ogType: String(ogType || '').trim()
  };
})();
