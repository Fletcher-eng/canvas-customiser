"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/safeMode.js"]);

test("parseParam reads only easel_safe=1 or 0", () => {
  assert.equal(CO.safeMode.parseParam("?easel_safe=1"), true);
  assert.equal(CO.safeMode.parseParam("?x=1&easel_safe=0"), false);
  assert.equal(CO.safeMode.parseParam(""), null);
  assert.equal(CO.safeMode.parseParam("?easel_safe=yes"), null);
  assert.equal(CO.safeMode.parseParam(undefined), null);
});

test("set then get round trips", async () => {
  const data = {};
  const area = {
    async get(keys) { const o = {}; for (const k of [].concat(keys)) if (k in data) o[k] = data[k]; return o; },
    async set(obj) { Object.assign(data, obj); },
  };
  assert.equal(await CO.safeMode.get(area), false);
  await CO.safeMode.set(area, true);
  assert.equal(data.safeMode, true);
  assert.equal(await CO.safeMode.get(area), true);
  await CO.safeMode.set(area, false);
  assert.equal(await CO.safeMode.get(area), false);
});

test("get is false when the area throws", async () => {
  const area = { get() { throw new Error("Extension context invalidated."); } };
  assert.equal(await CO.safeMode.get(area), false);
  const rejecting = { get: () => Promise.reject(new Error("x")) };
  assert.equal(await CO.safeMode.get(rejecting), false);
});
