/**
 * EVERYWHERE — the popup's "Sponsored" and "Ads" switches, on every site
 * (D22). Not a pack and not core: it has no site, no modes and no registry,
 * and it is the one place in the extension that hides things on pages no
 * pack has heard of. Registered for <all_urls> by background/pack-scripts.js
 * only while the user has granted that and switched one of the two on.
 *
 * ── How "is this sponsored?" is decided ─────────────────────────────────────
 * The same way the filter lists' procedural rules do it on a single site
 * (`li:has-text(Promoted)`, then `:upward(n)` to the card): find a SHORT text
 * leaf whose entire text is a sponsorship label ("Sponsored", "Promoted",
 * "Promoted by Acme", "Ad", "Paid partnership" …), then climb to the card it
 * labels and stamp it with data-qs-sponsored. CSS does the hiding (rule 2),
 * so a framework re-render that keeps the node keeps it hidden.
 *
 * The climb stops at the first ancestor that looks like ONE item of a list:
 * an article/listitem, or a box of real size sitting among same-tag siblings.
 * It refuses anything page-sized, so a stray label can at worst fail to hide
 * a card, never blank a page.
 *
 * uBO refuses *generic* procedural filters because matching text everywhere
 * is expensive. This keeps it bounded: one full pass at load, then only the
 * subtrees a MutationObserver reports as added or changed, throttled. That is
 * the documented exception to "never observe the whole document" (D22).
 *
 * ── What it cannot do ────────────────────────────────────────────────────────
 * - Labels inside closed/open shadow roots (some web components) are invisible
 *   to it; per-site packs cover those with tag selectors instead.
 * - Labels split across nodes or drawn as images (Facebook's anti-blocker
 *   trick) don't read as text. Not attempted.
 */
