"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js"]);
const S = CO.selectors;

function theme(colours = {}, useBrandSeed = true) {
  const all = {};
  for (const r of CO.tokens.ROLES) all[r] = null;
  return { useBrandSeed, colours: { ...all, ...colours } };
}

test("tokens expose 16 roles with labels and defaults", () => {
  assert.deepEqual(plain(CO.tokens.ROLES), ["bg", "surface", "surfaceRaised", "text", "textMuted", "border", "link",
    "accent", "onAccent", "nav", "onNav", "header", "button", "onButton", "danger", "success"]);
  for (const r of CO.tokens.ROLES) {
    assert.equal(typeof CO.tokens.LABELS[r], "string", r);
    assert.ok(!/[-\u2013\u2014]/.test(CO.tokens.LABELS[r]), r);
    assert.match(CO.tokens.DEFAULTS[r], /^#[0-9a-f]{6}$/, r);
  }
  assert.equal(CO.tokens.DEFAULTS.accent, "#0374b5");
  assert.equal(CO.tokens.DEFAULTS.text, "#273540");
  assert.equal(CO.tokens.DEFAULTS.bg, "#ffffff");
  assert.equal(CO.tokens.DEFAULTS.surface, "#ffffff");
  for (const v of Object.values(CO.tokens.BRAND_SEED)) assert.ok(S.brandVars[v], v);
  assert.equal(CO.tokens.cssVar("surfaceRaised"), "--co-surface-raised");
  assert.equal(CO.tokens.cssVar("onNav"), "--co-on-nav");
});

test("default theme only defines variables", () => {
  const css = CO.themes.buildCss(theme(), S);
  assert.ok(css.includes("--co-accent:var(--ic-brand-primary,#0374b5);"));
  for (const r of CO.tokens.ROLES) assert.ok(css.includes(CO.tokens.cssVar(r) + ":"), r);
  assert.ok(!css.includes("!important"));
});

test("a set bg colour adds its variable and paint rule", () => {
  const css = CO.themes.buildCss(theme({ bg: "#112233" }), S);
  assert.ok(css.includes("--co-bg:#112233;"));
  assert.ok(css.includes("body,#application,#wrapper.ic-Layout-wrapper{background-color:var(--co-bg) !important}"));
});

test("onNav paints both color and fill", () => {
  const css = CO.themes.buildCss(theme({ onNav: "#ffffff" }), S);
  const rule = css.split("\n").find((l) => l.includes("var(--co-on-nav) !important"));
  assert.ok(rule.includes("color:var(--co-on-nav) !important"));
  assert.ok(rule.includes("fill:var(--co-on-nav) !important"));
});

test("accent paints badges and the focus ring", () => {
  const css = CO.themes.buildCss(theme({ accent: "#abcdef" }), S);
  assert.ok(css.includes("--co-accent:#abcdef;"));
  assert.ok(css.includes("outline-color:var(--co-accent) !important"));
  assert.ok(css.includes("background-color:var(--co-accent) !important"));
});

test("output is deterministic", () => {
  const t = theme({ bg: "#112233", link: "#00ff00" });
  assert.equal(CO.themes.buildCss(t, S), CO.themes.buildCss(t, S));
});

test("hostile colour is dropped", () => {
  const css = CO.themes.buildCss(theme({ bg: "red;}body{display:none" }), S);
  assert.ok(!css.includes("display:none"));
  assert.ok(!css.includes("var(--co-bg) !important"));
});

test("unsafe target css is skipped", () => {
  const fake = {
    brandVars: S.brandVars,
    elements: { good: { css: ".good" }, bad: { css: "a{x:y}" }, none: { css: null } },
    paint: [{ role: "bg", props: ["background-color"], targets: ["bad", "good", "none"] }],
  };
  const css = CO.themes.buildCss(theme({ bg: "#000000" }), fake);
  assert.ok(css.includes(".good{background-color:var(--co-bg) !important}"));
  assert.ok(!css.includes("a{x:y}"));
});

test("cssFor is empty when disabled", () => {
  assert.equal(CO.themes.cssFor({ enabled: false, theme: theme({ bg: "#000000" }) }, S), "");
  assert.ok(CO.themes.cssFor({ enabled: true, theme: theme({ bg: "#000000" }) }, S).includes("--co-bg:#000000"));
});

test("paintedRoles lists roles with real targets", () => {
  assert.deepEqual(plain(CO.themes.paintedRoles(S)), plain(CO.tokens.ROLES));
});

test("resolve without brand seed gives the plain default", () => {
  const r = CO.tokens.resolve({}, false, S.brandVars);
  assert.equal(r.accent, "#0374b5");
  const seeded = CO.tokens.resolve({}, true, S.brandVars);
  assert.equal(seeded.accent, "var(--ic-brand-primary,#0374b5)");
  assert.equal(CO.tokens.resolve({ accent: "#ABC" }, true, S.brandVars).accent, "#aabbcc");
});

const MINI = {
  brandVars: { primary: { name: "--ic-brand-primary" } },
  elements: { page: { css: "body" }, content: { css: "#content" }, nav: { css: "#menu svg" } },
  paint: [
    { role: "bg", props: ["background-color"], targets: ["page"] },
    { role: "text", props: ["color"], targets: ["content"] },
    { role: "onNav", props: ["color", "fill"], targets: ["nav"] },
    { role: "accent", props: ["outline-color"], targets: ["content"] },
  ],
};
// Recorded from the Phase 2 build, so light mode output can be proven unchanged.
const PHASE2_LIGHT = ":root{--co-bg:#112233;--co-surface:#ffffff;--co-surface-raised:#f5f5f5;--co-text:#eeeeee;--co-text-muted:#6b7780;--co-border:#c7cdd1;--co-link:#0374b5;--co-accent:var(--ic-brand-primary,#0374b5);--co-on-accent:#ffffff;--co-nav:#394b58;--co-on-nav:#ffcc00;--co-header:var(--ic-brand-primary,#0374b5);--co-button:#0374b5;--co-on-button:#ffffff;--co-danger:#e0061f;--co-success:#03893d;}\nbody{background-color:var(--co-bg) !important}\n#content{color:var(--co-text) !important}\n#menu svg{color:var(--co-on-nav) !important;fill:var(--co-on-nav) !important}";

function settingsWith(colours = {}, darkColours = {}, appearance = {}) {
  const s = CO.schema.defaults();
  Object.assign(s.theme.colours, colours);
  Object.assign(s.theme.darkColours, darkColours);
  Object.assign(s.appearance, appearance);
  return s;
}

test("the build version is 2", () => {
  assert.equal(CO.themes.BUILD_VERSION, 2);
});

test("effectiveColours in dark mode is the preset overlaid by dark colours", () => {
  const s = settingsWith({ bg: "#ffffff" }, { accent: "#ff0000" }, { preset: "dim", keepSchoolColours: false });
  const e = plain(CO.themes.effectiveColours(s, true));
  for (const r of CO.tokens.ROLES) {
    assert.equal(e[r], r === "accent" ? "#ff0000" : CO.darkPresets.dim[r], r);
  }
});

test("effectiveColours in light mode is only the light colours", () => {
  const s = settingsWith({ bg: "#112233" }, { accent: "#ff0000" });
  const e = plain(CO.themes.effectiveColours(s, false));
  assert.equal(e.bg, "#112233");
  assert.equal(e.accent, null);
  assert.equal(Object.keys(e).length, 16);
});

test("an unknown preset falls back to dark", () => {
  const s = settingsWith({}, {}, { preset: "neon" });
  assert.equal(CO.themes.effectiveColours(s, true).bg, CO.darkPresets.dark.bg);
});

test("dark css sets color scheme and the preset values", () => {
  const s = settingsWith({}, {}, { mode: "on", preset: "dark" });
  const css = CO.themes.cssFor(s, S, { dark: true });
  assert.ok(css.includes("html{color-scheme:dark}"));
  assert.ok(css.includes("--co-bg:" + CO.darkPresets.dark.bg + ";"));
  assert.ok(css.includes("--co-surface:" + CO.darkPresets.dark.surface + ";"));
  for (const r of CO.tokens.ROLES) assert.ok(css.includes(CO.tokens.cssVar(r) + ":"), r);
  assert.ok(!CO.themes.cssFor(s, S).includes("color-scheme"), "light has no color scheme");
});

test("dark css carries the remap and tool rules only when allowed", () => {
  const on = CO.themes.cssFor(settingsWith({}, {}, { mode: "on" }), S, { dark: true });
  assert.ok(on.includes('[data-co-s="surface"]{background-color:var(--co-surface) !important}'));
  assert.ok(on.includes('[data-co-s="raised"]{background-color:var(--co-surface-raised) !important}'));
  assert.ok(on.includes('[data-co-t="text"]{color:var(--co-text) !important}'));
  assert.ok(on.includes('[data-co-t="muted"]{color:var(--co-text-muted) !important}'));
  assert.ok(on.includes('[data-co-t="link"]{color:var(--co-link) !important}'));
  assert.ok(on.includes('[data-co-b="border"]{border-color:var(--co-border) !important}'));
  assert.ok(on.includes('iframe[data-co-tool="1"]{filter:invert(1) hue-rotate(180deg) !important}'));
  const off = CO.themes.cssFor(settingsWith({}, {}, { mode: "on", remap: false, darkenTools: false }), S, { dark: true });
  assert.ok(!off.includes("data-co-s"));
  assert.ok(!off.includes("data-co-tool"));
  const light = CO.themes.cssFor(settingsWith(), S, { dark: false });
  assert.ok(!light.includes("data-co-"));
});

test("light css is byte for byte the Phase 2 output", () => {
  const s = settingsWith({ bg: "#112233", text: "#eeeeee", onNav: "#ffcc00" });
  assert.equal(CO.themes.cssFor(s, MINI), PHASE2_LIGHT);
  assert.equal(CO.themes.cssFor(s, MINI, { dark: false }), PHASE2_LIGHT);
  assert.equal(CO.themes.cssFor(s, S, { dark: false }), CO.themes.buildCss(s.theme, S));
});

test("dark css is empty when Easel is off", () => {
  const s = settingsWith({}, {}, { mode: "on" });
  s.enabled = false;
  assert.equal(CO.themes.cssFor(s, S, { dark: true }), "");
});

test("dark css has a paint rule using every role variable", () => {
  const s = settingsWith({}, {}, { mode: "on", keepSchoolColours: false });
  const css = CO.themes.cssFor(s, S, { dark: true });
  for (const r of CO.tokens.ROLES) assert.ok(css.includes("var(" + CO.tokens.cssVar(r) + ") !important"), r);
});

// Stage 9A: the school's menu, its icons and primary buttons keep their colours.
test("effectiveColours keeps the school roles empty in dark mode by default", () => {
  const e = plain(CO.themes.effectiveColours(settingsWith({}, {}, { preset: "amoled" }), true));
  for (const r of CO.tokens.ROLES) {
    assert.equal(e[r], CO.themes.SCHOOL_ROLES.includes(r) ? null : CO.darkPresets.amoled[r], r);
  }
  assert.deepEqual(plain(CO.themes.SCHOOL_ROLES), ["nav", "onNav", "button", "onButton"]);
  // Accent stays from the preset: the focus ring and badges sit on a dark page.
  assert.equal(e.accent, CO.darkPresets.amoled.accent);
});

test("a student's own dark colour for a school role always wins", () => {
  const e = CO.themes.effectiveColours(settingsWith({}, { nav: "#123456" }), true);
  assert.equal(e.nav, "#123456");
  assert.equal(e.onNav, null);
  const css = CO.themes.cssFor(settingsWith({}, { nav: "#123456" }), S, { dark: true });
  assert.ok(css.includes("--co-nav:#123456;"));
  assert.ok(css.includes("#header.ic-app-header,#mobile-header{background-color:var(--co-nav) !important}"));
});

test("light mode is the same whichever way the switch is set", () => {
  for (const keep of [true, false]) {
    const s = settingsWith({ nav: "#112233" }, {}, { keepSchoolColours: keep });
    assert.deepEqual(plain(CO.themes.effectiveColours(s, false)), plain(CO.themes.effectiveColours(settingsWith({ nav: "#112233" }), false)));
    assert.equal(CO.themes.cssFor(s, S), CO.themes.cssFor(settingsWith({ nav: "#112233" }), S));
  }
});

test("dark css has no menu or button paint with the switch on, and has it with the switch off", () => {
  const navVars = ["--co-nav", "--co-on-nav", "--co-button", "--co-on-button"];
  const on = CO.themes.cssFor(settingsWith({}, {}, { mode: "on" }), S, { dark: true });
  const off = CO.themes.cssFor(settingsWith({}, {}, { mode: "on", keepSchoolColours: false }), S, { dark: true });
  for (const v of navVars) {
    assert.ok(!on.includes("var(" + v + ") !important"), "on " + v);
    assert.ok(off.includes("var(" + v + ") !important"), "off " + v);
  }
  // Each rule's own selector list, so a :not(.Button--primary) elsewhere does not count.
  const selectorsOf = (css) => css.split("\n").filter((l) => !l.startsWith(":root")).flatMap((l) => l.slice(0, l.indexOf("{")).split(",").map((x) => x.trim()));
  for (const sel of ["#header.ic-app-header", "#mobile-header", ".Button--primary", ".btn-primary", "#menu svg"]) {
    assert.ok(!selectorsOf(on).includes(sel), "on " + sel);
    assert.ok(selectorsOf(off).includes(sel), "off " + sel);
  }
  // The page itself stays dark.
  assert.ok(on.includes("--co-bg:" + CO.darkPresets.dark.bg + ";"));
  assert.ok(on.includes("background-color:var(--co-bg) !important"));
  assert.ok(on.includes("html{color-scheme:dark}"));
});

test("kept roles resolve to the school's brand variables in dark mode", () => {
  const css = CO.themes.cssFor(settingsWith({}, {}, { mode: "on" }), S, { dark: true });
  assert.ok(css.includes("--co-nav:var(--ic-brand-global-nav-bgd,#394b58);"));
  assert.ok(css.includes("--co-on-nav:var(--ic-brand-global-nav-menu-item__text-color,#ffffff);"));
  assert.ok(css.includes("--co-button:var(--ic-brand-button--primary-bgd,#0374b5);"));
  assert.ok(css.includes("--co-on-button:var(--ic-brand-button--primary-text,#ffffff);"));
  // Every other role keeps the preset value, not the brand.
  assert.ok(css.includes("--co-accent:" + CO.darkPresets.dark.accent + ";"));
  assert.ok(css.includes("--co-header:" + CO.darkPresets.dark.header + ";"));
  assert.ok(css.includes("--co-link:" + CO.darkPresets.dark.link + ";"));
  const r = plain(CO.tokens.resolve({ nav: null }, true, S.brandVars));
  assert.equal(r.nav, "var(--ic-brand-global-nav-bgd,#394b58)");
});

test("contrastReport skips pairs the school paints", () => {
  const p = CO.themes.effectiveColours(settingsWith(), true);
  assert.deepEqual(plain(CO.themes.contrastReport(p)), []);
  // An unreadable value still fails.
  assert.equal(CO.themes.contrastReport({ ...CO.darkPresets.dark, nav: "zzz" }).length, 1);
});

test("contrastReport finds failing pairs and passes the presets", () => {
  for (const name of CO.darkPresets.NAMES) {
    assert.deepEqual(plain(CO.themes.contrastReport(CO.darkPresets[name])), [], name);
  }
  const bad = { ...CO.darkPresets.dark, link: "#222222" };
  const r = plain(CO.themes.contrastReport(bad));
  assert.equal(r.length, 1);
  assert.equal(r[0].fg, "link");
  assert.equal(r[0].bg, "surface");
  assert.equal(r[0].min, 4.5);
  assert.ok(r[0].ratio < 4.5);
  assert.equal(CO.themes.CONTRAST_RULES.length, 9);
});

test("lightPalette fills empty light roles with the plain defaults", () => {
  const s = settingsWith({ bg: "#112233" });
  const p = plain(CO.themes.lightPalette(s));
  assert.equal(p.bg, "#112233");
  assert.equal(p.text, CO.tokens.DEFAULTS.text);
  assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.lightPalette(settingsWith()))), []);
});

