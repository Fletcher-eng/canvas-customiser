"use strict";
// The Focus timer's phase math and its reading of saved data. Time is passed
// in, so every case is exact and nothing waits.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
  "widgets/util.js", "widgets/registry.js", "widgets/types/focusTimer.js"]);
const W = CO.widgets;
const F = W.focusMath;
const MIN = 60000;
const def = W.get("focus");
const C = plain(W.normaliseConfig(def, {}));
const NOW = new Date(2026, 11, 7, 10, 0, 0).getTime();
const TODAY = "2026-12-07";
const state = (over = {}) => ({ phase: "ready", end: 0, left: 0, round: 0, day: TODAY, done: 0, fin: "", at: 0, ...over });
// settle() returns the name of the phase that ended, or "". load is true on
// the first settle after a page load.
const settle = (s, now = NOW, c = C, load = false) => {
  const copy = { ...s };
  const ended = F.settle(copy, c, now, load);
  return [ended, plain(copy)];
};

test("the widget is registered with its label, size and the settings the plan names", () => {
  assert.equal(def.label, "Focus timer");
  assert.deepEqual(plain(W.sizeOf(def)), { cols: 3, rows: 3, min: { cols: 2, rows: 2 } });
  assert.deepEqual(C, { label: "Focus", focus: 25, short: 5, long: 15, rounds: 4, chime: false, auto: false });
  const f = Object.fromEntries(def.fields.map((x) => [x.key, x]));
  assert.deepEqual([f.focus.min, f.focus.max, f.short.min, f.short.max, f.long.min, f.long.max, f.rounds.min, f.rounds.max], [1, 180, 1, 60, 1, 60, 2, 8]);
  assert.deepEqual([f.chime.kind, f.auto.kind, f.label.kind], ["checkbox", "checkbox", "text"]);
  // Junk config is clamped by the shared rules.
  assert.deepEqual(plain(W.normaliseConfig(def, { focus: 999, short: -4, long: "x", rounds: 1, chime: "yes" })),
    { label: "Focus", focus: 180, short: 1, long: 15, rounds: 2, chime: true, auto: false });
});

test("what follows what: focus, short breaks, and a long break after the set rounds", () => {
  const seq = [];
  let s = state({ phase: "focus" });
  for (let i = 0; i < 9; i++) {
    const counted = s.phase === "focus";
    s = { ...s, ...plain(F.after(s, C, counted)) };
    seq.push(s.phase + s.round);
  }
  assert.deepEqual(seq, ["short1", "focus1", "short2", "focus2", "short3", "focus3", "long0", "focus0", "short1"]);
  // A skipped focus phase does not move the round on, so it never earns a long break.
  assert.deepEqual(plain(F.after(state({ phase: "focus", round: 3 }), C, false)), { phase: "short", round: 3 });
  // Ready behaves like focus, and two rounds is the shortest cycle.
  assert.deepEqual(plain(F.after(state({ phase: "focus", round: 1 }), { ...C, rounds: 2 }, true)), { phase: "long", round: 0 });
  assert.deepEqual(plain(F.after(state(), C, false)), { phase: "short", round: 0 });
});

test("time left comes from the end time and now, or the paused time, or the full phase", () => {
  assert.equal(F.left(state({ phase: "focus", end: NOW + 90000 }), C, NOW), 90000);
  assert.equal(F.left(state({ phase: "focus", end: NOW - 5 }), C, NOW), 0);
  assert.equal(F.left(state({ phase: "focus", left: 12345 }), C, NOW), 12345);
  assert.equal(F.left(state(), C, NOW), 25 * MIN);
  assert.equal(F.left(state({ phase: "short" }), C, NOW), 5 * MIN);
  assert.equal(F.left(state({ phase: "long" }), { ...C, long: 60 }, NOW), 60 * MIN);
  assert.equal(F.left(state({ phase: "focus" }), { ...C, focus: 1 }, NOW), MIN);
  assert.deepEqual([25 * MIN, 59999, 1000, 1, 0, 180 * MIN, 61 * MIN + 5000].map(F.clockText), ["25:00", "1:00", "0:01", "0:01", "0:00", "3:00:00", "1:01:05"]);
});

