"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "search/sources.js"], { URL });
const src = CO.search.sources;
const ORIGIN = "https://school.instructure.com";

test("fromCourses uses the nickname, the course code and a digits only path", () => {
  const r = src.fromCourses([
    { id: "101", name: "Biology 10", friendly_name: "Bio", course_code: "BIO 10" },
    { id: 102, name: "Chemistry", course_code: "CHEM" },
    { id: "12x", name: "Bad id" },
    { id: "103", name: "" },
    null,
  ]);
  assert.deepEqual(plain(r), [
    { kind: "course", title: "Bio", hint: "BIO 10", path: "/courses/101" },
    { kind: "course", title: "Chemistry", hint: "CHEM", path: "/courses/102" },
  ]);
  assert.deepEqual(plain(src.fromCourses("nope")), []);
});

test("fromLinks keeps same origin paths and drops the rest", () => {
  const r = src.fromLinks([
    { text: " Grades ", href: ORIGIN + "/courses/1/grades#top" },
    { text: "Other site", href: "https://evil.test/x" },
    { text: "Script", href: "javascript:alert(1)" },
    { text: "Search", href: "/courses/1/pages?search=a b" },
    { text: "Grades again", href: "/courses/1/grades" },
    { text: "Only a fragment", href: "#section" },
    { text: "x".repeat(500), href: "/long" },
    { text: "", href: "/empty" },
    { text: "Back slash", href: "/\\evil.test/x" },
    { text: "Data", href: "data:text/html,hi" },
  ], ORIGIN, "page");
  assert.deepEqual(plain(r.map((i) => i.path)), ["/courses/1/grades", "/courses/1/pages?search=a%20b", "/long"]);
  assert.equal(r[0].title, "Grades");
  assert.equal(r[0].kind, "page");
  assert.equal(r[2].title.length, 80);
  assert.equal(src.fromLinks([{ text: "Home", href: "/" }], ORIGIN, "nav")[0].kind, "nav");
  assert.deepEqual(plain(src.fromLinks(null, ORIGIN, "nav")), []);
});

test("fromBookmarks lists valid bookmarks only", () => {
  const r = src.fromBookmarks([
    { id: "abcd1234", title: "Library", url: "https://library.example.edu/" },
    { id: "abcd1235", title: "Bad", url: "javascript:alert(1)" },
  ]);
  assert.deepEqual(plain(r), [{ kind: "bookmark", title: "Library", hint: "Quick link", path: "https://library.example.edu/" }]);
});

test("fromActions lists the actions with their current shortcut", () => {
  const s = CO.schema.defaults();
  s.shortcuts.focus = "Mod+Shift+F";
  const mac = src.fromActions(s, true);
  const names = mac.map((a) => a.path);
  assert.deepEqual(plain(names), ["action:focus", "action:privacy", "action:dark", "action:edit", "action:settings"]);
  for (const a of mac) assert.equal(a.kind, "action");
  assert.equal(mac.find((a) => a.path === "action:focus").hint, "Cmd+Shift+F");
  assert.equal(mac.find((a) => a.path === "action:privacy").hint, "Option+P");
  assert.equal(src.fromActions(s, false).find((a) => a.path === "action:focus").hint, "Ctrl+Shift+F");
  assert.equal(mac.find((a) => a.path === "action:dark").hint, "");
  assert.match(mac.find((a) => a.path === "action:focus").title, /on/);
  s.layout.focusMode = true;
  assert.match(src.fromActions(s, true).find((a) => a.path === "action:focus").title, /off/);
});

test("courseIdFromPath takes digits only", () => {
  assert.equal(src.courseIdFromPath("/courses/123/assignments/9"), "123");
  assert.equal(src.courseIdFromPath("/courses/123"), "123");
  assert.equal(src.courseIdFromPath("/courses/abc"), null);
  assert.equal(src.courseIdFromPath("/courses/12abc"), null);
  assert.equal(src.courseIdFromPath("/"), null);
  assert.equal(src.courseIdFromPath(null), null);
});

// Review Part 2 M2: the dark mode action must not wipe out a schedule.
test("the dark mode action is not offered while dark mode follows a schedule", () => {
  const s = CO.schema.defaults();
  s.appearance.mode = "schedule";
  assert.ok(!src.fromActions(s, false).some((a) => a.path === "action:dark"));
  s.appearance.mode = "off";
  assert.match(src.fromActions(s, false).find((a) => a.path === "action:dark").title, /on$/);
});
