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
