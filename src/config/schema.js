/*
 * schema.js: the shape of saved settings. Stored and imported data is never
 * trusted: validate always hands back something usable, and lists what it had
 * to throw away so the options page can explain it.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const VERSION = 4;
  const MAX_DOMAINS = 20;
  const MAX_WIDGETS = 30;
  const MAX_CONFIG = 4000;
  const MAX_DATA_VALUE = 20000;
  const ID_RE = /^[a-z0-9]{4,32}$/;
  const TYPE_RE = /^[A-Za-z]{1,24}$/;
  const SHOW_ON = ["dashboard", "everywhere"];
  const GRIDS = [4, 8, 16];
  const MODES = ["off", "on", "schedule"];
  const PRESETS = ["dark", "dim", "amoled", "pastel"];
  const KINDS = ["device", "hours", "sunset"];
  // The same rule as CO.schedule.parseTime, kept here because schema.js
  // loads in places schedule.js does not, such as the service worker.
  const TIME_RE = /^(\d{1,2}):(\d{2})$/;
  // Font names end up quoted inside generated CSS, so only characters that
  // cannot end a string or a rule are allowed.
  const FAMILY_RE = /^[A-Za-z0-9 ._']{0,60}$/;
  const SOURCES = ["system", "google"];
  const FITS = ["cover", "contain"];
  // Library ids are 8 characters; stock themes use readable ids.
  const THEME_ID_RE = /^[A-Za-z0-9]{1,40}$/;
  // Ranges and the value used when a stored field is not a number at all.
  const ITEM_NUMBERS = {
    x: { min: 0, max: 1, def: 0.05 },
    y: { min: 0, max: 1, def: 0.05 },
    w: { min: 120, max: 800, def: 240 },
    h: { min: 60, max: 800, def: 160 },
    opacity: { min: 0.2, max: 1, def: 1 },
  };
  // Copying these keys from parsed JSON would change an object's prototype.
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // JSON round trip: plain data only, and nothing shared with the input.
  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function defaults() {
    const colours = {};
    const darkColours = {};
    for (const role of CO.tokens.ROLES) {
      colours[role] = null;
      darkColours[role] = null;
    }
    return {
      schemaVersion: VERSION,
      enabled: true,
      theme: { useBrandSeed: true, colours, darkColours },
      appearance: {
        mode: "off",
        preset: "dark",
        schedule: { kind: "device", from: "19:00", to: "07:00", lat: null, lon: null },
        remap: true,
        darkenTools: true,
      },
      domains: [],
      widgets: { enabled: true, grid: 8, items: [] },
      pet: { enabled: false, kind: "cat", name: "Pip", size: 64, speed: 1, followCursor: false, showOn: "everywhere" },
      activeThemeId: null,
      look: {
        gradient: CO.gradient.defaults(),
        background: { enabled: false, blur: 0, opacity: 1, overlayColour: "#000000", overlayOpacity: 0.35, fit: "cover" },
        font: fontDefaults(),
      },
    };
  }

  function fontDefaults() {
    return { family: "", source: "system", size: 100, weight: 0, lineHeight: 0 };
  }

  function isNumber(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // Like clone, but drops prototype keys at every depth, because widget
  // config and data are later spread into fresh objects by feature code.
  function cleanClone(v, depth = 0) {
    if (v === null || typeof v !== "object") return v;
    if (depth > 30) return null;
    if (Array.isArray(v)) return v.map((x) => cleanClone(x, depth + 1));
    const out = {};
    for (const key of Object.keys(v)) {
      if (BLOCKED.has(key)) continue;
      out[key] = cleanClone(v[key], depth + 1);
    }
    return out;
  }

  // A JSON size check that cannot throw on cycles or BigInt.
  function jsonLength(v) {
    try {
      const text = JSON.stringify(v);
      return typeof text === "string" ? text.length : Infinity;
    } catch (_) {
      return Infinity;
    }
  }

  function validateItem(raw, where, errors) {
    if (!isPlainObject(raw) || typeof raw.id !== "string" || !ID_RE.test(raw.id)
      || typeof raw.type !== "string" || !TYPE_RE.test(raw.type)) {
      errors.push(where);
      return null;
    }
    const item = { id: raw.id, type: raw.type };
    for (const [key, r] of Object.entries(ITEM_NUMBERS)) {
      if (isNumber(raw[key])) {
        item[key] = clamp(raw[key], r.min, r.max);
      } else {
        if (own(raw, key)) errors.push(where + "." + key);
        item[key] = r.def;
      }
    }
    item.showOn = "dashboard";
    if (own(raw, "showOn")) {
      if (SHOW_ON.includes(raw.showOn)) item.showOn = raw.showOn;
      else errors.push(where + ".showOn");
    }
    item.config = {};
    if (own(raw, "config")) {
      if (isPlainObject(raw.config) && jsonLength(raw.config) <= MAX_CONFIG) item.config = cleanClone(raw.config);
      else errors.push(where + ".config");
    }
    return item;
  }

  function validateWidgets(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("widgets");
      return;
    }
    if (own(raw, "enabled")) {
      if (typeof raw.enabled === "boolean") value.enabled = raw.enabled;
      else errors.push("widgets.enabled");
    }
    if (own(raw, "grid")) {
      if (GRIDS.includes(raw.grid)) value.grid = raw.grid;
      else errors.push("widgets.grid");
    }
    if (!own(raw, "items")) return;
    if (!Array.isArray(raw.items)) {
      errors.push("widgets.items");
      return;
    }
    const seen = new Set();
    for (let i = 0; i < raw.items.length; i++) {
      // Stop early so a stored list of thousands costs no more than 30.
      if (value.items.length >= MAX_WIDGETS) {
        errors.push("widgets.items");
        break;
      }
      const where = "widgets.items[" + i + "]";
      const item = validateItem(raw.items[i], where, errors);
      if (!item) continue;
      if (seen.has(item.id)) {
        errors.push(where);
        continue;
      }
      seen.add(item.id);
      value.items.push(item);
    }
  }

  function validatePet(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("pet");
      return;
    }
    for (const key of ["enabled", "followCursor"]) {
      if (!own(raw, key)) continue;
      if (typeof raw[key] === "boolean") value[key] = raw[key];
      else errors.push("pet." + key);
    }
    if (own(raw, "kind") && raw.kind !== "cat") errors.push("pet.kind");
    if (own(raw, "name")) {
      const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 24).trim() : "";
      if (name) value.name = name;
      else errors.push("pet.name");
    }
    const numbers = { size: [32, 160], speed: [0.5, 2] };
    for (const [key, [min, max]] of Object.entries(numbers)) {
      if (!own(raw, key)) continue;
      if (isNumber(raw[key])) value[key] = clamp(raw[key], min, max);
      else errors.push("pet." + key);
    }
    if (own(raw, "showOn")) {
      if (SHOW_ON.includes(raw.showOn)) value.showOn = raw.showOn;
      else errors.push("pet.showOn");
    }
  }

  function validTime(text) {
    const m = typeof text === "string" ? TIME_RE.exec(text) : null;
    return Boolean(m) && Number(m[1]) <= 23 && Number(m[2]) <= 59;
  }

  function validateColours(raw, out, where, errors) {
    if (!isPlainObject(raw)) {
      errors.push(where);
      return;
    }
    for (const role of CO.tokens.ROLES) {
      if (!own(raw, role) || raw[role] === null) continue;
      const c = CO.colour.normalise(raw[role]);
      if (c) out[role] = c;
      else errors.push(where + "." + role);
    }
  }

  function pick(raw, value, key, allowed, where, errors) {
    if (!own(raw, key)) return;
    if (allowed.includes(raw[key])) value[key] = raw[key];
    else errors.push(where + "." + key);
  }

  function validateAppearance(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("appearance");
      return;
    }
    pick(raw, value, "mode", MODES, "appearance", errors);
    pick(raw, value, "preset", PRESETS, "appearance", errors);
    for (const key of ["remap", "darkenTools"]) {
      if (!own(raw, key)) continue;
      if (typeof raw[key] === "boolean") value[key] = raw[key];
      else errors.push("appearance." + key);
    }
    if (!own(raw, "schedule")) return;
    const sch = raw.schedule;
    if (!isPlainObject(sch)) {
      errors.push("appearance.schedule");
      return;
    }
    const out = value.schedule;
    pick(sch, out, "kind", KINDS, "appearance.schedule", errors);
    for (const key of ["from", "to"]) {
      if (!own(sch, key)) continue;
      if (validTime(sch[key])) out[key] = sch[key];
      else errors.push("appearance.schedule." + key);
    }
    for (const [key, limit] of [["lat", 90], ["lon", 180]]) {
      if (!own(sch, key) || sch[key] === null) continue;
      if (isNumber(sch[key]) && sch[key] >= -limit && sch[key] <= limit) out[key] = sch[key];
      else errors.push("appearance.schedule." + key);
    }
  }

  function validFamily(name) {
    return typeof name === "string" && FAMILY_RE.test(name);
  }

  // Shared with theme files, so a font there obeys the same rules.
  function validateFont(raw, where, errors) {
    const value = fontDefaults();
    if (!isPlainObject(raw)) {
      errors.push(where);
      return value;
    }
    if (own(raw, "family")) {
      const family = typeof raw.family === "string" ? raw.family.trim() : raw.family;
      if (validFamily(family)) value.family = family;
      else errors.push(where + ".family");
    }
    pick(raw, value, "source", SOURCES, where, errors);
    if (own(raw, "size")) {
      if (isNumber(raw.size)) value.size = Math.round(clamp(raw.size, 80, 140));
      else errors.push(where + ".size");
    }
    if (own(raw, "weight")) {
      // 0 means the page's own weight; anything else snaps to a real step.
      if (!isNumber(raw.weight)) errors.push(where + ".weight");
      else if (raw.weight !== 0) value.weight = clamp(Math.round(raw.weight / 100) * 100, 300, 800);
    }
    if (own(raw, "lineHeight")) {
      if (!isNumber(raw.lineHeight)) errors.push(where + ".lineHeight");
      else if (raw.lineHeight !== 0) value.lineHeight = Math.round(clamp(raw.lineHeight, 1.2, 2) * 100) / 100;
    }
    return value;
  }

  function validateBackground(raw, value, errors) {
    const where = "look.background";
    if (!isPlainObject(raw)) {
      errors.push(where);
      return;
    }
    if (own(raw, "enabled")) {
      if (typeof raw.enabled === "boolean") value.enabled = raw.enabled;
      else errors.push(where + ".enabled");
    }
    const numbers = { blur: [0, 30], opacity: [0.1, 1], overlayOpacity: [0, 0.9] };
    for (const [key, [min, max]] of Object.entries(numbers)) {
      if (!own(raw, key)) continue;
      if (isNumber(raw[key])) value[key] = Math.round(clamp(raw[key], min, max) * 100) / 100;
      else errors.push(where + "." + key);
    }
    if (own(raw, "overlayColour")) {
      const c = CO.colour.normalise(raw.overlayColour);
      if (c) value.overlayColour = c;
      else errors.push(where + ".overlayColour");
    }
    pick(raw, value, "fit", FITS, where, errors);
  }

  function validateLook(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("look");
      return;
    }
    if (own(raw, "gradient")) {
      const g = CO.gradient.validate(raw.gradient, "look.gradient");
      errors.push(...g.errors);
      value.gradient = g.value;
    }
    if (own(raw, "background")) validateBackground(raw.background, value.background, errors);
    if (own(raw, "font")) value.font = validateFont(raw.font, "look.font", errors);
  }

  function validateWidgetData(raw) {
    const errors = [];
    const value = {};
    if (!isPlainObject(raw)) return { ok: false, errors: ["widgetData"], value };
    for (const key of Object.keys(raw)) {
      if (BLOCKED.has(key)) continue;
      if (Object.keys(value).length >= MAX_WIDGETS) {
        errors.push("widgetData");
        break;
      }
      const where = "widgetData." + key.slice(0, 40);
      if (!ID_RE.test(key) || !isPlainObject(raw[key]) || jsonLength(raw[key]) >= MAX_DATA_VALUE) {
        errors.push(where);
        continue;
      }
      value[key] = cleanClone(raw[key]);
    }
    return { ok: errors.length === 0, errors, value };
  }

  function isDefaultHost(hostname) {
    if (typeof hostname !== "string") return false;
    return hostname === "instructure.com" || hostname.endsWith(".instructure.com");
  }

  function parseHost(input) {
    if (typeof input !== "string") return { ok: false, reason: "Type a web address." };
    let s = input.trim().toLowerCase();
    if (s === "") return { ok: false, reason: "Type a web address." };
    s = s.replace(/^[a-z][a-z0-9+.]*:\/\//, "");
    s = s.split(/[/?#]/)[0];
    if (s.includes("@")) return { ok: false, reason: "Type only the address, without a user name." };
    if (s.includes("*")) return { ok: false, reason: "Wildcards are not allowed. Type one exact address." };
    if (s.startsWith("[")) return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    if (s.includes(":")) return { ok: false, reason: "Leave out the port number after the colon." };
    if (s.endsWith(".")) s = s.slice(0, -1);
    if (s === "") return { ok: false, reason: "Type a web address." };
    if (s.length > 253) return { ok: false, reason: "That address is too long." };
    if (/^[0-9.]+$/.test(s)) return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    if (!/^[a-z0-9.-]+$/.test(s)) return { ok: false, reason: "That address has characters that are not allowed." };
    if (!s.includes(".")) return { ok: false, reason: "The address needs a dot, like canvas.myschool.edu." };
    const labels = s.split(".");
    for (const label of labels) {
      if (label.length === 0) return { ok: false, reason: "The address has two dots in a row." };
      if (label.length > 63) return { ok: false, reason: "One part of the address is too long." };
      if (label.startsWith("-") || label.endsWith("-")) {
        return { ok: false, reason: "A part of the address cannot start or end with a hyphen." };
      }
    }
    if (/^[0-9]+$/.test(labels[labels.length - 1])) {
      return { ok: false, reason: "IP addresses are not allowed. Type the school address." };
    }
    return { ok: true, host: s, covered: isDefaultHost(s) };
  }

  function validate(raw) {
    const errors = [];
    const value = defaults();
    if (!isPlainObject(raw)) {
      errors.push("settings");
      return { ok: false, errors, value };
    }

    for (const key of Object.keys(raw)) {
      if (BLOCKED.has(key) || own(value, key)) continue;
      value[key] = clone(raw[key]);
    }

    if (own(raw, "schemaVersion") && raw.schemaVersion !== VERSION) errors.push("schemaVersion");

    if (own(raw, "enabled")) {
      if (typeof raw.enabled === "boolean") value.enabled = raw.enabled;
      else errors.push("enabled");
    }

    if (own(raw, "theme")) {
      const theme = raw.theme;
      if (!isPlainObject(theme)) {
        errors.push("theme");
      } else {
        if (own(theme, "useBrandSeed")) {
          if (typeof theme.useBrandSeed === "boolean") value.theme.useBrandSeed = theme.useBrandSeed;
          else errors.push("theme.useBrandSeed");
        }
        if (own(theme, "colours")) validateColours(theme.colours, value.theme.colours, "theme.colours", errors);
        if (own(theme, "darkColours")) validateColours(theme.darkColours, value.theme.darkColours, "theme.darkColours", errors);
      }
    }

    if (own(raw, "domains")) {
      if (!Array.isArray(raw.domains)) {
        errors.push("domains");
      } else {
        raw.domains.forEach((d, i) => {
          const r = parseHost(d);
          if (!r.ok) errors.push("domains[" + i + "]");
          else if (!value.domains.includes(r.host)) value.domains.push(r.host);
        });
        if (value.domains.length > MAX_DOMAINS) {
          value.domains = value.domains.slice(0, MAX_DOMAINS);
          errors.push("domains");
        }
      }
    }

    if (own(raw, "widgets")) validateWidgets(raw.widgets, value.widgets, errors);
    if (own(raw, "pet")) validatePet(raw.pet, value.pet, errors);
    if (own(raw, "appearance")) validateAppearance(raw.appearance, value.appearance, errors);
    if (own(raw, "look")) validateLook(raw.look, value.look, errors);
    if (own(raw, "activeThemeId") && raw.activeThemeId !== null) {
      if (typeof raw.activeThemeId === "string" && THEME_ID_RE.test(raw.activeThemeId)) value.activeThemeId = raw.activeThemeId;
      else errors.push("activeThemeId");
    }

    return { ok: errors.length === 0, errors, value };
  }

  // Recursive merge of plain objects, used so a partial legacy object keeps
  // its values while gaining every field it was missing.
  function mergeOver(base, top) {
    const out = base;
    for (const key of Object.keys(top)) {
      if (BLOCKED.has(key)) continue;
      if (isPlainObject(top[key]) && isPlainObject(out[key])) out[key] = mergeOver(out[key], top[key]);
      else out[key] = clone(top[key]);
    }
    return out;
  }

  const MIGRATIONS = Object.freeze({
    1: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 1 }),
    2: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 2 }),
    3: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 3 }),
    // Adds activeThemeId and the look block; every older field is kept.
    4: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 4 }),
  });

  function migrate(raw, migrations = MIGRATIONS, target = VERSION) {
    if (!isPlainObject(raw)) {
      return { value: defaults(), from: 0, changed: false, tooNew: false, invalid: true };
    }
    const from = Number.isInteger(raw.schemaVersion) && raw.schemaVersion >= 0 ? raw.schemaVersion : 0;
    if (from > target) return { value: raw, from, changed: false, tooNew: true, invalid: false };
    let value = raw;
    for (let v = from + 1; v <= target; v++) {
      if (typeof migrations[v] === "function") value = migrations[v](value);
    }
    return { value, from, changed: from < target, tooNew: false, invalid: false };
  }

  function resetPath(settings, path) {
    if (typeof path !== "string" || path === "" || path === "schemaVersion") {
      throw new Error("Cannot reset " + path);
    }
    const parts = path.split(".");
    let def = defaults();
    for (const p of parts) {
      if (BLOCKED.has(p) || !isPlainObject(def) || !own(def, p)) throw new Error("Unknown setting " + path);
      def = def[p];
    }
    const out = clone(settings);
    let node = out;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlainObject(node[parts[i]])) node[parts[i]] = {};
      node = node[parts[i]];
    }
    node[parts[parts.length - 1]] = clone(def);
    return out;
  }

  CO.schema = {
    VERSION, MAX_DOMAINS, MAX_WIDGETS, MAX_DATA_VALUE, ID_RE, TYPE_RE, MIGRATIONS,
    PRESETS, FAMILY_RE, THEME_ID_RE,
    defaults, fontDefaults, validate, validateFont, validFamily, validateWidgetData, migrate, resetPath, parseHost, isDefaultHost,
  };
})();
