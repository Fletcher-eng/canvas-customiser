"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js",
  "config/schema.js", "core/profiles.js", "options/profileStore.js"]);
const P = CO.profiles;
const fresh = () => plain(CO.schema.defaults());

test("a snapshot never holds domains, feeds, profile, custom or the version", () => {
  const s = fresh();
  s.domains = ["canvas.myschool.edu"];
  s.feeds = [{ id: "abcd1234", name: "Class", enabled: true }];
  s.custom.jsEnabled = true;
  s.theme.colours.bg = "#112233";
  const snap = plain(P.snapshot(s));
  for (const k of ["domains", "feeds", "profile", "custom", "schemaVersion"]) assert.ok(!(k in snap), k);
  assert.equal(snap.theme.colours.bg, "#112233");
});

test("apply validates the snapshot, keeps what it must, and falls back field by field", () => {
  const s = fresh();
  s.domains = ["canvas.myschool.edu"];
  s.custom.cssEnabled = false;
  const out = plain(P.apply(s, { appearance: { mode: "on", preset: "evil" }, theme: { colours: { bg: "#223344" } }, domains: ["evil.example"], toString: 1 }));
  assert.equal(out.appearance.mode, "on");
  assert.equal(out.appearance.preset, "dark");
  assert.equal(out.theme.colours.bg, "#223344");
  assert.deepEqual(out.domains, ["canvas.myschool.edu"]);
  assert.equal(out.custom.cssEnabled, false);
  assert.equal(out.schemaVersion, CO.schema.VERSION);
  assert.ok(!("toString" in out) || typeof out.toString === "function");
  assert.equal(CO.schema.validate(out).ok, true);
});

test("diff names the sections that differ", () => {
  const s = fresh();
  const snap = P.snapshot(s);
  assert.deepEqual(plain(P.diff(s, snap)), []);
  s.theme.colours.bg = "#445566";
  assert.deepEqual(plain(P.diff(s, snap)), ["theme"]);
});

test("validateAll caps, cuts names, checks snapshots and skips hostile keys", () => {
  const raw = JSON.parse('{"__proto__": {"name": "x", "settings": {}}}');
  raw.abcd1234 = { name: "n".repeat(60), settings: { appearance: { preset: "evil", mode: "on" }, domains: ["x.edu"] } };
  raw.BADID = { name: "bad", settings: {} };
  const v = P.validateAll(raw);
  assert.deepEqual(Object.keys(v.value), ["abcd1234"]);
  assert.equal(v.value.abcd1234.name.length, 40);
  assert.equal(v.value.abcd1234.settings.appearance.preset, "dark");
  assert.equal(v.value.abcd1234.settings.appearance.mode, "on");
  assert.ok(!("domains" in v.value.abcd1234.settings));
  const many = {};
  for (let i = 0; i < 14; i++) many["p" + String(i).padStart(7, "0")] = { name: "P" + i, settings: {} };
  assert.equal(Object.keys(P.validateAll(many).value).length, 12);
  assert.equal(P.validateAll([]).ok, false);
});

function memory() {
  const data = {};
  const area = {
    data,
    get: async (k) => ({ [k[0]]: data[k[0]] === undefined ? undefined : JSON.parse(JSON.stringify(data[k[0]])) }),
    set: async (o) => { Object.assign(data, JSON.parse(JSON.stringify(o))); },
  };
  let settings = fresh();
  const ps = P.createStore(area, async () => plain(settings), async (s) => { settings = plain(CO.schema.validate(s).value); });
  return { ps, area, get: () => settings, set: (s) => { settings = s; } };
}

