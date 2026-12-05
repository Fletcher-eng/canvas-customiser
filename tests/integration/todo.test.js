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

test("planner rows are grouped overdue, today, tomorrow, this week and later, with counts and urgency badges", async () => {
  const { page, box, errors } = await todoPage();
  const headings = await box.locator("h3 .groupName").allTextContents();
  assert.deepEqual(headings, ["Overdue", "Today", "Tomorrow", "This week", "Later"]);
  const counts = await box.locator("h3").evaluateAll((hs) => hs.map((h) => (h.querySelector(".chip") || {}).textContent));
  assert.deepEqual(counts, ["1", "1", "1", "2", "1"]);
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
  // Only these two, in any order: the preview card and the course dots ask for nothing more.
  assert.deepEqual([...new Set(paths)].sort(), ["/api/v1/planner/items", "/api/v1/users/self"]);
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
  // Only these two, in any order: the preview card and the course dots ask for nothing more.
  assert.deepEqual([...new Set(paths)].sort(), ["/api/v1/planner/items", "/api/v1/users/self"]);
  await page.close();
});

// Stage 9C: the richer to do list.
test("each row has a course dot, a kind icon, points when known and a due chip", async () => {
  const { page, box, errors } = await todoPage();
  const rows = await box.locator(".todoRow").evaluateAll((els) => els.map((li) => ({
    title: li.querySelector(".todoTitle").textContent,
    dot: getComputedStyle(li).getPropertyValue("--dot").trim(),
    hasDot: Boolean(li.querySelector(".todoMeta .todoDot")),
    kind: li.querySelector(".todoKind") ? li.querySelector(".todoKind").title : "",
    pts: li.querySelector(".todoPts") ? li.querySelector(".todoPts").textContent : "",
    badge: li.querySelector(".badge") ? li.querySelector(".badge").textContent : "",
  })));
  const cell = rows.find((r) => r.title === "Cell diagram");
  assert.deepEqual([cell.kind, cell.pts, cell.badge, cell.hasDot], ["Assignment", "10 pts", "Overdue", true]);
  assert.match(cell.dot, /^#[0-9a-f]{6}$/i);
  assert.equal(rows.find((r) => r.title === "Atoms quiz").kind, "Quiz");
  assert.equal(rows.find((r) => r.title === "Atoms quiz").pts, "20 pts");
  assert.equal(rows.find((r) => r.title === "Lab safety talk").kind, "Discussion");
  assert.equal(rows.find((r) => r.title === "Lab safety talk").pts, "");
  // Two rows of one course share a colour; another course has its own.
  const field = rows.find((r) => r.title === "Field trip form");
  assert.equal(field.dot, cell.dot);
  assert.deepEqual(errors, []);
  await page.close();
});

test("hovering or focusing a row shows a preview card from data the widget holds", async () => {
  const { page, box, errors } = await todoPage();
  const before = (await servers.log()).requests.length;
  const peek = box.locator("[data-co=peek]");
  await box.locator(".todoRow", { hasText: "Atoms quiz" }).hover();
  await until(() => peek.isVisible());
  const text = await peek.textContent();
  for (const want of ["Quiz", "Atoms quiz", "Chemistry 2", "Due ", "20 pts", "Tomorrow"]) assert.ok(text.includes(want), want + " in " + text);
  // Beside the widget, not on top of the rows.
  const p = await peek.boundingBox();
  const b = await box.boundingBox();
  assert.ok(p.x >= b.x + b.width || p.x + p.width <= b.x, JSON.stringify([p, b]));
  await page.mouse.move(5, 790);
  await until(async () => !(await peek.isVisible()));
  assert.equal(await peek.isVisible(), false);
  // The keyboard gets the same card, and Escape puts it away.
  await box.locator("a.todoTitle", { hasText: "Cell diagram" }).focus();
  await until(() => peek.isVisible());
  assert.ok((await peek.textContent()).includes("10 pts"));
  await page.keyboard.press("Escape");
  assert.equal(await until(async () => !(await peek.isVisible())), true);
  assert.equal((await servers.log()).requests.length, before, "no request for the preview");
  assert.deepEqual(errors, []);
  await page.close();
});

test("rows can be a list, cards or chips, and the check box can be three shapes", async () => {
  const { page, box, todo, errors } = await todoPage({ view: "cards", check: "square" });
  const look = () => box.locator(".todo").evaluate((t) => {
    const row = t.querySelector(".todoRow[data-key]");
    const cb = t.querySelector(".cb input");
    const rs = getComputedStyle(row);
    return { view: t.dataset.view, rowRadius: rs.borderTopLeftRadius, rowBorder: rs.borderLeftWidth, display: getComputedStyle(row.parentNode).display, cb: getComputedStyle(cb).borderTopLeftRadius, w: cb.getBoundingClientRect().width };
  });
  const cards = await look();
  assert.equal(cards.view, "cards");
  assert.equal(cards.rowBorder, "3px");
  assert.equal(cards.rowRadius, "10px", "the inner radius follows the 12px round corners");
  assert.equal(cards.cb, "2px");
  const set = async (config) => {
    await setSettings(env.sw, { widgets: { items: [{ ...todo, config }] } });
    await until(async () => (await look()).view === config.view);
  };
  await set({ view: "chips", check: "rounded" });
  const chips = await look();
  assert.equal(chips.display, "flex");
  assert.equal(chips.rowRadius, "999px");
  assert.equal(chips.cb, "6px");
  await set({ view: "list", check: "circle" });
  const list = await look();
  assert.equal(list.rowBorder, "0px");
  assert.equal(list.cb, "50%");
  // Pill corners keep the check box round whatever was picked.
  await setSettings(env.sw, { widgets: { radius: "pill", items: [{ ...todo, config: { view: "list", check: "square" } }] } });
  await until(async () => (await look()).cb === "50%");
  assert.equal((await look()).cb, "50%");
  assert.deepEqual(errors, []);
  await page.close();
});

// Sets the widget box to an exact width, the way a narrow grid column or the
// rail would make it, and waits for the container queries to apply.
async function atWidth(page, box, px) {
  await box.evaluate((b, w) => { b.style.width = w + "px"; }, px);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return box.evaluate((b) => Math.round(b.getBoundingClientRect().width));
}

// For every row: is a word split over two lines although it would fit on
// one, does the title run past two lines, is anything wider than its box,
// and is the due chip under the title or beside it.
function measureRows(box) {
  return box.locator(".todo").evaluate((t) => {
    const out = { split: [], tall: [], wide: [], under: 0, beside: 0, rows: 0 };
    const body = t.closest(".body");
    if (body.scrollWidth > body.clientWidth + 1) out.wide.push("body");
    for (const li of t.querySelectorAll(".todoRow[data-key]")) {
      out.rows++;
      const title = li.querySelector(".todoTitle");
      const text = title.querySelector(".todoText").firstChild;
      if (title.scrollWidth > title.clientWidth + 1) out.wide.push(text.data);
      const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
      if (title.getBoundingClientRect().height > lineHeight * 2 + 1) out.tall.push(text.data);
      const range = document.createRange();
      const re = /\S+/g;
      let m;
      while ((m = re.exec(text.data))) {
        range.setStart(text, m.index);
        range.setEnd(text, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        const width = rects.reduce((sum, r) => sum + r.width, 0);
        // A word longer than the whole line may break; any other may not.
        if (rects.length > 1 && width <= title.clientWidth) out.split.push(m[0]);
      }
      const chip = li.querySelector(".todoSide .badge");
      if (!chip) continue;
      const c = chip.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      if (c.top >= tr.bottom - 1) out.under++;
      else if (c.left >= tr.right - 1) out.beside++;
    }
    return out;
  });
}

test("at 225 pixels titles break only between words and the due chip moves under the title", async () => {
  const { page, box, todo, errors } = await todoPage();
  // The calm look hides the row chips (the group heading says it), so this
  // test asks for coloured chips to see where they sit.
  const chipsOn = { name: "custom", dueStyle: "chips" };
  for (const view of ["list", "cards"]) {
    await setSettings(env.sw, { widgets: { look: chipsOn, items: [{ ...todo, config: { view } }] } });
    await until(() => box.locator('.todo[data-view="' + view + '"] .todoRow[data-key]').count());
    assert.equal(await atWidth(page, box, 225), 225);
    const narrow = await measureRows(box);
    assert.equal(narrow.rows, 6, view);
    assert.deepEqual(narrow.split, [], view + ": no word broken in the middle");
    assert.deepEqual(narrow.tall, [], view + ": titles clamp to two lines");
    assert.deepEqual(narrow.wide, [], view + ": nothing wider than its box");
    assert.equal(narrow.under, narrow.rows, view + ": every due chip sits under its title");
    // With room to spare the chip goes back beside the title.
    assert.equal(await atWidth(page, box, 420), 420);
    const wide = await measureRows(box);
    assert.deepEqual(wide.split, [], view);
    assert.equal(wide.beside, wide.rows, view + ": chips beside the titles when wide");
  }
  // Chips stay one line and never push the widget wider.
  await setSettings(env.sw, { widgets: { look: chipsOn, items: [{ ...todo, config: { view: "chips" } }] } });
  await until(() => box.locator('.todo[data-view="chips"] .todoRow[data-key]').count());
  assert.equal(await atWidth(page, box, 225), 225);
  const chips = await box.locator(".todo").evaluate((t) => {
    const body = t.closest(".body");
    return { wide: body.scrollWidth > body.clientWidth + 1, rows: [...t.querySelectorAll(".todoRow[data-key]")].map((li) => li.getBoundingClientRect().height) };
  });
  assert.equal(chips.wide, false);
  assert.ok(chips.rows.every((h) => h < 34), "each chip is one line: " + chips.rows.join(","));
  assert.deepEqual(errors, []);
  await page.close();
});
