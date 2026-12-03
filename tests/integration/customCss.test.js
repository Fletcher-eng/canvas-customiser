"use strict";
// Custom CSS: per page snippets, live switching, and every way it must
// stay off (master switch, safe mode, quiz pages, tool pages, imports).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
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

const RED = { id: "redsnip1", name: "Red outline", enabled: true, pages: ["dashboard"], css: "body{outline:3px solid red}" };
// Chrome reports a 3px width even with no outline, so the style is read.
const outline = (page) => page.evaluate(() => (getComputedStyle(document.body).outlineStyle === "solid" ? "3px" : "0px"));

async function openOptions() {
  const options = await env.ctx.newPage();
  options.on("dialog", (d) => d.accept());
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#newCssSnippet").waitFor();
  return options;
}

test("a dashboard snippet applies on the dashboard only, and follows in page moves", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { customCss: [RED] });
  const { page, errors } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await page.goto(base + "/courses/1/grades");
  await page.waitForTimeout(500);
  assert.equal(await outline(page), "0px");
  await page.goto(base + "/");
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await page.evaluate(() => history.pushState({}, "", "/courses/1/quizzes/2/take"));
  assert.equal(await waitFor(() => outline(page), "0px", 1500), "0px");
  await page.evaluate(() => history.pushState({}, "", "/"));
  assert.equal(await waitFor(() => outline(page), "3px", 1500), "3px");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the snippet switch, the master switch and safe mode each remove it live", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { customCss: [{ ...RED, pages: ["*"] }] });
  const { page } = await openPage(env, base + "/");
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  const options = await openOptions();
  const on = options.getByRole("switch", { name: "Switch on Red outline" });
  await on.uncheck();
  assert.equal(await waitFor(() => outline(page), "0px", 3000), "0px");
  await on.check();
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await options.locator("#customCssEnabled").uncheck();
  assert.equal(await waitFor(() => outline(page), "0px", 3000), "0px");
  assert.equal((await getLocal(env.sw, "settings")).custom.cssEnabled, false);
  await options.locator("#customCssEnabled").check();
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await setLocal(env.sw, { safeMode: true });
  assert.equal(await waitFor(() => outline(page), "0px", 3000), "0px");
  await setLocal(env.sw, { safeMode: false });
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await options.close();
  await page.close();
});

test("a stored import is never applied and never fetched", async () => {
  await setSettings(env.sw, {});
  // Written straight to storage, as a hostile value would be.
  await setLocal(env.sw, { customCss: [{ ...RED, pages: ["*"], css: "@import url(/imported.css);\n@im/**/port '/imported.css';\nbody{outline:3px solid red}" }] });
  const page = await env.ctx.newPage();
  const asked = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto(base + "/");
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await page.waitForTimeout(500);
  assert.ok(!asked.includes("/imported.css"), JSON.stringify(asked));
  await page.close();
});

test("custom CSS never applies on a course page with a tool frame", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { customCss: [{ ...RED, pages: ["*"] }] });
  const { page } = await openPage(env, base + "/courses/1/assignments/2?fixture=toolLaunch");
  assert.equal(await waitFor(() => outline(page), "3px", 3000), "3px");
  await page.evaluate(() => window.insertTool("blank"));
  assert.equal(await waitFor(() => outline(page), "0px", 1500), "0px");
  await page.close();
  const loaded = await openPage(env, base + "/courses/1/assignments/2?fixture=toolLaunch&now=1");
  await loaded.page.waitForTimeout(1200);
  assert.equal(await outline(loaded.page), "0px");
  await loaded.page.close();
});

