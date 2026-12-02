"use strict";
// Google fonts through a local mock of the font hosts: download on the
// settings page only, stored on the device, loaded on Canvas without requests.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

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
  await servers.setState({});
  await setLocal(env.sw, { testFontOrigin: base });
});

async function openOptions() {
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#gradStops li").first().waitFor();
  return options;
}

async function openCanvas() {
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  return page;
}

function mockLoaded(page) {
  return page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Mock Sans" && f.status === "loaded"));
}

function contentFont(page) {
  return page.evaluate(() => getComputedStyle(document.querySelector("#content")).fontFamily);
}

async function fontRequests() {
  return (await servers.log()).fontRequests;
}

test("download and use stores the font, loads it on Canvas and logs each request", async () => {
  await setSettings(env.sw, {});
  const canvas = await openCanvas();
  const options = await openOptions();
  await options.locator("#googleFont").fill("Mock Sans");
  await options.getByRole("button", { name: "Download and use" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.font.family, "Mock Sans", 5000), "Mock Sans");
  assert.equal((await getLocal(env.sw, "settings")).look.font.source, "google");
  assert.match(await options.locator("#lookStatus").textContent(), /in use/);
  const fonts = await getLocal(env.sw, "fonts");
  assert.deepEqual(Object.keys(fonts), ["mocksans"]);
  assert.equal(fonts.mocksans.family, "Mock Sans");
  assert.equal(fonts.mocksans.files.length, 1, "only the latin file");

  assert.equal(await waitFor(() => mockLoaded(canvas), true, 5000), true);
  assert.match(await contentFont(canvas), /Mock Sans/);

  const log = await getLocal(env.sw, "networkLog");
  assert.deepEqual(log.map((e) => [e.host, e.purpose]), [["127.0.0.1", "font file"], ["127.0.0.1", "font css"]]);
  assert.deepEqual((await fontRequests()).map((r) => r.path), ["/css2", "/fontfile/mock-latin.woff2"]);
  assert.equal(await waitFor(() => options.locator("#netlogList li.entry").count(), 2), 2);

  // A reload loads the stored copy, so nothing more reaches the font host.
  await canvas.reload();
  await canvas.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal(await waitFor(() => mockLoaded(canvas), true, 5000), true);
  assert.equal((await fontRequests()).length, 2);
  assert.equal((await getLocal(env.sw, "networkLog")).length, 2);

  await options.getByRole("button", { name: "Remove downloaded fonts" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "fonts")) === undefined, true), true);
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.font.family, ""), "");
  assert.equal(await waitFor(() => mockLoaded(canvas), false), false);
  assert.doesNotMatch(await contentFont(canvas), /Mock Sans/);
  await options.close();
  await canvas.close();
});

test("a reply with no usable file shows a calm message and stores nothing", async () => {
  await setSettings(env.sw, {});
  await servers.setState({ fontMode: "empty" });
  const options = await openOptions();
  await options.locator("#googleFont").fill("Mock Sans");
  await options.getByRole("button", { name: "Download and use" }).click();
  assert.equal(await waitFor(async () => /no files Easel can use/.test(await options.locator("#lookStatus").textContent()), true, 5000), true);
  assert.equal(await getLocal(env.sw, "fonts"), undefined);
  assert.equal((await getLocal(env.sw, "settings")).look.font.family, "");

  await servers.setState({ fontMode: "foreign" });
  await options.getByRole("button", { name: "Download and use" }).click();
  assert.equal(await waitFor(async () => (await fontRequests()).length, 1, 5000), 1);
  await options.waitForTimeout(300);
  assert.equal(await getLocal(env.sw, "fonts"), undefined);
  await options.close();
});

test("a font name with quotes or semicolons is refused before any request", async () => {
  await setSettings(env.sw, {});
  const options = await openOptions();
  for (const name of ['x" y', "a;b", "one two three four"]) {
    await options.locator("#googleFont").fill(name);
    await options.getByRole("button", { name: "Download and use" }).click();
    assert.match(await options.locator("#lookStatus").textContent(), /letters, numbers and spaces/);
  }
  assert.deepEqual(await fontRequests(), []);
  assert.equal(await getLocal(env.sw, "networkLog"), undefined);
  await options.close();
});

test("size, weight and line spacing change the page text", async () => {
  await setSettings(env.sw, {});
  const canvas = await openCanvas();
  const options = await openOptions();
  await options.locator("#fontWeight").selectOption("600");
  await options.locator("#fontLineHeight").selectOption("1.6");
  await options.locator("#fontSize").fill("110");
  const style = () => canvas.evaluate(() => {
    const c = getComputedStyle(document.querySelector("#content"));
    return { weight: c.fontWeight, lh: parseFloat(c.lineHeight) / parseFloat(c.fontSize), zoom: getComputedStyle(document.querySelector("#content-wrapper")).zoom };
  });
  const ok = await waitFor(async () => {
    const s = await style();
    return s.weight === "600" && Math.abs(s.lh - 1.6) < 0.01 && s.zoom === "1.1";
  }, true, 4000);
  assert.equal(ok, true, JSON.stringify(await style()));
  await options.locator("#fontFamily").fill("Georgia");
  await options.locator("#fontFamily").dispatchEvent("change");
  assert.equal(await waitFor(async () => /Georgia/.test(await contentFont(canvas)), true), true);
  await options.close();
  await canvas.close();
});
