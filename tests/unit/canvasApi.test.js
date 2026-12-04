"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "api/canvasApi.js"], { URL, URLSearchParams, crypto: globalThis.crypto, TextEncoder });
const ORIGIN = "https://school.instructure.com";

function headers(map = {}) {
  const lower = {};
  for (const [k, v] of Object.entries(map)) lower[k.toLowerCase()] = String(v);
  return { get: (name) => (name.toLowerCase() in lower ? lower[name.toLowerCase()] : null) };
}

function res(body, { status = 200, hdrs = {}, redirected = false } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return { status, ok: status >= 200 && status < 300, redirected, headers: headers(hdrs), text: async () => text };
}

// A scripted fetch: each call takes the next answer (a response, an Error to
// throw, or a function of the url), and it records concurrency.
function fakeFetch(answers) {
  const f = async (url, init) => {
    f.calls.push({ url: String(url), init });
    f.inFlight++;
    f.maxInFlight = Math.max(f.maxInFlight, f.inFlight);
    await new Promise((r) => setImmediate(r));
    f.inFlight--;
    let a = answers.length > 1 ? answers.shift() : answers[0];
    if (typeof a === "function") a = a(String(url));
    if (a instanceof Error) throw a;
    return a;
  };
  f.calls = [];
  f.inFlight = 0;
  f.maxInFlight = 0;
  return f;
}

function client(fetch, extra = {}) {
  const sleeps = [];
  const c = CO.api.createClient({
    fetch,
    sleep: async (ms) => { sleeps.push(ms); },
    now: () => 1000,
    random: () => 0.5,
    origin: ORIGIN,
    ...extra,
  });
  c.sleeps = sleeps;
  return c;
}

async function kindOf(promise) {
  try {
    await promise;
    return "resolved";
  } catch (e) {
    assert.equal(e.name, "ApiError");
    return e.kind;
  }
}

test("getAll follows a three page Link chain", async () => {
  const link = (n) => '<' + ORIGIN + '/api/v1/courses?page=' + n + '&per_page=50>; rel="next", <' + ORIGIN + '/api/v1/courses?page=1>; rel="first"';
  const f = fakeFetch([
    res([1, 2], { hdrs: { Link: link(2) } }),
    res([3], { hdrs: { Link: link(3) } }),
    res([4], { hdrs: { Link: '<' + ORIGIN + '/api/v1/courses?page=1>; rel="first"' } }),
  ]);
  const all = await client(f).getAll("/api/v1/courses", { include: ["a"] });
  assert.deepEqual(plain(all), [1, 2, 3, 4]);
  assert.equal(f.calls.length, 3);
  assert.match(f.calls[0].url, /per_page=50/);
  assert.match(f.calls[1].url, /page=2/);
});

test("getAll does not follow a next link to another origin or path", async () => {
  for (const next of ["https://evil.test/api/v1/courses?page=2", ORIGIN + "/login?page=2"]) {
    const f = fakeFetch([res([1], { hdrs: { Link: "<" + next + '>; rel="next"' } }), res([2])]);
    const all = await client(f).getAll("/api/v1/courses");
    assert.deepEqual(plain(all), [1]);
    assert.equal(f.calls.length, 1);
  }
});

test("getAll stops at maxPages", async () => {
  let n = 0;
  const f = fakeFetch([() => res([++n], { hdrs: { Link: "<" + ORIGIN + "/api/v1/x?page=" + (n + 1) + '>; rel="next"' } })]);
  const all = await client(f).getAll("/api/v1/x", {}, { maxPages: 2 });
  assert.deepEqual(plain(all), [1, 2]);
  assert.equal(f.calls.length, 2);
});

test("requests never overlap", async () => {
  const f = fakeFetch([res([1])]);
  const c = client(f);
  await Promise.all(Array.from({ length: 10 }, (_, i) => c.get("/api/v1/x" + i)));
  assert.equal(f.calls.length, 10);
  assert.equal(f.maxInFlight, 1);
});

test("two identical calls in the TTL make one fetch", async () => {
  const f = fakeFetch([res({ a: 1 })]);
  const c = client(f);
  const a = await c.get("/api/v1/users/self/colors");
  const b = await c.get("/api/v1/users/self/colors");
  assert.deepEqual(plain(a.data), { a: 1 });
  assert.deepEqual(plain(b.data), { a: 1 });
  assert.equal(f.calls.length, 1);
  await Promise.all([c.get("/api/v1/y"), c.get("/api/v1/y")]);
  assert.equal(f.calls.length, 2);
  await c.clearCache();
  await c.get("/api/v1/y");
  assert.equal(f.calls.length, 3);
});

