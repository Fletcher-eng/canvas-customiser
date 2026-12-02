"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js",
  "config/schema.js", "core/themeLib.js"]);
const L = CO.themeLib;

function theme(over = {}) {
  return {
    app: "easel", kind: "theme", version: 1, name: "Ocean",
    colours: { bg: "#e0f7fa", accent: "#00838f" }, darkColours: {},
    preset: "dim",
    gradient: { enabled: true, target: "nav", angle: 135, speed: 0, stops: [{ colour: "#006064", pos: 0 }, { colour: "#00838f", pos: 100 }] },
    font: { family: "Georgia", source: "system", size: 100, weight: 0, lineHeight: 0 },
    ...over,
  };
}

test("a valid theme passes and is normalised", () => {
  const r = L.validateTheme(theme({ colours: { bg: "#ABC" } }));
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(r.value.colours.bg, "#aabbcc");
  assert.equal(r.value.colours.text, null);
  assert.equal(Object.keys(r.value.colours).length, 16);
});

test("a colour with css in it rejects the theme and names the field", () => {
  const r = L.validateTheme(theme({ colours: { bg: "red;}body{display:none" } }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e === "colours.bg"), r.errors.join());
});

test("wrong app, kind or version is rejected", () => {
  for (const over of [{ app: "other" }, { kind: "settings" }, { version: 2 }, { version: "1" }]) {
    assert.equal(L.validateTheme(theme(over)).ok, false, JSON.stringify(over));
  }
  assert.equal(L.validateTheme(null).ok, false);
  assert.equal(L.validateTheme([]).ok, false);
});

test("names are clamped to 40 and an empty one is rejected", () => {
  const r = L.validateTheme(theme({ name: "x".repeat(60) }));
  assert.equal(r.value.name.length, 40);
  assert.equal(L.validateTheme(theme({ name: "   " })).ok, false);
  assert.equal(L.validateTheme(theme({ name: 5 })).ok, false);
});

test("a huge theme is rejected", () => {
  const r = L.validateTheme(theme({ name: "x".repeat(1000000) }));
  assert.equal(r.ok, false);
});

test("a gradient stop url drops the stop and 500 stops are refused", () => {
  const g = theme().gradient;
  const r = L.validateTheme(theme({ gradient: { ...g, stops: [...g.stops, { colour: "url(http://x)", pos: 50 }] } }));
  assert.equal(r.ok, false);
  assert.equal(r.value.gradient.stops.length, 2);
  assert.ok(r.errors.includes("gradient.stops[2]"), r.errors.join());
  const many = Array.from({ length: 500 }, () => ({ colour: "#000000", pos: 1 }));
  assert.equal(L.validateTheme(theme({ gradient: { ...g, stops: many } })).ok, false);
});

test("a prototype key in a theme pollutes nothing", () => {
  const text = '{"app":"easel","kind":"theme","version":1,"name":"P","colours":{"__proto__":{"polluted":true}},"__proto__":{"polluted":true}}';
  const r = L.fromText(text);
  assert.equal(({}).polluted, undefined);
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(r.theme.polluted, undefined);
  assert.equal(r.theme.colours.polluted, undefined);
});

test("font family rules match settings", () => {
  assert.equal(L.validateTheme(theme({ font: { ...theme().font, family: "A;b" } })).ok, false);
  assert.equal(L.validateTheme(theme({ font: { ...theme().font, family: "Open Sans" } })).ok, true);
});

test("toText then fromText round trips", () => {
  const t = L.validateTheme(theme()).value;
  const back = L.fromText(L.toText(t));
  assert.equal(back.ok, true, back.errors.join());
  assert.deepEqual(plain(back.theme), plain(t));
});

test("fromText refuses broken text", () => {
  for (const text of ["", "nope", "[]", "null", 5]) assert.equal(L.fromText(text).ok, false, String(text));
  assert.equal(L.fromText(" ".repeat(100001)).ok, false);
});

test("fromSettings and applyToSettings copy only the look", () => {
  const s = CO.schema.defaults();
  s.theme.colours.bg = "#101010";
  s.appearance.preset = "amoled";
  s.appearance.mode = "on";
  s.look.gradient = theme().gradient;
  s.domains = ["a.edu"];
  const t = L.fromSettings(s, "Mine");
  assert.equal(L.validateTheme(t).ok, true);
  assert.equal(t.name, "Mine");
  assert.equal(t.colours.bg, "#101010");
  assert.equal(t.preset, "amoled");

  const target = CO.schema.defaults();
  target.domains = ["b.edu"];
  target.appearance.mode = "schedule";
  target.look.background.enabled = true;
  target.widgets.items = [{ id: "abcd1234", type: "clock", x: 0, y: 0, w: 200, h: 100, opacity: 1, showOn: "dashboard", config: {} }];
  const out = L.applyToSettings(target, t);
  assert.equal(out.theme.colours.bg, "#101010");
  assert.equal(out.appearance.preset, "amoled");
  assert.equal(out.appearance.mode, "schedule");
  assert.deepEqual(plain(out.domains), ["b.edu"]);
  assert.equal(out.look.background.enabled, true);
  assert.equal(out.widgets.items.length, 1);
  assert.equal(out.look.gradient.enabled, true);
  assert.equal(target.theme.colours.bg, null, "input untouched");
  assert.equal(CO.schema.validate(out).ok, true);
});
