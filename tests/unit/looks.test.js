"use strict";
// Stage 10: the widget looks (looks.js) and the layout check rules
// (layoutCheck.js decide).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "widgets/looks.js", "options/lookFiles.js"]);
const L = CO.widgetLooks;

test("every look is a full bundle of every field plus the shared settings", () => {
  assert.deepEqual(Object.keys(L.LOOKS), ["calm", "minimal", "cosy", "vivid", "glass"]);
  for (const [name, look] of Object.entries(L.LOOKS)) {
    for (const key of [...Object.keys(L.FIELDS), ...Object.keys(L.SHARED)]) assert.ok(key in look, name + " " + key);
    assert.deepEqual(plain(L.clean(look)), plain(Object.fromEntries(Object.keys(L.FIELDS).map((k) => [k, look[k]]))), name + " values are all valid");
    assert.equal(L.match(look), name);
  }
});

test("the calm look is the quiet floor the plan asks for", () => {
  const c = L.LOOKS.calm;
  assert.equal(c.header, "title");
  assert.equal(c.icons, "line");
  assert.equal(c.stripe, false);
  assert.equal(c.sheen, false);
  assert.equal(c.rings, false);
  assert.equal(c.motion, "calm");
  assert.equal(c.dueStyle, "quiet");
  // A soft shadow or a hairline, never both.
  assert.ok((c.shadow === "none") !== (c.border === "none"));
  assert.deepEqual(plain(L.anims(c, "calm")), { enter: true, lift: false, countUp: false, ringAnim: false });
  const v = L.LOOKS.vivid;
  assert.equal(v.icons, "chip");
  assert.equal(v.stripe, true);
  assert.equal(v.rings, true);
  assert.equal(v.motion, "full");
});

test("clean keeps only known fields with good values", () => {
  const got = L.clean({
    header: "bar", icons: "neon", stripe: "yes", opacity: 20, blur: 99, accentColour: "#ABCDEF", text: "huge",
    hour12: false, railSide: "left", unknown: 1, dateStyle: "short", ringAnim: true,
  });
  assert.deepEqual(plain(got), { header: "bar", opacity: 60, blur: 24, accentColour: "#abcdef", hour12: false, railSide: "left", dateStyle: "short", ringAnim: true });
  assert.deepEqual(plain(L.clean({ accentColour: "red; background:url(x)" })), {});
  assert.deepEqual(plain(L.clean({ accentColour: "" })), { accentColour: "" });
  assert.deepEqual(plain(L.clean(null)), {});
  assert.deepEqual(plain(L.clean([1, 2])), {});
  assert.deepEqual(plain(L.clean(JSON.parse('{"__proto__":{"header":"bar"}}'))), {});
});

test("settings from before Stage 10: untouched defaults get Calm, chosen styles are kept", () => {
  for (const motion of ["full", "calm"]) {
    const r = L.resolve({ motion, style: "raised", radius: "round", density: "roomy", look: {} });
    assert.equal(r.legacy, "calm");
    assert.equal(r.motion, "calm");
    assert.equal(r.density, "roomy", "density was always a choice, so it stays");
    assert.equal(r.name, "custom", "roomy is not the calm density");
  }
  assert.equal(L.resolve({ motion: "full", style: "raised", radius: "round", density: "comfortable", look: {} }).name, "calm");
  const kept = L.resolve({ motion: "full", style: "outlined", radius: "pill", density: "cosy", look: {} });
  assert.equal(kept.legacy, "kept");
  assert.deepEqual([kept.motion, kept.style, kept.radius, kept.border, kept.shadow], ["full", "outlined", "pill", "hairline", "none"]);
  assert.equal(kept.lift, true, "full motion keeps its animations");
  assert.equal(kept.name, "custom");
  assert.equal(L.resolve(undefined).name, "calm");
});

test("a named look with a changed field reads as Custom; content preferences do not", () => {
  const w = L.apply({}, "minimal");
  assert.equal(L.resolve(w).name, "minimal");
  assert.equal(w.style, "outlined");
  L.setField(w, "hour12", false);
  L.setField(w, "railSide", "left");
  assert.equal(L.resolve(w).name, "minimal");
  assert.equal(L.resolve(w).hour12, false);
  L.setField(w, "stripe", true);
  assert.equal(L.resolve(w).name, "custom");
  assert.equal(w.look.name, "custom");
  L.setField(w, "stripe", false);
  assert.equal(L.resolve(w).name, "minimal", "back to the look's value is the look again");
  L.setField(w, "stripe", "nope");
  assert.equal(L.resolve(w).stripe, false, "a bad value changes nothing");
  L.setField(w, "motion", "full");
  assert.deepEqual(plain(L.anims(L.resolve(w), "full")), { enter: true, lift: true, countUp: true, ringAnim: true });
  L.setField(w, "style", "glass");
  assert.equal(L.resolve(w).opacity < 100, true, "picking glass makes the surface see through");
  // Picking a look keeps the student's content preferences.
  L.apply(w, "vivid", L.resolve(w));
  assert.equal(L.resolve(w).name, "vivid");
  assert.equal(L.resolve(w).hour12, false);
  assert.equal(w.motion, "full");
});

