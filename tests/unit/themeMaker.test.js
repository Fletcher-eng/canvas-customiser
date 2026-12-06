"use strict";
// Stage 13: the theme maker. One colour and a mood make a whole theme that
// passes every contrast check in light and dark, whatever colour is given.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js",
  "options/galleryThemes.js", "options/themeMaker.js"]);
const M = CO.themeMaker;
const HEX = /^#[0-9a-f]{6}$/;

// A small seeded random, so a failing seed can be replayed.
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function hex(r) {
  return "#" + [0, 0, 0].map(() => Math.floor(r() * 256).toString(16).padStart(2, "0")).join("");
}

function settingsOf(theme, dark) {
  const s = CO.themeLib.applyToSettings(CO.schema.defaults(), theme);
  return dark ? CO.themes.effectiveColours(s, true) : CO.themes.lightPalette(s);
}

function checkTheme(theme, label) {
  assert.equal(CO.themeLib.validateTheme(theme).ok, true, label);
  for (const [which, colours] of [["light", theme.colours], ["dark", theme.darkColours]]) {
    assert.deepEqual(Object.keys(colours), plain(CO.tokens.ROLES), label + " " + which);
    for (const role of CO.tokens.ROLES) {
      const v = colours[role];
      if (v === null) assert.ok(role === "nav" || role === "onNav", label + " " + which + " " + role + " is empty");
      else assert.match(v, HEX, label + " " + which + " " + role);
    }
  }
  // The header is the same shade as the buttons, so a yellow seed never
  // shows a raw header over deepened buttons.
  if (JSON.stringify(theme.colours) !== JSON.stringify(theme.darkColours)) assert.equal(theme.colours.header, theme.colours.accent, label + " header");
  // The dark menu stands apart from the page, even on true black.
  if (theme.darkColours.nav) assert.ok(CO.colour.contrast(theme.darkColours.nav, theme.darkColours.bg) >= 1.05, label + " dark menu");
  for (const dark of [false, true]) {
    const fails = CO.themes.contrastReport(settingsOf(theme, dark));
    assert.deepEqual(plain(fails), [], label + (dark ? " dark" : " light"));
  }
}

const AWFUL = [
  { accent: "#ff0000", tint: "#00ff00" }, { accent: "#00ff00", tint: "#ff0000" }, { accent: "#fefefe" }, { accent: "#ffffff", tint: "#ffffff" },
  { accent: "#010101" }, { accent: "#000000", tint: "#000000" }, { accent: "#808080", tint: "#808080" }, { accent: "#ffff00", tint: "#ffff00" },
  { accent: "#0000ff", tint: "#ff00ff" }, { accent: "not a colour", tint: "url(x)" }, {}, null,
];

test("every made theme passes every contrast check in light and dark, over 300 random seeds and the awful ones", () => {
  const r = rng(13);
  let n = 0;
  for (const base of AWFUL) {
    for (const mood of M.MOODS) {
      for (const menu of M.MENUS) {
        checkTheme(M.make({ ...(base || {}), mood, menu }).theme, JSON.stringify({ base, mood, menu }));
        n++;
      }
    }
  }
  for (let i = 0; i < 320; i++) {
    const seeds = { accent: hex(r), tint: r() < 0.5 ? hex(r) : null, mood: M.MOODS[i % 4], menu: M.MENUS[i % 3] };
    checkTheme(M.make(seeds, "Random " + i).theme, JSON.stringify(seeds));
    n++;
  }
  assert.ok(n >= 300);
});

test("making is deterministic, and different colours make different themes", () => {
  const a = M.make({ accent: "#2f6fb0", mood: "soft", menu: "tinted" }, "A");
  const b = M.make({ accent: "#2f6fb0", mood: "soft", menu: "tinted" }, "A");
  assert.deepEqual(plain(a), plain(b));
  const c = M.make({ accent: "#a83c5a", mood: "soft", menu: "tinted" }, "A");
  assert.notEqual(a.theme.colours.accent, c.theme.colours.accent);
});

test("light and soft follow the device, dark and black stay dark, and black uses the true black preset", () => {
  const light = M.make({ accent: "#2f6fb0", mood: "light" }).theme;
  assert.ok(CO.colour.luminance(light.colours.bg) > 0.8);
  assert.ok(CO.colour.luminance(light.darkColours.bg) < 0.03);
  const soft = M.make({ accent: "#2f6fb0", mood: "soft" }).theme;
  const p = CO.colour.parseToRgba(soft.colours.bg);
  assert.ok(p.r > p.b, "soft is warm");
  const dark = M.make({ accent: "#2f6fb0", mood: "dark" }).theme;
  assert.deepEqual(plain(dark.colours), plain(dark.darkColours));
  assert.ok(CO.colour.luminance(dark.colours.bg) < 0.03);
  const black = M.make({ accent: "#2f6fb0", mood: "black" }).theme;
  assert.equal(black.darkColours.bg, "#000000");
  assert.equal(black.preset, "amoled");
  assert.notEqual(black.darkColours.nav, "#000000");
  // An amber seed: header and buttons share the deepened shade.
  const amber = M.make({ accent: "#c27c00", tint: "#fffaeb" }).theme;
  assert.equal(amber.colours.header, amber.colours.button);
  // Match my school leaves the menu to Canvas in both modes.
  const school = M.make({ accent: "#2f6fb0", menu: "school" }).theme;
  assert.deepEqual([school.colours.nav, school.colours.onNav, school.darkColours.nav], [null, null, null]);
  const neutral = M.make({ accent: "#2f6fb0", menu: "neutral" }).theme;
  assert.equal(neutral.colours.nav, "#2b2f33");
});

