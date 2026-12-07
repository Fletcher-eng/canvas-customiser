"use strict";
// Stage 11: per course extras and Quick setup. Nicknames are capped and
// cleaned wherever they are read, course pictures keep to their caps, the
// settings keep courses and setup small, and Quick setup writes exactly the
// four choices.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/colour.js", "config/selectors.js", "core/tokens.js", "core/gradient.js", "core/keys.js",
  "config/schema.js", "widgets/util.js", "search/sources.js", "widgets/looks.js", "options/lookFiles.js", "options/coursePictures.js", "options/quickSetup.js"], { URL });

test("nicknames: numeric ids only, control characters gone, 40 characters at most", () => {
  const got = plain(CO.wutil.nicknames({ names: {
    101: "  Bio\u0000logy\n  ", 102: "x".repeat(60), abc: "Not a course", 103: 42, 104: "   ", __proto__: { 105: "inherited" },
    106: "<img src=x onerror=alert(1)>",
  } }));
  assert.deepEqual(got, { 101: "Biology", 102: "x".repeat(40), 106: "<img src=x onerror=alert(1)>" });
  for (const junk of [null, "names", { names: [] }, { names: "x" }, {}]) assert.deepEqual(plain(CO.wutil.nicknames(junk)), {});
});

test("search lists the student's own name first, then Canvas's nickname, then the course name", () => {
  const courses = [
    { id: 101, name: "BIOL 101 Biology", friendly_name: "Bio", course_code: "BIOL101" },
    { id: 102, name: "Chemistry", friendly_name: null },
    { id: 103, name: "History", friendly_name: "Hist" },
  ];
  const out = CO.search.sources.fromCourses(courses, { names: { 101: "Plants and cells", 102: "  ", 103: "y".repeat(80) } });
  assert.deepEqual(plain(out.map((c) => c.title)), ["Plants and cells", "Chemistry", "y".repeat(40)]);
  assert.deepEqual(plain(CO.search.sources.fromCourses(courses).map((c) => c.title)), ["Bio", "Chemistry", "Hist"]);
  assert.deepEqual(plain(CO.search.sources.fromCourses(courses, { names: "junk" }).map((c) => c.title)), ["Bio", "Chemistry", "Hist"]);
});

test("settings keep courses and setup as small plain objects", () => {
  const S = CO.schema;
  const ok = S.validate({ ...S.defaults(), courses: { names: { 101: "Bio" } }, setup: { done: true } });
  assert.deepEqual(plain(ok.value.courses), { names: { 101: "Bio" } });
  assert.deepEqual(plain(ok.value.setup), { done: true });
  const big = S.validate({ ...S.defaults(), courses: { names: { 101: "x".repeat(5000) } }, setup: [true] });
  assert.ok(big.errors.includes("courses") && big.errors.includes("setup"));
  assert.deepEqual(plain(big.value.courses), {});
  assert.deepEqual(plain(big.value.setup), {});
  assert.deepEqual(plain(S.defaults().setup), {});
});

test("course pictures: cut to 16 by 9 from the centre and never larger than 480 by 270", () => {
  const P = CO.coursePictures;
  assert.deepEqual(plain(P.cover(1920, 1080)), { sx: 0, sy: 0, sw: 1920, sh: 1080, w: 480, h: 270 });
  assert.deepEqual(plain(P.cover(1000, 1000)), { sx: 0, sy: 219, sw: 1000, sh: 563, w: 480, h: 270 });
  const tall = P.cover(300, 2000);
  assert.ok(tall.w <= 480 && tall.h <= 270 && tall.sx === 0);
  const tiny = P.cover(160, 90);
  assert.deepEqual([tiny.w, tiny.h], [160, 90], "small pictures are never blown up");
  assert.equal(P.cover(0, 10), null);
});

