/*
 * themes.js: turns a theme into one stylesheet. The output format is fixed on
 * purpose: the content script compares it with the cached copy as a string,
 * so the same theme must always give the same text.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // Bump when the generated CSS changes shape, so old caches are ignored.
  const BUILD_VERSION = 1;
  const SAFE_SELECTOR = /^[^{};<>\\]+$/;
  const SAFE_PROP = /^[a-z-]+$/;

  function targetsFor(rule, selectors) {
    const out = [];
    for (const key of rule.targets || []) {
      const el = selectors.elements && selectors.elements[key];
      const css = el && el.css;
      if (typeof css === "string" && SAFE_SELECTOR.test(css)) out.push(css);
    }
    return out;
  }

  function paintedRoles(selectors) {
    const roles = [];
    for (const role of CO.tokens.ROLES) {
      const has = (selectors.paint || []).some((p) => p.role === role && targetsFor(p, selectors).length > 0);
      if (has) roles.push(role);
    }
    return roles;
  }

  function buildCss(theme, selectors) {
    const t = theme || {};
    const colours = t.colours || {};
    const resolved = CO.tokens.resolve(colours, t.useBrandSeed !== false, selectors.brandVars);
    const vars = CO.tokens.ROLES.map((r) => CO.tokens.cssVar(r) + ":" + resolved[r] + ";").join("");
    const lines = [":root{" + vars + "}"];
    for (const rule of selectors.paint || []) {
      // Re normalising here means a bad value that slipped past validation
      // still cannot reach the page.
      if (!CO.colour.normalise(colours[rule.role])) continue;
      const targets = targetsFor(rule, selectors);
      const props = (rule.props || []).filter((p) => SAFE_PROP.test(p));
      if (targets.length === 0 || props.length === 0) continue;
      const v = "var(" + CO.tokens.cssVar(rule.role) + ")";
      lines.push(targets.join(",") + "{" + props.map((p) => p + ":" + v + " !important").join(";") + "}");
    }
    return lines.join("\n");
  }

  function cssFor(settings, selectors) {
    if (!settings || settings.enabled === false) return "";
    return buildCss(settings.theme, selectors);
  }

  CO.themes = { BUILD_VERSION, paintedRoles, buildCss, cssFor };
})();