test("the motion level off stops every animation whatever the switches say", () => {
  assert.deepEqual(plain(L.anims(L.LOOKS.vivid, "off")), { enter: false, lift: false, countUp: false, ringAnim: false });
});

test("a look exports and imports round trip, and junk is refused", () => {
  const w = L.apply({}, "glass");
  L.setField(w, "accent", "custom");
  L.setField(w, "accentColour", "#123456");
  const text = L.exportLook(w);
  assert.ok(text.length < 4096);
  const got = L.importLook(text);
  assert.equal(got.ok, true);
  const fresh = L.applyImport({}, got);
  const a = L.resolve(w);
  const b = L.resolve(fresh);
  for (const k of [...Object.keys(L.FIELDS), ...Object.keys(L.SHARED)]) assert.deepEqual(b[k], a[k], k);
  for (const bad of ["", "not json", "[]", '{"easelLook":2}', '{"name":"calm"}', '{"easelLook":1,"evil":"x"}', "x".repeat(5000)]) {
    assert.equal(L.importLook(bad).ok, false, bad.slice(0, 20));
  }
  const partial = L.importLook('{"easelLook":1,"header":"bar","opacity":"lots","script":"alert(1)"}');
  assert.equal(partial.ok, true);
  assert.deepEqual(plain(partial.fields), { header: "bar" });
});

test("accent and frame attributes never carry anything but checked values", () => {
  assert.equal(L.accentCss({ accent: "theme" }), "");
  assert.match(L.accentCss({ accent: "school" }), /^var\(--ic-brand-primary/);
  assert.equal(L.accentCss({ accent: "custom", accentColour: "#112233" }), "#112233");
  assert.equal(L.accentCss({ accent: "custom", accentColour: "" }), "");
  const a = L.frameAttrs(L.LOOKS.vivid);
  assert.equal(a.icons, "chip");
  assert.equal(a.stripe, "1");
  assert.equal(a.rings, "1");
  assert.equal(L.frameAttrs(L.LOOKS.calm).stripe, "0");
});

// The layout check rules, without a browser.
const LC = loadCO(["core/ns.js", "widgets/registry.js", "widgets/layoutCheck.js"]).widgets.layoutCheck;
const start = { mode: "auto", extra: 0, extraRail: 0, corrections: 0 };
const base = { anchor: true, wanted: true, bandHeight: 300, bandOverlap: 0, railOverlap: 0, moved: 320 };

test("layout check: a page that fits needs nothing", () => {
  const d = LC.decide(start, base);
  assert.equal(d.verdict, "fit");
  assert.equal(d.act, false);
});

test("layout check: a small overlap grows the room, at most three times, then padding, margin and overlay", () => {
  let s = start;
  for (let i = 1; i <= 3; i++) {
    const d = LC.decide(s, { ...base, bandOverlap: 30 });
    assert.equal(d.act, true);
    assert.equal(d.state.corrections, i);
    assert.equal(d.state.extra, i * 34);
    s = d.state;
  }
  let d = LC.decide(s, { ...base, bandOverlap: 30 });
  assert.equal(d.state.mode, "padding");
  d = LC.decide(d.state, { ...base, bandOverlap: 30 });
  assert.equal(d.state.mode, "margin", "a top margin moves even a heading Canvas positioned");
  d = LC.decide(d.state, { ...base, bandOverlap: 30 });
  assert.equal(d.state.mode, "overlay");
  assert.equal(d.verdict, "overlay");
  const after = LC.decide(d.state, { ...base, bandOverlap: 30 });
  assert.equal(after.act, false, "overlay is the end, so nothing loops");
  assert.equal(LC.decide({ ...s, corrections: 1 }, base).verdict, "adjusted");
});

test("layout check: a spacer that does not move the content goes straight to padding", () => {
  const d = LC.decide(start, { ...base, bandOverlap: 280, moved: 0 });
  assert.equal(d.state.mode, "padding");
  assert.equal(d.state.corrections, 0);
  const again = LC.decide(d.state, { ...base, bandOverlap: 280, moved: 0 });
  assert.equal(again.state.mode, "margin");
});

test("layout check: no anchor and overlay by choice are reported, not fixed", () => {
  assert.equal(LC.decide(start, { ...base, anchor: false }).verdict, "noAnchor");
  assert.equal(LC.decide(start, { ...base, wanted: false, bandOverlap: 200 }).verdict, "overlayChosen");
});

test("layout check: rail overlap grows the rail room", () => {
  const d = LC.decide(start, { ...base, railOverlap: 12 });
  assert.equal(d.state.extraRail, 16);
  assert.equal(d.state.extra, 0);
});

test("layout check: overlap is measured on both axes", () => {
  assert.equal(LC.overlap({ left: 0, right: 100, top: 0, bottom: 100 }, { left: 50, right: 150, top: 90, bottom: 200 }), 10);
  assert.equal(LC.overlap({ left: 0, right: 100, top: 0, bottom: 100 }, { left: 100, right: 150, top: 0, bottom: 200 }), 0);
  assert.equal(LC.overlap({ left: 0, right: 100, top: 0, bottom: 100 }, { left: 0, right: 100, top: 100, bottom: 200 }), 0);
});
