"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "config/schema.js"]);
const { schema } = CO;

function deepFreeze(o) {
  if (o && typeof o === "object") {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

test("defaults are fresh, complete and valid", () => {
  const a = schema.defaults();
  const b = schema.defaults();
  assert.notEqual(a, b);
  assert.equal(a.schemaVersion, 1);
  assert.equal(schema.VERSION, 1);
  assert.equal(a.enabled, true);
  assert.equal(a.theme.useBrandSeed, true);
  assert.deepEqual(plain(a.domains), []);
  assert.equal(Object.keys(a.theme.colours).length, 16);
  for (const v of Object.values(a.theme.colours)) assert.equal(v, null);
  assert.equal(schema.validate(a).ok, true);
});

test("validate normalises colours and rejects bad ones", () => {
  const s = schema.defaults();
  s.theme.colours.bg = "#ABC";
  const r = schema.validate(s);
  assert.equal(r.ok, true);
  assert.equal(r.value.theme.colours.bg, "#aabbcc");

  const bad = schema.defaults();
  bad.theme.colours.bg = "red;}";
  const r2 = schema.validate(bad);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.includes("theme.colours.bg")));
  assert.equal(r2.value.theme.colours.bg, null);
});

test("validate keeps unknown keys but never prototype keys", () => {
  const s = { ...schema.defaults(), foo: 1 };
  assert.equal(schema.validate(s).value.foo, 1);
  const r = schema.validate(JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.equal(({}).polluted, undefined);
  assert.equal(r.value.polluted, undefined);
  assert.equal(Object.getPrototypeOf(r.value), Object.getPrototypeOf(schema.defaults()));
});

test("validate falls back for a wrong enabled type", () => {
  const r = schema.validate({ ...schema.defaults(), enabled: "yes" });
  assert.equal(r.value.enabled, true);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("enabled")));
});

test("validate keeps at most 20 domains, deduped and valid", () => {
  const domains = Array.from({ length: 25 }, (_, i) => "canvas" + i + ".school.edu");
  assert.equal(schema.validate({ ...schema.defaults(), domains }).value.domains.length, 20);
  const r = schema.validate({ ...schema.defaults(), domains: ["a.edu", "A.edu", "bad host", "b.edu"] });
  assert.deepEqual(plain(r.value.domains), ["a.edu", "b.edu"]);
  assert.ok(r.errors.some((e) => e.includes("domains[2]")));
});

test("migrate runs each step once, in order", () => {
  const order = [];
  const reg = {
    1: (r) => { order.push(1); return { ...r, schemaVersion: 1, a: 1 }; },
    2: (r) => { order.push(2); return { ...r, schemaVersion: 2, b: 2 }; },
  };
  const m = schema.migrate({}, reg, 2);
  assert.deepEqual(order, [1, 2]);
  assert.equal(m.from, 0);
  assert.equal(m.changed, true);
  assert.equal(m.value.a, 1);
  assert.equal(m.value.b, 2);
  assert.equal(m.value.schemaVersion, 2);

  const same = schema.migrate({ schemaVersion: 2 }, reg, 2);
  assert.equal(same.changed, false);
  assert.equal(same.from, 2);

  const newer = { schemaVersion: 3, x: 1 };
  const t = schema.migrate(newer, reg, 2);
  assert.equal(t.tooNew, true);
  assert.equal(t.value, newer);
});

test("migrate treats non objects as invalid and gives defaults", () => {
  for (const raw of [null, "x", [1]]) {
    const m = schema.migrate(raw);
    assert.equal(m.invalid, true);
    assert.deepEqual(plain(m.value), plain(schema.defaults()));
  }
});

test("the real migration fills a legacy object", () => {
  const m = schema.migrate({ theme: { colours: { bg: "#fff" } } });
  assert.equal(m.changed, true);
  assert.equal(m.value.schemaVersion, 1);
  const v = schema.validate(m.value);
  assert.equal(v.ok, true, v.errors.join());
  assert.equal(v.value.theme.colours.bg, "#ffffff");
  assert.equal(v.value.theme.useBrandSeed, true);
  assert.equal(v.value.enabled, true);
});

test("resetPath restores defaults without mutating", () => {
  const s = schema.defaults();
  s.theme.colours.accent = "#123456";
  s.theme.colours.bg = "#000000";
  s.theme.useBrandSeed = false;
  s.domains = ["a.edu"];
  deepFreeze(s);
  const a = schema.resetPath(s, "theme.colours.accent");
  assert.equal(a.theme.colours.accent, null);
  assert.equal(a.theme.colours.bg, "#000000");
  assert.equal(s.theme.colours.accent, "#123456");
  const t = schema.resetPath(s, "theme");
  assert.deepEqual(plain(t.theme), plain(schema.defaults().theme));
  assert.deepEqual(plain(schema.resetPath(s, "domains").domains), []);
  assert.throws(() => schema.resetPath(s, "theme.nope"), /Unknown setting/);
  assert.throws(() => schema.resetPath(s, "schemaVersion"), /Cannot reset/);
});

test("parseHost accepts plain and pasted hosts", () => {
  const ok = (input, host, covered = false) => {
    const r = schema.parseHost(input);
    assert.equal(r.ok, true, input + " " + r.reason);
    assert.equal(r.host, host);
    assert.equal(r.covered, covered);
  };
  ok("Canvas.MySchool.edu", "canvas.myschool.edu");
  ok(" https://canvas.myschool.edu/courses/12?x=1 ", "canvas.myschool.edu");
  ok("canvas.myschool.edu.", "canvas.myschool.edu");
  ok("canvas.instructure.com", "canvas.instructure.com", true);
  ok("instructure.com", "instructure.com", true);
  ok("instructure.com.evil.com", "instructure.com.evil.com", false);
});

test("parseHost rejects ports, wildcards, ips and junk with a reason", () => {
  const bad = ["canvas.myschool.edu:8443", "*.myschool.edu", "192.168.1.5", "[::1]", "localhost", "cánvas.edu",
    "canvas..edu", "-bad.edu", "", "a".repeat(296) + ".edu", "   ", 42, null];
  for (const b of bad) {
    const r = schema.parseHost(b);
    assert.equal(r.ok, false, String(b));
    assert.equal(typeof r.reason, "string");
    assert.ok(r.reason.length > 0);
    assert.ok(!/[\u2013\u2014]/.test(r.reason));
  }
});

test("isDefaultHost only accepts real instructure hosts", () => {
  assert.equal(schema.isDefaultHost("instructure.com"), true);
  assert.equal(schema.isDefaultHost("school.instructure.com"), true);
  assert.equal(schema.isDefaultHost("instructure.com.evil.com"), false);
  assert.equal(schema.isDefaultHost("evilinstructure.com"), false);
});
