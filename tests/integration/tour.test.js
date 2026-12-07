"use strict";
// The whole product tour from the Stage 7B plan, Task 5. A fresh profile
// walks every feature the way a student would, mostly through the real
// settings page, the dock and the shortcuts. After every step no page has
// thrown and no world of any page (Easel's own content script world
// included) has logged an error. At the end a master reset must leave the
// dashboard looking like a fresh install, and the load time with
// everything on is compared, loosely, with the same page without Easel.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, getLocal, setLocal, getBg, waitFor } = require("../helpers/harness.js");
const { openPage, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;
const FEED_TOKEN = "private-0011223344556677";

test.before(async () => {
  servers = await startServers();
  base = "http://127.0.0.1:" + servers.httpPort;
});

test.after(async () => {
  if (env) await env.close();
  servers.close();
});

// Every console message and uncaught error, from every world of a page.
async function watch(page, log, label) {
  page.on("pageerror", (e) => log.push(label + " pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") log.push(label + " console: " + m.text()); });
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Runtime.exceptionThrown", (e) => log.push(label + " exception: " + ((e.exceptionDetails.exception && e.exceptionDetails.exception.description) || e.exceptionDetails.text)));
  cdp.on("Runtime.consoleAPICalled", (e) => {
    if (e.type === "error") log.push(label + " world error: " + e.args.map((a) => String(a.value === undefined ? a.description : a.value)).join(" "));
  });
  await cdp.send("Runtime.enable");
}

// Every element's look, for the properties Easel could change.
const PROPS = ["color", "backgroundColor", "backgroundImage", "display", "visibility", "position", "width", "height",
  "marginLeft", "marginTop", "paddingLeft", "fontFamily", "fontSize", "filter", "outlineStyle", "opacity", "colorScheme"];
function snapshot(page) {
  return page.evaluate((props) => [...document.querySelectorAll("*")].map((el) => {
    const cs = getComputedStyle(el);
    return el.tagName + (el.id ? "#" + el.id : "") + " " + props.map((p) => cs[p]).join("|");
  }), PROPS);
}

async function loadTime(ctx, url) {
  const times = [];
  for (let i = 0; i < 5; i++) {
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: "load" });
    times.push(await p.evaluate(() => performance.getEntriesByType("navigation")[0].loadEventEnd));
    await p.close();
  }
  times.sort((a, b) => a - b);
  return times[2];
}

function pngOf(page) {
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 48;
    const g = c.getContext("2d");
    g.fillStyle = "#336699";
    g.fillRect(0, 0, 64, 48);
    return c.toDataURL("image/png").split(",")[1];
  }).then((b64) => Buffer.from(b64, "base64"));
}

// The theme's page colour. The background picture makes the body itself
// see through, so the colour is read from the variable the theme sets.
function themeBg(page) {
  return page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--co-bg").trim().toLowerCase());
}
const MIDNIGHT = "#0d1b2a";

