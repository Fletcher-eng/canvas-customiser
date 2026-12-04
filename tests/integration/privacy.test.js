"use strict";
// Privacy mode: names and grades on the page and inside the widget shadow
// root are blurred for screenshots, and only those.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, until } = require("../helpers/widgets.js");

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

function filterOf(page, sel) {
  return page.evaluate((s) => getComputedStyle(document.querySelector(s)).filter, sel);
}

function shadowFilter(page, sel) {
  return page.evaluate((s) => {
    const host = document.getElementById("coWidgetsHost");
    const el = host && host.shadowRoot.querySelector(s);
    return el ? getComputedStyle(el).filter : null;
  }, sel);
}

async function open(privacy, extra = {}, path = PAGE) {
  await setSettings(env.sw, { privacy: { ...privacy }, layout: { backToTop: false }, ...extra });
  const opened = await openPage(env, base + path);
  await until(() => opened.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  return opened;
}

test("names and grades on the page are blurred while privacy is on", async () => {
  const { page, errors } = await open({ enabled: true });
  assert.equal(await waitFor(() => filterOf(page, "#teacherName"), "blur(6px)"), "blur(6px)");
  assert.equal(await filterOf(page, "#avatar"), "blur(6px)");
  assert.equal(await filterOf(page, "#gradeCell"), "blur(6px)");
  assert.equal(await filterOf(page, ".score_holder"), "blur(6px)");
  // Not everything: the course title and the menu text stay sharp.
  assert.equal(await filterOf(page, "h1"), "none");
  assert.equal(await filterOf(page, "#global_nav_courses_link"), "none");
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-co-privacy")), "1");
  assert.deepEqual(errors, []);
  await page.close();
});

test("each group follows its own switch and blurAmount sets the radius", async () => {
  const names = await open({ enabled: true, blurGrades: false, blurAmount: 10 });
  assert.equal(await waitFor(() => filterOf(names.page, "#teacherName"), "blur(10px)"), "blur(10px)");
  assert.equal(await filterOf(names.page, "#gradeCell"), "none");
  await names.page.close();
  const grades = await open({ enabled: true, blurNames: false });
  assert.equal(await waitFor(() => filterOf(grades.page, "#gradeCell"), "blur(6px)"), "blur(6px)");
  assert.equal(await filterOf(grades.page, "#teacherName"), "none");
  await grades.page.close();
});

test("widget grades are blurred inside the shadow root, course names are not, and off removes every blur", async () => {
  await servers.setState({ coursesFixture: "gradeCourses" });
  const cards = item({ cols: 5, rows: 5, type: "courseCards", config: { columns: 1 } });
  const gpa = item({ col: 6, cols: 4, rows: 4, type: "gpa" });
  const { page, errors } = await open({ enabled: true }, { widgets: { items: [cards, gpa] } }, "/");
  await until(() => page.locator("[data-id='" + gpa.id + "'] .gpaValue").count());
  await until(() => page.locator("[data-id='" + cards.id + "'] .badge").count());
  assert.equal(await waitFor(() => shadowFilter(page, "[data-id='" + cards.id + "'] .badge"), "blur(6px)"), "blur(6px)");
  assert.equal(await shadowFilter(page, "[data-id='" + gpa.id + "'] .gpaValue"), "blur(6px)");
  assert.equal(await shadowFilter(page, "[data-id='" + gpa.id + "'] .gPct"), "blur(6px)");
  assert.equal(await shadowFilter(page, "[data-id='" + cards.id + "'] .cardName"), "none");
  assert.equal(await shadowFilter(page, "[data-id='" + gpa.id + "'] .gName"), "none");
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").getAttribute("data-privacy")), "1");
  assert.equal(await page.locator("[data-co=privacyNote]").textContent(), "Privacy mode on");
  assert.equal(await page.locator("[data-co=privacyNote]").isVisible(), true);

  const s = await getLocal(env.sw, "settings");
  s.privacy.enabled = false;
  await env.sw.evaluate((v) => chrome.storage.local.set({ settings: v }), s);
  assert.equal(await waitFor(() => shadowFilter(page, "[data-id='" + cards.id + "'] .badge"), "none"), "none");
  assert.equal(await shadowFilter(page, "[data-id='" + gpa.id + "'] .gpaValue"), "none");
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").hasAttribute("data-privacy")), false);
  assert.equal(await page.locator("[data-co=privacyNote]").isVisible(), false);
  const blurred = await page.evaluate(() => {
    const all = [...document.querySelectorAll("*"), ...document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("*")];
    return all.filter((e) => getComputedStyle(e).filter.includes("blur")).length;
  });
  assert.equal(blurred, 0);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-co-privacy")), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the dock Privacy mode button turns it on and off", async () => {
  const clock = item();
  const { page, errors } = await open({}, { widgets: { items: [clock] } }, "/");
  const button = page.locator("[data-co=privacy]");
  await until(() => button.isVisible());
  assert.equal(await button.getAttribute("aria-pressed"), "false");
  await button.click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).privacy.enabled, true), true);
  assert.equal(await waitFor(() => button.getAttribute("aria-pressed"), "true"), "true");
  assert.equal(await waitFor(() => page.locator("[data-co=privacyNote]").isVisible(), true), true);
  await button.click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).privacy.enabled, false), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the popup privacy switch works", async () => {
  const { page } = await open({});
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("switch", { name: "Privacy mode" }).check();
  assert.equal(await waitFor(() => filterOf(page, "#teacherName"), "blur(6px)"), "blur(6px)");
  await popup.getByRole("switch", { name: "Privacy mode" }).uncheck();
  assert.equal(await waitFor(() => filterOf(page, "#teacherName"), "none"), "none");
  await popup.close();
  await page.close();
});