test("on a page load, a phase that ended under 10 minutes ago finishes and counts; an older one resets quietly", () => {
  // Just ended: one session, the break is next and waits for Start; the finish time is kept.
  let [ended, s] = settle(state({ phase: "focus", end: NOW - 1000, done: 2 }), NOW, C, true);
  assert.equal(ended, "focus");
  assert.deepEqual(s, state({ phase: "short", round: 1, done: 3, fin: "focus", at: NOW }));
  // 9 minutes 59 seconds ago still counts.
  [ended, s] = settle(state({ phase: "focus", end: NOW - 10 * MIN + 1000 }), NOW, C, true);
  assert.deepEqual([ended, s.done, s.phase], ["focus", 1, "short"]);
  // 10 minutes or more: back to Ready, nothing counted, the round starts again.
  [ended, s] = settle(state({ phase: "focus", end: NOW - 10 * MIN, done: 2, round: 2 }), NOW, C, true);
  assert.equal(ended, "");
  assert.deepEqual(s, state({ done: 2 }));
  // A finished phase waiting for Start expires the same way, 10 minutes after it finished.
  [, s] = settle(state({ phase: "short", round: 1, done: 3, fin: "focus", at: NOW - 9 * MIN }), NOW, C, true);
  assert.deepEqual([s.phase, s.fin], ["short", "focus"]);
  [, s] = settle(state({ phase: "short", round: 1, done: 3, fin: "focus", at: NOW - 10 * MIN }), NOW, C, true);
  assert.deepEqual(s, state({ done: 3 }));
  // A paused phase never expires.
  [, s] = settle(state({ phase: "focus", left: 5000, round: 1 }), NOW, C, true);
  assert.deepEqual(s, state({ phase: "focus", left: 5000, round: 1 }));
  // A break ending counts nothing.
  [ended, s] = settle(state({ phase: "short", end: NOW - 1000, round: 1, done: 1 }));
  assert.deepEqual([ended, s.phase, s.done, s.fin], ["short", "focus", 1, "short"]);
  // With "start the next phase by itself" the break runs at once, from now,
  // and is not marked finished (so Pause shows the break, not "Focus done").
  [ended, s] = settle(state({ phase: "focus", end: NOW - 1000 }), NOW, { ...C, auto: true });
  assert.deepEqual([ended, s.phase, s.end, s.fin, s.at], ["focus", "short", NOW + 5 * MIN, "", 0]);
  // ... and the fourth one runs the long break.
  [, s] = settle(state({ phase: "focus", end: NOW - 1000, round: 3 }), NOW, { ...C, auto: true });
  assert.deepEqual([s.phase, s.end], ["long", NOW + 15 * MIN]);
  // Running and not yet over, or paused: nothing happens.
  assert.deepEqual(settle(state({ phase: "focus", end: NOW + 1 })), ["", state({ phase: "focus", end: NOW + 1 })]);
  assert.deepEqual(settle(state({ phase: "focus", left: 5000 })), ["", state({ phase: "focus", left: 5000 })]);
  // The fourth focus session ends in a long break.
  [ended, s] = settle(state({ phase: "focus", end: NOW - 1, round: 3 }));
  assert.deepEqual([s.phase, s.round], ["long", 0]);
});

test("after a page load, a phase that ended long ago while the tab slept still counts", () => {
  // The ticker sleeps in a hidden tab; coming back 11 or 40 minutes after the
  // end is not a page load, so the session counts and the break is next.
  for (const ago of [11, 40]) {
    const [ended, s] = settle(state({ phase: "focus", end: NOW - ago * MIN, round: 1, done: 2 }));
    assert.deepEqual([ended, s.phase, s.done, s.round, s.fin], ["focus", "short", 3, 2, "focus"], ago + " minutes");
  }
});

test("the session count starts again on a new local day, at local midnight", () => {
  const midnight = new Date(2026, 11, 8, 0, 0, 0).getTime();
  let [, s] = settle(state({ done: 5 }), midnight - 1);
  assert.deepEqual([s.day, s.done], [TODAY, 5]);
  [, s] = settle(state({ done: 5 }), midnight);
  assert.deepEqual([s.day, s.done], ["2026-12-08", 0]);
  // A session that ends just after midnight is the first of the new day.
  [, s] = settle(state({ phase: "focus", end: midnight + 1000, done: 7 }), midnight + 2000);
  assert.deepEqual([s.day, s.done], ["2026-12-08", 1]);
  // So is one that ended at 23:58 but is only settled at 00:02: it counts
  // toward the day it is seen on.
  [, s] = settle(state({ phase: "focus", end: midnight - 2 * MIN, done: 7 }), midnight + 2 * MIN, C, true);
  assert.deepEqual([s.day, s.done, s.phase], ["2026-12-08", 1, "short"]);
  // A first load with no day yet takes today.
  [, s] = settle(state({ day: "" }));
  assert.equal(s.day, TODAY);
});

test("saved data is read safely: good state is kept exactly", () => {
  for (const s of [state(), state({ phase: "focus", end: NOW + 60000, round: 2, done: 3 }), state({ phase: "short", left: 2000, round: 1 }),
    state({ phase: "long", fin: "focus", done: 99 }), state({ phase: "short", fin: "focus", at: NOW - 3 * MIN }),
    state({ phase: "focus", end: NOW - 23 * 60 * MIN })]) {
    assert.deepEqual(plain(F.read(s, C, NOW)), s);
  }
});

