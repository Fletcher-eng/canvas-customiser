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
    defaults: { hour12: true, seconds: false, date: true },
    fields: [
      { key: "hour12", label: "12 hour clock", kind: "checkbox" },
      { key: "seconds", label: "Show seconds", kind: "checkbox" },
      { key: "date", label: "Show the date", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      const time = doc.createElement("div");
      time.className = "clockTime";
      const date = doc.createElement("div");
      date.className = "muted";
      el.append(time, date);
      let config = ctx.config;
      let timeFmt;
      let dateFmt;

      function formats() {
        const opts = { hour: "numeric", minute: "2-digit", hour12: config.hour12 };
        if (config.seconds) opts.second = "2-digit";
        timeFmt = new Intl.DateTimeFormat(undefined, opts);
        dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
      }

      function draw() {
        const now = new Date();
        time.textContent = timeFmt.format(now);
        date.textContent = config.date ? dateFmt.format(now) : "";
        date.hidden = !config.date;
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
