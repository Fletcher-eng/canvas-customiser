"use strict";
// Stage 5 layout switches on a page shaped like Canvas. The fixture's own
// layout CSS is a stand in, so these prove the rules reach their targets,
// not that Canvas itself looks right.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { openPage, until } = require("../helpers/widgets.js");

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
});

const PAGE = "/courses/101?fixture=canvasLayout";

function style(page, sel, prop) {
  return page.evaluate(([s, p]) => {
    const el = document.querySelector(s);
    return el ? getComputedStyle(el)[p] : null;
  }, [sel, prop]);
}

function rect(page, sel) {
  return page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { left: r.left, width: r.width, right: r.right };
  }, sel);
}

function layoutAttr(page) {
  return page.evaluate(() => document.documentElement.getAttribute("data-co-layout"));
}

function exitButton(page) {
  return page.locator("#coFocusExitHost").locator("[data-co=focusExit]");
}

async function open(layout, path = PAGE) {
  await setSettings(env.sw, { layout: { backToTop: false, ...layout } });
  const opened = await openPage(env, base + path);
  await until(() => opened.page.evaluate(() => document.documentElement.dataset.coState === "on"));
  return opened;
}

test("hideLogo hides the school logo and nothing else", async () => {
  const { page, errors } = await open({ hideLogo: true });
  assert.equal(await waitFor(() => style(page, ".ic-app-header__logomark-container", "display"), "none"), "none");
  assert.equal(await style(page, "#menu", "display"), "block");
  assert.equal(await layoutAttr(page), "hideLogo");
  assert.deepEqual(errors, []);
  await page.close();
});

test("hideHelp, hideBreadcrumbs and hideRightSide hide their parts", async () => {
  const { page, errors } = await open({ hideHelp: true, hideBreadcrumbs: true, hideRightSide: true });
  assert.equal(await waitFor(() => style(page, "#breadcrumbs", "display"), "none"), "none");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("global_nav_help_link").closest("li")).display), "none");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("global_nav_courses_link").closest("li")).display), "list-item");
  assert.equal(await style(page, "#right-side-wrapper", "display"), "none");
  assert.equal(await layoutAttr(page), "hideHelp hideRightSide hideBreadcrumbs");
  assert.deepEqual(errors, []);
  await page.close();
});

test("minimalNav hides the labels and narrows the nav", async () => {
  const { page, errors } = await open({ minimalNav: true });
  assert.equal(await waitFor(() => style(page, "#header", "width"), "56px"), "56px");
  assert.equal(await style(page, "#menu .menu-item__text", "display"), "none");
  assert.equal(await style(page, "#wrapper", "margin-left"), "56px");
  assert.deepEqual(errors, []);
  await page.close();
});

test("compact reduces content padding, cell padding and line height", async () => {
  const before = await open({});
  const pad = await style(before.page, "#content", "paddingTop");
  assert.equal(pad, "24px");
  await before.page.close();
  const { page, errors } = await open({ compact: true });
  assert.equal(await waitFor(() => style(page, "#content", "paddingTop"), "12px"), "12px");
  assert.equal(await style(page, "#gradeCell", "paddingLeft"), "8px");
  const lh = await page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById("content"));
    return parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
  });
  assert.ok(Math.abs(lh - 1.35) < 0.01, String(lh));
  assert.deepEqual(errors, []);
  await page.close();
});

