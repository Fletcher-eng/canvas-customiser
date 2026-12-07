"use strict";
// Stage 10: the five widget looks and Fine tune, on the mock Canvas
// dashboard. Calm is the default and must stay quiet; Vivid keeps the
// richer 9C look; Fine tune changes show on an open dashboard at once.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, settled, sleep, until } = require("../helpers/widgets.js");
const { loadCO } = require("../helpers/load.js");

const L = loadCO(["core/ns.js", "core/colour.js", "widgets/looks.js", "options/lookFiles.js"]).widgetLooks;

let env;
let servers;
let base;
const DASH = "/?fixture=dashboard";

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

const ITEMS = () => [
  item({ type: "clock", cols: 4, rows: 2 }),
  item({ type: "notes", col: 4, cols: 4, rows: 2, config: { text: "Revise cells" } }),
  item({ type: "countdown", col: 8, cols: 4, rows: 2 }),
];

async function open(widgets = {}, opts = {}) {
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items: ITEMS(), ...widgets } });
  const opened = await openPage(env, base + (opts.path || DASH), opts);
  if (opts.none) return opened;
  await until(() => opened.page.locator("[data-co=widget]").count());
  await settled(opened.page);
  return opened;
}

// What a student sees: the frame's switches and one widget's surface.
function looksLike(page) {
  return page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const frame = root.querySelector(".frame");
    const box = root.querySelector("[data-co=widget]");
    const cs = getComputedStyle(box);
    const icon = box.querySelector(".typeIcon");
    const ic = icon && getComputedStyle(icon);
    return {
      frame: { ...frame.dataset },
      radius: cs.borderTopLeftRadius,
      shadow: cs.boxShadow,
      border: cs.borderTopWidth,
      backdrop: cs.backdropFilter || cs.webkitBackdropFilter || "none",
      stripe: cs.backgroundImage.includes("gradient") && !cs.backgroundImage.startsWith("none"),
      iconShown: Boolean(ic && ic.display !== "none"),
      iconFill: ic ? ic.backgroundColor : "",
      running: root.getAnimations().filter((a) => a.playState === "running").length,
      label: getComputedStyle(root.querySelector(".title")).textTransform,
    };
  });
}

test("a fresh install shows the Calm look: no chips, no stripes, nothing moving once settled", async () => {
  const { page, errors } = await open();
  const got = await looksLike(page);
  assert.equal(got.frame.motion, "calm");
  assert.equal(got.frame.icons, "line");
  assert.equal(got.frame.stripe, "0");
  assert.equal(got.frame.rings, "0");
  assert.equal(got.frame.header, "title");
  assert.equal(got.radius, "12px");
  assert.equal(got.stripe, false, "no accent stripe painted");
  assert.equal(got.iconShown, true);
  assert.match(got.iconFill, /rgba\(0, 0, 0, 0\)|transparent/, "the icon has no tinted tile");
  assert.equal(got.border, "0px", "a soft shadow and no border");
  assert.notEqual(got.shadow, "none");
  await sleep(600);
  assert.equal((await looksLike(page)).running, 0, "no loops, pulses or tickers");
  assert.notEqual(got.label, "uppercase");
  assert.deepEqual(errors, []);
  await page.close();
});

test("every look draws what it promises", async () => {
  const expect = {
    calm: { radius: "12px", icons: "line", stripe: false, border: "0px", backdrop: false },
    minimal: { radius: "6px", icons: "none", stripe: false, border: "1px", backdrop: false },
    cosy: { radius: "22px", icons: "line", stripe: false, border: "0px", backdrop: false },
    vivid: { radius: "12px", icons: "chip", stripe: true, border: "1px", backdrop: false },
    glass: { radius: "12px", icons: "line", stripe: false, border: "1px", backdrop: true },
  };
  for (const name of Object.keys(L.LOOKS)) {
    const { page, errors } = await open(L.apply({}, name));
    const got = await looksLike(page);
    const want = expect[name];
    assert.equal(got.frame.icons, want.icons, name);
    assert.equal(got.iconShown, want.icons !== "none", name + " icon");
    assert.equal(got.stripe, want.stripe, name + " stripe");
    assert.equal(got.border, want.border, name + " border");
    assert.equal(/blur/.test(got.backdrop), want.backdrop, name + " backdrop");
    assert.ok(parseFloat(got.radius) > 0, name + " radius");
    if (name !== "calm") assert.equal(got.radius === "12px", want.radius === "12px", name + " radius " + got.radius);
    assert.deepEqual(errors, [], name);
    await page.close();
  }
});