// Stage 3B: gradient, font and background css.
function withLook(look, colours = {}, appearance = {}) {
  const s = settingsWith(colours, {}, appearance);
  for (const [k, v] of Object.entries(look)) s.look[k] = { ...s.look[k], ...v };
  return s;
}
const GRAD = { enabled: true, target: "nav", angle: 90, speed: 0, stops: [{ colour: "#112233", pos: 0 }, { colour: "#445566", pos: 100 }] };
const NAV = S.elements.globalNav.css;

test("a gradient adds its variable and the nav rule", () => {
  const css = CO.themes.cssFor(withLook({ gradient: GRAD }), S, { dark: false });
  assert.ok(css.includes("--co-gradient:linear-gradient(90deg, #112233 0%, #445566 100%)"));
  const rule = css.split("\n").find((l) => l.includes("background-image:var(--co-gradient) !important"));
  assert.ok(rule && rule.startsWith(NAV), rule);
  assert.ok(!css.includes("@keyframes"));
  assert.ok(css.includes("#coWidgetsHost{--co-gradient:initial;"), "nav only keeps widgets plain");
  const both = CO.themes.cssFor(withLook({ gradient: { ...GRAD, target: "navAndWidgets" } }), S, { dark: true });
  assert.ok(both.includes("--co-gradient:linear-gradient("));
  assert.ok(!both.includes("#coWidgetsHost{--co-gradient:initial;"));
});

