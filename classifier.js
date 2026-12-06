/**
 * TabTidy classification, URL normalization, duplicate detection, and smart-grouping engine.
 * Runs in MV3 service worker (importScripts), popup/options pages (<script>), and JS tests.
 */
(function (root) {
  'use strict';

  // Valid Chrome & Edge tab-group color names.
  const VALID_GROUP_COLORS = [
    'grey',
    'blue',
    'red',
    'yellow',
    'green',
    'pink',
    'purple',
    'cyan',
    'orange'
  ];

  // Built-in categories with exact required names, emojis, and tab-group colors.
  const BUILTIN_CATEGORIES = [
    { id: 'email', name: 'Email', emoji: '✉️', color: 'blue', builtin: true },
    { id: 'documents', name: 'Documents & Office', emoji: '📄', color: 'cyan', builtin: true },
    { id: 'sharepoint', name: 'SharePoint & Work Sites', emoji: '🗂️', color: 'yellow', builtin: true },
    { id: 'meetings', name: 'Meetings & Recordings', emoji: '🎥', color: 'yellow', builtin: true },
    { id: 'social', name: 'Social', emoji: '💬', color: 'pink', builtin: true },
    { id: 'video', name: 'Video & Streaming', emoji: '🎬', color: 'red', builtin: true },
    { id: 'music', name: 'Music & Audio', emoji: '🎵', color: 'purple', builtin: true },
    { id: 'news', name: 'News & Media', emoji: '📰', color: 'grey', builtin: true },
    { id: 'shopping', name: 'Shopping', emoji: '🛒', color: 'orange', builtin: true },
    { id: 'deals', name: 'Deals', emoji: '🏷️', color: 'green', builtin: true },
    { id: 'finance', name: 'Finance & Banking', emoji: '💰', color: 'green', builtin: true },
    { id: 'work', name: 'Work & Collaboration', emoji: '🤝', color: 'yellow', builtin: true },
    { id: 'dev', name: 'Dev & Code', emoji: '💻', color: 'grey', builtin: true },
    { id: 'ai', name: 'AI Tools', emoji: '🤖', color: 'purple', builtin: true },
    { id: 'research', name: 'Research & Reference', emoji: '📚', color: 'cyan', builtin: true },
    { id: 'travel', name: 'Travel', emoji: '✈️', color: 'orange', builtin: true },
    { id: 'food', name: 'Food & Recipes', emoji: '🍔', color: 'orange', builtin: true },
    { id: 'health', name: 'Health & Fitness', emoji: '🏥', color: 'green', builtin: true },
    { id: 'sports', name: 'Sports', emoji: '🏀', color: 'red', builtin: true },
    { id: 'search', name: 'Search', emoji: '🔍', color: 'cyan', builtin: true },
    { id: 'other', name: 'Other', emoji: '🔖', color: 'grey', builtin: true }
  ];

  // Built-in domain table (at least 10 well-known domains per non-Other category).
  // Easy to extend: add lowercase hostnames without leading "www.".
  const DOMAIN_TABLE = {
    email: [
      'mail.google.com',
      'gmail.com',
      'outlook.live.com',
      'outlook.office.com',
      'outlook.office365.com',
      'mail.yahoo.com',
      'proton.me',
      'mail.proton.me',
      'fastmail.com',
      'icloud.com',
      'zoho.com',
      'mail.zoho.com',
      'mail.aol.com',
      'hey.com',
      'tuta.com',
      'gmx.com'
    ],
    documents: [
      'docs.google.com',
      'drive.google.com',
      'sheets.google.com',
      'slides.google.com',
      'forms.google.com',
      'onedrive.live.com',
      'office.com',
      'office365.com',
      'word.office.com',
      'excel.office.com',
      'powerpoint.office.com',
      'dropbox.com',
      'box.com',
      'notion.so',
      'coda.io',
      'canva.com',
      'acrobat.adobe.com',
      'overleaf.com'
    ],
    sharepoint: [
      'sharepoint.com',
      'sharepoint-df.com',
      'sharepointonline.com',
      'sway.office.com',
      'lists.office.com',
      'loop.microsoft.com',
      'viva.microsoft.com',
      'sites.google.com',
      'atlassian.net/wiki',
      'confluence.atlassian.com',
      'guru.com',
      'tettra.com'
    ],
    meetings: [
      'meet.google.com',
      'zoom.us',
      'us02web.zoom.us',
      'us04web.zoom.us',
      'us06web.zoom.us',
      'webex.com',
      'gotomeeting.com',
      'whereby.com',
      'loom.com',
      'stream.microsoft.com',
      'microsoftstream.com',
      'calendly.com',
      'cal.com',
      'riverside.fm',
      'otter.ai',
      'fireflies.ai'
    ],
    social: [
      'x.com',
      'twitter.com',
      'reddit.com',
      'old.reddit.com',
      'instagram.com',
      'facebook.com',
      'linkedin.com',
      'threads.net',
      'bsky.app',
      'mastodon.social',
      'tiktok.com',
      'pinterest.com',
      'tumblr.com',
      'discord.com',
      'snapchat.com',
      'quora.com',
      'whatsapp.com',
      'web.whatsapp.com',
      'telegram.org'
    ],
    video: [
      'youtube.com',
      'youtu.be',
      'm.youtube.com',
      'netflix.com',
      'twitch.tv',
      'hulu.com',
      'disneyplus.com',
      'max.com',
      'primevideo.com',
      'tv.apple.com',
      'peacocktv.com',
      'paramountplus.com',
      'vimeo.com',
      'dailymotion.com',
      'crunchyroll.com',
      'plex.tv'
    ],
    music: [
      'open.spotify.com',
      'spotify.com',
      'music.youtube.com',
      'music.apple.com',
      'soundcloud.com',
      'bandcamp.com',
      'tidal.com',
      'music.amazon.com',
      'pandora.com',
      'deezer.com',
      'last.fm',
      'mixcloud.com',
      'tunein.com',
      'iheart.com',
      'audible.com',
      'podcasts.apple.com'
    ],
    news: [
      'nytimes.com',
      'bbc.com',
      'bbc.co.uk',
      'cnn.com',
      'reuters.com',
      'apnews.com',
      'theguardian.com',
      'washingtonpost.com',
      'wsj.com',
      'bloomberg.com',
      'theverge.com',
      'arstechnica.com',
      'techcrunch.com',
      'wired.com',
      'npr.org',
      'news.ycombinator.com',
      'axios.com',
      'economist.com'
    ],
    shopping: [
      'amazon.com',
      'amazon.co.uk',
      'amazon.ca',
      'ebay.com',
      'walmart.com',
      'target.com',
      'bestbuy.com',
      'costco.com',
      'homedepot.com',
      'lowes.com',
      'etsy.com',
      'ikea.com',
      'wayfair.com',
      'newegg.com',
      'bhphotovideo.com',
      'apple.com',
      'shopify.com',
      'aliexpress.com'
    ],
    deals: [
      'slickdeals.net',
      'woot.com',
      'dealnews.com',
      'kinjadeals.com',
      'camelcamelcamel.com',
      'rakuten.com',
      'retailmenot.com',
      'groupon.com',
      'honey.joinhoney.com',
      'joinhoney.com',
      'techbargains.com',
      'bensbargains.com',
      'braddeals.com',
      'hip2save.com',
      'thekrazycouponlady.com',
      'ozbargain.com.au',
      'hotukdeals.com'
    ],
    finance: [
      'chase.com',
      'bankofamerica.com',
      'wellsfargo.com',
      'citibank.com',
      'citi.com',
      'capitalone.com',
      'americanexpress.com',
      'discover.com',
      'fidelity.com',
      'vanguard.com',
      'schwab.com',
      'paypal.com',
      'venmo.com',
      'stripe.com',
      'dashboard.stripe.com',
      'wise.com',
      'coinbase.com',
      'robinhood.com',
      'nerdwallet.com'
    ],
    work: [
      'teams.microsoft.com',
      'slack.com',
      'app.slack.com',
      'asana.com',
      'app.asana.com',
      'trello.com',
      'monday.com',
      'linear.app',
      'jira.atlassian.com',
      'clickup.com',
      'basecamp.com',
      'smartsheet.com',
      'airtable.com',
      'miro.com',
      'figma.com',
      'workday.com',
      'servicenow.com',
      'salesforce.com',
      'atlassian.net',
      'calendar.google.com'
    ],
    dev: [
      'github.com',
      'gist.github.com',
      'gitlab.com',
      'bitbucket.org',
      'stackoverflow.com',
      'stackexchange.com',
      'developer.mozilla.org',
      'npmjs.com',
      'pypi.org',
      'crates.io',
      'hub.docker.com',
      'vercel.com',
      'netlify.com',
      'render.com',
      'console.cloud.google.com',
      'console.aws.amazon.com',
      'portal.azure.com',
      'dev.azure.com',
      'codepen.io',
      'replit.com',
      'localhost',
      '127.0.0.1',
      'supabase.com',
      'cloudflare.com',
      'aws.amazon.com',
      'cloud.google.com',
      'cursor.com',
      'v0.dev'
    ],
    ai: [
      'chatgpt.com',
      'chat.openai.com',
      'platform.openai.com',
      'claude.ai',
      'gemini.google.com',
      'aistudio.google.com',
      'perplexity.ai',
      'copilot.microsoft.com',
      'huggingface.co',
      'poe.com',
      'midjourney.com',
      'runwayml.com',
      'replicate.com',
      'anthropic.com',
      'groq.com',
      'notebooklm.google.com',
      'x.ai',
      'grok.com',
      'deepseek.com'
    ],
    research: [
      'wikipedia.org',
      'en.wikipedia.org',
      'scholar.google.com',
      'arxiv.org',
      'pubmed.ncbi.nlm.nih.gov',
      'jstor.org',
      'sciencedirect.com',
      'springer.com',
      'nature.com',
      'ieee.org',
      'acm.org',
      'britannica.com',
      'merriam-webster.com',
      'archive.org',
      'wolframalpha.com',
      'khanacademy.org',
      'coursera.org'
    ],
    travel: [
      'google.com/travel',
      'flights.google.com',
      'expedia.com',
      'booking.com',
      'airbnb.com',
      'vrbo.com',
      'kayak.com',
      'skyscanner.com',
      'tripadvisor.com',
      'hotels.com',
      'delta.com',
      'united.com',
      'aa.com',
      'southwest.com',
      'marriott.com',
      'hilton.com',
      'rome2rio.com',
      'maps.google.com'
    ],
    food: [
      'allrecipes.com',
      'seriouseats.com',
      'bonappetit.com',
      'epicurious.com',
      'cooking.nytimes.com',
      'foodnetwork.com',
      'tasty.co',
      'simplyrecipes.com',
      'smittenkitchen.com',
      'budgetbytes.com',
      'doordash.com',
      'ubereats.com',
      'grubhub.com',
      'instacart.com',
      'yelp.com',
      'opentable.com'
    ],
    health: [
      'webmd.com',
      'mayoclinic.org',
      'healthline.com',
      'clevelandclinic.org',
      'nih.gov',
      'medlineplus.gov',
      'cdc.gov',
      'myfitnesspal.com',
      'strava.com',
      'peloton.com',
      'onepeloton.com',
      'fitbit.com',
      'connect.garmin.com',
      'headspace.com',
      'calm.com',
      'zocdoc.com'
    ],
    sports: [
      'espn.com',
      'nba.com',
      'nfl.com',
      'mlb.com',
      'nhl.com',
      'fifa.com',
      'uefa.com',
      'cbssports.com',
      'bleacherreport.com',
      'theathletic.com',
      'yahoosports.com',
      'sports.yahoo.com',
      'skysports.com',
      'bbc.com/sport',
      'formula1.com',
      'pgatour.com'
    ],
    search: [
      'google.com',
      'bing.com',
      'duckduckgo.com',
      'search.brave.com',
      'kagi.com',
      'search.yahoo.com',
      'ecosia.org',
      'startpage.com',
      'yandex.com',
      'baidu.com'
    ]
  };

  // Multi-purpose domains whose tabs span unrelated topics and should not auto-learn silently.
  const MULTI_PURPOSE_DOMAINS = new Set([
    'google.com',
    'bing.com',
    'duckduckgo.com',
    'search.brave.com',
    'kagi.com',
    'youtube.com',
    'youtu.be',
    'm.youtube.com',
    'reddit.com',
    'old.reddit.com',
    'docs.google.com',
    'drive.google.com',
    'notion.so',
    'github.com',
    'x.com',
    'twitter.com',
    'medium.com',
    'substack.com',
    'wikipedia.org',
    'en.wikipedia.org',
    'amazon.com'
  ]);

  // Keyword -> emoji dictionary for auto-picking emojis for custom categories & smart sub-groups.
  const KEYWORD_EMOJI_MAP = {
    music: '🎵',
    audio: '🎵',
    song: '🎵',
    playlist: '🎵',
    podcast: '🎙️',
    radio: '📻',
    shop: '🛒',
    store: '🛒',
    cart: '🛒',
    buy: '🛒',
    market: '🛒',
    retail: '🛒',
    deal: '🏷️',
    deals: '🏷️',
    coupon: '🏷️',
    discount: '🏷️',
    sale: '🏷️',
    bank: '💰',
    pay: '💰',
    invoice: '💰',
    finance: '💰',
    money: '💰',
    tax: '💰',
    billing: '💰',
    budget: '💰',
    invest: '💰',
    video: '🎬',
    watch: '🎬',
    stream: '🎬',
    movie: '🎬',
    film: '🎬',
    tv: '📺',
    doc: '📄',
    docs: '📄',
    file: '📄',
    files: '📄',
    sheet: '📄',
    slide: '📄',
    pdf: '📄',
    report: '📄',
    wiki: '📚',
    notes: '📝',
    note: '📝',
    game: '🎮',
    games: '🎮',
    gaming: '🎮',
    esports: '🎮',
    photo: '📷',
    photos: '📷',
    image: '📷',
    camera: '📷',
    design: '🎨',
    art: '🎨',
    map: '🗺️',
    maps: '🗺️',
    travel: '🗺️',
    flight: '✈️',
    hotel: '🏨',
    trip: '✈️',
    code: '💻',
    dev: '💻',
    repo: '💻',
    git: '💻',
    api: '💻',
    tech: '💻',
    cloud: '💻',
    server: '💻',
    learn: '🎓',
    course: '🎓',
    study: '🎓',
    school: '🎓',
    class: '🎓',
    university: '🎓',
    mail: '✉️',
    email: '✉️',
    inbox: '✉️',
    chat: '💬',
    social: '💬',
    forum: '💬',
    community: '💬',
    news: '📰',
    blog: '📰',
    press: '📰',
    food: '🍔',
    recipe: '🍔',
    recipes: '🍔',
    cook: '🍔',
    kitchen: '🍔',
    coffee: '☕',
    health: '🏥',
    fit: '🏥',
    fitness: '🏥',
    medical: '🏥',
    workout: '🏥',
    sport: '🏀',
    sports: '🏀',
    soccer: '⚽',
    basketball: '🏀',
    football: '🏈',
    ai: '🤖',
    bot: '🤖',
    ml: '🤖',
    llm: '🤖',
    meet: '🎥',
    meeting: '🎥',
    recording: '🎥',
    call: '🎥',
    work: '🤝',
    team: '🤝',
    project: '🗂️',
    sharepoint: '🗂️',
    intranet: '🗂️',
    portal: '🗂️',
    home: '🏠',
    house: '🏠',
    car: '🚗',
    auto: '🚗',
    weather: '🌤️',
    pet: '🐾',
    book: '📚',
    research: '📚',
    science: '🔬',
    security: '🔒',
    calendar: '📅',
    search: '🔍'
  };

  const SMART_SUBGROUP_THRESHOLD = 4;

  const INTERNAL_PROTOCOLS = new Set([
    'chrome:',
    'edge:',
    'about:',
    'chrome-extension:',
    'extension:',
    'devtools:',
    'chrome-search:',
    'view-source:',
    'javascript:',
    'data:'
  ]);

  const TRACKING_PARAM_EXACT = new Set([
    'fbclid',
    'gclid',
    'dclid',
    'gbraid',
    'wbraid',
    'mc_cid',
    'mc_eid',
    'msclkid',
    '_hsenc',
    '_hsmi',
    'igshid'
  ]);

  const SHAREPOINT_LEFT_LIST_WORDS = new Set([
    'home',
    'site pages',
    'sitepages',
    'site contents',
    'site assets',
    'shared documents',
    'documents',
    'document library',
    'lists',
    'list',
    'tasks',
    'task list',
    'calendar',
    'team calendar',
    'news',
    'announcements',
    'events',
    'pages',
    'wiki',
    'notebook',
    'tracker',
    'issue tracker',
    'issues',
    'directory',
    'team directory',
    'handbook',
    'contacts',
    'dashboard',
    'overview',
    'resources',
    'library',
    'projects',
    'onboarding',
    'policies',
    'faq',
    'links',
    'forms',
    'reports',
    'schedules',
    'members',
    'guidelines',
    'roadmap',
    'metrics',
    'updates'
  ]);

  const SHAREPOINT_RIGHT_GENERIC_WORDS = new Set([
    'home',
    'all documents',
    'all items',
    'site contents',
    'documents'
  ]);

  const GITHUB_NON_REPO_SEGMENTS = new Set([
    'settings',
    'notifications',
    'explore',
    'marketplace',
    'issues',
    'pulls',
    'search',
    'login',
    'signup',
    'orgs',
    'topics',
    'trending',
    'sponsors',
    'features',
    'pricing',
    'enterprise',
    'about',
    'collections',
    'events',
    'stars',
    'watching',
    'new',
    'dashboard'
  ]);

  function parseUrlSafe(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
      return new URL(rawUrl);
    } catch (_) {
      return null;
    }
  }

  function isInternalUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return true;
    const trimmed = rawUrl.trim();
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    for (const proto of INTERNAL_PROTOCOLS) {
      if (lower.startsWith(proto)) return true;
    }
    const parsed = parseUrlSafe(trimmed);
    if (!parsed) return true;
    return INTERNAL_PROTOCOLS.has(parsed.protocol.toLowerCase());
  }

  function extractDomain(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return '';
    const proto = parsed.protocol.toLowerCase();
    if (proto !== 'http:' && proto !== 'https:') return '';
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  }

  function isMultiPurposeDomain(domain) {
    if (!domain || typeof domain !== 'string') return false;
    const clean = domain.trim().toLowerCase().replace(/^www\./, '');
    if (!clean) return false;
    return MULTI_PURPOSE_DOMAINS.has(clean);
  }

  function isMicrosoft365Host(domain) {
    if (!domain) return false;
    if (domain === 'outlook.office.com' || domain === 'outlook.office365.com' || domain === 'outlook.live.com') {
      return false;
    }
    if (domain === 'teams.microsoft.com' || domain === 'copilot.microsoft.com') {
      return false;
    }
    return (
      domain === 'sharepoint.com' ||
      domain.endsWith('.sharepoint.com') ||
      domain === 'sharepoint-df.com' ||
      domain.endsWith('.sharepoint-df.com') ||
      domain === 'sharepointonline.com' ||
      domain.endsWith('.sharepointonline.com') ||
      domain === 'office.com' ||
      domain.endsWith('.office.com') ||
      domain === 'office365.com' ||
      domain.endsWith('.office365.com') ||
      domain === 'onedrive.live.com' ||
      domain === 'onedrive.com' ||
      domain.endsWith('.onedrive.com') ||
      domain === 'cloud.microsoft' ||
      domain.endsWith('.cloud.microsoft') ||
      domain === 'stream.microsoft.com' ||
      domain === 'microsoftstream.com' ||
      domain.endsWith('.microsoftstream.com')
    );
  }

  function isDeepClassifyEligibleUrl(rawUrl) {
    const domain = extractDomain(rawUrl);
    if (!domain) return false;
    return (
      domain === 'sharepoint.com' ||
      domain.endsWith('.sharepoint.com') ||
      domain === 'office.com' ||
      domain.endsWith('.office.com') ||
      domain === 'microsoft.com' ||
      domain.endsWith('.microsoft.com')
    );
  }

  function autoPickEmoji(name, domain) {
    const combined = `${name || ''} ${domain || ''}`.toLowerCase();
    const tokens = combined.split(/[^a-z0-9]+/).filter(Boolean);
    for (const token of tokens) {
      if (Object.prototype.hasOwnProperty.call(KEYWORD_EMOJI_MAP, token)) {
        return KEYWORD_EMOJI_MAP[token];
      }
    }
    for (const [keyword, emoji] of Object.entries(KEYWORD_EMOJI_MAP)) {
      if (keyword.length >= 3 && combined.includes(keyword)) {
        return emoji;
      }
    }
    return '🔖';
  }

  function hasUnsavedIndicator(title) {
    if (!title || typeof title !== 'string') return false;
    const trimmed = title.trim();
    if (!trimmed) return false;
    // Leading bullet/dot/asterisk indicators common in web editors and dashboards.
    if (/^[●•◦◉⬤*✱🔴🟠🟡]\s*/u.test(trimmed)) {
      return true;
    }
    if (/\((?:unsaved|modified|edited|draft)\)/i.test(trimmed)) {
      return true;
    }
    if (/\[(?:unsaved|modified|edited|draft)\]/i.test(trimmed)) {
      return true;
    }
    if (/\bunsaved\b/i.test(trimmed)) {
      return true;
    }
    return false;
  }

  function isTabParkable(tab, parkThresholdMinutes, nowMs) {
    if (!tab || tab.active || tab.pinned || tab.audible || tab.discarded) return false;
    const url = tab.url || tab.pendingUrl || '';
    if (isInternalUrl(url)) return false;
    if (hasUnsavedIndicator(tab.title)) return false;
    const threshold = Number(parkThresholdMinutes) || 0;
    if (threshold > 0) {
      if (typeof tab.lastAccessed !== 'number' || tab.lastAccessed <= 0) return false;
      const now = typeof nowMs === 'number' ? nowMs : Date.now();
      if (now - tab.lastAccessed < threshold * 60 * 1000) return false;
    }
    return true;
  }

  function isTabTidyable(tab, state) {
    if (!tab || tab.pinned) return false;
    if (typeof tab.groupId === 'number' && tab.groupId !== -1) return false;
    const rawUrl = tab.url || tab.pendingUrl || '';
    if (isInternalUrl(rawUrl)) return false;
    return classifyTab(tab, state, null).categoryId !== '__ungrouped__';
  }

  function normalizeUrlForDuplicate(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const parsed = parseUrlSafe(rawUrl.trim());
    if (!parsed) return null;
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'about:' && parsed.href.toLowerCase() === 'about:blank') return null;

    const host = parsed.hostname.toLowerCase();
    let pathname = parsed.pathname || '/';
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    const keptParams = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith('utm_') || TRACKING_PARAM_EXACT.has(lowerKey)) {
        return;
      }
      keptParams.push([key, value]);
    });
    keptParams.sort((a, b) => {
      if (a[0] === b[0]) return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
      return a[0] < b[0] ? -1 : 1;
    });

    const query = keptParams
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const port = parsed.port ? `:${parsed.port}` : '';
    const authority = host ? `//${host}${port}` : '';
    return `${proto}${authority}${pathname}${query ? `?${query}` : ''}`;
  }

  function pickDuplicateKeeper(tabs) {
    if (!Array.isArray(tabs) || tabs.length === 0) return null;
    const sorted = [...tabs].sort((a, b) => {
      const aPinned = a.pinned ? 1 : 0;
      const bPinned = b.pinned ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aActive = a.active ? 1 : 0;
      const bActive = b.active ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return (a.index ?? 0) - (b.index ?? 0);
    });
    return sorted[0];
  }

  function formatSlugToTitle(slug) {
    const decoded = (() => {
      try {
        return decodeURIComponent(slug);
      } catch (_) {
        return slug;
      }
    })();
    const cleaned = decoded.replace(/[-_]+/g, ' ').trim();
    if (!cleaned) return '';
    if (cleaned === cleaned.toLowerCase()) {
      return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    }
    return cleaned;
  }

  function cleanSharePointTitleSuffix(title) {
    return (title || '')
      .replace(/\s*[-–|]\s*(?:Microsoft\s+)?SharePoint(?:\s+Online)?\s*$/i, '')
      .replace(/\s*[-–|]\s*OneDrive\s*$/i, '')
      .trim();
  }

  function extractSharePointSiteName(rawUrl, title, metadata, isRealSharePointHost) {
    if (metadata && typeof metadata.siteTitle === 'string' && metadata.siteTitle.trim()) {
      return cleanSharePointTitleSuffix(metadata.siteTitle.trim());
    }

    const parsed = parseUrlSafe(rawUrl);
    if (parsed) {
      const match = parsed.pathname.match(/\/(?:sites|teams)\/([^/]+)/i);
      if (match && match[1]) {
        const fromSlug = formatSlugToTitle(match[1]);
        if (fromSlug) return fromSlug;
      }
    }

    const cleanedTitle = cleanSharePointTitleSuffix(title || '');
    if (!cleanedTitle) return '';

    const parts = cleanedTitle.split(/\s+[-–|]\s+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const left = parts[0];
      const right = parts[parts.length - 1];
      const leftLower = left.toLowerCase();
      const rightLower = right.toLowerCase();

      if (SHAREPOINT_LEFT_LIST_WORDS.has(leftLower)) {
        return right;
      }
      if (SHAREPOINT_RIGHT_GENERIC_WORDS.has(rightLower)) {
        return left;
      }
      if (isRealSharePointHost) {
        return right;
      }
    }
    return '';
  }

  function hasDocExtensionInText(text) {
    if (!text) return false;
    return /\.(?:docx?|xlsx?|pptx?|pdf|csv|odt|ods|odp|rtf|one|onenote|vsdx?|accdb)\b/i.test(text);
  }

  function hasRecordingSignalInText(text) {
    if (!text) return false;
    const lower = text.toLowerCase();
    if (
      /\.(?:mp4|mov|webm|mkv|avi)\b/i.test(lower) ||
      /\brecording\b/i.test(lower) ||
      /\bmeeting recording\b/i.test(lower) ||
      /\bmicrosoft stream\b/i.test(lower) ||
      /\bstream\.aspx\b/i.test(lower)
    ) {
      return true;
    }
    // Common Teams/Stream meeting timestamp patterns like 20261115_140000 or 2026-11-15 14:00
    if (/\b20\d{2}[01]\d[0-3]\d[_-][0-2]\d[0-5]\d(?:[0-5]\d)?\b/.test(lower)) {
      return true;
    }
    if (/\b20\d{2}-[01]\d-[0-3]\d[T\s][0-2]\d:[0-5]\d\b/.test(lower)) {
      return true;
    }
    return false;
  }

  function hasSharePointRecordingPath(pathnameLower) {
    return (
      pathnameLower.includes('/recordings/') ||
      pathnameLower.includes('stream.aspx') ||
      pathnameLower.includes('recording') ||
      /\.(?:mp4|mov|webm)$/i.test(pathnameLower)
    );
  }

  function hasSharePointDocumentPath(pathnameLower) {
    return (
      pathnameLower.includes('/shared documents/') ||
      pathnameLower.includes('/documents/') ||
      pathnameLower.includes('/forms/allitems.aspx') ||
      pathnameLower.includes('wopiframe') ||
      pathnameLower.includes('/_layouts/15/doc.aspx') ||
      hasDocExtensionInText(pathnameLower)
    );
  }

  function hasSharePointSitePath(pathnameLower) {
    return (
      pathnameLower.includes('/sitepages/') ||
      pathnameLower.includes('/siteassets/') ||
      /\/(?:sites|teams)\/[^/]+/i.test(pathnameLower) ||
      pathnameLower.includes('/lists/')
    );
  }

  function buildCategoryLookup(categories) {
    const map = new Map();
    const list = Array.isArray(categories) && categories.length > 0 ? categories : BUILTIN_CATEGORIES;
    for (const cat of list) {
      map.set(cat.id, cat);
    }
    if (!map.has('other')) {
      map.set('other', BUILTIN_CATEGORIES[BUILTIN_CATEGORIES.length - 1]);
    }
    return map;
  }

  function formatGroupTitle(category) {
    return `${category.emoji} ${category.name}`;
  }

  function matchCustomRules(customRules, domain, urlLower, pathLower, titleLower) {
    if (!Array.isArray(customRules) || customRules.length === 0) return null;
    const byType = { domain: [], path: [], title: [] };
    for (const rule of customRules) {
      if (!rule || !rule.pattern || !rule.categoryId) continue;
      if (byType[rule.type]) byType[rule.type].push(rule);
    }
    for (const rule of byType.domain) {
      const pat = rule.pattern.trim().toLowerCase();
      if (pat && domain && domain.includes(pat)) {
        return rule.categoryId;
      }
    }
    for (const rule of byType.path) {
      const pat = rule.pattern.trim().toLowerCase();
      if (pat && pathLower.includes(pat)) {
        return rule.categoryId;
      }
    }
    for (const rule of byType.title) {
      const pat = rule.pattern.trim().toLowerCase();
      if (pat && titleLower.includes(pat)) {
        return rule.categoryId;
      }
    }
    return null;
  }

  // Pre-index DOMAIN_TABLE once at load for O(hostname labels) lookups per tab.
  const HOST_CATEGORY_MAP = new Map();
  const PATH_DOMAIN_RULES = [];
  for (const [categoryId, entries] of Object.entries(DOMAIN_TABLE)) {
    for (const entry of entries) {
      const pattern = entry.toLowerCase();
      const slashIdx = pattern.indexOf('/');
      if (slashIdx !== -1) {
        PATH_DOMAIN_RULES.push({
          pattern,
          host: pattern.slice(0, slashIdx),
          path: pattern.slice(slashIdx),
          categoryId
        });
      } else if (!HOST_CATEGORY_MAP.has(pattern)) {
        HOST_CATEGORY_MAP.set(pattern, categoryId);
      }
    }
  }
  PATH_DOMAIN_RULES.sort((a, b) => b.pattern.length - a.pattern.length);

  function matchDomainTable(domain, fullUrlNoProtoLower) {
    // Specific path overrides on multi-purpose platforms
    if ((domain === 'reddit.com' || domain.endsWith('.reddit.com')) &&
        (/\/r\/(?:deals|buildapcsales|gamedeals|frugalmalefashion|consoledeals)\b/i.test(fullUrlNoProtoLower))) {
      return 'deals';
    }

    let bestHostCategory = null;
    let bestHostLen = -1;
    let cursor = domain;
    while (cursor) {
      if (HOST_CATEGORY_MAP.has(cursor)) {
        bestHostCategory = HOST_CATEGORY_MAP.get(cursor);
        bestHostLen = cursor.length;
        break;
      }
      const dot = cursor.indexOf('.');
      if (dot === -1) break;
      cursor = cursor.slice(dot + 1);
    }

    let bestPathRule = null;
    if (domain && fullUrlNoProtoLower) {
      const urlPath = fullUrlNoProtoLower.slice(domain.length);
      for (const rule of PATH_DOMAIN_RULES) {
        const hostMatches = domain === rule.host || domain.endsWith(`.${rule.host}`);
        if (!hostMatches) continue;
        if (bestHostLen > rule.host.length) continue;
        if (
          urlPath === rule.path ||
          urlPath.startsWith(`${rule.path}/`) ||
          urlPath.startsWith(`${rule.path}?`)
        ) {
          bestPathRule = rule;
          break;
        }
      }
    }

    if (bestPathRule && bestPathRule.pattern.length > bestHostLen) {
      return bestPathRule.categoryId;
    }
    return bestHostCategory;
  }

  function classifySharePointOrM365(rawUrl, domain, pathLower, title, metadata) {
    // 1. URL path signals
    if (hasSharePointRecordingPath(pathLower)) {
      return { categoryId: 'meetings', siteName: '' };
    }
    if (hasSharePointDocumentPath(pathLower)) {
      return { categoryId: 'documents', siteName: '' };
    }
    if (hasSharePointSitePath(pathLower)) {
      const siteName = extractSharePointSiteName(rawUrl, title, metadata, true);
      return { categoryId: 'sharepoint', siteName };
    }

    // 2. Title signals
    if (hasRecordingSignalInText(title)) {
      return { categoryId: 'meetings', siteName: '' };
    }
    if (hasDocExtensionInText(title)) {
      return { categoryId: 'documents', siteName: '' };
    }

    // 3. Page metadata (Deep Classify only)
    if (metadata) {
      const listLower = (metadata.listTitle || '').toLowerCase();
      if (listLower.includes('recording')) {
        return { categoryId: 'meetings', siteName: '' };
      }
      if (listLower.includes('document') || listLower.includes('shared documents')) {
        return { categoryId: 'documents', siteName: '' };
      }
      if (metadata.siteTitle) {
        return { categoryId: 'sharepoint', siteName: cleanSharePointTitleSuffix(metadata.siteTitle) };
      }
    }

    const siteName = extractSharePointSiteName(rawUrl, title, metadata, true);
    if (siteName) {
      return { categoryId: 'sharepoint', siteName };
    }

    if (domain.includes('sharepoint')) {
      return { categoryId: 'sharepoint', siteName: '' };
    }
    return { categoryId: 'documents', siteName: '' };
  }

  function classifyByPathPatterns(pathLower) {
    if (hasSharePointRecordingPath(pathLower)) return 'meetings';
    if (hasSharePointDocumentPath(pathLower)) return 'documents';
    if (hasSharePointSitePath(pathLower)) return 'sharepoint';
    if (/\/(?:deals|coupons|promo-codes|clearance)\b/i.test(pathLower)) return 'deals';
    if (/\/(?:recipe|recipes)\b/i.test(pathLower)) return 'food';
    return null;
  }

  function classifyByTitleKeywords(rawUrl, title, metadata) {
    if (!title) return null;
    if (hasRecordingSignalInText(title)) {
      return { categoryId: 'meetings', siteName: '' };
    }
    if (
      hasDocExtensionInText(title) ||
      /\s[-–|]\s(?:Google Docs|Google Sheets|Google Slides|Microsoft Word|Microsoft Excel|Microsoft PowerPoint|Word|Excel|PowerPoint)\s*$/i.test(title)
    ) {
      return { categoryId: 'documents', siteName: '' };
    }
    const spSiteName = extractSharePointSiteName(rawUrl, title, metadata, false);
    if (spSiteName) {
      return { categoryId: 'sharepoint', siteName: spSiteName };
    }
    return null;
  }

  /**
   * Classifies a single tab using the strict priority order:
   * 1. User custom rules & learned rules (learned beats built-in; custom beats all)
   * 2. Built-in domain table (and SharePoint/M365 domain handling)
   * 3. URL path patterns
   * 4. Tab title keywords
   * 5. Page metadata (when Deep Classify provided it)
   * 6. Fallback -> Other
   */
  function classifyTab(tab, state, metadata) {
    const rawUrl = (tab && (tab.url || tab.pendingUrl)) || '';
    const title = (tab && tab.title) || '';
    const parsed = parseUrlSafe(rawUrl);
    const domain = extractDomain(rawUrl);
    const urlLower = rawUrl.toLowerCase();
    const pathLower = parsed ? `${parsed.pathname}${parsed.search}`.toLowerCase() : urlLower;
    const titleLower = title.toLowerCase();
    const fullUrlNoProtoLower = parsed
      ? `${domain}${parsed.pathname}${parsed.search}`.toLowerCase()
      : '';

    const customRules = (state && state.customRules) || [];
    const learnedRules = (state && state.learnedRules) || {};

    // Priority 1a: User custom rules (domain -> path -> title)
    const customMatch = matchCustomRules(customRules, domain, urlLower, pathLower, titleLower);
    if (customMatch) {
      const siteName = customMatch === 'sharepoint'
        ? extractSharePointSiteName(rawUrl, title, metadata, isMicrosoft365Host(domain))
        : '';
      return {
        categoryId: customMatch,
        domain,
        siteName,
        source: 'custom',
        isUnclassified: false
      };
    }

    // Priority 1b: Learned rules (exact normalized domain)
    if (domain && learnedRules[domain]) {
      const learned = learnedRules[domain];
      return {
        categoryId: learned.categoryId || 'other',
        customGroupTitle: learned.customGroupTitle || '',
        customGroupColor: learned.customGroupColor || '',
        domain,
        siteName: learned.categoryId === 'sharepoint'
          ? extractSharePointSiteName(rawUrl, title, metadata, isMicrosoft365Host(domain))
          : '',
        source: 'learned',
        isUnclassified: false
      };
    }

    // Special SharePoint / M365 classification (uses domain + path + title + optional metadata)
    if (isMicrosoft365Host(domain)) {
      const sp = classifySharePointOrM365(rawUrl, domain, pathLower, title, metadata);
      return {
        categoryId: sp.categoryId,
        domain,
        siteName: sp.siteName || '',
        source: 'sharepoint',
        isUnclassified: false
      };
    }

    // Teams meetings vs Teams chat
    if (domain === 'teams.microsoft.com' && (hasRecordingSignalInText(title) || pathLower.includes('meetup-join') || pathLower.includes('meeting'))) {
      return { categoryId: 'meetings', domain, siteName: '', source: 'domain', isUnclassified: false };
    }

    // Priority 2: Built-in domain table
    if (domain) {
      const domainMatch = matchDomainTable(domain, fullUrlNoProtoLower);
      if (domainMatch) {
        return {
          categoryId: domainMatch,
          domain,
          siteName: '',
          source: 'domain',
          isUnclassified: false
        };
      }
    }

    // Priority 3: URL path patterns
    const pathMatch = classifyByPathPatterns(pathLower);
    if (pathMatch) {
      const siteName = pathMatch === 'sharepoint'
        ? extractSharePointSiteName(rawUrl, title, metadata, false)
        : '';
      return {
        categoryId: pathMatch,
        domain,
        siteName,
        source: 'path',
        isUnclassified: false
      };
    }

    // Priority 4: Tab title keywords
    const titleMatch = classifyByTitleKeywords(rawUrl, title, metadata);
    if (titleMatch) {
      return {
        categoryId: titleMatch.categoryId,
        domain,
        siteName: titleMatch.siteName || '',
        source: 'title',
        isUnclassified: false
      };
    }

    // Priority 5: Page metadata (only populated when Deep Classify is enabled)
    if (metadata) {
      const metaList = (metadata.listTitle || '').toLowerCase();
      if (metaList.includes('recording')) {
        return { categoryId: 'meetings', domain, siteName: '', source: 'metadata', isUnclassified: false };
      }
      if (metaList.includes('document')) {
        return { categoryId: 'documents', domain, siteName: '', source: 'metadata', isUnclassified: false };
      }
      if (metadata.siteTitle) {
        return {
          categoryId: 'sharepoint',
          domain,
          siteName: cleanSharePointTitleSuffix(metadata.siteTitle),
          source: 'metadata',
          isUnclassified: false
        };
      }
    }

    // Fallback: Other
    return {
      categoryId: 'other',
      domain,
      siteName: '',
      source: 'fallback',
      isUnclassified: true
    };
  }

  function extractGitHubRepoName(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return '';
    const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (domain !== 'github.com' && domain !== 'gitlab.com' && domain !== 'bitbucket.org') {
      return '';
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return '';
    const owner = parts[0].toLowerCase();
    if (GITHUB_NON_REPO_SEGMENTS.has(owner)) return '';
    return parts[1];
  }

  function friendlySiteNameFromDomain(domain) {
    if (!domain) return '';
    const parts = domain.split('.').filter(Boolean);
    const core = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    return core.charAt(0).toUpperCase() + core.slice(1);
  }

  function stripEmojiPrefix(title) {
    if (!title || typeof title !== 'string') return '';
    return title.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\u20E3\s]+/u, '').trim();
  }

  function resolveGroupTitleToCategory(groupTitle, categories) {
    if (!groupTitle || typeof groupTitle !== 'string') return null;
    const trimmed = groupTitle.trim();
    const list = Array.isArray(categories) && categories.length > 0 ? categories : BUILTIN_CATEGORIES;

    for (const cat of list) {
      if (formatGroupTitle(cat).toLowerCase() === trimmed.toLowerCase()) {
        return cat.id;
      }
    }
    const stripped = stripEmojiPrefix(trimmed).toLowerCase();
    if (stripped) {
      for (const cat of list) {
        if (cat.name.toLowerCase() === stripped) {
          return cat.id;
        }
      }
    }
    return null;
  }

  /**
   * Computes tab-group assignments for all eligible ungrouped (or all, when includeGrouped)
   * non-pinned, non-internal tabs.
   */
  function planGrouping(tabs, state, existingGroups, metadataByTabId, options) {
    const includeGrouped = Boolean(options && options.includeGrouped);
    const subThreshold = state && state.settings && typeof state.settings.smartSubgroupThreshold === 'number'
      ? state.settings.smartSubgroupThreshold
      : SMART_SUBGROUP_THRESHOLD;
    const categoryLookup = buildCategoryLookup(state && state.categories);
    const existingTitleSet = new Set(
      (existingGroups || [])
        .map((g) => (g && g.title ? g.title.trim() : ''))
        .filter(Boolean)
    );

    const eligibleEntries = [];
    const strangerDomainSet = new Set();

    for (const tab of tabs || []) {
      if (!tab || tab.pinned) continue;
      if (!includeGrouped && typeof tab.groupId === 'number' && tab.groupId !== -1) continue;
      const rawUrl = tab.url || tab.pendingUrl || '';
      if (isInternalUrl(rawUrl)) continue;

      const metadata = metadataByTabId && metadataByTabId[tab.id] ? metadataByTabId[tab.id] : null;
      const result = classifyTab(tab, state, metadata);

      if (result.categoryId === '__ungrouped__') {
        continue;
      }

      if (result.isUnclassified && result.domain) {
        strangerDomainSet.add(result.domain);
      }

      eligibleEntries.push({ tab, result });
    }

    // Count smart sub-group candidates:
    // 1) SharePoint site names (among sharepoint-classified tabs)
    // 2) GitHub/GitLab/Bitbucket repo names (among dev-classified tabs)
    // 3) Repeated domains in Other (among non-learned other-classified tabs)
    const spSiteCounts = new Map();
    const repoCounts = new Map();
    const otherDomainCounts = new Map();

    for (const { tab, result } of eligibleEntries) {
      const rawUrl = tab.url || tab.pendingUrl || '';
      if (result.categoryId === 'sharepoint' && result.siteName) {
        const key = result.siteName.toLowerCase();
        spSiteCounts.set(key, (spSiteCounts.get(key) || 0) + 1);
      } else if (result.categoryId === 'dev') {
        const repo = extractGitHubRepoName(rawUrl);
        if (repo) {
          const key = repo.toLowerCase();
          repoCounts.set(key, (repoCounts.get(key) || 0) + 1);
        }
      } else if (result.categoryId === 'other' && result.domain && result.source !== 'learned') {
        otherDomainCounts.set(result.domain, (otherDomainCounts.get(result.domain) || 0) + 1);
      }
    }

    const spCat = categoryLookup.get('sharepoint');
    const devCat = categoryLookup.get('dev');
    const otherCat = categoryLookup.get('other');

    const groupMap = new Map();

    for (const { tab, result } of eligibleEntries) {
      const rawUrl = tab.url || tab.pendingUrl || '';
      const cat = categoryLookup.get(result.categoryId) || otherCat;
      let groupTitle = formatGroupTitle(cat);
      let groupColor = VALID_GROUP_COLORS.includes(cat.color) ? cat.color : 'grey';
      let isSmartSubGroup = false;

      if (result.customGroupTitle) {
        groupTitle = result.customGroupTitle;
        if (result.customGroupColor && VALID_GROUP_COLORS.includes(result.customGroupColor)) {
          groupColor = result.customGroupColor;
        }
      } else if (subThreshold > 0 && result.categoryId === 'sharepoint' && result.siteName) {
        const candidateTitle = `${spCat.emoji} ${result.siteName}`;
        const count = spSiteCounts.get(result.siteName.toLowerCase()) || 0;
        if (count >= subThreshold || existingTitleSet.has(candidateTitle)) {
          groupTitle = candidateTitle;
          groupColor = spCat.color;
          isSmartSubGroup = true;
        }
      } else if (subThreshold > 0 && result.categoryId === 'dev') {
        const repo = extractGitHubRepoName(rawUrl);
        if (repo) {
          const candidateTitle = `${devCat.emoji} ${repo}`;
          const count = repoCounts.get(repo.toLowerCase()) || 0;
          if (count >= subThreshold || existingTitleSet.has(candidateTitle)) {
            groupTitle = candidateTitle;
            groupColor = devCat.color;
            isSmartSubGroup = true;
          }
        }
      } else if (subThreshold > 0 && result.categoryId === 'other' && result.domain && result.source !== 'learned') {
        const siteLabel = friendlySiteNameFromDomain(result.domain);
        const emoji = autoPickEmoji(siteLabel, result.domain);
        const candidateTitle = `${emoji} ${siteLabel}`;
        const count = otherDomainCounts.get(result.domain) || 0;
        if (count >= subThreshold || existingTitleSet.has(candidateTitle)) {
          groupTitle = candidateTitle;
          groupColor = otherCat.color;
          isSmartSubGroup = true;
        }
      }

      if (!groupMap.has(groupTitle)) {
        groupMap.set(groupTitle, {
          title: groupTitle,
          color: groupColor,
          categoryId: result.categoryId,
          isSmartSubGroup,
          tabIds: []
        });
      }
      groupMap.get(groupTitle).tabIds.push(tab.id);
    }

    return {
      assignments: Array.from(groupMap.values()),
      strangerDomains: Array.from(strangerDomainSet)
    };
  }

  const SOURCE_LABELS = {
    custom: 'Custom rule',
    learned: 'Learned drag rule',
    sharepoint: 'SharePoint / Microsoft 365',
    domain: 'Built-in domain list',
    path: 'URL path pattern',
    title: 'Tab title keyword',
    metadata: 'Deep Classify metadata',
    fallback: 'Fallback (Other)'
  };

  function explainTabClassification(rawUrl, title, state) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    const normalizedUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

    if (isInternalUrl(normalizedUrl)) {
      return {
        skipped: true,
        categoryId: null,
        groupTitle: 'Skipped',
        color: 'grey',
        source: 'internal',
        reason: 'Browser internal page (always skipped)'
      };
    }

    const res = classifyTab({ url: normalizedUrl, title: String(title || '').trim() }, state, null);
    if (res.categoryId === '__ungrouped__') {
      const isCustom = res.source === 'custom';
      return {
        skipped: true,
        categoryId: '__ungrouped__',
        groupTitle: 'Leave ungrouped',
        color: 'grey',
        source: isCustom ? 'custom' : 'learned',
        reason: isCustom ? 'Custom rule: Leave ungrouped' : 'Learned rule: Leave ungrouped'
      };
    }

    const lookup = buildCategoryLookup(state && state.categories);
    const cat = lookup.get(res.categoryId) || lookup.get('other');
    const groupTitle = res.customGroupTitle || formatGroupTitle(cat);
    const color = res.customGroupColor || (cat && cat.color) || 'grey';
    return {
      skipped: false,
      categoryId: res.categoryId,
      groupTitle,
      color,
      source: res.source,
      reason: SOURCE_LABELS[res.source] || 'Built-in rule'
    };
  }

  root.TabTidyClassifier = {
    VALID_GROUP_COLORS,
    BUILTIN_CATEGORIES,
    DOMAIN_TABLE,
    MULTI_PURPOSE_DOMAINS,
    KEYWORD_EMOJI_MAP,
    SMART_SUBGROUP_THRESHOLD,
    isInternalUrl,
    extractDomain,
    isMultiPurposeDomain,
    isMicrosoft365Host,
    isDeepClassifyEligibleUrl,
    autoPickEmoji,
    hasUnsavedIndicator,
    isTabParkable,
    isTabTidyable,
    normalizeUrlForDuplicate,
    pickDuplicateKeeper,
    extractSharePointSiteName,
    classifyTab,
    explainTabClassification,
    planGrouping,
    resolveGroupTitleToCategory,
    formatGroupTitle,
    stripEmojiPrefix
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
