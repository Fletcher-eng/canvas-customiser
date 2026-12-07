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

test("the gallery has sixty themes with the planned tags", () => {
  const all = G.list();
  assert.equal(all.length, 60);
  assert.deepEqual(plain(G.TAGS), ["Minimal", "Dark", "Nature", "Warm", "Cool", "Pastel", "Retro", "Study", "High contrast", "Classic",
    "Cosy", "Bold", "Seasonal", "Accessible"]);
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

// Stage 13: thirty more themes, all in light and dark pairs, in four new
// collections. The first thirty stay exactly as they were, because saved
// choices and favourites point at them by id.
const FIRST_THIRTY = ["classicCanvas", "paper", "chalk", "mono", "ink", "midnight", "graphite", "fjord", "pureBlack", "dusk",
  "forest", "moss", "ocean", "desert", "sage", "sunset", "rose", "terracotta", "coffee", "arctic", "lavender", "mint", "peach",
  "sky", "lilac", "vintage", "synth", "library", "focus", "highContrast"];
const FIRST_TAGS = { classicCanvas: ["Classic"], ink: ["Minimal", "Study"], fjord: ["Dark", "Cool"], synth: ["Retro", "Dark"],
  highContrast: ["High contrast"], library: ["Study", "Classic"], focus: ["Study", "Minimal"] };
// None of the new themes is dark only; a deliberate dark design would be
// listed here and keep its light side empty.
const DARK_ONLY = [];
const newThemes = () => G.list().slice(FIRST_THIRTY.length);

function hue(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (!d) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

test("the first thirty themes keep their ids, order and tags, and the old tags keep their places", () => {
  assert.deepEqual(plain(G.list().slice(0, 30).map((t) => t.id)), FIRST_THIRTY);
  for (const [id, tags] of Object.entries(FIRST_TAGS)) assert.deepEqual(plain(G.get(id).tags), tags, id);
  assert.equal(G.get("paper").name, "Paper");
  assert.equal(G.get("chalk").theme.colours.bg, "#f5f5f2");
});

test("the exported API is unchanged apart from the data", () => {
  // derive is the builder's one additive export, for the theme maker.
  assert.deepEqual(Object.keys(G), ["TAGS", "list", "get", "random", "filter", "derive"]);
  assert.deepEqual(Object.keys(G.derive), ["light", "dark"]);
  assert.ok(Object.isFrozen(G.TAGS));
});

test("every new theme has its own light and dark side from seeds", () => {
  const all = newThemes();
  assert.equal(all.length, 30);
  for (const t of all) {
    if (DARK_ONLY.includes(t.id)) continue;
    const L = t.theme.colours;
    const D = t.theme.darkColours;
    assert.ok(CO.colour.luminance(L.bg) > 0.6, t.id + " light bg is light");
    assert.ok(CO.colour.luminance(D.bg) < 0.1, t.id + " dark bg is dark");
    assert.notEqual(L.accent, D.accent, t.id);
    assert.equal(t.theme.gradient, undefined, t.id);
    assert.equal(t.theme.font, undefined, t.id);
  }
});

test("every role of every new theme normalises to the same plain colour", () => {
  for (const t of newThemes()) {
    for (const p of [t.theme.colours, t.theme.darkColours]) {
      for (const role of CO.tokens.ROLES) assert.equal(CO.colour.normalise(p[role]), p[role], t.id + " " + role);
    }
  }
});

test("every new theme passes the readability rules in light, dark and dark with its own menu", () => {
  for (const t of newThemes()) {
    const s = settingsFrom(t.theme);
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.lightPalette(s))), [], t.id + " light");
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.effectiveColours(s, true))), [], t.id + " dark");
    s.appearance.keepSchoolColours = false;
    assert.deepEqual(plain(CO.themes.contrastReport(CO.themes.effectiveColours(s, true))), [], t.id + " dark, own menu");
    // The derived pairs themselves, not only what the settings make of them.
    assert.deepEqual(plain(CO.themes.contrastReport(t.theme.colours)), [], t.id + " light roles");
    assert.deepEqual(plain(CO.themes.contrastReport(t.theme.darkColours)), [], t.id + " dark roles");
  }
});

test("each collection has the themes it promises", () => {
  const count = (tag) => newThemes().filter((t) => t.tags.includes(tag)).length;
  assert.ok(count("Cosy") >= 5, "Cosy study");
  assert.ok(count("Minimal") >= 4, "Clean and bright");
  assert.ok(count("Dark") >= 4, "Dark and calm");
  assert.ok(count("Bold") >= 5, "Bold and colourful");
  assert.ok(count("Seasonal") >= 6, "Seasonal");
  assert.ok(count("Accessible") >= 6, "Accessible");
  assert.ok(count("High contrast") >= 2, "high contrast variants");
  const seasonal = plain(G.filter({ tag: "Seasonal" }).map((t) => t.id));
  for (const id of ["maple", "snowfall", "blossom", "seaside", "lantern", "fireworks"]) assert.ok(seasonal.includes(id), id);
  for (const tag of ["Cosy", "Bold", "Seasonal", "Accessible"]) assert.ok(G.filter({ query: tag.toLowerCase() }).length >= 5, tag);
});

