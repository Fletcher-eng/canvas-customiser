"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/themes.js"]);
const S = CO.selectors;
const ROLES = CO.tokens.ROLES;
const UNSAFE = /[{};<>\\]/;

function referencedKeys() {
  const keys = [];
  for (const l of Object.values(S.layouts)) if (l.detect !== null) keys.push(l.detect);
  for (const f of Object.values(S.features)) keys.push(...f.needs);
  for (const p of S.paint) keys.push(...p.targets);
  return keys;
}

test("every referenced element exists and is not missing", () => {
  for (const key of referencedKeys()) {
    assert.ok(S.elements[key], "unknown element " + key);
    assert.notEqual(S.elements[key].status, "missing", "missing element used: " + key);
  }
});

test("every status is one of the three allowed values", () => {
  const allowed = new Set(["verified", "missing", "unverified"]);
  for (const [k, e] of Object.entries(S.elements)) assert.ok(allowed.has(e.status), k);
  for (const r of S.routes) assert.ok(allowed.has(r.status), r.id);
});

test("every paint role is a real colour role", () => {
  assert.equal(ROLES.length, 16);
  for (const p of S.paint) assert.ok(ROLES.includes(p.role), p.role);
});

test("no element css contains characters that could break out of a rule", () => {
  for (const [k, e] of Object.entries(S.elements)) {
    if (e.css !== null) assert.ok(!UNSAFE.test(e.css), k);
  }
  for (const r of S.routes) assert.ok(!/[{};<>]/.test(r.test), r.id);
});

test("quiz taking route exists and is never touched", () => {
  const quiz = S.routes.find((r) => r.id === "quizTake");
  assert.ok(quiz);
  assert.equal(quiz.neverTouch, true);
});

test("every route test compiles", () => {
  for (const r of S.routes) assert.doesNotThrow(() => new RegExp(r.test), r.id);
});

test("every feature has pages, layout and needs", () => {
  for (const [k, f] of Object.entries(S.features)) {
    assert.ok(Array.isArray(f.pages) && f.pages.length > 0, k);
    assert.equal(typeof f.layout, "string", k);
    assert.ok(Array.isArray(f.needs), k);
  }
});

const SAFE_SELECTOR = /^[^{};<>\\]+$/;

test("every one of the 16 roles has at least one paint rule with a real target", () => {
  assert.deepEqual([...CO.themes.paintedRoles(S)], [...ROLES]);
  for (const p of S.paint) {
    for (const key of p.targets) assert.ok(SAFE_SELECTOR.test(S.elements[key].css), key);
  }
});

test("new Stage 3A elements are derived and unverified, and never match a class hash", () => {
  const added = ["textInputs", "textAreas", "selectBoxes", "primaryButtons", "secondaryButtons", "dialogs", "tables",
    "tableHeads", "crumbBar", "crumbLinks", "rceChrome", "rules", "mutedText", "errorText", "successText", "focusRing",
    "navBadges", "reactLayers"];
  for (const key of added) {
    const e = S.elements[key];
    assert.ok(e, key);
    assert.equal(e.status, "unverified", key);
    assert.equal(e.source, "derived", key);
    assert.ok(!/css-[a-z0-9]{4,}/.test(e.css), key + " matches a generated hash");
  }
});
