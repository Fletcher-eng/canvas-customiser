/*
 * gradient.js: gradients are stored as numbers and colours, never as CSS
 * text, because they come from shared theme files. The CSS string is built
 * here and only from values that passed these checks.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const TARGETS = ["nav", "navAndWidgets"];
  const MIN_STOPS = 2;
  const MAX_STOPS = 5;

  function defaults() {
    return {
      enabled: false,
      target: "nav",
      angle: 90,
      speed: 0,
      stops: [{ colour: "#0374b5", pos: 0 }, { colour: "#394b58", pos: 100 }],
    };
  }

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isNumber(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // Two decimals at most, so a value can never print as 1e-7 inside CSS.
  function tidy(n) {
    return Math.round(n * 100) / 100;
  }

  function validate(raw, where = "look.gradient") {
    const errors = [];
    const value = defaults();
    if (!isPlainObject(raw)) {
      errors.push(where);
      return { ok: false, errors, value };
    }
    if (own(raw, "enabled")) {
      if (typeof raw.enabled === "boolean") value.enabled = raw.enabled;
      else errors.push(where + ".enabled");
    }
    if (own(raw, "target")) {
      if (TARGETS.includes(raw.target)) value.target = raw.target;
      else errors.push(where + ".target");
    }
    for (const [key, min, max] of [["angle", 0, 360], ["speed", 0, 3]]) {
      if (!own(raw, key)) continue;
      if (isNumber(raw[key])) value[key] = tidy(clamp(raw[key], min, max));
      else errors.push(where + "." + key);
    }
    if (own(raw, "stops")) {
      const list = raw.stops;
      if (!Array.isArray(list) || list.length > MAX_STOPS) {
        // A long list is refused whole rather than cut, so a file cannot
        // smuggle work into a loop that later code would run.
        errors.push(where + ".stops");
        value.enabled = false;
      } else {
        const stops = [];
        list.forEach((s, i) => {
          const colour = isPlainObject(s) ? CO.colour.normalise(s.colour) : null;
          if (!colour || !isNumber(s.pos)) {
            errors.push(where + ".stops[" + i + "]");
            return;
          }
          stops.push({ colour, pos: tidy(clamp(s.pos, 0, 100)) });
        });
        if (stops.length < MIN_STOPS) {
          errors.push(where + ".stops");
          value.enabled = false;
        } else {
          // Array sort is stable, so equal positions keep their file order.
          value.stops = stops.sort((a, b) => a.pos - b.pos);
        }
      }
    }
    return { ok: errors.length === 0, errors, value };
  }

  function css(gradient) {
    if (!isPlainObject(gradient)) return "";
    const g = validate(gradient).value;
    if (!g.enabled || g.stops.length < MIN_STOPS) return "";
    return "linear-gradient(" + g.angle + "deg, " + g.stops.map((s) => s.colour + " " + s.pos + "%").join(", ") + ")";
  }

  CO.gradient = { TARGETS, MIN_STOPS, MAX_STOPS, defaults, validate, css };
})();
