"use strict";
// Feed downloads with a fake fetch. Every failure reason and every console
// call is checked for the secret link (Review Focus 2).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const consoleCalls = [];
const spyConsole = {};
for (const k of ["log", "debug", "info", "warn", "error"]) spyConsole[k] = (...args) => consoleCalls.push(args.map(String).join(" "));

const CO = loadCO(
  ["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/netlog.js", "core/ics.js", "background/feeds.js"],
  { console: spyConsole, URL, Intl, Date, TextDecoder, AbortController, setTimeout, clearTimeout },
);
const F = CO.feeds;

const TOKEN = "private-0f1e2d3c4b5a69788796a5b4c3d2e1f0";
const SECRET = "https://calendar.example.com/calendar/ical/class%40group.calendar.google.com/" + TOKEN + "/basic.ics";
const ID = "abcd1234";
const NOW = Date.UTC(2026, 11, 2, 12);
const GOOD = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20261203T150000Z\r\nSUMMARY:Lab report\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:old\r\nDTSTART:20250101T150000Z\r\nSUMMARY:Too old\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

test("parseFeedUrl accepts https and webcal links only", () => {
  const ok = F.parseFeedUrl("  webcal://calendar.example.com/x/basic.ics ");
  assert.deepEqual(plain(ok), { ok: true, url: "https://calendar.example.com/x/basic.ics", host: "calendar.example.com" });
  assert.equal(F.parseFeedUrl("WEBCAL://Calendar.Example.com/x").host, "calendar.example.com");
  assert.equal(F.parseFeedUrl(SECRET).ok, true);
  const bad = {
    http: "http://calendar.example.com/x.ics",
    creds: "https://user:pw@calendar.example.com/x.ics",
    user: "https://user@calendar.example.com/x.ics",
    ipv4: "https://192.168.1.10/x.ics",
    ipv6: "https://[::1]/x.ics",
    local: "https://localhost/x.ics",
    dotlocal: "https://printer.local/x.ics",
    nodot: "https://intranet/x.ics",
    long: "https://calendar.example.com/" + "a".repeat(2500),
    junk: "not a link",
    empty: "",
    ftp: "ftp://calendar.example.com/x",
  };
  for (const [name, text] of Object.entries(bad)) {
    const r = F.parseFeedUrl(text);
    assert.equal(r.ok, false, name);
    assert.equal(typeof r.reason, "string", name);
    assert.ok(!r.reason.includes("calendar.example.com") && !r.reason.includes("x.ics"), name + ": " + r.reason);
  }
  assert.equal(F.parseFeedUrl(null).ok, false);
});

function fakeArea(initial) {
  const data = JSON.parse(JSON.stringify(initial));
  return {
    data,
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) { Object.assign(data, JSON.parse(JSON.stringify(obj))); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
}

function setup({ granted = true, cache, secret = SECRET } = {}) {
  const s = CO.schema.defaults();
  s.feeds = [{ id: ID, name: "Biology", enabled: true }];
  const local = fakeArea({ settings: s, feedSecrets: { [ID]: secret }, ...(cache ? { feedEvents: { [ID]: cache } } : {}) });
  const asked = [];
  const ext = {
    storage: { local },
    permissions: { async contains(q) { asked.push(q); return granted; } },
  };
  return { ext, local, asked };
}

function textBody(text, { status = 200, headers = {}, type = "basic", url = SECRET, redirected = false } = {}) {
  const bytes = new TextEncoder().encode(text);
  return {
    status, ok: status >= 200 && status < 300, type, url, redirected,
    headers: { get: (n) => (Object.prototype.hasOwnProperty.call(headers, n.toLowerCase()) ? headers[n.toLowerCase()] : null) },
    body: {
      getReader() {
        let sent = false;
        return {
          async read() {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: bytes };
          },
          async cancel() {},
        };
      },
    },
  };
}

function deps(fetchImpl, extra = {}) {
  const calls = [];
  return {
    calls,
    now: () => NOW,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return fetchImpl(url, init, calls.length);
    },
    ...extra,
  };
}

function noSecret(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const part of [SECRET, TOKEN, "basic.ics", "class%40group"]) assert.ok(!text.includes(part), "leaked " + part + " in " + text);
}

test("a good feed stores events in the window and logs only the host", async () => {
  consoleCalls.length = 0;
  const { ext, local, asked } = setup();
  const d = deps(() => textBody(GOOD));
  const r = await F.refresh(ext, ID, d);
  assert.deepEqual(plain(r), { ok: true, count: 1, truncated: false, cached: false });
  assert.deepEqual(plain(asked), [{ origins: ["https://calendar.example.com/*"] }]);
  assert.equal(d.calls.length, 1);
  assert.equal(d.calls[0].url, SECRET);
  assert.equal(d.calls[0].init.credentials, "omit");
  assert.equal(d.calls[0].init.redirect, "follow");
  assert.ok(d.calls[0].init.signal);
  const stored = local.data.feedEvents[ID];
  assert.equal(stored.t, NOW);
  assert.deepEqual(stored.events.map((e) => e.title), ["Lab report"]);
  assert.deepEqual(local.data.networkLog.map((e) => [e.host, e.purpose]), [["calendar.example.com", "calendar feed"]]);
  noSecret(local.data.networkLog);
  noSecret(r);
  noSecret(consoleCalls);
});

