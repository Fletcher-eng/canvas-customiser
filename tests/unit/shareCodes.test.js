"use strict";
// Stage 11: theme and look codes. A code round trips, a bad one is refused
// with plain words, and what is shared never holds courses, names, ids or
// grades.
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { loadCO, plain } = require("../helpers/load.js");

const GLOBALS = { btoa, atob, TextEncoder, TextDecoder, Blob, CompressionStream, DecompressionStream, Uint8Array };
const FILES = ["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js",
  "core/keys.js", "config/schema.js", "core/themeLib.js", "widgets/looks.js", "options/lookFiles.js", "options/shareCodes.js"];
const CO = loadCO(FILES, GLOBALS);
const S = CO.shareCodes;
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// Settings full of things a code must never carry.
function busySettings() {
  const s = CO.schema.defaults();
  s.theme.colours.accent = "#00838f";
  s.theme.colours.bg = "#e0f7fa";
  s.appearance.preset = "dim";
  s.courses = { names: { 4242: "Secret Biology Nickname" } };
  s.widgets.items.push({ id: "abcd1234", type: "courseCards", col: 0, row: 0, cols: 6, rows: 3, rail: false, showOn: "dashboard", opacity: 1,
    config: { hidden: ["4242"], title: "Private Grades 93%" } });
  CO.widgetLooks.apply(s.widgets, "vivid");
  return s;
}

test("a theme code round trips through the squeezed form and starts with easel1:", async () => {
  const s = busySettings();
  const code = await S.themeCode(s, "Ocean");
  assert.ok(code.startsWith("easel1:z"), code.slice(0, 12));
  assert.ok(code.length < 600, "codes stay short: " + code.length);
  const back = await S.readTheme("  " + code.slice(0, 20) + "\n" + code.slice(20) + "  ");
  assert.equal(back.ok, true, back.error);
  assert.equal(back.theme.name, "Ocean");
  assert.equal(back.theme.colours.accent, "#00838f");
  assert.equal(back.theme.preset, "dim");
  // What applying it would change, in words, for a fresh profile.
  assert.deepEqual(plain(S.themeChanges(CO.schema.defaults(), back.theme)), ["light colours", "dark style"]);
  assert.deepEqual(plain(S.themeChanges(s, back.theme)), []);
});

test("a theme code made in a fresh profile reproduces the theme there", async () => {
  const fresh = CO.schema.defaults();
  const code = await S.themeCode(busySettings(), "Ocean");
  const got = await S.readTheme(code);
  const next = CO.themeLib.applyToSettings(fresh, got.theme);
  assert.equal(next.theme.colours.accent, "#00838f");
  assert.equal(next.appearance.preset, "dim");
  assert.deepEqual(plain(next.courses), {}, "a code never brings names along");
});

test("exports hold no course names, course ids or grades", async () => {
  const s = busySettings();
  const decodeRaw = (code, prefix) => zlib.inflateRawSync(Buffer.from(code.slice(prefix.length + 1).replace(/-/g, "+").replace(/_/g, "/"), "base64")).toString("utf8");
  const theme = decodeRaw(await S.themeCode(s, "Ocean"), S.THEME);
  const look = decodeRaw(await S.lookCode(s.widgets), S.LOOK);
  for (const text of [theme, look]) {
    for (const bad of ["Secret", "Biology", "4242", "Grades", "93", "courseCards", "abcd1234", "names", "hidden"]) {
      assert.equal(text.includes(bad), false, bad + " leaked into " + text.slice(0, 80));
    }
  }
  assert.equal(JSON.parse(look).easelLook, 1);
});

test("a look code round trips and says what it changes", async () => {
  const s = busySettings();
  const code = await S.lookCode(s.widgets);
  assert.ok(code.startsWith("easelLook1:z"));
  const got = await S.readLook(code);
  assert.equal(got.ok, true, got.error);
  const fresh = CO.schema.defaults().widgets;
  const change = S.lookChanges(fresh, got.look);
  assert.equal(change.name, "Vivid");
  assert.ok(change.count > 0);
  assert.equal(S.lookChanges(s.widgets, got.look).count, 0);
  // A theme code is not a look code, and the other way round.
  const theme = await S.themeCode(s, "Ocean");
  assert.match((await S.readLook(theme)).error, /not an Easel look code/);
  assert.match((await S.readTheme(code)).error, /not an Easel theme code/);
});

test("plain (unsqueezed) codes still open, for browsers without CompressionStream", async () => {
  const theme = JSON.stringify(CO.themeLib.fromSettings(busySettings(), "Plain"));
  const got = await S.readTheme(S.THEME + b64url(theme));
  assert.equal(got.ok, true, got.error);
  assert.equal(got.theme.name, "Plain");
  const NO = loadCO(FILES, { ...GLOBALS, CompressionStream: undefined, DecompressionStream: undefined });
  const code = await NO.shareCodes.themeCode(busySettings(), "Plain");
  assert.ok(code.startsWith("easel1:e"), code.slice(0, 10));
  assert.equal((await S.readTheme(code)).ok, true);
  assert.match((await NO.shareCodes.readTheme(await S.themeCode(busySettings(), "x"))).error, /cannot open squeezed/);
});

test("bad codes are refused in plain words", async () => {
  const cases = [
    ["", /Paste a theme code first/],
    ["hello", /not an Easel theme code/],
    ["easel1:", /broken/],
    ["easel1:not*base64", /broken/],
    ["easel1:" + "A".repeat(13000), /too long/],
    ["easel1:" + b64url("[1,2,3]"), /not a theme\./],
    ["easel1:" + b64url("\"text\""), /not a theme\./],
    ["easel1:" + b64url("{bad json"), /broken/],
    ["easel1:" + b64url(JSON.stringify({ app: "easel", kind: "theme", version: 1, name: "x", colours: { accent: "red; background:url(x)" } })), /not a theme Easel can use/],
    ["easel1:" + b64url("{\"__proto__\":{\"polluted\":1},\"app\":\"easel\"}"), /not allowed/],
    ["easel1:" + b64url("{\"a\":{\"constructor\":{\"prototype\":1}}}"), /not allowed/],
    ["easel1:" + b64url(JSON.stringify({ app: "easel", pad: "x".repeat(5000) })), /holds too much/],
    // A tiny squeezed code that would inflate far past the cap.
    ["easel1:z" + b64url(zlib.deflateRawSync(Buffer.from("{\"a\":\"" + "x".repeat(200000) + "\"}"))), /holds too much/],
    ["easel1:z" + b64url(Buffer.from("not deflate at all")), /broken/],
  ];
  for (const [text, want] of cases) {
    const r = await S.readTheme(text);
    assert.equal(r.ok, false, "accepted: " + text.slice(0, 40));
    assert.match(r.error, want, text.slice(0, 40) + " gave " + r.error);
  }
  assert.equal({}.polluted, undefined);
  const look = await S.readLook("easelLook1:" + b64url(JSON.stringify({ easelLook: 2 })));
  assert.equal(look.ok, false);
  assert.match(look.error, /not a look code/);
});

test("encode refuses anything over the 4 KB cap", async () => {
  await assert.rejects(S.encode(S.THEME, { pad: "x".repeat(5000) }), /too big to share/);
  assert.equal(S.MAX_JSON, 4096);
});
