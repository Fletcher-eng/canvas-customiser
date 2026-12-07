/*
 * report.js: the copyable health report. It lists versions, the page kind
 * and which features found their elements, and never an address, a host
 * or a course name, so it is safe to paste anywhere.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const WORD = /^[A-Za-z][A-Za-z0-9]{0,40}$/;

  function browserOf(ua) {
    const s = String(ua || "");
    for (const [name, re] of [["Edge", /Edg\/(\d+)/], ["Firefox", /Firefox\/(\d+)/], ["Chrome", /Chrome\/(\d+)/]]) {
      const m = re.exec(s);
      if (m) return name + " " + m[1];
    }
    return "unknown";
  }

  // Only plain words pass, so nothing from a page can ride along.
  const word = (v) => (typeof v === "string" && WORD.test(v) ? v : "unknown");

  const ACCENT_WORDS = { used: "Course colour used", steady: "Course colour: using a steady colour for this course" };

  function build({ version, userAgent, health, safe }) {
    const lines = ["Easel health report", "Easel version: " + (/^\d{1,5}(\.\d{1,5}){0,3}$/.test(String(version)) ? version : "unknown"),
      "Browser: " + browserOf(userAgent)];
    if (!health || typeof health !== "object" || !health.features) {
      lines.push("No page checked yet. Open a Canvas page first.");
    } else {
      lines.push("Page: " + word(health.routeId), "Layout: " + word(health.layoutId), "Features:");
      for (const [id, f] of Object.entries(health.features)) {
        if (!WORD.test(id) || !f) continue;
        const missing = Array.isArray(f.missing) ? f.missing.filter((k) => WORD.test(k)) : [];
        lines.push("  " + id + ": " + word(f.state) + (missing.length ? ", missing " + missing.join(", ") : ""));
      }
    }
    // Fixed words only, never the course id or name.
    const accent = health && health.courseAccent;
    if (Object.prototype.hasOwnProperty.call(ACCENT_WORDS, accent)) lines.push(ACCENT_WORDS[accent]);
    lines.push("Safe mode: " + (safe ? "on" : "off"));
    return lines.join("\n");
  }

  // The layout check's plain words for the popup line.
  const LAYOUT_WORDS = {
    fit: "Widgets fit",
    adjusted: "Adjusted spacing",
    overlay: "Using overlay mode, tell the developer",
    overlayChosen: "Widgets float over Canvas, as you chose",
    noAnchor: "Could not find Canvas's content area, tell the developer",
  };
  // Hiding Canvas's own To Do is a guess at its markup, so a miss is said
  // plainly instead of failing quietly.
  const TODO_WORDS = { hidden: "Canvas's To Do is hidden", notFound: "Could not find Canvas's To Do" };
  function layoutLine(layout) {
    const ok = layout && typeof layout === "object" && Object.prototype.hasOwnProperty.call(LAYOUT_WORDS, layout.verdict);
    if (!ok) return "Not checked yet. Open your Canvas dashboard.";
    const todo = Object.prototype.hasOwnProperty.call(TODO_WORDS, layout.canvasTodo) ? ". " + TODO_WORDS[layout.canvasTodo] : "";
    return LAYOUT_WORDS[layout.verdict] + todo;
  }

  // The layout report: selector names, numbers and structure only. Every
  // value is checked to be a plain word or a whole number before it goes in.
  function buildLayout({ version, userAgent, layout }) {
    const lines = ["Easel layout report", "Easel version: " + (/^\d{1,5}(\.\d{1,5}){0,3}$/.test(String(version)) ? version : "unknown"),
      "Browser: " + browserOf(userAgent)];
    if (!layout || typeof layout !== "object") {
      lines.push("No layout checked yet. Open your Canvas dashboard first.");
      return lines.join("\n");
    }
    const num = (v) => (Number.isFinite(v) ? String(Math.round(v)) : "unknown");
    lines.push("Result: " + word(layout.verdict), "Page: " + word(layout.route), "Anchor: " + word(layout.anchor), "Spacer: " + word(layout.spacer),
      "Band top: " + num(layout.bandTop) + " px", "Band height: " + num(layout.bandHeight) + " px",
      "Rail width: " + num(layout.railWidth) + " px, side " + word(layout.railSide),
      "Corrections: " + num(layout.corrections), "Overlap left: " + num(layout.overlap) + " px", "Past the window edge: " + num(layout.overflow) + " px",
      "Canvas To Do: " + (layout.canvasTodo === undefined ? "off" : word(layout.canvasTodo)));
    return lines.join("\n");
  }

  CO.healthReport = { build, browserOf, buildLayout, layoutLine };
})();
