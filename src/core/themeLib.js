/*
 * themeLib.js: portable theme files. A theme is plain data that anyone can
 * share, so it is checked as strictly as an imported settings file and can
 * never carry CSS text, addresses or images.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MAX_JSON = 100000;
  const MAX_NAME = 40;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);
  // Control characters have no place in a name shown on screen.
  const CONTROL = /[\u0000-\u001f\u007f]/g;

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key) && !BLOCKED.has(key);
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function jsonLength(v) {
    try {
      const text = JSON.stringify(v);
      return typeof text === "string" ? text.length : Infinity;
    } catch (_) {
      return Infinity;
    }
  }

  function cleanName(raw) {
    if (typeof raw !== "string") return "";
    return raw.replace(CONTROL, "").trim().slice(0, MAX_NAME).trim();
  }

  function emptyColours() {
    const out = {};
    for (const role of CO.tokens.ROLES) out[role] = null;
    return out;
  }

  function colours(raw, where, errors) {
    const out = emptyColours();
    if (raw === undefined) return out;
    if (!isPlainObject(raw)) {
      errors.push(where);
      return out;
    }
    for (const role of CO.tokens.ROLES) {
      if (!own(raw, role) || raw[role] === null) continue;
      const c = CO.colour.normalise(raw[role]);
      if (c) out[role] = c;
      else errors.push(where + "." + role);
    }
    return out;
  }

  function validateTheme(raw) {
    const errors = [];
    if (!isPlainObject(raw)) return { ok: false, errors: ["theme"], value: null };
    if (jsonLength(raw) > MAX_JSON) return { ok: false, errors: ["size"], value: null };
    if (raw.app !== "easel") errors.push("app");
    if (raw.kind !== "theme") errors.push("kind");
    if (raw.version !== 1) errors.push("version");
    const name = cleanName(raw.name);
    if (!name) errors.push("name");
    const value = {
      app: "easel", kind: "theme", version: 1, name: name || "Theme",
      colours: colours(raw.colours, "colours", errors),
      darkColours: colours(raw.darkColours, "darkColours", errors),
    };
    if (own(raw, "preset")) {
      if (CO.schema.PRESETS.includes(raw.preset)) value.preset = raw.preset;
      else errors.push("preset");
    }
    if (own(raw, "gradient")) {
      const g = CO.gradient.validate(raw.gradient, "gradient");
      errors.push(...g.errors);
      value.gradient = g.value;
    }
    if (own(raw, "font")) value.font = CO.schema.validateFont(raw.font, "font", errors);
    return { ok: errors.length === 0, errors, value };
  }

  function fromSettings(settings, name) {
    const s = settings || CO.schema.defaults();
    const look = s.look || {};
    return {
      app: "easel", kind: "theme", version: 1, name: cleanName(name) || "My theme",
      colours: clone((s.theme && s.theme.colours) || emptyColours()),
      darkColours: clone((s.theme && s.theme.darkColours) || emptyColours()),
      preset: (s.appearance && s.appearance.preset) || "dark",
      gradient: clone(look.gradient || CO.gradient.defaults()),
      font: clone(look.font || CO.schema.fontDefaults()),
    };
  }

  // A theme that leaves out a gradient or font means "none", so switching
  // from a theme with a gradient to one without turns the gradient off.
  function applyToSettings(settings, theme) {
    const out = clone(settings);
    const t = validateTheme(theme).value;
    if (!t) return out;
    out.theme.colours = clone(t.colours);
    out.theme.darkColours = clone(t.darkColours);
    if (t.preset) out.appearance.preset = t.preset;
    out.look = out.look || CO.schema.defaults().look;
    out.look.gradient = clone(t.gradient || CO.gradient.defaults());
    out.look.font = clone(t.font || CO.schema.fontDefaults());
    return out;
  }

  function toText(theme) {
    return JSON.stringify(theme, null, 2);
  }

  function fromText(text) {
    if (typeof text !== "string" || text.length === 0) return { ok: false, errors: ["The file could not be read."], theme: null };
    if (text.length > MAX_JSON) return { ok: false, errors: ["The file is too big to be a theme."], theme: null };
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      return { ok: false, errors: ["The file is not an Easel theme."], theme: null };
    }
    const r = validateTheme(parsed);
    return { ok: r.ok, errors: r.errors, theme: r.ok ? r.value : null };
  }

  CO.themeLib = { MAX_NAME, validateTheme, fromSettings, applyToSettings, toText, fromText };
})();
