"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "dark/remap.js"]);
const c = (input) => plain(CO.dark.classify({ tag: "div", hasText: true, parentSurface: false, ...input }));

test("white background with dark text is a surface with text", () => {
  assert.deepEqual(c({ bg: "rgb(255, 255, 255)", color: "rgb(45, 59, 69)" }), { s: "surface", t: "text", b: null });
});

test("a light grey is raised only inside a surface", () => {
  assert.equal(c({ bg: "#f4f4f4", color: "#2d3b45", parentSurface: true }).s, "raised");
  assert.equal(c({ bg: "#f4f4f4", color: "#2d3b45", parentSurface: false }).s, "surface");
  assert.equal(c({ bg: "#ffffff", color: "#2d3b45", parentSurface: true }).s, "surface", "pure white stays surface");
});

test("a blue button background is left alone", () => {
  assert.deepEqual(c({ bg: "#0374b5", color: "#ffffff" }), { s: null, t: null, b: null });
});

test("grey text is muted and coloured dark text is text", () => {
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#8b969e" }).t, "muted");
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#2d3b45" }).t, "text");
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#b0452d" }).t, "text", "a coloured mid tone is not muted");
});

test("a blue link is a link", () => {
  assert.equal(c({ tag: "a", bg: "rgba(0, 0, 0, 0)", color: "#0e68b3" }).t, "link");
  assert.equal(c({ tag: "span", bg: "rgba(0, 0, 0, 0)", color: "#0e68b3" }).t, "text");
});

test("light text on a dark surface gives nothing", () => {
  assert.deepEqual(c({ bg: "#1b1f23", color: "#ffffff" }), { s: null, t: null, b: null });
  assert.deepEqual(c({ bg: "#1b1f23", color: "#333333" }), { s: null, t: null, b: null }, "its own dark background keeps its text");
  assert.deepEqual(c({ bg: "rgba(0, 0, 0, 0)", color: "#333333", parentDark: true }), { s: null, t: null, b: null });
});

test("transparent or faint backgrounds give no surface", () => {
  assert.equal(c({ bg: "transparent", color: "#ffffff" }).s, null);
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#ffffff" }).s, null);
  assert.equal(c({ bg: "rgba(255, 255, 255, 0.3)", color: "#ffffff" }).s, null);
  assert.equal(c({ bg: null, color: null }).s, null);
});

test("a background that is already ours is left alone but keeps its text tagged", () => {
  assert.deepEqual(c({ bg: "#1d2328", bgOurs: true, color: "#2d3b45" }), { s: null, t: "text", b: null });
});

test("text needs a direct text node", () => {
  assert.equal(c({ bg: "#ffffff", color: "#2d3b45", hasText: false }).t, null);
});

test("light borders are tagged", () => {
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#ffffff", border: "#dddddd" }).b, "border");
  assert.equal(c({ bg: "rgba(0, 0, 0, 0)", color: "#ffffff", border: "#333333" }).b, null);
});
