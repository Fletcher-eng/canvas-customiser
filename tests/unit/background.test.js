"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "look/background.js"]);
const L = CO.look;

test("cover fills the screen and centres the overflow", () => {
  assert.deepEqual(plain(L.fitRect(200, 100, 100, 100, "cover")), { x: -50, y: 0, w: 200, h: 100 });
  assert.deepEqual(plain(L.fitRect(100, 200, 400, 200, "cover")), { x: 0, y: -300, w: 400, h: 800 });
});

test("contain shows the whole image and centres the gap", () => {
  assert.deepEqual(plain(L.fitRect(200, 100, 100, 100, "contain")), { x: 0, y: 25, w: 100, h: 50 });
  assert.deepEqual(plain(L.fitRect(100, 200, 400, 200, "contain")), { x: 150, y: 0, w: 100, h: 200 });
});

test("an unknown fit is treated as cover, and zero sizes are safe", () => {
  assert.deepEqual(plain(L.fitRect(200, 100, 100, 100, "tile")), plain(L.fitRect(200, 100, 100, 100, "cover")));
  assert.deepEqual(plain(L.fitRect(0, 0, 100, 100, "cover")), { x: 0, y: 0, w: 0, h: 0 });
});

test("scaleDown keeps the aspect ratio and never grows", () => {
  assert.deepEqual(plain(L.scaleDown(5120, 2880, 2560)), { w: 2560, h: 1440 });
  assert.deepEqual(plain(L.scaleDown(1000, 4000, 2560)), { w: 640, h: 2560 });
  assert.deepEqual(plain(L.scaleDown(800, 600, 2560)), { w: 800, h: 600 });
  assert.deepEqual(plain(L.scaleDown(100000, 1, 2560)), { w: 2560, h: 1 });
});

test("only a webp data address is accepted as a stored image", () => {
  assert.equal(L.validImage({ dataUrl: "data:image/webp;base64,AAAA", w: 1, h: 1, bytes: 3 }), true);
  for (const bad of [null, {}, { dataUrl: "data:image/svg+xml;base64,AAAA", w: 1, h: 1, bytes: 3 },
    { dataUrl: "javascript:alert(1)", w: 1, h: 1, bytes: 3 }, { dataUrl: "data:image/webp;base64,AA\"A", w: 1, h: 1, bytes: 3 },
    { dataUrl: "data:image/webp;base64,AAAA", w: 0, h: 1, bytes: 3 }]) {
    assert.equal(L.validImage(bad), false, JSON.stringify(bad));
  }
});
