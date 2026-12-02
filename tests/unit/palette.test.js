"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/palette.js"]);
const P = CO.palette;
const HEX6 = /^#[0-9a-f]{6}$/;
const PAIRS = [["text", "bg"], ["text", "surface"], ["textMuted", "bg"], ["link", "surface"], ["onAccent", "accent"], ["onNav", "nav"], ["onButton", "button"]];

function checkMap(map, label) {
  assert.ok(map, label);
  assert.equal(Object.keys(map).length, 16, label);
  for (const role of CO.tokens.ROLES) assert.match(map[role], HEX6, label + " " + role);
  for (const [fg, bg] of PAIRS) {
    const ratio = CO.colour.contrast(map[fg], map[bg]);
    assert.ok(ratio >= 4.5, label + " " + fg + " on " + bg + " is " + ratio.toFixed(2));
  }
}

test("parse finds hex tokens and drops noise", () => {
  assert.deepEqual(plain(P.parse("#FF0000, #0f0 blue #00ff0080 #zzz #123456")), ["#ff0000", "#00ff00", "#00ff0080", "#123456"]);
  assert.deepEqual(plain(P.parse("#12345 #1234567 #abcd #ABC;#abc")), ["#aabbcc"]);
  assert.deepEqual(plain(P.parse("nothing here")), []);
  assert.deepEqual(plain(P.parse(null)), []);
});

test("parse keeps at most 12 colours", () => {
  const text = Array.from({ length: 20 }, (_, i) => "#" + (i + 16).toString(16).padStart(2, "0") + "0000").join(" ");
  assert.equal(P.parse(text).length, 12);
});

test("five typical colours fill every role in both maps and stay readable", () => {
  const r = P.assign(["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"]);
  checkMap(r.colours, "light");
  checkMap(r.darkColours, "dark");
  assert.ok(CO.colour.luminance(r.colours.bg) > CO.colour.luminance(r.colours.text));
  assert.ok(CO.colour.luminance(r.darkColours.bg) < CO.colour.luminance(r.darkColours.text));
});

test("two nearly identical greys still give readable pairs", () => {
  const r = P.assign(["#777777", "#7a7a7a"]);
  checkMap(r.colours, "light");
  checkMap(r.darkColours, "dark");
});

test("a palette of only light pastels is still readable", () => {
  const r = P.assign(["#ffd1dc", "#fce4ec", "#e0f7fa", "#fff9c4"]);
  checkMap(r.colours, "light");
  checkMap(r.darkColours, "dark");
});

test("fewer than two colours gives null maps", () => {
  assert.deepEqual(plain(P.assign([])), { colours: null, darkColours: null });
  assert.deepEqual(plain(P.assign(["#123456"])), { colours: null, darkColours: null });
  assert.deepEqual(plain(P.assign(["#123456", "#123456"])), { colours: null, darkColours: null });
  assert.deepEqual(plain(P.assign(null)), { colours: null, darkColours: null });
});

test("the paste example from the plan previews four colours", () => {
  const list = P.parse("#102a43 #243b53 #f0f4f8 #ffb703");
  assert.equal(list.length, 4);
  const r = P.assign(list);
  checkMap(r.colours, "light");
  assert.equal(r.colours.bg, "#f0f4f8");
});
