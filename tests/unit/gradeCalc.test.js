"use strict";
// Hand worked grade fixtures. Every expected number is written out in the
// comment next to it, so a change in the maths shows up as a plain sum.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "grades/calc.js"]);
const G = CO.grades;
const CUTOFFS = plain(CO.schema.defaults().grades.cutoffs);

function a(id, score, possible, extra = {}) {
  const sub = score === undefined ? null : { score, ...(extra.sub || {}) };
  return { id: String(id), name: "A" + id, points_possible: possible, submission: sub, ...(extra.top || {}) };
}
function group(id, weight, assignments, rules = null) {
  return { id: String(id), name: "G" + id, group_weight: weight, rules, assignments };
}
const close = (x, y, eps = 1e-9) => assert.ok(Math.abs(x - y) < eps, x + " is not " + y);

test("unweighted: earned over possible across all groups", () => {
  // (45 + 30) / (50 + 40) = 75 / 90 = 83.333...
  const r = G.calcCourse([group(1, null, [a(1, 45, 50)]), group(2, null, [a(2, 30, 40)])], { weighted: false });
  close(r.percent, 7500 / 90);
  assert.equal(r.earned, 75);
  assert.equal(r.possible, 90);
  close(r.groups[0].percent, 90);
  close(r.groups[1].percent, 75);
  assert.equal(r.groups[0].counted, 1);
});

test("weighted: a zero weight group adds nothing and an empty group is ignored", () => {
  // (80 * 40 + 90 * 60 + 10 * 0) / (40 + 60 + 0) = 8600 / 100 = 86. The empty
  // group of weight 20 would give 8600 / 120 if it were wrongly counted.
  const groups = [
    group(1, 40, [a(1, 80, 100)]),
    group(2, 60, [a(2, 45, 50)]),
    group(3, 0, [a(3, 10, 100)]),
    group(4, 20, []),
  ];
  const r = G.calcCourse(groups, { weighted: true });
  close(r.percent, 86);
  assert.equal(r.groups[3].percent, null);
  assert.equal(r.groups[3].counted, 0);
  assert.equal(r.groups[0].weight, 40);
});

test("weighted: weights that do not add to 100 are rescaled", () => {
  // (50 * 10 + 100 * 30) / 40 = 3500 / 40 = 87.5
  const r = G.calcCourse([group(1, 10, [a(1, 5, 10)]), group(2, 30, [a(2, 20, 20)])], { weighted: true });
  close(r.percent, 87.5);
});

test("weighted with every weight zero falls back to the unweighted sum", () => {
  // (5 + 20) / (10 + 20) = 83.333...
  const r = G.calcCourse([group(1, 0, [a(1, 5, 10)]), group(2, 0, [a(2, 20, 20)])], { weighted: true });
  close(r.percent, 2500 / 30);
});

const FOUR = () => [a(1, 10, 10), a(2, 6, 10), a(3, 8, 10), a(4, 1, 4)];

test("drop lowest removes the worst ratio in the group", () => {
  // 1 / 4 is the lowest ratio, so (10 + 6 + 8) / 30 = 80
  const r = G.calcCourse([group(1, null, FOUR(), { drop_lowest: 1 })], { weighted: false });
  close(r.percent, 80);
  assert.equal(r.groups[0].counted, 3);
});

test("drop highest removes the best ratio in the group", () => {
  // 10 / 10 is the best, so (6 + 8 + 1) / 24 = 62.5
  const r = G.calcCourse([group(1, null, FOUR(), { drop_highest: 1 })], { weighted: false });
  close(r.percent, 62.5);
});

test("never_drop protects an assignment from being dropped", () => {
  // 1 / 4 is protected, so 6 / 10 goes: (10 + 8 + 1) / 24 = 79.1666...
  const r = G.calcCourse([group(1, null, FOUR(), { drop_lowest: 1, never_drop: ["4"] })], { weighted: false });
  close(r.percent, 1900 / 24);
});

// These two follow the independent review's description of Canvas
// (docs/REVIEW_PART1.md, I2 and I3); not checked on a real account.
test("weighted: weights that add to more than 100 are not scaled down", () => {
  // 90 * 100 / 100 + 100 * 10 / 100 = 90 + 10 = 100
  const r = G.calcCourse([group(1, 100, [a(1, 90, 100)]), group(2, 10, [a(2, 10, 10)])], { weighted: true });
  close(r.percent, 100);
});

test("drop lowest keeps the set with the best group total, not the worst ratio", () => {
  // Dropping 0 of 1 gives 150 / 200 = 75; dropping 50 of 100 gives 100 / 101 = 99.0099
  const r = G.calcCourse([group(1, null, [a(1, 0, 1), a(2, 50, 100), a(3, 100, 100)], { drop_lowest: 1 })], { weighted: false });
  close(r.percent, 10000 / 101);
});

