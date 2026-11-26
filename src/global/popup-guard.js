/**
 * POP-UP GUARD — the popup's "Pop-ups" switch (D22). Runs in the page's MAIN
 * world, in every frame, because the thing it guards is the page's own
 * `window.open`. Registered only while the switch is on (a MAIN-world script
 * cannot read chrome.storage), so there is no settings code here at all.
 *
 * Chrome already blocks window.open() with no user gesture. What gets through
 * is the pop-under: a page-wide click listener that opens an ad window on
 * your FIRST click anywhere — on the video, on blank space, on the article
 * text — riding that click's gesture. So the rule here is about what was
 * clicked, not whether something was:
 *
 *   a cross-origin (or blank) window.open is allowed only if the click that
 *   caused it landed on something meant to open things — a link, a button,
 *   a form control. A click on plain content that opens a foreign window is
 *   a pop-under, and is refused (window.open returns null, exactly like
 *   Chrome's own blocker, so well-behaved callers already handle it).
 *
 * Plus one overlay trick: an invisible full-page <a target=_blank> laid over
 * the content so the "click anywhere" is a real link click. A cross-origin
 * new-tab link covering most of the viewport is refused too.
 *
 * Known ad/pop-under networks are additionally blocked at the network layer
 * by the "Ads" switch's ruleset, which catches the ones that slip past this.
 */
(function () {
  if (window.__qsPopupGuard) return;
  Object.defineProperty(window, '__qsPopupGuard', { value: true });

  const INTERACTIVE =
    'a[href], button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [onclick]';
  const GESTURE_MS = 1000;

  let lastTarget = null;
  let lastAt = 0;
  const note = (e) => { lastTarget = e.target; lastAt = Date.now(); };
  window.addEventListener('pointerdown', note, true);
  window.addEventListener('click', note, true);
  window.addEventListener('keydown', note, true);

  function foreign(url) {
    try {
      const u = new URL(url || 'about:blank', location.href);
      if (u.href === 'about:blank' || u.protocol === 'javascript:') return true;
      return u.origin !== location.origin;
    } catch {
      return true;
    }
  }

  function clickedControl() {
    if (Date.now() - lastAt > GESTURE_MS) return false;
    const t = lastTarget && lastTarget.nodeType === 1 ? lastTarget : lastTarget && lastTarget.parentElement;
    return !!(t && t.closest && t.closest(INTERACTIVE));
  }

  function log(url) {
    console.info('[QuietSurf] blocked a pop-up to', String(url || 'about:blank').slice(0, 120));
  }

  const realOpen = window.open;
  const guardedOpen = function open(url, ...rest) {
    if (foreign(url) && !clickedControl()) {
      log(url);
      return null;
    }
    return realOpen.call(this, url, ...rest);
  };
  // Look native to the page's own feature checks.
  guardedOpen.toString = () => 'function open() { [native code] }';
  window.open = guardedOpen;

  window.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[target="_blank"], a[target="_new"]');
    if (!a || !foreign(a.href)) return;
    const r = a.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    if (r.width * r.height >= vw * vh * 0.6) {
      e.preventDefault();
      e.stopImmediatePropagation();
      log(a.href);
    }
  }, true);
})();
