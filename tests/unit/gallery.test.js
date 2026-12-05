"use strict";
// Stage 12: the gallery's small rules (gallery.js): remix names, favourites
// and the snapshot behind Surprise me's undo. The gallery themes and their
// contrast checks are tested with galleryThemes.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js",
  "options/gallery.js"]);
const G = CO.gallery;
const STOCK = JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures/stockThemes.json"), "utf8"));
const byName = (n) => STOCK.find((t) => t.name === n);

test("Undo after Surprise me puts the old look back exactly, and nothing else", () => {
  const before = CO.themeLib.applyToSettings(CO.schema.defaults(), byName("Paper"));
  before.activeThemeId = "stockPaper";
  const snap = G.snapshot(before);
  const after = CO.themeLib.applyToSettings(before, byName("Sunset"));
  after.activeThemeId = "stockSunset";
  after.widgets.enabled = false;
  const back = G.restore(after, snap);
  assert.deepEqual(plain(back.theme), plain(before.theme));
  assert.deepEqual(plain(back.look.font), plain(before.look.font));
  assert.deepEqual(plain(back.look.gradient), plain(before.look.gradient));
  assert.equal(back.appearance.preset, before.appearance.preset);
  assert.equal(back.activeThemeId, "stockPaper");
  // Undo only touches the theme, not what changed elsewhere since.
  assert.equal(back.widgets.enabled, false);
  // The snapshot is a copy, so later changes cannot reach it.
  before.theme.colours.bg = "#000000";
  assert.notEqual(snap.theme.colours.bg, "#000000");
});

test("remix names count up and never pass the name limit", () => {
  assert.equal(G.remixName("Paper"), "Paper remix");
  assert.equal(G.remixName("Paper", ["Paper remix"]), "Paper remix 2");
  assert.equal(G.remixName("Paper", ["Paper remix", "Paper remix 2"]), "Paper remix 3");
  const long = G.remixName("A".repeat(40));
  assert.ok(long.length <= CO.themeLib.MAX_NAME && long.endsWith(" remix"), long);
});

test("favourites keep only theme ids, no repeats, and at most sixty", async () => {
  assert.deepEqual(plain(G.cleanFavourites(["stockRose", "stockRose", "__proto__x", 7, "stock<x>", "a".repeat(41)])), ["stockRose"]);
  assert.equal(G.cleanFavourites(Array.from({ length: 90 }, (_, i) => "stockT" + i)).length, G.MAX_FAVS);
  const store = {};
  const area = { get: async (k) => ({ [k[0]]: store[k[0]] }), set: async (o) => Object.assign(store, o) };
  assert.deepEqual(plain(await G.toggleFavourite(area, "stockMint")), ["stockMint"]);
  assert.deepEqual(plain(await G.toggleFavourite(area, "stockRose")), ["stockMint", "stockRose"]);
  assert.deepEqual(plain(await G.toggleFavourite(area, "stockMint")), ["stockRose"]);
  store[G.FAV_KEY] = "junk";
  assert.deepEqual(plain(await G.readFavourites(area)), []);
});
