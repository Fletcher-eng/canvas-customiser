"use strict";
// Stage 11: class progress in the To do widget (progress.js): the time
// windows, done out of total per class, the streak, the shapes and the
// widget settings that the registry normalises.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/schema.js", "widgets/registry.js", "widgets/progress.js"]);
const P = CO.progress;
const DAY = 86400000;
// Wednesday 9 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 9, 10, 0).getTime();
const at = (days, hours = 12) => new Date(new Date(NOW).getFullYear(), 11, 9 + days, hours).toISOString();
const item = (over) => ({ key: "k" + Math.random(), courseId: "101", courseName: "Biology", dueAt: at(1), points: 10, done: false, ...over });
const opts = (over) => ({ now: NOW, timeframe: "week", count: "all", missing: true, showFor: "open", names: [], ...over });

test("each timeframe covers the window it names", () => {
  const day = (ms) => new Date(ms).getDate();
  const span = (tf) => plain(P.windowOf(tf, NOW)).map(day);
  assert.deepEqual(span("today"), [9, 10]);
  assert.deepEqual(span("3days"), [9, 12]);
  // The week runs Monday 7 to Sunday 13, so Monday's done work counts.
  assert.deepEqual(span("week"), [7, 14]);
  assert.deepEqual(span("2weeks"), [9, 23]);
  const [a, b] = P.windowOf("month", NOW);
  assert.equal(new Date(a).getDate(), 1);
  assert.equal(new Date(b).getMonth(), 0);
  // Unknown words fall back to the week.
  assert.deepEqual(plain(P.windowOf("fortnightish", NOW)), plain(P.windowOf("week", NOW)));
});

test("the planner range only ever grows to cover the window", () => {
  assert.deepEqual(plain(P.range("week", 14, NOW)), { back: 7, ahead: 14 });
  assert.deepEqual(plain(P.range("today", 3, NOW)), { back: 7, ahead: 3 });
  const m = P.range("month", 3, NOW);
  assert.ok(m.back >= 8 && m.ahead >= 23, JSON.stringify(m));
});

test("done out of total per class, sorted by name, feeds and own tasks left out", () => {
  const list = P.count([
    item({ done: true }), item({}), item({ courseId: "102", courseName: "Art", done: false }),
    item({ courseId: null, courseName: "Calendar" }), item({ dueAt: null }), item({ dueAt: at(30) }),
  ], opts());
  assert.deepEqual(plain(list), [
    { courseId: "102", name: "Art", done: 0, total: 1, missing: 0 },
    { courseId: "101", name: "Biology", done: 1, total: 2, missing: 0 },
  ]);
});

test("show for: only classes with open tasks, or all classes with 0 of 0 for the quiet ones", () => {
  const items = [item({ done: true }), item({ courseId: "102", courseName: "Art" })];
  assert.deepEqual(plain(P.count(items, opts())).map((c) => c.name), ["Art"]);
  const all = plain(P.count(items, opts({ showFor: "all", names: [["103", "Chemistry"]] })));
  assert.deepEqual(all.map((c) => [c.name, c.done, c.total]), [["Art", 0, 1], ["Biology", 1, 1], ["Chemistry", 0, 0]]);
});

test("count toward progress: only items with points", () => {
  const items = [item({ points: null }), item({ points: 0 }), item({ points: 5, done: true })];
  assert.equal(P.count(items, opts({ showFor: "all", count: "points" }))[0].total, 1);
  assert.equal(P.count(items, opts({ showFor: "all" }))[0].total, 3);
});

test("missing items from before the window count, and drop out when missing is off", () => {
  const late = item({ dueAt: new Date(NOW - 5 * DAY).toISOString() });
  const lateThisWeek = item({ dueAt: new Date(NOW - 1 * DAY).toISOString() });
  const on = P.count([late, lateThisWeek, item({ dueAt: at(0, 15) })], opts({ timeframe: "today", showFor: "all" }))[0];
  assert.deepEqual([on.done, on.total, on.missing], [0, 3, 2]);
  const off = P.count([late, lateThisWeek, item({ dueAt: at(0, 15) })], opts({ timeframe: "today", missing: false, showFor: "all" }))[0];
  assert.deepEqual([off.done, off.total, off.missing], [0, 1, 0]);
  assert.match(P.label(on, "today"), /^Biology: 0 of 3 done today, 2 missing$/);
  assert.equal(P.label({ name: "Art", done: 0, total: 0, missing: 0 }, "week"), "Art: nothing due this week");
});

