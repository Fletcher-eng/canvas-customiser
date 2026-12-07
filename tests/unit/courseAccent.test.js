"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js", "core/gradient.js",
  "core/keys.js", "config/schema.js", "core/themes.js", "widgets/util.js", "look/background.js", "look/courseAccent.js"]);
const A = CO.look.courseAccent;
const S = CO.selectors;

// A seeded generator, so a failure names a colour that can be tried again.
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const hex = (r) => "#" + [0, 1, 2].map(() => Math.floor(r() * 256).toString(16).padStart(2, "0")).join("");

// Light and dark page colours: stock Canvas, the dark presets and a few themes.
const SURFACES = ["#ffffff", "#f5f5f5", "#fdf6e3", "#e8eef2", "#121212", "#000000", "#1e1e2e", "#2b2f36", "#3a3a3a",
  ...CO.darkPresets.NAMES.map((n) => CO.darkPresets[n].surface)];
const AWFUL = ["#ffff00", "#fefefe", "#ffffff", "#010101", "#000000", "#808080", "#777777", "#39ff14", "#ff00ff", "#00ffff", "#e03e2d", "#127a1b", "#ffd700"];

test("only a course address with a digits only id is a course", () => {
  for (const [p, id] of [["/courses/101", "101"], ["/courses/101/", "101"], ["/courses/101/modules/items/5", "101"], ["/courses/7", "7"]]) {
    assert.equal(A.courseId(p), id, p);
  }
  for (const p of ["/", "/courses", "/courses/", "/courses/abc", "/courses/1a", "/courses/~1", "/courses/sis_course_id:9", "/courses/1.5",
    "/courses/-1", "/profile", "/accounts/1/courses/2", "/courses101", "//courses/1", "/courses/" + "1".repeat(21), undefined, null, 5]) {
    assert.equal(A.courseId(p), null, String(p));
  }
});

