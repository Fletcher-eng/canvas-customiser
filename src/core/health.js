/*
 * health.js: checks that the Canvas elements each feature needs are really on
 * the page. A feature whose elements are missing is reported, not run, so a
 * Canvas redesign shows up as a clear message instead of a broken page.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  function applies(feature, ctx) {
    const pages = feature.pages || [];
    if (!pages.includes("*") && !pages.includes(ctx.routeId)) return false;
    return feature.layout === "any" || feature.layout === ctx.layoutId;
  }

  function evaluate(selectors, ctx, exists) {
    const features = {};
    for (const [id, feature] of Object.entries(selectors.features || {})) {
      if (!applies(feature, ctx)) {
        features[id] = { state: "notApplicable", missing: [] };
        continue;
      }
      const missing = [];
      for (const key of feature.needs || []) {
        const el = selectors.elements[key];
        const css = el && el.css;
        if (typeof css !== "string" || !exists(css)) missing.push(key);
      }
      features[id] = { state: missing.length ? "unsupported" : "ok", missing };
    }
    return { routeId: ctx.routeId, layoutId: ctx.layoutId, features };
  }

  function anyUnsupported(h) {
    return Object.values(h.features).some((f) => f.state === "unsupported");
  }

  // Canvas mounts React areas late, so a missing element is checked again a
  // few times before it is reported.
  async function run(selectors, ctx, doc, opts = {}) {
    const delays = opts.delays || [0, 2000, 6000];
    const timers = opts.timers || globalThis;
    const exists = (css) => {
      try {
        return doc.querySelector(css) !== null;
      } catch (_) {
        return false;
      }
    };
    let waited = 0;
    let result = null;
    for (const at of delays) {
      const wait = at - waited;
      if (wait > 0) await new Promise((resolve) => timers.setTimeout(resolve, wait));
      waited = Math.max(waited, at);
      result = evaluate(selectors, ctx, exists);
      if (!anyUnsupported(result)) return result;
    }
    return result;
  }

  CO.health = { evaluate, run };
})();
