/*
 * ics.js: a small iCalendar reader for calendar feeds. Feed text comes from
 * outside, so it is treated as untrusted: nothing is ever run or turned into
 * markup, every loop is bounded, and only the fields the agenda shows are
 * kept. Repeats are expanded in wall clock time and then turned into real
 * instants, so a weekly 9am class stays at 9am across a clock change.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.ics) return;

  const DAY = 86400000;
  const MAX_TEXT = 200;
  // Enough for a daily repeat that ran for 27 years before the window.
  const MAX_STEPS = 10000;
  const MAX_PIECES = 400;
  const WEEKDAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const RULE_KEYS_OK = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "WKST"]);

  // Logical lines: a line that starts with a space or tab continues the one
  // before. Pieces are kept in a list and joined once, so a line folded a
  // million times costs linear time, and only the start of a long value is
  // kept because nothing past 200 characters is shown.
  function unfold(text) {
    const raw = text.split(/\r\n|\n|\r/);
    const out = [];
    let pieces = null;
    let size = 0;
    for (const line of raw) {
      if ((line.startsWith(" ") || line.startsWith("\t")) && pieces) {
        if (pieces.length < MAX_PIECES && size < 4096) {
          pieces.push(line.slice(1));
          size += line.length;
        }
        continue;
      }
      if (pieces) out.push(pieces.join(""));
      pieces = [line.length > 8192 ? line.slice(0, 8192) : line];
      size = pieces[0].length;
    }
    if (pieces) out.push(pieces.join(""));
    return out;
  }

  // NAME;PARAM=a;PARAM="b:c":value
  function contentLine(line) {
    let quoted = false;
    let colon = -1;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') quoted = !quoted;
      else if (ch === ":" && !quoted) {
        colon = i;
        break;
      }
    }
    if (colon < 0) return null;
    const head = line.slice(0, colon).split(";");
    const params = {};
    for (const p of head.slice(1)) {
      const eq = p.indexOf("=");
      if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
    }
    return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1) };
  }

  function unescapeText(v) {
    return v.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
  }

  function cleanText(v) {
    const s = unescapeText(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
    return s.slice(0, MAX_TEXT);
  }

  // A date or date time, kept as wall clock parts plus how to read them.
  function parseStamp(value, params) {
    const v = String(value || "").trim();
    let m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    if (m) return valid({ y: +m[1], mo: +m[2], d: +m[3], h: 0, mi: 0, s: 0, kind: "date" });
    m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
    if (!m) return null;
    const parts = { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6] };
    if (m[7] === "Z") return valid({ ...parts, kind: "utc" });
    if (params && params.VALUE === "DATE") return null;
    const tzid = params && typeof params.TZID === "string" ? params.TZID.trim() : "";
    return valid({ ...parts, kind: tzid ? "tz" : "floating", tzid });
  }

  function valid(p) {
    if (p.mo < 1 || p.mo > 12 || p.d < 1 || p.d > 31 || p.h > 23 || p.mi > 59 || p.s > 60) return null;
    return p;
  }

  function wallMs(p) {
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  }

  function toMs(p, tzOffset) {
    if (p.kind === "utc") return wallMs(p);
    if (p.kind === "tz" && typeof tzOffset === "function") {
      const off = tzOffset(p.tzid, wallMs(p));
      if (typeof off === "number" && Number.isFinite(off)) return wallMs(p) - off;
    }
    // Dates, floating times and unknown zones are read in local time.
    return new Date(p.y, p.mo - 1, p.d, p.h, p.mi, p.s).getTime();
  }

  // Calendar arithmetic on wall clock parts, through UTC so local clock
  // changes cannot shift a day.
  function addDays(p, n) {
    const t = new Date(Date.UTC(p.y, p.mo - 1, p.d + n));
    return { ...p, y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }

  function weekday(p) {
    return new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay();
  }

  function daysInMonth(y, mo) {
    return new Date(Date.UTC(y, mo, 0)).getUTCDate();
  }

  function parseDuration(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || "").trim());
    if (!m || v.trim() === "P" || v.trim().endsWith("T")) return null;
    const ms = (((+m[2] || 0) * 7 + (+m[3] || 0)) * 24 * 3600 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000;
    return m[1] === "-" ? -ms : ms;
  }

  function parseRule(value) {
    const rule = {};
    for (const part of String(value || "").split(";")) {
      const eq = part.indexOf("=");
      if (eq > 0) rule[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).toUpperCase();
    }
    if (!["DAILY", "WEEKLY", "MONTHLY"].includes(rule.FREQ)) return null;
    for (const k of Object.keys(rule)) if (!RULE_KEYS_OK.has(k)) return null;
    let byDay = null;
    if (rule.BYDAY) {
      if (rule.FREQ === "MONTHLY") return null;
      byDay = [];
      for (const code of rule.BYDAY.split(",")) {
        if (!Object.prototype.hasOwnProperty.call(WEEKDAYS, code)) return null;
        byDay.push(WEEKDAYS[code]);
      }
    }
    const interval = Math.max(1, Math.min(1000, parseInt(rule.INTERVAL, 10) || 1));
    const count = rule.COUNT ? Math.max(0, Math.min(MAX_STEPS, parseInt(rule.COUNT, 10) || 0)) : null;
    let until = null;
    if (rule.UNTIL) {
      const u = parseStamp(rule.UNTIL, {});
      if (!u) return null;
      until = u;
    }
    return { freq: rule.FREQ, interval, count, until, byDay };
  }

  // Wall clock starts of each occurrence, in order. COUNT counts from the
  // first one, so starts before the window still use up the count.
  // Without COUNT nothing before the window matters, so the walk can jump
  // straight to near skipWall instead of stepping through past years.
  function* occurrences(start, rule, stopWall, skipWall) {
    const jumpDays = rule.count === null && skipWall > wallMs(start) ? Math.floor((skipWall - wallMs(start)) / DAY) : 0;
    let made = 0;
    let steps = 0;
    const done = (p) => {
      if (rule.count !== null && made >= rule.count) return true;
      return wallMs(p) > stopWall;
    };
    if (rule.freq === "MONTHLY") {
      const months = Math.floor(jumpDays / 31);
      for (let k = months - (months % rule.interval); steps < MAX_STEPS; k += rule.interval, steps++) {
        const total = start.mo - 1 + k;
        const y = start.y + Math.floor(total / 12);
        const mo = (total % 12) + 1;
        if (start.d > daysInMonth(y, mo)) continue;
        const p = { ...start, y, mo };
        if (done(p)) return;
        made++;
        yield p;
      }
      return;
    }
    if (rule.freq === "DAILY" && !rule.byDay) {
      for (let k = jumpDays - (jumpDays % rule.interval); steps < MAX_STEPS; k += rule.interval, steps++) {
        const p = addDays(start, k);
        if (done(p)) return;
        made++;
        yield p;
      }
      return;
    }
    // Weekly, or daily limited to some weekdays: walk day by day through
    // each counted week. The week containing the start is week 0.
    const days = rule.byDay || [weekday(start)];
    const weekStart = addDays(start, -weekday(start));
    const stride = rule.freq === "WEEKLY" ? rule.interval * 7 : 7;
    const firstWeek = Math.max(0, Math.floor(jumpDays / stride) - 1) * stride;
    for (let w = firstWeek; steps < MAX_STEPS; w += stride) {
      for (let i = 0; i < 7; i++, steps++) {
        const p = addDays(weekStart, w + i);
        if (wallMs(p) < wallMs(start)) continue;
        if (rule.freq === "DAILY" && rule.interval > 1 && Math.round((wallMs(p) - wallMs(start)) / DAY) % rule.interval !== 0) continue;
        if (!days.includes(weekday(p))) continue;
        if (done(p)) return;
        made++;
        yield p;
      }
    }
  }

  function untilMs(until, tzOffset) {
    // A date only UNTIL includes that whole day.
    if (until.kind === "date") return toMs(addDays(until, 1), tzOffset) - 1;
    return toMs(until, tzOffset);
  }

  function buildEvent(props, index, opts, out) {
    const get = (n) => props.find((p) => p.name === n) || null;
    const status = get("STATUS");
    if (status && status.value.trim().toUpperCase() === "CANCELLED") return;
    const dtstart = get("DTSTART");
    const start = dtstart ? parseStamp(dtstart.value, dtstart.params) : null;
    if (!start) return;
    const allDay = start.kind === "date";
    const uidProp = get("UID");
    const uid = uidProp ? uidProp.value.trim().slice(0, MAX_TEXT) : "";
    const summary = get("SUMMARY");
    const loc = get("LOCATION");
    const base = {
      uid: uid || "event" + index,
      title: (summary ? cleanText(summary.value) : "") || "Untitled event",
      location: loc ? cleanText(loc.value) || null : null,
    };
    const tzOffset = opts.tzOffset;
    const startMs = toMs(start, tzOffset);
    // The length of one occurrence: days for all day events, so a repeat
    // keeps whole days, and milliseconds for timed ones.
    let lengthDays = allDay ? 1 : 0;
    let lengthMs = null;
    const dtend = get("DTEND");
    const dur = get("DURATION");
    const end = dtend ? parseStamp(dtend.value, dtend.params) : null;
    if (end) {
      if (allDay) lengthDays = Math.max(1, Math.round((wallMs(end) - wallMs(start)) / DAY));
      else lengthMs = Math.max(0, toMs(end, tzOffset) - startMs);
    } else if (dur) {
      const d = parseDuration(dur.value);
      if (d !== null) {
        if (allDay) lengthDays = Math.max(1, Math.round(d / DAY));
        else lengthMs = Math.max(0, d);
      }
    }
    let rule = null;
    const endOf = (p, ms) => (allDay ? toMs(addDays(p, lengthDays), tzOffset) : lengthMs === null ? null : ms + lengthMs);
    const push = (p, ms) => {
      const e = endOf(p, ms);
      if (ms > opts.toMs || (e === null ? ms : e) < opts.fromMs) return;
      const ev = { uid: base.uid, title: base.title, start: ms, end: e, allDay, location: base.location };
      if (rule) opts.fromRule.add(ev);
      out.push(ev);
    };
    // A changed single occurrence of a repeat carries RECURRENCE-ID. The
    // repeat's own copy of that occurrence is removed after parsing.
    const rid = get("RECURRENCE-ID");
    const ridStamp = rid ? parseStamp(rid.value, rid.params) : null;
    if (ridStamp) opts.moved.add(base.uid + "|" + toMs(ridStamp, tzOffset));
    const rrule = ridStamp ? null : get("RRULE");
    rule = rrule ? parseRule(rrule.value) : null;
    if (!rule) {
      push(start, startMs);
      return;
    }
    const excluded = new Set();
    for (const ex of props) {
      if (ex.name !== "EXDATE") continue;
      for (const v of ex.value.split(",").slice(0, 500)) {
        const p = parseStamp(v, ex.params);
        if (p) excluded.add(p.kind === "date" ? "d" + wallMs(p) : toMs(p, tzOffset));
      }
    }
    const limit = rule.until ? untilMs(rule.until, tzOffset) : Infinity;
    // Wall clock time can be up to about a day away from the instant, so
    // the loop stops a little past the window and each instant is checked.
    const stopWall = Math.min(opts.toMs + 2 * DAY, limit === Infinity ? Infinity : limit + 2 * DAY);
    const span = allDay ? lengthDays * DAY : lengthMs || 0;
    for (const p of occurrences(start, rule, stopWall, opts.fromMs - span - 3 * DAY)) {
      if (wallMs(p) + span + 2 * DAY < opts.fromMs) continue;
      const ms = toMs(p, tzOffset);
      if (ms > limit) break;
      if (excluded.has(ms) || excluded.has("d" + Date.UTC(p.y, p.mo - 1, p.d))) continue;
      push(p, ms);
    }
  }

  function parse(text, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const settings = {
      fromMs: typeof o.fromMs === "number" ? o.fromMs : -Infinity,
      toMs: typeof o.toMs === "number" ? o.toMs : Infinity,
      tzOffset: typeof o.tzOffset === "function" ? o.tzOffset : null,
      moved: new Set(),
      fromRule: new Set(),
    };
    const maxEvents = Number.isInteger(o.maxEvents) && o.maxEvents > 0 ? o.maxEvents : 2000;
    const events = [];
    if (typeof text !== "string" || text === "") return { events, truncated: false };
    let props = null;
    let skipDepth = 0;
    let index = 0;
    for (const line of unfold(text)) {
      const upper = line.slice(0, 20).toUpperCase().trim();
      if (props) {
        if (skipDepth > 0) {
          if (upper.startsWith("BEGIN:")) skipDepth++;
          else if (upper.startsWith("END:")) skipDepth--;
          continue;
        }
        if (upper === "END:VEVENT") {
          buildEvent(props, index++, settings, events);
          props = null;
          continue;
        }
        // Alarms and other nested parts have their own SUMMARY, never shown.
        if (upper.startsWith("BEGIN:")) {
          skipDepth = 1;
          continue;
        }
        if (props.length < 200) {
          const p = contentLine(line);
          if (p) props.push(p);
        }
        continue;
      }
      if (upper === "BEGIN:VEVENT") props = [];
    }
    // A block that never ends is dropped, because it may be cut short.
    if (settings.moved.size) {
      const kept = events.filter((e) => !(settings.fromRule.has(e) && settings.moved.has(e.uid + "|" + e.start)));
      events.length = 0;
      events.push(...kept);
    }
    events.sort((a, b) => a.start - b.start);
    return { events: events.slice(0, maxEvents), truncated: events.length > maxEvents };
  }

  const formatters = new Map();
  function formatter(tzid) {
    if (formatters.has(tzid)) return formatters.get(tzid);
    let f = null;
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tzid, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
      });
    } catch (_) {
      f = null;
    }
    if (formatters.size > 50) formatters.clear();
    formatters.set(tzid, f);
    return f;
  }

  function offsetAt(f, instant) {
    const parts = {};
    for (const p of f.formatToParts(new Date(instant))) parts[p.type] = p.value;
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
    return asUtc - Math.floor(instant / 1000) * 1000;
  }

  // The zone's offset from UTC, in ms, for a wall clock time in that zone.
  // Two passes settle the offset on either side of a clock change.
  function tzOffsetFromIntl(tzid, localMs) {
    if (typeof tzid !== "string" || tzid === "" || tzid.length > 64 || typeof localMs !== "number" || !Number.isFinite(localMs)) return null;
    const f = formatter(tzid);
    if (!f) return null;
    try {
      const first = offsetAt(f, localMs);
      const second = offsetAt(f, localMs - first);
      return second;
    } catch (_) {
      return null;
    }
  }

  CO.ics = { parse, tzOffsetFromIntl, parseDuration };
})();