// Review Part 2 M4: Escape while typing belongs to the text box.
test("Escape in a text box Canvas does not handle keeps focus mode on", async () => {
  const { page, errors } = await open({ focusMode: true });
  assert.equal(await waitFor(() => style(page, "#header", "display"), "none"), "none");
  await page.evaluate(() => {
    const i = document.createElement("input");
    i.id = "filterBox";
    document.getElementById("content").prepend(i);
    i.focus();
  });
  await page.keyboard.type("bio");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.equal((await getLocal(env.sw, "settings")).layout.focusMode, true);
  assert.equal(await style(page, "#header", "display"), "none");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Escape");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).layout.focusMode, false), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("focus mode hides the menus, centres the content and Escape brings everything back", async () => {
  const { page, errors } = await open({ focusMode: true });
  for (const sel of ["#header", "#left-side", "#right-side-wrapper", "#breadcrumbs"]) {
    assert.equal(await waitFor(() => style(page, sel, "display"), "none"), "none", sel);
  }
  const box = await rect(page, "#content");
  assert.ok(box.width <= 900, String(box.width));
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  assert.ok(Math.abs(box.left - (vw - box.right)) <= 2, JSON.stringify(box));
  assert.equal(await style(page, "#content", "paddingLeft"), "24px");
  const exit = exitButton(page);
  assert.equal(await exit.isVisible(), true);
  assert.equal(await exit.textContent(), "Exit focus mode");
  const inView = await exit.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return r.top >= 0 && r.right <= innerWidth && r.width > 0;
  });
  assert.equal(inView, true);

  await page.keyboard.press("Escape");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).layout.focusMode, false), false);
  assert.equal(await waitFor(() => style(page, "#header", "display"), "block"), "block");
  assert.equal(await style(page, "#left-side", "display"), "block");
  assert.equal(await waitFor(() => exit.count(), 0), 0);
  assert.equal(await layoutAttr(page), null);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the Exit focus mode button works with the keyboard and the mouse", async () => {
  const { page, errors } = await open({ focusMode: true });
  const exit = exitButton(page);
  await until(() => exit.isVisible());
  await exit.focus();
  assert.equal(await exit.evaluate((b) => b.getRootNode().activeElement === b), true);
  await exit.click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).layout.focusMode, false), false);
  assert.equal(await waitFor(() => style(page, "#header", "display"), "block"), "block");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the popup switches focus mode and compact mode on a normal looking page", async () => {
  const { page, errors } = await open({});
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("switch", { name: "Focus mode" }).check();
  assert.equal(await waitFor(() => style(page, "#header", "display"), "none"), "none");
  await popup.getByRole("switch", { name: "Compact mode" }).check();
  assert.equal(await waitFor(() => style(page, "#content", "paddingTop"), "12px"), "12px");
  await popup.getByRole("switch", { name: "Focus mode" }).uncheck();
  assert.equal(await waitFor(() => style(page, "#header", "display"), "block"), "block");
  await popup.getByRole("switch", { name: "Compact mode" }).uncheck();
  assert.equal(await waitFor(() => style(page, "#content", "paddingTop"), "24px"), "24px");
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.layout.focusMode, false);
  assert.equal(s.layout.compact, false);
  await popup.close();
  assert.deepEqual(errors, []);
  await page.close();
});

test("the options Layout section switches a flag live", async () => {
  const { page } = await open({});
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.getByRole("switch", { name: "Hide the school logo" }).check();
  assert.equal(await waitFor(() => style(page, ".ic-app-header__logomark-container", "display"), "none"), "none");
  await options.getByRole("button", { name: "Reset layout" }).click();
  assert.equal(await waitFor(() => style(page, ".ic-app-header__logomark-container", "display"), "block"), "block");
  assert.equal(await options.getByRole("switch", { name: "Hide the school logo" }).isChecked(), false);
  await options.close();
  await page.close();
});

const ALL = { minimalNav: true, hideLogo: true, hideHelp: true, hideRightSide: true, hideBreadcrumbs: true, focusMode: true, compact: true };

test("no layout flag changes anything on a quiz taking page", async () => {
  const { page, errors } = await open(ALL, "/courses/1/quizzes/2/take?fixture=canvasLayout");
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.coState || null), null);
  assert.equal(await style(page, "#header", "display"), "block");
  assert.equal(await style(page, "#content", "paddingTop"), "24px");
  assert.equal(await layoutAttr(page), null);
  assert.equal(await exitButton(page).count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("moving to a quiz in page takes every layout rule and the exit button away", async () => {
  const { page, errors } = await open(ALL);
  assert.equal(await waitFor(() => style(page, "#header", "display"), "none"), "none");
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  assert.equal(await waitFor(() => style(page, "#header", "display"), "block", 2500), "block");
  assert.equal(await style(page, "#content", "paddingTop"), "24px");
  assert.equal(await layoutAttr(page), null);
  assert.equal(await waitFor(() => exitButton(page).count(), 0), 0);
  await page.evaluate(() => history.pushState({}, "", "/courses/101"));
  assert.equal(await waitFor(() => style(page, "#header", "display"), "none", 2500), "none");
  assert.equal(await exitButton(page).count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});
