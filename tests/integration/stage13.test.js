"use strict";
// Stage 13 in the browser: the three design nits, the theme maker and the
// patterns. Layout checks measure the real page, not a screenshot.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, clearLocal } = require("../helpers/harness.js");
const { item, openPage, until, settled } = require("../helpers/widgets.js");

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

const settingsUrl = () => "chrome-extension://" + env.extId + "/options/options.html";

async function openSettings(width = 1000) {
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width, height: 900 });
  await page.goto(settingsUrl());
  await page.locator("#stockThemes li").first().waitFor();
  return page;
}

// The drawer over the mock dashboard, and the settings frame inside it.
async function openDrawer(patch = {}) {
  await setSettings(env.sw, { widgets: { items: [item({ type: "clock" })] }, ...patch });
  const { page, errors } = await openPage(env, base + "/");
  await page.locator("[data-co=customise]").click();
  await until(() => page.evaluate(() => {
    const h = document.querySelector("[data-co-test=customise]");
    const f = h && h.shadowRoot && h.shadowRoot.querySelector("iframe");
    return Boolean(f && f.style.visibility === "visible");
  }), 6000);
  const frame = page.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));
  await frame.locator("#stockThemes li").first().waitFor();
  return { page, frame, errors };
}

// The space between the Themes heading and the Gallery heading, and the
// height of the empty status line between them.
const headingGap = (where) => where.evaluate(() => {
  const h2 = document.getElementById("themesHeading").getBoundingClientRect();
  const h3 = document.getElementById("galleryHeading").getBoundingClientRect();
  return { gap: h3.top - h2.bottom, status: document.getElementById("themeStatus").getBoundingClientRect().height };
});

test("nit: no blank band between the Themes heading and the gallery, and the status line still speaks", async () => {
  const page = await openSettings();
  const full = await headingGap(page);
  assert.equal(full.status, 0, JSON.stringify(full));
  assert.ok(full.gap <= 24, "full page gap " + JSON.stringify(full));
  const status = page.locator("#themeStatus");
  assert.equal(await status.getAttribute("role"), "status");
  assert.equal(await status.getAttribute("aria-live"), "polite");
  await page.getByRole("button", { name: "Use Midnight" }).click();
  assert.equal(await status.textContent(), "Midnight is on.");
  assert.ok((await status.boundingBox()).height > 10);
  await page.close();
  const { page: canvas, frame } = await openDrawer();
  const drawer = await headingGap(frame);
  assert.equal(drawer.status, 0, JSON.stringify(drawer));
  assert.ok(drawer.gap <= 24, "drawer gap " + JSON.stringify(drawer));
  await canvas.close();
});

// Where each gallery card starts, rounded, so rows and columns can be counted.
const cardBoxes = (where) => where.evaluate(() => [...document.querySelectorAll("#stockThemes > li")].map((li) => {
  const r = li.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
}));
const columns = (boxes) => boxes.filter((b) => b.y === boxes[0].y).length;

test("nit: the gallery shows two smaller cards a row in the 420 pixel drawer and keeps three on the full page", async () => {
  const page = await openSettings(1000);
  assert.equal(columns(await cardBoxes(page)), 3);
  await page.close();
  const { page: canvas, frame, errors } = await openDrawer();
  const width = await frame.evaluate(() => window.innerWidth);
  assert.ok(width <= 420, "the drawer frame is " + width + " wide");
  const boxes = await cardBoxes(frame);
  assert.equal(columns(boxes), 2, JSON.stringify(boxes.slice(0, 3)));
  assert.ok(boxes[0].w < 200, "smaller cards: " + boxes[0].w);
  // Every action still fits inside its card, and cards stay keyboard operable
  // with a visible focus ring.
  const fits = await frame.evaluate(() => [...document.querySelectorAll("#stockThemes > li")].every((li) => {
    const c = li.getBoundingClientRect();
    return [...li.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right + 0.5; });
  }));
  assert.equal(fits, true);
  const use = frame.getByRole("button", { name: "Use Paper" });
  await use.focus();
  await canvas.keyboard.press("Tab");
  await canvas.keyboard.press("Shift+Tab");
  assert.equal(await frame.evaluate(() => document.activeElement.getAttribute("aria-label")), "Use Paper");
  const ring = await use.evaluate((el) => getComputedStyle(el).outlineStyle);
  assert.notEqual(ring, "none");
  await canvas.keyboard.press("Enter");
  // Use saves first and then says so, so wait for the line.
  await frame.waitForFunction(() => document.getElementById("themeStatus").textContent !== "", null, { timeout: 4000 });
  assert.equal(await frame.locator("#themeStatus").textContent(), "Paper is on.");
  assert.deepEqual(errors, []);
  await canvas.close();
});

