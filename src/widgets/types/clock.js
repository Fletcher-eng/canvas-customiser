/*
 * clock.js: the time and date in the student's own locale.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("clock")) return;

  W.register("clock", {
    label: "Clock",
    size: { cols: 3, rows: 2 }, min: { cols: 2, rows: 2 },
    // The shared look holds the clock preferences; a clock whose own form
    // was saved keeps its own choice.
    get defaults() {
      const L = W.look();
      return { hour12: L.hour12 !== false, seconds: L.seconds === true, date: true };
    },
    fields: [
      { key: "hour12", label: "12 hour clock", kind: "checkbox" },
      { key: "seconds", label: "Show seconds", kind: "checkbox" },
      { key: "date", label: "Show the date", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const make = (tag, cls) => {
        const e = doc.createElement(tag);
        e.className = cls;
        return e;
      };
      const el = make("div", "clock");
      // A dot that ticks on the second and a thin bar for how much of the
      // day has gone. Both are pictures only; the text says the same.
      const top = make("div", "clockTop");
      const greet = make("span", "clockGreet");
      const dot = make("span", "clockDot loop");
      dot.setAttribute("aria-hidden", "true");
      top.append(dot, greet);
      const time = make("div", "clockTime");
      const date = make("div", "clockDate muted");
      const bar = make("div", "dayBar");
      bar.setAttribute("aria-hidden", "true");
      const fill = make("span", "dayFill");
      bar.appendChild(fill);
      el.append(top, time, date, bar);
      let config = ctx.config;
      let timeFmt;
      let dateFmt;
      let lookSeen = null;

      function formats() {
        lookSeen = W.look();
        const opts = { hour: "numeric", minute: "2-digit", hour12: config.hour12 };
        if (config.seconds) opts.second = "2-digit";
        timeFmt = new Intl.DateTimeFormat(undefined, opts);
        dateFmt = new Intl.DateTimeFormat(undefined, lookSeen.dateStyle === "short" ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long" });
      }

      function greeting(h) {
        if (h < 5) return "Good night";
        if (h < 12) return "Good morning";
        if (h < 18) return "Good afternoon";
        return h < 22 ? "Good evening" : "Good night";
      }

      // The day period (AM, PM) and seconds are drawn smaller, so the hour
      // and minute carry the widget.
      function draw() {
        if (W.look() !== lookSeen) {
          config = W.normaliseConfig(W.get("clock"), ctx.rawConfig ? ctx.rawConfig() : config);
          formats();
        }
        const now = new Date();
        const parts = timeFmt.formatToParts(now);
        const big = parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value);
        const small = parts.filter((p) => p.type === "dayPeriod").map((p) => p.value);
        const main = big.join("").trim();
        const tail = small.join("").trim();
        time.replaceChildren(doc.createTextNode(main));
        if (tail) {
          const s = make("span", "clockSec");
          s.textContent = " " + tail;
          time.appendChild(s);
        }
        greet.textContent = greeting(now.getHours());
        date.textContent = config.date ? dateFmt.format(now) : "";
        date.hidden = !config.date;
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        fill.style.transform = "scaleX(" + ((now.getTime() - start) / 86400000).toFixed(4) + ")";
      }

      formats();
      draw();
      const stop = W.ticker(doc, 1000, draw);
      return {
        el,
        update(next) {
          config = next;
          formats();
          draw();
        },
        destroy: stop,
      };
    },
  });
})();
