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
