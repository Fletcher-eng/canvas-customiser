"use strict";
// Calendar feeds on the settings page, against a mock calendar host. The
// link is a secret, so every place it could leak is checked.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServers } = require("../helpers/server.js");
const { launch, setSettings, getLocal, clearLocal, waitFor } = require("../helpers/harness.js");

let env;
let servers;

const TOKEN = "private-9f8e7d6c5b4a39281706f5e4d3c2b1a0";
const feedUrl = (file = "feed.ics") => "https://feeds.myschool.test:" + servers.httpsPort + "/calendar/ical/class/" + TOKEN + "/" + file;

test.before(async () => {
  servers = await startServers();
  env = await launch();
});

test.after(async () => {
  await env.close();
  servers.close();
});

test.beforeEach(async () => {
  await clearLocal(env.sw);
  await servers.setState({});
  await setSettings(env.sw, {});
});

async function openOptions() {
  const options = await env.ctx.newPage();
  const consoleText = [];
  options.on("console", (m) => consoleText.push(m.text()));
  await options.goto("chrome-extension://" + env.extId + "/options/options.html");
  await options.locator("#addFeed").waitFor();
  return { options, consoleText };
}

async function addFeed(options, name, url) {
  await options.locator("#feedName").fill(name);
  await options.locator("#feedUrl").fill(url);
  await options.getByRole("button", { name: "Add feed" }).click();
}

function assertNoSecret(label, text) {
  for (const part of [TOKEN, "/calendar/ical/class", "feed.ics", "missing.ics", "toSame.ics", "toOther.ics"]) assert.ok(!String(text).includes(part), label + " holds " + part);
}

test("adding a feed keeps the link only in feedSecrets and loads its events", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const { options, consoleText } = await openOptions();
  assert.equal(await options.locator("#feedUrl").getAttribute("type"), "password");
  await addFeed(options, "Biology class", feedUrl());
  assert.match(await waitFor(async () => {
    const s = await options.locator("#feedStatus").textContent();
    return /events? found/.test(s) ? "done" : s;
  }, "done", 8000), /done/);
  assert.match(await options.locator("#feedStatus").textContent(), /^\d+ events? found\.?$/);

  const secrets = await getLocal(env.sw, "feedSecrets");
  const ids = Object.keys(secrets);
  assert.equal(ids.length, 1);
  assert.equal(secrets[ids[0]], feedUrl());
  const settings = await getLocal(env.sw, "settings");
  assert.deepEqual(settings.feeds, [{ id: ids[0], name: "Biology class", enabled: true }]);
  assertNoSecret("settings", JSON.stringify(settings));
  const events = (await getLocal(env.sw, "feedEvents"))[ids[0]].events;
  const titles = events.map((e) => e.title);
  assert.ok(titles.includes("Lab report: cells, part 2"));
  assert.ok(titles.includes("Field trip"));
  assert.ok(titles.filter((x) => x === "Science club").length >= 2);
  assert.ok(titles.includes('<script>window.__pwned=1</script><img src=x onerror="window.__pwned=1">'));

  const log = await getLocal(env.sw, "networkLog");
  assert.deepEqual(log.map((e) => [e.host, e.purpose]), [["feeds.myschool.test", "calendar feed"]]);
  assertNoSecret("network log", JSON.stringify(log));
  const feedReqs = (await servers.log()).feedRequests;
  assert.equal(feedReqs.length, 1);
  assert.equal(feedReqs[0].cookie, "", "no cookies are sent");

  // The list shows the name and host, and the link is never shown again.
  const item = options.locator("#feedList li");
  assert.equal(await item.count(), 1);
  assert.match(await item.textContent(), /Biology class/);
  assert.match(await item.textContent(), /feeds\.myschool\.test/);
  assert.equal(await options.locator("#feedUrl").inputValue(), "");
  assertNoSecret("page", await options.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll("input")].map((i) => i.value).join(" ")));

  const exported = await options.evaluate(() => CO.getStore().exportJson());
  assertNoSecret("export", exported);
  assert.ok(!exported.includes("feedSecrets") && !exported.includes("feedEvents"));
  assertNoSecret("console", consoleText.join("\n"));
  assert.equal(await options.evaluate(() => window.__pwned), undefined);

  // Refresh now asks again even though the cache is fresh.
  await options.getByRole("button", { name: "Refresh Biology class now" }).click();
  assert.equal(await waitFor(async () => (await servers.log()).feedRequests.length, 2, 6000), 2);
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "networkLog")).length, 2, 3000), 2);

  // The switch turns the feed off in settings only.
  await options.getByRole("switch", { name: "Show Biology class" }).uncheck();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).feeds[0].enabled, false, 3000), false);

  // Remove takes away the secret, the events and the entry.
  await options.getByRole("button", { name: "Remove Biology class" }).click();
  assert.equal(await waitFor(async () => (await getLocal(env.sw, "settings")).feeds.length, 0, 3000), 0);
  assert.deepEqual(await getLocal(env.sw, "feedSecrets"), {});
  assert.deepEqual(await getLocal(env.sw, "feedEvents"), {});
  // The list redraws after the storage writes, so it is polled.
  assert.equal(await waitFor(() => options.locator("#feedList li.feed").count(), 0, 3000), 0);
  await options.close();
});