test("links and text on the accent read at 4.5 to 1 for 300 random colours and awful ones, light and dark", () => {
  const r = random(1407);
  const colours = [...AWFUL];
  for (let i = 0; i < 300; i++) colours.push(hex(r));
  let checked = 0;
  for (const surface of SURFACES) {
    for (const colour of colours) {
      const [c, on] = A.readable(colour, surface);
      assert.match(c, /^#[0-9a-f]{6}$/);
      assert.match(on, /^#[0-9a-f]{6}$/);
      assert.ok(CO.colour.contrast(c, surface) >= 4.5, colour + " on " + surface + " gave " + c);
      assert.ok(CO.colour.contrast(on, c) >= 4.5, "text on " + c + " (" + colour + " on " + surface + ")");
      checked++;
    }
  }
  assert.ok(checked >= 300 * SURFACES.length);
});

test("a colour that already reads is kept as it is, and others move only a little", () => {
  assert.deepEqual(plain(A.readable("#127a1b", "#ffffff")), ["#127a1b", "#ffffff"]);
  const [c] = A.readable("#e03e2d", "#ffffff");
  assert.ok(CO.colour.contrast(c, "#ffffff") >= 4.5);
  assert.ok(CO.colour.contrast(c, "#ffffff") < 6, "deepened just enough, not to near black: " + c);
  // On a dark page the page colour itself is the text on the accent.
  const [d, on] = A.readable("#127a1b", "#121212");
  assert.ok(CO.colour.contrast(d, "#121212") >= 4.5);
  assert.equal(on, "#121212");
});

test("the style text holds only checked hex and the theme's own selectors", () => {
  const text = A.cssText(A.readable("#e03e2d", "#ffffff"), false, S);
  const values = text.match(/#[0-9a-zA-Z]+|var\([^)]*\)/g).filter((v) => !/^#(wrapper|content|breadcrumbs|application|header)$/.test(v));
  for (const v of values) assert.match(v, /^(#[0-9a-f]{6}|var\(--co-[a-z-]+\))$/, v);
  assert.ok(text.startsWith(S.elements.wrapper.css + "{--co-link:#"), text);
  for (const role of ["--co-link", "--co-accent", "--co-on-accent", "--co-button", "--co-on-button"]) assert.ok(text.includes(role + ":#"), role);
  assert.ok(text.includes(S.elements.contentLinks.css + "," + S.elements.crumbLinks.css + "{color:var(--co-link) !important}"));
  assert.ok(text.includes(S.elements.primaryButtons.css + "{"));
  // Never the menu, its badges, its text or the logo.
  assert.ok(!text.includes(S.elements.navBadges.css));
  for (const role of ["--co-nav", "--co-on-nav", "--co-header", "--co-surface", "--co-bg", "--co-text"]) assert.ok(!text.includes(role + ":"), role);
  assert.ok(!/:root|ic-app-header|logo/.test(text), text);
});

test("keeping the school's colours leaves the button variables and button rules out", () => {
  const text = A.cssText(A.readable("#e03e2d", "#ffffff"), true, S);
  assert.ok(text.includes("--co-link:#") && text.includes("--co-accent:#"));
  assert.ok(!text.includes("--co-button") && !text.includes("--co-on-button"));
  assert.ok(!text.includes(S.elements.primaryButtons.css));
});

test("anything that is not a plain hex colour writes nothing at all", () => {
  for (const bad of [["red", "#ffffff"], ["#e03e2d", "#fff"], ["#e03e2d;}body{display:none", "#ffffff"], [undefined, "#ffffff"], ["#e03e2d80", "#ffffff"]]) {
    assert.equal(A.cssText(bad, false, S), "", String(bad));
  }
});

// A tiny page stand in: just the parts apply touches.
function fakePage(surface) {
  const styles = [];
  const doc = {
    documentElement: {},
    head: { append: (el) => styles.push(el) },
    createElement: () => {
      const el = { dataset: {}, textContent: "", remove() { styles.splice(styles.indexOf(el), 1); } };
      return el;
    },
    querySelectorAll: (css) => {
      assert.equal(css, 'style[data-co="courseAccent"]');
      return styles.filter((s) => s.dataset.co === "courseAccent");
    },
  };
  const win = { getComputedStyle: () => ({ getPropertyValue: (name) => (name === "--co-surface" ? surface : "") }) };
  return { doc, win, styles };
}

test("apply is idempotent, follows the colours call and cleans up", () => {
  const { doc, win, styles } = fakePage(" #ffffff");
  const settings = CO.schema.defaults();
  A.apply(doc, win, settings, "101", { course_101: "#E03E2D" });
  A.apply(doc, win, settings, "101", { course_101: "#E03E2D" });
  assert.equal(styles.length, 1);
  assert.equal(styles[0].dataset.co, "courseAccent");
  const used = A.readable("#e03e2d", "#ffffff")[0];
  assert.ok(styles[0].textContent.includes("--co-link:" + used));
  // A failed or empty colours answer falls back to the widgets' steady colour.
  A.apply(doc, win, settings, "101", null);
  assert.equal(styles.length, 1);
  const steady = A.readable(CO.wutil.courseColour({ id: "101" }, null), "#ffffff")[0];
  assert.ok(styles[0].textContent.includes("--co-link:" + steady));
  // No course: the tag goes.
  A.apply(doc, win, settings, null, null);
  assert.equal(styles.length, 0);
});

test("apply reads the page colour Easel paints, so dark mode stays readable", () => {
  const { doc, win, styles } = fakePage("#121212");
  A.apply(doc, win, CO.schema.defaults(), "103", { course_103: "#127A1B" });
  const link = /--co-link:(#[0-9a-f]{6})/.exec(styles[0].textContent)[1];
  assert.ok(CO.colour.contrast(link, "#121212") >= 4.5);
  // A page colour that cannot be read counts as white.
  const odd = fakePage("var(--x)");
  A.apply(odd.doc, odd.win, CO.schema.defaults(), "103", { course_103: "#127A1B" });
  assert.ok(CO.colour.contrast(/--co-link:(#[0-9a-f]{6})/.exec(odd.styles[0].textContent)[1], "#ffffff") >= 4.5);
});

test("the page colour equals the widget dot colour before any readability step", () => {
  // The same function, so a course with a colour that already reads is exactly its dot.
  const map = { course_103: "#127A1B" };
  assert.equal(A.readable(CO.wutil.courseColour({ id: "103" }, map), "#ffffff")[0], CO.wutil.courseColour({ id: "103" }, map));
});

test("the file stays within its 2 KB and is in the look module", () => {
  assert.ok(fs.statSync(path.join(SRC, "look/courseAccent.js")).size <= 2048);
  const lazy = fs.readFileSync(path.join(SRC, "background/lazy.js"), "utf8");
  const look = JSON.parse(/const MODULES = (\{.*\});/.exec(lazy)[1]).look;
  for (const f of ["api/canvasApi.js", "widgets/util.js", "look/courseAccent.js"]) assert.ok(look.indexOf(f) >= 0 && look.indexOf(f) < look.indexOf("look/boot.js"), f);
});
