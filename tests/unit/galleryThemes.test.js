"use strict";
// Stage 12: the gallery themes. Every theme is complete and readable in light
// and dark, the eight original stock themes are unchanged, and the search,
// tag filter and Surprise me logic behave.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const FILES = ["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js",
  "options/galleryThemes.js"];
const CO = loadCO(FILES);
const G = CO.galleryThemes;
const STOCK = JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures/stockThemes.json"), "utf8"));
const OLD_IDS = ["classicCanvas", "midnight", "forest", "sunset", "ocean", "paper", "lavender", "highContrast"];
const HEX = /^#[0-9a-f]{6}$/;

function settingsFrom(theme) {
  return CO.themeLib.applyToSettings(CO.schema.defaults(), theme);
}

test("the gallery has about thirty themes with the planned tags", () => {
  const all = G.list();
  assert.ok(all.length >= 28 && all.length <= 34, "count " + all.length);
  assert.deepEqual(plain(G.TAGS), ["Minimal", "Dark", "Nature", "Warm", "Cool", "Pastel", "Retro", "Study", "High contrast", "Classic"]);
  for (const tag of G.TAGS) assert.ok(all.some((t) => t.tags.includes(tag)), "nobody has the tag " + tag);
  const want = ["paper", "chalk", "mono", "midnight", "graphite", "fjord", "pureBlack", "forest", "moss", "ocean", "desert",
    "sunset", "rose", "terracotta", "coffee", "arctic", "lavender", "mint", "peach", "sky", "lilac", "vintage", "synth",
    "library", "focus", "highContrast", "classicCanvas"];
  for (const id of want) assert.ok(G.get(id), id);
});

test("ids are stable lowercase camelCase and ids and names are unique", () => {
  const all = G.list();
  for (const t of all) assert.match(t.id, /^[a-z][A-Za-z0-9]*$/, t.id);
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  assert.equal(new Set(all.map((t) => t.name.toLowerCase())).size, all.length);
  for (const t of all) assert.equal(t.theme.name, t.name);
});

test("every theme has one or two known tags", () => {
  for (const t of G.list()) {
    assert.ok(t.tags.length >= 1 && t.tags.length <= 2, t.id);
    assert.equal(new Set(t.tags).size, t.tags.length, t.id);
    for (const tag of t.tags) assert.ok(G.TAGS.includes(tag), t.id + " " + tag);
  }
});

test("every theme validates and keeps exactly the theme file shape", () => {
  for (const t of G.list()) {
    const r = CO.themeLib.validateTheme(t.theme);
    assert.equal(r.ok, true, t.id + ": " + r.errors.join());
    // Validation drops nothing, so what the gallery holds is what gets saved.
    assert.deepEqual(plain(r.value), plain(t.theme), t.id);
    assert.deepEqual(Object.keys(t.theme.colours), plain(CO.tokens.ROLES), t.id);
    assert.deepEqual(Object.keys(t.theme.darkColours), plain(CO.tokens.ROLES), t.id);
  }
});

test("the eight original stock themes are unchanged, with the planned ids", () => {
  for (const [i, id] of OLD_IDS.entries()) {
    const t = G.get(id);
    assert.ok(t, id);
    assert.deepEqual(plain(t.theme), STOCK[i], id);
  }
});

test("old saved ids from the stock list still find their theme", () => {
  for (const [i, id] of OLD_IDS.entries()) {
    const old = CO.themeLib.stockId(STOCK[i]);
    assert.equal(G.get(old).id, id, old);
  }
});

test("every new theme sets all 16 roles in light and dark as plain hex", () => {
  for (const t of G.list()) {
    if (OLD_IDS.includes(t.id)) continue;
    for (const role of CO.tokens.ROLES) {
      assert.match(t.theme.colours[role], HEX, t.id + " light " + role);
      assert.match(t.theme.darkColours[role], HEX, t.id + " dark " + role);
    }
    assert.ok(CO.schema.PRESETS.includes(t.theme.preset), t.id + " preset");
  }
});

test("every theme leaves no role empty once applied, in light and dark", () => {
  for (const t of G.list()) {
    const s = settingsFrom(t.theme);
    const light = CO.themes.lightPalette(s);
    for (const role of CO.tokens.ROLES) assert.match(light[role], HEX, t.id + " light " + role);
    // With the school colours setting off, dark mode fills every role.
    s.appearance.keepSchoolColours = false;
    const dark = CO.themes.effectiveColours(s, true);
    for (const role of CO.tokens.ROLES) assert.match(dark[role], HEX, t.id + " dark " + role);
  }
});

test("every theme passes the readability rules in light and dark", () => {
  for (const t of G.list()) {
    const s = settingsFrom(t.theme);
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.lightPalette(s))), [], t.id + " light");
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.effectiveColours(s, true))), [], t.id + " dark");
    s.appearance.keepSchoolColours = false;
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.effectiveColours(s, true))), [], t.id + " dark, own menu");
  }
});

