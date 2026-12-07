"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js"]);
const { schema } = CO;

function deepFreeze(o) {
  if (o && typeof o === "object") {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

test("defaults are fresh, complete and valid", () => {
  const a = schema.defaults();
  const b = schema.defaults();
  assert.notEqual(a, b);
  assert.equal(a.schemaVersion, 10);
  assert.equal(schema.VERSION, 10);
  assert.equal(a.enabled, true);
  assert.equal(a.theme.useBrandSeed, true);
  assert.deepEqual(plain(a.domains), []);
  assert.equal(Object.keys(a.theme.colours).length, 16);
  for (const v of Object.values(a.theme.colours)) assert.equal(v, null);
  assert.equal(schema.validate(a).ok, true);
});

test("validate normalises colours and rejects bad ones", () => {
  const s = schema.defaults();
  s.theme.colours.bg = "#ABC";
  const r = schema.validate(s);
  assert.equal(r.ok, true);
  assert.equal(r.value.theme.colours.bg, "#aabbcc");

  const bad = schema.defaults();
  bad.theme.colours.bg = "red;}";
  const r2 = schema.validate(bad);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.includes("theme.colours.bg")));
  assert.equal(r2.value.theme.colours.bg, null);
});

test("validate keeps unknown keys but never prototype keys", () => {
  const s = { ...schema.defaults(), foo: 1 };
  assert.equal(schema.validate(s).value.foo, 1);
  const r = schema.validate(JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.equal(({}).polluted, undefined);
  assert.equal(r.value.polluted, undefined);
  assert.equal(Object.getPrototypeOf(r.value), Object.getPrototypeOf(schema.defaults()));
});

test("validate falls back for a wrong enabled type", () => {
  const r = schema.validate({ ...schema.defaults(), enabled: "yes" });
  assert.equal(r.value.enabled, true);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("enabled")));
});

test("validate keeps at most 20 domains, deduped and valid", () => {
  const domains = Array.from({ length: 25 }, (_, i) => "canvas" + i + ".school.edu");
  assert.equal(schema.validate({ ...schema.defaults(), domains }).value.domains.length, 20);
  const r = schema.validate({ ...schema.defaults(), domains: ["a.edu", "A.edu", "bad host", "b.edu"] });
  assert.deepEqual(plain(r.value.domains), ["a.edu", "b.edu"]);
  assert.ok(r.errors.some((e) => e.includes("domains[2]")));
});

test("migrate runs each step once, in order", () => {
  const order = [];
  const reg = {
    1: (r) => { order.push(1); return { ...r, schemaVersion: 1, a: 1 }; },
    2: (r) => { order.push(2); return { ...r, schemaVersion: 2, b: 2 }; },
  };
  const m = schema.migrate({}, reg, 2);
  assert.deepEqual(order, [1, 2]);
  assert.equal(m.from, 0);
  assert.equal(m.changed, true);
  assert.equal(m.value.a, 1);
  assert.equal(m.value.b, 2);
  assert.equal(m.value.schemaVersion, 2);

  const same = schema.migrate({ schemaVersion: 2 }, reg, 2);
  assert.equal(same.changed, false);
  assert.equal(same.from, 2);

  const newer = { schemaVersion: 3, x: 1 };
  const t = schema.migrate(newer, reg, 2);
  assert.equal(t.tooNew, true);
  assert.equal(t.value, newer);
});

test("migrate treats non objects as invalid and gives defaults", () => {
  for (const raw of [null, "x", [1]]) {
    const m = schema.migrate(raw);
    assert.equal(m.invalid, true);
    assert.deepEqual(plain(m.value), plain(schema.defaults()));
  }
});

test("the real migration fills a legacy object", () => {
  const m = schema.migrate({ theme: { colours: { bg: "#fff" } } });
  assert.equal(m.changed, true);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#ffffff");
  assert.equal(v.value.theme.useBrandSeed, true);
  assert.equal(v.value.enabled, true);
});

test("resetPath restores defaults without mutating", () => {
  const s = schema.defaults();
  s.theme.colours.accent = "#123456";
  s.theme.colours.bg = "#000000";
  s.theme.useBrandSeed = false;
  s.domains = ["a.edu"];
  deepFreeze(s);
  const a = schema.resetPath(s, "theme.colours.accent");
  assert.equal(a.theme.colours.accent, null);
  assert.equal(a.theme.colours.bg, "#000000");
  assert.equal(s.theme.colours.accent, "#123456");
  const t = schema.resetPath(s, "theme");
  assert.deepEqual(plain(t.theme), plain(schema.defaults().theme));
  assert.deepEqual(plain(schema.resetPath(s, "domains").domains), []);
  assert.throws(() => schema.resetPath(s, "theme.nope"), /Unknown setting/);
  assert.throws(() => schema.resetPath(s, "schemaVersion"), /Cannot reset/);
});

test("parseHost accepts plain and pasted hosts", () => {
  const ok = (input, host, covered = false) => {
    const r = schema.parseHost(input);
    assert.equal(r.ok, true, input + " " + r.reason);
    assert.equal(r.host, host);
    assert.equal(r.covered, covered);
  };
  ok("Canvas.MySchool.edu", "canvas.myschool.edu");
  ok(" https://canvas.myschool.edu/courses/12?x=1 ", "canvas.myschool.edu");
  ok("canvas.myschool.edu.", "canvas.myschool.edu");
  ok("canvas.instructure.com", "canvas.instructure.com", true);
  ok("instructure.com", "instructure.com", true);
  ok("instructure.com.evil.com", "instructure.com.evil.com", false);
});

test("parseHost rejects ports, wildcards, ips and junk with a reason", () => {
  const bad = ["canvas.myschool.edu:8443", "*.myschool.edu", "192.168.1.5", "[::1]", "localhost", "cánvas.edu",
    "canvas..edu", "-bad.edu", "", "a".repeat(296) + ".edu", "   ", 42, null];
  for (const b of bad) {
    const r = schema.parseHost(b);
    assert.equal(r.ok, false, String(b));
    assert.equal(typeof r.reason, "string");
    assert.ok(r.reason.length > 0);
    assert.ok(!/[\u2013\u2014]/.test(r.reason));
  }
});

test("isDefaultHost only accepts real instructure hosts", () => {
  assert.equal(schema.isDefaultHost("instructure.com"), true);
  assert.equal(schema.isDefaultHost("school.instructure.com"), true);
  assert.equal(schema.isDefaultHost("instructure.com.evil.com"), false);
  assert.equal(schema.isDefaultHost("evilinstructure.com"), false);
});