// How much empty space is left under the cards inside the Courses widget.
const courseSpace = (page, id) => page.evaluate((wid) => {
  const host = document.getElementById("coWidgetsHost");
  const box = host && host.shadowRoot.querySelector('[data-co=widget][data-id="' + wid + '"]');
  if (!box) return null;
  const body = box.querySelector(".body").getBoundingClientRect();
  const cards = [...box.querySelectorAll(".card")].map((c) => c.getBoundingClientRect());
  if (!cards.length) return null;
  return { below: body.bottom - Math.max(...cards.map((c) => c.bottom)), cards: cards.length, heights: cards.map((c) => Math.round(c.height)) };
}, id);

test("polish: the first nine mix in new themes, the New chip shows the thirty added, and the maker's menu is a pill group", async () => {
  await setSettings(env.sw, {});
  const page = await openSettings();
  const ids = await page.evaluate(() => globalThis.CO.galleryThemes.list().map((t) => t.name));
  const added = ids.slice(30);
  const first = await page.locator("#stockThemes .themeName").allTextContents();
  assert.equal(first.length, 9);
  assert.ok(first.filter((n) => added.includes(n)).length >= 4, first.join(", "));
  // The same nine every time the page opens.
  await page.reload();
  await page.locator("#stockThemes li").first().waitFor();
  assert.deepEqual(await page.locator("#stockThemes .themeName").allTextContents(), first);
  const chipNames = await page.locator("#galleryTags button").allTextContents();
  assert.deepEqual(chipNames.slice(0, 3), ["All", "Favourites", "New"]);
  await page.locator("#galleryTags").getByRole("button", { name: "New", exact: true }).click();
  assert.deepEqual(await page.locator("#stockThemes .themeName").allTextContents(), added);
  assert.equal(await page.locator("#galleryCount").textContent(), "30 of 60 themes");
  await page.locator("#galleryTags").getByRole("button", { name: "All", exact: true }).click();
  // Show all keeps the first nine in place and adds the rest after them.
  await page.getByRole("button", { name: "Show all 60 themes" }).click();
  const every = await page.locator("#stockThemes .themeName").allTextContents();
  assert.deepEqual(every.slice(0, 9), first);
  assert.deepEqual([...every].sort(), [...ids].sort());
  // Menu colour: three pill radios, one tab stop, arrow keys move.
  await page.locator("#makerBox summary").click();
  const menu = page.locator("#makerMenu input[type=radio]");
  assert.equal(await menu.count(), 3);
  await page.locator("#makerMenu input:checked").focus();
  const before = await page.locator("#makerMenu input:checked").getAttribute("value");
  await page.keyboard.press("ArrowRight");
  assert.notEqual(await page.locator("#makerMenu input:checked").getAttribute("value"), before);
  assert.equal(await page.getByLabel("Name this new theme").count(), 1);
  assert.equal(await page.getByLabel("Name for the look you have now").count(), 1);
  await page.close();
});

test("nit: the Courses widget fills its box in both starters, and small cards stay small", async () => {
  const looks = require("../helpers/load.js").loadCO(["core/ns.js", "core/colour.js", "widgets/looks.js", "options/lookFiles.js"]).widgetLooks;
  for (const kind of ["band", "rail"]) {
    const list = looks.STARTERS[kind].map((s, i) => item({ ...s, id: "strt000" + i, config: { ...(s.config || {}), showFeeds: false } }));
    await setSettings(env.sw, { widgets: { items: list } });
    const { page, errors } = await openPage(env, base + "/", { width: 1280, height: 900 });
    const id = list.find((s) => s.type === "courseCards").id;
    const space = await until(() => courseSpace(page, id), 6000);
    await settled(page);
    const after = await courseSpace(page, id);
    assert.ok(after && after.below <= 20, kind + ": " + JSON.stringify(after || space));
    assert.deepEqual(errors, []);
    await page.close();
  }
  // Small cards keep their thin colour band, however tall the widget is.
  const small = item({ type: "courseCards", cols: 8, rows: 4, config: { columns: 3, condensed: true } });
  await setSettings(env.sw, { widgets: { items: [small] } });
  const { page } = await openPage(env, base + "/");
  await until(() => courseSpace(page, small.id), 6000);
  const band = await page.evaluate((wid) => {
    const host = document.getElementById("coWidgetsHost");
    return host.shadowRoot.querySelector('[data-id="' + wid + '"] .swatch').getBoundingClientRect().height;
  }, small.id);
  assert.ok(band <= 12, "condensed band " + band);
  await page.close();
});

