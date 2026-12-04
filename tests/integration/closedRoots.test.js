"use strict";
// Review Part 1 W8: the release build closes Easel's shadow roots so Canvas
// page scripts cannot read what is inside. The test build keeps them open
// for the other tests, so here the content world switches the test build's openRoots flag off
// just while the search dialog is built, the way the release build runs.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, clearLocal, getLocal } = require("../helpers/harness.js");
const { openPage, sleep, until, inContentWorld } = require("../helpers/widgets.js");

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

test("a closed root hides the search dialog from the page, and typing in it never fires a shortcut", async () => {
  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(() => page.evaluate(() => document.documentElement.dataset.coState === "on")));
  await inContentWorld(page, `(async () => {
    const keep = CO.openRoots;
    CO.openRoots = false;
    try {
      if (!(CO.search && CO.search.open)) await CO.lazyLoad("search");
      CO.search.open();
    } finally {
      CO.openRoots = keep;
    }
  })()`);
  assert.ok(await until(() => page.evaluate(() => Boolean(document.getElementById("coSearchHost")))));
  // The page (main world) sees the host but nothing inside it.
  assert.equal(await page.evaluate(() => document.getElementById("coSearchHost").shadowRoot), null);
  // Easel itself still reaches the input that has the focus.
  assert.equal(await inContentWorld(page, "CO.deepActive(document).tagName"), "INPUT");
  await page.keyboard.press("Alt+KeyP");
  await page.keyboard.type("p");
  await sleep(500);
  const s = await getLocal(env.sw, "settings");
  assert.equal(s.privacy.enabled, false, "Alt+P inside the closed search box turned privacy on");
  assert.deepEqual(errors, []);
  await page.close();
});