function item(over = {}) {
  return { id: "abcd1234", type: "clock", col: 6, row: 2, cols: 3, rows: 2, rail: false, showOn: "dashboard", opacity: 1, config: {}, ...over };
}

function withItems(items) {
  const s = schema.defaults();
  s.widgets.items = items;
  return s;
}

test("version 2 defaults have widgets and a pet", () => {
  const d = schema.defaults();
  assert.deepEqual(plain(d.widgets), { enabled: true, density: "comfortable", motion: "calm", pushPage: true, railWidth: 320, railSticky: true, radius: "round", style: "raised", look: {}, items: [] });
  assert.deepEqual(plain(d.pet), { enabled: false, kind: "cat", name: "Pip", size: 64, speed: 1, followCursor: false, showOn: "everywhere" });
});

test("a version 1 object migrates to the current version and keeps its colours", () => {
  const v1 = { schemaVersion: 1, enabled: true, theme: { useBrandSeed: false, colours: { bg: "#112233" } }, domains: ["a.edu"] };
  const m = schema.migrate(v1);
  assert.equal(m.changed, true);
  assert.equal(m.from, 1);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#112233");
  assert.equal(v.value.theme.useBrandSeed, false);
  assert.deepEqual(plain(v.value.domains), ["a.edu"]);
  assert.deepEqual(plain(v.value.widgets), plain(schema.defaults().widgets));
  assert.deepEqual(plain(v.value.pet), plain(schema.defaults().pet));
});

test("validate clamps widget cells to whole numbers inside 12 columns without an error", () => {
  const r = schema.validate(withItems([item({ cols: 5000, rows: 0, col: -5, row: 9.6, opacity: 0 })]));
  assert.equal(r.ok, true, r.errors.join());
  const it = r.value.widgets.items[0];
  assert.equal(it.cols, 12);
  assert.equal(it.rows, 1);
  assert.equal(it.col, 0);
  assert.equal(it.row, 10);
  assert.equal(it.opacity, 0.2);
  // A span that would run past the right edge moves the item left.
  const edge = schema.validate(withItems([item({ col: 11, cols: 4, rows: 30, row: 5000 })])).value.widgets.items[0];
  assert.deepEqual([edge.col, edge.cols, edge.rows, edge.row], [8, 4, 24, 999]);
});

test("validate drops a non number field with a field error", () => {
  const r = schema.validate(withItems([item({ col: "left" })]));
  assert.ok(r.errors.includes("widgets.items[0].col"));
  assert.equal(r.value.widgets.items.length, 1);
  assert.equal(typeof r.value.widgets.items[0].col, "number");
});

test("validate drops the old pixel fields of an item", () => {
  const r = schema.validate(withItems([item({ x: 0.5, y: 0.5, w: 300, h: 200 })]));
  const it = r.value.widgets.items[0];
  for (const k of ["x", "y", "w", "h"]) assert.ok(!(k in it), k);
  assert.deepEqual(Object.keys(it).sort(), ["col", "cols", "config", "id", "opacity", "rail", "row", "rows", "showOn", "type"]);
});

test("validate drops bad and duplicate items", () => {
  const r = schema.validate(withItems([item({ type: "bad type!" }), item(), item(), "junk", item({ id: "A!" })]));
  assert.equal(r.value.widgets.items.length, 1);
  assert.ok(r.errors.includes("widgets.items[0]"));
  assert.ok(r.errors.includes("widgets.items[2]"));
  assert.ok(r.errors.includes("widgets.items[3]"));
  assert.ok(r.errors.includes("widgets.items[4]"));
});

test("validate keeps at most 30 widgets", () => {
  const items = Array.from({ length: 31 }, (_, i) => item({ id: "item" + i }));
  const r = schema.validate(withItems(items));
  assert.equal(r.value.widgets.items.length, 30);
  assert.ok(r.errors.includes("widgets.items"));
  const huge = Array.from({ length: 1000 }, (_, i) => item({ id: "item" + i }));
  assert.equal(schema.validate(withItems(huge)).value.widgets.items.length, 30);
});

test("validate empties an oversize or odd widget config", () => {
  const r = schema.validate(withItems([item({ config: { text: "x".repeat(5000) } })]));
  assert.deepEqual(plain(r.value.widgets.items[0].config), {});
  assert.ok(r.errors.includes("widgets.items[0].config"));
  const r2 = schema.validate(withItems([item({ config: [1, 2] })]));
  assert.deepEqual(plain(r2.value.widgets.items[0].config), {});
  const r3 = schema.validate(withItems([item({ config: JSON.parse('{"a":1,"__proto__":{"polluted":true}}') })]));
  assert.deepEqual(plain(r3.value.widgets.items[0].config), { a: 1 });
  assert.equal(({}).polluted, undefined);
});

test("validate checks showOn, density, motion, pushPage and enabled", () => {
  const s = withItems([item({ showOn: "nowhere" })]);
  s.widgets.density = "huge";
  s.widgets.motion = "fast";
  s.widgets.pushPage = "yes";
  s.widgets.enabled = "yes";
  s.widgets.grid = 8;
  const r = schema.validate(s);
  assert.equal(r.value.widgets.items[0].showOn, "dashboard");
  assert.equal(r.value.widgets.density, "comfortable");
  assert.equal(r.value.widgets.motion, "calm");
  assert.equal(r.value.widgets.pushPage, true);
  assert.equal(r.value.widgets.enabled, true);
  assert.ok(!("grid" in r.value.widgets), "the old snap grid is gone");
  for (const e of ["widgets.items[0].showOn", "widgets.density", "widgets.motion", "widgets.pushPage", "widgets.enabled"]) assert.ok(r.errors.includes(e), e);
  const ok = schema.validate(withItems([item({ showOn: "everywhere" })]));
  assert.equal(ok.value.widgets.items[0].showOn, "everywhere");
  for (const density of ["cosy", "comfortable", "roomy"]) {
    for (const motion of ["full", "calm", "off"]) {
      const t = schema.defaults();
      Object.assign(t.widgets, { density, motion, pushPage: false });
      const v = schema.validate(t);
      assert.equal(v.ok, true, v.errors.join());
      assert.deepEqual([v.value.widgets.density, v.value.widgets.motion, v.value.widgets.pushPage], [density, motion, false]);
    }
  }
});

