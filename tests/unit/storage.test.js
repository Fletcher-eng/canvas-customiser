"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/storage.js"]);

function fakeArea(initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  const area = {
    data,
    sets: [],
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) {
      area.sets.push(JSON.parse(JSON.stringify(obj)));
      Object.assign(data, JSON.parse(JSON.stringify(obj)));
    },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
  return area;
}

function fakeTimers() {
  let next = 1;
  const pending = new Map();
  return {
    setTimeout(fn) { const id = next++; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
    runAll() { const fns = [...pending.values()]; pending.clear(); fns.forEach((f) => f()); },
  };
}

function store(area, extra = {}) {
  return CO.createSettingsStore(area, { now: () => 1700000000000, timers: fakeTimers(), ...extra });
}

test("empty storage gives defaults and writes nothing", async () => {
  const area = fakeArea();
  const r = await store(area).load();
  assert.equal(r.status, "defaulted");
  assert.deepEqual(plain(r.settings), plain(CO.schema.defaults()));
  assert.equal(area.sets.length, 0);
});

test("valid stored settings load as ok", async () => {
  const s = CO.schema.defaults();
  s.theme.colours.bg = "#112233";
  const area = fakeArea({ settings: s });
  const r = await store(area).load();
  assert.equal(r.status, "ok");
  assert.equal(r.settings.theme.colours.bg, "#112233");
  assert.equal(area.sets.length, 0);
});

test("legacy settings migrate with a backup first, keeping three", async () => {
  const legacy = { theme: { colours: { bg: "#fff" } } };
  const area = fakeArea({ settings: legacy });
  const st = store(area);
  const r = await st.load();
  assert.equal(r.status, "ok");
  assert.deepEqual(plain(area.data.backups[0].data), legacy);
  assert.equal(area.data.backups[0].schemaVersion, 0);
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.settings.theme.colours.bg, "#ffffff");
  for (let i = 0; i < 3; i++) {
    area.data.settings = { theme: { colours: { bg: "#00000" + i } } };
    await st.load();
  }
  assert.equal(area.data.backups.length, 3);
  assert.equal(area.data.backups[0].data.theme.colours.bg, "#000002");
});

test("settings from a newer version are left alone", async () => {
  const area = fakeArea({ settings: { schemaVersion: 99, x: 1 } });
  const st = store(area);
  const r = await st.load();
  assert.equal(r.status, "tooNew");
  assert.deepEqual(plain(r.settings), plain(CO.schema.defaults()));
  assert.equal(area.sets.length, 0);
  await assert.rejects(st.save(CO.schema.defaults()), /import|reset/i);
  assert.equal(area.sets.length, 0);
  const after = await st.resetAll();
  assert.deepEqual(plain(after), plain(CO.schema.defaults()));
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.backups[0].data.schemaVersion, 99);
});

test("corrupt stored settings give invalid and no write", async () => {
  for (const bad of ["garbage", [1, 2]]) {
    const area = fakeArea({ settings: bad });
    const r = await store(area).load();
    assert.equal(r.status, "invalid");
    assert.equal(area.sets.length, 0);
  }
});

test("saveSoon coalesces rapid calls into one write", async () => {
  const area = fakeArea();
  const timers = fakeTimers();
  const st = store(area, { timers });
  const promises = [];
  for (let i = 1; i <= 5; i++) {
    const s = CO.schema.defaults();
    s.theme.colours.bg = "#00000" + i;
    promises.push(st.saveSoon(s));
  }
  assert.equal(area.sets.length, 0);
  timers.runAll();
  await Promise.all(promises);
  assert.equal(area.sets.length, 1);
  assert.equal(area.sets[0].settings.theme.colours.bg, "#000005");
});

test("save rejects invalid settings", async () => {
  const area = fakeArea();
  const s = CO.schema.defaults();
  s.theme.colours.bg = "nope";
  await assert.rejects(store(area).save(s));
  assert.equal(area.sets.length, 0);
});

