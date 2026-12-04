"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, sleep, until } = require("../helpers/widgets.js");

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

const noteText = async (id) => ((await getLocal(env.sw, "widgetData")) || {})[id]?.text;

async function notesPage(note, text) {
  await setSettings(env.sw, { widgets: { items: [note] } });
  if (text !== undefined) await setLocal(env.sw, { widgetData: { [note.id]: { text } } });
  const opened = await openPage(env, base + "/");
  await until(() => opened.page.locator('[data-id="' + note.id + '"] .notes').count());
  return opened;
}

test("typing then leaving the note saves it, and a reload shows markdown", async () => {
  const note = item({ cols: 3, rows: 3, type: "notes" });
  const { page, errors } = await notesPage(note);
  assert.match(await page.locator('[data-id="' + note.id + '"]').textContent(), /double click, to write a note/);
  await page.locator('[data-id="' + note.id + '"] button', { hasText: "Edit" }).click();
  await page.locator('[data-id="' + note.id + '"] textarea').fill("# Plan\n* read\n* write");
  await page.mouse.click(900, 700);
  assert.equal(await waitFor(() => noteText(note.id), "# Plan\n* read\n* write", 3000), "# Plan\n* read\n* write");
  await page.reload();
  assert.ok(await until(() => page.locator('[data-id="' + note.id + '"] h1').count()));
  assert.equal(await page.locator('[data-id="' + note.id + '"] h1').textContent(), "Plan");
  assert.equal(await page.locator('[data-id="' + note.id + '"] li').count(), 2);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the Paper tint setting gives the note its paper look", async () => {
  const plain = item({ cols: 3, rows: 3, type: "notes" });
  const paper = item({ col: 3, cols: 3, rows: 3, type: "notes", config: { paper: true } });
  await setSettings(env.sw, { widgets: { items: [plain, paper] } });
  const { page, errors } = await openPage(env, base + "/");
  assert.ok(await until(() => page.locator('[data-id="' + paper.id + '"] .paper').count()));
  assert.equal(await page.locator('[data-id="' + plain.id + '"] .paper').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("hostile note text stays inert", async () => {
  const note = item({ cols: 4, rows: 4, type: "notes" });
  const text = '<script>window.__pwned=1</script>\n[x](javascript:alert(1))\n<img src=x onerror="window.__pwned=1">\n[ok](https://example.com)';
  const { page, errors } = await notesPage(note, text);
  await until(() => page.locator('[data-id="' + note.id + '"] a').count());
  await sleep(300);
  const r = await page.evaluate(() => {
    const root = document.getElementById("coWidgetsHost").shadowRoot;
    return {
      scripts: root.querySelectorAll("script").length,
      imgs: root.querySelectorAll("img").length,
      badLinks: [...root.querySelectorAll("a")].filter((a) => !/^https:/.test(a.getAttribute("href"))).length,
      links: [...root.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      pwned: window.__pwned,
    };
  });
  assert.equal(r.scripts, 0);
  assert.equal(r.imgs, 0);
  assert.equal(r.badLinks, 0);
  assert.deepEqual(r.links, ["https://example.com"]);
  assert.equal(r.pwned, undefined);
  assert.match(await page.locator('[data-id="' + note.id + '"]').textContent(), /<script>window.__pwned=1<\/script>/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a settings change while typing keeps the text and the focus", async () => {
  const note = item({ type: "notes" });
  const other = item({ col: 7 });
  const { page } = await notesPage(note);
  await page.locator('[data-id="' + note.id + '"] button', { hasText: "Edit" }).click();
  const area = page.locator('[data-id="' + note.id + '"] textarea');
  await area.pressSequentially("half typed");
  await setSettings(env.sw, { widgets: { items: [note, other] }, theme: { colours: { bg: "#223344" } } });
  await until(() => page.locator('[data-id="' + other.id + '"]').count());
  await page.keyboard.type(" and more");
  assert.equal(await area.inputValue(), "half typed and more");
  const focused = await page.evaluate(() => document.getElementById("coWidgetsHost").shadowRoot.activeElement.tagName);
  assert.equal(focused, "TEXTAREA");
  await page.close();
});

test("an export carries the note and an import restores it", async () => {
  const note = item({ type: "notes" });
  await setSettings(env.sw, { widgets: { items: [note] } });
  await setLocal(env.sw, { widgetData: { [note.id]: { text: "remember this" } } });
  const options = await env.ctx.newPage();
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  const [download] = await Promise.all([
    options.waitForEvent("download"),
    options.getByRole("button", { name: "Export settings" }).click(),
  ]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelNotes")), "easel.json");
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(exported.data.widgetData[note.id].text, "remember this");
  await clearLocal(env.sw);
  await options.reload();
  await options.locator("#importFile").setInputFiles(file);
  assert.equal(await waitFor(() => noteText(note.id), "remember this"), "remember this");
  await options.close();
  const { page } = await openPage(env, base + "/");
  assert.ok(await until(() => page.locator('[data-id="' + note.id + '"] p', { hasText: "remember this" }).count()));
  await page.close();
});

// Review part 1 W9: a note too long to store used to vanish on Done.
test("a note too long to store stays open with a lasting message", async () => {
  const note = item({ cols: 3, rows: 3, type: "notes" });
  const { page, errors } = await notesPage(note, "old text");
  const card = page.locator('[data-id="' + note.id + '"]');
  await card.locator("button", { hasText: "Edit" }).click();
  const long = '"\n'.repeat(6000);
  await card.locator("textarea").evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event("input"));
  }, long);
  await card.locator("button", { hasText: "Done" }).click();
  await sleep(400);
  assert.equal(await card.locator("textarea").count(), 1, "the box stayed open");
  assert.equal((await card.locator("textarea").inputValue()).length, long.length);
  assert.match(await card.textContent(), /Too long to save/);
  assert.equal(await noteText(note.id), "old text");
  // Shortening it lets Done save and close.
  await card.locator("textarea").fill("short now");
  await card.locator("button", { hasText: "Done" }).click();
  assert.equal(await waitFor(() => noteText(note.id), "short now", 3000), "short now");
  assert.equal(await card.locator("textarea").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});
