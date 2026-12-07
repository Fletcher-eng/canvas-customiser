"use strict";
// Stage 14: a course page takes that course's colour for links and the
// accent, the colour its dot has in the widgets. Off by default; the
// school's menu and logo never change.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/darkPresets.js", "core/gradient.js",
  "core/keys.js", "config/schema.js", "core/themes.js", "widgets/util.js", "look/background.js", "look/courseAccent.js"]);
const A = CO.look.courseAccent;
const toRgb = (hex) => {
  const c = CO.colour.parseToRgba(hex);
  return "rgb(" + c.r + ", " + c.g + ", " + c.b + ")";
};
const toHex = (rgb) => CO.colour.normalise(rgb);
const BIOLOGY = A.readable("#e03e2d", "#ffffff");
const HISTORY = A.readable("#127a1b", "#ffffff");
const SCHOOL = "rgb(139, 26, 26)";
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
  // The API client keeps answers in session storage; each test starts fresh.
  await env.sw.evaluate(() => chrome.storage.session.clear());
  await servers.setState({});
});

function look(page) {
  return page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const cs = (sel) => getComputedStyle(q(sel));
    return {
      tags: document.querySelectorAll('style[data-co="courseAccent"]').length,
      link: q("#link") ? cs("#link").color : null,
      crumb: q("#crumb") ? cs("#crumb").color : null,
      button: q("#primary") ? cs("#primary").backgroundColor : null,
      buttonText: q("#primary") ? cs("#primary").color : null,
      nav: q("#header") ? cs("#header").backgroundColor : null,
      logo: q(".ic-app-header__logomark-container") ? cs(".ic-app-header__logomark-container").backgroundColor : null,
      navText: q("#navText") ? cs("#navText").color : null,
      badge: q("#badge") ? cs("#badge").backgroundColor : null,
      navAccent: q("#header") ? cs("#header").getPropertyValue("--co-accent").trim() : null,
    };
  });
}

async function open(path) {
  const page = await env.ctx.newPage();
  await page.goto(base + path);
  await waitFor(() => page.evaluate(() => document.documentElement.dataset.coState), "on");
  return page;
}

const tags = (page) => page.evaluate(() => document.querySelectorAll('style[data-co="courseAccent"]').length);

test("off by default: a course page looks exactly as before", async () => {
  await setSettings(env.sw, {});
  assert.equal((await getLocal(env.sw, "settings")).appearance.courseAccent, false);
  const page = await open("/courses/101?fixture=coursePage");
  await page.waitForTimeout(800);
  const l = await look(page);
  assert.equal(l.tags, 0);
  assert.equal(l.link, "rgb(3, 116, 181)");
  assert.equal(l.button, SCHOOL);
  const log = await servers.log();
  assert.ok(!log.requests.some((r) => r.path.endsWith("/colors")), "no colours call while it is off");
  await page.close();
});

test("a course page takes its own colour for links, and the menu, logo and buttons stay the school's", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  assert.equal(await waitFor(() => tags(page), 1, 4000), 1);
  const l = await look(page);
  assert.equal(l.link, toRgb(BIOLOGY[0]));
  assert.equal(l.crumb, toRgb(BIOLOGY[0]));
  assert.ok(CO.colour.contrast(toHex(l.link), "#ffffff") >= 4.5);
  // Keep my school's colours is on by default, so buttons stay the school's.
  assert.equal(l.button, SCHOOL);
  assert.equal(l.nav, SCHOOL);
  assert.equal(l.logo, "rgb(90, 15, 15)");
  assert.equal(l.navText, "rgb(255, 255, 255)");
  assert.equal(l.badge, "rgb(11, 135, 75)");
  // Only the read only colours call, plus the client's usual who is signed in.
  const log = await servers.log();
  for (const r of log.requests) {
    assert.equal(r.method, "GET");
    assert.ok(["/api/v1/users/self/colors", "/api/v1/users/self"].includes(r.path), r.path);
  }
  assert.equal(log.requests.filter((r) => r.path.endsWith("/colors")).length, 1);
  await page.close();
});

test("two courses get two colours, each the same as its widget dot", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const bio = await open("/courses/101?fixture=coursePage");
  const his = await open("/courses/103/modules?fixture=coursePage");
  await waitFor(() => tags(bio), 1, 4000);
  await waitFor(() => tags(his), 1, 4000);
  assert.equal((await look(bio)).link, toRgb(BIOLOGY[0]));
  assert.equal((await look(his)).link, toRgb(HISTORY[0]));
  // History's colour already reads on white, so it is exactly the dot colour.
  assert.equal(HISTORY[0], CO.wutil.courseColour({ id: "103" }, { course_103: "#127A1B" }));
  await bio.close();
  await his.close();
});

test("with the school's colours not kept, buttons take the course colour too, with readable text", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true, keepSchoolColours: false } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  const l = await look(page);
  assert.equal(l.button, toRgb(BIOLOGY[0]));
  assert.ok(CO.colour.contrast(toHex(l.buttonText), toHex(l.button)) >= 4.5);
  assert.equal(l.nav, SCHOOL);
  assert.equal(l.logo, "rgb(90, 15, 15)");
  await page.close();
});