test("each shape draws as a small tree, hidden from screen readers, for 0 of 0, 0 of 5, 5 of 5 and many items", () => {
  for (const kind of P.SHAPES) {
    for (const [done, total] of [[0, 0], [0, 5], [5, 5], [3, 40]]) {
      const t = P.shape(kind, done, total);
      if (kind === "none") {
        assert.equal(t, null);
        continue;
      }
      assert.equal(t[1]["aria-hidden"], "true", kind);
      assert.match(t[1].class, /^pShape p-/, kind);
      if (done === 0) assert.match(t[1].class, /\bzero\b/, kind + " 0 of " + total);
      if (total && done >= total) assert.match(t[1].class, /\bfull\b/, kind);
      if (!total) assert.match(t[1].class, /\bempty\b/, kind);
    }
  }
  const ring = P.shape("ring", 2, 5);
  assert.equal(ring[0], "s:svg");
  assert.equal(ring[3][1]["stroke-dasharray"], "40.0 100");
  const donut = P.shape("donut", 3, 4);
  assert.deepEqual([donut[4][0], donut[4][2]], ["s:text", "3"]);
  assert.equal(P.shape("square", 1, 4)[2][1].style, "height:25.0%");
  assert.equal(P.shape("bar", 5, 5)[2][1].style, "width:100.0%");
  const dots = P.shape("dots", 2, 4);
  assert.deepEqual(plain(dots.slice(2).map((d) => d[1].class)), ["on", "on", "", ""]);
  // A dot each for up to MAX_DOTS items, a bar beyond that.
  assert.equal(P.shape("dots", 3, 40)[1].class.includes("p-bar"), true);
  assert.equal(P.shape("dots", 0, 0).length, 3, "0 of 0 still draws one empty dot");
});

test("the build step turns a tree into nodes with styles set through the style object", () => {
  const made = [];
  const node = (tag, ns) => {
    const el = { tag, ns, attrs: {}, kids: [], style: {}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.kids.push(c); return c; } };
    made.push(el);
    return el;
  };
  const doc = { createElement: (t) => node(t, null), createElementNS: (ns, t) => node(t, ns), createTextNode: (t) => ({ text: t }) };
  const svg = P.build(doc, P.shape("donut", 1, 2));
  assert.equal(svg.ns, "http://www.w3.org/2000/svg");
  assert.equal(svg.kids.length, 3);
  assert.equal(svg.kids[2].kids[0].text, "1");
  const sq = P.build(doc, P.shape("square", 1, 2));
  assert.equal(sq.kids[0].style.cssText, "height:50.0%");
  assert.equal(sq.kids[0].attrs.style, undefined);
  assert.equal(P.build(doc, null), null);
});

test("the streak counts days with everything done, holds over empty days and starts fresh gently", () => {
  const dayAt = (d) => new Date(new Date(NOW).getFullYear(), 11, 9 + d, 12).toISOString();
  const today = Math.round(new Date(2026, 11, 9).getTime() / DAY);
  const items = [
    item({ dueAt: dayAt(-3), done: true }),
    item({ dueAt: dayAt(-2), done: true }), item({ dueAt: dayAt(-2), done: true }),
    // Nothing due yesterday: the streak holds.
    item({ dueAt: dayAt(0, 9), done: true }),
  ];
  const r = P.streak({ days: 4, through: today - 4 }, items, NOW);
  assert.deepEqual(plain(r.state), { days: 6, through: today - 1 });
  assert.equal(r.shown, 7, "today counts once everything due today is done");
  const broken = P.streak({ days: 4, through: today - 4 }, [...items, item({ dueAt: dayAt(-1), done: false })], NOW);
  assert.equal(broken.state.days, 0);
  // Asked again the same day, nothing is counted twice.
  assert.deepEqual(plain(P.streak(r.state, items, NOW).state), plain(r.state));
  // A long gap the planner cannot see starts fresh.
  assert.equal(P.streak({ days: 9, through: today - 30 }, [], NOW).state.days, 0);
  assert.equal(P.streak({ days: "x", through: null }, [], NOW).state.days, 0);
  assert.equal(P.streakText(0), "0 days, start fresh any time");
  assert.equal(P.streakText(1), "1 day in a row");
  assert.equal(P.streakText(5), "5 days in a row");
});

test("the To do settings fall back to calm defaults and refuse junk", () => {
  const def = { defaults: { ...P.DEFAULTS }, fields: P.FIELDS };
  const W = CO.widgets;
  assert.deepEqual(plain(W.normaliseConfig(def, {})), plain(P.DEFAULTS));
  const junk = W.normaliseConfig(def, { progress: "loud", shape: "hexagon", showFor: 3, count: null, timeframe: "year", streak: "yes", groupBy: { a: 1 }, dueFormat: "<b>", urgent: 0, missing: "", __proto__: { polluted: true } });
  assert.equal(junk.progress, "look");
  assert.equal(junk.shape, "look");
  assert.equal(junk.showFor, "open");
  assert.equal(junk.count, "all");
  assert.equal(junk.timeframe, "week");
  assert.equal(junk.groupBy, "day");
  assert.equal(junk.dueFormat, "relative");
  assert.equal(junk.polluted, undefined);
  const good = W.normaliseConfig(def, { progress: "on", shape: "dots", showFor: "all", count: "points", timeframe: "month", streak: true, groupBy: "class", dueFormat: "date", urgent: false, missing: false });
  assert.deepEqual(plain(good), { progress: "on", shape: "dots", showFor: "all", count: "points", timeframe: "month", streak: true, groupBy: "class", dueFormat: "date", urgent: false, missing: false });
  // Off by default: no streak, and progress follows the look (Calm has none).
  assert.equal(P.DEFAULTS.streak, false);
  assert.equal(P.DEFAULTS.progress, "look");
});
