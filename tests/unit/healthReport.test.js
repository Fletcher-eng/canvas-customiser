"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "popup/report.js"]);

test("the health report has the version, browser, page, features and safe mode, and no address", () => {
  const text = CO.healthReport.build({
    version: "0.1.0",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    safe: false,
    health: {
      routeId: "grades", layoutId: "learner", url: "https://school.instructure.com/courses/1", courseName: "Biology",
      features: { theme: { state: "ok", missing: [] }, gradesPage: { state: "unsupported", missing: ["gradesTable", "https://evil/x"] } },
    },
  });
  assert.match(text, /Easel version: 0\.1\.0/);
  assert.match(text, /Browser: Chrome 140/);
  assert.match(text, /Page: grades/);
  assert.match(text, /Layout: learner/);
  assert.match(text, /theme: ok/);
  assert.match(text, /gradesPage: unsupported, missing gradesTable/);
  assert.match(text, /Safe mode: off/);
  for (const bad of ["instructure", "https", "Biology", "evil", "/courses"]) assert.ok(!text.includes(bad), bad);
});

test("a report without a health check says so", () => {
  const text = CO.healthReport.build({ version: "1", userAgent: "Mozilla/5.0 Firefox/130.0", safe: true, health: null });
  assert.match(text, /Browser: Firefox 130/);
  assert.match(text, /No page checked yet/);
  assert.match(text, /Safe mode: on/);
});

// Stage 10: the layout check line and report.
test("the layout report holds selector names and numbers only", () => {
  const text = CO.healthReport.buildLayout({
    version: "0.1.0",
    userAgent: "Mozilla/5.0 Chrome/140.0.0.0",
    layout: { verdict: "adjusted", route: "dashboard", anchor: "content", spacer: "padding", bandTop: 96.4, bandHeight: 412, railWidth: 0, railSide: "right",
      corrections: 2, overlap: 0, overflow: 0, title: "Biology 101", url: "https://school.instructure.com/" },
  });
  for (const want of [/Result: adjusted/, /Anchor: content/, /Spacer: padding/, /Band top: 96 px/, /Band height: 412 px/, /Corrections: 2/, /Overlap left: 0 px/]) assert.match(text, want);
  for (const bad of ["Biology", "instructure", "https"]) assert.ok(!text.includes(bad), bad);
  const evil = CO.healthReport.buildLayout({ version: "1", userAgent: "", layout: { verdict: "<b>x</b>", anchor: "#content .name", bandTop: "12px" } });
  assert.match(evil, /Result: unknown/);
  assert.match(evil, /Anchor: unknown/);
  assert.match(evil, /Band top: unknown px/);
  assert.match(CO.healthReport.buildLayout({ version: "1", userAgent: "", layout: null }), /No layout checked yet/);
});

test("the layout line is plain words for each result", () => {
  const line = CO.healthReport.layoutLine;
  assert.equal(line({ verdict: "fit" }), "Widgets fit");
  assert.equal(line({ verdict: "adjusted" }), "Adjusted spacing");
  assert.equal(line({ verdict: "overlay" }), "Using overlay mode, tell the developer");
  assert.match(line(null), /Not checked yet/);
  assert.match(line({ verdict: "__proto__" }), /Not checked yet/);
});

test("the course colour line is fixed words only and never a course id or name", () => {
  const base = { routeId: "courseHome", layoutId: "unknown", features: {} };
  const of = (courseAccent) => CO.healthReport.build({ version: "0.1.0", userAgent: "", safe: false, health: { ...base, courseAccent } });
  assert.match(of("used"), /\nCourse colour used\n/);
  assert.match(of("steady"), /\nCourse colour: using a steady colour for this course\n/);
  for (const odd of [undefined, "Biology", "course_101", "constructor", "toString", "__proto__", 5]) {
    assert.ok(!/Course colour/.test(of(odd)), String(odd));
    assert.ok(!/Biology|101/.test(of(odd)), String(odd));
  }
});
