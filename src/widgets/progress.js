/*
 * progress.js: class progress for the To do widget. Pure rules first (which
 * items count, the time window, done out of total per class, the streak),
 * then the shapes, described as small plain trees so the rules and the
 * drawings have Node tests, and built into the shadow root by one function.
 *
 * "Done" is only what the widget already knows: Canvas marked it complete
 * or submitted (the planner says so) or the student ticked it here. Nothing
 * here asks Canvas for more.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.progress) return;

  const DAY = 86400000;
  const SHAPES = ["ring", "donut", "square", "bar", "dots", "none"];
  // More dots than this would not fit a small tile, so a bar stands in.
  const MAX_DOTS = 10;
  const o = (...pairs) => pairs.map((p) => {
    const [value, label] = p.split("=");
    return { value: value === "true" ? true : value === "false" ? false : value, label };
  });
  // The To do widget's own settings for progress and the list. The registry
  // keeps only these values, so junk in saved config falls back to these
  // defaults. "look" means "follow the widget look" (Calm off, Vivid on).
  const FIELDS = [
    { key: "progress", group: "Class progress", quick: { label: "Add class progress", value: "on" }, label: "Class progress", kind: "select", options: o("look=Match the look", "on=On", "off=Off") },
    { key: "shape", group: "Class progress", label: "Ring style", kind: "select", options: o("look=Match the look", "ring=Ring", "donut=Donut with number", "square=Filling square", "bar=Bar", "dots=Dots", "none=Numbers only") },
    { key: "showFor", group: "Class progress", label: "Show for", kind: "select", options: o("open=Classes with open tasks", "all=All classes") },
    { key: "count", group: "Class progress", label: "Count toward progress", kind: "select", options: o("all=All items", "points=Only items with points") },
    { key: "timeframe", group: "Class progress", label: "Timeframe", kind: "select", options: o("today=Today", "3days=Next 3 days", "week=This week", "2weeks=Next 2 weeks", "month=This month") },
    { key: "streak", group: "Class progress", label: "Streak", kind: "checkbox" },
    { key: "groupBy", group: "List", label: "Group by", kind: "select", options: o("day=Day", "class=Class", "none=Nothing") },
    { key: "dueFormat", group: "List", label: "Due as", kind: "select", options: o("relative=In 2 days", "date=Date and time") },
    { key: "urgent", group: "List", label: "Highlight urgent items", kind: "checkbox" },
    { key: "missing", group: "List", label: "Show missing items", kind: "checkbox" },
  ];
  const DEFAULTS = { progress: "look", shape: "look", showFor: "open", count: "all", timeframe: "week", streak: false, groupBy: "day", dueFormat: "relative", urgent: true, missing: true };
  const WORDS = { today: "today", "3days": "in the next 3 days", week: "this week", "2weeks": "in the next 2 weeks", month: "this month" };

  function startOfDay(ms, add = 0) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime();
  }

  // The window a timeframe covers, as [start, end). The week starts on
  // Monday and the month on the 1st, so done work earlier in them counts.
  function windowOf(timeframe, now) {
    const d = new Date(now);
    if (timeframe === "today") return [startOfDay(now), startOfDay(now, 1)];
    if (timeframe === "3days") return [startOfDay(now), startOfDay(now, 3)];
    if (timeframe === "2weeks") return [startOfDay(now), startOfDay(now, 14)];
    if (timeframe === "month") return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()];
    const back = (d.getDay() + 6) % 7;
    return [startOfDay(now, -back), startOfDay(now, 7 - back)];
  }

  // How many days back and ahead the planner must be asked for, so the
  // one request the widget already makes covers the window too.
  function range(timeframe, daysAhead, now) {
    const [a, b] = windowOf(timeframe, now);
    const today = startOfDay(now);
    return { back: Math.max(7, Math.ceil((today - a) / DAY)), ahead: Math.max(daysAhead, Math.ceil((b - today) / DAY)) };
  }

  // Done out of total per class. items carry courseId, courseName, dueAt,
  // points, missing and done. Feed events and own tasks have no class and
  // never count. names lists classes known without items, for "all".
  function count(items, opts) {
    const now = opts.now;
    const [a, b] = windowOf(opts.timeframe, now);
    const by = new Map();
    const get = (id, name) => {
      if (!by.has(id)) by.set(id, { courseId: id, name: name || "Course", done: 0, total: 0, missing: 0 });
      return by.get(id);
    };
    for (const it of items || []) {
      if (!it || !it.courseId) continue;
      if (opts.count === "points" && !(it.points > 0)) continue;
      const due = Date.parse(it.dueAt);
      if (!Number.isFinite(due)) continue;
      const late = !it.done && due < now;
      const inside = due >= a && due < b;
      // A missing item from before the window still counts against it.
      if (!inside && !(late && opts.missing && due < a)) continue;
      if (late && !opts.missing) continue;
      const c = get(it.courseId, it.courseName);
      c.total += 1;
      if (it.done) c.done += 1;
      else if (late) c.missing += 1;
    }
    if (opts.showFor === "all") for (const [id, name] of opts.names || []) get(id, name);
    return [...by.values()]
      .filter((c) => opts.showFor === "all" || c.done < c.total)
      .sort((x, y) => x.name.localeCompare(y.name));
  }

  function label(c, timeframe) {
    const tail = c.missing ? ", " + c.missing + " missing" : "";
    return c.name + ": " + (c.total ? c.done + " of " + c.total + " done" : "nothing due") + " " + (WORDS[timeframe] || WORDS.week) + tail;
  }

  // The streak: days in a row on which everything due was done. A day with
  // nothing due keeps it going without adding to it. state is
  // { days, through } with through the last day already counted, as a day
  // number. Only days the planner answered for can be judged, so a gap
  // longer than that starts fresh, quietly.
  function streak(state, items, now, reach = 7) {
    const today = Math.round(startOfDay(now) / DAY);
    let days = state && Number.isInteger(state.days) && state.days >= 0 ? state.days : 0;
    let through = state && Number.isInteger(state.through) ? state.through : today - 1;
    if (through < today - reach) {
      days = 0;
      through = today - reach;
    }
    const dueOn = (day) => (items || []).filter((it) => it && it.courseId && Number.isFinite(Date.parse(it.dueAt)) && Math.round(startOfDay(Date.parse(it.dueAt)) / DAY) === day);
    for (let day = through + 1; day < today; day++) {
      const list = dueOn(day);
      if (list.length) days = list.every((it) => it.done) ? days + 1 : 0;
      through = day;
    }
    const now0 = dueOn(today);
    const shown = days + (now0.length && now0.every((it) => it.done) ? 1 : 0);
    return { state: { days, through }, shown };
  }

  function streakText(n) {
    return n > 0 ? n + (n === 1 ? " day" : " days") + " in a row" : "0 days, start fresh any time";
  }

  // A plain tree for one shape: [tag, attrs, ...children]. Tags that start
  // with "s:" are SVG. Every shape is hidden from screen readers; the label
  // carries the words.
  function shape(kind, done, total) {
    const f = total > 0 ? Math.min(1, done / total) : 0;
    const pct = (f * 100).toFixed(1);
    const base = { class: "pShape p-" + kind + (total && done >= total ? " full" : "") + (total ? "" : " empty") + (done ? "" : " zero"), "aria-hidden": "true" };
    if (kind === "ring" || kind === "donut") {
      const big = kind === "donut";
      const size = big ? 34 : 28;
      const w = big ? 5 : 2.5;
      const c = size / 2;
      const r = (size - w) / 2;
      const kids = [
        ["s:circle", { cx: c, cy: c, r, class: "pTrack", "stroke-width": w }],
        ["s:circle", { cx: c, cy: c, r, class: "pFill", "stroke-width": w, pathLength: 100, "stroke-dasharray": pct + " 100", transform: "rotate(-90 " + c + " " + c + ")" }],
      ];
      if (big) kids.push(["s:text", { x: c, y: c, class: "pNum", "text-anchor": "middle", "dominant-baseline": "central" }, String(done)]);
      return ["s:svg", { ...base, viewBox: "0 0 " + size + " " + size, width: size, height: size, focusable: "false" }, ...kids];
    }
    if (kind === "dots" && total <= MAX_DOTS) {
      const kids = [];
      for (let i = 0; i < Math.max(1, total); i++) kids.push(["span", { class: i < done ? "on" : "" }]);
      return ["span", base, ...kids];
    }
    if (kind === "square") return ["span", base, ["span", { style: "height:" + pct + "%" }]];
    if (kind === "none") return null;
    // A bar, and dots that would not fit.
    return ["span", { ...base, class: base.class.replace("p-dots", "p-bar") }, ["span", { style: "width:" + pct + "%" }]];
  }

  // Builds a plain tree into real nodes.
  function build(doc, tree) {
    if (tree === null || tree === undefined) return null;
    if (typeof tree === "string") return doc.createTextNode(tree);
    const [tag, attrs, ...kids] = tree;
    const svg = tag.startsWith("s:");
    const el = svg ? doc.createElementNS("http://www.w3.org/2000/svg", tag.slice(2)) : doc.createElement(tag);
    // Styles go through the style object, which a strict page policy
    // allows where a style attribute would be refused.
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "style") el.style.cssText = v;
      else if (v !== "") el.setAttribute(k, String(v));
    }
    for (const k of kids) el.appendChild(build(doc, k));
    return el;
  }

  CO.progress = { FIELDS, DEFAULTS, SHAPES, MAX_DOTS, WORDS, windowOf, range, count, label, streak, streakText, shape, build };
})();
