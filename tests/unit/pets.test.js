"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "widgets/pets.js"]);

function seq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

const base = { x: 300, minX: 0, maxX: 1000, sleepy: false, speed: 1 };

test("a walk stays in range and goes at least 80 px", () => {
  for (let a = 0; a < 1; a += 0.05) {
    for (const x of [0, 40, 300, 960, 1000]) {
      const p = CO.pets.plan(seq([0.9, a]), { ...base, x });
      assert.equal(p.action, "walk");
      assert.ok(p.toX >= 0 && p.toX <= 1000, String(p.toX));
      assert.ok(Math.abs(p.toX - x) >= 80, x + " to " + p.toX);
    }
  }
});

test("walk time follows distance and speed", () => {
  const slow = CO.pets.plan(seq([0.9, 0.5]), { ...base, speed: 1 });
  const fast = CO.pets.plan(seq([0.9, 0.5]), { ...base, speed: 2 });
  assert.equal(slow.toX, fast.toX);
  assert.equal(slow.ms, Math.abs(slow.toX - base.x) / 40 * 1000);
  assert.equal(fast.ms, slow.ms / 2);
});

test("sit and sleep last as long as the rules say", () => {
  for (const r of [0, 0.5, 0.999]) {
    const sit = CO.pets.plan(seq([0.3, r]), base);
    assert.equal(sit.action, "sit");
    assert.ok(sit.ms >= 2000 && sit.ms <= 5000);
    const nap = CO.pets.plan(seq([0.05, r]), base);
    assert.equal(nap.action, "sleep");
    assert.ok(nap.ms >= 8000 && nap.ms <= 15000);
  }
});

test("a sleepy pet sleeps when the first draw is high", () => {
  for (const r of [0.5, 0.7, 0.99]) {
    assert.equal(CO.pets.plan(seq([r, 0.5]), { ...base, sleepy: true }).action, "sleep");
    assert.notEqual(CO.pets.plan(seq([r, 0.5]), base).action, "sleep");
  }
});

test("a pet with no room to walk sits", () => {
  assert.equal(CO.pets.plan(seq([0.9, 0.5]), { ...base, minX: 0, maxX: 60, x: 30 }).action, "sit");
});

test("the same draws give the same plan", () => {
  const a = CO.pets.plan(seq([0.8, 0.3, 0.6]), base);
  const b = CO.pets.plan(seq([0.8, 0.3, 0.6]), base);
  assert.deepEqual(plain(a), plain(b));
});
