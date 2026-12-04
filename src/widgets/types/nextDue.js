/*
 * nextDue.js: the next few things due, each with a live countdown. Items
 * come from the Canvas planner and, when switched on, calendar feeds. It
 * only reads; nothing is written back to Canvas.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("nextDue")) return;

  const MINUTE = 60000;

  function isoDate(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function shiftDays(n) {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  // Short on purpose so it fits beside a title: "2d 4h", "3h 10m", "45m".
  function countdownText(dueMs, nowMs) {
    if (dueMs <= nowMs) return "Overdue";
    const p = CO.wutil.countdownParts(dueMs, nowMs);
    if (p.days > 0) return p.days + "d " + p.hours + "h";
    if (p.hours > 0) return p.hours + "h " + p.minutes + "m";
    return p.minutes + "m";
  }
  W.countdownText = countdownText;

  // The words a screen reader says for the short badge text.
  function spokenText(dueMs, nowMs) {
    if (dueMs <= nowMs) return "Overdue";
    const p = CO.wutil.countdownParts(dueMs, nowMs);
    const n = (v, w) => v + " " + w + (v === 1 ? "" : "s");
    if (p.days > 0) return "Due in " + n(p.days, "day") + " " + n(p.hours, "hour");
    if (p.hours > 0) return "Due in " + n(p.hours, "hour") + " " + n(p.minutes, "minute");
    return "Due in " + n(p.minutes, "minute");
  }
  W.spokenDueText = spokenText;

  W.register("nextDue", {
    label: "Next due",
    size: { cols: 4, rows: 3 }, min: { cols: 3, rows: 2 },
    defaults: { items: 3, showFeeds: true },
    fields: [
      { key: "items", label: "How many", kind: "number", min: 1, max: 8, step: 1 },
      { key: "showFeeds", label: "Show calendar feeds", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "nextDue";
      let config = ctx.config;
      let state = { loading: true };
      let feed = { events: [] };
      // Last badge text per item, so a changed countdown rolls in.
      let shown = new Map();

      function make(tag, cls, text) {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
      }

      function feedItems(now) {
        if (!config.showFeeds) return [];
        const out = [];
        for (const e of feed.events) {
          // An all day event is due at the end of its day, like in the to do list.
          const s = new Date(e.start);
          const due = e.allDay ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), 23, 59).getTime() : e.start;
          if (due < now - 3600000) continue;
          out.push({ key: "feed:" + e.feedId + ":" + e.uid + ":" + e.start, title: e.title, courseName: e.feedName, due, path: null, calendar: true });
        }
        return out;
      }

      function draw() {
        const now = Date.now();
        const extra = feedItems(now);
        if (state.loading && !state.value && !extra.length) {
          el.replaceChildren(W.skeleton(doc, 3, "tasks"));
          return;
        }
        if (state.error && !extra.length) {
          el.replaceChildren(W.errorBox(doc, W.apiMessage(state.error, "tasks"), () => { if (!loader.isBusy()) loader.load(); }));
          return;
        }
        const canvas = (state.value || []).map((i) => ({ ...i, due: Date.parse(i.dueAt) })).filter((i) => Number.isFinite(i.due));
        // Overdue work first, then the soonest, so the most urgent is on top.
        const list = [...canvas, ...extra].sort((a, b) => a.due - b.due || a.title.localeCompare(b.title)).slice(0, config.items);
        if (!list.length) {
          el.replaceChildren(W.allClear(doc, "Nothing due. Nice work"));
          return;
        }
        const ul = make("ul", "dueList");
        const before = shown;
        shown = new Map();
        for (const it of list) {
          const u = CO.wutil.urgency(new Date(it.due).toISOString(), now);
          const li = make("li", "dueRow todoRow urgency-" + u);
          // A ring that drains over the last week before the due time, and a
          // gentle pulse for today and overdue. The badge still says it in words.
          const ring = W.ring(doc, 30, 4);
          ring.set(u === "overdue" ? 1 : (it.due - now) / (7 * 86400000));
          const holder = make("span", "dueRing");
          holder.appendChild(ring.el);
          li.appendChild(holder);
          if (u === "today" || u === "overdue") {
            const dot = make("span", "pulseDot loop");
            dot.setAttribute("aria-hidden", "true");
            holder.appendChild(dot);
          }
          const main = make("div", "todoMain");
          const title = make(it.path ? "a" : "span", "dueTitle todoTitle", it.title);
          if (it.path) title.href = it.path;
          main.appendChild(title);
          if (it.courseName) main.appendChild(make("div", "todoCourse", it.courseName));
          if (it.calendar) li.append(main, make("span", "badge tagCalendar", "Calendar"));
          else li.append(main);
          // The text says the urgency too, so it never rests on colour alone.
          // aria-label on a span is not read, so the badge is hidden from
          // screen readers and the full words sit next to it, out of sight.
          const left = make("span", "badge dueLeft", before.get(it.key) || "");
          W.roll(left, countdownText(it.due, now));
          shown.set(it.key, left.textContent);
          left.setAttribute("aria-hidden", "true");
          li.append(left, make("span", "visuallyHidden", spokenText(it.due, now)));
          ul.appendChild(li);
        }
        el.replaceChildren(ul);
      }

      const loader = W.loader(doc, async () => {
        const raw = await ctx.api.planner({ startDate: isoDate(shiftDays(-7)), endDate: isoDate(shiftDays(30)) });
        const origin = doc.location ? doc.location.origin : "";
        return (Array.isArray(raw) ? raw : [])
          .map((r) => CO.wutil.normalisePlannerItem(r, origin))
          .filter((i) => i && !i.canvasDone && i.dueAt);
      }, (next) => {
        if (next.loading && state.value) return;
        state = next;
        draw();
      });

      async function loadFeeds() {
        try {
          feed = await W.feedData.load();
        } catch (_) {
          feed = { events: [] };
        }
        draw();
      }
      const unsubscribeFeeds = W.feedData.subscribe(() => loadFeeds());
      const stopFresh = W.feedData.keepFresh(doc);
      // Sleeps with the tab, like every widget timer.
      const stopTick = W.ticker(doc, MINUTE, draw);
      loadFeeds();
      draw();
      loader.load();
      return {
        el,
        update(next) {
          config = next;
          draw();
        },
        destroy() {
          loader.stop();
          unsubscribeFeeds();
          stopFresh();
          stopTick();
        },
      };
    },
  });
})();
