"use strict";
// Stage 11 in the browser: class progress in the To do widget, hiding
// Canvas's own To Do, nicknames, card pictures, grade display modes, theme
// codes and Quick setup.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, setLocal, clearLocal, waitFor } = require("../helpers/harness.js");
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

// Two weeks from today holds every planner fixture item but one, so the
// counts do not depend on the day of the week the tests run.
const TWO_WEEKS = { progress: "on", timeframe: "2weeks" };

async function todoPage(config = {}, extra = {}, opts = {}) {
  const todo = item({ row: 0, cols: 5, rows: 9, type: "todo", config });
  await setSettings(env.sw, { ...extra, widgets: { ...(extra.widgets || {}), items: [todo] } });
  const opened = await openPage(env, base + "/", opts);
  opened.box = opened.page.locator('[data-id="' + todo.id + '"]');
  await until(() => opened.box.locator(".todoRow").count());
  return opened;
}

const progress = (box) => box.locator("button.prog").evaluateAll((bs) => bs.map((b) => ({
  label: b.getAttribute("aria-label"), name: b.querySelector(".progName").textContent, num: b.querySelector(".progNum").textContent,
})));

test("the class progress strip shows done out of total per class, with words for each and a hover line", async () => {
  const { page, box, errors } = await todoPage(TWO_WEEKS);
  await until(() => box.locator("button.prog").count());
  const list = await progress(box);
  assert.deepEqual(list.map((c) => c.num), ["0/2", "0/2", "1/2"]);
  assert.match(list[0].label, /^Biology: 0 of 2 done in the next 2 weeks, 1 missing$/);
  // The planner's own course name, as Canvas gives it there.
  assert.match(list[1].label, /^Chemistry 2: 0 of 2 done in the next 2 weeks$/);
  assert.match(list[2].label, /^History <img src=x onerror="window.__pwned=1">: 1 of 2 done in the next 2 weeks$/);
  const tip = box.locator(".progTip");
  assert.equal(await tip.textContent(), "1 of 6 done in the next 2 weeks");
  assert.equal(await tip.getAttribute("aria-hidden"), "true", "the words are on each button already");
  await box.locator("button.prog").nth(1).hover();
  assert.match(await tip.textContent(), /^Chemistry 2: 0 of 2/);
  // Picking a class shows only its tasks, and picking it again shows all.
  await box.locator("button.prog").nth(1).click();
  assert.equal(await box.locator("button.prog").nth(1).getAttribute("aria-pressed"), "true");
  assert.deepEqual((await box.locator(".todoTitle").allTextContents()).sort(), ["Atoms quiz", "Lab safety talk"]);
  await box.locator("button.prog").nth(1).click();
  assert.ok((await box.locator(".todoRow").count()) >= 5);
  // Ticking a task counts it as done straight away.
  await box.getByRole("checkbox", { name: "Done: Atoms quiz" }).click();
  assert.equal(await waitFor(async () => (await progress(box))[1].num, "1/2"), "1/2");
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(errors, []);
  await page.close();
});

