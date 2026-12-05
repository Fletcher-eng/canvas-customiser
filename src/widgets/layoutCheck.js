/*
 * layoutCheck.js: the widgets check their own layout on the real page.
 * Canvas's new dashboard markup has never been seen, so after the band and
 * rail are placed (and again on resize, route change, a resize of the
 * content area or late content) this measures whether our widgets cover
 * the first piece of Canvas content, whether anything of ours runs past
 * the window, and whether the spacer really moved the content down.
 *
 * It fixes what it can, in small bounded steps: more room (at most three
 * times), then the padding spacer, then a top margin on the content area
 * (which also moves a heading Canvas positioned inside it), then overlay
 * mode with no push. It never
 * hides, moves or restyles Canvas content beyond the one spacer rule, never
 * loops (each page gets a fixed number of steps, checks are spaced out and
 * paused in a hidden tab) and writes what it measured for the popup.
 * The report holds selector names and numbers only, never page text.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.layoutCheck) return;

  const MAX_CORRECTIONS = 3;
  const MAX_EXTRA = 400;
  // At most this many checks a minute; a busy page waits for the next.
  const MAX_CHECKS = 30;
  const WAIT = 250;

  // The next step from what was measured. Pure, so the rules have unit
  // tests: state is { mode, extra, extraRail, corrections }, m is what the
  // page looks like now. Returns the new state and a verdict word.
  function decide(state, m) {
    const s = { ...state };
    if (!m.anchor) return { state: s, verdict: "noAnchor", act: false };
    if (!m.wanted) return { state: s, verdict: "overlayChosen", act: false };
    if (s.mode === "overlay") return { state: s, verdict: "overlay", act: false };
    const band = Math.max(0, m.bandOverlap || 0);
    const rail = Math.max(0, m.railOverlap || 0);
    if (band <= 1 && rail <= 1) return { state: s, verdict: s.corrections || s.mode !== "auto" ? "adjusted" : "fit", act: false };
    // The spacer is there but the content did not move: a page rule wins
    // over it, so more room would not help. Try the next kind of spacer.
    const stuck = band > 1 && m.bandHeight > 0 && (m.moved === null || m.moved < m.bandHeight / 2);
    if (!stuck && s.corrections < MAX_CORRECTIONS) {
      s.corrections += 1;
      if (band > 1) s.extra = Math.min(MAX_EXTRA, s.extra + Math.ceil(band) + 4);
      if (rail > 1) s.extraRail = Math.min(MAX_EXTRA, s.extraRail + Math.ceil(rail) + 4);
      return { state: s, verdict: "adjusted", act: true };
    }
    // The next kind of spacer, each starting again from no extra room.
    const next = { auto: "padding", padding: "margin" }[s.mode];
    if (next) {
      s.mode = next;
      s.extra = 0;
      return { state: s, verdict: "adjusted", act: true };
    }
    s.mode = "overlay";
    return { state: s, verdict: "overlay", act: true };
  }

  function visible(el, win) {
    if (!el || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = win.getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }

  // The first piece of Canvas content that takes up room: the anchor's
  // first visible child, looking one level down into a wrapper with no
  // height of its own.
  function firstBlock(anchor, win) {
    for (const child of anchor.children) {
      if (!visible(child, win)) continue;
      return child;
    }
    return null;
  }

  // How far a and b overlap on both axes, as the smaller of the two, so a
  // touch at the edge is 0.
  function overlap(a, b) {
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return x > 0 && y > 0 ? Math.round(y) : 0;
  }

  function create(h) {
    const { doc, win, band, rail, fix } = h;
    let state = { mode: "auto", extra: 0, extraRail: 0, corrections: 0 };
    let timer = null;
    let checks = 0;
    let since = Date.now();
    let last = "";
    let mo = null;
    let watched = null;

    function measure() {
      const at = h.anchor();
      const out = { anchor: Boolean(at), wanted: h.wanted(), key: h.anchorKey() || "none", bandOverlap: 0, railOverlap: 0, moved: null, bandHeight: 0, overflow: 0 };
      const vw = doc.documentElement.clientWidth || win.innerWidth;
      const b = band.getBoundingClientRect();
      out.bandTop = Math.round(b.top + (win.scrollY || 0));
      out.bandHeight = Math.round(b.height);
      const r = h.railOn() && !rail.hidden ? rail.getBoundingClientRect() : null;
      out.railWidth = r ? Math.round(r.width) : 0;
      out.overflow = Math.max(0, Math.round(Math.max(b.right, r ? r.right : 0) - vw));
      // Hiding Canvas's To Do: say whether its list was there to hide.
      const t = h.canvasTodo ? h.canvasTodo() : "off";
      let found = false;
      try {
        found = t === "on" && Boolean(doc.querySelector(CO.selectors.elements.canvasTodo.css.replace(/html\[data-co-todo\] /g, "")));
      } catch (_) {
        found = false;
      }
      out.canvasTodo = t === "on" ? (found ? "hidden" : "notFound") : t;
      if (!at || !at.el) return out;
      const first = firstBlock(at.el, win);
      if (!first) return out;
      const f = first.getBoundingClientRect();
      if (out.bandHeight > 0) out.bandOverlap = overlap(b, f);
      if (r && r.height > 0) {
        // The rail sits beside the content: any width shared is overlap.
        const x = Math.min(r.right, f.right) - Math.max(r.left, f.left);
        const y = Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top);
        out.railOverlap = x > 0 && y > 0 ? Math.round(x) : 0;
      }
      // How far the first block sits below the top of the content box
      // when the spacer is in, so a spacer that does nothing shows up.
      if (h.pushing() && out.bandHeight > 0) out.moved = Math.round(f.top - (at.top - (win.scrollY || 0)));
      return out;
    }

    function report(m, verdict) {
      const out = {
        ts: Date.now(),
        route: String(h.route() || "unknown"),
        anchor: m.key,
        verdict,
        spacer: !m.wanted ? "off" : state.mode === "overlay" || state.mode === "margin" ? state.mode : state.mode === "padding" || (h.anchor() && !h.anchor().block) ? "padding" : "spacer",
        bandTop: m.bandTop, bandHeight: m.bandHeight,
        railWidth: m.railWidth, railSide: h.railSide(),
        corrections: state.corrections,
        overlap: Math.max(m.bandOverlap, m.railOverlap),
        overflow: m.overflow,
        canvasTodo: m.canvasTodo,
      };
      const sig = JSON.stringify({ ...out, ts: 0 });
      if (sig === last) return;
      last = sig;
      W.lastLayout = out;
      try {
        const p = CO.ext && CO.ext.storage && CO.ext.storage.local.set({ [CO.KEYS.layoutCheck]: out });
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {
        // A report that cannot be saved costs only the popup line.
      }
    }

    function run() {
      timer = null;
      if (doc.hidden || checks >= MAX_CHECKS) return;
      checks += 1;
      watch();
      const m = measure();
      const d = decide(state, m);
      state = d.state;
      fix.mode = state.mode;
      fix.extra = state.extra;
      fix.extraRail = state.extraRail;
      report(m, d.verdict);
      // A fix changes the spacer, so the page is laid out again and
      // checked once more after it settles.
      if (d.act) h.relayout();
    }

    function soon() {
      if (Date.now() - since > 60000) {
        since = Date.now();
        checks = 0;
      }
      if (timer !== null || checks >= MAX_CHECKS) return;
      timer = win.setTimeout(CO.guard(run, "layout check"), WAIT);
    }

    // Late content: a debounced watch on the anchor's children, so Canvas
    // mounting its dashboard after us is measured again.
    function watch() {
      const at = h.anchor();
      const el = at && at.el;
      if (el === watched || typeof win.MutationObserver !== "function") return;
      if (mo) mo.disconnect();
      watched = el;
      if (!el) return;
      mo = new win.MutationObserver(() => soon());
      mo.observe(el, { childList: true });
    }

    function onVisible() {
      if (!doc.hidden) soon();
    }
    doc.addEventListener("visibilitychange", onVisible);

    return {
      soon,
      // A new page: start again from the plain spacer.
      reset() {
        state = { mode: "auto", extra: 0, extraRail: 0, corrections: 0 };
        Object.assign(fix, { mode: "auto", extra: 0, extraRail: 0 });
        checks = 0;
        last = "";
      },
      stop() {
        if (timer !== null) win.clearTimeout(timer);
        timer = null;
        if (mo) mo.disconnect();
        mo = null;
        watched = null;
        doc.removeEventListener("visibilitychange", onVisible);
      },
      get state() { return state; },
      measure,
    };
  }

  W.layoutCheck = { create, decide, overlap };
})();
