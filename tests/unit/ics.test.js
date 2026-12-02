"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadCO, plain } = require("../helpers/load.js");

const CO = loadCO(["core/ns.js", "core/ics.js"], { Intl, Date });
const ICS = CO.ics;
const FIX = path.join(__dirname, "..", "fixtures", "ics");
const read = (name) => fs.readFileSync(path.join(FIX, name), "utf8");

const WIDE = { fromMs: Date.UTC(2020, 0, 1), toMs: Date.UTC(2030, 0, 1) };
const tz = (id, ms) => ICS.tzOffsetFromIntl(id, ms);

function cal(...events) {
  return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + events.map((e) => "BEGIN:VEVENT\r\n" + e.join("\r\n") + "\r\nEND:VEVENT\r\n").join("") + "END:VCALENDAR\r\n";
}

test("a Google Classroom style event with escapes, a location and an alarm", () => {
  const r = ICS.parse(read("classroom.ics"), WIDE);
  assert.equal(r.truncated, false);
  assert.deepEqual(plain(r.events), [{
    uid: "classroom_abc123@google.com",
    title: "Lab report: cells, part 2",
    start: Date.UTC(2026, 11, 3, 15),
    end: Date.UTC(2026, 11, 3, 16),
    allDay: false,
    location: "Room 12, Science block",
  }]);
});

test("folded lines, LF endings, hostile text, cancelled, missing start and an unterminated block", () => {
  const r = ICS.parse(read("odd.ics"), WIDE);
  assert.deepEqual(Array.from(r.events, (e) => e.uid), ["fold1", "x1"]);
  assert.equal(r.events[0].title, "This is a very long summary that Google folds onto the next line because lines may only be 75 octets long and it has a new lineand a tab fold");
  assert.equal(r.events[1].title, '<script>window.__pwned=1</script><img src=x onerror="window.__pwned=1">');
  assert.equal(r.events[1].end, null);
});

test("CRLF and LF give the same result", () => {
  const crlf = cal(["UID:a", "DTSTART:20261203T100000Z", "SUMMARY:Same"]);
  const lf = crlf.replace(/\r\n/g, "\n");
  assert.deepEqual(plain(ICS.parse(crlf, WIDE)), plain(ICS.parse(lf, WIDE)));
  assert.equal(ICS.parse(lf, WIDE).events.length, 1);
});

test("escapes are undone", () => {
  const r = ICS.parse(cal(["UID:e", "DTSTART:20261203T100000Z", "SUMMARY:a\\,b\\;c\\\\d\\Ne\\nf"]), WIDE);
  assert.equal(r.events[0].title, "a,b;c\\d e f");
});

test("titles and locations are cut to 200 characters", () => {
  const r = ICS.parse(cal(["UID:l", "DTSTART:20261203T100000Z", "SUMMARY:" + "x".repeat(500), "LOCATION:" + "y".repeat(500)]), WIDE);
  assert.equal(r.events[0].title.length, 200);
  assert.equal(r.events[0].location.length, 200);
});

test("an all day event starts at local midnight and keeps the exclusive end", () => {
  const r = ICS.parse(cal(["UID:d", "DTSTART;VALUE=DATE:20261210", "DTEND;VALUE=DATE:20261212", "SUMMARY:Trip"]), WIDE);
  assert.deepEqual(plain(r.events[0]), {
    uid: "d", title: "Trip", start: new Date(2026, 11, 10).getTime(), end: new Date(2026, 11, 12).getTime(), allDay: true, location: null,
  });
  const one = ICS.parse(cal(["UID:o", "DTSTART;VALUE=DATE:20261210", "SUMMARY:One day"]), WIDE).events[0];
  assert.equal(one.end, new Date(2026, 11, 11).getTime());
});

test("a floating time is read in local time and DURATION gives the end", () => {
  const r = ICS.parse(cal(["UID:f", "DTSTART:20261203T083000", "DURATION:PT1H30M", "SUMMARY:Float"]), WIDE);
  assert.equal(r.events[0].start, new Date(2026, 11, 3, 8, 30).getTime());
  assert.equal(r.events[0].end, new Date(2026, 11, 3, 10, 0).getTime());
});

