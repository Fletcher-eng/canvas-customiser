"use strict";
// New York time on purpose: it has a daylight saving change to test across,
// and the sunrise check below is easiest to read in its own local time.
process.env.TZ = "America/New_York";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/schedule.js"]);
const S = CO.schedule;

function at(h, m = 0, day = 15, month = 5, year = 2026) {
  return new Date(year, month, day, h, m);
}
function hours(from, to, extra = {}) {
  return { mode: "schedule", schedule: { kind: "hours", from, to, lat: null, lon: null, ...extra } };
}

test("parseTime reads H:mm and HH:mm only", () => {
  assert.equal(S.parseTime("19:00"), 1140);
  assert.equal(S.parseTime("7:05"), 425);
  assert.equal(S.parseTime("00:30"), 30);
  assert.equal(S.parseTime("23:59"), 1439);
  for (const bad of ["7:5", "25:00", "24:00", "12:60", "", "noon", null, 7, "07:00:00", " 7:00"]) {
    assert.equal(S.parseTime(bad), null, String(bad));
  }
});

test("off and on ignore the clock", () => {
  assert.equal(S.isDark({ mode: "off", schedule: {} }, at(23), true), false);
  assert.equal(S.isDark({ mode: "on", schedule: {} }, at(12), false), true);
  assert.equal(S.isDark({ mode: "banana", schedule: {} }, at(23), true), false);
  assert.equal(S.isDark(null, at(23), true), false);
});

test("hours that cross midnight", () => {
  const a = hours("19:00", "07:00");
  for (const [h, m] of [[22, 0], [3, 0], [6, 59], [19, 0], [0, 0]]) assert.equal(S.isDark(a, at(h, m), false), true, h + ":" + m);
  for (const [h, m] of [[7, 0], [12, 0], [18, 59]]) assert.equal(S.isDark(a, at(h, m), false), false, h + ":" + m);
});

test("hours within one day are the reverse", () => {
  const a = hours("07:00", "19:00");
  for (const [h, m] of [[7, 0], [12, 0], [18, 59]]) assert.equal(S.isDark(a, at(h, m), false), true, h + ":" + m);
  for (const [h, m] of [[22, 0], [3, 0], [6, 59], [19, 0]]) assert.equal(S.isDark(a, at(h, m), false), false, h + ":" + m);
});

test("from equal to to is never dark and has no next change", () => {
  const a = hours("08:00", "08:00");
  for (let h = 0; h < 24; h++) assert.equal(S.isDark(a, at(h), true), false);
  assert.equal(S.nextChange(a, at(12), false), null);
});

test("bad times fall back to the default 19:00 to 07:00", () => {
  const a = hours("7:5", "25:00");
  assert.equal(S.isDark(a, at(22), false), true);
  assert.equal(S.isDark(a, at(12), false), false);
  assert.equal(S.nextChange(a, at(12), false), at(19).getTime());
});

test("nextChange finds the next boundary", () => {
  const a = hours("19:00", "07:00");
  assert.equal(S.nextChange(a, at(12), false), at(19).getTime());
  assert.equal(S.nextChange(a, at(22), false), at(7, 0, 16).getTime());
  assert.equal(S.nextChange(a, at(19), false), at(7, 0, 16).getTime(), "a boundary now is not the next one");
  assert.equal(S.nextChange({ mode: "off", schedule: {} }, at(12), false), null);
  assert.equal(S.nextChange({ mode: "on", schedule: {} }, at(12), false), null);
  assert.equal(S.nextChange({ mode: "schedule", schedule: { kind: "device" } }, at(12), false), null);
});

