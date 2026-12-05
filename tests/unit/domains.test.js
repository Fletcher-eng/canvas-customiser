"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain, SRC } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
  "core/storage.js", "core/safeMode.js", "background/domains.js", "background/lazy.js"]);
const D = CO.domains;
const plan = (x) => plain(D.planSync(x));

test("originPattern, hostsFromOrigins and scriptIds", () => {
  assert.equal(D.originPattern("canvas.myschool.edu"), "https://canvas.myschool.edu/*");
  assert.deepEqual(plain(D.hostsFromOrigins(["https://a.edu/*", "http://b.edu/*", "*://c.edu/*", "https://*/*",
    "https://*.instructure.com/*"])), ["a.edu"]);
  assert.deepEqual(plain(D.scriptIds("a.edu")), ["coEarly:a.edu", "coIdle:a.edu"]);
});

test("planSync registers a wanted and granted host", () => {
  assert.deepEqual(plan({ wanted: ["a.edu"], granted: ["a.edu"], registeredIds: [] }),
    { register: ["a.edu"], unregister: [], drop: [] });
  assert.deepEqual(plan({ wanted: ["a.edu"], granted: ["a.edu"], registeredIds: ["coEarly:a.edu", "coIdle:a.edu"] }),
    { register: [], unregister: [], drop: [] });
});

test("planSync drops a host whose permission was revoked", () => {
  assert.deepEqual(plan({ wanted: ["a.edu"], granted: [], registeredIds: ["coEarly:a.edu", "coIdle:a.edu"] }),
    { register: [], unregister: ["coEarly:a.edu", "coIdle:a.edu"], drop: ["a.edu"] });
});

test("planSync unregisters hosts that are no longer wanted", () => {
  assert.deepEqual(plan({ wanted: [], granted: ["a.edu"], registeredIds: ["coEarly:a.edu", "coIdle:a.edu"] }),
    { register: [], unregister: ["coEarly:a.edu", "coIdle:a.edu"], drop: [] });
});

test("planSync repairs a half registered host", () => {
  assert.deepEqual(plan({ wanted: ["a.edu"], granted: ["a.edu"], registeredIds: ["coEarly:a.edu"] }),
    { register: ["a.edu"], unregister: ["coEarly:a.edu"], drop: [] });
});

test("planSync never registers or drops default hosts", () => {
  assert.deepEqual(plan({ wanted: ["canvas.instructure.com"], granted: ["canvas.instructure.com"], registeredIds: [] }),
    { register: [], unregister: [], drop: [] });
  assert.deepEqual(plan({ wanted: ["canvas.instructure.com"], granted: [], registeredIds: [] }),
    { register: [], unregister: [], drop: [] });
});

test("sync registers from the manifest blocks and drops revoked hosts", async () => {
  const s = CO.schema.defaults();
  s.domains = ["a.edu", "gone.edu"];
  const data = { settings: s };
  const area = {
    async get(keys) { const o = {}; for (const k of [].concat(keys)) if (k in data) o[k] = JSON.parse(JSON.stringify(data[k])); return o; },
    async set(obj) { Object.assign(data, JSON.parse(JSON.stringify(obj))); },
    async remove() {},
  };
  const store = CO.createSettingsStore(area);
  const calls = [];
  const ext = {
    permissions: { getAll: async () => ({ origins: ["https://a.edu/*", "https://*.instructure.com/*"] }) },
    scripting: {
      getRegisteredContentScripts: async () => [{ id: "coEarly:gone.edu" }, { id: "other" }],
      unregisterContentScripts: async (f) => calls.push(["unregister", f.ids]),
      registerContentScripts: async (list) => calls.push(["register", list]),
    },
    runtime: {
      getManifest: () => ({
        content_scripts: [
          { matches: ["x"], exclude_matches: ["q"], css: ["css/base.css"], js: ["core/ns.js"], run_at: "document_start" },
          { matches: ["x"], exclude_matches: ["q"], js: ["core/boot.js"], run_at: "document_idle" },
        ],
      }),
    },
  };
  const r = plain(await D.sync(ext, store));
  assert.deepEqual(r, { registered: ["a.edu"], unregistered: ["coEarly:gone.edu"], dropped: ["gone.edu"] });
  assert.equal(calls[0][0], "unregister");
  const list = plain(calls[1][1]);
  assert.deepEqual(list[0], { id: "coEarly:a.edu", matches: ["https://a.edu/*"], excludeMatches: ["q"],
    css: ["css/base.css"], js: ["core/ns.js"], runAt: "document_start", persistAcrossSessions: true });
  assert.deepEqual(list[1], { id: "coIdle:a.edu", matches: ["https://a.edu/*"], excludeMatches: ["q"],
    js: ["core/boot.js"], runAt: "document_idle", persistAcrossSessions: true });
  assert.deepEqual(plain(data.settings.domains), ["a.edu"]);
});