test("a new snippet is edited and saved in the editor, with a rule count and a url warning", async () => {
  await setSettings(env.sw, {});
  const options = await openOptions();
  await options.locator("#newCssSnippet").click();
  const box = options.locator("#cssList textarea");
  await box.waitFor();
  await box.fill("a{color:red}");
  await box.press("Tab");
  assert.equal(await box.inputValue(), "a{color:red}  ");
  await box.fill("a{color:red} b{background:url(x.png)}");
  const info = options.locator("#cssList .codeItem p.help");
  assert.match(await info.textContent(), /^2 rules\. Careful: url\(/);
  await options.locator("#cssList input[type=text]").fill("Links");
  await options.getByRole("button", { name: "Save New snippet" }).click();
  const saved = await waitFor(async () => {
    const list = await getLocal(env.sw, "customCss");
    return list && list[0] && list[0].name === "Links" ? "ok" : JSON.stringify(list);
  }, "ok", 3000);
  assert.equal(saved, "ok");
  const list = await getLocal(env.sw, "customCss");
  assert.equal(list[0].css, "a{color:red} b{background:url(x.png)}");
  assert.ok(!JSON.stringify(await getLocal(env.sw, "settings")).includes("color:red"));
  await options.close();
});

test("the code export holds the CSS, a settings export does not, and an import arrives switched off", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { customCss: [{ ...RED, pages: ["*"] }] });
  const options = await openOptions();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easelCode"));
  const [codeDl] = await Promise.all([options.waitForEvent("download"), options.locator("#exportCustomCode").click()]);
  assert.equal(codeDl.suggestedFilename(), "easelCustomCode.json");
  const codeFile = path.join(dir, "code.json");
  await codeDl.saveAs(codeFile);
  assert.ok(fs.readFileSync(codeFile, "utf8").includes("outline:3px solid red"));
  const [setDl] = await Promise.all([options.waitForEvent("download"), options.getByRole("button", { name: "Export settings" }).click()]);
  const setFile = path.join(dir, "settings.json");
  await setDl.saveAs(setFile);
  const settingsText = fs.readFileSync(setFile, "utf8");
  assert.ok(!settingsText.includes("outline") && !settingsText.includes("customCss"));

  await setLocal(env.sw, { customCss: [] });
  await options.locator("#customImportFile").setInputFiles(codeFile);
  assert.equal(await waitFor(async () => /imported, all switched off/.test(await options.locator("#customStatus").textContent()), true, 3000), true);
  const list = await getLocal(env.sw, "customCss");
  assert.equal(list.length, 1);
  assert.equal(list[0].enabled, false);
  const { page } = await openPage(env, base + "/");
  await page.waitForTimeout(800);
  assert.equal(await outline(page), "0px");
  await page.close();
  await options.close();
});

// Review part 3 W1: a snippet over the limit used to be cut and switched off
// while the editor said it was saved.
test("a snippet that is too long is not saved and its text stays in the box", async () => {
  await setSettings(env.sw, {});
  await setLocal(env.sw, { customCss: [RED] });
  const options = await openOptions();
  const box = options.locator("#cssCode_redsnip1");
  const long = "a{color:red}" + " ".repeat(31000);
  await box.fill(long);
  await options.getByRole("button", { name: "Save Red outline" }).click();
  const status = await waitFor(async () => options.locator("#customStatus").textContent(), "never", 1500);
  assert.match(status, /too long/i);
  assert.match(status, /Nothing was saved/);
  assert.equal((await box.inputValue()).length, long.length);
  const stored = await getLocal(env.sw, "customCss");
  assert.equal(stored[0].css, RED.css);
  assert.equal(stored[0].enabled, true);
  await options.close();
});

// Review part 3 W2: saving one row used to wipe unsaved text in the others.
test("saving or switching one snippet keeps unsaved text in another", async () => {
  await setSettings(env.sw, {});
  const BLUE = { ...RED, id: "bluesnp1", name: "Blue", css: "body{color:blue}" };
  await setLocal(env.sw, { customCss: [RED, BLUE] });
  const options = await openOptions();
  await options.locator("#cssCode_redsnip1").fill("body{outline:9px solid green}");
  await options.getByRole("switch", { name: "Switch on Blue" }).uncheck();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "customCss"))[1].enabled, false, 3000), false);
  assert.equal(await options.locator("#cssCode_redsnip1").inputValue(), "body{outline:9px solid green}");
  // A change from another page keeps it too.
  await setLocal(env.sw, { customCss: [RED, { ...BLUE, name: "Blue two" }] });
  await waitFor(async () => options.locator("#cssList legend").nth(1).textContent(), "Blue two", 3000);
  assert.equal(await options.locator("#cssCode_redsnip1").inputValue(), "body{outline:9px solid green}");
  // Its own save stores it.
  await options.getByRole("button", { name: "Save Red outline" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "customCss"))[0].css, "body{outline:9px solid green}", 3000), "body{outline:9px solid green}");
  await options.close();
});
