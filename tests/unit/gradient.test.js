"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/gradient.js"]);
const G = CO.gradient;

function two(extra = {}) {
  return { enabled: true, target: "nav", angle: 90, speed: 0, stops: [{ colour: "#112233", pos: 0 }, { colour: "#445566", pos: 100 }], ...extra };
}

test("two stops at angle 90 give the exact css", () => {
  assert.equal(G.css(two()), "linear-gradient(90deg, #112233 0%, #445566 100%)");
});

test("a disabled gradient gives no css", () => {
  assert.equal(G.css(two({ enabled: false })), "");
  assert.equal(G.css(null), "");
});

test("a stop colour that is not a colour drops that stop with its error", () => {
  const r = G.validate(two({ stops: [{ colour: "#112233", pos: 0 }, { colour: "url(http://x)", pos: 50 }, { colour: "#445566", pos: 100 }] }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("look.gradient.stops[1]"), r.errors.join());
  assert.equal(r.value.stops.length, 2);
  assert.ok(!G.css(r.value).includes("url"));
});

test("fewer than 2 valid stops disables the gradient", () => {
  const r = G.validate(two({ stops: [{ colour: "#112233", pos: 0 }, { colour: "red;}body{display:none", pos: 100 }] }));
  assert.equal(r.ok, false);
  assert.equal(r.value.enabled, false);
  assert.equal(G.css(two({ stops: [{ colour: "#112233", pos: 0 }] })), "");
});

test("500 stops are refused", () => {
  const stops = Array.from({ length: 500 }, (_, i) => ({ colour: "#112233", pos: i / 5 }));
  const r = G.validate(two({ stops }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("look.gradient.stops"));
  assert.equal(r.value.enabled, false);
  assert.ok(r.value.stops.length <= 5);
});

test("positions are clamped and sorted, numbers range checked", () => {
  const r = G.validate(two({ angle: 999, speed: -4, stops: [{ colour: "#445566", pos: 300 }, { colour: "#112233", pos: -5 }] }));
  assert.equal(r.value.angle, 360);
  assert.equal(r.value.speed, 0);
  assert.deepEqual(plain(r.value.stops), [{ colour: "#112233", pos: 0 }, { colour: "#445566", pos: 100 }]);
  assert.equal(G.css(r.value), "linear-gradient(360deg, #112233 0%, #445566 100%)");
});

test("hostile values cannot reach the css string", () => {
  const raw = two({ angle: "90deg);}body{x:y", target: "x", stops: [{ colour: "#112233", pos: "0%;}" }, { colour: "#445566", pos: 100 }, { colour: "#778899", pos: 50 }] });
  const r = G.validate(raw);
  assert.equal(r.ok, false);
  const css = G.css(raw);
  assert.match(css, /^linear-gradient\(90deg(, #[0-9a-f]{6} \d+(\.\d+)?%)+\)$/);
  assert.equal(r.value.target, "nav");
});

test("defaults are valid and disabled", () => {
  const d = G.defaults();
  assert.equal(d.enabled, false);
  assert.equal(G.validate(d).ok, true);
  assert.notEqual(G.defaults(), G.defaults());
});