test("a stale cache entry is fetched again", async () => {
  let t = 0;
  const f = fakeFetch([res([1])]);
  const c = client(f, { now: () => t });
  await c.get("/api/v1/x");
  t = 299999;
  await c.get("/api/v1/x");
  assert.equal(f.calls.length, 1);
  t = 300001;
  await c.get("/api/v1/x");
  assert.equal(f.calls.length, 2);
});

test("the request is a same origin GET asking for string ids", async () => {
  const f = fakeFetch([res([])]);
  await client(f).get("/api/v1/x");
  const init = f.calls[0].init;
  assert.equal(init.method, "GET");
  assert.equal(init.credentials, "same-origin");
  assert.equal(init.headers.Accept, "application/json+canvas-string-ids");
});

test("a while(1); prefix is stripped", async () => {
  const f = fakeFetch([res("while(1);[1]")]);
  assert.deepEqual(plain((await client(f).get("/api/v1/x")).data), [1]);
});

test("a rate limit 403 is retried after a backoff", async () => {
  const f = fakeFetch([res("403 Forbidden (Rate Limit Exceeded)", { status: 403 }), res([1])]);
  const c = client(f);
  const r = await c.get("/api/v1/x");
  assert.deepEqual(plain(r.data), [1]);
  assert.equal(f.calls.length, 2);
  assert.ok(c.sleeps.some((ms) => ms >= 500 && ms <= 750), c.sleeps.join());
});

test("three rate limits in a row fail after exactly four fetches", async () => {
  const f = fakeFetch([res("nope", { status: 403, hdrs: { "X-Rate-Limit-Remaining": "0" } })]);
  assert.equal(await kindOf(client(f).get("/api/v1/x")), "rateLimit");
  assert.equal(f.calls.length, 4);
  const g = fakeFetch([res("slow down", { status: 429, hdrs: { "Retry-After": "3" } })]);
  const c = client(g);
  assert.equal(await kindOf(c.get("/api/v1/x")), "rateLimit");
  assert.equal(g.calls.length, 4);
  assert.ok(c.sleeps.includes(3000), c.sleeps.join());
});

test("a low remaining budget adds a gap", async () => {
  const f = fakeFetch([res([1], { hdrs: { "X-Rate-Limit-Remaining": "20" } }), res([2])]);
  const c = client(f);
  await c.get("/api/v1/a");
  await c.get("/api/v1/b");
  assert.ok(c.sleeps.some((ms) => ms >= 2000), c.sleeps.join());
  const g = fakeFetch([res([1], { hdrs: { "X-Rate-Limit-Remaining": "100" } }), res([2])]);
  const d = client(g);
  await d.get("/api/v1/a");
  await d.get("/api/v1/b");
  assert.ok(d.sleeps.some((ms) => ms >= 500 && ms < 2000), d.sleeps.join());
});

test("auth problems are reported as auth", async () => {
  assert.equal(await kindOf(client(fakeFetch([res("<!doctype html><title>Log in</title>")])).get("/api/v1/x")), "auth");
  assert.equal(await kindOf(client(fakeFetch([res("{}", { status: 401 })])).get("/api/v1/x")), "auth");
  assert.equal(await kindOf(client(fakeFetch([res("[]", { redirected: true })])).get("/api/v1/x")), "auth");
});

test("other failures have their own kinds", async () => {
  const net = fakeFetch([new Error("offline")]);
  assert.equal(await kindOf(client(net).get("/api/v1/x")), "network");
  assert.equal(net.calls.length, 1);
  const notFound = fakeFetch([res("{}", { status: 404 })]);
  assert.equal(await kindOf(client(notFound).get("/api/v1/x")), "server");
  assert.equal(notFound.calls.length, 1);
  const down = fakeFetch([res("oops", { status: 503 })]);
  assert.equal(await kindOf(client(down).get("/api/v1/x")), "server");
  assert.equal(down.calls.length, 2);
  const flaky = fakeFetch([res("oops", { status: 500 }), res([7])]);
  assert.deepEqual(plain((await client(flaky).get("/api/v1/x")).data), [7]);
  assert.equal(await kindOf(client(fakeFetch([res("{broken")])).get("/api/v1/x")), "parse");
});

test("bad paths are refused before any fetch", async () => {
  const f = fakeFetch([res([])]);
  const c = client(f);
  for (const p of ["/courses", "https://evil.test/api/v1/x", "//evil.test/api/v1/x", "/api/v1/../login", 42]) {
    assert.equal(await kindOf(c.get(p)), "badRequest", String(p));
  }
  assert.equal(f.calls.length, 0);
});

