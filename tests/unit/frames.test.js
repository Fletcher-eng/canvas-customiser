"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/route.js", "dark/frames.js"],
  { URL });

test("frames whose host contains quiz are never allowed", () => {
  assert.equal(CO.dark.frameAllowed("https://quiz-lti-iad-prod.instructure.com/x", "school.instructure.com"), false);
  assert.equal(CO.dark.frameAllowed("https://school.quiz.example.com/", "school.instructure.com"), false);
  assert.equal(CO.dark.frameAllowed("HTTPS://QUIZ.example.com/", "school.instructure.com"), false);
});

test("normal tool hosts, empty and relative sources are allowed", () => {
  assert.equal(CO.dark.frameAllowed("https://tool.example.com/launch", "school.instructure.com"), true);
  assert.equal(CO.dark.frameAllowed(null, "school.instructure.com"), true);
  assert.equal(CO.dark.frameAllowed("", "school.instructure.com"), true);
  assert.equal(CO.dark.frameAllowed("about:blank", "school.instructure.com"), true);
  assert.equal(CO.dark.frameAllowed("/courses/1/files", "school.instructure.com"), true);
});

test("a relative source on a quiz host page counts as that host", () => {
  assert.equal(CO.dark.frameAllowed("/x", "quiz.example.com"), false);
});

// Review item I1: a launch frame that starts as about:blank, or posts to a
// Canvas path, may become a quiz whose host can never be read.
test("only an absolute address on another, non quiz host may be inverted", () => {
  const T = CO.dark.toolInvertAllowed;
  assert.equal(T("https://tool.example.com/launch", "school.instructure.com"), true);
  assert.equal(T("about:blank", "school.instructure.com"), false);
  assert.equal(T(null, "school.instructure.com"), false);
  assert.equal(T("", "school.instructure.com"), false);
  assert.equal(T("/courses/1/external_tools/retrieve?x=1", "school.instructure.com"), false);
  assert.equal(T("https://school.instructure.com/courses/1/external_tools/5", "school.instructure.com"), false);
  assert.equal(T("https://quiz-lti.instructure.com/", "school.instructure.com"), false);
  assert.equal(T("javascript:void(0)", "school.instructure.com"), false);
});

test("a source that is not a URL is refused rather than guessed", () => {
  assert.equal(CO.dark.frameAllowed("http://[bad", "school.instructure.com"), false);
});

test("frame lists live in the selectors config as derived and unverified", () => {
  const f = CO.selectors.frames;
  assert.equal(f.editorFrames.css, "iframe.tox-edit-area__iframe");
  assert.equal(f.toolFrames.css, "iframe#tool_content, iframe[data-lti-launch], iframe.tool_launch, .tool_content_wrapper iframe");
  assert.deepEqual([...f.neverTouchFrameHosts.hosts], ["quiz"]);
  for (const k of ["editorFrames", "toolFrames", "neverTouchFrameHosts"]) {
    assert.equal(f[k].status, "unverified", k);
    assert.equal(f[k].source, "derived", k);
  }
});

test("frame base css defines the variables and paints the page dark", () => {
  const css = CO.dark.frameBaseCss({ bg: "#101010", text: "#eeeeee", link: "#88ccff", border: "#333333" });
  assert.ok(css.startsWith("html{"));
  assert.ok(css.includes("--co-bg:#101010;"));
  assert.ok(css.includes("--co-text:#eeeeee;"));
  assert.ok(css.includes("html,body{background:var(--co-bg,#1b1f23) !important;color:var(--co-text,#e6e9ec) !important}"));
  assert.ok(css.includes("a{color:var(--co-link) !important}"));
  assert.ok(css.includes("table,td,th{border-color:var(--co-border) !important}"));
  const bare = CO.dark.frameBaseCss();
  assert.ok(bare.includes("html,body{background:var(--co-bg,#1b1f23) !important"));
});

test("hostile palette values never reach the frame css", () => {
  const css = CO.dark.frameBaseCss({ bg: "red;}body{display:none", text: "#eeeeee" });
  assert.ok(!css.includes("display:none"));
  assert.ok(!css.includes("--co-bg:"));
});

// Review Part 1 W4: Canvas removes editors and dialogs by removing a
// wrapper. The frame inside must let go of its document then too.
test("removing a wrapper that holds a frame unstyles and forgets the frame", () => {
  let onMut = null;
  const win = {
    location: { hostname: "school.instructure.com" },
    MutationObserver: class { constructor(cb) { onMut = cb; } observe() {} disconnect() {} },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
  };
  class Sheet { replaceSync(css) { this.css = css; } }
  const fdoc = { documentElement: {}, location: { pathname: "/editor" }, adoptedStyleSheets: [], defaultView: { CSSStyleSheet: Sheet } };
  const listeners = new Set();
  const frame = {
    nodeType: 1, localName: "iframe", isConnected: true, contentDocument: fdoc,
    getAttribute: () => null, matches: () => false, setAttribute() {}, removeAttribute() {},
    addEventListener: (t, fn) => listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn),
  };
  const doc = { documentElement: {}, querySelectorAll: () => [] };
  const settings = { appearance: { darkenTools: true } };
  const frames = CO.dark.createFrames({ doc, win, settings });
  frames.start();
  const wrapper = { nodeType: 1, localName: "div", querySelectorAll: (s) => (s === "iframe" ? [frame] : []) };
  onMut([{ type: "childList", addedNodes: [wrapper], removedNodes: [] }]);
  assert.equal(fdoc.adoptedStyleSheets.length, 1, "the frame was styled");
  assert.equal(listeners.size, 1);
  frame.isConnected = false;
  onMut([{ type: "childList", addedNodes: [], removedNodes: [wrapper] }]);
  assert.equal(fdoc.adoptedStyleSheets.length, 0, "the style left the frame");
  assert.equal(listeners.size, 0, "the frame is no longer watched");
});