// Task 2: the theme maker.
const { audit } = require("../helpers/a11y.js");
const getSettings = async () => (await env.sw.evaluate(() => chrome.storage.local.get("settings"))).settings;
const miniVar = (where, name) => where.locator("#makerBox .mini").evaluate((el, n) => el.style.getPropertyValue("--m-" + n), name);

test("maker: closed at first, one colour makes a live preview, Use now paints Canvas in light and dark, Save keeps it", async () => {
  await setSettings(env.sw, {});
  const { page: canvas } = await openPage(env, base + "/courses/1/assignments/2");
  const bg = () => canvas.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const page = await openSettings();
  const box = page.locator("#makerBox");
  assert.equal(await box.evaluate((d) => d.open), false);
  assert.equal(await page.locator("#makerAccent").isVisible(), false);
  await box.locator("summary").click();
  assert.equal(await page.locator("#makerAccent").isVisible(), true);
  // A starting colour changes the preview at once.
  const before = await miniVar(page, "accent");
  await page.getByRole("button", { name: "Rose", exact: true }).click();
  assert.notEqual(await miniVar(page, "accent"), before);
  assert.equal(await page.getByRole("button", { name: "Rose", exact: true }).getAttribute("aria-pressed"), "true");
  // Dragging the colour picker (an input event) updates it too.
  await page.locator("#makerAccent").evaluate((el) => { el.value = "#1f7a6d"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await miniVar(page, "accent"), "#1f7a6d");
  // Pick for me gives a new colour each time.
  await page.locator("#makerPick").click();
  const picked = await page.locator("#makerAccent").inputValue();
  assert.notEqual(picked, "#1f7a6d");
  // A yellow says plainly why it was deepened.
  await page.locator("#makerAccent").evaluate((el) => { el.value = "#ffd84d"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await page.locator("#makerNote").textContent(), "Your colour was deepened so text stays readable.");
  // The preview shows dark on request.
  const lightBg = await miniVar(page, "bg");
  await page.locator(".makerModes").getByRole("button", { name: "Dark" }).click();
  assert.notEqual(await miniVar(page, "bg"), lightBg);
  await page.locator(".makerModes").getByRole("button", { name: "Light" }).click();
  // Soft, a name, Use now.
  await page.locator("#makerBox label", { hasText: "Soft" }).click();
  await page.locator("#makerName").fill("Biology days");
  await page.locator("#makerUse").click();
  const s = await waitForSettings((x) => x.theme.colours.bg && x.theme.colours.bg !== "#ffffff");
  assert.equal(s.activeThemeId, null);
  assert.equal(await until(async () => (await bg()) === hexRgb(s.theme.colours.bg)), true);
  assert.match(await page.locator("#themeStatus").textContent(), /^Biology days is on\./);
  // The same theme in dark mode follows its dark colours.
  await setSettings(env.sw, { ...s, appearance: { ...s.appearance, mode: "on" } });
  assert.equal(await until(async () => (await bg()) === hexRgb(s.theme.darkColours.bg)), true);
  // Save adds it to My themes, where a share code works like any theme.
  await page.locator("#makerSave").click();
  await page.locator("#savedThemes li", { hasText: "Biology days" }).waitFor();
  await page.locator("#themeName").fill("Biology days");
  await page.locator("#code_themeCopy").click();
  const code = await until(async () => (await page.locator("#code_themeText").inputValue()) || null);
  const back = await page.evaluate(async (c) => (await globalThis.CO.shareCodes.readTheme(c)).theme.colours.bg, code);
  assert.equal(back, (await getSettings()).theme.colours.bg);
  await page.close();
  await canvas.close();
});

const hexRgb = (h) => "rgb(" + [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(", ") + ")";
async function waitForSettings(ok) {
  return until(async () => { const s = await getSettings(); return s && ok(s) ? s : null; });
}

test("maker: Start from this loads a gallery theme or a saved theme back into the maker", async () => {
  await setSettings(env.sw, {});
  const page = await openSettings();
  await page.getByRole("button", { name: "Start from this: Midnight" }).click();
  assert.equal(await page.locator("#makerBox").evaluate((d) => d.open), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "makerAccent");
  assert.equal(await page.locator("#makerName").inputValue(), "Midnight");
  assert.equal(await page.locator("#makerBox input[value=dark]").isChecked(), true);
  const midnight = await page.evaluate(() => globalThis.CO.galleryThemes.get("midnight").theme.darkColours.accent);
  assert.equal(await page.locator("#makerAccent").inputValue(), midnight);
  // Light and soft themes come back with the light toggle and their accent.
  await page.getByRole("button", { name: "Start from this: Paper" }).click();
  assert.equal(await page.locator("#makerBox input[value=soft]").isChecked(), true);
  await page.locator("#makerSave").click();
  await page.locator("#savedThemes li", { hasText: "Paper" }).waitFor();
  await page.getByRole("button", { name: "Start from this: Classic Canvas" }).click();
  assert.equal(await page.locator("#makerName").inputValue(), "Classic Canvas");
  await page.locator("#savedThemes").getByRole("button", { name: "Start from this: Paper" }).click();
  assert.equal(await page.locator("#makerName").inputValue(), "Paper");
  // The fine tune link goes to the colour editor.
  await page.locator("#makerFine").click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "coloursHeading");
  await page.close();
});

test("maker: works in the 420 pixel drawer, by keyboard only, and passes the accessibility audit", async () => {
  const { page: canvas, frame, errors } = await openDrawer();
  const summary = frame.locator("#makerBox summary");
  await summary.focus();
  await canvas.keyboard.press("Enter");
  assert.equal(await frame.locator("#makerBox").evaluate((d) => d.open), true);
  // Nothing in the card is wider than the drawer.
  const wide = await frame.evaluate(() => [...document.querySelectorAll("#makerBox *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).map((e) => e.id || e.className));
  assert.deepEqual(wide, []);
  // Keyboard: Tab to Mood, arrows to Dark, Tab on to Use now.
  await frame.locator("#makerBox input[value=light]").focus();
  await canvas.keyboard.press("ArrowRight");
  await canvas.keyboard.press("ArrowRight");
  assert.equal(await frame.locator("#makerBox input[value=dark]").isChecked(), true);
  await frame.locator("#makerUse").focus();
  await canvas.keyboard.press("Enter");
  const s = await waitForSettings((x) => x.theme.darkColours.bg && x.theme.darkColours.bg !== null);
  assert.ok(s, "used from the drawer");
  assert.equal(await until(async () => (await canvas.evaluate(() => getComputedStyle(document.body).backgroundColor)) === hexRgb(s.theme.colours.bg)), true);
  const { problems } = await audit(frame, { scope: "maker drawer", roots: ["#makerBox"], start: { before: "#makerBox" }, rules: ["name", "label", "role", "tabindex", "contrast", "target", "live", "ariaLabel"] });
  assert.deepEqual(problems, []);
  assert.deepEqual(errors, []);
  await canvas.close();
  // The full page, light and dark, with every control open.
  const page = await openSettings();
  await page.locator("#makerBox summary").click();
  await page.locator("#makerBox summary").scrollIntoViewIfNeeded();
  const light = await audit(page, { scope: "maker", roots: ["#makerBox"], start: { before: "#makerBox" } });
  assert.deepEqual(light.problems, []);
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await audit(page, { scope: "maker dark", roots: ["#makerBox"], rules: ["contrast"] });
  assert.deepEqual(dark.problems, []);
  await page.close();
});

// Task 3: patterns and washes.
const backdrop = (page) => page.evaluate(() => {
  const host = document.querySelector("#coBackdropHost");
  if (!host || !host.shadowRoot) return null;
  const canvas = host.shadowRoot.querySelector("canvas");
  const overlay = host.shadowRoot.querySelector(".overlay");
  if (!canvas.width) return null;
  const ctx = canvas.getContext("2d");
  const row = ctx.getImageData(0, Math.floor(canvas.height / 2), canvas.width, 60).data;
  const seen = new Set();
  for (let i = 0; i < row.length; i += 4) seen.add(row[i] + "," + row[i + 1] + "," + row[i + 2]);
  return { colours: seen.size, overlayOpacity: overlay.style.opacity, overlayBg: overlay.style.background };
});
const storedImage = () => env.sw.evaluate(() => chrome.storage.local.get("backgroundImage").then((r) => r.backgroundImage || null));

test("patterns: pick one, Canvas draws it, strength changes the overlay, Remove image clears it, and quizzes stay untouched", async () => {
  await setSettings(env.sw, {});
  const { page: canvas, errors } = await openPage(env, base + "/courses/1");
  const page = await openSettings();
  const box = page.locator("#patternBox");
  assert.equal(await box.evaluate((d) => d.open), false);
  await box.locator("summary").click();
  assert.equal(await page.locator("#patternBox [role=radiogroup] input[type=radio]").count(), 20);
  await page.locator("#patternBox label", { hasText: "Dots" }).click();
  const img = await until(storedImage, 6000);
  assert.ok(img && /^data:image\/webp;base64,/.test(img.dataUrl), "stored as a picture");
  assert.ok(img.bytes <= 20 * 1024, "small: " + img.bytes);
  assert.equal(img.pattern, "dots");
  assert.equal(await page.locator("#patternBox input[value=dots]").isChecked(), true);
  assert.equal(await page.locator("#patternNote").textContent(), "Text is easy to read on this pattern.");
  const s = await waitForSettings((x) => x.look.background.enabled);
  assert.equal(s.look.background.overlayOpacity, 0.35);
  // Canvas draws a pattern: more than one colour across the middle.
  const drawn = await until(async () => { const b = await backdrop(canvas); return b && b.colours > 1 ? b : null; }, 6000);
  assert.ok(drawn, "the mock Canvas shows the pattern");
  // Strength: bold lowers the overlay, subtle raises it.
  await page.locator("#patternStrength").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal((await waitForSettings((x) => x.look.background.overlayOpacity === 0.15)).look.background.overlayOpacity, 0.15);
  assert.equal(await until(async () => (await backdrop(canvas)).overlayOpacity === "0.15"), true);
  assert.equal(await page.locator("#patternStrength").getAttribute("aria-valuetext"), "Bold");
  // Theme colours off repaints in a neutral ink, and a wash is a new picture.
  await page.locator("#patternTheme").click();
  const neutral = await until(async () => { const x = await storedImage(); return x && x.dataUrl !== img.dataUrl ? x : null; }, 6000);
  assert.ok(neutral && neutral.pattern === "dots", "theme colours off repaints");
  await page.locator("#patternBox label", { hasText: "Aurora" }).click();
  const wash = await until(async () => { const x = await storedImage(); return x && x.pattern === "aurora" ? x : null; }, 6000);
  assert.ok(wash && wash.bytes <= 20 * 1024);
  // Remove image removes the pattern and the picker forgets it.
  await page.locator("#bgRemove").click();
  assert.equal(await until(async () => (await storedImage()) === null), true);
  assert.equal(await until(async () => !(await page.locator("#patternBox input[value=aurora]").isChecked())), true);
  assert.equal(await until(async () => (await canvas.evaluate(() => document.querySelector("#coBackdropHost"))) === null || (await backdrop(canvas)) === null), true);
  // A quiz page never draws it.
  await page.locator("#patternBox label", { hasText: "Grid" }).click();
  await until(storedImage, 6000);
  const quiz = await env.ctx.newPage();
  await quiz.goto(base + "/courses/1/quizzes/2/take");
  // Easel's scripts never run on a quiz page (the course page above, with
  // the same settings, drew the pattern), so there is no state to wait for:
  // wait for the page to load, give scripts a moment, then check.
  await quiz.waitForLoadState("load");
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(await quiz.evaluate(() => document.documentElement.hasAttribute("data-co-state")), false);
  assert.equal(await quiz.evaluate(() => document.querySelector("#coBackdropHost")), null);
  await quiz.close();
  assert.deepEqual(errors, []);
  await page.close();
  await canvas.close();
});

test("patterns: the newest pick wins, a replaced photo comes back, and the pattern follows the page into dark mode", async () => {
  await setSettings(env.sw, { look: { background: { enabled: true, opacity: 1, overlayOpacity: 0.2 } } });
  const page = await openSettings();
  // A photo of the student's own first.
  const photo = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d");
    g.fillStyle = "#3e7c6b";
    g.fillRect(0, 0, 320, 200);
    const dataUrl = c.toDataURL("image/webp", 0.8);
    return { dataUrl, w: 320, h: 200, bytes: Math.round(dataUrl.length * 0.75) };
  });
  await setLocal(env.sw, { backgroundImage: photo });
  const { page: canvas, errors } = await openPage(env, base + "/courses/1");
  await page.locator("#patternBox summary").click();
  // Three quick arrow presses: only the last tile is kept, and it stays checked.
  await page.locator("#patternBox input[value=dots]").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const last = await until(async () => { const x = await storedImage(); return x && x.pattern === "grain" ? x : null; }, 6000);
  assert.ok(last, "the newest pick is stored");
  await new Promise((r) => setTimeout(r, 600));
  assert.equal((await storedImage()).pattern, "grain");
  assert.equal(await page.locator("#patternBox input[value=grain]").isChecked(), true);
  // The photo it replaced comes back, with its own settings.
  assert.equal(await until(() => page.locator("#patternUndo").isVisible()), true);
  await page.locator("#patternUndo").click();
  const back = await until(async () => { const x = await storedImage(); return x && !x.pattern ? x : null; }, 6000);
  assert.equal(back.dataUrl, photo.dataUrl);
  assert.equal((await waitForSettings((x) => x.look.background.overlayOpacity === 0.2)).look.background.overlayOpacity, 0.2);
  assert.equal(await page.locator("#patternUndo").isVisible(), false);
  // A pattern is see through and sits on the page colour Canvas has now.
  await page.locator("#patternBox label", { hasText: "Dots" }).click();
  await until(async () => { const x = await storedImage(); return x && x.pattern === "dots" ? x : null; }, 6000);
  const shade = () => canvas.evaluate(() => {
    const host = document.querySelector("#coBackdropHost");
    const c = host;
    if (!c || !c.style.background) return null;
    const m = getComputedStyle(c).backgroundColor.match(/\d+/g).map(Number);
    return { inline: c.style.background, sum: m[0] + m[1] + m[2] };
  });
  const light = await until(shade, 6000);
  assert.ok(light && /var\(--co-bg/.test(light.inline), JSON.stringify(light));
  assert.ok(light.sum > 600, "light page under the pattern: " + light.sum);
  const s = await getSettings();
  s.appearance.mode = "on";
  await env.sw.evaluate((x) => chrome.storage.local.set({ settings: x }), s);
  const dark = await until(async () => { const x = await shade(); return x && x.sum < 150 ? x : null; }, 6000);
  assert.ok(dark, "dark page under the pattern");
  assert.deepEqual(errors, []);
  await page.close();
  await canvas.close();
});

test("patterns: the picker shows the stored strength and ink, and a new theme keeps them", async () => {
  await setSettings(env.sw, {});
  let page = await openSettings();
  await page.locator("#patternBox summary").click();
  await page.locator("#patternBox label", { hasText: "Dots" }).click();
  await until(async () => { const x = await storedImage(); return x && x.pattern === "dots" ? x : null; }, 6000);
  await page.locator("#patternStrength").focus();
  await page.keyboard.press("ArrowRight");
  await waitForSettings((x) => x.look.background.overlayOpacity === 0.15);
  await page.locator("#patternTheme").click();
  const neutral = await until(async () => { const x = await storedImage(); return x && x.neutral === true ? x : null; }, 6000);
  assert.ok(neutral);
  await page.close();
  page = await openSettings();
  await page.locator("#patternBox summary").click();
  assert.equal(await until(async () => (await page.locator("#patternStrength").getAttribute("aria-valuetext")) === "Bold"), true);
  assert.equal(await page.locator("#patternTheme").isChecked(), false);
  // Another accent: a neutral pattern is not repainted, and nothing resets.
  const s = await getSettings();
  s.theme.colours.accent = "#a83c5a";
  await env.sw.evaluate((x) => chrome.storage.local.set({ settings: x }), s);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal((await storedImage()).dataUrl, neutral.dataUrl);
  assert.equal((await getSettings()).look.background.overlayOpacity, 0.15);
  // With theme colours on, a new accent swaps only the picture.
  await page.locator("#patternTheme").click();
  const themed = await until(async () => { const x = await storedImage(); return x && x.neutral === false ? x : null; }, 6000);
  const s2 = await getSettings();
  s2.look.background.blur = 4;
  s2.theme.colours.accent = "#1f7a6d";
  await env.sw.evaluate((x) => chrome.storage.local.set({ settings: x }), s2);
  const again = await until(async () => { const x = await storedImage(); return x && x.dataUrl !== themed.dataUrl ? x : null; }, 6000);
  assert.ok(again, "repainted for the new accent");
  const after = await getSettings();
  assert.equal(after.look.background.blur, 4);
  assert.equal(after.look.background.overlayOpacity, 0.15);
  await page.close();
});

test("patterns: every one paints under the size cap, the same colours give the same picture, and dark mode draws dark ink", async () => {
  await setSettings(env.sw, {});
  const page = await openSettings();
  const sizes = await page.evaluate(async () => {
    const P = globalThis.CO.patterns;
    const out = [];
    for (const x of P.ALL) {
      const a = await P.paint(x.id, "#ffffff", "#2f6fb0", true);
      const b = await P.paint(x.id, "#ffffff", "#2f6fb0", true);
      out.push({ id: x.id, bytes: a.bytes, same: a.dataUrl === b.dataUrl, ok: /^data:image\/webp;base64,/.test(a.dataUrl) && a.w === (x.kind === "wash" ? P.W / 2 : P.W) && a.h === (x.kind === "wash" ? P.H / 2 : P.H) });
    }
    return out;
  });
  for (const s of sizes) {
    assert.ok(s.ok && s.bytes <= 20 * 1024, JSON.stringify(s));
    assert.equal(s.same, true, s.id);
  }
  await page.close();
  // In dark mode the pattern is drawn from the dark colours.
  await setSettings(env.sw, { appearance: { mode: "on" } });
  const dark = await openSettings();
  await dark.locator("#patternBox summary").click();
  await dark.locator("#patternBox label", { hasText: "Plain tint" }).click();
  const s = await waitForSettings((x) => x.look.background.enabled);
  assert.ok(require("../helpers/load.js").loadCO(["core/ns.js", "core/colour.js"]).colour.luminance(s.look.background.overlayColour) < 0.1, s.look.background.overlayColour);
  await dark.close();
});

test("patterns: the picker works in the 420 pixel drawer by keyboard and passes the accessibility audit", async () => {
  const { page: canvas, frame, errors } = await openDrawer();
  // The Background image section lives on the Themes tab with the rest of Look.
  const summary = frame.locator("#patternBox summary");
  await summary.scrollIntoViewIfNeeded();
  await summary.focus();
  await canvas.keyboard.press("Enter");
  const wide = await frame.evaluate(() => [...document.querySelectorAll("#patternBox *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length);
  assert.equal(wide, 0);
  const perRow = await frame.evaluate(() => {
    const tops = [...document.querySelectorAll(".patternTile")].map((t) => Math.round(t.getBoundingClientRect().top));
    return tops.filter((t) => t === tops[0]).length;
  });
  assert.ok(perRow >= 3, "tiles a row: " + perRow);
  await frame.locator("#patternBox input[value=dots]").focus();
  await canvas.keyboard.press("ArrowRight");
  assert.equal(await frame.locator("#patternBox input[value=grid]").isChecked(), true);
  assert.equal((await until(storedImage, 6000)).pattern, "grid");
  const { problems } = await audit(frame, { scope: "patterns drawer", roots: ["#patternBox"], rules: ["name", "label", "role", "tabindex", "contrast", "target", "live", "ariaLabel"] });
  assert.deepEqual(problems, []);
  assert.deepEqual(errors, []);
  await canvas.close();
  const page = await openSettings();
  await page.locator("#patternBox summary").click();
  const full = await audit(page, { scope: "patterns", roots: ["#patternBox"], start: { before: "#patternBox" } });
  assert.deepEqual(full.problems, []);
  await page.emulateMedia({ colorScheme: "dark" });
  assert.deepEqual((await audit(page, { scope: "patterns dark", roots: ["#patternBox"], rules: ["contrast"] })).problems, []);
  await page.close();
});