test("validate trims, clamps and defaults the pet", () => {
  const s = schema.defaults();
  s.pet = { enabled: true, kind: "dog", name: "  Pip  ", size: 500, speed: 0.1, followCursor: true, showOn: "dashboard" };
  const r = schema.validate(s);
  assert.equal(r.value.pet.name, "Pip");
  assert.equal(r.value.pet.kind, "cat");
  assert.ok(r.errors.includes("pet.kind"));
  assert.equal(r.value.pet.size, 160);
  assert.equal(r.value.pet.speed, 0.5);
  assert.equal(r.value.pet.enabled, true);
  assert.equal(r.value.pet.followCursor, true);
  assert.equal(r.value.pet.showOn, "dashboard");
  s.pet = { name: "x".repeat(40) };
  assert.equal(schema.validate(s).value.pet.name.length, 24);
});

test("validateWidgetData checks keys and sizes", () => {
  const good = schema.validateWidgetData({ abcd1234: { text: "hi" } });
  assert.equal(good.ok, true);
  assert.deepEqual(plain(good.value), { abcd1234: { text: "hi" } });
  const badKey = schema.validateWidgetData({ "bad key": { text: "hi" } });
  assert.equal(badKey.ok, false);
  assert.deepEqual(plain(badKey.value), {});
  const big = schema.validateWidgetData({ abcd1234: { text: "x".repeat(25000) } });
  assert.equal(big.ok, false);
  assert.deepEqual(plain(big.value), {});
  const proto = schema.validateWidgetData(JSON.parse('{"__proto__":{"polluted":true},"abcd1234":{"a":1}}'));
  assert.deepEqual(plain(proto.value), { abcd1234: { a: 1 } });
  assert.equal(({}).polluted, undefined);
  assert.equal(schema.validateWidgetData("nope").ok, false);
  const many = {};
  for (let i = 0; i < 31; i++) many["item" + i] = {};
  const r = schema.validateWidgetData(many);
  assert.equal(r.ok, false);
  assert.equal(Object.keys(r.value).length, 30);
});

test("a settings object of about 1 MB validates quickly and capped", () => {
  const items = Array.from({ length: 2000 }, (_, i) => item({ id: "big" + i, config: { t: "x".repeat(500) } }));
  const s = withItems(items);
  assert.ok(JSON.stringify(s).length > 1000000);
  const t0 = Date.now();
  const r = schema.validate(s);
  assert.ok(Date.now() - t0 < 500);
  assert.equal(r.value.widgets.items.length, 30);
  assert.ok(JSON.stringify(r.value).length < 30000);
});

function v2Object() {
  const colours = {};
  for (const r of CO.tokens.ROLES) colours[r] = null;
  colours.bg = "#112233";
  colours.link = "#aa0000";
  return {
    schemaVersion: 2, enabled: true, theme: { useBrandSeed: false, colours }, domains: ["a.edu"],
    widgets: { enabled: true, grid: 8, items: [] },
    pet: { enabled: false, kind: "cat", name: "Pip", size: 64, speed: 1, followCursor: false, showOn: "everywhere" },
  };
}

test("a version 2 object migrates to the current version, keeps its colours and gains appearance", () => {
  const m = schema.migrate(v2Object());
  assert.equal(m.changed, true);
  assert.equal(m.from, 2);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#112233");
  assert.equal(v.value.theme.colours.link, "#aa0000");
  assert.equal(v.value.theme.useBrandSeed, false);
  assert.deepEqual(plain(v.value.appearance), {
    mode: "off", preset: "dark",
    schedule: { kind: "device", from: "19:00", to: "07:00", lat: null, lon: null },
    remap: true, darkenTools: true, keepSchoolColours: true, courseAccent: false,
  });
  for (const r of CO.tokens.ROLES) assert.equal(v.value.theme.darkColours[r], null, r);
});

function withAppearance(appearance, darkColours) {
  const s = schema.defaults();
  s.appearance = { ...s.appearance, ...appearance };
  if (darkColours) s.theme.darkColours = { ...s.theme.darkColours, ...darkColours };
  return s;
}

test("appearance fields are checked one by one", () => {
  const bad = schema.validate(withAppearance({ mode: "sometimes", preset: "neon", remap: "yes", darkenTools: 1, keepSchoolColours: "no" }));
  assert.equal(bad.ok, false);
  for (const e of ["appearance.mode", "appearance.preset", "appearance.remap", "appearance.darkenTools", "appearance.keepSchoolColours"]) {
    assert.ok(bad.errors.includes(e), e);
  }
  assert.equal(bad.value.appearance.mode, "off");
  assert.equal(bad.value.appearance.preset, "dark");
  assert.equal(bad.value.appearance.remap, true);
  assert.equal(bad.value.appearance.darkenTools, true);
  assert.equal(bad.value.appearance.keepSchoolColours, true);

  const good = schema.validate(withAppearance({ mode: "schedule", preset: "amoled", remap: false, darkenTools: false,
    schedule: { kind: "sunset", from: "6:30", to: "22:15", lat: -33.9, lon: 151.2 } }));
  assert.equal(good.ok, true, good.errors.join());
  assert.equal(good.value.appearance.preset, "amoled");
  assert.deepEqual(plain(good.value.appearance.schedule), { kind: "sunset", from: "6:30", to: "22:15", lat: -33.9, lon: 151.2 });
});

test("schedule times, kind, latitude and longitude fall back with an error", () => {
  const v = schema.validate(withAppearance({ schedule: { kind: "moon", from: "7:5", to: "25:00", lat: 95, lon: -181 } }));
  assert.equal(v.ok, false);
  for (const e of ["appearance.schedule.kind", "appearance.schedule.from", "appearance.schedule.to",
    "appearance.schedule.lat", "appearance.schedule.lon"]) assert.ok(v.errors.includes(e), e);
  assert.deepEqual(plain(v.value.appearance.schedule), { kind: "device", from: "19:00", to: "07:00", lat: null, lon: null });
  const s = schema.validate(withAppearance({ schedule: { lat: "40", lon: NaN } }));
  assert.equal(s.value.appearance.schedule.lat, null);
  assert.equal(s.value.appearance.schedule.lon, null);
  assert.ok(s.errors.includes("appearance.schedule.lat"));
  const edge = schema.validate(withAppearance({ schedule: { kind: "hours", from: "00:00", to: "23:59", lat: 90, lon: -180 } }));
  assert.equal(edge.ok, true, edge.errors.join());
});

test("dark colours are normalised like light ones", () => {
  const v = schema.validate(withAppearance({}, { accent: "#F00", link: "rgb(1, 2, 3)", text: "banana" }));
  assert.equal(v.value.theme.darkColours.accent, "#ff0000");
  assert.equal(v.value.theme.darkColours.link, "#010203");
  assert.equal(v.value.theme.darkColours.text, null);
  assert.ok(v.errors.includes("theme.darkColours.text"));
});

