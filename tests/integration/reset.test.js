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
// worker gets a stand in that records what Easel registers.
async function fakeUserScripts() {
  await env.sw.evaluate(() => {
    const regs = new Map();
    globalThis.__fakeRegs = regs;
    const fake = {
      getScripts: async () => [...regs.values()],
      configureWorld: async () => {},
      register: async (list) => { for (const r of list) regs.set(r.id, r); },
      unregister: async (f) => { for (const id of (f && f.ids) || [...regs.keys()]) regs.delete(id); },
    };
    // Easel reads CO.ext, which is the browser namespace where Chrome has one.
    for (const api of new Set([chrome, CO.ext])) {
      Object.defineProperty(api, "userScripts", { value: fake, configurable: true, writable: true });
      api.permissions.contains = async (p) => Boolean(p && p.permissions && p.permissions[0] === "userScripts");
    }
  });
}
const fakeIds = () => env.sw.evaluate(() => [...globalThis.__fakeRegs.keys()]);

async function openOptions() {
  const options = await env.ctx.newPage();
  options.on("dialog", (d) => d.accept());
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#masterReset").waitFor();
  return options;
}

const SCRIPT = { id: "abcd1234", name: "Helper", enabled: true, pages: ["*"], code: "console.log(1)" };

test("safe mode removes custom CSS and the user script registration, and turning it off restores them", async () => {
  await fakeUserScripts();
  await setSettings(env.sw, { custom: { cssEnabled: true, jsEnabled: true } });
  await setLocal(env.sw, {
    customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "body{outline:3px solid red}" }],
    userScriptsData: [SCRIPT],
  });
  assert.equal(await waitFor(async () => (await fakeIds()).join(), "coUser:abcd1234", 3000), "coUser:abcd1234");
  const { page } = await openPage(env, base + "/");
  const outline = () => page.evaluate(() => getComputedStyle(document.body).outlineStyle);
  assert.equal(await waitFor(outline, "solid", 3000), "solid");
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(async () => (await fakeIds()).length, 0, 3000), 0);
  assert.equal(await waitFor(outline, "none", 3000), "none");
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(async () => (await fakeIds()).join(), "coUser:abcd1234", 3000), "coUser:abcd1234");
  assert.equal(await waitFor(outline, "solid", 3000), "solid");
  const reg = await env.sw.evaluate(() => globalThis.__fakeRegs.get("coUser:abcd1234"));
  assert.equal(reg.world, "USER_SCRIPT");
  assert.ok(reg.excludeMatches.includes("https://*/courses/*/quizzes/*/take*"));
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
  const options = await openOptions();
  assert.equal((await options.evaluate(() => chrome.runtime.sendMessage({ type: "domains:sync" }))).ok, true);
  assert.deepEqual(await ids(), ["coEarly:" + HOST, "coIdle:" + HOST]);
  assert.equal(await waitFor(async () => (await fakeIds()).length, 1, 3000), 1);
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
  await options.locator("#masterResetWord").fill("RESET");
  await options.locator("#masterReset").click();
  assert.equal(await waitFor(async () => /new install/.test(await options.locator("#masterStatus").textContent()), true, 5000), true);

  const all = await env.sw.evaluate(() => chrome.storage.local.get(null));
  const left = Object.keys(all).filter((k) => !["health", "themeCache"].includes(k)).sort();
  assert.deepEqual(left, ["settings"], JSON.stringify(Object.keys(all)));
  assert.equal(all.settings.domains.length, 0);
  assert.equal(all.settings.custom.jsEnabled, false);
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
