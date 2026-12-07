"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "widgets/util.js"], { URL });
const U = CO.wutil;

test("newId gives 8 lowercase letters and digits", () => {
  for (let i = 0; i < 50; i++) assert.match(U.newId(), /^[a-z0-9]{8}$/);
  assert.equal(U.newId(() => 0), "aaaaaaaa");
  assert.match(U.newId(() => 0.9999), /^[a-z0-9]{8}$/);
});

// Stage 9B: placement moved from window pixels to grid cells in gridMath.
// The same promises are checked there: a box always stays inside the grid
// and odd numbers fall back instead of throwing.
test("placement now lives in gridMath and keeps every box inside the grid", () => {
  for (const gone of ["snap", "placeBox", "boxToFraction", "MIN_W", "MIN_H"]) assert.equal(U[gone], undefined, gone);
  const G = loadCO(["widgets/gridMath.js"]).gridMath;
  const edge = G.clampToColumns({ id: "a", col: 11, row: 0, cols: 5, rows: 2 });
  assert.ok(edge.col + edge.cols <= 12);
  for (const bad of [-1, NaN, "x"]) {
    const b = G.clampToColumns({ id: "a", col: bad, row: bad, cols: 3, rows: 2 });
    assert.equal(b.col, 0);
    assert.equal(b.row, 0);
  }
  const big = G.clampToColumns({ id: "a", col: 0, row: 0, cols: 800, rows: 800 });
  assert.deepEqual([big.cols, big.rows], [12, 24]);
  const tiny = G.clampToColumns({ id: "a", col: 0, row: 0, cols: 0, rows: 0 });
  assert.deepEqual([tiny.cols, tiny.rows], [1, 1]);
});

