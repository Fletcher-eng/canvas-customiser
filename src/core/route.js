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

  CO.route = { detect, isCanvasDocument, layout };
})();
