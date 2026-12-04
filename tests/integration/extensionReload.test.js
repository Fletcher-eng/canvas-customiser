"use strict";
// Stage 7B plan, Task 2: reloading the extension while a Canvas tab is open
// (an update, or the author pressing reload) must never show the page an
// uncaught error. The old content scripts lose their extension and every
// call into it throws; CO.guard is meant to catch each one.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal } = require("../helpers/harness.js");
const { item, openPage, until, sleep } = require("../helpers/widgets.js");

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

test("an extension reload with a tab open gives the page no uncaught error", async () => {
  await setSettings(env.sw, {
    theme: { colours: { bg: "#112233" } },
    appearance: { mode: "on" },
    widgets: { items: [item({ type: "clock" }), item({ type: "notes", y: 0.4 })] },
    pet: { enabled: true },
    layout: { compact: true, backToTop: true },
    custom: { cssEnabled: true },
  });
  await setLocal(env.sw, { customCss: [{ id: "redsnip1", name: "Red", enabled: true, pages: ["*"], css: "h1{outline:1px solid red}" }] });
  const { page, errors } = await openPage(env, base + "/");
  const thrown = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Runtime.exceptionThrown", (e) => thrown.push((e.exceptionDetails.exception && e.exceptionDetails.exception.description) || e.exceptionDetails.text));
  cdp.on("Runtime.consoleAPICalled", (e) => { if (e.type === "error") thrown.push(e.args.map((a) => String(a.value || a.description)).join(" ")); });
  await cdp.send("Runtime.enable");
  assert.ok(await until(() => page.evaluate(() => Boolean(document.getElementById("coWidgetsHost")))));

  const old = env.sw;
  await old.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 50); }).catch(() => {});
  // In this test browser an unpacked extension does not come back after
  // runtime.reload, so the tab is left with orphaned content scripts, which
  // is exactly the state that could throw. Wait until the old worker is gone.
  assert.ok(await until(() => !env.ctx.serviceWorkers().includes(old), 5000), "the extension went away");

  // Everything that would call into the lost extension: keys, scrolling,
  // in page navigation and a focus change.
  for (const keys of ["Control+KeyK", "Escape", "Alt+KeyF", "Alt+KeyP", "Alt+KeyE", "Alt+Shift+KeyS"]) {
    await page.keyboard.press(keys);
    await sleep(150);
  }
  await page.mouse.wheel(0, 4000);
  await page.evaluate(() => { history.pushState({}, "", "/courses/1"); history.pushState({}, "", "/courses/1/quizzes/2/take"); history.pushState({}, "", "/"); });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.mouse.click(300, 300);
  await sleep(1500);
  assert.deepEqual(errors.map(String), []);
  assert.deepEqual(thrown, []);
  await page.close();
});