test("courseColour prefers custom, then course, then a stable fallback", () => {
  const course = { id: "12", course_color: "#00AA00" };
  assert.equal(U.courseColour(course, { course_12: "#FF0000" }), "#ff0000");
  assert.equal(U.courseColour(course, { course_12: "red;}" }), "#00aa00");
  assert.equal(U.courseColour(course, {}), "#00aa00");
  const a = U.courseColour({ id: "77" }, {});
  assert.match(a, /^#[0-9a-f]{6}$/);
  assert.equal(U.courseColour({ id: "77" }, null), a);
  assert.equal(U.courseColour({ id: "77", course_color: "url(x)" }, {}), a);
});

test("gradeText handles hidden, missing, letters and two enrollments", () => {
  assert.deepEqual(plain(U.gradeText({ hide_final_grades: true, enrollments: [{ type: "student", computed_current_score: 90 }] }, "current")),
    { text: "Hidden", hidden: true });
  assert.deepEqual(plain(U.gradeText({ enrollments: [{ type: "student", computed_current_score: null }] }, "current")),
    { text: "No grade", hidden: false });
  assert.deepEqual(plain(U.gradeText({}, "current")), { text: "No grade", hidden: false });
  assert.equal(U.gradeText({ enrollments: [{ type: "student", computed_current_score: "93.456" }] }, "current").text, "93.5%");
  assert.equal(U.gradeText({ enrollments: [{ type: "student", computed_current_score: 88, computed_current_grade: "B+" }] }, "current").text, "88.0% B+");
  assert.equal(U.gradeText({ enrollments: [{ type: "student", computed_current_score: 88, computed_current_letter_grade: "B" }] }, "current").text, "88.0% B");
  assert.equal(U.gradeText({ enrollments: [{ type: "student", computed_final_score: 70.04, computed_final_grade: "C" }] }, "final").text, "70.0% C");
  const two = { enrollments: [{ type: "observer", computed_current_score: 10 }, { type: "student", computed_current_score: 95 }] };
  assert.equal(U.gradeText(two, "current").text, "95.0%");
  assert.equal(U.gradeText({ enrollments: [{ type: "ta", computed_current_score: 50 }] }, "current").text, "50.0%");
  assert.equal(U.gradeText({ enrollments: [{ type: "student", computed_current_score: "abc" }] }, "current").text, "No grade");
});

test("urgency uses the local calendar day", () => {
  const now = new Date(2026, 11, 2, 12, 0).getTime();
  const at = (d, h) => new Date(2026, 11, d, h, 0).toISOString();
  assert.equal(U.urgency(at(2, 9), now), "overdue");
  assert.equal(U.urgency(at(1, 23), now), "overdue");
  assert.equal(U.urgency(at(2, 23), now), "today");
  assert.equal(U.urgency(at(3, 1), now), "soon");
  assert.equal(U.urgency(at(5, 23), now), "soon");
  assert.equal(U.urgency(at(6, 1), now), "later");
  assert.equal(U.urgency(null, now), "none");
  assert.equal(U.urgency("not a date", now), "none");
});

test("normalisePlannerItem reads an assignment", () => {
  const raw = {
    plannable_id: "55", plannable_type: "assignment", course_id: "12", context_name: "Maths",
    html_url: "/courses/12/assignments/55", plannable_date: "2026-12-03T10:00:00Z",
    plannable: { title: "Worksheet 3", due_at: "2026-12-03T10:00:00Z", points_possible: 12.5 },
    submissions: { submitted: false, excused: false },
  };
  assert.deepEqual(plain(U.normalisePlannerItem(raw, "https://school.instructure.com")), {
    key: "assignment:55", title: "Worksheet 3", courseId: "12", courseName: "Maths",
    dueAt: "2026-12-03T10:00:00Z", kind: "assignment", points: 12.5, path: "/courses/12/assignments/55", canvasDone: false, missing: false,
  });
  // Points that are missing or not a usable number are left out.
  for (const points_possible of [undefined, null, "10", -1, NaN]) {
    assert.equal(U.normalisePlannerItem({ ...raw, plannable: { ...raw.plannable, points_possible } }, "").points, null, String(points_possible));
  }
});

test("todoGroup sorts due times into the to do list's groups", () => {
  const now = new Date(2026, 11, 2, 12, 0).getTime();
  const at = (days, h = 12) => new Date(2026, 11, 2 + days, h, 0).toISOString();
  assert.equal(U.todoGroup(at(0, 11), now), "overdue");
  assert.equal(U.todoGroup(at(-3), now), "overdue");
  assert.equal(U.todoGroup(at(0, 23), now), "today");
  assert.equal(U.todoGroup(at(1, 0), now), "tomorrow");
  assert.equal(U.todoGroup(at(2), now), "week");
  assert.equal(U.todoGroup(at(6, 23), now), "week");
  assert.equal(U.todoGroup(at(7, 0), now), "later");
  assert.equal(U.todoGroup(at(40), now), "later");
  for (const v of [null, "", "soon"]) assert.equal(U.todoGroup(v, now), "none");
});

test("isoDate and shiftDays give local calendar dates", () => {
  assert.equal(U.isoDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  const d = U.shiftDays(3);
  assert.deepEqual([d.getHours(), d.getMinutes()], [0, 0]);
  assert.equal(U.dayIndex(d.getTime()) - U.dayIndex(Date.now()), 3);
});

test("normalisePlannerItem reads a quiz and a planner note", () => {
  const quiz = U.normalisePlannerItem({
    plannable_id: 9, plannable_type: "quiz", plannable: { title: "Quiz 1", course_id: 4 },
    plannable_date: "2026-12-04T10:00:00Z", html_url: "https://school.instructure.com/courses/4/quizzes/9",
    submissions: { submitted: true },
  }, "https://school.instructure.com");
  assert.equal(quiz.kind, "quiz");
  assert.equal(quiz.courseId, "4");
  assert.equal(quiz.path, "/courses/4/quizzes/9");
  assert.equal(quiz.canvasDone, true);
  assert.equal(quiz.dueAt, "2026-12-04T10:00:00Z");

  const note = U.normalisePlannerItem({
    plannable_id: "3", plannable_type: "planner_note", plannable: { title: "Buy pens", todo_date: "2026-12-05T00:00:00Z" },
    plannable_date: "2026-12-05T00:00:00Z", planner_override: { marked_complete: true }, html_url: "https://evil.test/x",
  }, "https://school.instructure.com");
  assert.equal(note.kind, "note");
  assert.equal(note.courseId, null);
  assert.equal(note.courseName, "");
  assert.equal(note.path, null);
  assert.equal(note.canvasDone, true);
});

test("normalisePlannerItem is defensive", () => {
  assert.equal(U.normalisePlannerItem({}), null);
  assert.equal(U.normalisePlannerItem(null), null);
  assert.equal(U.normalisePlannerItem({ plannable: { title: "   " } }), null);
  const evil = U.normalisePlannerItem({
    title: '<img src=x onerror="window.__pwned=1">', course_id: "12abc", html_url: "javascript:alert(1)",
    plannable_type: "wiki_page",
  });
  assert.equal(evil.title, '<img src=x onerror="window.__pwned=1">');
  assert.equal(evil.courseId, null);
  assert.equal(evil.path, null);
  assert.equal(evil.kind, "page");
  assert.equal(evil.key, 'page:<img src=x onerror="window.__pwned=1">');
  assert.equal(U.normalisePlannerItem({ title: "x", html_url: "//evil.test/a" }).path, null);
  // Browsers read a back slash after the first slash as a second slash.
  assert.equal(U.normalisePlannerItem({ title: "x", html_url: "/\\evil.test/a" }).path, null);
  assert.equal(U.normalisePlannerItem({ title: "x", html_url: "/\tevil" }, "https://s.instructure.com").path, null);
  assert.equal(U.normalisePlannerItem({ title: "x", html_url: "/courses/1?a=b#c" }).path, "/courses/1?a=b#c");
  assert.equal(U.normalisePlannerItem({ title: "x", plannable_type: "something" }).kind, "other");
});

test("countdownParts splits the gap", () => {
  const now = 1000000;
  const future = now + ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000;
  assert.deepEqual(plain(U.countdownParts(future, now)), { past: false, days: 2, hours: 3, minutes: 4, seconds: 5 });
  assert.deepEqual(plain(U.countdownParts(now - 61000, now)), { past: true, days: 0, hours: 0, minutes: 1, seconds: 1 });
  assert.deepEqual(plain(U.countdownParts(now, now)), { past: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
});

// Stage 15: several lazy groups bring util.js, so it can load twice in one
// page. The first copy stays, so privacy mode set on it still holds for
// grades marked after the second load.
test("util.js loaded a second time keeps privacy mode on", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const { SRC } = require("../helpers/load.js");
  const context = vm.createContext({ URL });
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(SRC, f), "utf8"), context);
  ["core/ns.js", "core/colour.js", "widgets/util.js"].forEach(run);
  const first = context.CO.wutil;
  first.setPrivacy({ querySelectorAll: () => [] }, true);
  run("widgets/util.js");
  assert.equal(context.CO.wutil, first, "the second load left the first copy in place");
  const attrs = {};
  const el = { matches: () => false, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } };
  context.CO.wutil.markPrivate(el);
  assert.equal(attrs["aria-hidden"], "true", "a grade marked later is still hidden from screen readers");
});