function hhmm(d) {
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

test("the whole product tour: every feature, no error after any step, and a reset leaves a fresh install", { timeout: 600000 }, async () => {
  // A fresh install first, to know what an untouched dashboard looks like.
  const fresh = await launch();
  const freshPage = await fresh.ctx.newPage();
  await freshPage.setViewportSize({ width: 1280, height: 800 });
  await freshPage.goto(base + "/");
  await freshPage.waitForFunction(() => document.documentElement.dataset.coState === "on");
  await sleep(1200);
  const untouched = await snapshot(freshPage);
  await fresh.close();

  // The grade fixture has weighted courses for the GPA and What if steps.
  await servers.setState({ coursesFixture: "gradeCourses" });
  env = await launch();
  const problems = [];
  const step = async (name) => {
    await sleep(400);
    assert.deepEqual(problems, [], "after: " + name);
  };

  // 1. The dashboard on a fresh profile.
  const { page } = await openPage(env, base + "/");
  await watch(page, problems, "canvas");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  await page.locator("[data-co=dock]").waitFor();
  await step("load the dashboard");

  // 2. The starter set, then edit and move one widget with the keyboard.
  const dock = (co) => page.locator("[data-co=dock] [data-co=" + co + "]");
  await dock("starter").click();
  assert.equal(await until(async () => (await page.locator("[data-co=widget]").count()) === 4), true);
  await dock("edit").click();
  const clock = page.locator("[data-co=widget][data-type=clock]");
  const before = await clock.boundingBox();
  await clock.locator("[data-co=handle]").focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  assert.ok(await until(async () => (await clock.boundingBox()).x > before.x), "the clock moved");
  await clock.locator("[data-co=gear]").click();
  await clock.locator(".form").waitFor();
  await clock.locator(".form button.btn").click();
  await step("add the starter set, move and edit a widget");

  // 3. The settings page: a Google font through the mock font host.
  await setLocal(env.sw, { testFontOrigin: base });
  const options = await env.ctx.newPage();
  await watch(options, problems, "options");
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#stockThemes li").first().waitFor();
  await options.locator("#googleFont").fill("Mock Sans");
  await options.getByRole("button", { name: "Download and use" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.font.family, "Mock Sans", 6000), "Mock Sans");
  assert.match(await waitFor(() => page.evaluate(() => getComputedStyle(document.querySelector("#content")).fontFamily), "x", 3000), /Mock Sans/);
  await step("download a Google font");

  // 4. A stock theme.
  await options.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await waitFor(() => getBg(page), "rgb(13, 27, 42)", 3000), "rgb(13, 27, 42)");
  await step("use a stock theme");

  // 5. Dark mode on a schedule that covers now.
  const now = new Date();
  await options.locator("#appearanceMode").selectOption("schedule");
  await options.locator("#scheduleKind").selectOption("hours");
  await options.locator("#scheduleFrom").fill(hhmm(new Date(now.getTime() - 3600000)));
  await options.locator("#scheduleTo").fill(hhmm(new Date(now.getTime() + 3600000)));
  await options.locator("#scheduleTo").dispatchEvent("change");
  assert.equal(await waitFor(() => page.evaluate(() => document.documentElement.getAttribute("data-co-dark")), "1", 4000), "1");
  await step("dark mode on a schedule");

  // 6. A gradient and 7. a background picture.
  await options.locator("#gradEnabled").check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.gradient.enabled, true, 3000), true);
  await options.locator("#bgFile").setInputFiles({ name: "sky.png", mimeType: "image/png", buffer: await pngOf(options) });
  // An upload switches the picture on by itself.
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.background.enabled, true, 6000), true);
  assert.equal(await until(() => page.evaluate(() => Boolean(document.getElementById("coBackdropHost"))), 6000), true);
  await step("a gradient and a background picture");

  // 7b. Course colours on a course page.
  await options.locator("#courseAccent").check();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.courseAccent, true, 3000), true);
  const accentPage = await env.ctx.newPage();
  await watch(accentPage, problems, "course colours");
  await accentPage.goto(base + "/courses/101?fixture=coursePage");
  assert.equal(await until(() => accentPage.evaluate(() => document.querySelectorAll('style[data-co="courseAccent"]').length === 1), 6000), true);
  await accentPage.close();
  await page.bringToFront();
  await step("course colours on a course page");

  // 8. A calendar feed, seen in a new Agenda widget.
  if (servers.httpsPort) {
    await options.locator("#feedName").fill("Biology class");
    await options.locator("#feedUrl").fill("https://feeds.myschool.test:" + servers.httpsPort + "/calendar/ical/class/" + FEED_TOKEN + "/feed.ics");
    await options.getByRole("button", { name: "Add feed" }).click();
    assert.equal(await waitFor(async () => /events? found/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  }
  await page.bringToFront();
  const addWidget = async (label) => {
    await dock("add").click();
    await page.locator("[data-co=palette] button", { hasText: label }).first().click();
  };
  await addWidget("Agenda");
  if (servers.httpsPort) {
    assert.ok(await until(async () => /Field trip/.test(await page.locator("[data-co=widget][data-type=agenda]").textContent()), 8000), "feed rows show");
  }
  await step("add a feed and see it in the agenda");

  // 9. GPA and What if with the mock courses.
  await addWidget("GPA");
  await addWidget("What if");
  const gpa = page.locator("[data-co=widget][data-type=gpa]");
  assert.ok(await until(async () => /Algebra/.test(await gpa.textContent()), 6000), "GPA rows show");
  const whatIf = page.locator("[data-co=widget][data-type=whatIf]");
  await until(async () => (await whatIf.locator("select.courseSelect option").count()) > 1, 6000);
  await whatIf.locator("select.courseSelect").selectOption("201");
  assert.ok(await until(() => whatIf.locator("input.score").count(), 6000), "What if loads a course");
  await dock("edit").click();
  await step("GPA and What if");

  // 10. Search, 11. focus mode and privacy mode by shortcut.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+KeyK");
  await page.locator("#coSearchHost input").waitFor();
  await page.locator("#coSearchHost input").fill("gra");
  await until(() => page.locator("#coSearchHost [role=option]").count());
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+KeyF");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).layout.focusMode, true, 3000), true);
  await page.keyboard.press("Alt+KeyP");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).privacy.enabled, true, 3000), true);
  await page.locator("#coFocusExitHost button").click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).layout.focusMode, false, 3000), false);
  await step("search, focus mode and privacy mode");

  // 12. A custom CSS snippet.
  await options.bringToFront();
  await options.locator("#customCssEnabled").check();
  await options.locator("#newCssSnippet").click();
  await options.locator("#cssList textarea").fill("#content{outline:3px solid rgb(1, 2, 3)}");
  await options.locator("#cssList input[type=text]").fill("Outline");
  await options.getByRole("button", { name: "Save New snippet" }).click();
  assert.equal(await waitFor(() => page.evaluate(() => getComputedStyle(document.querySelector("#content")).outlineColor), "rgb(1, 2, 3)", 4000), "rgb(1, 2, 3)");
  await step("a custom CSS snippet");

  // 13. Two profiles, and a switch between them.
  const saveProfile = async (name) => {
    await options.locator("#profileName").fill(name);
    await options.locator("#saveProfile").click();
    await waitFor(async () => (await options.locator("#profileList li.profile").filter({ hasText: name }).count()) > 0, true, 3000);
  };
  await saveProfile("Tour");
  await options.getByRole("button", { name: "Use Paper" }).click().catch(async () => {
    await options.locator("#stockThemes button").nth(1).click();
  });
  const otherBg = await waitFor(async () => { const b = await themeBg(page); return b === MIDNIGHT || !b ? null : b; }, "never", 3000);
  assert.notEqual(otherBg, null);
  await saveProfile("Second");
  await options.getByRole("button", { name: "Switch to Tour" }).click();
  assert.equal(await waitFor(() => themeBg(page), MIDNIGHT, 3000), MIDNIGHT);
  await step("save and switch profiles");

  // 14. One course gets the second profile.
  const secondId = await options.evaluate(async () => {
    const all = (await chrome.storage.local.get("profiles")).profiles;
    return Object.keys(all).find((id) => all[id].name === "Second");
  });
  await options.locator("#courseMapId").fill("101");
  await options.locator("#courseMapProfile").selectOption(secondId);
  await options.locator("#addCourseMap").click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).profile.courseMap["101"], secondId, 3000), secondId);
  const course = await env.ctx.newPage();
  await watch(course, problems, "course");
  await course.goto(base + "/courses/101?fixture=canvasLayout");
  assert.equal(await waitFor(() => themeBg(course), otherBg, 4000), otherBg);
  await course.close();
  await step("map a course to a profile");

  // Load time with everything on against the same page with no Easel at
  // all (localhost is the same server, where no Easel script runs).
  const withEasel = await loadTime(env.ctx, base + "/");
  const without = await loadTime(env.ctx, "http://localhost:" + servers.httpPort + "/");
  console.log("load event: " + Math.round(withEasel) + " ms with everything on, " + Math.round(without) + " ms without Easel");
  assert.ok(withEasel - without < 1500, "Easel added " + Math.round(withEasel - without) + " ms to the load event");
  await step("measure the load time");

  // 15. Master reset, then the dashboard is a fresh install again.
  await options.bringToFront();
  options.on("dialog", (d) => d.accept().catch(() => {}));
  await options.locator("#masterResetWord").fill("RESET");
  await options.locator("#masterReset").click();
  assert.equal(await waitFor(async () => /new install/.test(await options.locator("#masterStatus").textContent()), true, 6000), true);
  await step("master reset");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  await sleep(1500);
  const after = await snapshot(page);
  assert.equal(after.length, untouched.length, "the reset page has a different number of elements");
  assert.deepEqual(after.filter((line, i) => line !== untouched[i]), [], "the reset page looks different from a fresh install");
  await step("the page matches a fresh install");
  await options.close();
  await page.close();
});
