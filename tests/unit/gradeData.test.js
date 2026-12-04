"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const calls = [];
const fakeFetch = async (url) => {
  calls.push(url);
  return { status: 200, redirected: false, headers: { get: () => null }, text: async () => "[]" };
};
const CO = loadCO(
  ["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "api/canvasApi.js", "grades/calc.js", "grades/data.js"],
  { location: { origin: "https://canvas.school.edu" }, fetch: fakeFetch, setTimeout, URL },
);
const G = CO.grades;

test("normaliseGroups reads a messy fixture defensively", () => {
  const raw = [
    {
      id: 11, name: "Homework", group_weight: "40", position: 1, extra: { deep: true },
      rules: { drop_lowest: "1", never_drop: [301, "x"], weird: 1 },
      assignments: [
        { id: 301, name: "One", points_possible: "10", submission: { score: "9.5", excused: false, workflow_state: "graded", body: "secret" } },
        { id: "302", name: 5, points_possible: null },
        { name: "no id", points_possible: 10 },
        { id: 303, points_possible: 20, omit_from_final_grade: true, submission: null },
        { id: 304, points_possible: 10, submission: { score: null, excused: true } },
        { id: 305, points_possible: 10, submission: [{ score: 7 }] },
        "junk",
      ],
    },
    { name: "no id at all", assignments: [] },
    { id: "12", name: "Tests", group_weight: null, rules: null },
    null,
    7,
  ];
  const out = plain(G.normaliseGroups(raw));
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], {
    id: "11", name: "Homework", group_weight: 40,
    rules: { drop_lowest: 1, drop_highest: 0, never_drop: ["301", "x"] },
    assignments: [
      { id: "301", name: "One", points_possible: 10, omit_from_final_grade: false, submission: { score: 9.5, excused: false, workflow_state: "graded" } },
      { id: "302", name: "", points_possible: null, omit_from_final_grade: false, submission: null },
      { id: "303", name: "", points_possible: 20, omit_from_final_grade: true, submission: null },
      { id: "304", name: "", points_possible: 10, omit_from_final_grade: false, submission: { score: null, excused: true, workflow_state: "" } },
      { id: "305", name: "", points_possible: 10, omit_from_final_grade: false, submission: { score: 7, excused: false, workflow_state: "" } },
    ],
  });
  assert.deepEqual(out[1], { id: "12", name: "Tests", group_weight: null, rules: null, assignments: [] });
  assert.deepEqual(plain(G.normaliseGroups("nope")), []);
  // The cleaned groups work with the maths: 304 is excused, 302 ungraded,
  // 303 omitted, and drop lowest removes 7 / 10, leaving 9.5 / 10
  const r = G.calcCourse(G.normaliseGroups(raw), { weighted: false });
  assert.ok(Math.abs(r.percent - 95) < 1e-9, String(r.percent));
});

test("courseRows keeps student courses and marks hidden or missing grades", () => {
  const courses = [
    { id: "1", name: "Algebra", workflow_state: "available", enrollments: [{ type: "student", computed_current_score: 95, computed_final_score: 80 }] },
    { id: "2", name: "Physics", friendly_name: "Phys", workflow_state: "available", hide_final_grades: true, enrollments: [{ type: "student", computed_current_score: 85 }] },
    { id: "3", name: "Drama", workflow_state: "available", enrollments: [{ type: "student", computed_current_score: null }] },
    { id: "4", name: "Teach", workflow_state: "available", enrollments: [{ type: "teacher" }] },
    { id: "5", name: "Old", workflow_state: "completed", enrollments: [{ type: "student", computed_current_score: 50 }] },
    { id: "6", name: "Text", workflow_state: "available", enrollments: [{ type: "student", computed_current_score: "77.5" }] },
  ];
  const rows = plain(G.courseRows(courses, "current"));
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.percent, r.hidden]), [
    ["1", "Algebra", 95, false], ["3", "Drama", null, false], ["2", "Phys", null, true], ["6", "Text", 77.5, false],
  ]);
  assert.equal(G.courseRows(courses, "final")[0].percent, 80);
  assert.equal(G.courseRows(courses, "current")[0].weighted, false);
});

test("assignmentGroups asks for one course with assignments and submissions", async () => {
  calls.length = 0;
  await CO.api.assignmentGroups("123");
  // The first request asks who is signed in, for the cache key.
  assert.deepEqual(calls.map((c) => new URL(c).pathname), ["/api/v1/users/self", "/api/v1/courses/123/assignment_groups"]);
  const u = new URL(calls[1]);
  assert.equal(u.origin, "https://canvas.school.edu");
  assert.equal(u.pathname, "/api/v1/courses/123/assignment_groups");
  assert.deepEqual(u.searchParams.getAll("include[]"), ["assignments", "submission"]);
  assert.equal(u.searchParams.get("per_page"), "50");
  for (const bad of ["12/../x", "abc", "", "1?x=1", 5.5]) {
    await assert.rejects(() => CO.api.assignmentGroups(bad), (e) => e.kind === "badRequest");
  }
  assert.equal(calls.length, 2);
});
