"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/darkPresets.js"]);
const NAMES = ["dark", "dim", "amoled", "pastel"];

test("there are four presets with labels", () => {
  for (const name of NAMES) assert.ok(CO.darkPresets[name], name);
  assert.equal(CO.darkPresets.LABELS.dark, "Dark");
  assert.equal(CO.darkPresets.LABELS.dim, "Dim");
  assert.equal(CO.darkPresets.LABELS.amoled, "AMOLED black");
  assert.equal(CO.darkPresets.LABELS.pastel, "Pastel dark");
});

test("every preset sets all 16 roles to normalised hex", () => {
  for (const name of NAMES) {
    const p = CO.darkPresets[name];
    assert.equal(Object.keys(p).length, 16, name);
    for (const role of CO.tokens.ROLES) {
      assert.match(p[role], /^#[0-9a-f]{6}$/, name + "." + role);
      assert.equal(CO.colour.normalise(p[role]), p[role]);
    }
  }
});

test("amoled is pure black and dim is the softest", () => {
  assert.equal(CO.darkPresets.amoled.bg, "#000000");
  const lum = (n) => CO.colour.luminance(CO.darkPresets[n].bg);
  for (const name of ["dark", "amoled", "pastel"]) assert.ok(lum("dim") > lum(name), "dim is lighter than " + name);
});

test("every preset meets the minimum contrast rules", () => {
  const c = CO.colour.contrast;
  for (const name of NAMES) {
    const p = CO.darkPresets[name];
    const rules = [
      ["text", "bg", 7], ["text", "surface", 7], ["textMuted", "bg", 4.5], ["textMuted", "surface", 4.5],
      ["link", "surface", 4.5], ["onAccent", "accent", 4.5], ["onNav", "nav", 4.5], ["onButton", "button", 4.5],
      ["accent", "surface", 3],
    ];
    for (const [a, b, min] of rules) {
      const r = c(p[a], p[b]);
      assert.ok(r >= min, name + ": " + a + " on " + b + " is " + r.toFixed(2) + ", needs " + min);
    }
    assert.ok(CO.colour.luminance(p.bg) < 0.1, name + " bg is dark");
  }
});