test("a fresh cache makes no request unless forced", async () => {
  const { ext } = setup({ cache: { t: NOW - 10 * 60000, events: [] } });
  const d = deps(() => textBody(GOOD));
  const r = await F.refresh(ext, ID, d);
  assert.equal(r.ok, true);
  assert.equal(r.cached, true);
  assert.equal(d.calls.length, 0);
  const stale = setup({ cache: { t: NOW - 31 * 60000, events: [] } });
  const d2 = deps(() => textBody(GOOD));
  await F.refresh(stale.ext, ID, d2);
  assert.equal(d2.calls.length, 1);
  const d3 = deps(() => textBody(GOOD));
  await F.refresh(ext, ID, { ...d3, force: true });
  assert.equal(d3.calls.length, 1);
});

async function failure(fetchImpl, setupOpts, extra) {
  consoleCalls.length = 0;
  const { ext, local } = setup(setupOpts);
  const before = JSON.stringify(local.data.feedEvents);
  const d = deps(fetchImpl, extra);
  const r = await F.refresh(ext, ID, d);
  assert.equal(r.ok, false);
  noSecret(r);
  noSecret(consoleCalls);
  assert.equal(JSON.stringify(local.data.feedEvents), before, "nothing half stored");
  return { r, d, local };
}

test("no permission means no request", async () => {
  const { r, d } = await failure(() => textBody(GOOD), { granted: false });
  assert.equal(r.code, "permission");
  assert.equal(d.calls.length, 0);
});

test("an HTML page is not a calendar", async () => {
  const { r } = await failure(() => textBody("<!doctype html><html><body>Sign in</body></html>"));
  assert.match(r.reason, /not a calendar/);
});

test("404 and 403 give fixed sentences", async () => {
  const a = await failure(() => textBody("nope", { status: 404 }));
  assert.match(a.r.reason, /was not found/);
  const b = await failure(() => textBody("nope", { status: 403 }));
  assert.match(b.r.reason, /refused/);
  const c = await failure(() => textBody("nope", { status: 500 }));
  assert.match(c.r.reason, /had a problem/);
});

// Chrome hides where a manual redirect goes, so redirects are followed and
// the final address is checked instead (Phase 4 open problem).
test("a redirect to another host is refused after the fact and a same host one is kept", async () => {
  const other = await failure(() => textBody(GOOD, { url: "https://evil.example.net/steal.ics", redirected: true }));
  assert.match(other.r.reason, /another address/);
  assert.equal(other.d.calls.length, 1);
  const sub = await failure(() => textBody(GOOD, { url: "https://calendar.example.com.evil.example/x.ics", redirected: true }));
  assert.match(sub.r.reason, /another address/);
  const plainHttp = await failure(() => textBody(GOOD, { url: "http://calendar.example.com/x.ics", redirected: true }));
  assert.match(plainHttp.r.reason, /another address/);
  const opaque = await failure(() => textBody("", { status: 0, type: "opaqueredirect", url: "" }));
  assert.match(opaque.r.reason, /another address/);

  const { ext, local } = setup();
  const d = deps(() => textBody(GOOD, { url: "https://Calendar.Example.com/calendar/new.ics", redirected: true }));
  const r = await F.refresh(ext, ID, d);
  assert.equal(r.ok, true);
  assert.equal(d.calls.length, 1);
  assert.equal(d.calls[0].init.credentials, "omit");
  assert.equal(d.calls[0].init.redirect, "follow");
  assert.equal(local.data.networkLog.length, 1);
  assert.deepEqual(local.data.feedEvents[ID].events.map((e) => e.title), ["Lab report"]);
});

test("a stream over 2 MB stops and reports too big", async () => {
  let reads = 0;
  const huge = () => ({
    status: 200, ok: true, type: "basic", headers: { get: () => null },
    body: {
      getReader() {
        return {
          async read() {
            reads++;
            return { done: false, value: new Uint8Array(256 * 1024).fill(65) };
          },
          async cancel() {},
        };
      },
    },
  });
  const { r } = await failure(huge);
  assert.match(r.reason, /too big/);
  assert.ok(reads <= 10, String(reads));
});

test("a thrown network error or a timeout never shows the link", async () => {
  const thrown = await failure(() => { throw new TypeError("Failed to fetch " + SECRET); });
  assert.match(thrown.r.reason, /could not be reached/);
  const slow = await failure((url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted " + SECRET), { name: "AbortError" })));
  }), {}, { timeoutMs: 30 });
  assert.match(slow.r.reason, /too long/);
});

test("a missing secret, an unknown feed and a bad stored link are refused calmly", async () => {
  const missing = await failure(() => textBody(GOOD), { secret: null });
  assert.match(missing.r.reason, /link for this feed is missing/);
  const badLink = await failure(() => textBody(GOOD), { secret: "http://calendar.example.com/x.ics" });
  assert.match(badLink.r.reason, /link for this feed is missing/);
  const { ext } = setup();
  const r = await F.refresh(ext, "zzzz9999", deps(() => textBody(GOOD)));
  assert.equal(r.ok, false);
  const bad = await F.refresh(ext, "../x", deps(() => textBody(GOOD)));
  assert.equal(bad.ok, false);
});

test("list gives names, hosts and last good refresh, never the link", async () => {
  const { ext } = setup({ cache: { t: NOW - 1000, events: [] } });
  const rows = plain(await F.list(ext));
  assert.deepEqual(rows, [{ id: ID, name: "Biology", enabled: true, host: "calendar.example.com", lastOk: NOW - 1000 }]);
  noSecret(rows);
});