test("hostile appearance values cannot add prototype keys", () => {
  const raw = JSON.parse('{"appearance":{"__proto__":{"x":1},"schedule":{"__proto__":{"y":1}}}}');
  const v = schema.validate(raw);
  assert.equal(v.value.appearance.x, undefined);
  assert.equal({}.x, undefined);
  assert.equal(v.value.appearance.schedule.y, undefined);
});

function v3Object() {
  const s = schema.defaults();
  delete s.look;
  delete s.activeThemeId;
  s.schemaVersion = 3;
  s.theme.colours.bg = "#112233";
  s.appearance.mode = "on";
  s.appearance.preset = "dim";
  return s;
}

test("a version 3 object migrates to the current version, keeps colours and appearance, gains look", () => {
  const m = schema.migrate(v3Object());
  assert.equal(m.changed, true);
  assert.equal(m.from, 3);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#112233");
  assert.equal(v.value.appearance.mode, "on");
  assert.equal(v.value.appearance.preset, "dim");
  assert.equal(v.value.activeThemeId, null);
  assert.deepEqual(plain(v.value.look), plain(schema.defaults().look));
});

test("look defaults match the shared types", () => {
  const l = schema.defaults().look;
  assert.equal(l.gradient.enabled, false);
  assert.equal(l.gradient.target, "nav");
  assert.equal(l.gradient.angle, 90);
  assert.equal(l.gradient.speed, 0);
  assert.equal(l.gradient.stops.length, 2);
  assert.deepEqual(plain(l.background), { enabled: false, blur: 0, opacity: 1, overlayColour: "#000000", overlayOpacity: 0.35, fit: "cover" });
  assert.deepEqual(plain(l.font), { family: "", source: "system", size: 100, weight: 0, lineHeight: 0 });
});

test("font family accepts plain names and refuses css characters", () => {
  for (const family of ["Open Sans", "Georgia", "Trebuchet MS", "St. Mark's_1"]) {
    const s = schema.defaults();
    s.look.font.family = family;
    const r = schema.validate(s);
    assert.equal(r.ok, true, family);
    assert.equal(r.value.look.font.family, family);
  }
  for (const family of ["A;b", 'x"y', "a{b}", "x".repeat(61), "a\\b", 5]) {
    const s = schema.defaults();
    s.look.font.family = family;
    const r = schema.validate(s);
    assert.equal(r.ok, false, String(family));
    assert.ok(r.errors.includes("look.font.family"));
    assert.equal(r.value.look.font.family, "");
  }
});

test("look numbers are range checked", () => {
  const s = schema.defaults();
  s.look.font = { family: "", source: "google", size: 500, weight: 650, lineHeight: 9 };
  s.look.background = { enabled: true, blur: 99, opacity: 0, overlayColour: "#abc", overlayOpacity: 5, fit: "contain" };
  s.look.gradient = { ...s.look.gradient, angle: -5, speed: 10, target: "navAndWidgets" };
  const r = schema.validate(s);
  assert.equal(r.value.look.font.size, 140);
  assert.equal(r.value.look.font.weight, 700);
  assert.equal(r.value.look.font.lineHeight, 2);
  assert.equal(r.value.look.font.source, "google");
  assert.equal(r.value.look.background.blur, 30);
  assert.equal(r.value.look.background.opacity, 0.1);
  assert.equal(r.value.look.background.overlayColour, "#aabbcc");
  assert.equal(r.value.look.background.overlayOpacity, 0.9);
  assert.equal(r.value.look.background.fit, "contain");
  assert.equal(r.value.look.gradient.angle, 0);
  assert.equal(r.value.look.gradient.speed, 3);
  assert.equal(r.value.look.gradient.target, "navAndWidgets");

  const bad = schema.defaults();
  bad.look = { font: { source: "web", weight: "bold" }, background: { overlayColour: "red;}", fit: "tile", enabled: "yes" }, gradient: "x" };
  bad.activeThemeId = "has space";
  const rb = schema.validate(bad);
  assert.equal(rb.ok, false);
  for (const e of ["look.font.source", "look.font.weight", "look.background.overlayColour", "look.background.fit", "look.background.enabled", "look.gradient", "activeThemeId"]) {
    assert.ok(rb.errors.includes(e), e + " in " + rb.errors.join());
  }
  assert.deepEqual(plain(rb.value.look), plain(schema.defaults().look));
  assert.equal(rb.value.activeThemeId, null);
});

test("activeThemeId keeps a library or stock id", () => {
  for (const id of ["abcd1234", "stockMidnight"]) {
    const s = schema.defaults();
    s.activeThemeId = id;
    assert.equal(schema.validate(s).value.activeThemeId, id);
  }
});

function v4Object() {
  const s = schema.defaults();
  delete s.grades;
  delete s.feeds;
  s.schemaVersion = 4;
  s.theme.colours.bg = "#223344";
  s.activeThemeId = "stockMidnight";
  s.look.font.family = "Georgia";
  return s;
}

test("a version 4 object migrates to version 5, keeps everything, gains grades and feeds", () => {
  const m = schema.migrate(v4Object());
  assert.equal(m.changed, true);
  assert.equal(m.from, 4);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#223344");
  assert.equal(v.value.activeThemeId, "stockMidnight");
  assert.equal(v.value.look.font.family, "Georgia");
  assert.deepEqual(plain(v.value.grades), plain(schema.defaults().grades));
  assert.deepEqual(plain(v.value.feeds), []);
});

test("grade defaults match the shared types", () => {
  const g = schema.defaults().grades;
  assert.equal(g.scale, "standard4");
  assert.deepEqual(plain(g.cutoffs), { "A+": 97, A: 93, "A-": 90, "B+": 87, B: 83, "B-": 80, "C+": 77, C: 73, "C-": 70, "D+": 67, D: 63, "D-": 60, F: 0 });
  assert.deepEqual(plain(g.courseOverrides), {});
  assert.equal(g.recordHistory, false);
  assert.equal(schema.validate(schema.defaults()).ok, true);
});

test("cutoffs out of order or out of range fall back to the defaults with an error", () => {
  for (const change of [{ B: 95 }, { A: 130 }, { "C-": "70" }, { "D+": -1 }]) {
    const s = schema.defaults();
    Object.assign(s.grades.cutoffs, change);
    const r = schema.validate(s);
    assert.equal(r.ok, false, JSON.stringify(change));
    assert.ok(r.errors.includes("grades.cutoffs"));
    assert.deepEqual(plain(r.value.grades.cutoffs), plain(schema.defaults().grades.cutoffs));
  }
  const good = schema.defaults();
  Object.assign(good.grades.cutoffs, { "A+": 100, A: 90, "A-": 90 });
  const r = schema.validate(good);
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(r.value.grades.cutoffs.A, 90);
});

