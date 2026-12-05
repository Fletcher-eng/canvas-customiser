"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js"]);
// The eight original themes, kept as a fixture: the gallery (galleryThemes.js)
// now ships them, and its tests check it still matches this file.
const STOCK = JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures/stockThemes.json"), "utf8"));
const NAMES = ["Classic Canvas", "Midnight", "Forest", "Sunset", "Ocean", "Paper", "Lavender", "High contrast"];

function settingsFrom(theme) {
  return CO.themeLib.applyToSettings(CO.schema.defaults(), theme);
}

test("there are eight stock themes with the planned names", () => {
  assert.deepEqual(STOCK.map((t) => t.name), NAMES);
  assert.equal(new Set(STOCK.map((t) => CO.themeLib.stockId(t))).size, 8);
});

test("every stock theme validates", () => {
  for (const t of STOCK) {
    const r = CO.themeLib.validateTheme(t);
    assert.equal(r.ok, true, t.name + ": " + r.errors.join());
  }
});

test("Classic Canvas changes nothing", () => {
  const t = STOCK[0];
  for (const role of CO.tokens.ROLES) assert.equal(t.colours[role], null, role);
  const s = settingsFrom(t);
  assert.deepEqual(plain(s.theme), plain(CO.schema.defaults().theme));
  assert.deepEqual(plain(s.look), plain(CO.schema.defaults().look));
});

test("stock themes with colours pass the readability rules in light and dark", () => {
  for (const t of STOCK.slice(1)) {
    const s = settingsFrom(t);
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.lightPalette(s))), [], t.name + " light");
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.effectiveColours(s, true))), [], t.name + " dark");
  }
});

test("the themes have their planned character", () => {
  const by = Object.fromEntries(STOCK.map((t) => [t.name, t]));
  assert.equal(by.Midnight.preset, "dark");
  assert.equal(by.Sunset.gradient.enabled, true);
  assert.equal(by.Sunset.gradient.speed, 0);
  assert.equal(by.Ocean.gradient.enabled, true);
  assert.equal(by.Paper.font.family, "Georgia");
  assert.equal(by.Paper.font.source, "system");
  const hc = CO.themes.lightPalette(settingsFrom(by["High contrast"]));
  for (const [fg, bg] of CO.themes.CONTRAST_RULES) {
    assert.ok(CO.colour.contrast(hc[fg], hc[bg]) >= 10, fg + " on " + bg);
  }
});

test("gradient nav text stays readable on every stop", () => {
  for (const t of STOCK) {
    if (!t.gradient) continue;
    for (const stop of t.gradient.stops) assert.ok(CO.colour.contrast(t.colours.onNav, stop.colour) >= 4.5, t.name + " " + stop.colour);
  }
});