test("drop highest keeps the set with the lowest group total", () => {
  // Keep two of 1 of 1, 50 of 100, 100 of 100. Dropping 100 of 100 gives 51 / 101 = 50.495,
  // dropping 1 of 1 gives 150 / 200 = 75, so 100 of 100 goes.
  const r = G.calcCourse([group(1, null, [a(1, 1, 1), a(2, 50, 100), a(3, 100, 100)], { drop_highest: 1 })], { weighted: false });
  close(r.percent, 5100 / 101);
});

test("best set drops match brute force on groups larger than 12, and stay fast for 60", () => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const make = (n) => Array.from({ length: n }, (_, i) => {
    const p = 1 + Math.floor(rnd() * 100);
    return a(i + 1, Math.round(rnd() * p), p);
  });
  // Brute force over every kept set, for a 14 item group dropping 3.
  const best = (items, drop, maximise) => {
    let out = null;
    const n = items.length;
    for (let mask = 0; mask < 1 << n; mask++) {
      let bits = 0;
      let s = 0;
      let p = 0;
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) {
          bits++;
          s += items[i].submission.score;
          p += items[i].points_possible;
        }
      }
      if (bits !== n - drop) continue;
      const r = (s / p) * 100;
      if (out === null || (maximise ? r > out : r < out)) out = r;
    }
    return out;
  };
  for (let round = 0; round < 5; round++) {
    const items = make(14);
    close(G.calcCourse([group(1, null, items, { drop_lowest: 3 })], { weighted: false }).percent, best(items, 3, true), 1e-7);
    close(G.calcCourse([group(1, null, items, { drop_highest: 3 })], { weighted: false }).percent, best(items, 3, false), 1e-7);
  }
  const big = make(60);
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) G.calcCourse([group(1, null, big, { drop_lowest: 5, drop_highest: 5 })], { weighted: false });
  assert.ok(Date.now() - t0 < 500, "60 assignments must stay fast");
});

test("dropping more than a group holds keeps one assignment", () => {
  const r = G.calcCourse([group(1, null, [a(1, 5, 10), a(2, 9, 10)], { drop_lowest: 5 })], { weighted: false });
  close(r.percent, 90);
  assert.equal(r.groups[0].counted, 1);
});

test("excused work is ignored", () => {
  const r = G.calcCourse([group(1, null, [a(1, 0, 100, { sub: { excused: true } }), a(2, 50, 50)])], { weighted: false });
  close(r.percent, 100);
});

test("extra credit with zero or null possible adds to earned only", () => {
  // (90 + 15 + 5) / 100 = 110
  const r = G.calcCourse([group(1, 50, [a(1, 90, 100), a(2, 15, 0), a(3, 5, null)])], { weighted: true });
  close(r.percent, 110);
  close(r.groups[0].percent, 110);
});

test("scores above possible are allowed", () => {
  const r = G.calcCourse([group(1, null, [a(1, 12, 10)])], { weighted: false });
  close(r.percent, 120);
});

test("ungraded work is ignored for current and counts as zero for final", () => {
  const groups = [group(1, null, [a(1, 40, 50), a(2, null, 50), { id: "3", name: "no sub", points_possible: 50 }])];
  close(G.calcCourse(groups, { weighted: false }).percent, 80);
  // 40 / 150
  close(G.calcCourse(groups, { weighted: false, treatUngradedAsZero: true }).percent, 4000 / 150);
});

test("omit_from_final_grade is ignored", () => {
  const r = G.calcCourse([group(1, null, [a(1, 40, 50), a(2, 0, 50, { top: { omit_from_final_grade: true } })])], { weighted: false });
  close(r.percent, 80);
});

test("odd input never throws and nothing counted gives null", () => {
  const odd = [
    group(1, null, [a(1, null, null), { id: "2", points_possible: null, submission: null }, null, "x", {}]),
    { id: "9" },
    group(3, "40", null),
  ];
  const r = G.calcCourse(odd, { weighted: true });
  assert.equal(r.percent, null);
  assert.equal(G.calcCourse([], { weighted: false }).percent, null);
  assert.equal(G.calcCourse(null, {}).percent, null);
});

test("what if scores change the result without touching the input", () => {
  const groups = [group(1, null, [a(1, 40, 50), a(2, null, 50)])];
  const before = JSON.stringify(groups);
  // (40 + 50) / 100 = 90
  close(G.calcCourse(groups, { weighted: false, whatIf: { 2: 50 } }).percent, 90);
  // A what if can replace a real score too: (10 + 50) / 100 = 60
  close(G.calcCourse(groups, { weighted: false, whatIf: { 1: 10, 2: 50 } }).percent, 60);
  // A null what if means "not graded yet": back to 40 / 50
  close(G.calcCourse(groups, { weighted: false, whatIf: { 2: null } }).percent, 80);
  assert.equal(JSON.stringify(groups), before);
});

