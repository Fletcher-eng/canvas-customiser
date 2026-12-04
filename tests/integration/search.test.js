"use strict";
// The search dialog on the Canvas shaped page, against the mock API.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, waitFor } = require("../helpers/harness.js");
const { openPage, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;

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

const COURSE = "/courses/101?fixture=canvasLayout";

async function open(path = COURSE, patch = {}) {
  await setSettings(env.sw, { layout: { backToTop: false }, ...patch });
  const opened = await openPage(env, base + path);
  await until(() => opened.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await until(() => opened.page.evaluate(() => document.readyState === "complete"));
  await sleep(300);
  return opened;
}

const input = (page) => page.locator("#coSearchHost").locator("input[role=combobox]");
const options = (page) => page.locator("#coSearchHost").locator("[role=option]");
const titles = (page) => page.locator("#coSearchHost").locator("[role=option] .title").allTextContents();

async function openDialog(page) {
  await page.keyboard.press("Control+KeyK");
  await until(() => input(page).isVisible(), 6000);
}

function searchRequests(log) {
  return log.requests.filter((r) => /\/courses\/\d+\/(assignments|pages)$/.test(r.path));
}

test("the shortcut opens the dialog with focus in the input and aria roles set", async () => {
  const { page, errors } = await open();
  await page.locator("#plainInput").focus();
  await page.locator("#plainInput").blur();
  await page.locator("h1").click();
  await openDialog(page);
  const box = input(page);
  assert.equal(await box.evaluate((el) => el.getRootNode().activeElement === el), true);
  assert.equal(await box.getAttribute("aria-expanded"), "true");
  const list = await box.getAttribute("aria-controls");
  assert.equal(await page.locator("#coSearchHost").locator("#" + list).getAttribute("role"), "listbox");
  assert.ok(await box.getAttribute("aria-activedescendant"));
  assert.deepEqual(errors, []);
  await page.close();
});

test("typing gra ranks Grades first among the course menu and Enter goes there", async () => {
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).fill("gra");
  await until(async () => (await titles(page)).length > 0);
  const first = options(page).first();
  assert.equal(await first.locator(".title").textContent(), "Grades");
  assert.equal(await first.getAttribute("aria-selected"), "true");
  assert.equal(await first.locator("mark").allTextContents().then((m) => m.join("")), "Gra");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/courses\/101\/grades$/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("courses from the API appear, Up and Down wrap, and the outside link is not listed", async () => {
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).fill("chem");
  assert.ok(await until(async () => (await titles(page)).includes("Chem")));
  await input(page).fill("outside");
  await sleep(200);
  assert.equal((await titles(page)).includes("Outside link"), false);
  await input(page).fill("");
  await until(async () => (await options(page).count()) > 2);
  const n = await options(page).count();
  await page.keyboard.press("ArrowUp");
  assert.equal(await options(page).nth(n - 1).getAttribute("aria-selected"), "true");
  await page.keyboard.press("ArrowDown");
  assert.equal(await options(page).nth(0).getAttribute("aria-selected"), "true");
  const active = await input(page).getAttribute("aria-activedescendant");
  assert.equal(await options(page).nth(0).getAttribute("id"), active);
  assert.deepEqual(errors, []);
  await page.close();
});

test("course search waits for quiet, sends one chain, never overlaps, and keeps titles as text", async () => {
  await servers.setState({ delayMs: 150 });
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).pressSequentially("essays", { delay: 40 });
  await input(page).press("Backspace");
  await until(async () => (await titles(page)).some((t) => t.startsWith("Essay guide")), 5000);
  await sleep(600);
  const log = await servers.log();
  const reqs = searchRequests(log);
  assert.deepEqual(reqs.map((r) => r.path), ["/api/v1/courses/101/assignments", "/api/v1/courses/101/pages"]);
  for (const r of reqs) {
    assert.match(r.query, /search_term=essay/);
    assert.match(r.query, /per_page=10/);
    assert.equal(r.method, "GET");
  }
  assert.equal(log.maxInFlight, 1);
  const t = await titles(page);
  assert.ok(t.includes("Essay on cells"), JSON.stringify(t));
  assert.ok(t.some((x) => x.includes("<img")), JSON.stringify(t));
  assert.equal(t.includes("Essay escape"), false);
  assert.equal(t.includes("Essay with a bad id"), false);
  const r = await page.evaluate(() => ({
    imgs: document.getElementById("coSearchHost").shadowRoot.querySelectorAll("img").length,
    pwned: window.__pwned,
  }));
  assert.deepEqual(r, { imgs: 0, pwned: undefined });
  // Review part 2 W4: typed words stay in memory, never in session storage.
  const session = await env.sw.evaluate(() => chrome.storage.session.get(null));
  assert.ok(!JSON.stringify(session).includes("essay"), "search words in storage.session: " + Object.keys(session).join(", "));
  // A result whose html_url points elsewhere is rebuilt as a path on this site.
  const idx = t.findIndex((x) => x.includes("<img"));
  await options(page).nth(idx).click();
  await page.waitForURL(/\/courses\/101\/assignments\/902$/);
  assert.ok(page.url().startsWith(base));
  assert.deepEqual(errors, []);
  await page.close();
});

test("fast typing of six characters sends at most one request chain", async () => {
  const { page } = await open();
  await openDialog(page);
  await input(page).pressSequentially("readin", { delay: 30 });
  await sleep(1200);
  const reqs = searchRequests(await servers.log());
  assert.ok(reqs.length <= 2, JSON.stringify(reqs));
  assert.ok(reqs.every((x) => /search_term=readin/.test(x.query)));
  await page.close();
});

test("one character never searches the course", async () => {
  const { page } = await open();
  await openDialog(page);
  await input(page).fill("e");
  await sleep(800);
  assert.equal(searchRequests(await servers.log()).length, 0);
  await page.close();
});

test("an HTML login page from the API gives local results only and no error", async () => {
  await servers.setState({ loginPage: true });
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).fill("grades");
  await sleep(1000);
  const t = await titles(page);
  assert.equal(t[0], "Grades");
  assert.equal(await page.locator("#coSearchHost").locator(".alert").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("Escape closes the dialog and focus returns to the opener", async () => {
  const { page, errors } = await open();
  await page.locator("#breadcrumbs a").focus();
  await openDialog(page);
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(() => page.locator("#coSearchHost").count(), 0), 0);
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.textContent), "Biology");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a click outside closes the dialog", async () => {
  const { page } = await open();
  await openDialog(page);
  await page.mouse.click(5, 790);
  assert.equal(await waitFor(() => page.locator("#coSearchHost").count(), 0), 0);
  await page.close();
});