test("nextChange across a daylight saving change is a real later time", () => {
  // US clocks move forward at 02:00 on 8 March 2026.
  const a = hours("19:00", "07:00");
  const before = new Date(2026, 2, 7, 22, 0);
  const next = S.nextChange(a, before, false);
  assert.ok(next > before.getTime());
  const d = new Date(next);
  assert.equal(d.getDate(), 8);
  assert.equal(d.getHours(), 7);
  assert.equal(next - before.getTime(), 8 * 3600000, "one hour shorter that night");
  // A boundary inside the missing hour still lands later, never earlier.
  const odd = hours("02:30", "07:00");
  const n2 = S.nextChange(odd, new Date(2026, 2, 7, 12, 0), false);
  assert.ok(n2 > new Date(2026, 2, 7, 12, 0).getTime());
});

test("device follows the device preference", () => {
  const a = { mode: "schedule", schedule: { kind: "device" } };
  assert.equal(S.isDark(a, at(12), true), true);
  assert.equal(S.isDark(a, at(12), false), false);
});

test("sunTimes for New York on the longest day", () => {
  const t = S.sunTimes(new Date(2026, 5, 21, 12), 40.7, -74.0);
  assert.ok(t.sunrise && t.sunset);
  const rise = t.sunrise.getUTCHours() * 60 + t.sunrise.getUTCMinutes();
  const set = t.sunset.getUTCHours() * 60 + t.sunset.getUTCMinutes();
  // 05:20 to 05:40 and 20:20 to 20:40 New York summer time, in UTC, with 15 minutes slack.
  assert.ok(rise >= 9 * 60 + 5 && rise <= 9 * 60 + 55, "sunrise " + t.sunrise.toISOString());
  assert.ok(set >= 5 && set <= 55, "sunset " + t.sunset.toISOString());
  assert.equal(t.sunset.getUTCDate(), 22);
  assert.equal(t.sunrise.getHours(), 5);
  assert.equal(t.sunset.getHours(), 20);
});

test("sunTimes in the far north on the longest day is polar day", () => {
  assert.deepEqual(plain(S.sunTimes(new Date(2026, 5, 21, 12), 78, 15)), { polar: "day" });
  assert.deepEqual(plain(S.sunTimes(new Date(2026, 11, 21, 12), 78, 15)), { polar: "night" });
});

test("sunset mode is dark between sunset and sunrise", () => {
  const a = { mode: "schedule", schedule: { kind: "sunset", from: "19:00", to: "07:00", lat: 40.7, lon: -74 } };
  assert.equal(S.isDark(a, new Date(2026, 5, 21, 12), false), false);
  assert.equal(S.isDark(a, new Date(2026, 5, 21, 21, 30), false), true);
  assert.equal(S.isDark(a, new Date(2026, 5, 21, 4, 30), false), true);
  assert.equal(S.isDark(a, new Date(2026, 5, 21, 20, 0), false), false, "before a 20:31 sunset");
  const next = S.nextChange(a, new Date(2026, 5, 21, 12), false);
  assert.equal(new Date(next).getHours(), 20);
  const after = S.nextChange(a, new Date(2026, 5, 21, 22), false);
  assert.equal(new Date(after).getDate(), 22);
  assert.equal(new Date(after).getHours(), 5);
});

test("polar sunset mode follows the polar state", () => {
  const north = (date) => S.isDark({ mode: "schedule", schedule: { kind: "sunset", from: "19:00", to: "07:00", lat: 78, lon: 15 } }, date, false);
  assert.equal(north(new Date(2026, 5, 21, 23)), false);
  assert.equal(north(new Date(2026, 11, 21, 12)), true);
});

test("invalid or missing latitude and longitude fall back to hours", () => {
  for (const [lat, lon] of [[95, 0], [null, 10], [10, null], [10, 200], [NaN, 0], ["40", "-74"]]) {
    const a = { mode: "schedule", schedule: { kind: "sunset", from: "19:00", to: "07:00", lat, lon } };
    assert.equal(S.isDark(a, at(22), false), true, lat + "," + lon);
    assert.equal(S.isDark(a, at(12), false), false, lat + "," + lon);
    assert.equal(S.nextChange(a, at(12), false), at(19).getTime());
  }
});