test("service worker DEPS list is the expected JSON array", () => {
  const text = fs.readFileSync(path.join(SRC, "background/serviceWorker.js"), "utf8");
  const m = /const DEPS = (\[[^\]]*\]);/.exec(text);
  assert.ok(m);
  assert.deepEqual(JSON.parse(m[1]), ["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js",
    "config/selectors.js", "core/route.js", "core/storage.js", "core/safeMode.js", "core/netlog.js", "core/ics.js", "background/domains.js", "background/lazy.js", "background/customise.js", "background/feeds.js", "background/userScripts.js"]);
});

function oneDomainStore() {
  const s = CO.schema.defaults();
  s.domains = ["a.edu"];
  const data = { settings: s };
  const area = {
    async get(keys) { const o = {}; for (const k of [].concat(keys)) if (k in data) o[k] = JSON.parse(JSON.stringify(data[k])); return o; },
    async set(obj) { Object.assign(data, JSON.parse(JSON.stringify(obj))); },
    async remove() {},
  };
  return CO.createSettingsStore(area);
}

function fakeExt(register) {
  return {
    permissions: { getAll: async () => ({ origins: ["https://a.edu/*"] }) },
    scripting: { getRegisteredContentScripts: async () => [], unregisterContentScripts: async () => {}, registerContentScripts: register },
    runtime: { getManifest: () => ({ content_scripts: [{ matches: ["x"], js: ["core/ns.js"], run_at: "document_start" }] }) },
  };
}

// Firefox may not know persistAcrossSessions. The service worker syncs again
// on every start, so registering without it still works there.
test("sync registers again without persistAcrossSessions when the browser refuses it", async () => {
  const tries = [];
  const ext = fakeExt(async (list) => {
    tries.push(plain(list));
    if (list.some((x) => "persistAcrossSessions" in x)) throw new Error("Unexpected property \"persistAcrossSessions\"");
  });
  const r = plain(await D.sync(ext, oneDomainStore()));
  assert.deepEqual(r.registered, ["a.edu"]);
  assert.equal(tries.length, 2);
  assert.equal(tries[0][0].persistAcrossSessions, true);
  assert.ok(!("persistAcrossSessions" in tries[1][0]));
  assert.deepEqual(tries[1][0].matches, ["https://a.edu/*"]);
});

test("sync still fails once when registering fails for another reason", async () => {
  let calls = 0;
  const ext = fakeExt(async () => { calls++; throw new Error("Duplicate script ID"); });
  await assert.rejects(D.sync(ext, oneDomainStore()), /Duplicate script ID/);
  assert.equal(calls, 1);
});

test("hostStillNeeded keeps a permission a school domain, another feed or Canvas still needs", () => {
  const ctx = { domains: ["canvas.school.edu"], feedHosts: ["calendar.google.com"] };
  assert.equal(D.hostStillNeeded("canvas.school.edu", ctx), true, "the school domain keeps its permission");
  assert.equal(D.hostStillNeeded("calendar.google.com", ctx), true, "another feed keeps it");
  assert.equal(D.hostStillNeeded("school.instructure.com", ctx), true, "a default Canvas host is never given back");
  assert.equal(D.hostStillNeeded("feeds.other.org", ctx), false);
  assert.equal(D.hostStillNeeded("feeds.other.org", {}), false);
  assert.equal(D.hostStillNeeded("", ctx), true, "an unreadable host is never given back");
});
