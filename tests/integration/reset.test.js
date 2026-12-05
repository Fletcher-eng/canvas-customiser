"use strict";
// Master reset, safe mode for custom code, and the health report.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");
const { openPage } = require("../helpers/widgets.js");

const HOST = "canvas.myschool.test";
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

const ids = () => env.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts().then((l) => l.map((s) => s.id).sort()));

// The real userScripts API cannot be switched on here, so the service
// worker gets a stand in that records what Easel registers and runs.
async function fakeUserScripts() {
  await env.sw.evaluate(() => {
    const regs = new Map();
    globalThis.__fakeRegs = regs;
    globalThis.__ran = [];
    const fake = {
      getScripts: async () => [...regs.values()],
      configureWorld: async () => {},
      register: async (list) => { for (const r of list) regs.set(r.id, r); },
      unregister: async (f) => { for (const id of (f && f.ids) || [...regs.keys()]) regs.delete(id); },
      execute: async (o) => {
        const [tab] = await chrome.tabs.query({}).then((l) => l.filter((t) => t.id === o.target.tabId));
        globalThis.__ran.push({ target: o.target, world: o.world, code: o.js[0].code, url: tab ? tab.url : "" });
        return [];
      },
    };
    // Easel reads CO.ext, which is the browser namespace where Chrome has one.
    for (const api of new Set([chrome, CO.ext])) {
      Object.defineProperty(api, "userScripts", { value: fake, configurable: true, writable: true });
      api.permissions.contains = async (p) => Boolean(p && p.permissions && p.permissions[0] === "userScripts");
    }
  });
}
const fakeIds = () => env.sw.evaluate(() => [...globalThis.__fakeRegs.keys()]);
const ran = () => env.sw.evaluate(() => globalThis.__ran);

async function openOptions() {
  const options = await env.ctx.newPage();
  options.on("dialog", (d) => d.accept());
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#masterReset").waitFor();
  return options;
}

const SCRIPT = { id: "abcd1234", name: "Helper", enabled: true, pages: ["*"], code: "console.log(1)" };

// Review part 3 I2: scripts are sent by the worker to a page whose gate is
// open, never registered to decide for themselves.
test("custom scripts run only in pages whose gate is open, and safe mode stops them and custom CSS", async () => {
  await fakeUserScripts();
  await setSettings(env.sw, { custom: { cssEnabled: true, jsEnabled: true } });
  await setLocal(env.sw, {
    customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "body{outline:3px solid red}" }],
    userScriptsData: [SCRIPT],
  });
  const { page } = await openPage(env, base + "/");
  assert.equal(await waitFor(async () => (await ran()).length, 1, 4000), 1);
  const [first] = await ran();
  assert.equal(first.world, "USER_SCRIPT");
  assert.equal(first.target.documentIds.length, 1);
  assert.equal(typeof first.target.documentIds[0], "string");
  assert.ok(first.code.includes("console.log(1)"));
  assert.ok(first.code.includes("coState"));
  assert.deepEqual(await fakeIds(), [], "nothing is registered");
  const outline = () => page.evaluate(() => getComputedStyle(document.body).outlineStyle);
  assert.equal(await waitFor(outline, "solid", 3000), "solid");

  // Tool pages, quiz pages (also with a shard course id) never get the code.
  for (const p of ["/courses/1/assignments/2?fixture=toolLaunch&now=1", "/courses/12~345/assignments/6?fixture=toolLaunch&now=1", "/courses/1/quizzes/2/take"]) {
    const other = await openPage(env, base + p);
    await other.page.waitForTimeout(1200);
    assert.equal((await ran()).length, 1, p);
    await other.page.close();
  }

  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(outline, "none", 3000), "none");
  const safe = await openPage(env, base + "/");
  await safe.page.waitForTimeout(1200);
  assert.equal((await ran()).length, 1, "safe mode runs nothing");
  await safe.page.close();
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(outline, "solid", 3000), "solid");
  const again = await openPage(env, base + "/");
  assert.equal(await waitFor(async () => (await ran()).length, 2, 4000), 2);
  await again.page.close();
  await page.close();
});

