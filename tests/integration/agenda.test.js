"use strict";
// The agenda widget and feed events in the to do widget, with the mock
// calendar from tests/fixtures/feed.ics served over HTTPS.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, setLocal, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");
const { item, openPage, sleep, until } = require("../helpers/widgets.js");

let env;
let servers;
let base;
const FEED = "feedaaaa";
const TOKEN = "private-00112233445566778899aabbccddeeff";

const feedUrl = () => "https://feeds.myschool.test:" + servers.httpsPort + "/calendar/" + TOKEN + "/feed.ics";

function isoDay(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
function dayFromNow(n, h = 0, m = 0) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h, m).getTime();
}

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

async function seed(e, items, extra = {}) {
  await setSettings(e.sw, { widgets: { items }, feeds: [{ id: FEED, name: "Biology class", enabled: true }] });
  await setLocal(e.sw, { feedSecrets: { [FEED]: feedUrl() }, ...extra });
}

async function agendaPage(e, config = {}, extra = {}) {
  const w = item({ row: 0, cols: 6, rows: 10, type: "agenda", config });
  await seed(e, [w], extra);
  const opened = await openPage(e, base + "/");
  opened.w = w;
  opened.box = opened.page.locator('[data-id="' + w.id + '"]');
  return opened;
}

function rowsOf(box) {
  // A redraw can detach rows between the query and the read, so only rows
  // still on the page are read; callers poll until what they want shows.
  return box.locator(".agendaRow").evaluateAll((lis) => lis.filter((li) => li.isConnected).map((li) => ({
    day: li.closest("ul").previousElementSibling.dataset.day,
    heading: li.closest("ul").previousElementSibling.textContent,
    time: li.querySelector(".agendaTime").textContent,
    title: li.querySelector(".agendaTitle").textContent,
    source: li.querySelector(".agendaSource").textContent,
  })));
}

const EVIL = '<script>window.__pwned=1</script><img src=x onerror="window.__pwned=1">';

test("feed events show under the right day with local times, all day and weekly repeats", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const { page, box, errors } = await agendaPage(env, { days: 14 });
  const rows = await until(async () => {
    const r = await rowsOf(box);
    return r.some((x) => x.title === "Field trip") && r.some((x) => x.source === "Canvas") ? r : null;
  }, 8000);
  assert.ok(rows, "feed rows arrived");
  const lab = rows.find((r) => r.title === "Lab report: cells, part 2");
  const labStart = Math.floor(Date.now() / 60000) * 60000 + 30 * 60000;
  assert.equal(lab.day, isoDay(labStart));
  assert.equal(lab.heading, isoDay(labStart) === isoDay(Date.now()) ? "Today" : "Tomorrow");
  assert.equal(lab.source, "Biology class");
  const quiz = rows.find((r) => r.title === "Quiz on <b>atoms</b>");
  assert.equal(quiz.heading, "Tomorrow");
  assert.equal(quiz.time, new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(dayFromNow(1, 10))));
  const trip = rows.filter((r) => r.title === "Field trip");
  assert.deepEqual(trip.map((r) => [r.day, r.time]), [[isoDay(dayFromNow(2)), "All day"]]);
  const club = rows.filter((r) => r.title === "Science club").map((r) => r.day);
  assert.ok(club.includes(isoDay(dayFromNow(7))), club.join());
  assert.ok(!club.includes(isoDay(dayFromNow(3))));
  assert.ok(rows.some((r) => r.title === EVIL));
  // Canvas planner items are merged in with their own badge.
  assert.ok(rows.some((r) => r.source === "Canvas" && r.title === "Atoms quiz"));
  const safe = await page.evaluate(() => ({
    scripts: document.getElementById("coWidgetsHost").shadowRoot.querySelectorAll("script,img,b").length,
    pwned: window.__pwned,
  }));
  assert.deepEqual(safe, { scripts: 0, pwned: undefined });
  // The page never fetched the feed itself and never saw its link.
  assert.ok(!(await page.content()).includes(TOKEN));
  assert.deepEqual(errors, []);
  await page.close();
});