test("a store saves, switches, warns on unsaved changes and refuses a 13th profile", async () => {
  const m = memory();
  const light = await m.ps.save("Light");
  assert.equal(m.get().profile.activeId, light);
  const s = m.get();
  s.appearance.mode = "on";
  m.set(s);
  const dark = await m.ps.save("Dark");
  assert.equal((await m.ps.list()).length, 2);
  const back = await m.ps.switchTo(light);
  assert.equal(back.ok, true);
  assert.equal(m.get().appearance.mode, "off");
  assert.equal(m.get().profile.activeId, light);
  const edited = m.get();
  edited.theme.colours.bg = "#101010";
  m.set(edited);
  const refused = await m.ps.switchTo(dark);
  assert.equal(refused.ok, false);
  assert.deepEqual(plain(refused.dirty), ["theme"]);
  assert.equal(m.get().profile.activeId, light);
  assert.equal((await m.ps.switchTo(dark, { force: true })).ok, true);
  assert.equal(m.get().appearance.mode, "on");
  for (let i = 0; i < 10; i++) await m.ps.save("Extra " + i);
  await assert.rejects(m.ps.save("Thirteen"), /12/);
});

test("rename, duplicate, update and removing the active profile", async () => {
  const m = memory();
  const id = await m.ps.save("Main");
  const s = m.get();
  s.profile.courseMap = { 5: id, 6: "zzzzzzzz" };
  m.set(s);
  await m.ps.rename(id, "Renamed");
  const copy = await m.ps.duplicate(id);
  const names = plain((await m.ps.list()).map((p) => p.name));
  assert.deepEqual(names, ["Renamed", "Renamed copy"]);
  const t = m.get();
  t.theme.colours.bg = "#202020";
  m.set(t);
  await m.ps.update(id);
  assert.equal((await m.ps.list()).find((p) => p.id === id).settings.theme.colours.bg, "#202020");
  await m.ps.remove(id);
  assert.equal(m.get().profile.activeId, null);
  assert.deepEqual(plain(m.get().profile.courseMap), { 6: "zzzzzzzz" });
  assert.deepEqual(plain((await m.ps.list()).map((p) => p.id)), [copy]);
});

test("effective applies the mapped profile for its course only, and falls back when it is gone", () => {
  const s = fresh();
  s.domains = ["canvas.myschool.edu"];
  s.profile.courseMap = { 5: "darkone1", 7: "deleted1" };
  const data = { darkone1: { name: "Night", settings: { appearance: { mode: "on" } } } };
  assert.equal(P.effective(s, data, "5").appearance.mode, "on");
  assert.deepEqual(plain(P.effective(s, data, "5").domains), ["canvas.myschool.edu"]);
  assert.equal(P.effective(s, data, "6"), s, "an unmapped course gets the settings unchanged");
  assert.equal(P.effective(s, data, "7"), s, "a deleted profile falls back to the main look");
  assert.equal(P.effective(s, data, null), s);
  assert.equal(P.effective(s, undefined, "5"), s);
  assert.equal(P.effective(s, data, "__proto__"), s);
});

// Review part 3 I4: the popup, Alt+P, Alt+F and the focus exit button work on
// the main settings, so a course look must not take those two away.
test("a course profile never changes privacy mode, focus mode or the main switch", () => {
  const s = fresh();
  s.privacy.enabled = true;
  s.layout.focusMode = false;
  s.layout.compact = false;
  s.profile.courseMap = { 5: "bio00001" };
  const snap = fresh();
  snap.privacy.enabled = false;
  snap.privacy.blurAmount = 2;
  snap.layout.focusMode = true;
  snap.layout.compact = true;
  snap.enabled = false;
  const data = { bio00001: { name: "Bio", settings: snap } };
  const eff = P.effective(s, data, "5");
  assert.deepEqual(plain(eff.privacy), plain(s.privacy));
  assert.equal(eff.layout.focusMode, false);
  assert.equal(eff.layout.compact, true, "other layout flags still follow the profile");
  assert.equal(eff.enabled, true);
});

// Review Part 3 M6: the popup and the settings page name changed sections
// the same plain way.
test("plainNames turns section keys into words people know", () => {
  assert.equal(P.plainNames(["appearance", "theme"]), "Dark mode, Colours");
  assert.equal(P.plainNames(["somethingNew"]), "somethingNew");
});

test("the popup asks with plain section names", () => {
  const text = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/popup/popup.js"), "utf8");
  assert.ok(!text.includes('r.dirty.join(", ")'));
  assert.ok(text.includes("CO.profiles.plainNames(r.dirty)"));
});
