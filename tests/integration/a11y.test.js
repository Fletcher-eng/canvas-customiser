"use strict";
// The accessibility audit of every Easel screen that exists today. The
// extension still has problems that a later stage will fix, so the test
// compares what it finds with KNOWN_PROBLEMS: a new problem fails the test,
// and so does a known one that has gone, so each fix also removes its id.
// Every entry is explained, with its fix, in docs/A11Y_FINDINGS.md.
// Run with A11Y_PRINT=1 to print the ids found, ready to paste.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, sleep, until } = require("../helpers/widgets.js");
const { audit } = require("../helpers/a11y.js");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const KNOWN_PROBLEMS = [
  "focus return | escape | gear form Escape",
  "focus return | focusReturn | back to top",
  "focus return | focusReturn | gear form Done",
  "focus return | focusReturn | gear form Escape",
  "focus return | focusReturn | palette adds a widget",
  "focus return | focusReturn | widget delete",
  "dark amoled editing | contrast | widget nextDue a.dueTitle",
  "dark amoled editing | contrast | widget nextDue span.badge",
  "dark amoled editing | contrast | widget todo span.badge",
  "dark amoled | contrast | widget nextDue a.dueTitle",
  "dark amoled | contrast | widget nextDue span.badge",
  "dark amoled | contrast | widget todo span.badge",
  "dark dark editing | contrast | widget nextDue a.dueTitle",
  "dark dark editing | contrast | widget nextDue span.badge",
  "dark dark editing | contrast | widget todo span.badge",
  "dark dark | contrast | widget nextDue a.dueTitle",
  "dark dark | contrast | widget nextDue span.badge",
  "dark dark | contrast | widget todo span.badge",
  "dark dim editing | contrast | widget nextDue a.dueTitle",
  "dark dim editing | contrast | widget nextDue span.badge",
  "dark dim editing | contrast | widget todo span.badge",
  "dark dim | contrast | widget nextDue a.dueTitle",
  "dark dim | contrast | widget nextDue span.badge",
  "dark dim | contrast | widget todo span.badge",
  "dark pastel editing | contrast | widget nextDue a.dueTitle",
  "dark pastel editing | contrast | widget nextDue span.badge",
  "dark pastel editing | contrast | widget todo span.badge",
  "dark pastel | contrast | widget nextDue a.dueTitle",
  "dark pastel | contrast | widget nextDue span.badge",
  "dark pastel | contrast | widget todo span.badge",
  "high contrast dark editing | contrast | widget nextDue a.dueTitle",
  "high contrast dark editing | contrast | widget nextDue span.badge",
  "high contrast dark editing | contrast | widget todo span.badge",
  "high contrast dark | contrast | widget nextDue a.dueTitle",
  "high contrast dark | contrast | widget nextDue span.badge",
  "high contrast dark | contrast | widget todo span.badge",
  "high contrast editing | contrast | widget nextDue a.dueTitle",
  "high contrast editing | contrast | widget nextDue span.badge",
  "high contrast editing | contrast | widget todo span.badge",
  "high contrast | contrast | widget nextDue a.dueTitle",
  "high contrast | contrast | widget nextDue span.badge",
  "high contrast | contrast | widget todo span.badge",
  "widget notes editing | role | widget notes div \"Plan Read the notes and revise .\"",
  "widget notes | role | widget notes div \"Plan Read the notes and revise .\"",
];

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js"]);
const STOCK = JSON.parse(fs.readFileSync(path.join(SRC, "options/stockThemes.json"), "utf8"));
const HIGH_CONTRAST = plain(CO.themeLib.applyToSettings(CO.schema.defaults(), STOCK.find((t) => t.name === "High contrast")));

let env;
let servers;
let base;
const found = new Map();
const FEED = "feedaaaa";
const BOOKMARKS = [
  { id: "abcd1234", title: "Library", url: "https://library.myschool.test" },
  { id: "abcd5678", title: "Course notes", url: "/courses/101/pages/notes" },
];

function keep(result) {
  for (const p of result.problems) if (!found.has(p.id)) found.set(p.id, p);
  return result;
}