test("grade scale, custom points and history switch are checked", () => {
  const s = schema.defaults();
  s.grades.scale = "custom";
  s.grades.customPoints = { A: 4.5, B: 99, Q: 1, C: "x" };
  s.grades.recordHistory = true;
  const r = schema.validate(s);
  assert.equal(r.value.grades.scale, "custom");
  assert.equal(r.value.grades.customPoints.A, 4.5);
  assert.equal(r.value.grades.customPoints.B, 10);
  assert.equal(r.value.grades.customPoints.Q, undefined);
  assert.ok(r.errors.includes("grades.customPoints.C"));
  assert.equal(r.value.grades.recordHistory, true);
  const bad = schema.defaults();
  bad.grades.scale = "nine";
  bad.grades.recordHistory = "yes";
  const rb = schema.validate(bad);
  assert.equal(rb.value.grades.scale, "standard4");
  assert.equal(rb.value.grades.recordHistory, false);
  assert.ok(rb.errors.includes("grades.scale"));
  assert.ok(rb.errors.includes("grades.recordHistory"));
});

test("course overrides keep digit ids only, clamp credits and stop at 40", () => {
  const s = schema.defaults();
  for (let i = 0; i < 41; i++) s.grades.courseOverrides[String(1000 + i)] = { credits: 1, kind: "regular" };
  const r = schema.validate(s);
  assert.equal(Object.keys(r.value.grades.courseOverrides).length, 40);
  assert.ok(r.errors.includes("grades.courseOverrides"));
  const t = schema.defaults();
  t.grades.courseOverrides = { 101: { credits: 50, kind: "ap" }, 102: { credits: 0.1, kind: "honors" }, abc: { credits: 1, kind: "regular" }, 103: { credits: 1, kind: "magic" } };
  const rt = schema.validate(t);
  assert.deepEqual(plain(rt.value.grades.courseOverrides["101"]), { credits: 10, kind: "ap" });
  assert.deepEqual(plain(rt.value.grades.courseOverrides["102"]), { credits: 0.5, kind: "honors" });
  assert.equal(rt.value.grades.courseOverrides.abc, undefined);
  assert.deepEqual(plain(rt.value.grades.courseOverrides["103"]), { credits: 1, kind: "regular" });
  assert.ok(rt.errors.includes("grades.courseOverrides.abc"));
  assert.ok(rt.errors.includes("grades.courseOverrides.103.kind"));
});

test("a feed with a url loses it and reports feeds[i].url", () => {
  const s = schema.defaults();
  s.feeds = [
    { id: "abcd1234", name: "Classroom", enabled: true },
    { id: "efgh5678", name: "Club", enabled: false, url: "https://calendar.example.com/private-secret123/basic.ics" },
  ];
  const r = schema.validate(s);
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("feeds[1].url"));
  assert.deepEqual(plain(r.value.feeds), [
    { id: "abcd1234", name: "Classroom", enabled: true },
    { id: "efgh5678", name: "Club", enabled: false },
  ]);
  assert.ok(!JSON.stringify(r.value).includes("secret123"));
});

test("feeds are checked and limited to 10", () => {
  const s = schema.defaults();
  s.feeds = Array.from({ length: 12 }, (_, i) => ({ id: "feed" + String(i).padStart(4, "0"), name: "Feed " + i, enabled: true }));
  const r = schema.validate(s);
  assert.equal(r.value.feeds.length, 10);
  assert.ok(r.errors.includes("feeds"));
  const t = schema.defaults();
  t.feeds = [{ id: "BAD", name: "x", enabled: true }, { id: "abcd1234", name: "", enabled: true }, { id: "abcd1235", name: "y".repeat(60), enabled: "no" }, "x"];
  const rt = schema.validate(t);
  assert.equal(rt.value.feeds.length, 1);
  assert.equal(rt.value.feeds[0].name.length, 40);
  assert.equal(rt.value.feeds[0].enabled, true);
  for (const e of ["feeds[0]", "feeds[1]", "feeds[2].enabled", "feeds[3]"]) assert.ok(rt.errors.includes(e), e);
});

test("secret storage keys never survive inside settings", () => {
  const s = { ...schema.defaults(), feedSecrets: { abcd1234: "https://x.example.com/s" }, feedEvents: {}, gradeHistory: {} };
  const r = schema.validate(s);
  for (const k of ["feedSecrets", "feedEvents", "gradeHistory"]) assert.equal(r.value[k], undefined, k);
});

test("grades can be reset on their own", () => {
  const s = schema.defaults();
  s.grades.scale = "five";
  s.grades.recordHistory = true;
  const out = schema.resetPath(s, "grades");
  assert.deepEqual(plain(out.grades), plain(schema.defaults().grades));
});

function v5Object() {
  const s = schema.defaults();
  delete s.layout;
  delete s.privacy;
  delete s.shortcuts;
  delete s.bookmarks;
  s.schemaVersion = 5;
  s.theme.colours.bg = "#223344";
  s.grades.scale = "five";
  s.feeds = [{ id: "abcd1234", name: "Class", enabled: true }];
  return s;
}

test("a version 5 object migrates to version 6, keeps everything, gains layout, privacy, shortcuts and bookmarks", () => {
  const m = schema.migrate(v5Object());
  assert.equal(m.changed, true);
  assert.equal(m.from, 5);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#223344");
  assert.equal(v.value.grades.scale, "five");
  assert.equal(v.value.feeds.length, 1);
  assert.deepEqual(plain(v.value.layout), plain(schema.defaults().layout));
  assert.deepEqual(plain(v.value.privacy), plain(schema.defaults().privacy));
  assert.deepEqual(plain(v.value.shortcuts), plain(schema.defaults().shortcuts));
  assert.deepEqual(plain(v.value.bookmarks), []);
  const odd = v5Object();
  odd.bookmarks = "nope";
  assert.deepEqual(plain(schema.migrate(odd).value.bookmarks), []);
});