// Review part 2 I4: the switch said on while safe mode made it do nothing.
test("the popup says when privacy mode is paused by safe mode or by Easel being off", async () => {
  await setSettings(env.sw, { privacy: { enabled: true } });
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  const help = popup.locator("#privacyHelp");
  assert.equal(await waitFor(() => help.textContent(), "Blurs names and grades for screenshots."), "Blurs names and grades for screenshots.");
  await popup.getByRole("switch", { name: "Safe mode" }).check();
  const paused = "Privacy mode is on but paused by safe mode, so nothing is blurred.";
  assert.equal(await waitFor(() => help.textContent(), paused), paused);
  assert.equal(await popup.getByRole("switch", { name: "Privacy mode" }).isChecked(), true);
  await popup.getByRole("switch", { name: "Safe mode" }).uncheck();
  assert.equal(await waitFor(() => help.textContent(), "Blurs names and grades for screenshots."), "Blurs names and grades for screenshots.");
  await setSettings(env.sw, { enabled: false, privacy: { enabled: true } });
  const off = "Privacy mode is on but paused because Easel is switched off, so nothing is blurred.";
  assert.equal(await waitFor(() => help.textContent(), off), off);
  await popup.close();
});

test("the options Privacy section sets the switches and says what is not covered", async () => {
  const { page } = await open({});
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.getByRole("switch", { name: "Privacy mode", exact: true }).check();
  assert.equal(await waitFor(() => filterOf(page, "#teacherName"), "blur(6px)"), "blur(6px)");
  await options.getByRole("switch", { name: "Blur people and pictures" }).uncheck();
  assert.equal(await waitFor(() => filterOf(page, "#teacherName"), "none"), "none");
  await options.locator("#privacyBlur").fill("12");
  await options.locator("#privacyBlur").dispatchEvent("change");
  assert.equal(await waitFor(() => filterOf(page, "#gradeCell"), "blur(12px)"), "blur(12px)");
  assert.match(await options.locator("#privacySection").textContent(), /not blurred/);
  await options.getByRole("button", { name: "Reset privacy" }).click();
  assert.equal(await waitFor(() => filterOf(page, "#gradeCell"), "none"), "none");
  await options.close();
  await page.close();
});