test("a moving gradient animates only when motion is allowed", () => {
  const css = CO.themes.cssFor(withLook({ gradient: { ...GRAD, speed: 2 } }), S, { dark: false });
  const at = css.indexOf("@media (prefers-reduced-motion: no-preference){");
  assert.ok(at >= 0);
  const outside = css.slice(0, at);
  const inside = css.slice(at);
  assert.ok(inside.includes("@keyframes coGradient"));
  assert.ok(inside.includes("animation:coGradient 30s"));
  assert.ok(inside.includes("background-size:300% 300%"));
  assert.ok(!/animation|keyframes|background-size/.test(outside));
});

test("font, weight, line height and size give their rules", () => {
  const css = CO.themes.cssFor(withLook({ font: { family: "Open Sans", source: "google", size: 110, weight: 600, lineHeight: 1.6 } }), S, { dark: false });
  assert.ok(css.includes('font-family:"Open Sans",sans-serif'));
  assert.ok(css.includes("font-weight:600"));
  assert.ok(css.includes("line-height:1.6"));
  assert.ok(css.includes(S.elements.contentWrapper.css + "{zoom:1.1}"));
  const rule = css.split("\n").find((l) => l.includes("font-family:"));
  for (const key of ["content", "courseNav", "rightSide", "globalNav", "textInputs"]) assert.ok(rule.includes(S.elements[key].css), key);
});