test("stage 5 defaults match the shared types", () => {
  const d = schema.defaults();
  assert.deepEqual(plain(d.layout), { minimalNav: false, hideLogo: false, hideHelp: false, hideRightSide: false, hideCanvasTodo: false, hideBreadcrumbs: false, focusMode: false, compact: false, backToTop: true });
  assert.deepEqual(plain(d.privacy), { enabled: false, blurNames: true, blurGrades: true, blurAmount: 6 });
  assert.deepEqual(plain(d.shortcuts), { search: "Mod+K", privacy: "Alt+P", focus: "Alt+F", edit: "Alt+E", top: "" });
  assert.deepEqual(plain(d.bookmarks), []);
});

test("layout and privacy switches are checked and blurAmount is clamped", () => {
  const s = schema.defaults();
  s.layout.focusMode = true;
  s.layout.compact = "yes";
  s.privacy.enabled = true;
  s.privacy.blurAmount = 40;
  const r = schema.validate(s);
  assert.equal(r.value.layout.focusMode, true);
  assert.equal(r.value.layout.compact, false);
  assert.ok(r.errors.includes("layout.compact"));
  assert.equal(r.value.privacy.enabled, true);
  assert.equal(r.value.privacy.blurAmount, 14);
  const low = schema.defaults();
  low.privacy.blurAmount = 0;
  assert.equal(schema.validate(low).value.privacy.blurAmount, 2);
  const bad = schema.defaults();
  bad.privacy.blurAmount = "6";
  const rb = schema.validate(bad);
  assert.equal(rb.value.privacy.blurAmount, 6);
  assert.ok(rb.errors.includes("privacy.blurAmount"));
});

test("shortcuts are normalised, an empty one is kept and a bad one falls back with an error", () => {
  const s = schema.defaults();
  s.shortcuts = { search: "shift+mod+k", privacy: "", focus: "K", edit: 5, top: "F2", extra: "Mod+J" };
  const r = schema.validate(s);
  assert.equal(r.value.shortcuts.search, "Mod+Shift+K");
  assert.equal(r.value.shortcuts.privacy, "");
  assert.equal(r.value.shortcuts.focus, "Alt+F");
  assert.equal(r.value.shortcuts.edit, "Alt+E");
  assert.equal(r.value.shortcuts.top, "F2");
  assert.equal(r.value.shortcuts.extra, undefined);
  assert.ok(r.errors.includes("shortcuts.focus"));
  assert.ok(r.errors.includes("shortcuts.edit"));
  assert.ok(r.errors.includes("shortcuts.extra"));
});

test("bookmarks keep https URLs and paths, and drop bad ones with an error", () => {
  const s = schema.defaults();
  s.bookmarks = [
    { id: "abcd1234", title: " Library ", url: "https://library.example.edu/search" },
    { id: "abcd1235", title: "Bad", url: "javascript:alert(1)" },
    { id: "abcd1236", title: "Grades", url: "/grades" },
    { id: "abcd1234", title: "Twice", url: "/x" },
    { id: "abcd1237", title: "Data", url: "data:text/html,hi" },
    { id: "abcd1238", title: "Space", url: "/a b" },
    { id: "abcd1239", title: "Other host", url: "//evil.test/x" },
    { id: "abcd1240", title: "", url: "/y" },
    { id: "abcd1241", title: "Long", url: "/" + "a".repeat(500) },
    { id: "abcd1242", title: "Plain http", url: "http://example.edu/" },
    { id: "BAD", title: "Bad id", url: "/z" },
    { id: "abcd1243", title: "x".repeat(80), url: "https://example.edu/" },
    { id: "abcd1244", title: "Back slash", url: "/\\evil.test" },
  ];
  const r = schema.validate(s);
  assert.deepEqual(plain(r.value.bookmarks.map((b) => b.id)), ["abcd1234", "abcd1236", "abcd1243"]);
  assert.equal(r.value.bookmarks[0].title, "Library");
  assert.equal(r.value.bookmarks[2].title.length, 60);
  for (const i of [1, 3, 4, 5, 6, 7, 8, 9, 10, 12]) assert.ok(r.errors.includes("bookmarks[" + i + "]"), String(i));
  assert.equal(schema.validBookmarkUrl("https://a.example/"), true);
  assert.equal(schema.validBookmarkUrl("javascript:alert(1)"), false);
});

test("bookmarks stop at 50", () => {
  const s = schema.defaults();
  s.bookmarks = [];
  for (let i = 0; i < 51; i++) s.bookmarks.push({ id: "bm" + String(i).padStart(6, "0"), title: "B" + i, url: "/b" + i });
  const r = schema.validate(s);
  assert.equal(r.value.bookmarks.length, 50);
  assert.ok(r.errors.includes("bookmarks"));
});

test("stage 5 settings reset one block at a time", () => {
  const s = schema.validate(schema.defaults()).value;
  s.layout.focusMode = true;
  s.privacy.enabled = true;
  s.shortcuts.search = "";
  s.bookmarks = [{ id: "abcd1234", title: "A", url: "/a" }];
  for (const key of ["layout", "privacy", "shortcuts", "bookmarks"]) {
    const out = schema.resetPath(s, key);
    assert.deepEqual(plain(out[key]), plain(schema.defaults()[key]), key);
  }
});

function v6Object() {
  const s = schema.defaults();
  delete s.custom;
  delete s.profile;
  s.schemaVersion = 6;
  s.theme.colours.bg = "#334455";
  s.layout.focusMode = true;
  s.bookmarks = [{ id: "bkmk0001", title: "Home", url: "/" }];
  return s;
}

test("a version 6 object migrates to the current version, keeps everything, gains custom and profile", () => {
  const m = schema.migrate(v6Object());
  assert.equal(m.changed, true);
  assert.equal(m.from, 6);
  assert.equal(m.value.schemaVersion, schema.VERSION);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#334455");
  assert.equal(v.value.layout.focusMode, true);
  assert.equal(v.value.bookmarks.length, 1);
  assert.deepEqual(plain(v.value.custom), { cssEnabled: true, jsEnabled: false });
  assert.deepEqual(plain(v.value.profile), { activeId: null, courseMap: {} });
});

// Stage 9A: keep the school's colours in dark mode.
function v7Object() {
  const s = schema.defaults();
  delete s.appearance.keepSchoolColours;
  s.schemaVersion = 7;
  s.theme.colours.bg = "#334455";
  s.appearance.mode = "on";
  s.appearance.preset = "amoled";
  s.custom.jsEnabled = true;
  return s;
}

