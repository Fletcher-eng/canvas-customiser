"use strict";
// Profiles: save two looks, switch between them live, see the Modified
// badge, switch from the popup, and carry them through an export.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, setLocal, clearLocal, getBg, waitFor } = require("../helpers/harness.js");
const { openPage } = require("../helpers/widgets.js");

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

const LIGHT_BG = "rgb(17, 34, 51)";

async function openOptions() {
  const options = await env.ctx.newPage();
  options.on("dialog", (d) => d.accept());
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#saveProfile").waitFor();
  return options;
}

async function saveProfile(options, name) {
  await options.locator("#profileName").fill(name);
  await options.locator("#saveProfile").click();
  await waitFor(async () => (await options.locator("#profileList li.profile").filter({ hasText: name }).count()) > 0, true, 3000);
}

test("two profiles switch an open tab live, and the Modified badge follows edits", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const { page } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => getBg(page), LIGHT_BG, 3000), LIGHT_BG);
  const options = await openOptions();
  await saveProfile(options, "Light");
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } }, appearance: { mode: "on" },
    profile: { activeId: (await getLocal(env.sw, "settings")).profile.activeId, courseMap: {} } });
  const darkBg = await waitFor(async () => { const b = await getBg(page); return b === LIGHT_BG ? null : b; }, "never", 3000);
  assert.notEqual(darkBg, LIGHT_BG);
  await options.getByRole("button", { name: "Switch to Light" }).waitFor();
  await saveProfile(options, "Dark");

  await options.getByRole("button", { name: "Switch to Light" }).click();
  assert.equal(await waitFor(() => getBg(page), LIGHT_BG, 3000), LIGHT_BG);
  await options.getByRole("button", { name: "Switch to Dark" }).click();
  assert.equal(await waitFor(() => getBg(page), darkBg, 3000), darkBg);
  const dark = options.locator("#profileList li.profile", { hasText: "Dark" });
  // The list redraws after the storage write, so it is polled.
  assert.equal(await waitFor(async () => /Active/.test(await dark.textContent()), true, 3000), true);
  assert.doesNotMatch(await dark.textContent(), /Modified/);

  // A colour edit makes the active profile Modified.
  const s = await getLocal(env.sw, "settings");
  s.theme.darkColours.bg = "#050505";
  await setLocal(env.sw, { settings: s });
  assert.equal(await waitFor(async () => /Modified/.test(await dark.textContent()), true, 3000), true);
  await options.close();
  await page.close();
});

test("the popup switches profiles, and an export carries them back in", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, {
    profiles: {
      lightone: { name: "Plain", settings: { theme: { useBrandSeed: true, colours: { bg: "#112233" } } } },
      darkone1: { name: "Night", settings: { appearance: { mode: "on" } } },
    },
  });
  const popup = await env.ctx.newPage();
  await popup.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  await popup.locator("#profileSelect option[value=darkone1]").waitFor({ state: "attached" });
  await popup.locator("#profileSelect").selectOption("darkone1");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).appearance.mode, "on", 3000), "on");
  assert.equal((await getLocal(env.sw, "settings")).profile.activeId, "darkone1");
  await popup.locator("#profileSelect").selectOption("lightone");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).theme.colours.bg, "#112233", 3000), "#112233");
  await popup.close();

  const options = await openOptions();
  const [dl] = await Promise.all([options.waitForEvent("download"), options.getByRole("button", { name: "Export settings" }).click()]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelProfiles")), "settings.json");
  await dl.saveAs(file);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(data.data.profiles.darkone1.name, "Night");
  await clearLocal(env.sw);
  await options.reload();
  await options.locator("#importFile").setInputFiles(file);
  assert.equal(await waitFor(async () => Object.keys((await getLocal(env.sw, "profiles")) || {}).sort().join(), "darkone1,lightone", 3000), "darkone1,lightone");
  assert.equal(await waitFor(() => options.locator("#profileList li.profile").count(), 2, 3000), 2);
  await options.close();
});

// Review Part 3 M5: importing a friend's settings file must not silently
// replace the student's own saved profiles.
test("importing a file with profiles asks before replacing saved ones", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const mine = { mine0001: { name: "Mine", settings: { theme: { colours: { bg: "#010203" } } } } };
  await setLocal(env.sw, { profiles: mine });
  const theirs = { app: "easel", exportVersion: 2, settings: JSON.parse(JSON.stringify(await getLocal(env.sw, "settings"))),
    data: { profiles: { their0001: { name: "Theirs", settings: { theme: { colours: { bg: "#0a0b0c" } } } } } } };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelProfiles")), "friend.json");
  fs.writeFileSync(file, JSON.stringify(theirs));
  const options = await openOptions();
  const asked = [];
  options.on("dialog", (d) => { asked.push(d.message()); d.dismiss().catch(() => {}); });
  await options.locator("#importFile").setInputFiles(file);
  assert.equal(await waitFor(async () => asked.length, 1, 3000), 1);
  assert.match(asked[0], /1 saved profile/);
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(Object.keys(await getLocal(env.sw, "profiles")), ["mine0001"]);
  await options.close();
});
