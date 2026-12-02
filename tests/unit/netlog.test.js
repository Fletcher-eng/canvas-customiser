"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/netlog.js"]);

function fakeArea() {
  const data = {};
  return {
    data,
    async get(keys) {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]));
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) data[k] = JSON.parse(JSON.stringify(v));
    },
  };
}

test("a full address is cut down to a bare host", async () => {
  const area = fakeArea();
  const log = CO.netlog.createLog(area, { now: () => 1000 });
  await log.add({ host: "https://User:pw@Fonts.Gstatic.com/a/b?x=1", purpose: "font file" });
  assert.deepEqual(plain(await log.list()), [{ t: 1000, host: "fonts.gstatic.com", purpose: "font file" }]);
  assert.deepEqual(plain(area.data.networkLog), [{ t: 1000, host: "fonts.gstatic.com", purpose: "font file" }]);
});

test("ports, long hosts and long purposes are trimmed", async () => {
  const log = CO.netlog.createLog(fakeArea(), { now: () => 5 });
  await log.add({ host: "http://127.0.0.1:8080/css2?family=X", purpose: "p".repeat(80) + "\u0000" });
  await log.add({ host: "a".repeat(300) + ".com", purpose: "x" });
  const [second, first] = await log.list();
  assert.equal(first.host, "127.0.0.1");
  assert.equal(first.purpose.length, 60);
  assert.ok(!first.purpose.includes("\u0000"));
  assert.equal(second.host.length, 100);
});

test("120 adds keep the 100 newest, newest first", async () => {
  let t = 0;
  const log = CO.netlog.createLog(fakeArea(), { now: () => ++t });
  await Promise.all(Array.from({ length: 120 }, (_, i) => log.add({ host: "h" + i + ".com", purpose: "test" })));
  const list = await log.list();
  assert.equal(list.length, 100);
  assert.equal(list[0].host, "h119.com");
  assert.equal(list[99].host, "h20.com");
  assert.ok(list[0].t > list[99].t);
});

test("clear empties the log and a broken store reads as empty", async () => {
  const area = fakeArea();
  const log = CO.netlog.createLog(area);
  await log.add({ host: "fonts.googleapis.com", purpose: "font css" });
  await log.clear();
  assert.deepEqual(plain(await log.list()), []);
  area.data.networkLog = "junk";
  assert.deepEqual(plain(await log.list()), []);
  area.data.networkLog = [{ t: 1, host: "ok.com", purpose: "x" }, { t: "no", host: 5 }, null];
  assert.deepEqual(plain(await log.list()), [{ t: 1, host: "ok.com", purpose: "x" }]);
});
