/*
 * registry.js: the list of widget types and the rules every widget shares.
 * Saved config is never trusted, so each widget gets its config through
 * normaliseConfig, shaped by the fields it declares.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const W = (CO.widgets = CO.widgets || {});
  if (W.register) return;

  const TYPE_RE = /^[A-Za-z]{1,24}$/;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);
  const types = new Map();

  function register(type, def) {
    if (typeof type !== "string" || !TYPE_RE.test(type) || BLOCKED.has(type)) throw new Error("Bad widget type: " + type);
    if (types.has(type)) throw new Error("Widget type already registered: " + type);
    if (!def || typeof def.create !== "function") throw new Error("Widget " + type + " needs a create function");
    types.set(type, def);
  }

  function get(type) {
    return types.has(type) ? types.get(type) : null;
  }

  // Grid cells a new widget takes, and the smallest it may be resized to.
  // A type that says nothing gets a middling size.
  function sizeOf(def) {
    const s = (def && def.size) || {};
    const m = (def && def.min) || {};
    const n = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
    const cols = n(s.cols, 1, 12, 4);
    const rows = n(s.rows, 1, 24, 3);
    return { cols, rows, min: { cols: n(m.cols, 1, cols, Math.min(2, cols)), rows: n(m.rows, 1, rows, Math.min(2, rows)) } };
  }

  function list() {
    return [...types.entries()].map(([type, def]) => ({ type, label: def.label }));
  }

  function daysIn(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function validDatetime(v) {
    if (typeof v !== "string") return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
    if (!m) return false;
    const [y, mo, d, h, mi] = m.slice(1).map(Number);
    return mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo) && h <= 23 && mi <= 59;
  }

  function coerce(field, value, fallback) {
    switch (field.kind) {
      case "text": {
        if (typeof value !== "string") return fallback;
        return value.trim().slice(0, field.maxLength || 80);
      }
      case "checkbox":
        return typeof value === "boolean" ? value : Boolean(value);
      case "number": {
        const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
        if (!Number.isFinite(n)) return fallback;
        let out = n;
        if (field.step > 0) out = Math.round(out / field.step) * field.step;
        if (typeof field.min === "number") out = Math.max(field.min, out);
        if (typeof field.max === "number") out = Math.min(field.max, out);
        return out;
      }
      case "select": {
        const hit = (field.options || []).find((o) => String(o.value) === String(value));
        return hit ? hit.value : fallback;
      }
      case "datetime":
        return validDatetime(value) ? value : "";
      default:
        return fallback;
    }
  }

  function normaliseConfig(def, config) {
    const src = config && typeof config === "object" && !Array.isArray(config) ? config : {};
    const defaults = (def && def.defaults) || {};
    const out = {};
    for (const key of Object.keys(defaults)) {
      if (!BLOCKED.has(key)) out[key] = defaults[key];
    }
    for (const field of (def && def.fields) || []) {
      const fallback = Object.prototype.hasOwnProperty.call(defaults, field.key) ? defaults[field.key] : undefined;
      out[field.key] = Object.prototype.hasOwnProperty.call(src, field.key) ? coerce(field, src[field.key], fallback) : fallback;
    }
    // Every widget may have its own corners and style. Only known values
    // survive, and an empty look is left out.
    const S = CO.schema || {};
    const look = src.look && typeof src.look === "object" ? src.look : {};
    const l = {};
    if ((S.RADII || []).includes(look.radius)) l.radius = look.radius;
    if ((S.STYLES || []).includes(look.style)) l.style = look.style;
    // Its own title, a hidden title and an accent colour too.
    if (typeof look.title === "string" && look.title.trim()) l.title = look.title.trim().slice(0, 40);
    if (look.hideTitle === true) l.hideTitle = true;
    const accent = typeof look.accent === "string" && CO.colour && CO.colour.normalise ? CO.colour.normalise(look.accent) : null;
    if (accent) l.accent = accent.slice(0, 7);
    if (Object.keys(l).length) out.look = l;
    return out;
  }

  function shouldShow(item, routeId) {
    return Boolean(item) && (item.showOn === "everywhere" || routeId === "dashboard");
  }

  function petShows(pet, routeId) {
    return Boolean(pet && pet.enabled) && (pet.showOn !== "dashboard" || routeId === "dashboard");
  }

  function dockVisible(routeId, settings) {
    if (routeId === "dashboard") return true;
    const items = (settings && settings.widgets && settings.widgets.items) || [];
    if (items.some((item) => shouldShow(item, routeId))) return true;
    return petShows(settings && settings.pet, routeId);
  }

  // A repeating timer that sleeps while the tab is hidden, so widgets cost
  // nothing in background tabs. Returns a stop function.
  function ticker(doc, ms, fn) {
    let id = null;
    const run = CO.guard(fn, "widget tick");
    const startTimer = () => {
      if (id === null && !doc.hidden) id = setInterval(run, ms);
    };
    const stopTimer = () => {
      if (id !== null) clearInterval(id);
      id = null;
    };
    const onVis = () => {
      if (doc.hidden) stopTimer();
      else {
        run();
        startTimer();
      }
    };
    doc.addEventListener("visibilitychange", onVis);
    startTimer();
    return () => {
      stopTimer();
      doc.removeEventListener("visibilitychange", onVis);
    };
  }

  Object.assign(W, { sizeOf, ticker, register, get, list, normaliseConfig, shouldShow, dockVisible, petShows, validDatetime });
})();
