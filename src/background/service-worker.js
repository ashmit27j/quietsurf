/**
 * Service worker. Deliberately tiny.
 *
 * MV3 service workers are killed aggressively, so nothing stateful lives here.
 * It exists for:
 *   - respond to keyboard commands registered in the manifest
 *   - seed defaults on install
 *   - keep registered content scripts (pack-scripts.js) in sync with
 *     whichever optional host permissions are currently granted (D16)
 *
 * Unlike core/ and packs/, this file cannot load a pack to ask it anything —
 * service workers and content scripts are separate execution contexts with no
 * shared globalThis. It duplicates the schema-2 shape from core/storage.js
 * (pre-existing: it never shared code with storage.js even in the single-site
 * version) and hardcodes SITE_ID for the keyboard shortcut, because a global
 * shortcut has no per-site concept without the `tabs` permission (D5) —
 * genuinely multi-site keyboard commands are a later problem.
 */
importScripts('pack-scripts.js');

const SITE_ID = 'youtube';
const MODE_CYCLE = ['off', 'light', 'music', 'deep_focus'];
const PEEK_MS = 30_000;

const area = () => chrome.storage.sync || chrome.storage.local;

// Registration must be re-synced on every cold start of the service worker,
// not just on install: registered content scripts persist across sessions,
// but this worker's job is to make sure they still match whatever the user
// has actually granted, in case anything drifted (an uninstalled pack, a
// permission revoked from chrome://extensions, etc).
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await area().set({
      schema: 2,
      masterEnabled: true,
      sites: {},
      schedule: { enabled: false, rules: [] },
      peekUntil: 0,
      global: { sponsored: false, ads: false, popups: false },
      enabledSites: [],
    });
    chrome.runtime.openOptionsPage();
  }
  await syncRegisteredScripts();
  // An extension update resets static rulesets to the manifest's
  // `enabled: false`, so the ads switch has to be re-applied here too.
  await syncGlobal();
});

chrome.runtime.onStartup.addListener(() => {
  syncRegisteredScripts();
  syncGlobal();
});

// A grant or removal can come from the popup's "enable this site" flow, or
// from the user managing permissions directly in chrome://extensions — sync
// either way, and inject into the active tab immediately on a fresh grant so
// the user doesn't have to manually refresh the page they were looking at.
chrome.permissions.onAdded.addListener(async (perms) => {
  await syncRegisteredScripts();
  await syncGlobal();
  for (const pack of QS_PACKS) {
    if ((perms.origins || []).some((o) => pack.matches.includes(o))) {
      await injectIntoActiveTab(pack.id);
    }
  }
});

chrome.permissions.onRemoved.addListener(() => {
  syncRegisteredScripts();
  syncGlobal();
});

// The popup's "Everywhere" switches, the master switch, and a site switched
// on under an existing <all_urls> grant (D22) all land here as storage writes
// — no message passing, so this keeps working however the write was made.
chrome.storage.onChanged.addListener(async (changes) => {
  if (!changes.global && !changes.masterEnabled && !changes.enabledSites) return;
  await syncRegisteredScripts();
  const before = (changes.global && changes.global.oldValue) || {};
  const live = await syncGlobal();
  await injectGlobalIntoActiveTab({
    isolated: live.isolated && !(before.sponsored || before.ads),
    popupGuard: live.popupGuard && !before.popups,
  });
  if (changes.enabledSites) {
    const was = changes.enabledSites.oldValue || [];
    for (const id of changes.enabledSites.newValue || []) {
      if (!was.includes(id)) await injectIntoActiveTab(id);
    }
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const cur = await area().get(['sites', 'peekUntil']);
  const site = cur.sites?.[SITE_ID] || { mode: 'light', custom: {}, overrides: {} };
  // Same rename as packs/youtube.js's modeAliases (D17) — duplicated here for
  // the same reason SITE_ID/MODE_CYCLE are: this file cannot load the pack.
  const LEGACY_MODE = { casual: 'light', study: 'deep_focus' };
  const mode = LEGACY_MODE[site.mode] || site.mode;

  if (command === 'cycle-mode') {
    const i = MODE_CYCLE.indexOf(mode || 'light');
    const next = MODE_CYCLE[(i + 1) % MODE_CYCLE.length];
    await area().set({
      sites: { ...cur.sites, [SITE_ID]: { ...site, mode: next } },
      peekUntil: 0,
    });
    return;
  }

  if (command === 'peek') {
    // Toggle: a second press ends the peek early.
    const active = (cur.peekUntil || 0) > Date.now();
    await area().set({ peekUntil: active ? 0 : Date.now() + PEEK_MS });
  }
});