test("Vivid has its chips, stripes and full motion switches; Calm has none of them", async () => {
  const { page } = await open(L.apply({}, "vivid"));
  const v = await looksLike(page);
  assert.equal(v.frame.motion, "full");
  assert.deepEqual([v.frame.aEnter, v.frame.aLift, v.frame.aCount, v.frame.aRing], ["1", "1", "1", "1"]);
  assert.equal(v.frame.due, "chips");
  assert.match(v.iconFill, /^(rgba?|color)\(/);
  assert.doesNotMatch(v.iconFill, /rgba\(0, 0, 0, 0\)/, "a tinted chip behind the icon");
  await page.close();
  const calm = await open(L.apply({}, "calm"));
  const c = await looksLike(calm.page);
  assert.deepEqual([c.frame.aEnter, c.frame.aLift, c.frame.aCount, c.frame.aRing], ["1", "0", "0", "0"]);
  assert.equal(c.frame.due, "quiet");
  await calm.page.close();
});

test("the system reduced motion setting wins over Vivid", async () => {
  const { page } = await open(L.apply({}, "vivid"), { reducedMotion: "reduce" });
  const got = await looksLike(page);
  assert.equal(got.frame.motion, "off");
  assert.deepEqual([got.frame.aEnter, got.frame.aLift, got.frame.aCount, got.frame.aRing], ["0", "0", "0", "0"]);
  assert.equal(got.running, 0);
  await page.close();
});

test("Fine tune on the options page changes an open dashboard at once, and the look becomes Custom", async () => {
  const { page } = await open(L.apply({}, "calm"));
  const opts = await env.ctx.newPage();
  await opts.goto("chrome-extension://" + env.extId + "/options/options.html#widgets");
  await opts.locator("#fine_header summary").click();
  await opts.selectOption("#look_header", "bar");
  await opts.locator("#look_stripe").check();
  const frame = await until(async () => {
    const f = (await looksLike(page)).frame;
    return f.header === "bar" && f.stripe === "1" ? f : null;
  }, 6000);
  assert.ok(frame, "the dashboard followed the change without a reload");
  const saved = (await getLocal(env.sw, "settings")).widgets;
  assert.equal(saved.look.name, "custom");
  assert.equal(L.resolve(saved).header, "bar");
  assert.match(await opts.locator("#lookNow").textContent(), /Custom/);
  // Picking a look card puts it all back.
  await opts.locator(".lookCard:has(#look_calm)").click();
  assert.ok(await until(async () => (await looksLike(page)).frame.header === "title", 6000));
  await opts.close();
  await page.close();
});

test("one widget's own title, hidden title and accent colour", async () => {
  const items = ITEMS();
  items[1].config = { text: "Revise", look: { title: "Exam notes", accent: "#aa3355" } };
  items[2].config = { look: { hideTitle: true } };
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items, ...L.apply({}, "vivid") } });
  const { page } = await openPage(env, base + DASH);
  await until(() => page.locator("[data-co=widget]").count());
  await settled(page);
  const got = await page.evaluate((ids) => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    const box = (id) => root.querySelector('[data-co=widget][data-id="' + id + '"]');
    const notes = box(ids[0]);
    const cd = box(ids[1]);
    return {
      title: notes.querySelector(".title").textContent,
      label: notes.getAttribute("aria-label"),
      accent: getComputedStyle(notes).getPropertyValue("--wa").trim(),
      hidden: cd.classList.contains("noTitle"),
      barOpacity: getComputedStyle(cd.querySelector(".bar")).opacity,
    };
  }, [items[1].id, items[2].id]);
  assert.equal(got.title, "Exam notes");
  assert.equal(got.label, "Exam notes");
  assert.equal(got.accent, "#aa3355");
  assert.equal(got.hidden, true);
  assert.equal(got.barOpacity, "0", "the title row hides until pointed at");
  await page.close();
});

test("privacy mode still blurs grades under every look", async () => {
  await servers.setState({ coursesFixture: "gradeCourses" });
  for (const name of ["calm", "glass", "vivid"]) {
    await clearLocal(env.sw);
    const gpa = item({ type: "gpa", cols: 4, rows: 4 });
    await setSettings(env.sw, {
      layout: { backToTop: false },
      privacy: { enabled: true },
      widgets: { items: [gpa], ...L.apply({}, name) },
    });
    const { page } = await openPage(env, base + "/");
    await until(() => page.locator("[data-id='" + gpa.id + "'] .gpaValue").count(), 6000);
    const filter = await until(() => page.evaluate((id) => {
      const el = document.getElementById("coWidgetsHost").shadowRoot.querySelector("[data-id='" + id + "'] .gpaValue");
      return el && /blur/.test(getComputedStyle(el).filter) ? getComputedStyle(el).filter : null;
    }, gpa.id), 6000);
    assert.equal(filter, "blur(6px)", name);
    await page.close();
  }
});

test("a quiz page shows no widgets and no spacer under any look", async () => {
  await setSettings(env.sw, { layout: { backToTop: false }, widgets: { items: ITEMS(), ...L.apply({}, "vivid") } });
  const { page } = await openPage(env, base + "/courses/1/quizzes/2/take?fixture=dashboard");
  await sleep(1200);
  const got = await page.evaluate(() => ({
    host: Boolean(document.getElementById("coWidgetsHost")),
    before: getComputedStyle(document.getElementById("content"), "::before").height,
  }));
  assert.equal(got.host, false);
  assert.match(got.before, /^(auto|0px)$/);
  const check = await getLocal(env.sw, "layoutCheck");
  assert.equal(check, undefined, "no layout check on a quiz: " + JSON.stringify(check));
  await page.close();
});
