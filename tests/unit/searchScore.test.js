"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "search/score.js"]);
const S = CO.search;

function it(title, hint = "") {
  return { kind: "nav", title, hint, path: "/" + title.toLowerCase().replace(/\W+/g, "") };
}

test("a tight match at the start beats a spread out one", () => {
  const a = S.score("gpa", "GPA calculator");
  const b = S.score("gpa", "Group project assessment");
  assert.ok(a && b);
  assert.ok(a.score > b.score, a.score + " vs " + b.score);
});

test("a missing character gives null", () => {
  assert.equal(S.score("xyz", "abc"), null);
  assert.equal(S.score("ab", "ba"), null);
  assert.equal(S.score("abc", ""), null);
});

test("positions are the matched indices, case and surrounding spaces ignored", () => {
  assert.deepEqual(plain(S.score("  GRA ", "Grades").positions), [0, 1, 2]);
  assert.deepEqual(plain(S.score("gs", "Grades").positions), [0, 5]);
  assert.deepEqual(plain(S.score("ma", "Modules and more").positions).length, 2);
});

test("word starts, the text start and shorter texts score higher", () => {
  assert.ok(S.score("m", "Modules").score > S.score("m", "Home").score);
  assert.ok(S.score("ps", "Page Set").score > S.score("ps", "Pages").score);
  assert.ok(S.score("home", "Home").score > S.score("home", "Home page for the course").score);
});

test("score is deterministic", () => {
  const a = JSON.stringify(plain(S.score("asg", "Assignments and grades")));
  for (let i = 0; i < 5; i++) assert.equal(JSON.stringify(plain(S.score("asg", "Assignments and grades"))), a);
});

test("rank filters, sorts by score then title, and caps the list", () => {
  const items = [it("Zebra"), it("Grades"), it("Group work"), it("Home"), it("Agrade")];
  const r = S.rank("gra", items);
  assert.deepEqual(plain(r.map((x) => x.item.title)), ["Grades", "Agrade"]);
  assert.deepEqual(plain(r[0].positions), [0, 1, 2]);
  const many = [];
  for (let i = 0; i < 30; i++) many.push(it("Page " + String(i).padStart(2, "0")));
  assert.equal(S.rank("page", many).length, 12);
  assert.equal(S.rank("page", many, 5).length, 5);
  // Same score: ordered by title, so the order never depends on the input order.
  const tie = S.rank("page", [it("Page b"), it("Page a")]);
  assert.deepEqual(plain(tie.map((x) => x.item.title)), ["Page a", "Page b"]);
});

test("an empty query returns the first items unchanged", () => {
  const items = [it("Zebra"), it("Apple"), it("Mango")];
  const r = S.rank("  ", items, 2);
  assert.deepEqual(plain(r.map((x) => x.item.title)), ["Zebra", "Apple"]);
  assert.deepEqual(plain(r[0].positions), []);
});

test("a hint can match when the title does not, without highlighting", () => {
  const r = S.rank("bio10", [{ kind: "course", title: "Biology", hint: "BIO 10", path: "/courses/1" }]);
  assert.equal(r.length, 1);
  assert.deepEqual(plain(r[0].positions), []);
});

test("bad input never throws", () => {
  assert.equal(S.score(null, "x"), null);
  assert.equal(S.score("x", null), null);
  assert.deepEqual(plain(S.rank("a", null)), []);
  assert.deepEqual(plain(S.rank("a", [null, { title: 5 }])), []);
});