test("the dashboard and account pages get nothing", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  for (const path of ["/?fixture=coursePage", "/profile?fixture=coursePage", "/accounts/1?fixture=coursePage", "/courses?fixture=coursePage"]) {
    const page = await open(path);
    await page.waitForTimeout(600);
    const l = await look(page);
    assert.equal(l.tags, 0, path);
    assert.equal(l.link, "rgb(3, 116, 181)", path);
    await page.close();
  }
  const log = await servers.log();
  assert.ok(!log.requests.some((r) => r.path.endsWith("/colors")));
});

test("a quiz page has nothing of ours", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await env.ctx.newPage();
  await page.goto(base + "/courses/101/quizzes/5/take?fixture=coursePage");
  await page.waitForTimeout(1200);
  const marks = await page.evaluate(() => ({
    tags: document.querySelectorAll("style[data-co], [data-co-s], [data-co-t]").length,
    state: document.documentElement.dataset.coState || null,
    link: getComputedStyle(document.querySelector("#link")).color,
  }));
  assert.deepEqual(marks, { tags: 0, state: null, link: "rgb(3, 116, 181)" });
  await page.close();
});

test("switching it off and on again on an open page removes and brings it back", async () => {
  const s = await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  s.appearance.courseAccent = false;
  await setLocal(env.sw, { settings: s });
  assert.equal(await waitFor(() => tags(page), 0), 0);
  assert.equal((await look(page)).link, "rgb(3, 116, 181)");
  s.appearance.courseAccent = true;
  await setLocal(env.sw, { settings: s });
  assert.equal(await waitFor(() => tags(page), 1), 1);
  assert.equal((await look(page)).link, toRgb(BIOLOGY[0]));
  await page.close();
});

test("moving in page to a page that is not a course removes it, and back to a course brings it back", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  await page.evaluate(() => history.pushState({}, "", "/?fixture=coursePage"));
  assert.equal(await waitFor(() => tags(page), 0, 3000), 0);
  await page.evaluate(() => history.pushState({}, "", "/courses/103?fixture=coursePage"));
  assert.equal(await waitFor(() => tags(page), 1, 3000), 1);
  assert.equal(await waitFor(async () => (await look(page)).link, toRgb(HISTORY[0]), 3000), toRgb(HISTORY[0]));
  await page.close();
});

test("in dark mode the colour is worked out for the dark page and stays readable", async () => {
  const P = CO.darkPresets.dark;
  const s = await setSettings(env.sw, { appearance: { courseAccent: true, mode: "on" } });
  const page = await open("/courses/104?fixture=coursePage");
  await waitFor(() => page.evaluate(() => document.documentElement.getAttribute("data-co-dark")), "1");
  await waitFor(() => tags(page), 1, 4000);
  // Homeroom's colour is black, which must be lightened on a dark page.
  const dark = A.readable("#000000", P.surface)[0];
  assert.equal(await waitFor(async () => (await look(page)).link, toRgb(dark), 3000), toRgb(dark));
  assert.ok(CO.colour.contrast(dark, P.surface) >= 4.5);
  // Back to light: worked out again for white.
  s.appearance.mode = "off";
  await setLocal(env.sw, { settings: s });
  const light = A.readable("#000000", "#ffffff")[0];
  assert.equal(await waitFor(async () => (await look(page)).link, toRgb(light), 3000), toRgb(light));
  assert.equal(await tags(page), 1);
  await page.close();
});

test("safe mode removes it", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(() => tags(page), 0), 0);
  assert.equal((await look(page)).link, "rgb(3, 116, 181)");
  await page.close();
});

test("the health report says the course colour was used", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  const health = await waitFor(async () => ((await getLocal(env.sw, "health")) || {}).courseAccent, "used", 8000);
  assert.equal(health, "used");
  const h = await getLocal(env.sw, "health");
  assert.ok(!JSON.stringify(h).includes("101"));
  await page.close();
});

test("when the colours call fails, a steady colour is used, the report says so, and there is no retry", async () => {
  await servers.setState({ colorsFail: true });
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/101?fixture=coursePage");
  await waitFor(() => tags(page), 1, 4000);
  const steady = A.readable(CO.wutil.courseColour({ id: "101" }, null), "#ffffff")[0];
  assert.equal((await look(page)).link, toRgb(steady));
  assert.equal(await waitFor(async () => ((await getLocal(env.sw, "health")) || {}).courseAccent, "steady", 8000), "steady");
  // An in page move to another course asks no second time.
  await page.evaluate(() => history.pushState({}, "", "/courses/103?fixture=coursePage"));
  const other = A.readable(CO.wutil.courseColour({ id: "103" }, null), "#ffffff")[0];
  assert.equal(await waitFor(async () => (await look(page)).link, toRgb(other), 3000), toRgb(other));
  const log = await servers.log();
  assert.equal(log.requests.filter((r) => r.path.endsWith("/colors")).length, 1);
  await page.close();
});
