"use strict";
// The custom background picture: upload, drawing under a strict CSP, the
// controls, teardown on a quiz and hostile uploads.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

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

async function openOptions() {
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#gradStops li").first().waitFor();
  return options;
}

// A solid PNG made by the browser itself, so the test needs no image files.
async function makePng(page, colour, w = 400, h = 300) {
  const b64 = await page.evaluate(([c, width, height]) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, width, height);
    return canvas.toDataURL("image/png").split(",")[1];
  }, [colour, w, h]);
  return Buffer.from(b64, "base64");
}

async function upload(options, name, buffer, mimeType = "image/png") {
  await options.locator("#bgFile").setInputFiles({ name, mimeType, buffer });
}

function backdrop(page) {
  return page.evaluate(() => {
    const host = document.querySelector("#coBackdropHost");
    if (!host) return null;
    const canvas = host.shadowRoot.querySelector("canvas");
    const overlay = host.shadowRoot.querySelector(".overlay");
    const ctx = canvas.getContext("2d");
    const px = canvas.width > 0 ? Array.from(ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data) : null;
    return {
      w: canvas.width, h: canvas.height, px, filter: ctx.filter, blur: canvas.dataset.blur, opacity: canvas.style.opacity,
      overlayBg: overlay.style.background, overlayOpacity: overlay.style.opacity,
      look: document.documentElement.getAttribute("data-co-look"),
      htmlBg: getComputedStyle(document.documentElement).backgroundColor,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    };
  });
}

async function uploadBlue() {
  const options = await openOptions();
  await upload(options, "blue.png", await makePng(options, "#3366cc"));
  const stored = await waitFor(async () => {
    const img = await getLocal(env.sw, "backgroundImage");
    return Boolean(img && img.dataUrl.startsWith("data:image/webp;base64,"));
  }, true, 5000);
  assert.equal(stored, true);
  return options;
}

test("an uploaded picture is stored as webp and drawn under a strict CSP", async () => {
  await setSettings(env.sw, {});
  const options = await uploadBlue();
  const img = await getLocal(env.sw, "backgroundImage");
  assert.equal(img.w, 400);
  assert.equal(img.h, 300);
  assert.ok(img.bytes > 0);
  assert.equal((await getLocal(env.sw, "settings")).look.background.enabled, true);
  assert.equal(await options.locator("#bgPreview").isVisible(), true);

  const page = await env.ctx.newPage();
  const cspErrors = [];
  page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) cspErrors.push(m.text()); });
  const res = await page.goto(base + "/?fixture=strictCsp");
  assert.match(res.headers()["content-security-policy"], /img-src 'self'/);
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  await page.waitForFunction(() => {
    const host = document.querySelector("#coBackdropHost");
    return host && host.shadowRoot.querySelector("canvas").width > 0;
  });
  const d = await waitFor(async () => {
    const b = await backdrop(page);
    return b && b.px && b.px[3] === 255 ? JSON.stringify(b) : null;
  }, "never", 3000);
  const b = JSON.parse(d);
  assert.ok(b.w > 0 && b.h > 0);
  assert.ok(Math.abs(b.px[0] - 0x33) <= 12 && Math.abs(b.px[1] - 0x66) <= 12 && Math.abs(b.px[2] - 0xcc) <= 12, String(b.px));
  assert.equal(b.look, "1");
  assert.equal(b.htmlBg, "rgba(0, 0, 0, 0)");
  assert.equal(b.bodyBg, "rgba(0, 0, 0, 0)");
  assert.deepEqual(cspErrors.filter((t) => /img-src/.test(t)), []);
  await page.close();
  await options.close();
});

test("blur, strength, tint and fit controls reach the canvas", async () => {
  await setSettings(env.sw, {});
  const options = await uploadBlue();
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.querySelector("#coBackdropHost"));
  await options.locator("#bgBlur").fill("10");
  await options.locator("#bgOpacity").fill("0.5");
  await options.locator("#bgOverlayColour").fill("#ff0000");
  await options.locator("#bgOverlayOpacity").fill("0.6");
  const ok = await waitFor(async () => {
    const b = await backdrop(page);
    return Boolean(b) && b.blur === "10" && /blur\(\d+px\)/.test(b.filter) && b.opacity === "0.5"
      && b.overlayBg.includes("255, 0, 0") && b.overlayOpacity === "0.6";
  }, true, 4000);
  assert.equal(ok, true, JSON.stringify(await backdrop(page)));
  await options.locator("#bgFit").selectOption("contain");
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).look.background.fit, "contain"), "contain");
  await page.close();
  await options.close();
});

test("switching off removes the picture and brings the page colours back", async () => {
  await setSettings(env.sw, { theme: { colours: { bg: "#112233" } } });
  const options = await uploadBlue();
  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.querySelector("#coBackdropHost"));
  await options.getByRole("switch", { name: "Background image" }).uncheck();
  assert.equal(await waitFor(() => page.evaluate(() => document.querySelector("#coBackdropHost") === null), true), true);
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-co-look")), null);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(17, 34, 51)");

  await options.getByRole("switch", { name: "Background image" }).check();
  await page.waitForFunction(() => document.querySelector("#coBackdropHost"));
  await options.getByRole("button", { name: "Remove image" }).click();
  assert.equal(await waitFor(() => page.evaluate(() => document.querySelector("#coBackdropHost") === null), true), true);
  assert.equal(await getLocal(env.sw, "backgroundImage"), undefined);
  await page.close();
  await options.close();
});

test("moving to a quiz in page removes the picture, and back restores it", async () => {
  await setSettings(env.sw, {});
  const options = await uploadBlue();
  await options.close();
  const page = await env.ctx.newPage();
  await page.goto(base + "/courses/1");
  await page.waitForFunction(() => document.querySelector("#coBackdropHost"));
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  assert.equal(await waitFor(() => page.evaluate(() => document.querySelector("#coBackdropHost") === null), true, 3000), true);
  assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-co-look")), null);
  await page.evaluate(() => history.pushState({}, "", "/courses/1"));
  assert.equal(await waitFor(() => page.evaluate(() => document.querySelector("#coBackdropHost") !== null), true, 3000), true);
  await page.close();
});

test("huge, fake and scripted uploads are refused and run nothing", async () => {
  await setSettings(env.sw, {});
  const options = await openOptions();
  const status = options.locator("#lookStatus");

  await upload(options, "huge.png", Buffer.alloc(30 * 1024 * 1024, 1));
  assert.equal(await waitFor(async () => /too big/.test(await status.textContent()), true), true);

  await upload(options, "notes.png", Buffer.from("just some text, not a picture"));
  assert.equal(await waitFor(async () => /not a picture/.test(await status.textContent()), true), true);

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>window.top.__pwned = 1</script><rect width="10" height="10" fill="red"/></svg>';
  await upload(options, "evil.svg", Buffer.from(svg), "image/svg+xml");
  await waitFor(async () => /not a picture|is on/.test(await status.textContent()), true);
  assert.equal(await options.evaluate(() => window.__pwned), undefined);
  const img = await getLocal(env.sw, "backgroundImage");
  assert.ok(img === undefined || img.dataUrl.startsWith("data:image/webp;base64,"));

  const page = await env.ctx.newPage();
  await page.goto(base + "/");
  await page.waitForFunction(() => document.documentElement.dataset.coState === "on");
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  await page.close();
  await options.close();
});
