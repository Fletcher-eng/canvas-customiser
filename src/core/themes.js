/*
 * themes.js: turns a theme into one stylesheet. The output format is fixed on
 * purpose: the content script compares it with the cached copy as a string,
 * so the same theme must always give the same text.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // Bump when the generated CSS changes shape, so old caches are ignored.
  const BUILD_VERSION = 2;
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

  function presetFor(settings) {
    const name = settings && settings.appearance && settings.appearance.preset;
    const presets = CO.darkPresets || {};
    return (CO.darkPresets && CO.darkPresets.NAMES.includes(name) && presets[name]) || presets.dark || CO.tokens.DEFAULTS;
  }

  // Dark mode always has a full palette: the preset fills every role the
  // student left empty, so no light Canvas default can show through.
  function effectiveColours(settings, dark) {
    const theme = (settings && settings.theme) || {};
    const out = {};
    if (dark) {
      const preset = presetFor(settings);
      const own = theme.darkColours || {};
      for (const role of CO.tokens.ROLES) out[role] = CO.colour.normalise(own[role]) || preset[role];
    } else {
      const own = theme.colours || {};
      for (const role of CO.tokens.ROLES) out[role] = CO.colour.normalise(own[role]) || null;
    }
    return out;
  }

  // These act on marks the runtime pass and the frame code leave, so a hard
  // coded white box or a tool frame can follow the palette.
  const REMAP_RULES = [
    '[data-co-s="surface"]{background-color:var(--co-surface) !important}',
    '[data-co-s="raised"]{background-color:var(--co-surface-raised) !important}',
    '[data-co-t="text"]{color:var(--co-text) !important}',
    '[data-co-t="muted"]{color:var(--co-text-muted) !important}',
    '[data-co-t="link"]{color:var(--co-link) !important}',
    '[data-co-b="border"]{border-color:var(--co-border) !important}',
  ];
  const TOOL_RULE = 'iframe[data-co-tool="1"]{filter:invert(1) hue-rotate(180deg) !important}';

  function cssFor(settings, selectors, ctx) {
    if (!settings || settings.enabled === false) return "";
    if (!(ctx && ctx.dark)) return buildCss(settings.theme, selectors);
    const appearance = settings.appearance || {};
    // Brand seeding is off in dark mode: school colours are picked for white.
    const theme = { useBrandSeed: false, colours: effectiveColours(settings, true) };
    const lines = [buildCss(theme, selectors), "html{color-scheme:dark}"];
    if (appearance.remap !== false) lines.push(...REMAP_RULES);
    if (appearance.darkenTools !== false) lines.push(TOOL_RULE);
    return lines.join("\n");
  }

  CO.themes = { BUILD_VERSION, paintedRoles, buildCss, cssFor, effectiveColours };
})();
