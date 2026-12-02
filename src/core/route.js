/*
 * route.js: which Canvas page this is, and which dashboard layout. Pages are
 * matched on the path only, so the decision can be made before any storage
 * read, which matters for quiz pages that must stay untouched.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const compiled = new Map();
  function regexFor(test) {
    if (!compiled.has(test)) compiled.set(test, new RegExp(test));
    return compiled.get(test);
  }

  function detect(pathname, routes) {
    const path = typeof pathname === "string" ? pathname : "";
    for (const r of routes || []) {
      if (regexFor(r.test).test(path)) return { id: r.id, neverTouch: r.neverTouch === true };
    }
    return { id: "unknown", neverTouch: false };
  }

  function has(doc, selectors, key) {
    const el = selectors.elements[key];
    if (!el || typeof el.css !== "string") return false;
    try {
      return doc.querySelector(el.css) !== null;
    } catch (_) {
      return false;
    }
  }

  function isCanvasDocument(doc, selectors) {
    return has(doc, selectors, "app") && has(doc, selectors, "globalNav");
  }

  // The selector file keeps the old layout under the name classic, while the
  // rest of the code calls it cards, after what it shows.
  const LAYOUT_IDS = [["learner", "learner"], ["classic", "cards"]];

  function layout(doc, selectors) {
    for (const [key, id] of LAYOUT_IDS) {
      const l = selectors.layouts[key];
      if (l && l.detect && has(doc, selectors, l.detect)) return id;
    }
    return "unknown";
  }

  // Canvas changes pages with history.pushState in places, which reloads no
  // script. The navigation event is quick where it exists; the poll is the
  // fallback, and skips hidden tabs so they cost nothing.
  function createWatcher({ win, doc, onChange, interval = 1000 }) {
    let last = win.location.pathname;
    function check() {
      const now = win.location.pathname;
      if (now === last) return;
      const from = last;
      last = now;
      try {
        onChange(now, from);
      } catch (err) {
        try {
          console.debug("[Easel] route change stopped:", err && err.message);
        } catch (_) {
          // console can be replaced by the page.
        }
      }
    }
    const nav = win.navigation;
    const onNav = () => check();
    if (nav && typeof nav.addEventListener === "function") nav.addEventListener("currententrychange", onNav);
    const timer = win.setInterval(() => {
      if (!doc.hidden) check();
    }, interval);
    return {
      check,
      stop() {
        win.clearInterval(timer);
        if (nav && typeof nav.removeEventListener === "function") nav.removeEventListener("currententrychange", onNav);
      },
    };
  }

  CO.route = { detect, isCanvasDocument, layout, createWatcher };
})();