(function () {
  if (globalThis.__qsEverywhere) return; // injected twice: registration + a fresh-grant executeScript
  globalThis.__qsEverywhere = true;

  const STYLE_ID = 'qs-everywhere-style';
  const ATTR = 'data-qs-sponsored';

  // Whole-text matches only. Localised forms are the ones the big sites
  // actually ship; "Ad"/"Ads" are deliberately case-sensitive so "AD" initials
  // or an "ads" word inside prose don't count.
  const LABEL_RE = new RegExp(
    '^(?:' +
      'Sponsored|Promoted|Advertisement|Ad|Ads|Paid partnership|Paid promotion|Sponsored [Rr]esults?|' +
      'Sponsored (?:by|·|•) .{1,60}|Promoted (?:by|·|•) .{1,60}|Ad (?:·|•) .{1,60}|' +
      'Gesponsert|Anzeige|Sponsorisé|Sponsorisée|Patrocinado|Publicidad|Sponsorizzato|' +
      'Gesponsord|Sponsrad|Sponsoroitu|Sponsorowane|Реклама|広告|광고|广告|贊助|スポンサー' +
    ')$'
  );

  // Generic ad-slot markup — from EasyList's general element-hiding section,
  // restricted to rules that name ad tech explicitly (GPT/AdSense/Taboola/
  // Outbrain/AMP ads), never broad class words like `.ad` or `.banner` that
  // real sites use for their own content.
  const AD_SLOTS = [
    'ins.adsbygoogle',
    '.adsbygoogle',
    '[id^="google_ads_iframe"]',
    '[id^="div-gpt-ad"]',
    '[data-google-query-id]',
    'iframe[src*="doubleclick.net"]',
    'iframe[src*="googlesyndication.com"]',
    'iframe[id^="google_ads_"]',
    'amp-ad',
    'amp-embed[type="taboola"]',
    '[id^="taboola-"]',
    '.trc_related_container',
    '.OUTBRAIN',
    '[data-widget-id][data-src*="outbrain"]',
    '[aria-label="Advertisement"]',
    '[data-ad-slot]',
    '[data-ad-unit]',
  ];

  // Where a card can sit, and how big a "card" may plausibly be.
  const ITEM_SEL = 'article, li, [role="article"], [role="listitem"], [data-virtualized-item]';
  const MIN_H = 48;
  const MIN_W = 120;
  // A label inside these is chrome (a nav link called "Ads", a footer
  // "Advertisement" policy link), never a card label.
  const SKIP_SEL = 'nav, header, footer, [role="navigation"], [role="banner"], [role="contentinfo"], input, textarea, select, [contenteditable="true"], script, style, noscript';

  let settings = { master: true, sponsored: false, ads: false, peekUntil: 0 };
  let observer = null;
  let pending = new Set();
  let timer = null;

  // ── geometry ─────────────────────────────────────────────────────────────

  /**
   * Size of `el`, looking through display:contents wrappers, which have no
   * box of their own. LinkedIn nests two of them around every feed post
   * (verified live 2026-11), so this recurses rather than peeking one level.
   */
  function box(el, depth = 0) {
    const r = el.getBoundingClientRect();
    if (r.width || r.height || depth > 4 || getComputedStyle(el).display !== 'contents') return r;
    let w = 0, h = 0;
    for (const c of el.children) {
      const cr = box(c, depth + 1);
      w = Math.max(w, cr.width);
      h += cr.height;
    }
    return { width: w, height: h };
  }

  /**
   * A page region, not a card: more than two screens tall, or full-width and
   * taller than a screen. The climb in cardFor() stops here, so a label that
   * sits in a column header (Google's "Sponsored Results") can never hide
   * the column of organic results around it.
   */
  function tooBig(el) {
    const r = box(el);
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    return r.height > vh * 2 || (r.width >= vw * 0.95 && r.height >= vh);
  }

  /**
   * How much `node` looks like one entry of a list: how many same-tag
   * siblings it has (capped), plus a bonus for markup that says "item".
   * 0 when it is too small to be a card at all.
   */
  function itemScore(node) {
    const parent = node.parentElement;
    if (!parent) return 0;
    const r = box(node);
    if (r.height < MIN_H || r.width < MIN_W) return 0;
    let same = 0;
    for (const sib of parent.children) {
      if (sib !== node && sib.tagName === node.tagName) same += 1;
      if (same >= 40) break;
    }
    return same + (node.matches(ITEM_SEL) ? 2 : 0);
  }

  /**
   * The card a label labels, or null when nothing card-like is above it.
   *
   * Not the FIRST list-like ancestor: verified live on LinkedIn (2026-11)
   * that a post's header row ("Acme · 600k followers · Promoted") already
   * sits among a few same-tag siblings and got picked, hiding the header and
   * leaving the post. A feed's entries sit among MANY same-tag siblings, so
   * climb the whole way (until page-sized) and keep the best-scoring one;
   * ties go to the outer node.
   */
  function cardFor(labelEl) {
    let best = null;
    let bestScore = 2; // at least two same-kind neighbours to count as a list
    let node = labelEl.parentElement;
    for (let depth = 0; depth < 30 && node; depth += 1) {
      const parent = node.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      if (tooBig(node)) break;
      const score = itemScore(node);
      if (score >= bestScore) {
        best = node;
        bestScore = score;
      }
      node = parent;
    }
    return best;
  }

  // ── detection ────────────────────────────────────────────────────────────

  function isLabel(el) {
    if (!el || el.closest(SKIP_SEL)) return false;
    const t = (el.textContent || '').trim();
    return t.length > 0 && t.length <= 72 && LABEL_RE.test(t);
  }

  function consider(el) {
    if (!isLabel(el) || el.closest(`[${ATTR}]`)) return;
    const card = cardFor(el);
    if (card) card.setAttribute(ATTR, '');
  }

  /** Every label candidate under `root`: text leaves plus aria-labelled badges. */
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const v = n.nodeValue;
      if (!v || v.length > 80) continue;
      const t = v.trim();
      if (t.length && t.length <= 72 && LABEL_RE.test(t)) consider(n.parentElement);
    }
    // An aria-label names the element it sits on, so a labelled region of
    // real size IS the sponsored block (Google: div#tads[aria-label="Ads"],
    // verified live 2026-11); a small labelled badge labels its card.
    const labelled = [root, ...root.querySelectorAll('[aria-label]')];
    for (const el of labelled) {
      const a = (el.getAttribute('aria-label') || '').trim();
      if (!a || a.length > 72 || !LABEL_RE.test(a) || el.closest(SKIP_SEL) || el.closest(`[${ATTR}]`)) continue;
      const r = box(el);
      const card = r.height >= MIN_H && r.width >= MIN_W && !tooBig(el) ? el : cardFor(el);
      if (card) card.setAttribute(ATTR, '');
    }
  }

  function flush() {
    timer = null;
    const roots = [...pending];
    pending = new Set();
    for (const r of roots) {
      if (r.isConnected) {
        try { scan(r); } catch (e) { console.warn('[QuietSurf] everywhere scan', e); }
      }
    }
  }

  function startDetection() {
    if (observer) return;
    const begin = () => {
      scan(document.body);
      observer = new MutationObserver((records) => {
        for (const rec of records) {
          if (rec.type === 'characterData') {
            if (rec.target.parentElement) pending.add(rec.target.parentElement);
          } else {
            for (const n of rec.addedNodes) {
              if (n.nodeType === 1) pending.add(n);
              else if (n.nodeType === 3 && n.parentElement) pending.add(n.parentElement);
            }
          }
        }
        if (pending.size && !timer) timer = setTimeout(flush, 300);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) begin();
    else document.addEventListener('DOMContentLoaded', begin, { once: true });
  }

  function stopDetection() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = null;
    pending = new Set();
    for (const el of document.querySelectorAll(`[${ATTR}]`)) el.removeAttribute(ATTR);
  }

  // ── styles ───────────────────────────────────────────────────────────────

  function applyCss(sponsored, ads) {
    const out = [];
    if (sponsored) out.push(`[${ATTR}] { display: none !important; }`);
    if (ads) out.push(`${AD_SLOTS.join(',\n')} { display: none !important; }`);
    const css = out.join('\n\n');
    let el = document.getElementById(STYLE_ID);
    if (!css) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }

  function apply() {
    const live = settings.master && !(settings.peekUntil > Date.now());
    const sponsored = live && settings.sponsored;
    const ads = live && settings.ads;
    applyCss(sponsored, ads);
    if (sponsored) startDetection();
    else stopDetection();
  }

  // ── settings ─────────────────────────────────────────────────────────────

  const area = () => chrome.storage.sync || chrome.storage.local;

  async function load() {
    const got = (await area().get(['masterEnabled', 'global', 'peekUntil'])) || {};
    const g = got.global || {};
    settings = {
      master: got.masterEnabled !== false,
      sponsored: !!g.sponsored,
      ads: !!g.ads,
      peekUntil: got.peekUntil || 0,
    };
    apply();
  }

  load();
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.global || changes.masterEnabled || changes.peekUntil) load();
  });
  // Peek ends by itself; re-apply when it lapses (same idea as core/main.js).
  setInterval(() => {
    if (settings.peekUntil && settings.peekUntil <= Date.now()) {
      settings.peekUntil = 0;
      apply();
    }
  }, 5000);

  globalThis.QS = Object.assign(globalThis.QS || {}, {
    everywhere: { LABEL_RE, AD_SLOTS, cardFor, scan, isLabel },
  });
})();