test("a hostile font family never reaches the css", () => {
  const s = withLook({ font: { family: 'x";}body{display:none' } });
  const css = CO.themes.cssFor(s, S, { dark: false });
  assert.ok(!css.includes("font-family"));
  assert.ok(!css.includes("display:none"));
});

test("a background makes the page see through only while the look module runs", () => {
  const css = CO.themes.cssFor(withLook({ background: { enabled: true } }), S, { dark: false });
  assert.ok(css.includes('html[data-co-look="1"]{background:transparent !important}'));
  assert.ok(css.includes('html[data-co-look="1"] body'));
  assert.ok(css.includes("color-mix(in srgb, var(--co-surface) 88%, transparent)"));
});

test("default look gives css identical to Stage 3A", () => {
  const OLD = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js", "core/schedule.js"]);
  const file = path.join(__dirname, "..", "fixtures", "stage3aThemes.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { CO: OLD }, { filename: file });
  for (const dark of [false, true]) {
    for (const s of [settingsWith(), settingsWith({ bg: "#112233", onNav: "#ffcc00" }), settingsWith({}, { accent: "#ff0000" }, { remap: false })]) {
      // Stage 9A keeps the school's colours by default; with the switch off
      // the old output must come back exactly.
      s.appearance.keepSchoolColours = false;
      assert.equal(CO.themes.cssFor(s, S, { dark }), OLD.themes.cssFor(s, OLD.selectors, { dark }), "dark " + dark);
    }
  }
});

// Stage 5 layout rules.
function withLayout(flags, base = settingsWith()) {
  for (const f of flags) base.layout[f] = true;
  return base;
}
const LAYOUT_CSS_FLAGS = ["minimalNav", "hideLogo", "hideHelp", "hideRightSide", "hideCanvasTodo", "hideBreadcrumbs", "focusMode", "compact"];

test("every layout rule targets known elements that are not missing, with safe css", () => {
  assert.ok(Array.isArray(S.layoutRules) && S.layoutRules.length > 0);
  const flags = new Set();
  for (const rule of S.layoutRules) {
    flags.add(rule.flag);
    assert.ok(CO.schema.LAYOUT_FLAGS.includes(rule.flag), rule.flag);
    assert.ok(rule.targets.length > 0, rule.flag);
    for (const key of rule.targets) {
      assert.ok(S.elements[key], "unknown element " + key);
      assert.notEqual(S.elements[key].status, "missing", key);
    }
    assert.ok(/^[^{}<>\\]+$/.test(rule.css), rule.flag);
  }
  assert.deepEqual([...flags].sort(), [...LAYOUT_CSS_FLAGS].sort());
  for (const key of ["helpNavItem", "navLabels", "notRightSide", "contentCells"]) {
    assert.equal(S.elements[key].status, "unverified", key);
    assert.equal(S.elements[key].source, "derived", key);
  }
});

test("each layout flag adds exactly its own rules and nothing else", () => {
  const off = CO.themes.cssFor(settingsWith(), S, { dark: false });
  for (const flag of LAYOUT_CSS_FLAGS) {
    const s = withLayout([flag]);
    const lines = CO.themes.layoutCss(s, S);
    assert.equal(lines.length, S.layoutRules.filter((r) => r.flag === flag).length, flag);
    for (const rule of S.layoutRules.filter((r) => r.flag === flag)) {
      assert.ok(lines.some((l) => l.includes(rule.css)), flag + " " + rule.css);
    }
    assert.equal(CO.themes.cssFor(s, S, { dark: false }), off + "\n" + lines.join("\n"), flag);
    assert.deepEqual(plain(CO.themes.layoutFlags(s)), [flag]);
  }
  const dark = CO.themes.cssFor(withLayout(["compact"]), S, { dark: true });
  assert.ok(dark.endsWith(CO.themes.layoutCss(withLayout(["compact"]), S).join("\n")));
});

test("the named layout rules do what the plan says", () => {
  const css = (flag) => CO.themes.layoutCss(withLayout([flag]), S).join("\n");
  assert.ok(css("hideLogo").includes(S.elements.globalNavLogo.css + "{display:none !important}"));
  assert.ok(css("hideHelp").includes("#menu li:has(#global_nav_help_link){display:none !important}"));
  assert.ok(css("hideBreadcrumbs").includes("#breadcrumbs{display:none !important}"));
  assert.ok(css("minimalNav").includes("#menu .menu-item__text{display:none !important}"));
  assert.ok(css("minimalNav").includes("width:56px"));
  const focus = css("focusMode");
  for (const key of ["globalNav", "mobileHeader", "courseNav", "rightSideWrap", "breadcrumbs"]) assert.ok(focus.includes(S.elements[key].css), key);
  assert.ok(focus.includes("max-width:900px"));
  assert.ok(css("compact").includes("padding:12px"));
  assert.ok(css("compact").includes("padding:4px 8px"));
  assert.ok(css("compact").includes("line-height:1.35"));
});

test("backToTop is not a css flag and turned off flags give nothing", () => {
  const s = settingsWith();
  s.layout.backToTop = true;
  assert.deepEqual(plain(CO.themes.layoutCss(s, S)), []);
  assert.deepEqual(plain(CO.themes.layoutFlags(s)), []);
  assert.deepEqual(plain(CO.themes.layoutCss({ ...s, layout: null }, S)), []);
});

test("a layout rule with unsafe css or an unknown target is skipped", () => {
  const sel = { ...S, layoutRules: [{ flag: "hideLogo", targets: ["globalNavLogo"], css: "color:red}body{display:none" }, { flag: "hideLogo", targets: ["nope"], css: "display:none" }] };
  assert.deepEqual(plain(CO.themes.layoutCss(withLayout(["hideLogo"]), sel)), []);
});

test("with every stage 5 switch off the css is identical to Stage 4", () => {
  const OLD = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js", "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js"]);
  const file = path.join(__dirname, "..", "fixtures", "stage4Themes.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { CO: OLD }, { filename: file });
  for (const dark of [false, true]) {
    for (const s of [settingsWith(), settingsWith({ bg: "#112233" }), withLook({ gradient: GRAD })]) {
      s.appearance.keepSchoolColours = false;
      assert.equal(CO.themes.cssFor(s, S, { dark }), OLD.themes.cssFor(s, OLD.selectors, { dark }), "dark " + dark);
    }
  }
});

// Stage 5 privacy mode.
function withPrivacy(p) {
  const s = settingsWith();
  Object.assign(s.privacy, p);
  return s;
}

test("privacy elements are derived, unverified and safe", () => {
  for (const key of ["privateNames", "privateGrades"]) {
    assert.equal(S.elements[key].status, "unverified", key);
    assert.equal(S.elements[key].source, "derived", key);
  }
  assert.ok(S.elements.privateNames.css.includes(".fs-exclude"));
  assert.ok(S.elements.privateGrades.css.includes("#grades_summary .grade"));
  // Review part 2 W5: the grades page total and other score places (guesses).
  for (const sel of ["#student-grades-final", "#student-grades-right-content .grade", ".course_details .percent", ".submission_details .grade"]) {
    assert.ok(S.elements.privateGrades.css.split(", ").includes(sel), sel);
  }
});

test("privacy css blurs names and grades only when each switch is on", () => {
  const names = S.elements.privateNames.css;
  const grades = S.elements.privateGrades.css;
  const off = CO.themes.cssFor(settingsWith(), S, { dark: false });
  assert.equal(CO.themes.cssFor(withPrivacy({ enabled: false, blurNames: true, blurGrades: true }), S, { dark: false }), off);
  assert.deepEqual(plain(CO.themes.privacyCss(withPrivacy({ enabled: false }), S)), []);
  const both = CO.themes.privacyCss(withPrivacy({ enabled: true }), S).join("\n");
  assert.ok(both.includes(names + "{filter:blur(6px) !important;user-select:none !important}"));
  assert.ok(both.includes(grades + "{filter:blur(6px) !important;user-select:none !important}"));
  assert.ok(both.includes("#coWidgetsHost{--co-blur:6px}"));
  const onlyNames = CO.themes.privacyCss(withPrivacy({ enabled: true, blurGrades: false }), S).join("\n");
  assert.ok(onlyNames.includes(names + "{"));
  assert.ok(!onlyNames.includes(grades + "{"));
  const onlyGrades = CO.themes.privacyCss(withPrivacy({ enabled: true, blurNames: false }), S).join("\n");
  assert.ok(!onlyGrades.includes(names + "{"));
  assert.ok(onlyGrades.includes(grades + "{"));
  const none = CO.themes.privacyCss(withPrivacy({ enabled: true, blurNames: false, blurGrades: false }), S);
  assert.deepEqual(plain(none), []);
});

test("blurAmount sets the radius and a bad one cannot reach the css", () => {
  assert.ok(CO.themes.privacyCss(withPrivacy({ enabled: true, blurAmount: 12 }), S).join("").includes("blur(12px)"));
  const odd = CO.themes.privacyCss(withPrivacy({ enabled: true, blurAmount: "3px;}body{display:none" }), S).join("");
  assert.ok(!odd.includes("body{"));
  assert.ok(odd.includes("blur(6px)"));
  assert.ok(CO.themes.privacyCss(withPrivacy({ enabled: true, blurAmount: 99 }), S).join("").includes("blur(14px)"));
});

test("privacy css also goes into the dark stylesheet", () => {
  const s = withPrivacy({ enabled: true });
  assert.ok(CO.themes.cssFor(s, S, { dark: true }).includes("filter:blur(6px)"));
});

// Review Part 2 M5: a selector marked missing must never be used.
test("a selector marked missing is never painted", () => {
  const fake = { ...S, elements: { ...S.elements, gone: { css: ".goneThing", status: "missing" }, here: { css: ".hereThing", status: "unverified" } },
    paint: [{ role: "bg", targets: ["gone", "here"], props: ["background-color"] }] };
  const css = CO.themes.buildCss(theme({ bg: "#112233" }), fake);
  assert.ok(css.includes(".hereThing"), css);
  assert.ok(!css.includes(".goneThing"), css);
});