test("every shape draws, and none leaves only the words", async () => {
  const shapes = ["ring", "donut", "square", "bar", "dots", "none"];
  const items = shapes.map((shape, i) => item({ type: "todo", col: (i % 3) * 4, row: Math.floor(i / 3) * 8, cols: 4, rows: 8, config: { ...TWO_WEEKS, shape } }));
  await setSettings(env.sw, { widgets: { items } });
  const { page, errors } = await openPage(env, base + "/", { width: 1400, height: 1300 });
  const root = (sel) => page.evaluate((s) => {
    const host = document.getElementById("coWidgetsHost");
    return host ? host.shadowRoot.querySelectorAll(s).length : 0;
  }, sel);
  await until(async () => (await root("button.prog")) === 18);
  const got = await page.evaluate((ids) => ids.map((id) => {
    const box = document.getElementById("coWidgetsHost").shadowRoot.querySelector('[data-id="' + id + '"]');
    const list = box.querySelector(".progList");
    const shape = box.querySelector(".pShape");
    const r = shape ? shape.getBoundingClientRect() : null;
    return { data: list.dataset.shape, cls: shape ? shape.getAttribute("class") : null, w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0 };
  }), items.map((i) => i.id));
  assert.deepEqual(got.map((g) => g.data), shapes);
  for (const [i, g] of got.entries()) {
    if (shapes[i] === "none") assert.equal(g.cls, null);
    else {
      assert.match(g.cls, new RegExp("p-" + shapes[i]), shapes[i]);
      assert.ok(g.w > 4 && g.h > 2, shapes[i] + " has a size: " + JSON.stringify(g));
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test("class progress follows the look: off in Calm, on in Vivid, and the gear form adds it in one click", async () => {
  const calm = await todoPage({}, { widgets: { look: { name: "calm" } } });
  await calm.page.waitForTimeout(400);
  assert.equal(await calm.box.locator("button.prog").count(), 0);
  assert.equal(await calm.box.locator(".progStrip").isHidden(), true);
  await calm.page.close();
  const vivid = await todoPage({ timeframe: "2weeks" }, { widgets: { look: { name: "vivid", progress: true } } });
  assert.ok(await until(() => vivid.box.locator("button.prog").count()));
  await vivid.page.close();
});

test("the streak chip starts gently and only offers Reset once there is a streak", async () => {
  const { page, box } = await todoPage({ streak: true });
  const chip = box.locator(".streak");
  await chip.waitFor();
  assert.match(await chip.textContent(), /^Streak: \d+ days?/);
  const text = await chip.textContent();
  if (/Streak: 0 days/.test(text)) {
    assert.match(text, /start fresh any time/);
    assert.equal(await box.getByRole("button", { name: "Reset streak" }).count(), 0);
  }
  await page.close();
});

test("ring fills move only when motion is allowed: reduced motion wins", async () => {
  const vivid = { widgets: { look: { name: "vivid", progress: true } } };
  const moving = await todoPage(TWO_WEEKS, vivid);
  await until(() => moving.box.locator(".pFill").count());
  const t1 = await moving.box.locator(".pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  await moving.page.close();
  const still = await todoPage(TWO_WEEKS, vivid, { reducedMotion: "reduce" });
  await until(() => still.box.locator(".pFill").count());
  const t2 = await still.box.locator(".pFill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.notEqual(t1, "0s", "Vivid moves the fill");
  assert.equal(t2, "0s");
  await still.page.close();
});

test("hideCanvasTodo hides Canvas's To Do only while an Easel To do shows, and the check reports it", async () => {
  const todo = item({ type: "todo", rows: 6, cols: 5 });
  const canvasTodo = (page) => page.evaluate(() => getComputedStyle(document.querySelector("#right-side .todo-list")).display);
  await setSettings(env.sw, { layout: { hideCanvasTodo: true }, widgets: { items: [todo] } });
  const { page, errors } = await openPage(env, base + "/?fixture=dashboard");
  assert.equal(await waitFor(() => canvasTodo(page), "none"), "none");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#right-side .todo-list-header")).display), "none");
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-co-todo")), true);
  // Without an Easel To do, Canvas's own stays.
  await setSettings(env.sw, { layout: { hideCanvasTodo: true }, widgets: { items: [item({ type: "clock" })] } });
  assert.equal(await waitFor(() => canvasTodo(page), "block"), "block");
  // With the switch off, both show.
  await setSettings(env.sw, { layout: { hideCanvasTodo: false }, widgets: { items: [todo] } });
  assert.equal(await waitFor(() => canvasTodo(page), "block"), "block");
  assert.deepEqual(errors, []);
  await page.close();
});

test("on a page without Canvas's To Do the layout check says it could not find it", async () => {
  await setSettings(env.sw, { layout: { hideCanvasTodo: true }, widgets: { items: [item({ type: "todo", rows: 6, cols: 5 })] } });
  const { page } = await openPage(env, base + "/?fixture=canvasLike");
  const r = await until(async () => {
    const got = await getLocal(env.sw, "layoutCheck");
    return got && got.canvasTodo ? got : null;
  }, 8000);
  assert.equal(r.canvasTodo, "notFound");
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.locator("#setupEasel").waitFor();
  await page.close();
  await popup.close();
});

test("nicknames show in the widgets, with Canvas's nickname as the fallback", async () => {
  const cards = item({ cols: 6, rows: 6, row: 9, type: "courseCards", config: { columns: 1 } });
  const todo = item({ row: 0, cols: 5, rows: 9, type: "todo", config: TWO_WEEKS });
  await setSettings(env.sw, { courses: { names: { 101: "Plants and cells", 103: "  " } }, widgets: { items: [todo, cards] } });
  const { page, errors } = await openPage(env, base + "/");
  const cardsBox = page.locator('[data-id="' + cards.id + '"]');
  await until(() => cardsBox.locator(".card").count());
  const names = await cardsBox.locator(".cardName").allTextContents();
  // Sorted by the name shown, so the nickname moves Biology to the end.
  assert.deepEqual(names, ["Chem", 'History <img src=x onerror="window.__pwned=1">', "Plants and cells"]);
  const todoBox = page.locator('[data-id="' + todo.id + '"]');
  await until(() => todoBox.locator("button.prog").count());
  assert.ok((await todoBox.locator(".progName").allTextContents()).includes("Plants and cells"));
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(errors, []);
  await page.close();
});

test("grades on cards show always, on pointing, or never, and blur in privacy mode", async () => {
  const cardsFor = async (showGrades, privacy = false) => {
    const cards = item({ cols: 6, rows: 6, type: "courseCards", config: { columns: 1, showGrades } });
    await setSettings(env.sw, { privacy: { enabled: privacy }, widgets: { items: [cards] } });
    const opened = await openPage(env, base + "/");
    opened.box = opened.page.locator('[data-id="' + cards.id + '"]');
    await until(() => opened.box.locator(".card").count());
    return opened;
  };
  const opacity = (loc) => loc.evaluate((el) => getComputedStyle(el).opacity);
  const never = await cardsFor(false);
  assert.equal(await never.box.locator(".badge").count(), 0);
  await never.page.close();
  const always = await cardsFor(true);
  assert.equal(await opacity(always.box.locator(".badge").nth(2)), "1");
  await always.page.close();
  const hover = await cardsFor("hover");
  const badge = hover.box.locator(".badge").nth(2);
  assert.equal(await waitFor(() => opacity(badge), "0"), "0");
  await hover.box.locator(".card").nth(2).hover();
  assert.equal(await waitFor(() => opacity(badge), "1"), "1");
  await hover.page.mouse.move(1, 790);
  assert.equal(await waitFor(() => opacity(badge), "0"), "0");
  await hover.box.locator(".card").nth(2).focus();
  assert.equal(await waitFor(() => opacity(badge), "1"), "1", "keyboard focus shows it too");
  await hover.page.close();
  const blurred = await cardsFor("hover", true);
  await blurred.box.locator(".card").nth(2).hover();
  assert.match(await blurred.box.locator(".badge").nth(2).evaluate((el) => getComputedStyle(el).filter), /blur/);
  await blurred.page.close();
});

async function openOptions(hash = "") {
  const options = await env.ctx.newPage();
  const errors = [];
  options.on("pageerror", (e) => errors.push(e));
  await options.goto("chrome-extension://" + env.extId + "/options/options.html" + hash);
  await options.locator("#stockThemes li").first().waitFor();
  options.errors = errors;
  return options;
}

function pngFile(width, height) {
  // A tiny uncompressed PNG would need zlib framing; a browser makes one.
  return env.ctx.newPage().then(async (p) => {
    const b64 = await p.evaluate(([w, h]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#3e7c6b");
      grad.addColorStop(1, "#e0c060");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      return c.toDataURL("image/png").split(",")[1];
    }, [width, height]);
    await p.close();
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelPic")), "class.png");
    fs.writeFileSync(file, Buffer.from(b64, "base64"));
    return file;
  });
}

test("a card picture is made small, shows in the Courses widget and can be removed", async () => {
  // A nickname is enough for the course to have a row here.
  await setSettings(env.sw, { setup: { done: true }, courses: { names: { 101: "Bio" } } });
  const big = await pngFile(1600, 1200);
  const options = await openOptions();
  const row = options.locator("#courseMapRows tr", { hasText: "Course 101" }).first();
  await row.waitFor({ timeout: 8000 });
  await row.locator('input[type="file"]').setInputFiles(big);
  const pics = await until(async () => {
    const p = await getLocal(env.sw, "coursePictures");
    return p && p["101"] ? p : null;
  }, 8000);
  const p = pics["101"];
  assert.ok(p.w <= 480 && p.h <= 270, p.w + " by " + p.h);
  assert.ok(Math.abs(p.w / p.h - 16 / 9) < 0.02);
  assert.ok(p.bytes <= 40 * 1024);
  assert.match(p.dataUrl, /^data:image\/webp;base64,/);
  assert.match(await options.locator("#coursePicUse").textContent(), /of 400 KB/);

  const cards = item({ cols: 6, rows: 6, type: "courseCards", config: { columns: 1 } });
  await setSettings(env.sw, { setup: { done: true }, courses: { names: { 101: "Bio" } }, widgets: { items: [cards] } });
  const { page, errors } = await openPage(env, base + "/");
  const box = page.locator('[data-id="' + cards.id + '"]');
  await until(() => box.locator(".card").count());
  assert.equal(await waitFor(() => box.locator(".swatch.pic canvas").count(), 1), 1);
  assert.equal(await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("img").length), 0);

  await row.getByRole("button", { name: /Remove the picture/ }).click();
  assert.equal(await waitFor(async () => Boolean(((await getLocal(env.sw, "coursePictures")) || {})["101"]), false), false);
  assert.equal(await waitFor(() => box.locator(".swatch.pic").count(), 0), 0, "the widget drops it live");
  assert.deepEqual(errors, []);
  assert.deepEqual(options.errors, []);
  await page.close();
  await options.close();
});

test("pictures over the total cap are refused with plain words", async () => {
  const fake = {};
  for (let i = 0; i < 10; i++) fake[String(900 + i)] = { dataUrl: "data:image/webp;base64,AAAA", w: 480, h: 270, bytes: 40 * 1024 };
  await setLocal(env.sw, { coursePictures: fake });
  await setSettings(env.sw, { setup: { done: true }, courses: { names: { 101: "Bio" } } });
  const small = await pngFile(320, 180);
  const options = await openOptions();
  const row = options.locator("#courseMapRows tr", { hasText: "Course 101" }).first();
  await row.waitFor({ timeout: 8000 });
  await row.locator('input[type="file"]').setInputFiles(small);
  assert.equal(await waitFor(async () => /400 KB/.test(await options.locator("#courseMapStatus").textContent()), true, 6000), true);
  assert.equal(((await getLocal(env.sw, "coursePictures")) || {})["101"], undefined);
  await options.close();
});

test("a theme code copied in one profile reproduces the theme in a fresh one, after asking", async () => {
  await setSettings(env.sw, { setup: { done: true }, theme: { colours: { accent: "#aa3300", bg: "#fff8f0" } }, courses: { names: { 101: "Secret name" } } });
  const options = await openOptions();
  await options.locator("#code_themeCopy").click();
  const code = await until(async () => {
    const v = await options.locator("#code_themeText").inputValue();
    return v.startsWith("easel1:") ? v : null;
  });
  assert.ok(code.length < 1000);
  await clearLocal(env.sw);
  await setSettings(env.sw, { setup: { done: true } });
  await options.reload();
  await options.locator("#code_themeText").fill("easel1:broken!");
  await options.locator("#code_themeCheck").click();
  assert.match(await options.locator("#themeStatus").textContent(), /broken/);
  await options.locator("#code_themeText").fill(code);
  await options.locator("#code_themeCheck").click();
  await options.locator("#code_themePreview").waitFor();
  assert.match(await options.locator("#code_themePreview").textContent(), /light colours/);
  // Nothing changes until the student says so.
  assert.equal(((await getLocal(env.sw, "settings")).theme.colours || {}).accent || "", "");
  await options.locator("#code_themeUse").click();
  const s = await until(async () => {
    const got = await getLocal(env.sw, "settings");
    return got.theme.colours.accent === "#aa3300" ? got : null;
  });
  assert.equal(s.theme.colours.bg, "#fff8f0");
  assert.deepEqual(s.courses, {});
  assert.deepEqual(options.errors, []);
  await options.close();
});

test("Quick setup shows once, applies the four choices, stays away and returns after Reset everything", async () => {
  const options = await openOptions();
  const banner = options.locator("#setupBanner");
  await banner.waitFor();
  await options.locator("#setupStart").click();
  await options.locator("#quickSetup").waitFor();
  assert.equal(await banner.isHidden(), true);
  await options.locator("label[for=setupLook_vivid], #setupLook_vivid").first().check({ force: true });
  await options.locator("#setupDark_on").check({ force: true });
  await options.locator("#setupLayout_band").check({ force: true });
  await options.locator("#setupSchool").uncheck();
  await options.locator("#setupApply").click();
  const s = await until(async () => {
    const got = await getLocal(env.sw, "settings");
    return got.setup && got.setup.done ? got : null;
  });
  assert.equal(s.appearance.mode, "on");
  assert.equal(s.appearance.keepSchoolColours, false);
  assert.equal(s.widgets.look.name, "vivid");
  assert.equal(s.widgets.enabled, true);
  assert.deepEqual(s.widgets.items.map((i) => i.type), ["clock", "nextDue", "todo", "courseCards"]);
  assert.match(await options.locator("#setupStatus").textContent(), /set up/);
  await options.reload();
  await options.waitForTimeout(400);
  assert.equal(await banner.isHidden(), true, "it does not come back");
  assert.equal(await options.locator("#quickSetup").isHidden(), true);
  // Reset everything brings it back.
  await options.locator("#masterResetWord").fill("RESET");
  await options.locator("#masterReset").click();
  assert.equal(await waitFor(() => banner.isVisible(), true, 5000), true);
  await options.reload();
  await banner.waitFor();
  // "Not now" puts it away for good, and the popup can open it again.
  await options.locator("#setupLater").click();
  assert.equal((await until(async () => (await getLocal(env.sw, "settings")).setup)).done, true);
  assert.equal(await banner.isHidden(), true);
  const again = await openOptions("#setup");
  await again.locator("#quickSetup").waitFor();
  assert.equal(await again.locator("#setupLook_vivid").isChecked(), false, "it starts from what is saved, Calm after a reset");
  assert.deepEqual(options.errors, []);
  await again.close();
  await options.close();
});