test("reset one path backs up and restores the default", async () => {
  const s = CO.schema.defaults();
  s.theme.colours.accent = "#123456";
  s.theme.colours.bg = "#654321";
  const area = fakeArea({ settings: s });
  const next = await store(area).reset("theme.colours.accent");
  assert.equal(next.theme.colours.accent, null);
  assert.equal(next.theme.colours.bg, "#654321");
  assert.equal(area.data.settings.theme.colours.accent, null);
  assert.equal(area.data.backups[0].data.theme.colours.accent, "#123456");
});

test("export has the expected shape and nothing private", async () => {
  const s = CO.schema.defaults();
  s.theme.colours.bg = "#112233";
  const area = fakeArea({ settings: s, safeMode: true, themeCache: { v: 1, css: "x" }, health: {}, backups: [] });
  const out = JSON.parse(await store(area).exportJson());
  assert.equal(out.app, "easel");
  assert.equal(out.exportVersion, 2);
  assert.equal(out.schemaVersion, CO.schema.VERSION);
  assert.deepEqual(plain(out.data), { widgetData: {}, profiles: {} });
  assert.equal(out.exportedAt, new Date(1700000000000).toISOString());
  assert.equal(out.settings.theme.colours.bg, "#112233");
  const text = JSON.stringify(out);
  for (const k of ["safeMode", "themeCache", "health", "backups"]) assert.ok(!text.includes(k), k);
});

test("import restores an export and reports changed sections", async () => {
  const s = CO.schema.defaults();
  s.theme.colours.bg = "#112233";
  const area = fakeArea({ settings: s });
  const st = store(area);
  const file = await st.exportJson();
  const changed = CO.schema.defaults();
  changed.theme.colours.bg = "#999999";
  await st.save(changed);
  const r = await st.importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  assert.deepEqual(plain(r.changed), ["theme"]);
  assert.equal(area.data.settings.theme.colours.bg, "#112233");
  assert.equal(area.data.backups[0].data.theme.colours.bg, "#999999");
});

test("import rejects hostile or broken files without writing", async () => {
  const good = JSON.stringify({ app: "easel", exportVersion: 1, schemaVersion: 1, settings: CO.schema.defaults() });
  const cases = [
    good.replace('"bg":null', '"bg":"red;}body{display:none"'),
    '{"app":"easel","exportVersion":1,"settings":{"__proto__":{"polluted":true}}}',
    '{"__proto__":{"app":"easel"},"app":"easel","exportVersion":1,"settings":{}}',
    " ".repeat(1000001),
    '{"app":"other"}',
    good.replace('"app":"easel"', '"app":"other"'),
    good.replace('"exportVersion":1', '"exportVersion":"1"'),
    "hello",
    JSON.stringify({ app: "easel", exportVersion: 1, settings: { schemaVersion: 99 } }),
  ];
  assert.ok(cases[0].includes("display:none"));
  for (const text of cases) {
    const area = fakeArea();
    const r = await store(area).importJson(text);
    assert.equal(r.ok, false, text.slice(0, 60));
    assert.ok(r.errors.length > 0);
    assert.equal(area.sets.length, 0, text.slice(0, 60));
  }
  assert.equal(({}).polluted, undefined);
});

test("a throwing area becomes a rejected promise", async () => {
  const area = {
    get() { throw new Error("Extension context invalidated."); },
    set() { throw new Error("Extension context invalidated."); },
    remove() { throw new Error("Extension context invalidated."); },
  };
  const st = store(area);
  await assert.rejects(st.load(), /invalidated/);
  await assert.rejects(st.save(CO.schema.defaults()), /invalidated/);
});

