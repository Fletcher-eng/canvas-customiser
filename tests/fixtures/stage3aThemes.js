/*
 * A frozen copy of src/core/themes.js as it was at the end of Stage 3A, kept
 * so the tests can prove a default look changes nothing.
 *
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

  // The readability rules every palette is held to, foreground first. The
  // presets are tested against these, and the options page reports on them.
  const CONTRAST_RULES = Object.freeze([
    ["text", "bg", 7], ["text", "surface", 7], ["textMuted", "bg", 4.5], ["textMuted", "surface", 4.5],
    ["link", "surface", 4.5], ["onAccent", "accent", 4.5], ["onNav", "nav", 4.5], ["onButton", "button", 4.5],
    ["accent", "surface", 3],
  ].map((r) => Object.freeze(r)));

  function contrastReport(palette) {
    const out = [];
    for (const [fg, bg, min] of CONTRAST_RULES) {
      const ratio = CO.colour.contrast(palette[fg], palette[bg]);
      // NaN, from a colour that cannot be read, fails as well.
      if (!(ratio >= min)) out.push({ fg, bg, ratio, min });
    }
    return out;
  }

  // The light palette as the student sees it in settings: their own colours
  // over the plain defaults, since school colours are only known on Canvas.
  function lightPalette(settings) {
    const own = effectiveColours(settings, false);
    const out = {};
    for (const role of CO.tokens.ROLES) out[role] = own[role] || CO.tokens.DEFAULTS[role];
    return out;
  }

  CO.themes = { BUILD_VERSION, CONTRAST_RULES, paintedRoles, buildCss, cssFor, effectiveColours, contrastReport, lightPalette };
})();