test("course pictures: only well formed entries survive and the caps hold", () => {
  const P = CO.coursePictures;
  const pic = (bytes, over) => ({ dataUrl: "data:image/webp;base64,AAAA", w: 480, h: 270, bytes, ...over });
  const raw = {
    101: pic(1000), abc: pic(1000), 102: pic(1000, { dataUrl: "data:image/svg+xml;base64,AAAA" }), 103: pic(1000, { w: 900 }),
    104: pic(50 * 1024), 105: pic(1000, { dataUrl: "javascript:alert(1)" }), 106: "x",
  };
  assert.deepEqual(Object.keys(plain(P.clean(raw))), ["101"]);
  assert.deepEqual(plain(P.clean([pic(1)])), {});
  const nine = {};
  for (let i = 0; i < 9; i++) nine[String(200 + i)] = pic(40 * 1024);
  assert.equal(P.used(nine), 9 * 40 * 1024);
  assert.equal(P.fits(nine, "300", 40 * 1024), true, "a tenth picture of 40 KB fits in 400 KB");
  nine["209"] = pic(40 * 1024);
  assert.equal(P.fits(nine, "300", 1024), false, "an eleventh does not");
  assert.equal(P.fits(nine, "205", 30 * 1024), true, "replacing a course's picture frees its old space");
  assert.equal(P.fits({}, "101", 41 * 1024), false);
  assert.equal(P.fits({}, "101", 0), false);
});

test("Quick setup writes the four choices and marks itself done", () => {
  const Q = CO.quickSetup;
  const base = CO.schema.defaults();
  assert.equal(Q.done(base), false);
  let n = 0;
  const random = () => ((n++ * 7) % 36) / 36;
  const s = Q.choose(base, { look: "vivid", dark: "device", layout: "band", school: false }, random);
  assert.equal(Q.done(s), true);
  assert.equal(CO.widgetLooks.resolve(s.widgets).name, "vivid");
  assert.equal(CO.widgetLooks.resolve(s.widgets).progress, true, "Vivid turns class progress on");
  assert.equal(s.appearance.mode, "schedule");
  assert.equal(s.appearance.schedule.kind, "device");
  assert.equal(s.appearance.keepSchoolColours, false);
  assert.equal(s.widgets.enabled, true);
  assert.deepEqual(plain(s.widgets.items.map((i) => i.type)), ["clock", "nextDue", "todo", "courseCards"]);
  assert.equal(new Set(s.widgets.items.map((i) => i.id)).size, 4);
  assert.ok(s.widgets.items.every((i) => /^[a-z0-9]{8}$/.test(i.id)));
  assert.ok(CO.schema.validate(s).ok, JSON.stringify(CO.schema.validate(s).errors));
  assert.equal(Q.done(base), false, "the saved settings object is not changed in place");
});

test("Quick setup keeps what the student made and changes nothing it was not asked to", () => {
  const Q = CO.quickSetup;
  const base = CO.schema.defaults();
  base.appearance.mode = "on";
  base.widgets.items.push({ id: "mine0001", type: "notes", col: 0, row: 0, cols: 4, rows: 4, rail: false, showOn: "dashboard", opacity: 1, config: {} });
  const calm = Q.choose(base, { look: "calm", dark: "on", layout: "none", school: true });
  assert.deepEqual(plain(calm.widgets.items), plain(base.widgets.items));
  assert.equal(calm.appearance.mode, "on");
  const rail = Q.choose(base, { look: "nope", dark: "maybe", layout: "rail", school: "yes" });
  assert.equal(rail.appearance.mode, "on");
  assert.equal(rail.appearance.keepSchoolColours, base.appearance.keepSchoolColours);
  assert.equal(rail.widgets.items[0].id, "mine0001");
  // The band starters go below the student's notes, the rail ones start at the top.
  const band = rail.widgets.items.filter((i) => !i.rail && i.id !== "mine0001");
  assert.ok(band.every((i) => i.row >= 4), JSON.stringify(band.map((i) => i.row)));
  assert.equal(Math.min(...rail.widgets.items.filter((i) => i.rail).map((i) => i.row)), 0);
  assert.ok(CO.schema.validate(rail).ok);
  assert.deepEqual(plain(Q.LOOKS), ["calm", "minimal", "cosy", "vivid", "glass"]);
});