test("turning showFeeds or showCanvas off removes those rows", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const { page, box, w } = await agendaPage(env, {});
  await until(async () => {
    const r = await rowsOf(box);
    return r.some((x) => x.source === "Biology class") && r.some((x) => x.source === "Canvas");
  }, 8000);
  const settings = await getLocal(env.sw, "settings");
  settings.widgets.items[0].config = { ...w.config, showFeeds: false };
  await setLocal(env.sw, { settings });
  assert.ok(await until(async () => !(await rowsOf(box)).some((r) => r.source === "Biology class")));
  assert.ok((await rowsOf(box)).some((r) => r.source === "Canvas"));
  settings.widgets.items[0].config = { showFeeds: true, showCanvas: false };
  await setLocal(env.sw, { settings });
  assert.ok(await until(async () => {
    const r = await rowsOf(box);
    return r.length && r.every((x) => x.source === "Biology class");
  }));
  await page.close();
});

test("stale feed data triggers one refresh and fresh data none", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const cached = { uid: "c1", title: "Cached event", start: dayFromNow(1, 9), end: null, allDay: false, location: null };
  let opened = await agendaPage(env, { showCanvas: false }, { feedEvents: { [FEED]: { t: Date.now() - 2 * 3600000, events: [cached] } } });
  assert.ok(await until(async () => (await rowsOf(opened.box)).some((r) => r.title === "Field trip"), 8000));
  await sleep(1500);
  assert.equal((await servers.log()).feedRequests.length, 1);
  await opened.page.close();

  await servers.setState({});
  opened = await agendaPage(env, { showCanvas: false }, { feedEvents: { [FEED]: { t: Date.now(), events: [cached] } } });
  assert.ok(await until(async () => (await rowsOf(opened.box)).some((r) => r.title === "Cached event")));
  await sleep(1500);
  assert.equal((await servers.log()).feedRequests.length, 0);
  await opened.page.close();
});

test("the to do widget lists feed events tagged Calendar and ticks survive a reload", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const todo = item({ row: 0, cols: 5, rows: 10, type: "todo" });
  await seed(env, [todo]);
  const { page } = await openPage(env, base + "/");
  const box = page.locator('[data-id="' + todo.id + '"]');
  const quiz = box.locator(".todoRow", { hasText: "Quiz on <b>atoms</b>" });
  assert.ok(await until(() => quiz.count(), 8000));
  assert.equal(await quiz.locator(".tagCalendar").textContent(), "Calendar");
  assert.ok(await until(() => box.locator(".todoRow", { hasText: "Atoms quiz" }).count(), 8000), "Canvas rows stay");
  await box.getByRole("checkbox", { name: "Done: Quiz on <b>atoms</b>" }).click();
  // The row strikes through for a moment before it goes, so wait for it.
  assert.equal(await waitFor(() => quiz.count(), 0), 0);
  const stored = await until(async () => {
    const d = ((await getLocal(env.sw, "widgetData")) || {})[todo.id];
    const keys = d && d.doneKeys ? Object.keys(d.doneKeys) : [];
    return keys.find((k) => k.startsWith("feed:" + FEED + ":classroom_quiz@google.com:")) || null;
  });
  assert.ok(stored);
  await page.reload();
  assert.ok(await until(() => box.locator(".todoRow", { hasText: "Field trip" }).count(), 8000));
  assert.equal(await box.locator(".todoRow", { hasText: "Quiz on <b>atoms</b>" }).count(), 0);
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  await page.close();
});

// The same feed seen from two time zones: the instant is the same, the
// clock time follows the browser.
for (const zone of ["Asia/Tokyo", "America/Los_Angeles"]) {
  test("times follow the browser time zone: " + zone, async (t) => {
    if (!servers.httpsPort) return t.skip("no openssl");
    const e = await launch({ timezoneId: zone });
    try {
      const { page, box } = await agendaPage(e, { days: 7, showCanvas: false });
      const rows = await until(async () => {
        const r = await rowsOf(box);
        return r.some((x) => x.title.startsWith("Quiz")) ? r : null;
      }, 8000);
      const quiz = rows.find((r) => r.title.startsWith("Quiz"));
      const instant = dayFromNow(1, 10);
      const want = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(instant));
      assert.equal(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), zone);
      assert.equal(quiz.time, want);
      const zoneDay = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
      assert.equal(quiz.day, zoneDay);
      await page.close();
    } finally {
      await e.close();
    }
  });
}
