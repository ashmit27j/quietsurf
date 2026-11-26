/**
 * Which content script + CSS files belong to each pack, and how to
 * register/unregister them against whatever optional host permissions are
 * currently granted.
 *
 * A classic script (no ESM, no build step) so the service worker
 * (`importScripts`) and the popup (`<script src>`) can share it without
 * duplicating the file list. This is the one place that knows both "a pack"
 * and "which files make it up" — everything else (core/, packs/*.js) stays
 * unaware that permissions are even a thing.
 *
 * D16: this is what costs the `scripting` permission. With zero host
 * permissions granted at install, a static `content_scripts` manifest entry
 * would just never fire — Chrome does not (re)inject a manifest-declared
 * content script into pages on a host that gains its permission mid-session
 * without a full browser restart. `chrome.scripting.registerContentScripts`
 * is the dynamic equivalent that reacts immediately to a fresh grant.
 */
const QS_PACKS = [
  {
    id: 'youtube',
    matches: ['*://*.youtube.com/*'],
    css: ['packs/youtube.css'],
    js: [
      'core/dom.js',
      'core/storage.js',
      'packs/youtube.js',
      'core/engine.js',
      'core/behaviours.js',
      'core/main.js',
    ],
  },
  {
    id: 'reddit',
    matches: ['*://*.reddit.com/*'],
    css: ['packs/reddit.css'],
    js: [
      'core/dom.js',
      'core/storage.js',
      'packs/reddit.js',
      'core/engine.js',
      'core/behaviours.js',
      'core/main.js',
    ],
  },
  {
    id: 'linkedin',
    matches: ['*://*.linkedin.com/*'],
    css: ['packs/linkedin.css'],
    js: [
      'core/dom.js',
      'core/storage.js',
      'packs/linkedin.js',
      'core/engine.js',
      'core/behaviours.js',
      'core/main.js',
    ],
  },
  {
    id: 'x',
    matches: ['*://*.x.com/*'],
    css: ['packs/x.css'],
    js: [
      'core/dom.js',
      'core/storage.js',
      'packs/x.js',
      'core/engine.js',
      'core/behaviours.js',
      'core/main.js',
    ],
  },
];

/**
 * The "everywhere" layer (D22): not a pack — it has no site, no modes and
 * no registry — so it lives beside QS_PACKS rather than in it. One optional
 * `<all_urls>` grant covers all three switches; each switch then decides
 * which of these pieces is actually live.
 *
 *   isolated   global/everywhere.js — sponsored-label detection + generic ad
 *              slot CSS. Reads its own settings, so it reacts live.
 *   popupGuard global/popup-guard.js in the page's MAIN world, because it has
 *              to wrap the page's own window.open. A MAIN-world script cannot
 *              read chrome.storage, so it is (un)registered per the switch
 *              instead of reading one.
 *   ruleset    the static declarativeNetRequest ruleset of ad-serving and
 *              pop-under domains (global/rules/ads.json).
 */
const QS_GLOBAL = {
  origins: ['<all_urls>'],
  isolated: {
    id: 'qs-global',
    matches: ['<all_urls>'],
    js: ['global/everywhere.js'],
    runAt: 'document_start',
    allFrames: false,
    persistAcrossSessions: true,
  },
  popupGuard: {
    id: 'qs-popup-guard',
    matches: ['<all_urls>'],
    js: ['global/popup-guard.js'],
    runAt: 'document_start',
    allFrames: true,
    world: 'MAIN',
    persistAcrossSessions: true,
  },
  ruleset: 'qs_ads',
};

/** Settings this file needs, tolerant of a context with no chrome.storage. */
async function readSettings() {
  try {
    const area = chrome.storage.sync || chrome.storage.local;
    const got = (await area.get(['masterEnabled', 'global', 'enabledSites'])) || {};
    return {
      masterEnabled: got.masterEnabled !== false,
      global: Object.assign({ sponsored: false, ads: false, popups: false }, got.global),
      enabledSites: Array.isArray(got.enabledSites) ? got.enabledSites : [],
    };
  } catch {
    return { masterEnabled: true, global: { sponsored: false, ads: false, popups: false }, enabledSites: [] };
  }
}

/**
 * Is this pack switched on? Either its own origin was granted (the D16 path),
 * or the user switched the site on while `<all_urls>` already covered it —
 * Chrome resolves that request as granted WITHOUT adding the narrower origin
 * to getAll(), so the grant alone can't say which sites the user chose.
 * `enabledSites` records that choice; the broad grant alone never turns a
 * pack on, so granting "everywhere" doesn't silently start every pack (D22).
 */
function packEnabled(pack, grantedOrigins, enabledSites) {
  if (pack.matches.every((m) => grantedOrigins.has(m))) return true;
  return grantedOrigins.has('<all_urls>') && enabledSites.includes(pack.id);
}