test("accessible accents never lean on red against green", () => {
  const acc = newThemes().filter((t) => t.tags.includes("Accessible"));
  for (const t of acc) {
    for (const p of [t.theme.colours, t.theme.darkColours]) {
      const h = hue(p.accent);
      if (h === null) continue;
      assert.ok(!(h >= 70 && h <= 170), t.id + " accent is not green: " + p.accent);
      assert.ok(!(h < 15 || h > 345), t.id + " accent is not pure red: " + p.accent);
    }
  }
  // The high contrast pair reaches well past the usual text rule.
  for (const id of ["clearContrast", "warmContrast"]) {
    const t = G.get(id).theme;
    assert.ok(CO.colour.contrast(t.colours.text, t.colours.bg) >= 15, id + " light");
    assert.ok(CO.colour.contrast(t.darkColours.text, t.darkColours.bg) >= 15, id + " dark");
  }
});

test("the new themes are varied, not a row of near identical blues", () => {
  const all = newThemes();
  const accents = all.map((t) => t.theme.colours.accent);
  assert.equal(new Set(accents).size, all.length);
  const blues = accents.filter((a) => hue(a) !== null && hue(a) >= 190 && hue(a) < 250).length;
  assert.ok(blues <= 6, "blues " + blues);
  // At least eight of twelve hue slices of the colour wheel are used.
  assert.ok(new Set(accents.map((a) => Math.floor((hue(a) || 0) / 30))).size >= 8);
  // Dark accents stay soft rather than neon: light enough to read on the
  // dark page, never close to white.
  for (const t of all) {
    const d = t.theme.darkColours.accent;
    assert.ok(CO.colour.luminance(d) > 0.2 && CO.colour.luminance(d) < 0.85, t.id + " dark accent " + d);
  }
});

test("no new theme looks like another one in light or in dark", () => {
  // Two themes read as the same when their pages are close and their
  // accents are close too, so compare colours by distance (a red weighted
  // RGB distance), not by exact strings, in each mode.
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const dist = (a, b) => {
    const x = rgb(a);
    const y = rgb(b);
    const r = (x[0] + y[0]) / 2;
    return Math.sqrt((2 + r / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - r) / 256) * (x[2] - y[2]) ** 2);
  };
  const all = G.list();
  const close = [];
  for (const mode of ["colours", "darkColours"]) {
    for (let i = FIRST_THIRTY.length; i < all.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = all[i].theme[mode];
        const b = all[j].theme[mode];
        if (!a || !b || !a.accent || !b.accent) continue;
        if (dist(a.bg, b.bg) < 12 && dist(a.accent, b.accent) < 24) close.push(mode + " " + all[i].id + " " + all[j].id);
      }
    }
  }
  assert.deepEqual(close, []);
});

test("new names are short, plain and distinct from the first thirty", () => {
  const old = new Set(G.list().slice(0, 30).map((t) => t.name.toLowerCase()));
  for (const t of newThemes()) {
    assert.ok(t.name.length <= 16, t.id);
    assert.ok(!old.has(t.name.toLowerCase()), t.id);
  }
});

test("every new theme round trips through a share code", async () => {
  const globals = { btoa, atob, TextEncoder, TextDecoder, Blob, CompressionStream, DecompressionStream, Uint8Array };
  const C2 = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js",
    "config/schema.js", "core/themeLib.js", "widgets/looks.js", "options/lookFiles.js", "options/shareCodes.js", "options/galleryThemes.js"], globals);
  for (const t of C2.galleryThemes.list().slice(FIRST_THIRTY.length)) {
    const s = C2.themeLib.applyToSettings(C2.schema.defaults(), t.theme);
    const code = await C2.shareCodes.themeCode(s, t.name);
    const back = await C2.shareCodes.readTheme(code);
    assert.equal(back.ok, true, t.id + " " + back.error);
    assert.equal(back.theme.name, t.name);
    assert.deepEqual(plain(back.theme.colours), plain(t.theme.colours), t.id);
    assert.deepEqual(plain(back.theme.darkColours), plain(t.theme.darkColours), t.id);
    assert.equal(back.theme.preset, t.theme.preset, t.id);
  }
});

test("the thirty new themes add at most 12 KB of data, all as seed lines", () => {
  const text = fs.readFileSync(path.join(SRC, "options/galleryThemes.js"), "utf8");
  const lines = text.split("\n").filter((l) => /^\s*"[a-z][A-Za-z0-9]*\|/.test(l));
  assert.equal(lines.length, 60);
  const added = lines.slice(30).join("\n").length;
  assert.ok(added <= 12 * 1024, "added " + added);
  for (const l of lines.slice(30)) assert.doesNotMatch(l, /[0-9a-f]{96}/, l);
});