test("a version 7 object migrates to version 8, keeps everything, gains keepSchoolColours on", () => {
  const raw = v7Object();
  const m = schema.migrate(raw, schema.MIGRATIONS, 8);
  assert.equal(m.changed, true);
  assert.equal(m.from, 7);
  assert.equal(m.value.schemaVersion, 8);
  assert.equal(m.value.appearance.keepSchoolColours, true);
  assert.ok(!("keepSchoolColours" in raw.appearance), "the stored object is not changed in place");
  // Validation only takes the current version, so the full chain is checked.
  const v = schema.validate(schema.migrate(raw).value);
  assert.equal(v.value.appearance.keepSchoolColours, true);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#334455");
  assert.equal(v.value.appearance.mode, "on");
  assert.equal(v.value.appearance.preset, "amoled");
  assert.equal(v.value.custom.jsEnabled, true);
  // The step itself, run alone, and on an odd appearance value.
  assert.equal(schema.MIGRATIONS[8](v7Object()).appearance.keepSchoolColours, true);
  assert.equal(schema.MIGRATIONS[8]({ ...v7Object(), appearance: "odd" }).appearance, "odd");
});

test("keepSchoolColours is checked, kept when off and reset on its own", () => {
  const off = schema.validate(withAppearance({ keepSchoolColours: false }));
  assert.equal(off.ok, true, off.errors.join());
  assert.equal(off.value.appearance.keepSchoolColours, false);
  const bad = schema.validate(withAppearance({ keepSchoolColours: null }));
  assert.ok(bad.errors.includes("appearance.keepSchoolColours"));
  assert.equal(bad.value.appearance.keepSchoolColours, true);
  const reset = schema.resetPath(off.value, "appearance.keepSchoolColours");
  assert.equal(reset.appearance.keepSchoolColours, true);
  assert.equal(reset.appearance.mode, off.value.appearance.mode);
  // A version 8 object stays as it is.
  const same = schema.migrate(off.value);
  assert.equal(same.changed, false);
  assert.equal(same.value.appearance.keepSchoolColours, false);
});

test("custom and profile are validated", () => {
  const s = schema.defaults();
  s.custom = { cssEnabled: false, jsEnabled: "yes" };
  s.profile = { activeId: "abcd1234", courseMap: { 101: "abcd1234", abc: "abcd1234", 202: "BAD!", __proto__: null } };
  const v = schema.validate(s);
  assert.equal(v.ok, false);
  assert.ok(v.errors.includes("custom.jsEnabled"), v.errors.join());
  assert.ok(v.errors.some((e) => e.startsWith("profile.courseMap.abc")), v.errors.join());
  assert.ok(v.errors.some((e) => e.startsWith("profile.courseMap.202")), v.errors.join());
  assert.equal(v.value.custom.cssEnabled, false);
  assert.equal(v.value.custom.jsEnabled, false);
  assert.equal(v.value.profile.activeId, "abcd1234");
  assert.deepEqual(plain(v.value.profile.courseMap), { 101: "abcd1234" });
  const bad = schema.validate({ ...schema.defaults(), profile: { activeId: "<script>", courseMap: {} } });
  assert.ok(bad.errors.includes("profile.activeId"));
  assert.equal(bad.value.profile.activeId, null);
});

test("a course map is capped at 60 courses", () => {
  const s = schema.defaults();
  for (let i = 1; i <= 70; i++) s.profile.courseMap[String(i)] = "abcd1234";
  const v = schema.validate(s);
  assert.equal(Object.keys(v.value.profile.courseMap).length, 60);
  assert.ok(v.errors.includes("profile.courseMap"));
});

test("settings never keep custom code or profile keys at the top level", () => {
  const s = { ...schema.defaults(), customCss: [{ css: "x" }], userScriptsData: [{ code: "alert(1)" }], userScriptErrors: [], profiles: {} };
  const v = schema.validate(s);
  for (const k of ["customCss", "userScriptsData", "userScriptErrors", "profiles"]) assert.ok(!(k in v.value), k);
});

// Stage 9B: widgets on a 12 column grid.
function v8Object(grid, items) {
  const s = schema.defaults();
  s.schemaVersion = 8;
  s.widgets = { enabled: true, grid, items };
  s.theme.colours.bg = "#223344";
  return s;
}

const oldItem = (over) => ({ id: "abcd1234", type: "clock", x: 0.5, y: 0.2, w: 320, h: 160, showOn: "everywhere", opacity: 0.8, config: { hour12: false }, ...over });

test("a version 8 object migrates to grid cells and keeps everything else", () => {
  const raw = v8Object(8, [oldItem(), oldItem({ id: "abcd1235", x: 0, y: 0, w: 120, h: 60 })]);
  const m = schema.migrate(raw);
  assert.equal(m.changed, true);
  assert.equal(m.from, 8);
  assert.equal(m.value.schemaVersion, 10);
  assert.equal(raw.widgets.grid, 8, "the stored object is not changed in place");
  assert.equal(raw.widgets.items[0].x, 0.5);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#223344");
  const [a, b] = plain(v.value.widgets.items);
  assert.deepEqual(a, { id: "abcd1234", type: "clock", col: 6, row: 2, cols: 3, rows: 2, rail: false, showOn: "everywhere", opacity: 0.8, config: { hour12: false } });
  assert.deepEqual([b.col, b.row, b.cols, b.rows], [0, 0, 1, 1]);
  assert.deepEqual(plain(v.value.widgets), { ...plain(v.value.widgets), density: "comfortable", motion: "calm", pushPage: true });
  assert.ok(!("grid" in v.value.widgets));
});

test("the old snap grid becomes a density", () => {
  const want = { 4: "cosy", 8: "comfortable", 16: "roomy", 7: "comfortable" };
  for (const [grid, density] of Object.entries(want)) {
    const v = schema.validate(schema.migrate(v8Object(Number(grid), [])).value);
    assert.equal(v.value.widgets.density, density, grid);
  }
});

test("the core migration agrees with gridMath.fromPixels", () => {
  const G = loadCO(["widgets/gridMath.js"]).gridMath;
  const r = (k) => Math.round(Math.random() * k * 1000) / 1000;
  for (let i = 0; i < 200; i++) {
    const old = oldItem({ x: r(1), y: r(1), w: 120 + Math.round(r(680)), h: 60 + Math.round(r(740)) });
    const v = schema.validate(schema.migrate(v8Object(8, [old])).value).value.widgets.items[0];
    assert.deepEqual([v.col, v.row, v.cols, v.rows], Object.values(plain(G.fromPixels(old))), JSON.stringify(old));
  }
});