test("Tab stays inside the dialog", async () => {
  const { page } = await open();
  await openDialog(page);
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(i % 2 ? "Shift+Tab" : "Tab");
    const inside = await page.evaluate(() => document.activeElement && document.activeElement.id === "coSearchHost");
    assert.equal(inside, true, "press " + i);
  }
  await page.close();
});

test("a bookmark appears and opens its URL", async () => {
  const { page } = await open(COURSE, { bookmarks: [{ id: "abcd1234", title: "Library catalogue", url: "/library/catalogue" }] });
  await openDialog(page);
  await input(page).fill("library");
  await until(async () => (await titles(page)).includes("Library catalogue"));
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/library\/catalogue$/);
  await page.close();
});

test("an action runs from the dialog", async () => {
  const { page } = await open();
  await openDialog(page);
  await input(page).fill("focus mode");
  await until(async () => (await titles(page)).includes("Turn focus mode on"));
  await page.keyboard.press("Enter");
  assert.equal(await waitFor(() => page.evaluate(() => getComputedStyle(document.getElementById("header")).display), "none"), "none");
  assert.equal(await page.locator("#coSearchHost").count(), 0);
  await page.close();
});

test("no request is made when the page has no course id", async () => {
  const { page } = await open("/?fixture=canvasLayout");
  await openDialog(page);
  await input(page).fill("essay");
  await sleep(1000);
  assert.equal(searchRequests(await servers.log()).length, 0);
  await page.close();
});

test("the dialog works on a page with a strict CSP", async () => {
  const { page, errors } = await open("/courses/101?fixture=strictCsp");
  await openDialog(page);
  await input(page).fill("dash");
  assert.ok(await until(async () => (await titles(page)).includes("Dashboard")));
  assert.deepEqual(errors, []);
  await page.close();
});

// Review Part 2 M1: answers for "essay" must not stay listed for a longer
// query they do not match while the new request is on its way.
test("course results for a shorter word vanish when they stop matching", async () => {
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).fill("essay");
  assert.ok(await until(async () => (await titles(page)).some((t) => t === "Essay on cells"), 6000));
  await servers.setState({ delayMs: 1500 });
  await input(page).fill("essay zzq");
  await sleep(400);
  assert.ok(!(await titles(page)).some((t) => /^Essay/.test(t)), (await titles(page)).join());
  await servers.setState({});
  assert.deepEqual(errors, []);
  await page.close();
});

// Accessibility finding 14: the status says how many results there are.
test("the status line says how many results the list holds", async () => {
  const { page, errors } = await open();
  await openDialog(page);
  await input(page).fill("gra");
  await until(async () => (await titles(page)).length > 0);
  const status = page.locator("#coSearchHost [role=status]");
  const n = (await titles(page)).length;
  assert.equal(await until(async () => (await status.textContent()) === n + (n === 1 ? " result" : " results"), 4000), true, await status.textContent());
  await input(page).fill("zzzzqqq");
  assert.equal(await until(async () => (await status.textContent()) === "Nothing found", 4000), true);
  assert.deepEqual(errors, []);
  await page.close();
});
