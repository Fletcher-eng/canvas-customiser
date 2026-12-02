"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js",
  "core/keys.js", "config/schema.js", "core/themeLib.js"]);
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

function fakeArea() {
  const data = {};
  let writes = 0;
  return {
    data,
    get writes() { return writes; },
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) {
      writes++;
      for (const [k, v] of Object.entries(obj)) data[k] = JSON.parse(JSON.stringify(v));
    },
  };
}

function seq() {
  let n = 0;
  return () => ((n++ * 0.137) % 1);
}

test("library save, list, duplicate, rename and remove", async () => {
  const area = fakeArea();
  const lib = L.createLibrary(area, { random: seq() });
  const id = await lib.save(theme({ name: "Mine" }));
  assert.match(id, /^[a-z0-9]{8}$/);
  let list = await lib.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, id);
  assert.equal(list[0].theme.name, "Mine");
  assert.ok(area.data.themeLibrary[id]);

  const copy = await lib.duplicate(id);
  assert.notEqual(copy, id);
  list = await lib.list();
  assert.equal(list.length, 2);
  assert.equal(list.find((x) => x.id === copy).theme.name, "Mine copy");

  await lib.rename(copy, "Renamed");
  assert.equal(area.data.themeLibrary[copy].name, "Renamed");
  await assert.rejects(lib.rename(copy, "   "));

  await lib.remove(id);
  assert.deepEqual(Object.keys(area.data.themeLibrary), [copy]);
  await assert.rejects(lib.duplicate("nope0000"));
});

test("duplicate cuts a long name to 40 characters", async () => {
  const lib = L.createLibrary(fakeArea(), { random: seq() });
  const id = await lib.save(theme({ name: "y".repeat(40) }));
  const copy = await lib.duplicate(id);
  const t = (await lib.list()).find((x) => x.id === copy).theme;
  assert.equal(t.name.length, 40);
});

test("the 41st save is refused", async () => {
  const area = fakeArea();
  const lib = L.createLibrary(area, { random: Math.random });
  for (let i = 0; i < 40; i++) await lib.save(theme({ name: "T" + i }));
  await assert.rejects(lib.save(theme({ name: "one more" })), /40/);
  assert.equal(Object.keys(area.data.themeLibrary).length, 40);
});

test("a theme that fails validation is never written", async () => {
  const area = fakeArea();
  const lib = L.createLibrary(area, { random: seq() });
  await assert.rejects(lib.save(theme({ colours: { bg: "red;}body{display:none" } })));
  assert.equal(area.writes, 0);
  assert.equal(area.data.themeLibrary, undefined);
});

test("list skips stored entries that are broken", async () => {
  const area = fakeArea();
  area.data.themeLibrary = { abcd1234: theme(), "BAD ID": theme(), zzzz9999: { app: "x" } };
  const list = await L.createLibrary(area).list();
  assert.deepEqual(plain(list.map((x) => x.id)), ["abcd1234"]);
});
