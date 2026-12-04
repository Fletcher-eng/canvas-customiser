"use strict";
// Small helpers shared by the widget browser tests.

let counter = 0;
function item(over = {}) {
  counter++;
  return {
    id: "item" + String(counter).padStart(4, "0"),
    type: "clock", x: 0.1, y: 0.1, w: 200, h: 90, showOn: "dashboard", opacity: 1, config: {},
    ...over,
  };
}

async function openPage(env, url, { width = 1280, height = 800, reducedMotion } = {}) {
  const page = await env.ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  await page.setViewportSize({ width, height });
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  await page.goto(url);
  return { page, errors };
}

function hasHost(page) {
  return page.evaluate(() => Boolean(document.getElementById("coWidgetsHost")));
}

function widgetsAttr(page) {
  return page.evaluate(() => document.documentElement.dataset.coWidgets || null);
}

// Rect of a box in the shadow root, relative to the viewport.
function boxRect(page, id) {
  return page.evaluate((wid) => {
    const host = document.getElementById("coWidgetsHost");
    const el = host && host.shadowRoot.querySelector('[data-co=widget][data-id="' + wid + '"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, id);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Polls until fn returns something truthy, or returns the last value.
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(50);
  }
  return last;
}

// Runs code in the content script world of the page (Easel's own world),
// so tests can reach CO and closed shadow roots.
async function inContentWorld(page, expression) {
  const cdp = await page.context().newCDPSession(page);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", (e) => contexts.push(e.context));
  await cdp.send("Runtime.enable");
  const ctx = await until(() => contexts.find((c) => c.auxData && c.auxData.type === "isolated" && /Easel/.test(c.name)));
  if (!ctx) throw new Error("no content script world");
  const r = await cdp.send("Runtime.evaluate", { expression, contextId: ctx.id, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  if (r.exceptionDetails) throw new Error("content world: " + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description));
  return r.result.value;
}

module.exports = { item, openPage, hasHost, widgetsAttr, boxRect, sleep, until, inContentWorld };
