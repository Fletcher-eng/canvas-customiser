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
      if (typeof css === "string" && el.status !== "missing" && SAFE_SELECTOR.test(css)) out.push(css);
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

  // The school's logo is drawn for its own menu colour, so by default dark
  // mode leaves these roles to Canvas and the school's brand.
  const SCHOOL_ROLES = ["nav", "onNav", "button", "onButton"];

  function keepsSchool(settings) {
    return !(settings && settings.appearance && settings.appearance.keepSchoolColours === false);
  }

  // Dark mode fills every role the student left empty from the preset, so no
  // light Canvas default can show through. The school roles are the one
  // exception (null, unpainted), unless the student picked their own.
  function effectiveColours(settings, dark) {
    const theme = (settings && settings.theme) || {};
    const out = {};
    if (dark) {
      const preset = presetFor(settings);
      const own = theme.darkColours || {};
      const keep = keepsSchool(settings);
      for (const role of CO.tokens.ROLES) out[role] = CO.colour.normalise(own[role]) || (keep && SCHOOL_ROLES.includes(role) ? null : preset[role]);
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

  function cssList(keys, selectors) {
    return targetsFor({ targets: keys || [] }, selectors).join(",");
  }

  // The widget layer lives in its own shadow root; resetting the variable on
  // its host makes the title bars fall back to their plain colour.
  const WIDGET_HOST = "#coWidgetsHost";
  const LOOK_ON = 'html[data-co-look="1"]';

  function num(n) {
    return String(Math.round(n * 100) / 100);
  }

  // Only switched on parts add anything, so a default look leaves the
  // stylesheet exactly as it was before Stage 3B.
  function lookCss(settings, selectors) {
    const look = settings.look;
    const map = selectors.look;
    if (!look || !map) return [];
    const lines = [];
    const gradient = CO.gradient ? CO.gradient.css(look.gradient) : "";
    const nav = cssList(map.gradientTargets, selectors);
    if (gradient && nav) {
      const g = CO.gradient.validate(look.gradient).value;
      lines.push(":root{--co-gradient:" + gradient + ";--co-gradient-text:var(--co-on-nav)}");
      lines.push(nav + "{background-image:var(--co-gradient) !important}");
      if (g.target !== "navAndWidgets") lines.push(WIDGET_HOST + "{--co-gradient:initial;--co-gradient-text:initial}");
      if (g.speed > 0) {
        lines.push("@media (prefers-reduced-motion: no-preference){" + nav + "{background-size:300% 300% !important;animation:coGradient "
          + num(60 / g.speed) + "s ease infinite !important}@keyframes coGradient{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}}");
      }
    }
    const font = look.font || {};
    const fontTargets = cssList(map.fontTargets, selectors);
    const props = [];
    if (font.family && CO.schema && CO.schema.validFamily(font.family)) props.push('font-family:"' + font.family + '",sans-serif !important');
    if (typeof font.weight === "number" && font.weight >= 300 && font.weight <= 800) props.push("font-weight:" + num(font.weight) + " !important");
    if (typeof font.lineHeight === "number" && font.lineHeight >= 1.2 && font.lineHeight <= 2) props.push("line-height:" + num(font.lineHeight) + " !important");
    if (props.length && fontTargets) lines.push(fontTargets + "{" + props.join(";") + "}");
    const zoom = cssList([map.zoomTarget], selectors);
    if (zoom && typeof font.size === "number" && font.size !== 100 && font.size >= 80 && font.size <= 140) {
      lines.push(zoom + "{zoom:" + num(font.size / 100) + "}");
    }
    const bg = look.background || {};
    if (bg.enabled === true) {
      const clear = targetsFor({ targets: map.clearTargets }, selectors).map((t) => LOOK_ON + " " + t);
      lines.push(LOOK_ON + "{background:transparent !important}");
      if (clear.length) lines.push(clear.join(",") + "{background-color:transparent !important;background-image:none !important}");
      const veil = targetsFor({ targets: map.veilTargets }, selectors).map((t) => LOOK_ON + " " + t);
      if (veil.length) lines.push(veil.join(",") + "{background-color:color-mix(in srgb, var(--co-surface) 88%, transparent) !important}");
    }
    return lines;
  }

  const SAFE_DECLS = /^[^{}<>\\]+$/;
  const SAFE_MEDIA = /^\([a-z-]+:\s*\d{1,5}px\)$/;

  function layoutRulesOn(settings, selectors) {
    const layout = settings && settings.layout;
    if (!layout || typeof layout !== "object") return [];
    return (selectors.layoutRules || []).filter((r) => r && layout[r.flag] === true);
  }

  // Only switched on flags add anything, so with every switch off the
  // stylesheet is exactly the Stage 4 one.
  function layoutCss(settings, selectors) {
    const lines = [];
    for (const rule of layoutRulesOn(settings, selectors)) {
      const targets = targetsFor(rule, selectors);
      if (targets.length !== (rule.targets || []).length || typeof rule.css !== "string" || !SAFE_DECLS.test(rule.css)) continue;
      const body = targets.join(",") + "{" + rule.css + "}";
      if (rule.media === undefined) lines.push(body);
      else if (typeof rule.media === "string" && SAFE_MEDIA.test(rule.media)) lines.push("@media " + rule.media + "{" + body + "}");
    }
    return lines;
  }

  // The names written to data-co-layout: switched on flags that have rules.
  function layoutFlags(settings, selectors) {
    const out = [];
    for (const rule of layoutRulesOn(settings, selectors || CO.selectors)) if (!out.includes(rule.flag)) out.push(rule.flag);
    return out;
  }

  // The radius is rebuilt from a clamped whole number, so nothing stored
  // can add text to the rule.
  function blurPx(n) {
    return typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(14, Math.max(2, n))) : 6;
  }

  function privacyCss(settings, selectors) {
    const p = settings && settings.privacy;
    const map = selectors.privacy;
    if (!p || p.enabled !== true || !map) return [];
    const px = blurPx(p.blurAmount) + "px";
    const decl = "{filter:blur(" + px + ") !important;user-select:none !important}";
    const lines = [];
    const names = p.blurNames === true ? cssList(map.nameTargets, selectors) : "";
    const grades = p.blurGrades === true ? cssList(map.gradeTargets, selectors) : "";
    if (names) lines.push(names + decl);
    if (grades) lines.push(grades + decl);
    if (lines.length) lines.push(WIDGET_HOST + "{--co-blur:" + px + "}");
    return lines;
  }

  function cssFor(settings, selectors, ctx) {
    if (!settings || settings.enabled === false) return "";
    const extra = [...lookCss(settings, selectors), ...layoutCss(settings, selectors), ...privacyCss(settings, selectors)];
    if (!(ctx && ctx.dark)) return [buildCss(settings.theme, selectors), ...extra].join("\n");
    const appearance = settings.appearance || {};
    // Brand seeding is off in dark mode, since school colours are picked for
    // white, except for the school roles kept above: their variables then
    // follow the school's brand like Canvas does.
    const theme = { useBrandSeed: keepsSchool(settings), colours: effectiveColours(settings, true) };
    const lines = [buildCss(theme, selectors), "html{color-scheme:dark}"];
    if (appearance.remap !== false) lines.push(...REMAP_RULES);
    if (appearance.darkenTools !== false) lines.push(TOOL_RULE);
    lines.push(...extra);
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
      // A role left to the school (null) is paired by the school, not us.
      if (palette[fg] === null || palette[bg] === null) continue;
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

  CO.themes = { BUILD_VERSION, CONTRAST_RULES, SCHOOL_ROLES, keepsSchool, paintedRoles, buildCss, cssFor, lookCss, layoutCss, layoutFlags, privacyCss, blurPx, effectiveColours, contrastReport, lightPalette };
})();
