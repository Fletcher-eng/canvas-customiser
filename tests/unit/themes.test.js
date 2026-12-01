"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/themes.js"]);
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

test("accent has no paint rule yet, so only the variable changes", () => {
  const css = CO.themes.buildCss(theme({ accent: "#abcdef" }), S);
  assert.ok(css.includes("--co-accent:#abcdef;"));
  assert.ok(!css.includes("!important"));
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
  assert.deepEqual(plain(CO.themes.paintedRoles(S)), ["bg", "surface", "surfaceRaised", "text", "link", "nav", "onNav"]);
});

test("resolve without brand seed gives the plain default", () => {
  const r = CO.tokens.resolve({}, false, S.brandVars);
  assert.equal(r.accent, "#0374b5");
  const seeded = CO.tokens.resolve({}, true, S.brandVars);
  assert.equal(seeded.accent, "var(--ic-brand-primary,#0374b5)");
  assert.equal(CO.tokens.resolve({ accent: "#ABC" }, true, S.brandVars).accent, "#aabbcc");
});