test("TZID America/New_York gives the right instants across the March change", () => {
  const before = ICS.parse(cal(["UID:b", "DTSTART;TZID=America/New_York:20260307T090000", "DTEND;TZID=America/New_York:20260307T100000", "SUMMARY:Before"]), { ...WIDE, tzOffset: tz });
  assert.equal(before.events[0].start, Date.UTC(2026, 2, 7, 14));
  assert.equal(before.events[0].end, Date.UTC(2026, 2, 7, 15));
  // A daily 9am repeat stays at 9am local time after the clocks change.
  const daily = ICS.parse(cal(["UID:r", "DTSTART;TZID=America/New_York:20260306T090000", "RRULE:FREQ=DAILY;COUNT=4", "SUMMARY:Daily"]), { ...WIDE, tzOffset: tz });
  assert.deepEqual(Array.from(daily.events, (e) => e.start), [
    Date.UTC(2026, 2, 6, 14), Date.UTC(2026, 2, 7, 14), Date.UTC(2026, 2, 8, 13), Date.UTC(2026, 2, 9, 13),
  ]);
  // Without a tzOffset function the zone is unknown and the time floats.
  const floating = ICS.parse(cal(["UID:u", "DTSTART;TZID=Mars/Olympus:20260307T090000", "SUMMARY:Unknown zone"]), { ...WIDE, tzOffset: tz });
  assert.equal(floating.events[0].start, new Date(2026, 2, 7, 9).getTime());
});

test("tzOffsetFromIntl knows real zones and refuses fake ones", () => {
  assert.equal(ICS.tzOffsetFromIntl("America/New_York", Date.UTC(2026, 0, 15, 12)), -5 * 3600000);
  assert.equal(ICS.tzOffsetFromIntl("America/New_York", Date.UTC(2026, 6, 15, 12)), -4 * 3600000);
  assert.equal(ICS.tzOffsetFromIntl("Asia/Tokyo", Date.UTC(2026, 6, 15, 12)), 9 * 3600000);
  assert.equal(ICS.tzOffsetFromIntl("UTC", Date.UTC(2026, 6, 15, 12)), 0);
  assert.equal(ICS.tzOffsetFromIntl("Not/AZone", Date.UTC(2026, 6, 15, 12)), null);
  assert.equal(ICS.tzOffsetFromIntl("", 0), null);
});

const MON = (d, h = 15) => Date.UTC(2026, 10, d, h);

test("a weekly BYDAY rule with COUNT", () => {
  // 2026-11-02 is a Monday. MO and WE, 5 times: 2, 4, 9, 11, 16.
  const r = ICS.parse(cal(["UID:w", "DTSTART:20261102T150000Z", "DTEND:20261102T160000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5", "SUMMARY:Class"]), WIDE);
  assert.deepEqual(Array.from(r.events, (e) => e.start), [MON(2), MON(4), MON(9), MON(11), MON(16)]);
  assert.deepEqual(Array.from(r.events, (e) => e.end), [MON(2, 16), MON(4, 16), MON(9, 16), MON(11, 16), MON(16, 16)]);
});

