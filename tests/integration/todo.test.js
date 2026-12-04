"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, until } = require("../helpers/widgets.js");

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
  await env.sw.evaluate(() => chrome.storage.session.clear());
  await servers.setState({});
});

async function todoPage(config = {}) {
  const todo = item({ row: 0, cols: 5, rows: 9, type: "todo", config });
  await setSettings(env.sw, { widgets: { items: [todo] } });
  const opened = await openPage(env, base + "/");
  opened.todo = todo;
  opened.box = opened.page.locator('[data-id="' + todo.id + '"]');
  await until(() => opened.box.locator(".todoRow").count());
  return opened;
}

test("planner rows are grouped with overdue first and urgency badges", async () => {
  const { page, box, errors } = await todoPage();
  const headings = await box.locator("h3").allTextContents();
  assert.equal(headings[0], "Overdue");
  assert.ok(headings.includes("Today"), headings.join());
  assert.ok(headings.includes("Tomorrow"), headings.join());
  const rows = await box.locator(".todoRow").evaluateAll((els) => els.map((li) => ({
    title: li.querySelector(".todoTitle").textContent,
    cls: li.className,
    badge: li.querySelector(".badge") ? li.querySelector(".badge").textContent : "",
  })));
  assert.equal(rows.length, 6);
  assert.equal(rows[0].title, "Cell diagram");
  assert.match(rows[0].cls, /urgency-overdue/);
  assert.equal(rows[0].badge, "Overdue");
  const essay = rows.find((r) => r.title.startsWith("Essay"));
  assert.equal(essay.title, 'Essay <img src=x onerror="window.__pwned=1">');
  assert.equal(essay.badge, "Today");
  assert.equal(rows.find((r) => r.title === "Atoms quiz").badge, "Soon");
  assert.equal(rows.find((r) => r.title === "Field trip form").badge, "Later");
  assert.ok(rows.some((r) => r.title === "Buy a calculator"));
  assert.ok(!rows.some((r) => r.title === "Already handed in"));
  assert.equal(await box.locator('a[href="/courses/101/assignments/201"]').count(), 1);
  const r = await page.evaluate(() => ({
    imgs: document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("img").length,
    pwned: window.__pwned,
  }));
  assert.deepEqual(r, { imgs: 0, pwned: undefined });
  assert.deepEqual(errors, []);
  await page.close();
});

test("ticking a planner row hides it, and it stays hidden after a reload", async () => {
  const { page, box, todo } = await todoPage();
  // click, not check: the row disappears once ticked, so there is nothing left to stay checked.
  await box.getByRole("checkbox", { name: "Done: Cell diagram" }).click();
  // The row strikes through for a moment before it goes, so wait for it.
  assert.equal(await waitFor(() => box.locator(".todoTitle", { hasText: "Cell diagram" }).count(), 0), 0);
  const stored = await until(async () => {
    const d = ((await getLocal(env.sw, "widgetData")) || {})[todo.id];
    return d && d.doneKeys && d.doneKeys["assignment:201"] ? d : null;
  });
  assert.ok(stored, "done key stored");
  await page.reload();
  await until(() => box.locator(".todoRow").count());
  assert.equal(await box.locator(".todoTitle", { hasText: "Cell diagram" }).count(), 0);
  const paths = (await servers.log()).requests.map((q) => q.path);
  assert.ok(paths.length >= 1);
  assert.deepEqual([...new Set(paths)], ["/api/v1/users/self", "/api/v1/planner/items"]);
  await page.close();
});

test("a custom task can be added, ticked and removed", async () => {
  const { page, box, todo } = await todoPage();
  await box.getByLabel("New task").fill("Pack my bag");
  await box.getByRole("button", { name: "Add" }).click();
  assert.equal(await box.locator(".todoTitle", { hasText: "Pack my bag" }).count(), 1);
  await box.getByRole("checkbox", { name: "Done: Pack my bag" }).check();
  assert.match(await box.locator(".todoRow", { hasText: "Pack my bag" }).getAttribute("class"), /done/);
  // The tick is saved once its strike through has played.
  const d = await until(async () => {
    const all = (await getLocal(env.sw, "widgetData")) || {};
    return all[todo.id] && all[todo.id].tasks[0] && all[todo.id].tasks[0].done ? all[todo.id] : null;
  });
  assert.equal(d.tasks[0].text, "Pack my bag");
  assert.equal(d.tasks[0].done, true);
  await box.getByRole("button", { name: "Remove Pack my bag" }).click();
  assert.equal(await box.locator(".todoTitle", { hasText: "Pack my bag" }).count(), 0);
  assert.equal(await until(async () => (await getLocal(env.sw, "widgetData"))[todo.id].tasks.length === 0), true);
  const paths = (await servers.log()).requests.map((q) => q.path);
  assert.deepEqual([...new Set(paths)], ["/api/v1/users/self", "/api/v1/planner/items"]);
  await page.close();
});
