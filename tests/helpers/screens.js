"use strict";
// node tests/helpers/screens.js [outDir] [names] [scale]
// Takes screenshots of the widgets on the mock Canvas dashboard (not the real
// Canvas) at device scale 2 (or 1), for a person to look at. Not a test and not
// shipped: it lives under tests so the package never sees it.
const fs = require("node:fs");
const path = require("node:path");
const { startServers } = require("./server.js");
const { launch, setSettings, setLocal, clearLocal } = require("./harness.js");
const { loadCO, plain } = require("./load.js");
const LOOKS = loadCO(["core/ns.js", "core/colour.js", "widgets/looks.js", "options/lookFiles.js"]).widgetLooks;
// The widgets settings one click on a look card would save.
const lookOf = (name) => plain(LOOKS.apply({}, name));

const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "..", "dist", "screens"));
const ONLY = process.argv[3] && process.argv[3] !== "all" ? new Set(process.argv[3].split(",")) : null;
// Scale 1 gives small files for docs/screens; 2 is sharper for looking.
const SCALE = Number(process.argv[4]) === 1 ? 1 : 2;

const STARTER = [
  { id: "shot0001", type: "clock", col: 0, row: 0, cols: 3, rows: 3 },
  { id: "shot0002", type: "nextDue", col: 3, row: 0, cols: 5, rows: 3, config: { showFeeds: false } },
  { id: "shot0003", type: "todo", col: 8, row: 0, cols: 4, rows: 6, config: { showFeeds: false } },
  { id: "shot0004", type: "courseCards", col: 0, row: 3, cols: 8, rows: 3, config: { columns: 3 } },
];
const RICH = [
  ...STARTER,
  { id: "shot0005", type: "gpa", col: 0, row: 6, cols: 4, rows: 4 },
  { id: "shot0006", type: "notes", col: 4, row: 6, cols: 4, rows: 4 },
  { id: "shot0007", type: "bookmarks", col: 8, row: 6, cols: 4, rows: 2 },
  { id: "shot0008", type: "countdown", col: 8, row: 8, cols: 4, rows: 2, config: { label: "Biology exam", target: "" } },
];
// The Right rail starter: a wide clock over the courses, Next due and To do in the rail.
const RAIL = [
  { id: "shot0011", type: "clock", col: 0, row: 0, cols: 12, rows: 2 },
  { id: "shot0012", type: "courseCards", col: 0, row: 2, cols: 12, rows: 3, config: { columns: 3 } },
  { id: "shot0013", type: "nextDue", col: 0, row: 0, cols: 4, rows: 3, rail: true, config: { showFeeds: false } },
  { id: "shot0014", type: "todo", col: 0, row: 3, cols: 4, rows: 6, rail: true, config: { showFeeds: false } },
];
const RADII = ["sharp", "soft", "round", "pill"];
const STYLES = ["flat", "outlined", "raised", "glass", "gradient"];
const lookItems = (key, list) => list.map((v, i) => ({ id: "look" + String(i).padStart(4, "0"), type: "nextDue", col: (i % 3) * 4, row: Math.floor(i / 3) * 3, cols: 4, rows: 3, config: { showFeeds: false, label: v, look: { [key]: v } } }));
const VIEWS = ["list", "cards", "chips"].map((view, i) => ({ id: "view" + String(i).padStart(4, "0"), type: "todo", col: i * 4, row: 0, cols: 4, rows: 8, config: { showFeeds: false, view, check: ["circle", "rounded", "square"][i] } }));
// Every widget type once, each alone in its own cell with space around it.
const GALLERY = [
  { id: "gal00001", type: "clock", col: 0, row: 0, cols: 3, rows: 3 },
  { id: "gal00002", type: "countdown", col: 4, row: 0, cols: 3, rows: 3, config: { label: "Biology exam", target: "" } },
  { id: "gal00003", type: "nextDue", col: 8, row: 0, cols: 4, rows: 3, config: { showFeeds: false } },
  { id: "gal00004", type: "todo", col: 0, row: 4, cols: 4, rows: 6, config: { showFeeds: false } },
  { id: "gal00005", type: "courseCards", col: 5, row: 4, cols: 7, rows: 3, config: { columns: 3 } },
  { id: "gal00006", type: "gpa", col: 5, row: 8, cols: 3, rows: 4 },
  { id: "gal00007", type: "notes", col: 9, row: 8, cols: 3, rows: 3 },
  { id: "gal00008", type: "bookmarks", col: 0, row: 11, cols: 4, rows: 2 },
  { id: "gal00009", type: "agenda", col: 5, row: 13, cols: 4, rows: 4, config: { showFeeds: false } },
  { id: "gal00010", type: "gradeTrend", col: 0, row: 14, cols: 4, rows: 3 },
  { id: "gal00011", type: "whatIf", col: 9, row: 12, cols: 3, rows: 5 },
];
const items = (list) => list.map((i) => ({ showOn: "dashboard", opacity: 1, config: {}, ...i }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const servers = await startServers();
  const env = await launch({ deviceScaleFactor: SCALE });
  const base = "http://127.0.0.1:" + servers.httpPort;
  const now = Date.now() + 30000;
  await servers.setState({ plannerFixture: "plannerNext", nowMs: now });
  const page = await env.ctx.newPage();
  page.on("pageerror", (e) => console.log("page error", e.message));
  page.on("console", (m) => { if (/Easel/.test(m.text())) console.log("console", m.text()); });

  async function shot(name, patch, { width = 1280, height = 900, edit = false, full = false, before, motion = "reduce", local } = {}) {
    if (ONLY && !ONLY.has(name)) return;
    // Small docs copies: one screen, a little narrower, never full page.
    if (SCALE === 1) {
      width = Math.min(width, 1180);
      height = Math.min(height, 760);
      full = false;
    }
    await clearLocal(env.sw);
    const later = new Date(now + 5 * 86400000);
    const pad = (n) => String(n).padStart(2, "0");
    const target = later.getFullYear() + "-" + pad(later.getMonth() + 1) + "-" + pad(later.getDate()) + "T09:00";
    const p = JSON.parse(JSON.stringify(patch).replace(/"target":""/g, '"target":"' + target + '"'));
    await setSettings(env.sw, { layout: { backToTop: false }, ...p });
    if (local) await setLocal(env.sw, typeof local === "function" ? local() : local);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto(base + "/?fixture=dashboard");
    await page.waitForFunction(() => document.getElementById("coWidgetsHost"), null, { timeout: 8000 });
    await sleep(2200);
    if (edit) {
      await page.locator("[data-co=edit]").click();
      await sleep(400);
    }
    if (before) await before(page);
    const file = path.join(OUT, name + ".png");
    await page.screenshot({ path: file, fullPage: full });
    console.log("wrote", file);
  }

  // Stage 10 baseline and looks: the two starters, every widget, Customise and the options panel.
  const DARK = { appearance: { mode: "on", preset: "dark" } };
  const W0 = (list, extra) => ({ widgets: { items: items(list), ...(extra || {}) } });
  for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
    await shot("s10band" + suffix, { ...W0(STARTER), ...extra }, { height: 820 });
    await shot("s10rail" + suffix, { ...W0(RAIL), ...extra }, { height: 900 });
    await shot("s10gallery" + suffix, { ...W0(GALLERY), ...extra }, { full: true });
    await shot("s10edit" + suffix, { ...W0(STARTER), ...extra }, { edit: true, height: 820 });
  }
  for (const look of ["calm", "minimal", "cosy", "vivid", "glass"]) {
    for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
      await shot("s10look_" + look + suffix, { ...W0(STARTER, lookOf(look)), ...extra }, { height: 820 });
    }
  }
  async function optionsShot(name, patch, open, { scrollTo = "widgetsHeading", before, local, hash = "" } = {}) {
    if (ONLY && !ONLY.has(name)) return;
    await clearLocal(env.sw);
    await setSettings(env.sw, patch);
    if (local) await setLocal(env.sw, local);
    const op = await env.ctx.newPage();
    await op.setViewportSize({ width: 900, height: 1100 });
    // The options page follows the system colour scheme, not the Canvas preset.
    await op.emulateMedia({ reducedMotion: "reduce", colorScheme: /Dark/.test(name) ? "dark" : "light" });
    await op.goto("chrome-extension://" + env.extId + "/options/options.html" + hash);
    await sleep(800);
    if (open) await op.evaluate(() => { for (const d of document.querySelectorAll("#widgetsHeading ~ details, #widgetsHeading ~ * details")) d.open = true; });
    await op.evaluate((id) => document.getElementById(id).scrollIntoView(), scrollTo);
    if (before) await before(op);
    await sleep(300);
    const file = path.join(OUT, name + ".png");
    await op.screenshot({ path: file });
    console.log("wrote", file);
    await op.close();
  }
  // Stage 11: class progress in each shape, Calm and Vivid, narrow rails,
  // the code boxes, the Per course panel and Quick setup.
  const SHAPES = ["ring", "donut", "square", "bar", "dots", "none"];
  const PROG = { progress: "on", timeframe: "2weeks", showFeeds: false };
  const shapeItems = SHAPES.map((shape, i) => ({ id: "ring" + String(i).padStart(4, "0"), type: "todo", col: (i % 3) * 4, row: Math.floor(i / 3) * 6, cols: 4, rows: 6, config: { ...PROG, shape, title: "To do, " + shape } }));
  const railTodo = () => [{ id: "nrw00001", type: "todo", col: 0, row: 0, cols: 4, rows: 9, rail: true, config: { ...PROG, streak: true } }, { id: "nrw00002", type: "clock", col: 0, row: 0, cols: 6, rows: 2 }];
  for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
    await shot("s11shapesCalm" + suffix, { ...W0(shapeItems, lookOf("calm")), ...extra }, { height: 940 });
    await shot("s11shapesVivid" + suffix, { ...W0(shapeItems, lookOf("vivid")), ...extra }, { height: 940 });
    await shot("s11rail225" + suffix, { ...W0(railTodo(), { ...lookOf("calm"), railWidth: 240 }), ...extra }, { height: 820 });
    await shot("s11rail320" + suffix, { ...W0(railTodo(), { ...lookOf("calm"), railWidth: 336 }), ...extra }, { height: 820 });
  }
  const picture = async (op) => op.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 270;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 480, 270);
    grad.addColorStop(0, "#3e7c6b");
    grad.addColorStop(1, "#d9c27a");
    g.fillStyle = grad;
    g.fillRect(0, 0, 480, 270);
    g.fillStyle = "rgba(255,255,255,.35)";
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(60 + i * 80, 200 - i * 18, 26 + i * 4, 0, 7); g.fill(); }
    return c.toDataURL("image/webp", 0.8);
  });
  if (!ONLY || [...ONLY].some((n) => n.startsWith("s11"))) {
    const tmp = await env.ctx.newPage();
    await tmp.goto("chrome-extension://" + env.extId + "/options/options.html");
    const url = await picture(tmp);
    await tmp.close();
    const pics = { coursePictures: { 101: { dataUrl: url, w: 480, h: 270, bytes: Math.round(url.length * 0.75) } } };
    const nick = { courses: { names: { 101: "Plants and cells" } } };
    const cards = [{ id: "pic00001", type: "courseCards", col: 0, row: 0, cols: 8, rows: 3, config: { columns: 3, showGrades: "hover" } }];
    for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
      await setLocal(env.sw, pics);
      await shot("s11cards" + suffix, { ...W0(cards), ...nick, ...extra }, { height: 520, before: async () => { await setLocal(env.sw, pics); await sleep(900); } });
      await optionsShot("s11perCourse" + suffix, { ...nick, setup: { done: true }, ...extra }, false, { scrollTo: "courseMapHeading", local: pics });
      await optionsShot("s11themeCode" + suffix, { setup: { done: true }, theme: { colours: { accent: "#2f6f5e" } }, ...extra }, false, {
        scrollTo: "themeCodeBox",
        before: async (op) => {
          await op.locator("#code_themeCopy").click();
          await sleep(300);
          await op.locator("#code_themeCheck").click();
          await sleep(300);
        },
      });
      await optionsShot("s11setupBanner" + suffix, { ...W0(STARTER), ...extra }, false, { scrollTo: "setupBanner" });
      await optionsShot("s11setup" + suffix, { ...W0(STARTER), ...extra }, false, { scrollTo: "quickSetup", hash: "#setup" });
    }
  }
  // Stage 12: concentric rings in narrow and wide rails, the theme gallery,
  // and the Customise drawer over Canvas on each of its tabs.
  const ringsRail = () => [{ id: "rng00001", type: "todo", col: 0, row: 0, cols: 4, rows: 9, rail: true, config: { ...PROG, shape: "rings" } }, { id: "rng00002", type: "clock", col: 0, row: 0, cols: 6, rows: 2 }];
  const openPanel = (tab, away) => async (pg) => {
    await pg.locator("[data-co=customise]").click();
    await pg.waitForFunction(() => {
      const h = document.querySelector("[data-co-test=customise]");
      const f = h && h.shadowRoot && h.shadowRoot.querySelector("iframe");
      return f && f.style.visibility === "visible";
    }, null, { timeout: 6000 });
    const frame = pg.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));
    if (tab) await frame.getByRole("tab", { name: tab }).click();
    if (away) await pg.locator("[data-co-test=customise]").locator("button.peek").click();
    await sleep(500);
  };
  for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
    await shot("s12rings225" + suffix, { ...W0(ringsRail(), { ...lookOf("calm"), railWidth: 240 }), ...extra }, { height: 820 });
    await shot("s12rings320" + suffix, { ...W0(ringsRail(), { ...lookOf("calm"), railWidth: 336 }), ...extra }, { height: 820 });
    await optionsShot("s12gallery" + suffix, { setup: { done: true }, ...extra }, false, { scrollTo: "themesHeading" });
    await shot("s12panel" + suffix, { ...W0(STARTER), ...extra }, { height: 820, before: openPanel(null) });
  }
  for (const tab of ["Look", "Widgets", "Layout", "Courses", "Other"]) {
    await shot("s12panel" + tab, W0(STARTER), { height: 820, before: openPanel(tab) });
  }
  await shot("s12panelAway", W0(STARTER), { height: 820, before: openPanel(null, true) });

  // Stage 13: the fixed nits, the theme maker closed and open, the pattern
  // picker, the gallery of sixty, in the page and in the drawer.
  const openMaker = async (where) => {
    await where.locator("#makerBox summary").click();
    await where.locator("#makerBox summary").scrollIntoViewIfNeeded();
    await where.evaluate(() => document.getElementById("makerBox").scrollIntoView());
  };
  const openPatterns = (pick) => async (where) => {
    await where.locator("#patternBox summary").click();
    if (pick) {
      await where.locator("#patternBox label", { hasText: pick }).click();
      await sleep(900);
    }
    await where.evaluate(() => document.getElementById("patternBox").scrollIntoView());
  };
  const inDrawer = (tab, then) => async (pg) => {
    await openPanel(tab)(pg);
    const frame = pg.frames().find((f) => /options\/embed\.html\?nonce=/.test(f.url()));
    if (then) await then(frame);
    await sleep(400);
  };
  for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
    await optionsShot("s13gallery" + suffix, { setup: { done: true }, ...extra }, false, { scrollTo: "themesHeading" });
    await optionsShot("s13makerClosed" + suffix, { setup: { done: true }, ...extra }, false, { scrollTo: "galleryMore" });
    await optionsShot("s13maker" + suffix, { setup: { done: true }, ...extra }, false, { scrollTo: "galleryMore", before: openMaker });
    await optionsShot("s13patterns" + suffix, { setup: { done: true }, ...extra }, false, { scrollTo: "lookHeading", before: openPatterns("Dots") });
    await shot("s13drawerGallery" + suffix, { ...W0(STARTER), ...extra }, { height: 820, before: inDrawer(null) });
    await shot("s13drawerMaker" + suffix, { ...W0(STARTER), ...extra }, { height: 820, before: inDrawer(null, openMaker) });
    await shot("s13drawerPatterns" + suffix, { ...W0(STARTER), ...extra }, { height: 820, before: inDrawer(null, openPatterns(null)) });
  }
  // Themes on the mock Canvas: a light and dark pair, an Accessible theme,
  // and a pattern. Settings come from the options page's own code.
  if (!ONLY || [...ONLY].some((n) => /^s13(pair|accessible|patternCanvas)/.test(n))) {
    const tmp = await env.ctx.newPage();
    await tmp.goto("chrome-extension://" + env.extId + "/options/options.html");
    await sleep(500);
    const made = await tmp.evaluate(async () => {
      const use = (id) => {
        const s = CO.themeLib.applyToSettings(CO.schema.defaults(), CO.galleryThemes.get(id).theme);
        return { theme: s.theme, appearance: s.appearance, look: s.look };
      };
      const seaside = use("seaside");
      const img = await CO.patterns.paint("dots", seaside.theme.colours.bg, seaside.theme.colours.accent, true);
      return { seaside, clearBlue: use("clearBlue"), img: { ...img, pattern: "dots" } };
    });
    await tmp.close();
    const dev = (dark) => ({ appearance: { ...made.seaside.appearance, mode: dark ? "on" : "off" } });
    const withPattern = { ...made.seaside, look: { ...made.seaside.look, background: { ...made.seaside.look.background, enabled: true, blur: 0, opacity: 1, fit: "cover", overlayColour: made.seaside.theme.colours.bg, overlayOpacity: 0.35 } } };
    const pattern = async () => { await setLocal(env.sw, { backgroundImage: made.img }); await sleep(900); };
    await shot("s13pair", { ...W0(STARTER), ...made.seaside, ...dev(false) }, { height: 820 });
    await shot("s13pairDark", { ...W0(STARTER), ...made.seaside, ...dev(true) }, { height: 820 });
    await shot("s13accessible", { ...W0(STARTER), ...made.clearBlue }, { height: 820 });
    await shot("s13patternCanvas", { ...W0(STARTER), ...withPattern }, { height: 820, before: pattern });
  }

  // Stage 15: the focus timer, Ready, focusing, on a break, at 2 by 2 and
  // with its gear form open, in light and dark. Times come from saved data.
  const FOCUS = [{ id: "focus001", type: "focus", col: 0, row: 0, cols: 3, rows: 3 }, ...STARTER.slice(1)];
  const SMALL = [{ id: "focus001", type: "focus", col: 0, row: 0, cols: 2, rows: 2 }, ...STARTER.slice(1).map((i) => (i.col === 3 ? { ...i, col: 2, cols: 6 } : i))];
  const day = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const timer = (state) => () => ({ widgetData: { focus001: { day: day(), ...state(Date.now()) } } });
  const focusing = timer((t) => ({ phase: "focus", end: t + 18 * 60000 + 26000, round: 2, done: 2 }));
  const onBreak = timer((t) => ({ phase: "short", end: t + 3 * 60000 + 42000, round: 3, done: 3, fin: "focus" }));
  const gear = async (pg) => {
    await pg.locator('[data-id="focus001"] [data-co=gear]').click();
    await sleep(500);
  };
  for (const [suffix, extra] of [["", {}], ["Dark", DARK]]) {
    await shot("s15ready" + suffix, { ...W0(FOCUS), ...extra }, { height: 820 });
    await shot("s15focusing" + suffix, { ...W0(FOCUS), ...extra }, { height: 820, local: focusing });
    await shot("s15break" + suffix, { ...W0(FOCUS), ...extra }, { height: 820, local: onBreak });
    await shot("s15small" + suffix, { ...W0(SMALL), ...extra }, { height: 820, local: focusing });
    await shot("s15gear" + suffix, { ...W0(FOCUS), ...extra }, { height: 900, edit: true, before: gear, local: focusing });
  }

  await optionsShot("s10options", W0(STARTER), false);
  await optionsShot("s10optionsOpen", W0(STARTER), true);
  await optionsShot("s10optionsDark", { ...W0(STARTER), ...DARK }, false);

  await shot("light", { widgets: { items: items(RICH) } }, { full: true });
  await shot("dark", { widgets: { items: items(RICH) }, appearance: { mode: "on", preset: "dark" } }, { full: true });
  for (const preset of ["dim", "amoled", "pastel"]) {
    await shot("dark_" + preset, { widgets: { items: items(STARTER) }, appearance: { mode: "on", preset } }, { height: 700 });
  }
  await shot("edit", { widgets: { items: items(STARTER) } }, {
    edit: true, height: 900,
    before: async (pg) => {
      const bar = pg.locator('[data-id="shot0001"] .bar');
      const b = await bar.boundingBox();
      await pg.mouse.move(b.x + 60, b.y + 15);
      await pg.mouse.down();
      for (let i = 1; i <= 10; i++) await pg.mouse.move(b.x + 60 + i * 30, b.y + 15 + i * 22);
      await sleep(300);
    },
  });
  await shot("empty", { widgets: { items: [] } }, { edit: true, height: 700 });
  await shot("narrow900", { widgets: { items: items(STARTER) } }, { width: 900, height: 1000, full: true });
  await shot("narrow500", { widgets: { items: items(STARTER) } }, { width: 500, height: 1000, full: true });
  await shot("palette", { widgets: { items: items(STARTER) } }, {
    edit: true,
    before: async (pg) => {
      await pg.locator("[data-co=add]").click();
      await sleep(300);
    },
  });
  await shot("rail", { widgets: { items: items(RAIL) } }, { full: true });
  await shot("railDark", { widgets: { items: items(RAIL) }, appearance: { mode: "on", preset: "dark" } }, { full: true });
  await shot("railScrolled", { widgets: { items: items(RAIL) } }, { height: 700, before: async (pg) => { await pg.mouse.wheel(0, 400); await sleep(400); } });
  await shot("radius", { widgets: { items: items(lookItems("radius", RADII)) } }, { height: 560 });
  await shot("style", { widgets: { items: items(lookItems("style", STYLES)) } }, { height: 560 });
  await shot("styleDark", { widgets: { items: items(lookItems("style", STYLES)) }, appearance: { mode: "on", preset: "dark" } }, { height: 560 });
  await shot("todoViews", { widgets: { items: items(VIEWS) } }, { height: 760 });
  await shot("todoPeek", { widgets: { items: items(RAIL) } }, {
    height: 800,
    before: async (pg) => {
      await pg.locator('[data-id="shot0014"] .todoRow').nth(2).hover();
      await sleep(400);
    },
  });
  await shot("railEdit", { widgets: { items: items(RAIL) } }, {
    edit: true, height: 900,
    before: async (pg) => {
      const bar = pg.locator('[data-id="shot0011"] .bar');
      const b = await bar.boundingBox();
      const rail = await pg.locator('[data-id="shot0014"]').boundingBox();
      await pg.mouse.move(b.x + 60, b.y + 15);
      await pg.mouse.down();
      const tx = rail.x + 40 - (b.x + 60);
      const ty = rail.y + 60 - (b.y + 15);
      for (let i = 1; i <= 12; i++) await pg.mouse.move(b.x + 60 + (tx * i) / 12, b.y + 15 + (ty * i) / 12);
      await sleep(400);
    },
  });
  await shot("rail900", { widgets: { items: items(RAIL) } }, { width: 900, height: 1000, full: true });
  await shot("railEmpty", { widgets: { items: [] } }, { edit: true, height: 700 });
  await env.close();
  servers.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