test("a feed that answers 404 shows the reason and stores nothing", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const { options, consoleText } = await openOptions();
  await addFeed(options, "Old link", feedUrl("missing.ics"));
  assert.equal(await waitFor(async () => /was not found/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  assertNoSecret("status", await options.locator("#feedStatus").textContent());
  assert.deepEqual(await getLocal(env.sw, "feedSecrets") || {}, {});
  assert.deepEqual(await getLocal(env.sw, "feedEvents") || {}, {});
  assert.deepEqual((await getLocal(env.sw, "settings")).feeds, []);
  // The link stays in the box so it can be fixed, but is still hidden.
  assert.equal(await options.locator("#feedUrl").getAttribute("type"), "password");
  assertNoSecret("console", consoleText.join("\n"));
  await options.close();
});

test("an HTML page instead of a calendar is refused", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  await servers.setState({ feedMode: "html" });
  const { options } = await openOptions();
  await addFeed(options, "Sign in page", feedUrl());
  assert.equal(await waitFor(async () => /not a calendar/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  assert.deepEqual((await getLocal(env.sw, "settings")).feeds, []);
  await options.close();
});

test("bad links are refused before anything is asked or stored", async () => {
  const { options } = await openOptions();
  for (const [link, reason] of [["http://feeds.myschool.test/x.ics", /https or webcal/], ["https://192.168.0.2/x.ics", /number address/], ["nonsense", /does not look like a link/]]) {
    await addFeed(options, "Bad", link);
    assert.match(await options.locator("#feedStatus").textContent(), reason);
  }
  await addFeed(options, "", feedUrl());
  assert.match(await options.locator("#feedStatus").textContent(), /title first/);
  assert.equal((await servers.log()).feedRequests.length, 0);
  assert.equal(await getLocal(env.sw, "feedSecrets"), undefined);
  await options.close();
});

// Review item I4: a feed on the school's own address shares its permission.
test("removing a feed on the school's own domain keeps the domain, its scripts and its permission", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const HOST = "canvas.myschool.test";
  const schoolFeed = (file) => "https://" + HOST + ":" + servers.httpsPort + "/feeds/calendars/" + file;
  await setSettings(env.sw, { domains: [HOST] });
  const { options } = await openOptions();
  const sync = await options.evaluate(() => chrome.runtime.sendMessage({ type: "domains:sync" }));
  assert.equal(sync.ok, true);
  // The test build always has this host, so a real removal would throw;
  // recording the calls shows what Easel asked for.
  await options.evaluate(() => {
    window.__removed = [];
    chrome.permissions.remove = (p) => {
      window.__removed.push(...(p.origins || []));
      return Promise.resolve(true);
    };
  });
  // A stale link: the first download fails and the feed is forgotten.
  await addFeed(options, "Old school calendar", schoolFeed("missing.ics"));
  assert.equal(await waitFor(async () => /Nothing was saved/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  // A working link that is then removed by hand.
  await addFeed(options, "School calendar", schoolFeed("feed.ics"));
  assert.equal(await waitFor(async () => /events? found/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  await options.getByRole("button", { name: "Remove School calendar" }).click();
  assert.equal(await waitFor(async () => /was removed/.test(await options.locator("#feedStatus").textContent()), true, 4000), true);
  const removed = await options.evaluate(() => window.__removed);
  assert.ok(!removed.some((o) => o.includes(HOST)), "asked to give back " + JSON.stringify(removed));
  assert.deepEqual((await getLocal(env.sw, "settings")).domains, [HOST]);
  const ids = await env.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts().then((l) => l.map((s) => s.id).sort()));
  assert.deepEqual(ids, ["coEarly:" + HOST, "coIdle:" + HOST]);
  await options.close();
});

// Phase 4 open problem: a redirect to the same host used to be refused too.
test("a feed redirect to the same host works and one to another host is refused", async (t) => {
  if (!servers.httpsPort) return t.skip("no openssl");
  const { options, consoleText } = await openOptions();
  await addFeed(options, "Moved calendar", feedUrl("toSame.ics"));
  assert.equal(await waitFor(async () => /events? found/.test(await options.locator("#feedStatus").textContent()), true, 8000), true);
  const reqs = (await servers.log()).feedRequests;
  assert.deepEqual(reqs.map((r) => r.path.split("/").pop()), ["toSame.ics", "feed.ics"]);
  assert.ok(reqs.every((r) => r.cookie === ""), "no cookies are sent");
  const ids = Object.keys(await getLocal(env.sw, "feedSecrets"));
  assert.equal(ids.length, 1);
  assert.ok((await getLocal(env.sw, "feedEvents"))[ids[0]].events.length > 0);
  await options.close();

  await clearLocal(env.sw);
  await setSettings(env.sw, {});
  await servers.setState({});
  const second = await openOptions();
  await addFeed(second.options, "Sneaky calendar", feedUrl("toOther.ics"));
  assert.equal(await waitFor(async () => /another address/.test(await second.options.locator("#feedStatus").textContent()), true, 8000), true);
  // The browser did follow it, which is why the end address is checked.
  assert.deepEqual((await servers.log()).feedRequests.map((r) => r.host.split(":")[0]), ["feeds.myschool.test", "canvas.myschool.test"]);
  assert.deepEqual(await getLocal(env.sw, "feedSecrets") || {}, {});
  assert.deepEqual(await getLocal(env.sw, "feedEvents") || {}, {});
  assert.deepEqual((await getLocal(env.sw, "settings")).feeds, []);
  for (const [label, text] of [["status", await second.options.locator("#feedStatus").textContent()], ["console", consoleText.concat(second.consoleText).join("\n")],
    ["network log", JSON.stringify(await getLocal(env.sw, "networkLog") || [])]]) assertNoSecret(label, text);
  await second.options.close();
});

// Review Part 1 W6: after a reset the secret link must not linger with no
// way to delete it from the settings page.
async function seedFeed(id) {
  await setSettings(env.sw, { feeds: [{ id, name: "Biology class", enabled: true }] });
  await env.sw.evaluate(({ id, url }) => chrome.storage.local.set({
    feedSecrets: { [id]: url, orphan01: url + "?x=1" },
    feedEvents: { [id]: { events: [] }, orphan01: { events: [] } },
  }), { id, url: feedUrl() });
}

test("Reset everything says it deletes calendar links, and does", async () => {
  await seedFeed("feedaaaa");
  const { options } = await openOptions();
  const asked = [];
  options.on("dialog", (d) => { asked.push(d.message()); d.accept(); });
  await options.getByRole("button", { name: "Reset everything" }).click();
  assert.equal(await waitFor(async () => JSON.stringify((await getLocal(env.sw, "feedSecrets")) || {}), "{}", 4000), "{}");
  assert.match(asked.join(" "), /calendar links/);
  assert.deepEqual((await getLocal(env.sw, "feedEvents")) || {}, {});
  assert.deepEqual((await getLocal(env.sw, "settings")).feeds, []);
  await options.close();
});

test("Delete all calendar links removes every link, even one no row shows", async () => {
  await seedFeed("feedbbbb");
  const { options } = await openOptions();
  const asked = [];
  options.on("dialog", (d) => { asked.push(d.message()); d.accept(); });
  await options.getByRole("button", { name: "Delete all calendar links" }).click();
  assert.equal(await waitFor(async () => JSON.stringify((await getLocal(env.sw, "feedSecrets")) || {}), "{}", 4000), "{}");
  assert.equal(asked.length, 1);
  assert.deepEqual((await getLocal(env.sw, "feedEvents")) || {}, {});
  assert.deepEqual((await getLocal(env.sw, "settings")).feeds, []);
  // The message comes after the list redraws, so it is polled.
  assert.equal(await waitFor(async () => /deleted/.test(await options.locator("#feedStatus").textContent()), true, 3000), true);
  assertNoSecret("status", await options.locator("#feedStatus").textContent());
  await options.close();
});

test("Delete all calendar links does nothing when the question is answered no", async () => {
  await seedFeed("feedcccc");
  const { options } = await openOptions();
  options.on("dialog", (d) => d.dismiss());
  await options.getByRole("button", { name: "Delete all calendar links" }).click();
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(Object.keys(await getLocal(env.sw, "feedSecrets")).length, 2);
  await options.close();
});
