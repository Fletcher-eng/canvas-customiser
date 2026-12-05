/*
 * countdown.js: days, hours and minutes until a date the student picks.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("countdown")) return;

  // The picker gives local time with no zone, so it is read as local time.
  function parseLocal(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s || "");
    if (!m) return null;
    const [y, mo, d, h, mi] = m.slice(1).map(Number);
    return new Date(y, mo - 1, d, h, mi).getTime();
  }

  function spell(p, seconds) {
    const parts = [];
    if (p.days) parts.push(p.days + "d");
    if (p.days || p.hours) parts.push(p.hours + "h");
    parts.push(p.minutes + "m");
    if (seconds) parts.push(p.seconds + "s");
    return parts.join(" ");
  }

  W.register("countdown", {
    label: "Countdown",
    size: { cols: 3, rows: 2 }, min: { cols: 2, rows: 2 },
    defaults: { label: "Next exam", target: "", showSeconds: false },
    fields: [
      { key: "label", label: "Label", kind: "text", maxLength: 40 },
      { key: "target", label: "Date and time", kind: "datetime" },
      { key: "showSeconds", label: "Show seconds", kind: "checkbox" },
    ],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "countdown";
      // The ring drains over the last 30 days, so it empties as the day nears.
      const face = doc.createElement("div");
      face.className = "countRing";
      const ring = W.ring(doc, 60, 6);
      const days = doc.createElement("span");
      days.className = "countDays";
      days.setAttribute("aria-hidden", "true");
      face.append(ring.el, days);
      const text = doc.createElement("div");
      const label = doc.createElement("div");
      label.className = "countLabel";
      const num = doc.createElement("div");
      num.className = "countNum";
      const bar = W.thinBar(doc);
      text.append(label, num, bar.el);
      el.append(face, text);
      let config = ctx.config;
      let stop = null;

      function draw() {
        label.textContent = config.label;
        const target = parseLocal(config.target);
        if (target === null) {
          face.hidden = true;
          bar.el.hidden = true;
          num.textContent = "Set a date in edit mode";
          num.className = "hint";
          return;
        }
        face.hidden = false;
        bar.el.hidden = false;
        num.className = "countNum";
        const now = Date.now();
        const p = CO.wutil.countdownParts(target, now);
        W.roll(num, p.past ? "Done, " + spell(p, false) + " ago" : spell(p, config.showSeconds));
        days.textContent = p.past ? "0" : String(p.days);
        ring.set(p.past ? 0 : (target - now) / (30 * 86400000));
        bar.set(p.past ? 0 : (target - now) / (30 * 86400000));
      }

      function restart() {
        if (stop) stop();
        draw();
        stop = W.ticker(doc, config.showSeconds ? 1000 : 30000, draw);
      }

      restart();
      return {
        el,
        update(next) {
          config = next;
          restart();
        },
        destroy() {
          if (stop) stop();
        },
      };
    },
  });
})();