test("a plain note says when readability changed the colour, and nothing when it did not", () => {
  assert.equal(M.make({ accent: "#1f5a8f", mood: "light" }).note, "");
  assert.equal(M.make({ accent: "#ffd84d", mood: "light" }).note, "Your colour was deepened so text stays readable.");
  assert.equal(M.make({ accent: "#20124d", mood: "dark" }).note, "Your colour was lightened so it stays readable on the dark page.");
});

test("Start from this reads seeds back from a theme's roles, close to the ones it was made from", () => {
  const r = rng(7);
  for (let i = 0; i < 60; i++) {
    const seeds = { accent: M.STARTERS[i % 8], tint: i % 2 ? null : M.make({ accent: hex(r), mood: "light" }).theme.colours.bg, mood: M.MOODS[i % 4], menu: M.MENUS[i % 3] };
    const made = M.make(seeds).theme;
    const back = M.seedsFrom(made);
    // A light page tinted warm by its accent can read back as Soft; the
    // light page is the same either way, so only the family must match.
    const family = (m) => (m === "soft" ? "light" : m);
    assert.equal(family(back.mood), family(seeds.mood), JSON.stringify(seeds));
    if (!seeds.tint) assert.equal(back.mood, seeds.mood, JSON.stringify(seeds));
    assert.equal(back.menu, seeds.menu, JSON.stringify(seeds));
    assert.equal(back.accent, seeds.mood === "dark" || seeds.mood === "black" ? made.darkColours.accent : made.colours.accent);
    // Made again from what was read back, the theme looks the same.
    const again = M.make(back).theme;
    assert.equal(again.colours.bg, made.colours.bg, JSON.stringify(seeds));
    assert.equal(again.colours.accent, made.colours.accent, JSON.stringify(seeds));
  }
  // Every gallery theme gives usable seeds.
  for (const t of CO.galleryThemes.list()) {
    const s = M.seedsFrom(t.theme);
    assert.match(s.accent, HEX, t.id);
    assert.ok(M.MOODS.includes(s.mood) && M.MENUS.includes(s.menu), t.id);
    checkTheme(M.make(s, t.name).theme, "from " + t.id);
  }
  assert.equal(M.seedsFrom(CO.galleryThemes.get("midnight").theme).mood, "dark");
  assert.equal(M.seedsFrom(CO.galleryThemes.get("pureBlack").theme).mood, "black");
  assert.equal(M.seedsFrom(CO.galleryThemes.get("paper").theme).mood, "soft");
  assert.deepEqual(plain(M.seedsFrom(null)), { accent: "#2f6fb0", tint: null, mood: "light", menu: "school" });
});

test("names are capped at 40 characters and an empty name becomes My theme", () => {
  assert.equal(M.make({}, "x".repeat(80)).theme.name.length, 40);
  assert.equal(M.make({}, "   ").theme.name, "My theme");
  assert.equal(M.make({}).theme.name, "My theme");
  assert.equal(M.make({}, "Biology\u0000 blue").theme.name, "Biology blue");
  // A made theme is small: well under the theme file limit.
  assert.ok(JSON.stringify(M.make({ accent: "#123456" }, "x".repeat(40)).theme).length < 2000);
});

test("Pick for me never gives the same colour twice in a row, and stays in a pleasant range", () => {
  const r = rng(99);
  let prev = null;
  for (let i = 0; i < 200; i++) {
    const c = M.pick(prev, r);
    assert.match(c, HEX);
    assert.notEqual(c, prev);
    const { r: R, g, b } = CO.colour.parseToRgba(c);
    const max = Math.max(R, g, b);
    const min = Math.min(R, g, b);
    assert.ok(max - min >= 60, "not grey: " + c);
    assert.ok(max >= 110 && min <= 200, "not muddy or washed out: " + c);
    prev = c;
  }
  // A random source that always says the same still moves on.
  assert.notEqual(M.pick("#ad3d3d", () => 0), "#ad3d3d");
  assert.notEqual(M.pick(M.pick(null, () => 0), () => 0), M.pick(null, () => 0));
});
