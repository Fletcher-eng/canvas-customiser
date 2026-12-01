"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, getBg, waitFor } = require("../helpers/harness.js");

const HOST = "canvas.myschool.test";
let env;
let servers;

test.before(async () => {
  servers = await startServers();
  env = await launch();
});

test.after(async () => {
  await env.close();
  servers.close();
});

async function registeredIds() {
  return env.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts().then((list) => list.map((s) => s.id).sort()));
}

// Messages are sent from an extension page, because a service worker does
// not receive its own runtime messages.
async function syncFromPage() {
  const page = await env.ctx.newPage();
  await page.goto("chrome-extension://" + env.extId + "/popup/popup.html");
  const reply = await page.evaluate(() => chrome.runtime.sendMessage({ type: "domains:sync" }));
  await page.close();
  return reply;
}

test("a custom domain is registered, painted and cleaned up", { skip: false }, async (t) => {
  if (!servers.httpsPort) {
    t.skip("openssl is missing");
    return;
  }
  await clearLocal(env.sw);
  await setSettings(env.sw, { domains: [HOST], theme: { colours: { bg: "#112233" } } });
  const reply = await syncFromPage();
  assert.equal(reply.ok, true, JSON.stringify(reply));
  assert.deepEqual(await waitFor(async () => JSON.stringify(await registeredIds()),
    JSON.stringify(["coEarly:" + HOST, "coIdle:" + HOST])), JSON.stringify(["coEarly:" + HOST, "coIdle:" + HOST]));

  const url = "https://" + HOST + ":" + servers.httpsPort + "/";
  const page = await env.ctx.newPage();
  await page.goto(url);
  assert.equal(await waitFor(() => getBg(page), "rgb(17, 34, 51)"), "rgb(17, 34, 51)");

  await setSettings(env.sw, { domains: [], theme: { colours: { bg: "#112233" } } });
  await syncFromPage();
  assert.equal(await waitFor(async () => (await registeredIds()).length, 0), 0);
  await page.reload();
  await page.waitForTimeout(500);
  assert.equal(await getBg(page), "rgb(250, 250, 250)");
  await page.close();
});