test("letter rounds to 2 decimals and picks the highest cutoff reached", () => {
  assert.equal(G.letter(89.995, CUTOFFS), "A-");
  assert.equal(G.letter(89.994, CUTOFFS), "B+");
  assert.equal(G.letter(97, CUTOFFS), "A+");
  assert.equal(G.letter(150, CUTOFFS), "A+");
  assert.equal(G.letter(59.99, CUTOFFS), "F");
  assert.equal(G.letter(-5, CUTOFFS), "F");
  assert.equal(G.letter(null, CUTOFFS), null);
});

test("points follow each scale table", () => {
  assert.equal(G.points("A+", "standard4"), 4);
  assert.equal(G.points("A-", "standard4"), 3.7);
  assert.equal(G.points("D-", "standard4"), 0.7);
  assert.equal(G.points("F", "standard4"), 0);
  assert.equal(G.points("A+", "plusminus433"), 4.33);
  assert.equal(G.points("B-", "plusminus433"), 2.67);
  assert.equal(G.points("D+", "plusminus433"), 1.33);
  assert.equal(G.points("A-", "five"), 5);
  assert.equal(G.points("C+", "five"), 3);
  assert.equal(G.points("D", "five"), 2);
  assert.equal(G.points("F", "five"), 0);
  assert.equal(G.points("A", "custom", { A: 4.5 }), 4.5);
  assert.equal(G.points("B", "custom", {}), null);
  assert.equal(G.points("Z", "standard4"), null);
  assert.equal(G.points("A", "nine"), null);
});

test("gpa weights by credits, adds honors and ap bonuses, and skips missing grades", () => {
  const g = { ...plain(CO.schema.defaults().grades), cutoffs: CUTOFFS };
  const courses = [
    { percent: 95, credits: 1, kind: "honors" }, // A 4.0 + 0.5 = 4.5
    { percent: 85, credits: 2, kind: "ap" }, // B 3.0 + 1.0 = 4.0, twice
    { percent: 50, credits: 1, kind: "ap" }, // F stays 0
    { percent: null, credits: 1, kind: "regular" },
    { percent: 99, credits: 0, kind: "regular" },
  ];
  // (4.5 + 8 + 0) / 4 = 3.125, rounded to 3.13
  const r = G.gpa(courses, g);
  assert.equal(r.gpa, 3.13);
  assert.equal(r.credits, 4);
  assert.deepEqual(plain(r.rows[0]), { letter: "A", points: 4.5 });
  assert.deepEqual(plain(r.rows[2]), { letter: "F", points: 0 });
  assert.deepEqual(plain(r.rows[3]), { letter: null, points: null });
  // Custom scales get no bonus: (4 + 6 + 0) / 4 = 2.5
  assert.equal(G.gpa(courses, { ...g, scale: "custom" }).gpa, 2.5);
  assert.equal(G.gpa([], g).gpa, null);
});

test("neededAverage finds the average for a reachable target", () => {
  // 40 of 50 graded, 150 points left: 40 + 1.5x = 160 at x = 80
  const groups = [group(1, null, [a(1, 40, 50), a(2, null, 50), a(3, null, 100)])];
  const r = G.neededAverage(groups, { weighted: false }, 80);
  assert.equal(r.possible, true);
  close(r.needed, 80, 0.05);
  assert.equal(r.remainingPoints, 150);
  assert.equal(r.message, "You need an average of 80.0% on the 2 assignments still to be graded.");
});

test("neededAverage lands within 0.05 of the target with weights and drops", () => {
  const groups = [
    group(1, 30, [a(1, 18, 20), a(2, 11, 20), a(3, null, 20)], { drop_lowest: 1 }),
    group(2, 70, [a(4, 70, 100), a(5, null, 100)]),
    group(3, 0, [a(6, null, 10)]),
  ];
  for (const target of [70, 85, 92.3]) {
    const r = G.neededAverage(groups, { weighted: true }, target);
    assert.equal(r.possible, true, String(target));
    const whatIf = {};
    for (const [id, p] of [["3", 20], ["5", 100], ["6", 10]]) whatIf[id] = (r.needed / 100) * p;
    const got = G.calcCourse(groups, { weighted: true, whatIf }).percent;
    assert.ok(Math.abs(got - target) < 0.05, target + " got " + got);
  }
});

test("neededAverage reports an impossible target and an already safe one", () => {
  const groups = [group(1, null, [a(1, 10, 100), a(2, null, 10)])];
  const hard = G.neededAverage(groups, { weighted: false }, 90);
  assert.equal(hard.possible, false);
  assert.equal(hard.needed, null);
  assert.match(hard.message, /not enough/);
  const one = G.neededAverage([group(1, null, [a(1, 90, 100), a(2, null, 10)])], { weighted: false }, 50);
  assert.equal(one.possible, true);
  assert.equal(one.needed, 0);
  assert.match(one.message, /1 assignment still to be graded/);
  const none = G.neededAverage([group(1, null, [a(1, 90, 100)])], { weighted: false }, 95);
  assert.equal(none.possible, false);
  assert.equal(none.remainingPoints, 0);
  assert.match(none.message, /nothing left to grade/i);
});
