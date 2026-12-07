"use strict";
// Stage 14: a course page takes that course's colour for links and the
// accent, the colour its dot has in the widgets. Off by default; the
// school's menu and logo never change.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { loadCO } = require("../helpers/load.js");
const { item, openPage, until } = require("../helpers/widgets.js");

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
      menuButton: q("#menuButton") ? cs("#menuButton").backgroundColor : null,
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
  // Breadcrumbs sit on the header colour, which can be dark, so they keep theirs.
  assert.equal(l.crumb, "rgb(45, 59, 69)");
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
  // A primary button in the menu is the menu's, so it keeps the school colour.
  assert.equal(l.menuButton, SCHOOL);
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

test("a course page holding a tool launch frame gets nothing, and no colours call", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await env.ctx.newPage();
  await page.goto(base + "/courses/1/assignments/2?fixture=toolLaunch&now=1");
  await page.waitForTimeout(1500);
  assert.equal(await tags(page), 0);
  const log = await servers.log();
  assert.ok(!log.requests.some((r) => r.path.endsWith("/colors")), "no colours call");
  await page.close();
});

test("a tool frame added later removes it, and removing the frame brings it back", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true } });
  const page = await open("/courses/1/assignments/2?fixture=toolLaunch");
  assert.equal(await waitFor(() => tags(page), 1, 4000), 1);
  await page.evaluate(() => window.insertTool("blank"));
  assert.equal(await waitFor(() => tags(page), 0, 2000), 0);
  await page.evaluate(() => window.removeTool());
  assert.equal(await waitFor(() => tags(page), 1, 2000), 1);
  await page.close();
});

test("a course mapped to a profile follows that profile's switch, live", async () => {
  await setSettings(env.sw, { appearance: { courseAccent: true }, profile: { activeId: null, courseMap: { 101: "plain001" } } });
  await setLocal(env.sw, { profiles: { plain001: { name: "Plain", settings: { appearance: { courseAccent: false } } } } });
  const page = await open("/courses/101?fixture=coursePage");
  await page.waitForTimeout(800);
  assert.equal(await tags(page), 0);
  // The other course keeps the main setting.
  const his = await open("/courses/103?fixture=coursePage");
  assert.equal(await waitFor(() => tags(his), 1, 4000), 1);
  // A profile that keeps the school's colours off paints the buttons too.
  await setLocal(env.sw, { profiles: { plain001: { name: "Plain", settings: { appearance: { courseAccent: true, keepSchoolColours: false } } } } });
  assert.equal(await waitFor(async () => (await look(page)).button, toRgb(BIOLOGY[0]), 3000), toRgb(BIOLOGY[0]));
  assert.equal((await look(his)).button, SCHOOL);
  await page.close();
  await his.close();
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

const SWITCH = "Use each course's colour on its pages";

test("the switch in the Look section: off at first, labelled, described, keyboard operable, with a sample", async () => {
  await setSettings(env.sw, {});
  const page = await env.ctx.newPage();
  await page.goto("chrome-extension://" + env.extId + "/options/options.html");
  const sw = page.getByRole("switch", { name: SWITCH });
  await sw.waitFor();
  assert.equal(await sw.isChecked(), false);
  assert.match(await sw.getAttribute("aria-describedby"), /courseAccentHelp/);
  assert.match(await page.locator("#courseAccentHelp").textContent(), /Your menu and school logo are left alone/);
  // It sits in the Look section, before the gradient header.
  assert.equal(await page.evaluate(() => {
    const h = [...document.querySelectorAll("#lookSection h3")].map((x) => x.textContent);
    return h.indexOf("Course colours") === 0 && h.indexOf("Gradient header") === 1;
  }), true);
  // Three fixed sample courses, each with a readable link and pill.
  const readSample = () => page.evaluate(() => [...document.querySelectorAll(".courseSample > span")].map((s) => ({
    name: s.querySelector(".link").textContent, link: getComputedStyle(s.querySelector(".link")).color,
    pill: getComputedStyle(s.querySelector(".pill")).borderTopColor, pillText: getComputedStyle(s.querySelector(".pill")).color,
    bg: getComputedStyle(document.body).backgroundColor,
  })));
  const checkSample = (sample) => {
    assert.deepEqual(sample.map((x) => x.name), ["Biology", "History", "Homeroom"]);
    for (const x of sample) {
      assert.ok(CO.colour.contrast(toHex(x.link), toHex(x.bg)) >= 4.5, x.name + " on " + x.bg);
      assert.equal(x.pill, x.link, x.name);
      assert.equal(x.pillText, x.link, x.name);
    }
  };
  checkSample(await readSample());
  // The same at once in dark, with no wait for a redraw.
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await readSample();
  assert.equal(dark[0].bg, "rgb(31, 36, 40)");
  checkSample(dark);
  await page.emulateMedia({ colorScheme: "light" });
  await sw.focus();
  await page.keyboard.press("Space");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.courseAccent, true), true);
  await page.keyboard.press("Space");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.courseAccent, false), false);
  // No network for the sample.
  const log = await servers.log();
  assert.equal(log.requests.length, 0);
  await page.close();
});

test("the switch works in the Customise drawer at 420 px and paints the course page behind it", async () => {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock", showOn: "everywhere" })] } });
  const { page } = await openPage(env, base + "/courses/101?fixture=coursePage");
  await page.locator("[data-co=customise]").click();
  const frame = await until(() => page.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url())), 5000);
  const sw = frame.getByRole("switch", { name: SWITCH });
  await sw.waitFor();
  const box = await sw.boundingBox();
  const width = await frame.evaluate(() => document.documentElement.clientWidth);
  assert.ok(width <= 420, "drawer width " + width);
  assert.ok(box && box.width > 0, "the switch shows in the drawer");
  const right = await frame.evaluate(() => {
    const els = [document.getElementById("courseAccentHelp"), document.querySelector(".courseSample")];
    return Math.max(...els.map((e) => e.getBoundingClientRect().right));
  });
  assert.ok(right <= width, "nothing runs past the drawer edge");
  await sw.click();
  assert.equal(await waitFor(() => tags(page), 1, 5000), 1);
  assert.equal((await look(page)).link, toRgb(BIOLOGY[0]));
  await sw.click();
  assert.equal(await waitFor(() => tags(page), 0, 5000), 0);
  await page.close();
});
