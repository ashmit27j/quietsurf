/**
 * X (TWITTER) PACK. See packs/youtube.js for the full pack-contract and
 * feature-field writeup; this file follows it exactly.
 *
 * ── Verification status (read before trusting any selector here) ──────────
 * Every entry is `verified: 'needs-account'`: x.com sends a signed-out
 * session to its landing page, so the timeline, the right sidebar and the
 * nav do not exist without an account (checked 2026-11, D23). Selectors are
 * the `data-testid` / `aria-label` hooks the maintained filter lists
 * (uBlock Origin, Fanboy's Annoyances) use for x.com. X's `data-testid`
 * values are its own test hooks and have been stable for years, which is why
 * they are preferred here over its hashed class names (which are never used).
 *
 * Promoted posts carry no attribute that says so — only a small "Ad" label
 * in the post header. CSS cannot match text, so a handler STAMPS the post's
 * timeline cell (`[data-testid="cellInnerDiv"]`) with data-qs-promoted and
 * the registry's CSS hides that, the same pattern as packs/linkedin.js
 * (rule 2: JS acts, CSS hides). Hiding the cell rather than the <article>
 * leaves no empty gap in X's virtualised list.
 */
(function () {
  const groups = [
    { id: 'feed',    label: 'Timeline',        blurb: 'Promoted posts, follow suggestions, or the whole For You feed.' },
    { id: 'sidebar', label: 'Sidebar',         blurb: 'Trends, "Who to follow", Premium upsells.' },
    { id: 'social',  label: 'Social pressure', blurb: 'Unread badges and engagement counts.' },
  ];

  const CELL = '[data-testid="cellInnerDiv"]';
  const AD_RE = /^(Ad|Promoted|Anzeige|Publicidad|Annonce|Pubblicità|Advertentie|Реклама|広告|광고|Promovido)$/;

  const features = [
    // ───────────────────────── TIMELINE ─────────────────────────
    {
      id: 'promoted_posts', group: 'feed', pages: 'all', kind: 'both', risk: 'med', since: 1, verified: 'needs-account',
      label: 'Promoted posts & ads',
      desc: 'Posts labelled "Ad" in every timeline, search and reply thread.',
      sel: [
        `${CELL}[data-qs-promoted]`,
        // Filter-list rule for ad placements that render a tracking wrapper.
        `${CELL}:has([data-testid="placementTracking"] article)`,
      ],
      handler: 'markPromoted',
      ad: true,
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'timeline_follow', group: 'feed', pages: 'home', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: '"Who to follow" in the timeline',
      desc: 'The account-suggestion carousel X drops between posts.',
      sel: [
        `${CELL}:has([data-testid="UserCell"])`,
        `${CELL}:has(a[href^="/i/connect_people"])`,
      ],
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'home_feed', group: 'feed', pages: 'home', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: 'The whole home timeline',
      desc: 'Hides For You and Following. Search, profiles, posting and DMs still work.',
      sel: ['[aria-label^="Timeline: Your Home Timeline"]', '[data-testid="primaryColumn"] [aria-label$="Home Timeline"]'],
      modes: { light: false, deep_focus: true },
    },
    {
      id: 'home_placeholder', group: 'feed', pages: 'home', kind: 'js', risk: 'low', since: 1, verified: 'needs-account',
      label: 'Show a calm placeholder',
      desc: 'Puts a short question where the timeline was, so the page reads as intentional.',
      handler: 'homePlaceholder',
      modes: { light: false, deep_focus: true },
    },

    // ───────────────────────── SIDEBAR ─────────────────────────
    {
      id: 'trends', group: 'sidebar', pages: 'all', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: 'Trends / "What\'s happening"',
      desc: 'The trending-topics box in the right sidebar.',
      sel: [
        '[data-testid="sidebarColumn"] section:has([data-testid="trend"])',
        '[data-testid="sidebarColumn"] [aria-label="Timeline: Trending now"]',
      ],
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'who_to_follow', group: 'sidebar', pages: 'all', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: '"Who to follow" box',
      desc: 'Account suggestions in the right sidebar.',
      sel: [
        '[data-testid="sidebarColumn"] aside[aria-label="Who to follow"]',
        '[data-testid="sidebarColumn"] div:has(> aside [data-testid="UserCell"])',
      ],
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'premium_upsells', group: 'sidebar', pages: 'all', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: 'Premium & Verified upsells',
      desc: '"Subscribe to Premium" cards and nav entries.',
      sel: [
        '[data-testid="sidebarColumn"] aside[aria-label="Subscribe to Premium"]',
        '[data-testid="super-upsell-UpsellCardRenderProperties"]',
        'nav a[href="/i/premium_sign_up"]',
        'nav a[href="/i/verified-choose"]',
      ],
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'right_sidebar', group: 'sidebar', pages: 'all', kind: 'css', risk: 'low', since: 1, verified: 'needs-account',
      label: 'Right sidebar (all of it)',
      desc: 'Removes the whole right column. The search box goes too; search still works from Explore.',
      sel: ['[data-testid="sidebarColumn"]'],
      modes: { light: false, deep_focus: true },
    },

    // ───────────────────────── SOCIAL PRESSURE ─────────────────────────
    {
      id: 'notification_badge', group: 'social', pages: 'all', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: 'Unread badges',
      desc: 'The blue counts on Notifications and Messages.',
      sel: ['[data-testid^="AppTabBar_"] [aria-label$="unread items"]', '[data-testid^="AppTabBar_"] [aria-label$="unread item"]'],
      modes: { light: true, deep_focus: true },
    },
    {
      id: 'engagement_counts', group: 'social', pages: 'all', kind: 'css', risk: 'med', since: 1, verified: 'needs-account',
      label: 'Like, repost & view counts',
      desc: 'The numbers under every post. The buttons stay.',
      sel: ['article [role="group"] [data-testid="app-text-transition-container"]'],
      modes: { light: false, deep_focus: true },
    },
  ];

  const H = {};

  /**
   * Stamp every timeline cell whose post header carries an "Ad" label. Same
   * shape as packs/linkedin.js's stamper: watch the primary column (never the
   * whole document), re-check a cell only once its text length changes,
   * since the label can hydrate after the cell.
   */
  H.markPromoted = () => {
    const { waitFor, watch, all } = globalThis.QS.dom;
    const lastLen = new WeakMap();
    const sweep = (root) => {
      for (const cell of root.querySelectorAll(CELL)) {
        if (cell.hasAttribute('data-qs-promoted')) continue;
        const len = cell.textContent.length;
        if (lastLen.get(cell) === len) continue;
        lastLen.set(cell, len);
        for (const leaf of cell.querySelectorAll('article span')) {
          if (leaf.children.length) continue;
          if (AD_RE.test(leaf.textContent.trim())) {
            cell.setAttribute('data-qs-promoted', '');
            break;
          }
        }
      }
    };
    let stop = () => {};
    const cancel = waitFor('main', (root) => { stop = watch(root, sweep); });
    return all(cancel, () => stop(), () => {
      for (const el of document.querySelectorAll('[data-qs-promoted]')) el.removeAttribute('data-qs-promoted');
    });
  };

  H.homePlaceholder = () =>
    globalThis.QS.dom.placeholder('[aria-label^="Timeline: Your Home Timeline"]', {
      id: 'qs-placeholder',
      className: 'qs-placeholder',
      text: 'What did you come here to post or read?',
    });

  const pages = {
    home:          (url) => url.pathname === '/home' || url.pathname === '/',
    search:        (url) => url.pathname.startsWith('/search') || url.pathname.startsWith('/explore'),
    notifications: (url) => url.pathname.startsWith('/notifications'),
    messages:      (url) => url.pathname.startsWith('/messages') || url.pathname.startsWith('/i/chat'),
    post:          (url) => /^\/[^/]+\/status\/\d+/.test(url.pathname),
  };

  const modes = {
    // Generic mode names, same convention as Reddit/LinkedIn (D15/D17).
    light:      { label: 'Soft block', blurb: 'Ads, trends, follow suggestions and upsells go. Your timeline stays.' },
    deep_focus: { label: 'Hard supress', blurb: 'No home timeline, no sidebar, no counts. Search, post, reply, DM.' },
  };

  const pack = {
    id: 'x',
    label: 'X',
    hosts: ['*://*.x.com/*'],
    pages,
    groups,
    features,
    handlers: H,
    modes,
    customBaseMode: 'light',
    // No navEvents: X's router fires nothing public; core/main.js's href-poll covers it.
  };

  // See packs/youtube.js's export for why both `pack` and `packs` are set.
  globalThis.QS = Object.assign(globalThis.QS || {}, {
    pack,
    packs: { ...(globalThis.QS && globalThis.QS.packs), [pack.id]: pack },
  });
})();
