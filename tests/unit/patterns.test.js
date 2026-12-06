"use strict";
// Stage 13: patterns and washes. Every one is written from the colours
// given, the same way each time, small, and safe on odd input. The real
// picture is painted in the browser and checked in tests/integration.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "options/patterns.js"]);
const P = CO.patterns;

test("there are twelve patterns and eight washes, with plain names", () => {
  assert.equal(P.ALL.filter((x) => x.kind === "pattern").length, 12);
  assert.equal(P.ALL.filter((x) => x.kind === "wash").length, 8);
  assert.equal(new Set(P.ALL.map((x) => x.id)).size, 20);
  for (const x of P.ALL) assert.match(x.name, /^[A-Z][a-z]+( [a-z]+)?$/, x.id);
});

test("each one is a small, well formed SVG with only its own shapes, no links, scripts or outside addresses", () => {
  for (const x of P.ALL) {
    const s = P.source(x.id, "#faf7f2", "#2f6fb0", true);
    assert.ok(s.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && s.svg.endsWith("</svg>"), x.id);
    assert.ok(s.svg.length < 20 * 1024, x.id + " " + s.svg.length);
    assert.doesNotMatch(s.svg, /<script|href|on[a-z]+=|<image|<foreignObject|url\((?!#g\))/i, x.id);
    assert.equal(s.repeat, x.kind === "pattern", x.id);
    // Tags open and close in balance.
    const open = (s.svg.match(/<[a-zA-Z]/g) || []).length;
    const close = (s.svg.match(/<\/|\/>/g) || []).length;
    assert.equal(open, close, x.id);
  }
});

test("the same colours give the same picture, another accent gives another, and the page is see through", () => {
  for (const x of P.ALL) {
    const a = P.source(x.id, "#ffffff", "#a83c5a", true).svg;
    assert.equal(P.source(x.id, "#ffffff", "#a83c5a", true).svg, a, x.id);
    // The picture is see through, so the page colour is not in it: the
    // backdrop puts it on the page colour Canvas has now, light or dark.
    assert.equal(P.source(x.id, "#15181c", "#a83c5a", true).svg, a, x.id + " dark page");
    assert.ok(!/#ffffff[^0-9a-f]/i.test(a), x.id + " has no page colour in it");
    if (x.id !== "meadow" && x.id !== "dusk" && x.id !== "aurora") {
      assert.notEqual(P.source(x.id, "#ffffff", "#1f7a6d", true).svg, a, x.id + " accent");
    }
  }
});

test("theme colours off draws a neutral ink, and odd colours never throw", () => {
  const on = P.inks("#ffffff", "#ff0000", true);
  const off = P.inks("#ffffff", "#ff0000", false);
  assert.notEqual(on.ink, off.ink);
  const c = CO.colour.parseToRgba(off.ink);
  assert.ok(Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 20, "neutral " + off.ink);
  for (const odd of [null, undefined, "", "red; }", "#zzz", 42, "url(x)", "#12345678"]) {
    for (const x of P.ALL) {
      const s = P.source(x.id, odd, odd, true);
      assert.ok(s && s.svg.includes("#"), x.id + " " + String(odd));
      assert.doesNotMatch(s.svg, /null|undefined|NaN|url\(x\)|;/, x.id + " " + String(odd));
    }
  }
  assert.equal(P.source("nope", "#fff", "#000", true), null);
});

test("strength is three steps of overlay, softer to bolder, and never hides the page", () => {
  assert.deepEqual(Object.keys(P.STRENGTH), ["subtle", "medium", "bold"]);
  assert.ok(P.STRENGTH.subtle > P.STRENGTH.medium && P.STRENGTH.medium > P.STRENGTH.bold && P.STRENGTH.bold > 0);
});
