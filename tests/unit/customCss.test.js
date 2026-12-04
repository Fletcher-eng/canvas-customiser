"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "config/selectors.js", "core/customCss.js", "options/customCssCheck.js"]);
const C = CO.customCss;

test("stripImports removes every import form and keeps other at rules", () => {
  const css = '@import url(x.css);\n@IMPORT "y.css";\n@im/**/port "z.css";\n@media (min-width:1px){a{color:red}}\n'
    + '@font-face{font-family:F;src:local(F)}\n@\\69mport "esc.css";\n  @import   url( "w.css" ) screen ;\nb{color:blue}';
  const out = C.stripImports(css);
  assert.ok(!/import/i.test(out), out);
  for (const f of ["x.css", "y.css", "z.css", "esc.css", "w.css"]) assert.ok(!out.includes(f), f);
  assert.ok(out.includes("@media (min-width:1px){a{color:red}}"));
  assert.ok(out.includes("@font-face{font-family:F;src:local(F)}"));
  assert.ok(out.includes("b{color:blue}"));
});

test("stripImports handles strings, unterminated comments and imports with no semicolon", () => {
  assert.equal(C.stripImports('a{content:"@import x;"}'), 'a{content:"@import x;"}');
  assert.equal(C.stripImports("a{color:red}/* @import"), "a{color:red}");
  assert.ok(!/import/i.test(C.stripImports("@import url(late.css)")));
  assert.ok(!/late/.test(C.stripImports("@import url(late.css) {b{color:red}} c{color:blue}")));
  assert.ok(C.stripImports("@import url(late.css) {b{color:red}} c{color:blue}").includes("c{color:blue}"));
  assert.equal(C.stripImports(42), "");
});

// Review Part 3 M3: CSS also ends a string at a carriage return and a form feed.
test("stripImports ends a string at a carriage return or form feed too", () => {
  for (const end of ["\r", "\f", "\r\n"]) {
    const out = C.stripImports('a{b:"x' + end + '}@import url(e.css);');
    assert.ok(!/import/i.test(out), JSON.stringify(out));
  }
});

test("forRoute joins enabled matching snippets in order with a safe name comment", () => {
  const list = [
    { id: "aaaaaaaa", name: "Dash */ body{x:1} /*", enabled: true, pages: ["dashboard"], css: "a{color:red}" },
    { id: "bbbbbbbb", name: "Off", enabled: false, pages: ["*"], css: "b{color:red}" },
    { id: "cccccccc", name: "All pages", enabled: true, pages: ["*"], css: "@import url(evil.css); c{color:red}" },
    { id: "dddddddd", name: "Grades", enabled: true, pages: ["grades"], css: "d{color:red}" },
  ];
  const dash = C.forRoute(list, "dashboard");
  assert.ok(dash.indexOf("a{color:red}") < dash.indexOf("c{color:red}"));
  assert.ok(!dash.includes("b{color:red}") && !dash.includes("d{color:red}"));
  assert.ok(dash.includes("/* Dash  bodyx1 */"), dash);
  assert.ok(!/import|evil/.test(dash));
  assert.equal((dash.match(/\*\//g) || []).length, 2, "only the two name comments close");
  assert.ok(C.forRoute(list, "grades").includes("d{color:red}"));
  assert.equal(C.forRoute(list, "quizTake"), "");
  assert.equal(C.forRoute("nope", "dashboard"), "");
  assert.equal(C.forRoute([null, { enabled: true, pages: "*", css: "x{}" }], "dashboard"), "");
});

test("validateList caps sizes, refuses quiz pages and can force everything off", () => {
  const raw = [
    { id: "aaaaaaaa", name: "x".repeat(60), enabled: true, pages: ["*"], css: "a{color:red}" },
    { id: "bbbbbbbb", name: "Quiz", enabled: true, pages: ["quizTake", "dashboard"], css: "b{}" },
    { id: "aaaaaaaa", name: "Duplicate", enabled: true, pages: ["*"], css: "c{}" },
    { id: "cccccccc", name: "Big", enabled: true, pages: ["*"], css: "d{}" + "x".repeat(40000) },
    { id: "dddddddd", name: "Import", enabled: true, pages: ["grades"], css: "@import 'q.css'; e{}" },
    "junk",
  ];
  const v = C.validateList(raw);
  assert.equal(v.ok, false);
  const byId = Object.fromEntries(v.value.map((x) => [x.id, x]));
  assert.equal(byId.aaaaaaaa.name.length, 40);
  assert.equal(byId.aaaaaaaa.enabled, true);
  assert.deepEqual(plain(byId.bbbbbbbb.pages), ["dashboard"]);
  assert.equal(byId.bbbbbbbb.enabled, false);
  assert.equal(v.value.filter((x) => x.id === "aaaaaaaa").length, 1);
  assert.equal(byId.cccccccc.css.length, 30000);
  assert.equal(byId.cccccccc.enabled, false);
  assert.ok(!byId.dddddddd.css.includes("import"));
  const off = C.validateList(raw.slice(0, 1), { forceDisabled: true });
  assert.equal(off.value[0].enabled, false);
  const many = Array.from({ length: 25 }, (_, i) => ({ id: "s" + String(i).padStart(7, "0"), name: "S", enabled: true, pages: ["*"], css: "a{}" }));
  assert.equal(C.validateList(many).value.length, 20);
  const heavy = Array.from({ length: 6 }, (_, i) => ({ id: "h" + String(i).padStart(7, "0"), name: "H", enabled: true, pages: ["*"], css: "y".repeat(29000) }));
  const hv = C.validateList(heavy);
  assert.ok(hv.value.reduce((s, x) => s + x.css.length, 0) <= 120000);
  assert.equal(C.validateList({ __proto__: [] }).ok, false);
});

test("stats counts rules outside strings and comments and notices url(", () => {
  assert.deepEqual(plain(C.stats("a{color:red} b{color:blue} /* c{} */ d{content:'{'}")), { rules: 3, hasUrl: false });
  assert.deepEqual(plain(C.stats("@media (x){a{b:c}} body{background:URL(x.png)}")), { rules: 3, hasUrl: true });
  assert.deepEqual(plain(C.stats("")), { rules: 0, hasUrl: false });
});
