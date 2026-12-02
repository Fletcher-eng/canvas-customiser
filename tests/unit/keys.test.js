"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/keys.js"]);
const K = CO.keys;

function ev(over) {
  return { key: "k", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, ...over };
}

test("parse reads modifiers and one key, case insensitive", () => {
  assert.deepEqual(plain(K.parse("Mod+Shift+K")), { ctrlOrMeta: true, alt: false, shift: true, key: "K" });
  assert.deepEqual(plain(K.parse("mod+k")), { ctrlOrMeta: true, alt: false, shift: false, key: "K" });
  assert.deepEqual(plain(K.parse("Alt+P")), { ctrlOrMeta: false, alt: true, shift: false, key: "P" });
  assert.deepEqual(plain(K.parse(" Ctrl + / ")), { ctrlOrMeta: true, alt: false, shift: false, key: "/" });
  assert.deepEqual(plain(K.parse("Cmd+Enter")), { ctrlOrMeta: true, alt: false, shift: false, key: "Enter" });
  assert.equal(K.parse("Alt+space").key, "Space");
  assert.equal(K.parse("Alt+escape").key, "Escape");
  assert.equal(K.parse("Mod+7").key, "7");
});

test("parse refuses modifier only, bare keys, two keys and junk", () => {
  for (const bad of ["K", "Shift+K", "Mod", "Mod+Shift", "Alt+", "Mod+K+J", "Mod+Tab", "Mod+F13", "", "+", "Mod++", "Alt+ab", null, 5, "Mod+Mod+K"]) {
    assert.equal(K.parse(bad), null, String(bad));
  }
});

test("F keys may stand alone", () => {
  assert.deepEqual(plain(K.parse("F2")), { ctrlOrMeta: false, alt: false, shift: false, key: "F2" });
  assert.equal(K.parse("f12").key, "F12");
  assert.equal(K.parse("Shift+F1").key, "F1");
});

test("normalise gives one stored form, empty for empty", () => {
  assert.equal(K.normalise("shift+mod+k"), "Mod+Shift+K");
  assert.equal(K.normalise("Ctrl+Alt+p"), "Mod+Alt+P");
  assert.equal(K.normalise(""), "");
  assert.equal(K.normalise("   "), "");
  assert.equal(K.normalise("K"), null);
});

test("format shows Cmd on a Mac and Ctrl elsewhere", () => {
  assert.equal(K.format(K.parse("Mod+K"), true), "Cmd+K");
  assert.equal(K.format(K.parse("Mod+K"), false), "Ctrl+K");
  assert.equal(K.format(K.parse("Mod+Alt+Shift+K"), false), "Ctrl+Alt+Shift+K");
  assert.equal(K.format(K.parse("Alt+P"), true), "Option+P");
  assert.equal(K.format(null, false), "");
});

test("Mod+K on a Mac needs metaKey and not ctrlKey", () => {
  const c = K.parse("Mod+K");
  assert.equal(K.matches(c, ev({ key: "k", metaKey: true }), true), true);
  assert.equal(K.matches(c, ev({ key: "k", ctrlKey: true }), true), false);
  assert.equal(K.matches(c, ev({ key: "k", ctrlKey: true, metaKey: true }), true), false);
  assert.equal(K.matches(c, ev({ key: "K", ctrlKey: true }), false), true);
  assert.equal(K.matches(c, ev({ key: "k", metaKey: true }), false), false);
});

test("the modifier set must be exact", () => {
  const c = K.parse("Alt+P");
  assert.equal(K.matches(c, ev({ key: "p", altKey: true }), false), true);
  assert.equal(K.matches(c, ev({ key: "P", altKey: true, shiftKey: true }), false), false);
  assert.equal(K.matches(c, ev({ key: "p" }), false), false);
});

test("repeat and IME composition never match", () => {
  const c = K.parse("Mod+K");
  assert.equal(K.matches(c, ev({ key: "k", ctrlKey: true, repeat: true }), false), false);
  assert.equal(K.matches(c, ev({ key: "k", ctrlKey: true, isComposing: true }), false), false);
  assert.equal(K.matches(c, ev({ key: "Process", ctrlKey: true }), false), false);
});

test("the physical key counts when a Mac Option key changes the character", () => {
  const c = K.parse("Alt+P");
  assert.equal(K.matches(c, ev({ key: "π", code: "KeyP", altKey: true }), true), true);
  assert.equal(K.matches(K.parse("Alt+2"), ev({ key: "™", code: "Digit2", altKey: true }), true), true);
  assert.equal(K.matches(K.parse("Alt+Space"), ev({ key: " ", code: "Space", altKey: true }), false), true);
});

test("matches is false for a missing combo or event", () => {
  assert.equal(K.matches(null, ev({ key: "k", ctrlKey: true }), false), false);
  assert.equal(K.matches(K.parse("Mod+K"), null, false), false);
});

test("conflicts groups actions bound to the same combo", () => {
  assert.deepEqual(plain(K.conflicts({ search: "Mod+K", privacy: "mod+k", focus: "Alt+F", edit: "", top: "" })), [["search", "privacy"]]);
  assert.deepEqual(plain(K.conflicts({ search: "Mod+K", privacy: "Alt+P" })), []);
  assert.deepEqual(plain(K.conflicts(null)), []);
});

test("fromEvent turns a key press into combo text, and refuses bare modifiers", () => {
  assert.equal(K.fromEvent(ev({ key: "j", code: "KeyJ", altKey: true, shiftKey: true }), false), "Alt+Shift+J");
  assert.equal(K.fromEvent(ev({ key: "k", code: "KeyK", metaKey: true }), true), "Mod+K");
  assert.equal(K.fromEvent(ev({ key: "k", code: "KeyK", ctrlKey: true }), false), "Mod+K");
  assert.equal(K.fromEvent(ev({ key: "π", code: "KeyP", altKey: true }), true), "Alt+P");
  assert.equal(K.fromEvent(ev({ key: "F4", code: "F4" }), false), "F4");
  for (const key of ["Shift", "Control", "Alt", "Meta"]) assert.equal(K.fromEvent(ev({ key, altKey: true }), false), null, key);
  assert.equal(K.fromEvent(ev({ key: "k", code: "KeyK" }), false), null);
  assert.equal(K.fromEvent(ev({ key: "Tab", code: "Tab", ctrlKey: true }), false), null);
});