test.before(async () => {
  servers = await startServers();
  env = await launch();
  base = "http://127.0.0.1:" + servers.httpPort;
});

test.after(async () => {
  await env.close();
  servers.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
  await env.sw.evaluate(() => chrome.storage.session.clear());
  await servers.setState({});
});

const BAD = `<!doctype html><html lang="en"><body><main>
  <button id="noName"></button>
  <input type="text" id="noLabel">
  <p id="faint" style="color:#aaaaaa;background:#ffffff">Faint words</p>
  <label for="trap">Trap</label><input type="text" id="trap">
  <button>After the trap</button>
</main></body></html>`;

const GOOD = `<!doctype html><html lang="en"><head><style>
  body{background:#fff;color:#222;font:16px sans-serif}
  :focus-visible{outline:2px solid #0050a0}
  button,input{min-height:28px}
</style></head><body><main>
  <h1>Good page</h1>
  <label for="name">Your name</label> <input type="text" id="name">
  <button type="button">Save</button>
  <p>Plain words with <a href="#x">a link</a> inside.</p>
</main></body></html>`;

test("the checker finds a nameless button, an unlabeled input, faint text and a focus trap", async () => {
  const page = await env.ctx.newPage();
  await page.setContent(BAD);
  await page.evaluate(() => {
    document.getElementById("trap").addEventListener("keydown", (e) => { if (e.key === "Tab") e.preventDefault(); });
  });
  const { problems } = await audit(page, { scope: "fixture" });
  const has = (rule, re) => problems.some((p) => p.rule === rule && re.test(p.where));
  assert.ok(has("name", /button#noName/), "nameless button");
  assert.ok(has("label", /input#noLabel/), "unlabeled input");
  assert.ok(has("contrast", /p#faint/), "faint text");
  assert.ok(has("trap", /input#trap/), "focus trap");
  for (const p of problems) assert.doesNotMatch(p.id, /\d/);
  await page.close();
});

test("the checker passes a page that has none of those problems", async () => {
  const page = await env.ctx.newPage();
  await page.setContent(GOOD);
  const { problems } = await audit(page, { scope: "fixture", extensionPage: true });
  assert.deepEqual(problems, []);
  await page.close();
});

test("audit: the popup in light and dark", async () => {
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await until(() => page.locator("#health li").count());
  keep(await audit(page, { scope: "popup", extensionPage: true }));
  await page.emulateMedia({ colorScheme: "dark" });
  keep(await audit(page, { scope: "popup dark", rules: ["contrast"] }));
  await page.close();
});

test("audit: every options section, in light and dark", async () => {
  await setSettings(env.sw, {
    bookmarks: BOOKMARKS,
    feeds: [{ id: FEED, name: "Biology class", enabled: true }],
    widgets: { items: [item({ type: "clock" }), item({ type: "notes" })] },
  });
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  await until(() => page.locator("#stockThemes li").count());
  await sleep(300);
  keep(await audit(page, { scope: "options", extensionPage: true, rules: ["lang", "heading", "role", "tabindex"] }));
  const count = await page.locator("main > section").count();
  for (let i = 1; i <= count; i++) {
    const sel = "main > section:nth-of-type(" + i + ")";
    await page.locator(sel).scrollIntoViewIfNeeded();
    const heading = await page.locator(sel + " h2").textContent();
    keep(await audit(page, { scope: "options " + heading, roots: [sel], start: { before: sel } }));
  }
  await page.emulateMedia({ colorScheme: "dark" });
  keep(await audit(page, { scope: "options dark", rules: ["contrast"] }));
  await page.close();
});

const WIDGET_ROOT = ["#coWidgetsHost"];

test("audit: the widget dock on an empty dashboard", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/");
  await until(() => page.locator("[data-co=dock]").isVisible());
  keep(await audit(page, { scope: "dock", roots: WIDGET_ROOT }));
  await page.close();
});

test("audit: edit mode and the palette", async () => {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock" })] } });
  const { page } = await openPage(env, base + "/");
  await until(() => page.locator("[data-co=dock]").isVisible());
  await page.locator("[data-co=edit]").click();
  keep(await audit(page, { scope: "edit mode", roots: WIDGET_ROOT }));
  await page.locator("[data-co=add]").click();
  await until(() => page.locator("[data-co=palette]").isVisible());
  keep(await audit(page, { scope: "palette", roots: WIDGET_ROOT, start: "current" }));
  await page.close();
});

// Each widget type with the mock data it needs, then in edit mode with its
// gear form open.
const TYPES = {
  clock: {},
  countdown: { config: { label: "Exam", target: "2030-01-01T09:00" } },
  notes: { data: { text: "# Plan\nRead [the notes](https://example.test) and **revise**." } },
  todo: { feeds: true },
  courseCards: {},
  gpa: { state: { coursesFixture: "gradeCourses" } },
  whatIf: { state: { coursesFixture: "gradeCourses" }, pickCourse: true },
  gradeTrend: { state: { coursesFixture: "gradeCourses" }, history: true },
  agenda: { feeds: true },
  nextDue: { feeds: true },
  bookmarks: {},
};

for (const [type, opts] of Object.entries(TYPES)) {
  test("audit: the " + type + " widget and its gear form", async () => {
    await servers.setState(opts.state || {});
    const w = item({ type, x: 0.05, y: 0.02, w: 520, h: 600, config: opts.config || {} });
    const patch = { widgets: { items: [w] }, bookmarks: BOOKMARKS };
    if (opts.history) patch.grades = { recordHistory: true };
    if (opts.feeds) patch.feeds = [{ id: FEED, name: "Biology class", enabled: true }];
    await setSettings(env.sw, patch);
    const local = {};
    if (opts.data) local.widgetData = { [w.id]: opts.data };
    if (opts.feeds && servers.httpsPort) {
      local.feedSecrets = { [FEED]: "https://feeds.myschool.test:" + servers.httpsPort + "/calendar/private-0011/feed.ics" };
    }
    if (opts.history) local.gradeHistory = { 201: [{ d: "2026-10-01", s: 80 }, { d: "2026-10-02", s: 84 }], 202: [{ d: "2026-10-02", s: 70 }] };
    if (Object.keys(local).length) await setLocal(env.sw, local);
    const { page } = await openPage(env, base + "/");
    const box = page.locator('[data-co=widget][data-id="' + w.id + '"]');
    await until(() => box.isVisible());
    await sleep(1200);
    if (opts.pickCourse) {
      await until(async () => (await box.locator("select.courseSelect option").count()) > 1);
      const value = await box.locator("select.courseSelect option").nth(1).getAttribute("value");
      await box.locator("select.courseSelect").selectOption(value);
      await until(() => box.locator("input.score").count());
    }
    keep(await audit(page, { scope: "widget " + type, roots: WIDGET_ROOT }));
    await page.locator("[data-co=edit]").click();
    await box.locator("[data-co=gear]").click();
    await until(() => box.locator(".form").isVisible());
    keep(await audit(page, { scope: "widget " + type + " editing", roots: WIDGET_ROOT }));
    await page.close();
  });
}

const COURSE = "/courses/101?fixture=canvasLayout";

async function openSearch(page) {
  await page.keyboard.press("Control+KeyK");
  await until(() => page.locator("#coSearchHost input").isVisible(), 6000);
  await page.locator("#coSearchHost input").fill("gra");
  await until(() => page.locator("#coSearchHost [role=option]").count());
  await sleep(500);
}

test("audit: the search dialog", async () => {
  await setSettings(env.sw, { layout: { backToTop: false }, bookmarks: BOOKMARKS });
  const { page } = await openPage(env, base + COURSE);
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await sleep(300);
  await page.locator("h1").click();
  await openSearch(page);
  keep(await audit(page, { scope: "search", roots: ["#coSearchHost"], start: "current" }));
  await page.close();
});

test("audit: the Exit focus mode button", async () => {
  await setSettings(env.sw, { layout: { focusMode: true, backToTop: false } });
  const { page } = await openPage(env, base + COURSE);
  await until(() => page.locator("#coFocusExitHost button").isVisible());
  keep(await audit(page, { scope: "focus exit", roots: ["#coFocusExitHost"] }));
  await page.close();
});

async function scrollForBackToTop(page) {
  await page.evaluate(() => {
    document.body.style.minHeight = "4000px";
    window.scrollTo(0, 2000);
  });
  await until(() => page.locator("#coBackToTopHost button").isVisible(), 6000);
}

test("audit: the Back to top button", async () => {
  await setSettings(env.sw, { layout: { backToTop: true } });
  const { page } = await openPage(env, base + COURSE);
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await scrollForBackToTop(page);
  keep(await audit(page, { scope: "back to top", roots: ["#coBackToTopHost"], start: { before: "#coBackToTopHost" } }));
  await page.close();
});

// Easel's own interface on a Canvas page in light mode, each dark preset and
// the High contrast stock theme. Only colours change between these, so only
// contrast is checked here; the other rules ran above.
const LOOKS = [
  ["light", {}],
  ...CO.darkPresets.NAMES.map((name) => ["dark " + name, { appearance: { mode: "on", preset: name } }]),
  ["high contrast", { theme: HIGH_CONTRAST.theme, appearance: { ...HIGH_CONTRAST.appearance, mode: "off" } }],
  ["high contrast dark", { theme: HIGH_CONTRAST.theme, appearance: { ...HIGH_CONTRAST.appearance, mode: "on" } }],
];

for (const [look, patch] of LOOKS) {
  test("audit: Easel's interface in " + look, async () => {
    const items = [
      item({ type: "clock", x: 0.02, y: 0.02, showOn: "everywhere" }),
      item({ type: "todo", x: 0.3, y: 0.02, w: 400, h: 500, showOn: "everywhere" }),
      item({ type: "nextDue", x: 0.65, y: 0.02, w: 320, h: 300, showOn: "everywhere", config: { showFeeds: false } }),
      item({ type: "bookmarks", x: 0.02, y: 0.3, w: 260, h: 200, showOn: "everywhere" }),
    ];
    await setSettings(env.sw, { ...patch, widgets: { items }, bookmarks: BOOKMARKS, layout: { focusMode: true, backToTop: true } });
    const { page } = await openPage(env, base + COURSE);
    await until(() => page.locator("#coFocusExitHost button").isVisible());
    await until(() => page.locator("[data-co=widget]").count());
    await sleep(1200);
    await scrollForBackToTop(page);
    const roots = ["#coWidgetsHost", "#coFocusExitHost", "#coBackToTopHost"];
    keep(await audit(page, { scope: look, roots, rules: ["contrast"] }));
    await page.locator("[data-co=edit]").click();
    await page.locator("[data-co=add]").click();
    await page.locator("[data-co=widget]").first().locator("[data-co=gear]").click();
    keep(await audit(page, { scope: look + " editing", roots, rules: ["contrast"] }));
    await page.keyboard.press("Escape");
    // Focus mode hides the page heading, so the focus is cleared instead.
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await openSearch(page);
    keep(await audit(page, { scope: look + " search", roots: ["#coSearchHost"], rules: ["contrast"] }));
    await page.close();
  });
}

// Where the focus lands after a panel closes. The checker cannot see this
// from one snapshot, so these steps drive the interface with the keyboard
// and record a problem when the focus ends up lost on the page body.
function focusNow(page) {
  return page.evaluate(() => {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    if (!a || a === document.body || a === document.documentElement) return "body";
    if (a.closest && a.closest(".form")) return "form";
    if (a.closest && a.closest("[data-co=palette]")) return "palette";
    return (a.dataset && a.dataset.co) || a.tagName.toLowerCase();
  });
}

function expectFocus(name, got, wanted, detail) {
  const ok = Array.isArray(wanted) ? wanted.includes(got) : got === wanted;
  if (ok) return;
  const id = "focus return | focusReturn | " + name;
  found.set(id, { id, rule: "focusReturn", where: name, detail: detail + " The focus went to " + got + "." });
}

test("audit: the focus goes somewhere sensible after each panel closes", async () => {
  const clock = item({ type: "clock" });
  await setSettings(env.sw, { widgets: { items: [clock, item({ type: "notes", x: 0.5 })] }, layout: { backToTop: true } });
  const { page } = await openPage(env, base + "/");
  const dock = (co) => page.locator("[data-co=dock] [data-co=" + co + "]");
  const box = page.locator('[data-co=widget][data-id="' + clock.id + '"]');
  await until(() => dock("edit").isVisible());

  await dock("edit").focus();
  await page.keyboard.press("Enter");
  await box.locator("[data-co=gear]").focus();
  await page.keyboard.press("Enter");
  expectFocus("gear form opens", await focusNow(page), "form", "Opening the gear form should move the focus into it.");
  await box.locator(".form button.btn").focus();
  await page.keyboard.press("Enter");
  expectFocus("gear form Done", await focusNow(page), "gear", "After Done the focus should go back to the gear button.");

  await box.locator("[data-co=gear]").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const stillEditing = await dock("edit").getAttribute("aria-pressed");
  if (stillEditing !== "true") {
    const id = "focus return | escape | gear form Escape";
    found.set(id, { id, rule: "escape", where: "gear form Escape", detail: "Escape in the gear form leaves edit mode completely instead of closing just the form." });
  }
  expectFocus("gear form Escape", await focusNow(page), "gear", "After Escape in the gear form the focus should go back to the gear button.");

  if ((await dock("edit").getAttribute("aria-pressed")) !== "true") {
    await dock("edit").focus();
    await page.keyboard.press("Enter");
  }
  await dock("add").focus();
  await page.keyboard.press("Enter");
  expectFocus("palette opens", await focusNow(page), "palette", "Opening the palette should move the focus into it.");
  await page.keyboard.press("Enter");
  expectFocus("palette adds a widget", await focusNow(page), ["add", "handle", "gear"], "After adding a widget the focus should go to the new widget or back to Add widget.");

  const notes = page.locator('[data-co=widget][data-type="notes"]').first();
  await notes.locator("[data-co=delete]").focus();
  await page.keyboard.press("Enter");
  await sleep(200);
  expectFocus("widget delete", await focusNow(page), ["add", "edit", "handle", "gear", "delete"], "After deleting a widget the focus should go to a nearby widget or the dock.");

  await dock("edit").focus();
  await page.keyboard.press("Escape");
  expectFocus("edit mode Escape", await focusNow(page), "edit", "After Escape leaves edit mode the focus should be on Edit widgets.");

  await scrollForBackToTop(page);
  await page.locator("#coBackToTopHost button").focus();
  await page.keyboard.press("Enter");
  await sleep(800);
  expectFocus("back to top", await focusNow(page), ["a", "h1", "main", "div"], "After Back to top the focus should move to the top of the page.");

  await page.locator("#content a").first().focus();
  await page.keyboard.press("Control+KeyK");
  await until(() => page.locator("#coSearchHost input").isVisible(), 6000);
  await page.keyboard.press("Escape");
  expectFocus("search Escape", await focusNow(page), "a", "After Escape closes search the focus should go back to where it was.");
  await page.close();
});

test("the problems found match KNOWN_PROBLEMS exactly", () => {
  const ids = [...found.keys()].sort();
  if (process.env.A11Y_PRINT) {
    console.log(ids.map((id) => "  " + JSON.stringify(id) + ",").join("\n"));
    console.log(JSON.stringify([...found.values()], null, 1));
  }
  const known = new Set(KNOWN_PROBLEMS);
  const fresh = ids.filter((id) => !known.has(id));
  const gone = KNOWN_PROBLEMS.filter((id) => !found.has(id));
  assert.deepEqual(fresh, [], "New accessibility problems:\n" + fresh.map((id) => id + "\n  " + found.get(id).detail).join("\n"));
  assert.deepEqual(gone, [], "These known problems are fixed now, so remove them from KNOWN_PROBLEMS:\n" + gone.join("\n"));
});
