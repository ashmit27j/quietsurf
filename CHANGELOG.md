# Changelog

## [0.2.0] — 2026-11-20

### Added — "Every site" switches (D22)
- Popup section with three opt-in switches, asking for access to all sites
  only the first time one is turned on:
  - **Sponsored** — hides posts/results whose label reads "Sponsored",
    "Promoted", "Ad", "Paid partnership" (and localised forms) on any site,
    and forces every pack's ad toggles on.
  - **Ads** — bundled declarativeNetRequest ruleset of ad-serving and
    pop-under domains, plus hiding of AdSense/GPT/Taboola/Outbrain slots.
  - **Pop-ups** — refuses pop-under windows opened by a click on plain page
    content, and invisible full-page ad links.
- **X (x.com) pack** (D23): promoted posts, "Who to follow", trends, Premium
  upsells, unread badges, engagement counts, whole home timeline.
- YouTube: "Ads & sponsored" group — wider ad coverage (grid cells, masthead,
  companion and player-panel ads) and **Skip video ads** (mutes, fast-forwards
  and skips in-player ads).
- Version number shown top-left in the popup and options page.

### Fixed
- LinkedIn promoted/suggested posts were never hidden: the feed-item selector
  didn't match LinkedIn's live DOM. Also fixed for the new DOM: news &
  puzzles, follow suggestions, people-you-may-know, unread badges, reaction
  counts, right rail and the chat dock (which lives in a shadow root).
- YouTube: Shorts in search left an empty "Shorts" shelf frame behind.

### Changed
- New permission `declarativeNetRequestWithHostAccess` (no install warning)
  and optional `<all_urls>`, `*://*.x.com/*`. Nothing is granted at install.
- Removed the "Local only · no account" line from the options header.


## [0.1.0] — 2026-10-11

Renamed from Quiet (YouTube-only) to **QuietSurf** during this same
first version — nothing has shipped under the old name, so this is one
changelog entry, not a migration note between two releases. The YouTube-only
history is preserved on the `quietube` branch/tag for reference.

### Fixed — Reddit and LinkedIn packs (D21)
- LinkedIn: rewritten for both of LinkedIn's feed DOMs (the new
  `componentkey` / `data-testid="mainFeed"` one and the legacy class-name
  one). The old pack only knew the legacy DOM, so most toggles matched
  nothing. Promoted and Suggested posts are found by their visible label (in
  every language the filter lists track), stamped with a `data-qs-*`
  attribute, and hidden by CSS. New toggles: whole feed + placeholder,
  "Add to your feed", reaction counts, chat dock. Comment collapse moved to
  single-post pages, where it is actually useful.
- Reddit: dropped selectors for elements that do not exist, and rebuilt
  every toggle from the rules today's maintained filter lists ship for
  reddit.com. New toggles: Home/Popular feed + placeholder, trending
  searches, Popular/All/Explore links, left sidebar, app/Premium nags. "Home"
  now covers every algorithmic listing (Best/Hot/New/Top, r/popular, r/all).
- Popup and options showed a site's stored mode ("Light") even when its host
  permission had never been granted, so the site looked on while doing
  nothing, and the permission prompt never came. They now show the effective
  mode (Off) with a "Not enabled" state until access is granted.
- A pack injected twice into one tab (permission revoked and re-granted
  without a reload) no longer boots `core/main.js` twice.

### Changed — UI redesign (D21)
- Popup and options page redesigned: square corners throughout, hairline
  borders instead of shadows, a framed-column layout with crosshair ticks,
  mono uppercase labels, segmented mode pickers, square switches. Shared
  tokens in `src/ui/tokens.css`. No web fonts (rule 5).
- Removed every logo from the extension's pages: the per-site marks (D19)
  and the QuietSurf mark in the options header. `src/icons/logo.png` is gone;
  the toolbar/store icons are unchanged.

### Changed — core/pack architecture, multi-site, opt-in permissions
- Split the single YouTube-shaped codebase into a site-agnostic `src/core/`
  engine plus one `src/packs/<id>.js` per site. Zero behaviour change for
  YouTube; see `docs/ARCHITECTURE.md` for the pack contract.
- Added a Reddit pack (6 toggles) to prove the split — see docs/DECISIONS.md
  D15 for what it found, including one real core/pack boundary correction
  (`collapseWithReveal` moved into `core/dom.js`).
- Storage schema 2: `masterEnabled` kill switch, settings nested per site
  under `sites[pack.id]`. Schema 1 → 2 migration included.
