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

// Review part 2 W2: on other layouts the typed letter decides, so one key
// never fires two shortcuts.
test("the typed letter wins over the physical key on Dvorak, AZERTY and QWERTZ", () => {
  // Dvorak: the key labelled L sits where QWERTY has P.
  assert.equal(K.matches(K.parse("Alt+P"), ev({ key: "l", code: "KeyP", altKey: true }), false), false);
  assert.equal(K.matches(K.parse("Alt+L"), ev({ key: "l", code: "KeyP", altKey: true }), false), true);
  // QWERTZ: Ctrl plus the key labelled Z is physical KeyY.
  assert.equal(K.matches(K.parse("Mod+Shift+Y"), ev({ key: "Z", code: "KeyY", ctrlKey: true, shiftKey: true }), false), false);
  // AZERTY: the recorder stores the letter pressed, not the QWERTY place.
  assert.equal(K.fromEvent(ev({ key: "a", code: "KeyQ", altKey: true }), false), "Alt+A");
  assert.equal(K.fromEvent(ev({ key: "l", code: "KeyP", altKey: true }), false), "Alt+L");
  // A character that is not a letter or digit still falls back to the key.
  assert.equal(K.fromEvent(ev({ key: "é", code: "Digit2", altKey: true }), false), "Alt+2");
  assert.equal(K.matches(K.parse("Alt+2"), ev({ key: "é", code: "Digit2", altKey: true }), false), true);
  // A Russian layout types Cyrillic, so the physical key is used.
  assert.equal(K.matches(K.parse("Alt+P"), ev({ key: "з", code: "KeyP", altKey: true }), false), true);
});

// Review part 2 W3: combos the browser keeps, or that the page needs, are refused.
test("reserved combos are refused with a reason and stored ones fall back", () => {
  for (const text of ["Mod+C", "Mod+V", "Mod+X", "Mod+A", "Mod+Z", "Mod+Y", "Mod+W", "Mod+T", "Mod+N", "Mod+R",
    "Mod+Shift+T", "Mod+Shift+N", "Mod+Shift+Z", "F5", "Mod+F5", "Alt+F4", "Alt+Shift+S"]) {
    assert.equal(K.parse(text), null, text);
    assert.equal(K.normalise(text), null, text);
    assert.match(K.reserved(text), /belongs to the browser|safe mode/, text);
  }
  for (const text of ["Mod+K", "Alt+P", "Alt+F", "Alt+E", "Mod+Shift+K", "Alt+C", "F2"]) {
    assert.ok(K.parse(text), text);
    assert.equal(K.reserved(text), null, text);
  }
  assert.equal(K.fromEvent(ev({ key: "c", code: "KeyC", ctrlKey: true }), false), null);
});