test("derived dark palettes are really dark and danger and success read on the surface", () => {
  for (const t of G.list()) {
    if (OLD_IDS.includes(t.id)) continue;
    const d = t.theme.darkColours;
    assert.ok(CO.colour.luminance(d.bg) < 0.1, t.id + " dark bg");
    for (const p of [t.theme.colours, d]) {
      assert.ok(CO.colour.contrast(p.danger, p.surface) >= 4.5, t.id + " danger");
      assert.ok(CO.colour.contrast(p.success, p.surface) >= 4.5, t.id + " success");
    }
    if (!t.tags.includes("Dark")) assert.ok(CO.colour.luminance(t.theme.colours.bg) > 0.6, t.id + " light bg is light");
  }
});

test("derivation is deterministic: two separate loads give the same themes", () => {
  const again = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "options/galleryThemes.js"]).galleryThemes;
  assert.deepEqual(plain(again.list()), plain(G.list()));
  assert.deepEqual(plain(G.list()), plain(G.list()));
});

test("list and get hand out copies, so a caller cannot change the gallery", () => {
  const a = G.get("forest");
  a.theme.colours.bg = "#000000";
  a.name = "Changed";
  assert.equal(G.get("forest").theme.colours.bg, "#f3f7f2");
  assert.equal(G.get("forest").name, "Forest");
  const l = G.list();
  l[0].tags.push("Dark");
  assert.deepEqual(plain(G.list()[0].tags), ["Classic"]);
  assert.ok(Object.isFrozen(G));
});

test("get refuses unknown or odd ids", () => {
  for (const bad of ["", "nope", "__proto__", "constructor", null, undefined, 3, {}, ["forest"]]) assert.equal(G.get(bad), null, String(bad));
});

test("filter by search text matches names and tags, ignoring case and spaces", () => {
  const ids = (r) => plain(r.map((t) => t.id));
  assert.deepEqual(ids(G.filter({ query: "  FoReSt " })), ["forest"]);
  assert.ok(ids(G.filter({ query: "pastel" })).includes("peach"));
  assert.ok(ids(G.filter({ query: "high   contrast" })).includes("highContrast"));
  assert.deepEqual(ids(G.filter({ query: "zzzz" })), []);
  assert.equal(G.filter({ query: "" }).length, G.list().length);
  assert.equal(G.filter({}).length, G.list().length);
  assert.equal(G.filter().length, G.list().length);
  // Text that looks like a pattern is only ever plain text.
  assert.deepEqual(ids(G.filter({ query: ".*" })), []);
});

test("filter by tag keeps the gallery order and only that tag", () => {
  for (const tag of G.TAGS) {
    const got = G.filter({ tag });
    assert.ok(got.length > 0, tag);
    assert.ok(got.every((t) => t.tags.includes(tag)), tag);
    const order = plain(G.list().map((t) => t.id).filter((id) => got.some((t) => t.id === id)));
    assert.deepEqual(plain(got.map((t) => t.id)), order, tag);
  }
  assert.ok(G.filter({ tag: "Dark" }).some((t) => t.id === "midnight"));
  // An unknown tag is ignored rather than hiding everything.
  assert.equal(G.filter({ tag: "Nope" }).length, G.list().length);
});

test("filter by ids keeps only those, for favourites, and combines with search and tag", () => {
  const fav = ["mint", "rose", "stockForest", "missing"];
  assert.deepEqual(plain(G.filter({ ids: fav }).map((t) => t.id)), ["forest", "rose", "mint"]);
  assert.equal(G.filter({ ids: [] }).length, 0);
  assert.deepEqual(plain(G.filter({ ids: fav, tag: "Warm" }).map((t) => t.id)), ["rose"]);
  assert.deepEqual(plain(G.filter({ ids: fav, query: "min" }).map((t) => t.id)), ["mint"]);
});

test("random never returns the excluded theme and covers the rest", () => {
  const all = G.list();
  for (const ex of all.map((t) => t.id)) {
    for (let k = 0; k < 40; k++) assert.notEqual(G.random(ex).id, ex);
    // Edges of the random range too.
    assert.notEqual(G.random(ex, () => 0).id, ex);
    assert.notEqual(G.random(ex, () => 0.9999999).id, ex);
  }
  assert.notEqual(G.random("stockMidnight", () => 0.2).id, "midnight");
  const seen = new Set();
  for (let i = 0; i < all.length - 1; i++) seen.add(G.random("forest", () => i / (all.length - 1)).id);
  assert.equal(seen.size, all.length - 1);
  assert.ok(G.random(null, () => 0));
  assert.ok(G.random("nope", () => 1));
});

test("no theme text could be unsafe when shown", () => {
  const SAFE_TEXT = /^[A-Za-z0-9 ]+$/;
  for (const t of G.list()) {
    assert.match(t.id, /^[A-Za-z0-9]+$/);
    assert.match(t.name, SAFE_TEXT, t.id);
    for (const tag of t.tags) assert.match(tag, SAFE_TEXT, t.id);
    const text = JSON.stringify(t);
    assert.doesNotMatch(text, /[<>&`\\]|javascript:|url\(|@import|expression\(/i, t.id);
  }
});

test("the file stays small and has no dashes", () => {
  const text = fs.readFileSync(path.join(SRC, "options/galleryThemes.js"), "utf8");
  assert.ok(text.length < 25 * 1024, "size " + text.length);
  assert.ok(!text.includes(String.fromCharCode(0x2013)) && !text.includes(String.fromCharCode(0x2014)));
});
