"use strict";
// Back to top, the Next due widget and the Quick links widget and settings.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, sleep, until } = require("../helpers/widgets.js");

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

const PAGE = "/courses/101?fixture=canvasLayout";
const topButton = (page) => page.locator("#coBackToTopHost").locator("button");

async function scrollTo(page, y) {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await sleep(250);
}

test("back to top shows only after 600 px and scrolls to the top", async () => {
  await setSettings(env.sw, {});
  const { page, errors } = await openPage(env, base + PAGE);
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  // The module is only fetched once the page has scrolled far enough.
  await scrollTo(page, 500);
  await sleep(600);
  assert.equal(await page.locator("#coBackToTopHost").count(), 0);
  await scrollTo(page, 700);
  await until(() => page.locator("#coBackToTopHost").count(), 6000);
  assert.equal(await waitFor(() => topButton(page).isVisible(), true), true);
  assert.equal(await topButton(page).getAttribute("aria-label"), "Back to top");
  assert.equal(await topButton(page).textContent(), "Back to top");
  await topButton(page).focus();
  await page.keyboard.press("Enter");
  assert.equal(await waitFor(() => page.evaluate(() => window.scrollY), 0, 3000), 0);
  assert.equal(await page.locator("#coBackToTopHost").getAttribute("data-scroll"), "smooth");
  assert.equal(await waitFor(() => topButton(page).isVisible(), false), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("with reduced motion back to top jumps at once", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + PAGE, { reducedMotion: "reduce" });
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await scrollTo(page, 1500);
  await until(() => page.locator("#coBackToTopHost").count(), 6000);
  await until(() => topButton(page).isVisible());
  await topButton(page).click();
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(await page.locator("#coBackToTopHost").getAttribute("data-scroll"), "auto");
  await page.close();
});

// New Quizzes and other tools run in a tool frame whose host we often cannot
// read, so the button stays out of the way on any page that holds one.
test("back to top stays hidden on a page with a tool frame", async () => {
  await setSettings(env.sw, {});
  const { page, errors } = await openPage(env, base + PAGE);
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await page.evaluate(() => {
    const f = document.createElement("iframe");
    f.id = "tool_content";
    f.className = "tool_launch";
    document.getElementById("content").appendChild(f);
  });
  // Since Stage 6 a course page with a tool frame is suspended like a quiz,
  // so the button is never even added.
  assert.equal(await until(() => page.evaluate(() => document.documentElement.dataset.coState === "neverTouch")), true);
  await scrollTo(page, 1500);
  await sleep(1500);
  assert.equal(await page.locator("#coBackToTopHost").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("back to top is not added when switched off, and goes away when switched off", async () => {
  await setSettings(env.sw, { layout: { backToTop: false } });
  const off = await openPage(env, base + PAGE);
  await until(() => off.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await scrollTo(off.page, 1500);
  await sleep(1200);
  assert.equal(await off.page.locator("#coBackToTopHost").count(), 0);
  await off.page.close();
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + PAGE);
  await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on"));
  await scrollTo(page, 1500);
  await until(() => page.locator("#coBackToTopHost").count(), 6000);
  await setSettings(env.sw, { layout: { backToTop: false } });
  assert.equal(await waitFor(() => page.locator("#coBackToTopHost").count(), 0), 0);
  await page.close();
});

// Playwright's page.clock only changes the page's own world, not the
// isolated world content scripts run in, so the mock planner's times are
// set 30 seconds ahead of real time instead. Countdowns round down, so
// they read exactly as long as the page renders within those 30 seconds.
test("next due shows the nearest items with countdowns", async () => {
  const now = Date.now() + 30000;
  await servers.setState({ plannerFixture: "plannerNext", nowMs: now });
  const due = item({ cols: 3, rows: 3, type: "nextDue", config: { showFeeds: false } });
  await setSettings(env.sw, { widgets: { items: [due] }, layout: { backToTop: false } });
  const { page, errors } = await openPage(env, base + "/");
  const box = page.locator("[data-id='" + due.id + "']");
  await until(() => box.locator(".dueRow").count(), 6000);
  const rows = async () => box.locator(".dueRow").evaluateAll((els) => els.map((e) => ({
    title: e.querySelector(".dueTitle").textContent,
    left: e.querySelector(".dueLeft").textContent,
    cls: e.className,
  })));
  const r = await rows();
  assert.deepEqual(r.map((x) => x.title), ["Late worksheet", "Quick quiz <b>prep</b>", "Lab write up"]);
  assert.deepEqual(r.map((x) => x.left), ["Overdue", "45m", "3h 10m"]);
  assert.match(r[0].cls, /urgency-overdue/);
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("b").length), 0);

  const s = await getLocal(env.sw, "settings");
  s.widgets.items[0].config.items = 4;
  await env.sw.evaluate((v) => chrome.storage.local.set({ settings: v }), s);
  assert.equal(await waitFor(async () => (await rows()).length, 4), 4);
  assert.equal((await rows())[3].left, "2d 4h");
  assert.deepEqual(errors, []);
  await page.close();
});

test("next due shows the same error and retry as the to do widget", async () => {
  await servers.setState({ loginPage: true, plannerFixture: "plannerNext" });
  const due = item({ cols: 3, rows: 3, type: "nextDue" });
  await setSettings(env.sw, { widgets: { items: [due] } });
  const { page } = await openPage(env, base + "/");
  const box = page.locator("[data-id='" + due.id + "']");
  assert.ok(await until(() => box.getByText("Sign in to Canvas to see your tasks").count(), 6000));
  await servers.setState({ plannerFixture: "plannerNext" });
  await box.getByRole("button", { name: "Try again" }).click();
  assert.ok(await until(() => box.locator(".dueRow").count(), 6000));
  await page.close();
});

const BOOKMARKS = [
  { id: "abcd1234", title: "Library", url: "https://library.example.edu/" },
  { id: "abcd1235", title: "Grades", url: "/grades" },
];

test("quick links lists the settings bookmarks as links", async () => {
  const links = item({ cols: 2, rows: 2, type: "bookmarks" });
  await setSettings(env.sw, { widgets: { items: [links] }, bookmarks: BOOKMARKS });
  const { page, errors } = await openPage(env, base + "/");
  const box = page.locator("[data-id='" + links.id + "']");
  await until(() => box.locator("a.quickLink").count());
  const got = await box.locator("a.quickLink").evaluateAll((els) => els.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")]));
  assert.deepEqual(got, [["Library", "https://library.example.edu/", null], ["Grades", "/grades", null]]);
  assert.equal(await box.locator(".addLink").isVisible(), false);
  await page.locator("[data-co=edit]").click();
  assert.equal(await box.locator(".addLink").isVisible(), true);
  await box.getByLabel("Link title").fill("Bad");
  await box.getByLabel("Link address").fill("javascript:alert(1)");
  await box.getByRole("button", { name: "Add link" }).click();
  assert.match(await box.locator(".linkNote").textContent(), /https/);
  await box.getByLabel("Link title").fill("Modules");
  await box.getByLabel("Link address").fill("/courses/101/modules");
  await box.getByRole("button", { name: "Add link" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).bookmarks.length, 3), 3);
  assert.equal((await getLocal(env.sw, "settings")).bookmarks[2].url, "/courses/101/modules");
  assert.equal(await waitFor(() => box.locator("a.quickLink").count(), 3), 3);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the options Bookmarks section adds, rejects javascript links, renames, reorders and deletes", async () => {
  await setSettings(env.sw, { bookmarks: BOOKMARKS });
  const opts = await env.ctx.newPage();
  opts.on("dialog", (d) => d.accept());
  await opts.goto("chrome-extension://" + env.extId + "/options/options.html");
  await opts.locator("#bookmarkTitle").fill("Evil");
  await opts.locator("#bookmarkUrl").fill("javascript:alert(1)");
  await opts.getByRole("button", { name: "Add bookmark" }).click();
  assert.match(await opts.locator("#bookmarkStatus").textContent(), /https/);
  assert.equal((await getLocal(env.sw, "settings")).bookmarks.length, 2);

  await opts.locator("#bookmarkTitle").fill("Calendar");
  await opts.locator("#bookmarkUrl").fill("/calendar");
  await opts.getByRole("button", { name: "Add bookmark" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).bookmarks.length, 3), 3);

  await opts.getByRole("button", { name: "Move Calendar up" }).click();
  const order = async () => (await getLocal(env.sw, "settings")).bookmarks.map((b) => b.title).join(",");
  assert.equal(await waitFor(order, "Library,Calendar,Grades"), "Library,Calendar,Grades");
  await opts.getByRole("button", { name: "Move Library down" }).click();
  assert.equal(await waitFor(order, "Calendar,Library,Grades"), "Calendar,Library,Grades");

  const title = opts.getByRole("textbox", { name: "Title of Grades" });
  await title.fill("My grades");
  await title.dispatchEvent("change");
  assert.equal(await waitFor(order, "Calendar,Library,My grades"), "Calendar,Library,My grades");
  await opts.getByRole("button", { name: "Delete Library" }).click();
  assert.equal(await waitFor(order, "Calendar,My grades"), "Calendar,My grades");

  await opts.reload();
  assert.deepEqual(await opts.locator("#bookmarkList input[type=text]").evaluateAll((els) => els.map((e) => e.value)), ["Calendar", "My grades"]);
  await opts.getByRole("button", { name: "Reset bookmarks" }).click();
  assert.equal(await waitFor(order, ""), "");
  await opts.close();
});
