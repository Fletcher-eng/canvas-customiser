"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "widgets/markdown.js"]);
const parse = (t) => plain(CO.markdown.parse(t));

function allText(node) {
  if (Array.isArray(node)) return node.map(allText).join("");
  if (!node || typeof node !== "object") return "";
  let s = typeof node.text === "string" ? node.text : "";
  for (const k of ["inline", "children", "items"]) if (node[k]) s += allText(node[k]);
  return s;
}

function kinds(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => kinds(n, out));
  else if (node && typeof node === "object") {
    if (node.kind) out.push(node.kind);
    for (const k of ["inline", "children", "items"]) if (node[k]) kinds(node[k], out);
  }
  return out;
}

test("headings and paragraphs", () => {
  assert.deepEqual(parse("# Title\n## Sub\n### Small\nHello"), [
    { kind: "h", level: 1, inline: [{ kind: "text", text: "Title" }] },
    { kind: "h", level: 2, inline: [{ kind: "text", text: "Sub" }] },
    { kind: "h", level: 3, inline: [{ kind: "text", text: "Small" }] },
    { kind: "p", inline: [{ kind: "text", text: "Hello" }] },
  ]);
  assert.equal(parse("#### four")[0].kind, "p");
});

test("bold, italic and inline code", () => {
  assert.deepEqual(parse("a **b** *c* `d`")[0].inline, [
    { kind: "text", text: "a " },
    { kind: "b", children: [{ kind: "text", text: "b" }] },
    { kind: "text", text: " " },
    { kind: "i", children: [{ kind: "text", text: "c" }] },
    { kind: "text", text: " " },
    { kind: "code", text: "d" },
  ]);
  assert.deepEqual(parse("_e_")[0].inline, [{ kind: "i", children: [{ kind: "text", text: "e" }] }]);
});

test("lines in one paragraph join with a break", () => {
  assert.deepEqual(parse("one\ntwo\n\nthree"), [
    { kind: "p", inline: [{ kind: "text", text: "one" }, { kind: "br" }, { kind: "text", text: "two" }] },
    { kind: "p", inline: [{ kind: "text", text: "three" }] },
  ]);
});

test("lists and checkbox lists", () => {
  assert.deepEqual(parse("* one\n- two"), [{ kind: "ul", items: [
    { checked: null, inline: [{ kind: "text", text: "one" }] },
    { checked: null, inline: [{ kind: "text", text: "two" }] },
  ] }]);
  assert.deepEqual(parse("1. a\n2. b")[0].kind, "ol");
  assert.deepEqual(parse("* [ ] todo\n* [x] done"), [{ kind: "ul", items: [
    { checked: false, inline: [{ kind: "text", text: "todo" }] },
    { checked: true, inline: [{ kind: "text", text: "done" }] },
  ] }]);
});

test("code blocks and rules", () => {
  assert.deepEqual(parse("```\n<b>x</b>\n**y**\n```\n---"), [
    { kind: "code", text: "<b>x</b>\n**y**" },
    { kind: "hr" },
  ]);
  assert.deepEqual(parse("```\nunclosed"), [{ kind: "code", text: "unclosed" }]);
});

test("only http and https links are kept", () => {
  assert.deepEqual(parse("[site](https://example.com/a?b=1)")[0].inline, [
    { kind: "a", href: "https://example.com/a?b=1", children: [{ kind: "text", text: "site" }] },
  ]);
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "JAVASCRIPT:x", "/relative", "https://" + "a".repeat(2100)]) {
    const blocks = parse("[x](" + bad + ")");
    assert.ok(!kinds(blocks).includes("a"), bad);
    assert.ok(allText(blocks).startsWith("x"), bad);
  }
});

test("raw html stays text", () => {
  const blocks = parse("<script>alert(1)</script>\n<img src=x onerror=alert(1)>");
  assert.deepEqual(kinds(blocks), ["p", "text", "br", "text"]);
  assert.equal(allText(blocks), "<script>alert(1)</script><img src=x onerror=alert(1)>");
});

test("very long input is truncated first", () => {
  const blocks = parse("x".repeat(30000));
  assert.equal(allText(blocks).length, 20000);
  assert.deepEqual(parse(""), []);
  assert.deepEqual(parse(null), []);
});