test("master reset needs RESET typed exactly, clears every key and leaves a new install", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  await fakeUserScripts();
  await setSettings(env.sw, { domains: [HOST], theme: { colours: { bg: "#112233" } }, custom: { jsEnabled: true } });
  await setLocal(env.sw, {
    widgetData: { abcd1234: { text: "my note" } },
    themeLibrary: [{ id: "theme001", name: "Mine" }],
    feedSecrets: { feed0001: "https://feeds.myschool.test/secret.ics" },
    customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "body{outline:3px solid red}" }],
    userScriptsData: [SCRIPT],
    profiles: { prof0001: { name: "P", settings: {} } },
  });
  // Review part 3 W4: cached Canvas answers (grades, search) go too.
  await env.sw.evaluate(() => chrome.storage.session.set({ "apiCache:https://x/api/v1/courses": { ts: 1, data: [{ total_scores: 1 }] } }));
  const options = await openOptions();
  assert.equal((await options.evaluate(() => chrome.runtime.sendMessage({ type: "domains:sync" }))).ok, true);
  assert.deepEqual(await ids(), ["coEarly:" + HOST, "coIdle:" + HOST]);
  // An older Easel's registration is removed too.
  await env.sw.evaluate(() => globalThis.__fakeRegs.set("coUser:old00000", { id: "coUser:old00000" }));
  const { page } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)", 3000), "rgb(17, 34, 51)");

  // The backup button downloads a settings file.
  const [dl] = await Promise.all([options.waitForEvent("download"), options.locator("#masterBackup").click()]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelReset")), "backup.json");
  await dl.saveAs(file);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).app, "easel");

  // Nothing happens until the word is exact.
  await options.locator("#masterResetWord").fill("reset");
  assert.equal(await options.locator("#masterReset").isDisabled(), true);
  await options.evaluate(() => document.getElementById("masterReset").click());
  await options.waitForTimeout(300);
  assert.ok(await getLocal(env.sw, "customCss"), "nothing was cleared for the wrong word");
  // Gallery favourites live outside CO.KEYS and must go too.
  await env.sw.evaluate(() => chrome.storage.local.set({ galleryFavourites: ["midnight"] }));
  await options.locator("#masterResetWord").fill("RESET");
  await options.locator("#masterReset").click();
  assert.equal(await waitFor(async () => /new install/.test(await options.locator("#masterStatus").textContent()), true, 5000), true);

  const all = await env.sw.evaluate(() => chrome.storage.local.get(null));
  const left = Object.keys(all).filter((k) => !["health", "themeCache"].includes(k)).sort();
  assert.deepEqual(left, ["settings"], JSON.stringify(Object.keys(all)));
  assert.equal(all.settings.domains.length, 0);
  assert.equal(all.settings.custom.jsEnabled, false);
  assert.deepEqual(await env.sw.evaluate(() => chrome.storage.session.get(null)), {});
  assert.equal(await waitFor(async () => (await ids()).length, 0, 3000), 0);
  assert.equal(await waitFor(async () => (await fakeIds()).length, 0, 3000), 0);
  assert.equal(await waitFor(() => getBg(page), "rgb(250, 250, 250)", 3000), "rgb(250, 250, 250)");
  await page.close();
  await options.close();
});

test("the health report has the version and feature lines, and no address or course name", async () => {
  await setSettings(env.sw, {});
  const { page } = await openPage(env, base + "/courses/101/grades?fixture=canvasLayout");
  assert.equal(await waitFor(async () => Boolean(await getLocal(env.sw, "health")), true, 9000), true);
  await page.close();
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.getByRole("button", { name: "Copy health report" }).click();
  const text = await waitFor(async () => popup.locator("#healthReportText").inputValue(), "never", 2000);
  assert.match(text, /Easel version: \d+\.\d+\.\d+/);
  assert.match(text, /Browser: Chrome \d+/);
  assert.match(text, /Page: grades/);
  assert.match(text, /theme: ok/);
  assert.match(text, /Safe mode: off/);
  assert.ok(!text.includes("127.0.0.1"));
  for (const name of ["Biology", "Algebra", "Physics", "courses/101"]) assert.ok(!text.includes(name), name);
  await popup.close();
});
