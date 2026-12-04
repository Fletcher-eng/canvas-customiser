/*
 * agenda.js: the next few days from calendar feeds and the Canvas planner,
 * grouped by local date. Times are shown in this browser's own time zone,
 * so a laptop taken abroad shows local times. Every title arrives through
 * textContent, because feed text comes from anywhere.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("agenda")) return;

  const HOUR = 3600000;
  const COLOURS = ["#3e7c6b", "#6b5b95", "#8a5a44", "#4f6f8f", "#8a4f6e", "#5b7d3a", "#7a6a3a", "#4a6b8a", "#b45f06", "#5e5e8a"];

  function isoDay(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function startOfDay(ms, add = 0) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime();
  }

  // Each item becomes one row per local day it covers inside the window, so
  // a two day trip shows on both days.
  function placeItems(items, now, days) {
    const first = startOfDay(now);
    const last = startOfDay(now, days);
    const byDay = new Map();
    const add = (key, row) => {
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(row);
    };
    for (const it of items) {
      if (it.allDay) {
        const end = it.end && it.end > it.start ? it.end : startOfDay(it.start, 1);
        for (let d = startOfDay(it.start), n = 0; d < end && n < 60; d = startOfDay(d, 1), n++) {
          if (d >= first && d < last) add(isoDay(d), it);
        }
        continue;
      }
      if (it.start < first || it.start >= last) continue;
      // Earlier today is hidden once it is more than an hour over.
      const over = it.end && it.end > it.start ? it.end : it.start;
      if (over < now - HOUR) continue;
      add(isoDay(it.start), it);
    }
    for (const rows of byDay.values()) rows.sort((a, b) => (b.allDay - a.allDay) || a.start - b.start || a.title.localeCompare(b.title));
    return [...byDay.keys()].sort().map((key) => ({ key, rows: byDay.get(key) }));
  }

  W.agendaPlace = placeItems;

  W.register("agenda", {
    label: "Agenda",
    size: { cols: 4, rows: 4 }, min: { cols: 3, rows: 3 },
    defaults: { days: 7, showCanvas: true, showFeeds: true, hour12: true },
    fields: [
      { key: "days", label: "Days to show", kind: "number", min: 1, max: 30, step: 1 },
      { key: "showCanvas", label: "Show Canvas items", kind: "checkbox" },
      { key: "showFeeds", label: "Show calendar feeds", kind: "checkbox" },
      { key: "hour12", label: "12 hour clock", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "agenda";
      let config = ctx.config;
      let feed = { feeds: [], events: [] };
      let canvas = { idle: true };
      const make = (tag, cls, text) => {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
      };
      const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

      function timeText(ms) {
        return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: config.hour12 }).format(new Date(ms));
      }

      function heading(key, now) {
        const day = Date.parse(key + "T12:00:00");
        const diff = CO.wutil.dayIndex(day) - CO.wutil.dayIndex(now);
        if (diff === 0) return "Today";
        if (diff === 1) return "Tomorrow";
        return dayFmt.format(new Date(day));
      }

      function items() {
        const out = [];
        if (config.showFeeds) {
          for (const e of feed.events) {
            out.push({ ...e, source: "feed", sourceName: e.feedName, colour: COLOURS[e.feedIndex % COLOURS.length] });
          }
        }
        if (config.showCanvas) {
          for (const p of canvas.value || []) {
            const start = Date.parse(p.dueAt);
            if (!Number.isFinite(start)) continue;
            out.push({ uid: p.key, title: p.title, start, end: null, allDay: false, location: null, path: p.path, source: "canvas", sourceName: "Canvas", colour: "" });
          }
        }
        return out;
      }

      function row(it, now) {
        const li = make("li", "agendaRow" + (!it.allDay && it.start < now ? " past" : ""));
        li.dataset.source = it.source;
        if (it.colour) li.style.setProperty("--dot", it.colour);
        const when = make("span", "agendaTime", it.allDay ? "All day" : timeText(it.start));
        const main = make("div", "agendaMain");
        const title = make(it.path ? "a" : "span", "agendaTitle", it.title);
        if (it.path) title.href = it.path;
        main.appendChild(title);
        if (it.location) main.appendChild(make("div", "muted agendaWhere", it.location));
        const badge = make("span", "badge agendaSource", it.sourceName);
        if (it.colour) {
          badge.style.backgroundColor = it.colour;
          badge.style.borderColor = it.colour;
          badge.style.color = "#ffffff";
        }
        li.append(when, main, badge);
        return li;
      }

      function nowMark() {
        const li = make("li", "nowMark", "Now " + timeText(Date.now()));
        li.dataset.co = "now";
        return li;
      }

      function draw() {
        const now = Date.now();
        const groups = placeItems(items(), now, config.days);
        if (!groups.length && config.showCanvas && canvas.loading) {
          el.replaceChildren(W.skeleton(doc, 4));
          return;
        }
        if (!groups.length) {
          let text = "Nothing coming up";
          if (!config.showFeeds && !config.showCanvas) text = "Turn on Canvas items or calendar feeds in this widget's settings.";
          el.replaceChildren(make("p", "muted", text));
          if (config.showCanvas && canvas.error) el.appendChild(make("p", "muted", W.apiMessage(canvas.error, "Canvas items")));
          return;
        }
        const frag = doc.createDocumentFragment();
        for (const g of groups) {
          const h = make("h3", "", heading(g.key, now));
          h.dataset.day = g.key;
          const ul = make("ul", "agendaList");
          // Today gets a now marker between what has started and what is next.
          const today = g.key === isoDay(now);
          let marked = !today;
          for (const it of g.rows) {
            if (!marked && !it.allDay && it.start >= now) {
              ul.appendChild(nowMark());
              marked = true;
            }
            ul.appendChild(row(it, now));
          }
          if (!marked) ul.appendChild(nowMark());
          frag.append(h, ul);
        }
        if (config.showCanvas && canvas.error) frag.appendChild(make("p", "muted", W.apiMessage(canvas.error, "Canvas items")));
        el.replaceChildren(frag);
      }

      async function loadFeeds() {
        try {
          feed = await W.feedData.load();
        } catch (_) {
          feed = { feeds: [], events: [] };
        }
        draw();
      }

      let loader = null;
      function startCanvas() {
        if (loader) loader.stop();
        loader = null;
        canvas = { idle: true };
        if (!config.showCanvas) return;
        const days = config.days;
        loader = W.loader(doc, async () => {
          const iso = (ms) => isoDay(ms);
          const raw = await ctx.api.planner({ startDate: iso(Date.now()), endDate: iso(startOfDay(Date.now(), days)) });
          const origin = doc.location ? doc.location.origin : "";
          return (Array.isArray(raw) ? raw : []).map((r) => CO.wutil.normalisePlannerItem(r, origin)).filter((i) => i && !i.canvasDone);
        }, (next) => {
          if (next.loading && canvas.value) return;
          canvas = next;
          draw();
        });
        loader.load();
      }

      const unsubscribe = W.feedData.subscribe(() => loadFeeds());
      const stopFresh = W.feedData.keepFresh(doc);
      // Redraws once a minute so "earlier today" rows leave on time.
      const stopTick = W.ticker(doc, 60000, draw);
      loadFeeds();
      startCanvas();
      draw();
      return {
        el,
        update(next) {
          const reload = next.showCanvas !== config.showCanvas || next.days !== config.days;
          config = next;
          if (reload) startCanvas();
          draw();
        },
        destroy() {
          if (loader) loader.stop();
          unsubscribe();
          stopFresh();
          stopTick();
        },
      };
    },
  });
})();