test("a weekly rule with UNTIL, INTERVAL and an EXDATE", () => {
  const until = ICS.parse(cal(["UID:u", "DTSTART:20261102T150000Z", "RRULE:FREQ=WEEKLY;UNTIL=20261116T150000Z", "SUMMARY:Until"]), WIDE);
  assert.deepEqual(Array.from(until.events, (e) => e.start), [MON(2), MON(9), MON(16)]);
  const every2 = ICS.parse(cal(["UID:i", "DTSTART:20261102T150000Z", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3", "SUMMARY:Fortnight"]), WIDE);
  assert.deepEqual(Array.from(every2.events, (e) => e.start), [MON(2), MON(16), MON(30)]);
  const ex = ICS.parse(cal(["UID:x", "DTSTART:20261102T150000Z", "RRULE:FREQ=WEEKLY;COUNT=4", "EXDATE:20261109T150000Z,20261123T150000Z", "SUMMARY:Skip"]), WIDE);
  assert.deepEqual(Array.from(ex.events, (e) => e.start), [MON(2), MON(16)]);
});

test("a monthly rule repeats on the same day number and skips short months", () => {
  const r = ICS.parse(cal(["UID:m", "DTSTART:20260131T120000Z", "RRULE:FREQ=MONTHLY;COUNT=4", "SUMMARY:Month end"]), WIDE);
  // February has no 31st, so the four are Jan, Mar, May and Jul.
  assert.deepEqual(Array.from(r.events, (e) => e.start), [Date.UTC(2026, 0, 31, 12), Date.UTC(2026, 2, 31, 12), Date.UTC(2026, 4, 31, 12), Date.UTC(2026, 6, 31, 12)]);
});

test("a rule that is not handled gives one event", () => {
  for (const rule of ["FREQ=YEARLY;COUNT=5", "FREQ=MONTHLY;BYDAY=1MO;COUNT=5", "FREQ=WEEKLY;BYSETPOS=1;BYDAY=MO", "FREQ=SECONDLY"]) {
    const r = ICS.parse(cal(["UID:y", "DTSTART:20261102T150000Z", "RRULE:" + rule, "SUMMARY:Once"]), WIDE);
    assert.equal(r.events.length, 1, rule);
  }
});

test("repeats are only expanded inside the window and an endless rule is safe", () => {
  const from = Date.UTC(2026, 10, 1);
  const to = Date.UTC(2026, 10, 30, 23, 59);
  const r = ICS.parse(cal(["UID:d", "DTSTART:19900101T090000Z", "RRULE:FREQ=DAILY", "SUMMARY:Forever"]), { fromMs: from, toMs: to });
  assert.equal(r.events.length, 30);
  assert.equal(r.events[0].start, Date.UTC(2026, 10, 1, 9));
  const old = ICS.parse(cal(["UID:o", "DTSTART:20200101T090000Z", "SUMMARY:Old"]), { fromMs: from, toMs: to });
  assert.equal(old.events.length, 0);
});

test("5000 events are cut to 2000, sorted, in under 500 ms", () => {
  const events = [];
  for (let i = 0; i < 5000; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + ((i * 7919) % 5000) * 3600000);
    const stamp = d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    events.push(["UID:e" + i, "DTSTART:" + stamp, "SUMMARY:Event " + i]);
  }
  const text = cal(...events);
  const t0 = Date.now();
  const r = ICS.parse(text, WIDE);
  const ms = Date.now() - t0;
  assert.ok(ms < 500, ms + " ms");
  assert.equal(r.events.length, 2000);
  assert.equal(r.truncated, true);
  for (let i = 1; i < r.events.length; i++) assert.ok(r.events[i - 1].start <= r.events[i].start);
  assert.equal(ICS.parse(text, { ...WIDE, maxEvents: 10 }).events.length, 10);
});

test("a 3 MB string returns without hanging", () => {
  const big = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:big\r\nDTSTART:20261203T100000Z\r\nSUMMARY:" + "z".repeat(3 * 1024 * 1024) + "\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
  const folded = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:fold\r\nDTSTART:20261203T100000Z\r\nSUMMARY:x" + "\r\n y".repeat(500000) + "\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
  const t0 = Date.now();
  assert.equal(ICS.parse(big, WIDE).events[0].title.length, 200);
  assert.equal(ICS.parse(folded, WIDE).events[0].title.length, 200);
  assert.ok(Date.now() - t0 < 2000, String(Date.now() - t0));
});

test("junk input gives no events", () => {
  for (const junk of [null, 5, "", "hello", "BEGIN:VEVENT"]) assert.deepEqual(plain(ICS.parse(junk, WIDE)), { events: [], truncated: false });
});

test("a moved occurrence replaces the repeat's own copy", () => {
  const r = ICS.parse(cal(
    ["UID:rep", "DTSTART:20261102T150000Z", "RRULE:FREQ=WEEKLY;COUNT=3", "SUMMARY:Class"],
    ["UID:rep", "RECURRENCE-ID:20261109T150000Z", "DTSTART:20261110T150000Z", "SUMMARY:Class moved"],
  ), WIDE);
  assert.deepEqual(Array.from(r.events, (e) => [e.start, e.title]), [[MON(2), "Class"], [MON(10), "Class moved"], [MON(16), "Class"]]);
});