// Review part 1 W5: only data of widgets that exist now is exported, so an
// orphaned What if entry (grades) can never ride along.
test("export carries widget data for current widgets only, never What if scores", async () => {
  const s = CO.schema.defaults();
  const w = (id, type) => ({ id, type, x: 0, y: 0, w: 200, h: 100, showOn: "dashboard", opacity: 1, config: {} });
  s.widgets.items = [w("abcd1234", "notes"), w("whatif01", "whatIf")];
  const area = fakeArea({ settings: s, widgetData: { abcd1234: { text: "hello" }, whatif01: { scores: { 1: 9 } }, oldwhat1: { scores: { 2: 3 } } } });
  const out = JSON.parse(await store(area).exportJson());
  assert.deepEqual(out.data, { widgetData: { abcd1234: { text: "hello" } }, profiles: {} });
});

test("a version 1 export imports and leaves widget data alone", async () => {
  const v1 = { schemaVersion: 1, enabled: true, theme: { useBrandSeed: true, colours: { bg: "#123456" } }, domains: [] };
  const file = JSON.stringify({ app: "easel", exportVersion: 1, schemaVersion: 1, settings: v1 });
  const area = fakeArea({ widgetData: { abcd1234: { text: "keep" } } });
  const r = await store(area).importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.settings.theme.colours.bg, "#123456");
  assert.deepEqual(area.data.widgetData, { abcd1234: { text: "keep" } });
});

test("a version 2 export writes widget data", async () => {
  // The note belongs to a widget that exists (see the allow list test).
  const withNote = CO.schema.defaults();
  withNote.widgets.items = [{ id: "abcd1234", type: "notes", x: 0, y: 0, w: 200, h: 100, showOn: "dashboard", opacity: 1, config: {} }];
  const src = fakeArea({ settings: withNote, widgetData: { abcd1234: { text: "note" } } });
  const file = await store(src).exportJson();
  const area = fakeArea({ widgetData: { zzzz9999: { text: "old" } } });
  const r = await store(area).importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  assert.deepEqual(area.data.widgetData, { abcd1234: { text: "note" } });
});

test("an import with hostile widget data writes nothing", async () => {
  const base = { app: "easel", exportVersion: 2, schemaVersion: 2, settings: CO.schema.defaults() };
  const cases = [
    JSON.stringify(base).replace(/}$/, ',"data":{"widgetData":{"__proto__":{"polluted":true}}}}'),
    JSON.stringify({ ...base, data: { widgetData: { abcd1234: { text: "x".repeat(25000) } } } }),
    JSON.stringify({ ...base, data: { widgetData: { "bad key": {} } } }),
    JSON.stringify({ ...base, data: "nope" }),
    JSON.stringify({ ...base, exportVersion: 3 }),
  ];
  for (const text of cases) {
    const area = fakeArea({ widgetData: { abcd1234: { text: "keep" } } });
    const r = await store(area).importJson(text);
    assert.equal(r.ok, false, text.slice(0, 80));
    assert.equal(area.sets.length, 0);
    assert.deepEqual(area.data.widgetData, { abcd1234: { text: "keep" } });
  }
  assert.equal(({}).polluted, undefined);
});

test("reset and resetAll never touch widget data", async () => {
  const area = fakeArea({ settings: CO.schema.defaults(), widgetData: { abcd1234: { text: "keep" } } });
  const st = store(area);
  await st.reset("widgets");
  await st.resetAll();
  assert.deepEqual(area.data.widgetData, { abcd1234: { text: "keep" } });
});

test("resetAll drops the theme cache so open pages clear their mirror", async () => {
  const area = fakeArea({ settings: CO.schema.defaults(), themeCache: { v: 1, css: "x" } });
  await store(area).resetAll();
  assert.equal("themeCache" in area.data, false);
});

test("a version 2 export still imports and gains appearance", async () => {
  const v2 = CO.schema.defaults();
  delete v2.appearance;
  delete v2.theme.darkColours;
  v2.schemaVersion = 2;
  v2.theme.colours.bg = "#123456";
  const area = fakeArea({});
  const r = await store(area).importJson(JSON.stringify({ app: "easel", exportVersion: 2, schemaVersion: 2, settings: v2 }));
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.settings.theme.colours.bg, "#123456");
  assert.equal(area.data.settings.appearance.mode, "off");
});