test("odd old items survive the migration and are cleaned by validation", () => {
  const raw = v8Object(8, [oldItem({ x: "left", w: null }), "junk", oldItem({ id: "abcd1239", x: 9, y: -3, w: 99999, h: 99999 })]);
  const v = schema.validate(schema.migrate(raw).value);
  assert.equal(v.value.widgets.items.length, 2);
  const [a, b] = plain(v.value.widgets.items);
  assert.deepEqual([a.col, a.cols], [0, 1]);
  assert.deepEqual([b.col, b.row, b.cols, b.rows], [0, 0, 12, 24]);
  const odd = schema.migrate({ ...v8Object(8, []), widgets: "odd" }).value;
  assert.equal(schema.validate(odd).value.widgets.density, "comfortable");
});

test("widget density, motion and pushPage reset on their own and round trip through export", () => {
  const s = schema.defaults();
  Object.assign(s.widgets, { density: "roomy", motion: "off", pushPage: false });
  s.widgets.items = [item()];
  const json = JSON.parse(JSON.stringify(s));
  const back = schema.validate(schema.migrate(json).value);
  assert.equal(back.ok, true, back.errors.join());
  assert.deepEqual(plain(back.value.widgets), plain(s.widgets));
  assert.equal(schema.resetPath(s, "widgets.density").widgets.density, "comfortable");
  assert.equal(schema.resetPath(s, "widgets.motion").widgets.motion, "calm");
  const p = schema.resetPath(s, "widgets.pushPage");
  assert.equal(p.widgets.pushPage, true);
  assert.equal(p.widgets.density, "roomy");
  assert.throws(() => schema.resetPath(s, "widgets.grid"), /Unknown setting/);
});

// Stage 9C: the right rail and widget shapes.
test("a version 9 object migrates to 10 with rail false and the shape defaults", () => {
  const s = schema.defaults();
  s.schemaVersion = 9;
  s.widgets = { enabled: true, density: "roomy", motion: "calm", pushPage: false, items: [item(), item({ id: "abcd1235", rail: "yes" })] };
  const m = schema.migrate(JSON.parse(JSON.stringify(s)));
  assert.equal(m.from, 9);
  assert.equal(m.value.schemaVersion, 10);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  const w = plain(v.value.widgets);
  assert.deepEqual([w.density, w.motion, w.pushPage, w.railWidth, w.railSticky, w.radius, w.style], ["roomy", "calm", false, 320, true, "round", "raised"]);
  assert.deepEqual(w.items.map((i) => i.rail), [false, false]);
});

test("validate checks the rail and shape settings", () => {
  const s = schema.defaults();
  Object.assign(s.widgets, { railWidth: 9999, railSticky: false, radius: "pill", style: "glass", items: [item({ rail: true })] });
  const good = schema.validate(s);
  assert.equal(good.ok, true, good.errors.join());
  assert.deepEqual([good.value.widgets.railWidth, good.value.widgets.railSticky, good.value.widgets.radius, good.value.widgets.style], [420, false, "pill", "glass"]);
  assert.equal(good.value.widgets.items[0].rail, true);
  assert.equal(schema.validate({ ...s, widgets: { ...s.widgets, railWidth: 12.4 } }).value.widgets.railWidth, 240);
  for (const radius of schema.RADII) for (const style of schema.STYLES) {
    assert.equal(schema.validate({ ...s, widgets: { ...s.widgets, radius, style } }).ok, true, radius + " " + style);
  }
  const bad = schema.validate({ ...s, widgets: { ...s.widgets, railWidth: "wide", railSticky: 1, radius: "blob", style: "neon" } });
  for (const e of ["widgets.railWidth", "widgets.railSticky", "widgets.radius", "widgets.style"]) assert.ok(bad.errors.includes(e), e);
  assert.deepEqual([bad.value.widgets.railWidth, bad.value.widgets.railSticky, bad.value.widgets.radius, bad.value.widgets.style], [320, true, "round", "raised"]);
  assert.equal(schema.resetPath(good.value, "widgets.railWidth").widgets.railWidth, 320);
  assert.equal(schema.resetPath(good.value, "widgets.style").widgets.radius, "pill");
});

// Stage 10: core passes widgets.look through as a small cleaned object;
// looks.js checks its fields.
test("widgets.look passes through cleaned, size capped, resettable and in exports", () => {
  const s = schema.defaults();
  s.widgets.look = JSON.parse('{"name":"vivid","header":"bar","stripe":true,"opacity":80,"__proto__":{"x":1},"nested":{"constructor":1,"ok":2}}');
  const v = schema.validate(JSON.parse(JSON.stringify(s)));
  assert.equal(v.ok, true, v.errors.join());
  assert.deepEqual(plain(v.value.widgets.look), { name: "vivid", header: "bar", stripe: true, opacity: 80, nested: { ok: 2 } });
  const back = schema.validate(schema.migrate(JSON.parse(JSON.stringify(v.value))).value);
  assert.deepEqual(plain(back.value.widgets.look), plain(v.value.widgets.look));
  assert.deepEqual(plain(schema.resetPath(v.value, "widgets.look").widgets.look), {});
  for (const bad of ["calm", [1, 2], null, { big: "x".repeat(5000) }]) {
    const t = schema.defaults();
    t.widgets.look = bad;
    const r = schema.validate(t);
    assert.ok(r.errors.includes("widgets.look"), JSON.stringify(bad).slice(0, 20));
    assert.deepEqual(plain(r.value.widgets.look), {});
  }
});

test("courseAccent is off by default, checked, kept when on and reset on its own", () => {
  assert.equal(schema.defaults().appearance.courseAccent, false);
  const on = schema.validate(withAppearance({ courseAccent: true }));
  assert.equal(on.ok, true, on.errors.join());
  assert.equal(on.value.appearance.courseAccent, true);
  for (const junk of ["yes", 1, null, {}, []]) {
    const bad = schema.validate(withAppearance({ courseAccent: junk }));
    assert.ok(bad.errors.includes("appearance.courseAccent"), String(junk));
    assert.equal(bad.value.appearance.courseAccent, false);
  }
  const reset = schema.resetPath(on.value, "appearance.courseAccent");
  assert.equal(reset.appearance.courseAccent, false);
  assert.equal(reset.appearance.keepSchoolColours, on.value.appearance.keepSchoolColours);
});

test("courseAccent needs no new schema version: a stored object without it reads as off", () => {
  const old = schema.defaults();
  delete old.appearance.courseAccent;
  const m = schema.migrate(old);
  assert.equal(m.changed, false);
  assert.equal(schema.read(old).appearance.courseAccent, false);
  // An older version still migrates and gains the field.
  assert.equal(schema.read({ ...old, schemaVersion: 7 }).appearance.courseAccent, false);
});