test("array params repeat with brackets", async () => {
  const f = fakeFetch([res([])]);
  await client(f).get("/api/v1/courses", { include: ["a", "b"], enrollment_state: "active" });
  const u = new URL(f.calls[0].url);
  assert.equal(u.origin, ORIGIN);
  assert.equal(u.search, "?include%5B%5D=a&include%5B%5D=b&enrollment_state=active");
  assert.match(decodeURIComponent(u.search), /include\[\]=a&include\[\]=b/);
});

test("an outside cache is used when given", async () => {
  const store = new Map();
  const cache = { get: async (k) => store.get(k), set: async (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))); } };
  const f = fakeFetch([res([1], { hdrs: { Link: "x" } })]);
  await client(f, { cache }).get("/api/v1/x");
  const again = await client(f, { cache }).get("/api/v1/x");
  assert.equal(f.calls.length, 1);
  assert.deepEqual(plain(again.data), [1]);
  assert.equal(again.headers.get("link"), "x");
});

// Review Part 1 W7: a shared browser profile must never show one student
// another student's cached grades.
function userCache() {
  const store = new Map();
  return {
    store,
    get: async (k) => store.get(k),
    set: async (k, v) => { if (v === undefined) store.delete(k); else store.set(k, JSON.parse(JSON.stringify(v))); },
    clear: async () => { for (const k of [...store.keys()]) if (k.startsWith("apiCache:")) store.delete(k); },
  };
}
function asUser(id, body) {
  return (url) => (url.includes("/api/v1/users/self") ? res({ id, name: "Student " + id }) : res(body));
}

test("a per user client keys the cache by a hash of the signed in user, never the raw id", async () => {
  const cache = userCache();
  const f = fakeFetch([asUser("4242", [{ total_scores: 91 }])]);
  await client(f, { cache, perUser: true }).get("/api/v1/courses");
  const keys = [...cache.store.keys()];
  assert.ok(keys.some((k) => k.endsWith(ORIGIN + "/api/v1/courses")), keys.join());
  for (const k of keys) assert.ok(!k.includes("4242"), k);
  assert.ok(!JSON.stringify([...cache.store.values()]).includes("4242"));
});

test("another user on the same browser never sees the last user's cached answer", async () => {
  const cache = userCache();
  const a = fakeFetch([asUser("1", [{ score: "A" }])]);
  const first = await client(a, { cache, perUser: true }).get("/api/v1/courses");
  assert.deepEqual(plain(first.data), [{ score: "A" }]);
  const b = fakeFetch([asUser("2", [{ score: "B" }])]);
  const second = await client(b, { cache, perUser: true }).get("/api/v1/courses");
  assert.deepEqual(plain(second.data), [{ score: "B" }]);
  assert.ok(b.calls.some((c) => c.url.endsWith("/api/v1/courses?")) || b.calls.some((c) => /\/api\/v1\/courses$/.test(c.url)));
  // The first user's entries are gone, not just hidden.
  assert.ok(!JSON.stringify([...cache.store.values()]).includes('"A"'));
});

test("the same user on a new page reuses the cache and asks who they are only once", async () => {
  const cache = userCache();
  await client(fakeFetch([asUser("7", [1])]), { cache, perUser: true }).get("/api/v1/x");
  const f = fakeFetch([asUser("7", [2])]);
  const c = client(f, { cache, perUser: true });
  assert.deepEqual(plain((await c.get("/api/v1/x")).data), [1]);
  await c.get("/api/v1/y");
  assert.equal(f.calls.filter((q) => q.url.includes("/users/self")).length, 1);
});

test("when the user cannot be found, nothing is cached or read from the cache", async () => {
  const cache = userCache();
  await cache.set("apiCache:" + ORIGIN + "/api/v1/x", { ts: 1000, data: ["old"], status: 200, headers: {} });
  const f = fakeFetch([(url) => (url.includes("/users/self") ? res("{}", { status: 404 }) : res(["new"]))]);
  const r = await client(f, { cache, perUser: true }).get("/api/v1/x");
  assert.deepEqual(plain(r.data), ["new"]);
  assert.equal([...cache.store.keys()].length, 1);
});

test("a signed out answer drops the whole cache", async () => {
  const cache = userCache();
  const c = client(fakeFetch([asUser("9", [1])]), { cache, perUser: true });
  await c.get("/api/v1/x");
  assert.ok(cache.store.size > 0);
  const out = client(fakeFetch([(url) => (url.includes("/users/self") ? res({ id: "9" }) : res("{}", { status: 401 }))]), { cache, perUser: true });
  assert.equal(await kindOf(out.get("/api/v1/z")), "auth");
  assert.equal([...cache.store.keys()].filter((k) => k.includes("/api/v1/")).length, 0);
});
