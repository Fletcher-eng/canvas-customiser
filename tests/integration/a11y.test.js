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

// Empty: every problem the audit finds is fixed, including findings 8 and
// 10 to 14, which Stage 8 turned into checks. See docs/A11Y_FINDINGS.md.
const KNOWN_PROBLEMS = [];

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js",
  "core/schedule.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/themes.js", "core/themeLib.js"]);
const STOCK = JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures/stockThemes.json"), "utf8"));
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
  <div id="loud" aria-live="polite"><ul><li><a href="#a">One</a></li><li><a href="#b">Two</a></li><li><a href="#c">Three</a></li></ul></div>
  <span id="ignored" aria-label="Due in two days">2d</span>
  <div id="bar" role="toolbar" aria-label="Tools"><button>Tool</button></div>
  <section id="twinA" aria-label="Notes"><p>a</p></section><section id="twinB" aria-label="Notes"><p>b</p></section>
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
  assert.ok(has("live", /div#loud/), "a whole list as a live region");
  assert.ok(has("ariaLabel", /span#ignored/), "aria-label on a plain span");
  assert.ok(has("toolbar", /div#bar/), "a toolbar without arrow keys");
  assert.ok(has("regionName", /section#twinB/), "two regions with one name");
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

// Stage 11: the Quick setup banner and screen, in light and dark.
test("audit: the Quick setup banner and screen, in light and dark", async () => {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock" })] } });
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  await page.locator("#setupBanner").waitFor();
  keep(await audit(page, { scope: "setup banner", roots: ["#setupBanner"] }));
  await page.locator("#setupStart").click();
  await page.locator("#quickSetup").waitFor();
  await sleep(300);
  keep(await audit(page, { scope: "quick setup", roots: ["#quickSetup"], start: "current" }));
  await page.emulateMedia({ colorScheme: "dark" });
  keep(await audit(page, { scope: "quick setup dark", roots: ["#quickSetup"], rules: ["contrast"] }));
  await page.close();
});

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

// Stage 9C: the rail, each style and each to do view, in light and dark,
// then Customise mode with the rail and the To do preview card.
for (const [look, appearance] of [["light", {}], ["dark", { mode: "on", preset: "dark" }]]) {
  test("audit: the right rail, widget styles and to do views in " + look, async () => {
    const views = ["list", "cards", "chips"];
    const styles = ["flat", "outlined", "raised", "glass", "gradient"];
    const items = [
      ...views.map((view, i) => item({ type: "todo", rail: i === 0, col: i * 4, row: 0, cols: 4, rows: 6, config: { showFeeds: false, view, check: ["circle", "rounded", "square"][i], look: { style: styles[i] } } })),
      ...styles.slice(3).map((style, i) => item({ type: "nextDue", col: i * 6, row: 6, cols: 6, rows: 3, config: { showFeeds: false, look: { style, radius: "pill" } } })),
    ];
    await setSettings(env.sw, { appearance, widgets: { items } });
    await servers.setState({ plannerFixture: "plannerNext" });
    const { page } = await openPage(env, base + "/?fixture=dashboard");
    await until(async () => (await page.locator(".todoRow").count()) >= 6, 8000);
    await sleep(600);
    keep(await audit(page, { scope: "rail " + look, roots: WIDGET_ROOT }));
    await page.locator(".todoRow").first().hover();
    await until(() => page.locator(".peek:not([hidden])").isVisible());
    keep(await audit(page, { scope: "to do preview " + look, roots: WIDGET_ROOT }));
    await page.locator("[data-co=edit]").click();
    await sleep(400);
    keep(await audit(page, { scope: "rail editing " + look, roots: WIDGET_ROOT }));
    await page.close();
  });
}

function localDay() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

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
  // Stage 11: class progress with a streak, and grades shown on pointing.
  todoProgress: { type: "todo", feeds: true, config: { progress: "on", streak: true, timeframe: "2weeks", shape: "donut" } },
  courseCardsHover: { type: "courseCards", config: { showGrades: "hover" } },
  // Stage 15: the focus timer, paused mid focus with two sessions done (a
  // paused timer holds still, so the audit is the same on every run), and on a break.
  focus: { data: { phase: "focus", left: 600000, round: 1, day: localDay(), done: 2 } },
  focusBreak: { type: "focus", data: { phase: "short", left: 120000, round: 2, day: localDay(), done: 3, fin: "focus" } },
};

for (const [type, opts] of Object.entries(TYPES)) {
  test("audit: the " + type + " widget and its gear form", async () => {
    await servers.setState(opts.state || {});
    const w = item({ col: 1, row: 0, cols: 5, rows: 8, type: opts.type || type, config: opts.config || {} });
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

// Finding 13: two widgets of one type need names that tell them apart.
test("audit: two widgets of the same type on one dashboard", async () => {
  const items = [
    item({ col: 0, row: 0, type: "notes" }), item({ col: 5, row: 0, type: "notes" }),
    item({ col: 0, row: 5, type: "countdown", config: { label: "Exam", target: "2030-01-01T09:00" } }),
    item({ col: 5, row: 5, type: "countdown", config: { label: "Trip", target: "2030-02-01T09:00" } }),
  ];
  await setSettings(env.sw, { widgets: { items } });
  const { page } = await openPage(env, base + "/");
  await until(async () => (await page.locator("[data-co=widget]").count()) === 4);
  await sleep(500);
  keep(await audit(page, { scope: "two of a type", roots: WIDGET_ROOT, rules: ["regionName", "name", "role"] }));
  await page.close();
});

// The pet is decoration, but it must not add noise or a trap.
test("audit: the pet", async () => {
  await setSettings(env.sw, { pet: { enabled: true } });
  const { page } = await openPage(env, base + "/");
  await until(() => page.locator("#coWidgetsHost [role=img]").count(), 6000);
  keep(await audit(page, { scope: "pet", roots: WIDGET_ROOT }));
  await page.close();
});

// The Stage 6 screens with real content in them: custom CSS and JavaScript
// editors with a saved item each, profiles with a Modified badge, a per
// course look, master reset ready to run, and the popup's profile list.
async function stage6Content() {
  await setSettings(env.sw, {
    custom: { cssEnabled: true },
    profile: { activeId: "night001" },
    courseMap: { 101: "night001" },
    theme: { colours: { bg: "#223344" } },
  });
  await setLocal(env.sw, {
    customCss: [{ id: "redsnip1", name: "Bigger headings", enabled: true, pages: ["*"], css: "h1{font-size:2rem}" },
      { id: "redsnip2", name: "Off one", enabled: false, pages: ["dashboard", "grades"], css: "a{color:red}" }],
    userScriptsData: [{ id: "abcd1234", name: "Title helper", enabled: false, pages: ["*"], code: "document.title = 'x';" }],
    userScriptErrors: [{ id: "abcd1234", t: Date.now(), message: "boom" }],
    profiles: { night001: { name: "Night", settings: { theme: { colours: { bg: "#000000" } } } }, day00001: { name: "Day", settings: {} } },
  });
}

test("audit: the Stage 6 settings screens with content, light and dark", async () => {
  await stage6Content();
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  await until(() => page.locator("#cssList textarea").count());
  await until(() => page.locator("#jsList textarea").count());
  await until(() => page.locator("#profileList li.profile").count());
  await page.locator("#masterResetWord").fill("RESET");
  await sleep(500);
  for (const id of ["profilesSection", "courseMapSection", "customCssSection", "customJsSection", "customCodeSection", "masterSection", "backupHeading"]) {
    const sel = id === "backupHeading" ? "section[aria-labelledby=backupHeading]" : "#" + id;
    await page.locator(sel).scrollIntoViewIfNeeded();
    keep(await audit(page, { scope: "stage six " + id, roots: [sel], start: { before: sel } }));
  }
  await page.emulateMedia({ colorScheme: "dark" });
  for (const id of ["profilesSection", "courseMapSection", "customCssSection", "customJsSection", "masterSection"]) {
    keep(await audit(page, { scope: "stage six dark " + id, roots: ["#" + id], rules: ["contrast"] }));
  }
  await page.close();
});

test("audit: the popup's Stage 6 controls with profiles saved, light and dark", async () => {
  await stage6Content();
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await page.locator("#profileSelect option[value=night001]").waitFor({ state: "attached" });
  await until(() => page.locator("#health li").count());
  keep(await audit(page, { scope: "popup stage six", extensionPage: true }));
  await page.emulateMedia({ colorScheme: "dark" });
  keep(await audit(page, { scope: "popup stage six dark", rules: ["contrast"] }));
  await page.close();
});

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
      item({ col: 0, row: 0, type: "clock", showOn: "everywhere" }),
      item({ col: 4, row: 0, cols: 4, rows: 6, type: "todo", showOn: "everywhere" }),
      item({ col: 8, row: 0, cols: 3, rows: 4, type: "nextDue", showOn: "everywhere", config: { showFeeds: false } }),
      item({ col: 0, row: 3, cols: 2, rows: 2, type: "bookmarks", showOn: "everywhere" }),
      // Stage 15: the focus timer, paused with two sessions done.
      item({ col: 8, row: 4, cols: 3, rows: 3, type: "focus", showOn: "everywhere" }),
    ];
    await setSettings(env.sw, { ...patch, widgets: { items }, bookmarks: BOOKMARKS, layout: { focusMode: true, backToTop: true } });
    await setLocal(env.sw, { widgetData: { [items[4].id]: { phase: "focus", left: 600000, round: 1, day: localDay(), done: 2 } } });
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

// Stage 12: the theme gallery with every card showing, a tag chip pressed
// and a favourite starred, in light and dark.
test("audit: the theme gallery, all cards, a pressed chip and a star, in light and dark", async () => {
  await setSettings(env.sw, { setup: { done: true } });
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  await until(() => page.locator("#stockThemes li").count());
  await page.getByRole("button", { name: "Favourite Midnight" }).click();
  await page.locator("#galleryMore").click();
  await until(async () => (await page.locator("#stockThemes li").count()) === 30);
  const roots = ["section[aria-labelledby=themesHeading]"];
  keep(await audit(page, { scope: "gallery", roots, rules: ["name", "label", "contrast", "role", "target", "ariaLabel", "live"] }));
  await page.locator("#galleryTags").getByRole("button", { name: "Warm" }).click();
  keep(await audit(page, { scope: "gallery Warm", roots, rules: ["name", "contrast", "target"] }));
  await page.emulateMedia({ colorScheme: "dark" });
  await sleep(200);
  keep(await audit(page, { scope: "gallery dark", roots, rules: ["contrast"] }));
  await page.close();
});

// Stage 12: the Customise drawer over Canvas, and the settings inside its
// frame, tab by tab. The frame is audited through its own document, with
// the page's keyboard, because key presses go to whatever has focus.
test("audit: the Customise drawer and each of its tabs, in light and dark", async () => {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock" })] } });
  const { page } = await openPage(env, base + "/");
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.locator("[data-co=customise]").click();
  await until(() => page.evaluate(() => {
    const r = document.querySelector("[data-co-test=customise]");
    const f = r && r.shadowRoot.querySelector("iframe");
    return Boolean(f && f.style.visibility === "visible");
  }), 5000);
  const frame = page.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));
  const inFrame = { evaluate: (...a) => frame.evaluate(...a), keyboard: page.keyboard };
  keep(await audit(page, { scope: "customise drawer", roots: ["[data-co-test=customise]"], rules: ["name", "label", "contrast", "role", "tabindex", "heading"] }));
  const tabs = await frame.getByRole("tab").allTextContents();
  for (const name of tabs) {
    await frame.getByRole("tab", { name }).click();
    await sleep(150);
    keep(await audit(inFrame, { scope: "customise " + name, extensionPage: true, rules: ["name", "label", "contrast", "role", "tabindex", "heading", "lang"] }));
  }
  // Reached with the arrow keys, the way a keyboard user gets there.
  await frame.getByRole("tab", { name: "Other" }).click();
  await frame.getByRole("tab", { name: "Other" }).press("Home");
  keep(await audit(inFrame, { scope: "customise keyboard", start: "current", maxTabs: 300 }));
  await page.emulateMedia({ colorScheme: "dark" });
  await sleep(200);
  keep(await audit(inFrame, { scope: "customise dark", rules: ["contrast"] }));
  keep(await audit(page, { scope: "customise drawer dark", roots: ["[data-co-test=customise]"], rules: ["contrast"] }));
  await page.close();
});

test("audit: the focus goes somewhere sensible after each panel closes", async () => {
  const clock = item({ type: "clock" });
  await setSettings(env.sw, { widgets: { items: [clock, item({ col: 6, type: "notes" })] }, layout: { backToTop: true } });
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
