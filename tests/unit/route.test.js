"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "config/selectors.js", "core/route.js"]);
const S = CO.selectors;

function fakeDoc(present) {
  return { querySelector: (css) => (present.includes(css) ? {} : null) };
}
const el = (k) => S.elements[k].css;

test("detect recognises the main pages", () => {
  const id = (p) => CO.route.detect(p, S.routes).id;
  assert.equal(id("/"), "dashboard");
  assert.equal(id("/courses/123/assignments/9"), "assignment");
  assert.equal(id("/courses/123/grades"), "grades");
  assert.equal(id("/grades"), "grades");
  assert.equal(id("/conversations"), "inbox");
});

test("quiz taking pages are never touched", () => {
  for (const p of ["/courses/123/quizzes/45/take", "/courses/123/quizzes/45/take/questions/9"]) {
    assert.deepEqual(plain(CO.route.detect(p, S.routes)), { id: "quizTake", neverTouch: true });
  }
  assert.deepEqual(plain(CO.route.detect("/courses/123/quizzes/45", S.routes)), { id: "unknown", neverTouch: false });
});

test("isCanvasDocument needs both app and global nav", () => {
  assert.equal(CO.route.isCanvasDocument(fakeDoc([el("app"), el("globalNav")]), S), true);
  assert.equal(CO.route.isCanvasDocument(fakeDoc([el("app")]), S), false);
  assert.equal(CO.route.isCanvasDocument(fakeDoc([]), S), false);
});

test("layout detects learner, cards or unknown", () => {
  assert.equal(CO.route.layout(fakeDoc([el("dashTabs")]), S), "learner");
  assert.equal(CO.route.layout(fakeDoc([el("dashCard")]), S), "cards");
  assert.equal(CO.route.layout(fakeDoc([]), S), "unknown");
  assert.equal(CO.route.layout(fakeDoc([el("dashTabs"), el("dashCard")]), S), "learner");
});