- Permissions redesigned around opt-in-per-site (D16): `host_permissions` is
  now empty and every pack's host is an `optional_host_permissions` entry,
  requested only the first time a user turns that site on. Costs `scripting`
  (dynamic per-pack content-script registration) and `activeTab` (so the
  popup can tell which site a tab is on before any permission is granted).
- Popup rebuilt around progressive disclosure: a master switch and the
  current site's name always show; a supported site gets its mode picker, an
  unsupported one gets a link to request a pack instead of an empty control.
  Options page now renders one card per known pack.
- Renamed YouTube's `casual`/`study` modes to the generic `light`/
  `deep_focus` every pack now shares (`music` stays YouTube-only); a pack can
  declare `modeAliases` so a config saved under the old name keeps resolving
  (D17).
- Replaced `tools/gen-icons.py` (Pillow, raster) with `tools/gen-brand.mjs`
  (Playwright screenshotting real SVG + the vendored Outfit font) — one
  geometry now produces the icons, the wordmark, and the store promo tile
  instead of three separate raster drawings.

### Added (original YouTube-only scaffold)
Registry, CSS engine, storage/mode resolution, popup, options page,
service worker, docs, skills and commands. Behaviour handlers are written but
not yet verified against live YouTube — see docs/ROADMAP.md v0.2.

### Added
- 41 toggles across 9 groups, generated from a single registry
- Modes (Off / Casual / Music / Study / Custom) with per-feature overrides
- Scheduled mode switching, and Peek (30s reveal, `Alt+Shift+P`)
- Shorts URL redirect to the standard player
- Synchronous no-flash CSS path (localStorage-mirrored flags)
- Options page and popup, both generated from the registry
- Icons, generated by `tools/gen-icons.py`
- Offline test suite: registry consistency, storage/mode resolution, CSS engine
  against synthetic fixtures, and a real unpacked-extension load in Chromium
- CI workflow, release gate (`tools/check-release.mjs`)

### Fixed
- `grayscale_thumbs` hid thumbnails instead of desaturating them: the feature
  matched both the generic hide loop and its own filter rule. Introduced
  `style: true` (decision D12).
- Comments and the home placeholder ran before YouTube had hydrated them;
  handlers now wait for their target via a bounded, self-disconnecting observer
  (`src/lib/dom.js`).
- Shorts redirect could trap the Back button; it now uses `replace()` plus a
  sessionStorage guard and preserves the `t` timestamp parameter.
- Ran `/audit-selectors` against live YouTube for the first time (see
  docs/ROADMAP.md v0.2). Repaired three selectors that had genuinely gone
  stale:
  - `view_count`: YouTube split the watch-page metadata line into dedicated
    `#view-count` / `#date-text` nodes; the old `.view-count` class is gone.
    The new selector is an id inside a named element, so risk moved high → med.
  - `like_counts`: the button's text-content class appears to be mid-rollout
    between `.yt-spec-button-shape-next__button-text-content` (old) and
    `.ytSpecButtonShapeNextButtonTextContent` (new) — different page loads
    showed different classes. Both are now in `sel`.
  - `shorts_search`: Shorts in search results now render as
    `ytm-shorts-lockup-view-model`, not as a `ytd-video-renderer` with a
    `/shorts/` href. Risk moved med → low (now a tier-1 element match).

### Known issue (needs follow-up, not fixed this pass)
- `explore_trending`: YouTube removed "Trending" from the guide entirely and
  turned "Explore" into an unlinked section heading with no id, class, or
  other stable attribute — there is no CSS selector left that can isolate it
  without the "never match on text content" rule getting broken. Hiding it now
  needs a `kind: 'js'` handler that finds the heading by text and hides its
  parent `ytd-guide-section-renderer`, which is a bigger change than a
  selector swap. Left as-is pending that work.
- `home_chips`, `home_ads`, `mixes`, `search_ads`: could not be verified live
  either way. A signed-out, watch-history-less browser gets an empty
  personalized home feed ("Try searching to get started"), so feed-dependent
  surfaces (chips, in-feed ads, Mix cards) never render regardless of
  selector correctness, and no ad was served to the automated search session
  either. Needs a manual spot-check from a real signed-in profile.
- `notification_bell`: only renders when signed in, same as the `subs` page;
  the selector could not be exercised, not confirmed broken.
- Fixed a live-test methodology gap unrelated to any registry change: the
  channel test URL landed on the channel's About tab (no videos grid) instead
  of `/videos`, `search_suggestions` was checked without ever typing into the
  search box, and the watch page's collapsed guide drawer was never opened
  before checking guide-dependent selectors. All three made several selectors
  look broken when they were not; see `tests/selectors.spec.js`.