const SECRET = "https://calendar.example.com/calendar/ical/abc%40group/private-0123456789abcdef/basic.ics";

test("an export never holds feed secrets, feed events or grade history", async () => {
  const s = CO.schema.defaults();
  s.feeds = [{ id: "abcd1234", name: "Classroom", enabled: true }];
  s.grades.scale = "five";
  const area = fakeArea({
    settings: s,
    feedSecrets: { abcd1234: SECRET },
    feedEvents: { abcd1234: { t: 1, events: [{ uid: "u", title: "Private title", start: 1, end: null, allDay: false, location: null }] } },
    gradeHistory: { 101: [{ d: "2026-12-01", s: 91.5 }] },
  });
  const text = await store(area).exportJson();
  for (const bad of ["private-0123456789abcdef", "calendar.example.com", "feedSecrets", "feedEvents", "gradeHistory", "Private title", "91.5"]) {
    assert.ok(!text.includes(bad), bad);
  }
  const out = JSON.parse(text);
  assert.deepEqual(plain(out.settings.feeds), [{ id: "abcd1234", name: "Classroom", enabled: true }]);
  assert.equal(out.settings.grades.scale, "five");
});

test("importing a settings file never writes the secret keys", async () => {
  const area = fakeArea({ settings: CO.schema.defaults(), feedSecrets: { abcd1234: SECRET } });
  const settings = { ...CO.schema.defaults(), feedSecrets: { evil0000: "https://evil.example.com/x" }, gradeHistory: { 1: [] } };
  const file = JSON.stringify({ app: "easel", exportVersion: 2, schemaVersion: 5, settings, data: { widgetData: {}, feedSecrets: { x: 1 }, gradeHistory: {} } });
  const r = await store(area).importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  for (const set of area.sets) {
    assert.ok(!("feedSecrets" in set) && !("feedEvents" in set) && !("gradeHistory" in set), JSON.stringify(Object.keys(set)));
    if (set.settings) assert.ok(!JSON.stringify(set.settings).includes("evil"));
  }
  assert.equal(area.data.feedSecrets.abcd1234, SECRET);
});

test("a version 4 export still imports and gains grades and feeds", async () => {
  const v4 = CO.schema.defaults();
  delete v4.grades;
  delete v4.feeds;
  v4.schemaVersion = 4;
  v4.theme.colours.bg = "#abcdef";
  const area = fakeArea({ settings: CO.schema.defaults() });
  const r = await store(area).importJson(JSON.stringify({ app: "easel", exportVersion: 2, schemaVersion: 4, settings: v4 }));
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.settings.theme.colours.bg, "#abcdef");
  assert.equal(area.data.settings.grades.scale, "standard4");
  assert.deepEqual(area.data.settings.feeds, []);
});

test("grade settings reset through the store", async () => {
  const s = CO.schema.defaults();
  s.grades.scale = "plusminus433";
  const area = fakeArea({ settings: s });
  const next = await store(area).reset("grades");
  assert.equal(next.grades.scale, "standard4");
  assert.equal(area.data.settings.grades.scale, "standard4");
});

test("an export leaves out what if scores but keeps other widget data", async () => {
  const s = CO.schema.defaults();
  s.widgets.items = [
    { id: "note0001", type: "notes", x: 0, y: 0, w: 200, h: 100, showOn: "dashboard", opacity: 1, config: {} },
    { id: "what0001", type: "whatIf", x: 0, y: 0, w: 200, h: 100, showOn: "dashboard", opacity: 1, config: {} },
  ];
  const area = fakeArea({ settings: s, widgetData: { note0001: { text: "hi" }, what0001: { courseId: "201", scores: { 1202: 97.25 } } } });
  const text = await store(area).exportJson();
  const out = JSON.parse(text);
  assert.deepEqual(plain(out.data.widgetData), { note0001: { text: "hi" } });
  assert.ok(!text.includes("97.25"));
});

