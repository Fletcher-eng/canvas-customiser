"use strict";
// The single integrity gate: quiz routes, tool launch frames and quiz host
// frames suspend the page. A fake document keeps it pure.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "config/selectors.js", "core/route.js", "core/integrity.js"], { URL });
const S = CO.selectors;

function frame({ src = null, classes = [], id = "", attrs = {}, parentClass = "" } = {}) {
  return {
    localName: "iframe",
    getAttribute: (n) => (n === "src" ? src : Object.prototype.hasOwnProperty.call(attrs, n) ? attrs[n] : null),
    // Only the selector parts the gate uses are understood here.
    matches(css) {
      return css.split(",").map((s) => s.trim()).some((part) => {
        if (part === "iframe#tool_content") return id === "tool_content";
        if (part === "iframe[data-lti-launch]") return Object.prototype.hasOwnProperty.call(attrs, "data-lti-launch");
        if (part === "iframe.tool_launch") return classes.includes("tool_launch");
        if (part === ".tool_content_wrapper iframe") return parentClass === "tool_content_wrapper";
        return false;
      });
    },
  };
}
function doc(pathname, frames = []) {
  return { location: { pathname, href: "https://school.instructure.com" + pathname }, querySelectorAll: () => frames };
}

test("a quiz route is suspended without looking at the page", () => {
  assert.deepEqual(plain(CO.integrity.pageState(doc("/courses/1/quizzes/2/take"), "quizTake", S)), { suspended: true, reason: "quizRoute" });
});

test("an assignment page with a tool launch frame is suspended", () => {
  for (const f of [frame({ id: "tool_content", src: "about:blank" }), frame({ classes: ["tool_launch"] }),
    frame({ attrs: { "data-lti-launch": "true" } }), frame({ parentClass: "tool_content_wrapper", src: "/courses/1/external_tools/retrieve" })]) {
    assert.deepEqual(plain(CO.integrity.pageState(doc("/courses/1/assignments/9", [f]), "assignment", S)), { suspended: true, reason: "toolFrame" });
  }
});

test("a frame whose host contains quiz suspends any course page", () => {
  const f = frame({ src: "https://school.quiz-lti-iad-prod.instructure.com/lti/launch" });
  assert.deepEqual(plain(CO.integrity.pageState(doc("/courses/1/pages/intro", [f]), "unknown", S)), { suspended: true, reason: "quizFrame" });
});

test("ordinary pages and frames are not suspended", () => {
  const editor = frame({ src: "about:blank" });
  assert.deepEqual(plain(CO.integrity.pageState(doc("/courses/1/assignments/9", [editor]), "assignment", S)), { suspended: false, reason: null });
  assert.deepEqual(plain(CO.integrity.pageState(doc("/", []), "dashboard", S)), { suspended: false, reason: null });
  // Tool frames only suspend course pages; the dashboard keeps its look.
  assert.equal(CO.integrity.pageState(doc("/", [frame({ id: "tool_content" })]), "dashboard", S).suspended, false);
  assert.equal(CO.integrity.isCoursePage(doc("/courses/12/grades"), "grades", S), true);
  assert.equal(CO.integrity.isCoursePage(doc("/grades"), "grades", S), false);
});

test("a document without query support only answers from the route", () => {
  assert.equal(CO.integrity.pageState({}, "assignment", S).suspended, false);
  assert.equal(CO.integrity.pageState(null, "quizTake", S).suspended, true);
});

test("the tool launch list lives in selectors", () => {
  assert.equal(S.elements.toolLaunchFrames.css, "iframe#tool_content, iframe[data-lti-launch], iframe.tool_launch, .tool_content_wrapper iframe");
  assert.equal(S.elements.toolLaunchFrames.source, "derived");
});

// Review part 3 I1: Canvas also uses shard ids (12~345) and SIS ids in
// course addresses, and those pages must be gated the same way.
test("course ids that are not plain digits are gated like digit ones", () => {
  const launch = frame({ id: "tool_content", src: "about:blank" });
  for (const id of ["12~345", "sis_course_id:ABC", "sis_course_id%3AABC-2026", "lti_context_id:x9"]) {
    const assignment = "/courses/" + id + "/assignments/6";
    const r = CO.route.detect(assignment, S.routes);
    assert.equal(r.id, "assignment", assignment);
    assert.deepEqual(plain(CO.integrity.pageState(doc(assignment, [launch]), r.id, S)), { suspended: true, reason: "toolFrame" }, assignment);
    const take = "/courses/" + id + "/quizzes/7~8/take";
    assert.equal(CO.route.detect(take, S.routes).neverTouch, true, take);
    const page = "/courses/" + id + "/pages/intro";
    assert.equal(CO.integrity.pageState(doc(page, [launch]), CO.route.detect(page, S.routes).id, S).suspended, true, page);
    assert.equal(CO.route.detect("/courses/" + id, S.routes).id, "courseHome");
    assert.equal(CO.route.detect("/courses/" + id + "/grades", S.routes).id, "grades");
    // With the integrity gate open, the page is not suspended for nothing.
    assert.equal(CO.integrity.pageState(doc(page, []), "unknown", S).suspended, false);
  }
  // Quiz frames named with a protocol relative address are read too.
  const rel = frame({ src: "//abc.quiz-lti-iad-prod.instructure.com/x" });
  assert.equal(CO.integrity.pageState(doc("/courses/12~345/assignments/6", [rel]), "assignment", S).reason, "quizFrame");
});