async function registerEntry(entry) {
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [entry.id] });
  if (existing.length) await chrome.scripting.updateContentScripts([entry]);
  else await chrome.scripting.registerContentScripts([entry]);
}

/**
 * Bring the everywhere layer in line with the grant and the three switches.
 * Returns which pieces are live, for the caller (and tests).
 */
async function syncGlobal() {
  const granted = await chrome.permissions.getAll();
  const hasAll = (granted.origins || []).includes('<all_urls>');
  const st = await readSettings();
  const on = hasAll && st.masterEnabled;
  const want = {
    isolated: on && (st.global.sponsored || st.global.ads),
    popupGuard: on && st.global.popups,
    ruleset: on && st.global.ads,
  };
  for (const key of ['isolated', 'popupGuard']) {
    const entry = QS_GLOBAL[key];
    if (want[key]) await registerEntry(entry);
    else await chrome.scripting.unregisterContentScripts({ ids: [entry.id] }).catch(() => {});
  }
  if (chrome.declarativeNetRequest) {
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      want.ruleset ? { enableRulesetIds: [QS_GLOBAL.ruleset] } : { disableRulesetIds: [QS_GLOBAL.ruleset] }
    ).catch(() => {});
  }
  return want;
}

/**
 * Start the everywhere layer in the current tab right after it is switched
 * on, so the page the user is looking at reacts without a reload. Both
 * scripts guard against a double boot themselves.
 */
async function injectGlobalIntoActiveTab(which) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/.test(tab.url || '')) return;
    if (which.isolated) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: QS_GLOBAL.isolated.js });
    }
    if (which.popupGuard) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true }, files: QS_GLOBAL.popupGuard.js, world: 'MAIN',
      });
    }
  } catch {
    /* best-effort, same as injectIntoActiveTab */
  }
}

function packEntry(pack) {
  return {
    id: pack.id,
    matches: pack.matches,
    css: pack.css,
    js: pack.js,
    runAt: 'document_start',
    persistAcrossSessions: true,
  };
}

/** Register (or update, if already registered) one pack's content script. */
async function registerPackScripts(packId) {
  const pack = QS_PACKS.find((p) => p.id === packId);
  if (!pack) return;
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [pack.id] });
  if (existing.length) {
    await chrome.scripting.updateContentScripts([packEntry(pack)]);
  } else {
    await chrome.scripting.registerContentScripts([packEntry(pack)]);
  }
}

async function unregisterPackScripts(packId) {
  await chrome.scripting.unregisterContentScripts({ ids: [packId] }).catch(() => {});
}

/**
 * Bring registered scripts in line with currently-granted host permissions.
 * Call this on install, on browser startup, and after any permission grant
 * or removal — registration does not persist a promise to stay in sync on
 * its own.
 */
async function syncRegisteredScripts() {
  const granted = await chrome.permissions.getAll();
  const grantedOrigins = new Set(granted.origins || []);
  const { enabledSites } = await readSettings();
  for (const pack of QS_PACKS) {
    if (packEnabled(pack, grantedOrigins, enabledSites)) await registerPackScripts(pack.id);
    else await unregisterPackScripts(pack.id);
  }
}

/**
 * Inject a just-granted pack into the current tab immediately, so the user
 * does not have to manually refresh the page they were looking at when they
 * enabled it. Best-effort: if the active tab isn't on this pack's host, or
 * anything about the injection fails, this quietly does nothing — the
 * content script will still run on the next navigation regardless.
 */
async function injectIntoActiveTab(packId) {
  const pack = QS_PACKS.find((p) => p.id === packId);
  if (!pack) return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) return;
    const onHost = pack.matches.some((m) => matchPattern(m, tab.url));
    if (!onHost) return;
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: pack.css });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: pack.js });
  } catch {
    /* best-effort only — see doc comment */
  }
}

/** Minimal `*://*.host.com/*`-shaped match-pattern test, no library needed. */
function matchPattern(pattern, url) {
  const re = new RegExp(
    '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'
  );
  return re.test(url);
}

// Top-level function declarations in a classic script are already callable
// by bare name from the service worker's own code and from an attached
// `evaluate()` — this explicit namespace exists only so the popup (a
// separate page, clearer to read as `QSBackground.x`) and the offline test
// harness (which evaluates this file's source in an isolated function scope,
// where bare names don't survive) can reach the same functions.
globalThis.QSBackground = {
  QS_PACKS, registerPackScripts, unregisterPackScripts, syncRegisteredScripts, injectIntoActiveTab, matchPattern,
  QS_GLOBAL, packEnabled, readSettings, syncGlobal, injectGlobalIntoActiveTab,
};