test("an export never holds custom code, and carries profiles", async () => {
  const area = fakeArea({
    settings: CO.schema.defaults(),
    customCss: [{ id: "abcd1234", name: "Mine", enabled: true, pages: ["*"], css: "body{outline:1px solid SECRETCSS}" }],
    userScriptsData: [{ id: "abcd1234", name: "Mine", enabled: true, pages: ["*"], code: "SECRETJS()" }],
    userScriptErrors: [{ id: "abcd1234", t: 1, message: "SECRETERR" }],
    backgroundImage: { dataUrl: "data:image/webp;base64,SECRETIMG" },
    fonts: { x: "SECRETFONT" },
    profiles: { prof0001: { name: "Dark", settings: { appearance: { mode: "on" } } } },
  });
  const text = await store(area).exportJson();
  for (const bad of ["SECRETCSS", "SECRETJS", "SECRETERR", "SECRETIMG", "SECRETFONT", "customCss", "userScriptsData", "userScriptErrors"]) {
    assert.ok(!text.includes(bad), bad);
  }
  const out = JSON.parse(text);
  assert.deepEqual(plain(out.data.profiles), { prof0001: { name: "Dark", settings: { appearance: { mode: "on" } } } });
});

test("importing a file with custom code keys never writes them, and restores profiles", async () => {
  const area = fakeArea({ settings: CO.schema.defaults() });
  const file = JSON.stringify({
    app: "easel", exportVersion: 2, schemaVersion: 7, settings: CO.schema.defaults(),
    data: { widgetData: {}, userScriptsData: [{ code: "evil()" }], customCss: [{ css: "x" }], profiles: { prof0001: { name: "Mine", settings: {} } } },
  });
  const r = await store(area).importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  for (const set of area.sets) {
    for (const k of ["userScriptsData", "customCss", "userScriptErrors", "feedSecrets", "backgroundImage", "fonts"]) assert.ok(!(k in set), k);
  }
  assert.deepEqual(plain(area.data.profiles), { prof0001: { name: "Mine", settings: {} } });
});

test("a version 6 export imports and gains custom and profile", async () => {
  const area = fakeArea({ settings: CO.schema.defaults() });
  const s = CO.schema.defaults();
  delete s.custom;
  delete s.profile;
  s.schemaVersion = 6;
  s.theme.colours.bg = "#445566";
  const r = await store(area).importJson(JSON.stringify({ app: "easel", exportVersion: 2, schemaVersion: 6, settings: s }));
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(area.data.settings.schemaVersion, CO.schema.VERSION);
  assert.equal(area.data.settings.appearance.keepSchoolColours, true);
  assert.equal(area.data.settings.theme.colours.bg, "#445566");
  assert.equal(area.data.settings.custom.jsEnabled, false);
});

test("reset and resetAll leave custom code and profiles alone", async () => {
  const keep = { customCss: [{ id: "abcd1234" }], userScriptsData: [{ id: "abcd1234" }], profiles: { prof0001: { name: "A", settings: {} } } };
  const area = fakeArea({ settings: CO.schema.defaults(), ...keep });
  const st = store(area);
  await st.reset("theme");
  await st.resetAll();
  for (const k of Object.keys(keep)) assert.deepEqual(plain(area.data[k]), keep[k], k);
});