test("saved data is read safely: odd values end in Ready or are clamped", () => {
  const ready = (over = {}) => state({ day: "", ...over });
  const cases = [
    [null, ready()], [undefined, ready()], [42, ready()], ["focus", ready()], [[], ready()],
    [{ phase: "focus", end: NOW + 1441 * MIN }, ready()],
    // An end further ahead than the phase is long is cut to its length, so
    // 23 hours of junk, or a timer started at 180 minutes and then set to 25,
    // shows no more than 25:00.
    [{ phase: "focus", end: NOW + 23 * 60 * MIN }, ready({ phase: "focus", end: NOW + 25 * MIN })],
    [{ phase: "short", end: NOW + 170 * MIN }, ready({ phase: "short", end: NOW + 5 * MIN })],
    [{ phase: "focus", end: NOW - 25 * 60 * MIN }, ready()],
    [{ phase: "focus", end: NOW + 0.5 }, ready()],
    [{ phase: "focus", end: String(NOW + 1000) }, ready()],
    [{ phase: "focus", end: NOW + 1000, left: 5000 }, ready()],
    [{ phase: "ready", end: NOW + 1000 }, ready()],
    [{ phase: "ready", left: 1000 }, ready()],
    // A paused time or finish time that is there but not valid is odd too.
    [{ phase: "short", left: 6 * MIN }, ready()],
    [{ phase: "focus", left: "junk" }, ready()],
    [{ phase: "short", left: 99999999 }, ready()],
    [{ phase: "short", fin: "focus", at: NOW + 1000 }, ready()],
    [{ phase: "short", fin: "focus", at: NOW - 1441 * MIN }, ready()],
    [{ phase: "focus", round: 9, done: -1, fin: "ready", day: "yesterday" }, ready({ phase: "focus" })],
    [{ phase: "focus", done: 1e9 }, ready({ phase: "focus" })],
    [{ phase: "__proto__" }, ready()],
    [JSON.parse('{"__proto__": {"phase": "focus"}, "done": 3}'), ready({ done: 3 })],
    [{ phase: "focus", day: ["2026-12-07"] }, ready({ phase: "focus" })],
  ];
  for (const [raw, want] of cases) assert.deepEqual(plain(F.read(raw, C, NOW)), want, JSON.stringify(raw));
});

// Every safe state: a known phase, whole numbers in range, at most one of an
// end time and a paused time, an end time within a day of now.
function assertSafe(s, c, now) {
  assert.deepEqual(Object.keys(s), ["phase", "end", "left", "round", "day", "done", "fin", "at"]);
  assert.ok(["ready", "focus", "short", "long"].includes(s.phase));
  assert.ok(["", "focus", "short", "long"].includes(s.fin));
  for (const k of ["end", "left", "round", "done"]) assert.ok(Number.isInteger(s[k]) && s[k] >= 0, k);
  assert.ok(s.round < c.rounds && s.done <= 99);
  assert.ok(!(s.end && s.left));
  const full = (s.phase === "short" ? c.short : s.phase === "long" ? c.long : c.focus) * MIN;
  assert.ok(s.left <= full);
  if (s.end) assert.ok(s.end >= now - 1440 * MIN && s.end <= now + full);
  assert.ok(Number.isInteger(s.at) && (s.at === 0 || (s.at >= now - 1440 * MIN && s.at <= now)));
  if (s.phase === "ready") assert.deepEqual([s.end, s.left], [0, 0]);
  assert.ok(typeof s.day === "string" && (s.day === "" || /^\d{4}-\d\d-\d\d$/.test(s.day)));
}

test("a fuzz of 2000 junk saved values always ends in a safe state, before and after settling", () => {
  let seed = 15;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const junk = () => pick([
    undefined, null, NaN, Infinity, -Infinity, 0, -1, 1, 0.5, 1e21, -1e21, Number.MAX_SAFE_INTEGER, "", "focus", "12", "2026-12-07",
    "__proto__", true, false, [], [1], {}, { a: 1 }, NOW, NOW + 1000, NOW - 1000, NOW + 25 * MIN, NOW + 181 * MIN, NOW - 9 * MIN,
    NOW - 11 * MIN, NOW - 1439 * MIN, NOW - 1441 * MIN, NOW + 1e12, -NOW, Math.floor(rand() * 2e13) - 1e13, Math.floor(rand() * 200) - 50,
    rand() * 1e6, "ready", "short", "long", "constructor",
  ]);
  for (let i = 0; i < 2000; i++) {
    const raw = {};
    for (const k of ["phase", "end", "left", "round", "day", "done", "fin", "at", "__proto__", "extra"]) if (rand() < 0.7) raw[k] = junk();
    const c = plain(W.normaliseConfig(def, { focus: junk(), short: junk(), long: junk(), rounds: junk(), auto: junk() }));
    const now = NOW + Math.floor(rand() * 3 * 1440 * MIN) - 1440 * MIN;
    const s = plain(F.read(rand() < 0.1 ? junk() : raw, c, now));
    assertSafe(s, c, now);
    F.settle(s, c, now, rand() < 0.5);
    assertSafe(plain(s), c, now);
    // Read again, it is the same state.
    assert.deepEqual(plain(F.read(s, c, now)), plain(s));
  }
});
