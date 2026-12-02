"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js"]);
const n = (x) => CO.colour.normalise(x);

test("accepts hex, rgb, rgba and hsl and outputs lowercase hex", () => {
  assert.equal(n("#00AFD7"), "#00afd7");
  assert.equal(n("#0af"), "#00aaff");
  assert.equal(n("#0af8"), "#00aaff88");
  assert.equal(n("rgb(0, 175, 215)"), "#00afd7");
  assert.equal(n("rgba(0,175,215,0.5)"), "#00afd780");
  const h = n("hsl(193, 100%, 42%)");
  assert.match(h, /^#[0-9a-f]{6}$/);
  assert.equal(n("  #ABCDEF  "), "#abcdef");
});

test("rejects anything that is not a strict colour", () => {
  const bad = [
    "red", "url(x)", "#00AFD7;}body{display:none", "var(--x)", "#12", "rgb(300,0,0)",
    null, 42, "#" + "a".repeat(99), undefined, {}, "rgb(1,2)", "hsl(400,10%,10%)", "hsl(10,120%,10%)",
    "rgba(0,0,0,2)", "#gggggg", "rgb(1,2,3);x",
  ];
  for (const b of bad) assert.equal(n(b), null, String(b));
});

test("luminance follows the WCAG formula", () => {
  assert.equal(CO.colour.luminance("#ffffff"), 1);
  assert.equal(CO.colour.luminance("#000000"), 0);
  assert.equal(CO.colour.luminance("#fff"), 1);
  assert.equal(CO.colour.luminance("#ffffff80"), 1, "alpha is ignored");
});

test("contrast is a ratio from 1 to 21", () => {
  assert.ok(Math.abs(CO.colour.contrast("#000000", "#ffffff") - 21) < 0.01);
  assert.ok(Math.abs(CO.colour.contrast("#ffffff", "#000000") - 21) < 0.01, "order does not matter");
  assert.ok(Math.abs(CO.colour.contrast("#777777", "#ffffff") - 4.48) < 0.01);
  assert.equal(CO.colour.contrast("#123456", "#123456"), 1);
});

test("mix blends in sRGB and returns normalised hex", () => {
  assert.ok(["#808080", "#7f7f7f"].includes(CO.colour.mix("#000000", "#ffffff", 0.5)));
  assert.equal(CO.colour.mix("#000000", "#ffffff", 0), "#000000");
  assert.equal(CO.colour.mix("#000", "#fff", 1), "#ffffff");
});

test("parseToRgba reads computed style colours", () => {
  const p = (x) => {
    const r = CO.colour.parseToRgba(x);
    return r && { r: r.r, g: r.g, b: r.b, a: r.a };
  };
  assert.deepEqual(p("rgba(0, 175, 215, 0.5)"), { r: 0, g: 175, b: 215, a: 0.5 });
  assert.deepEqual(p("rgb(1, 2, 3)"), { r: 1, g: 2, b: 3, a: 1 });
  assert.deepEqual(p("#0af"), { r: 0, g: 170, b: 255, a: 1 });
  assert.deepEqual(p("rgba(0, 0, 0, 0)"), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(p("banana"), null);
  assert.equal(p(""), null);
  assert.equal(p(null), null);
});