test("masterReset removes every Easel key and writes fresh settings", async () => {
  const keys = ["settings", "backups", "themeCache", "safeMode", "health", "widgetData", "themeLibrary", "backgroundImage", "fonts",
    "networkLog", "feedSecrets", "feedEvents", "gradeHistory", "customCss", "userScriptsData", "userScriptErrors", "profiles"];
  const initial = {};
  for (const k of keys) initial[k] = k === "settings" ? { ...CO.schema.defaults(), enabled: false } : { x: 1 };
  initial.notOurs = 1;
  const area = fakeArea(initial);
  await store(area).masterReset();
  assert.deepEqual(Object.keys(area.data).sort(), ["notOurs", "settings"]);
  assert.deepEqual(plain(area.data.settings), plain(CO.schema.defaults()));
});

// Review part 1 W2 and part 3 W3: a delayed save from one page used to
// write its whole old copy back over a change made elsewhere.
test("a delayed save only writes what this page changed, on top of newer settings", async () => {
  const start = CO.schema.defaults();
  start.custom.jsEnabled = true;
  const area = fakeArea({ settings: start });
  const timers = fakeTimers();
  const options = store(area, { timers });
  const other = store(area);
  const { settings: mine } = await options.load();
  mine.theme.colours.bg = "#112233";
  const pending = options.saveSoon(mine);
  const { settings: theirs } = await other.load();
  theirs.custom.jsEnabled = false;
  theirs.appearance.mode = "on";
  await other.save(theirs);
  timers.runAll();
  await pending;
  assert.equal(area.data.settings.theme.colours.bg, "#112233");
  assert.equal(area.data.settings.custom.jsEnabled, false, "custom scripts were switched back on");
  assert.equal(area.data.settings.appearance.mode, "on");
});

test("master reset cancels this page's delayed save", async () => {
  const area = fakeArea({ settings: CO.schema.defaults() });
  const timers = fakeTimers();
  const st = store(area, { timers });
  const { settings } = await st.load();
  settings.theme.colours.bg = "#112233";
  st.saveSoon(settings).catch(() => {});
  await st.masterReset();
  timers.runAll();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(area.data.settings.theme.colours.bg, CO.schema.defaults().theme.colours.bg);
});

// Review part 3 W5: only the switch, with its question, turns scripts on.
test("a settings import never changes the custom scripts switch", async () => {
  for (const current of [false, true]) {
    const s = CO.schema.defaults();
    s.custom.jsEnabled = current;
    const area = fakeArea({ settings: s });
    const file = CO.schema.defaults();
    file.custom.jsEnabled = !current;
    file.theme.colours.bg = "#445566";
    const r = await store(area).importJson(JSON.stringify({ app: "easel", exportVersion: 2, schemaVersion: file.schemaVersion, settings: file }));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(area.data.settings.custom.jsEnabled, current);
    assert.equal(area.data.settings.theme.colours.bg, "#445566");
  }
});

test("a delayed save also removes what this page removed", async () => {
  const start = CO.schema.defaults();
  start.profile.courseMap = { 5: "abcdefgh", 6: "abcdefgh" };
  const area = fakeArea({ settings: start });
  const timers = fakeTimers();
  const st = store(area, { timers });
  const { settings } = await st.load();
  delete settings.profile.courseMap["5"];
  const p = st.saveSoon(settings);
  timers.runAll();
  await p;
  assert.deepEqual(plain(area.data.settings.profile.courseMap), { 6: "abcdefgh" });
});

test("the course colour switch travels in an export and comes back on import", async () => {
  const s = CO.schema.defaults();
  s.appearance.courseAccent = true;
  const area = fakeArea({ settings: s });
  const st = store(area);
  const file = await st.exportJson();
  assert.equal(JSON.parse(file).settings.appearance.courseAccent, true);
  await st.save(CO.schema.defaults());
  assert.equal(area.data.settings.appearance.courseAccent, false);
  const r = await st.importJson(file);
  assert.equal(r.ok, true, r.errors.join());
  assert.deepEqual(plain(r.changed), ["appearance"]);
  assert.equal(area.data.settings.appearance.courseAccent, true);
  const back = await st.reset("appearance.courseAccent");
  assert.equal(back.appearance.courseAccent, false);
});
