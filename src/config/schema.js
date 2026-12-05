/*
 * schema.js: the shape of saved settings. Stored and imported data is never
 * trusted: validate always hands back something usable, and lists what it had
 * to throw away so the options page can explain it.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const VERSION = 10;
  const MAX_DOMAINS = 20;
  const MAX_WIDGETS = 30;
  const MAX_CONFIG = 4000;
  const MAX_DATA_VALUE = 20000;
  const ID_RE = /^[a-z0-9]{4,32}$/;
  const TYPE_RE = /^[A-Za-z]{1,24}$/;
  const SHOW_ON = ["dashboard", "everywhere"];
  const DENSITIES = ["cosy", "comfortable", "roomy"];
  const MOTIONS = ["full", "calm", "off"];
  const RADII = ["sharp", "soft", "round", "pill"];
  const STYLES = ["flat", "outlined", "raised", "glass", "gradient"];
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
    col: { min: 0, max: 11, def: 0 },
    row: { min: 0, max: 999, def: 0 },
    cols: { min: 1, max: 12, def: 4 },
    rows: { min: 1, max: 24, def: 3 },
    opacity: { min: 0.2, max: 1, def: 1 },
  };
  // Copying these keys from parsed JSON would change an object's prototype.
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);
  // Storage keys that hold a feed link or grades. They are never part of
  // settings, so a settings file can neither carry them out nor write them.
  // Custom code and profiles have their own keys for the same reason.
  const PRIVATE_KEYS = new Set(["feedSecrets", "feedEvents", "gradeHistory", "customCss", "userScriptsData", "userScriptErrors",
    "profiles", "backgroundImage", "coursePictures", "fonts"]);
  const PROFILE_ID_RE = /^[a-z0-9]{8}$/;
  const MAX_COURSE_MAP = 60;
  const SCALES = ["standard4", "plusminus433", "five", "custom"];
  const LETTERS = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
  const DEFAULT_CUTOFFS = Object.freeze({
    "A+": 97, A: 93, "A-": 90, "B+": 87, B: 83, "B-": 80, "C+": 77, C: 73, "C-": 70, "D+": 67, D: 63, "D-": 60, F: 0,
  });
  // The custom scale starts as the plain 4 point table, so switching to
  // Custom changes nothing until the student edits a number.
  const DEFAULT_CUSTOM_POINTS = Object.freeze({
    "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0,
  });
  const COURSE_KINDS = ["regular", "honors", "ap"];
  const MAX_OVERRIDES = 40;
  const MAX_FEEDS = 10;
  const FEED_ID_RE = /^[a-z0-9]{8}$/;
  const COURSE_ID_RE = /^\d{1,20}$/;
  const LAYOUT_FLAGS = ["minimalNav", "hideLogo", "hideHelp", "hideRightSide", "hideCanvasTodo", "hideBreadcrumbs", "focusMode", "compact", "backToTop"];
  const SHORTCUT_DEFAULTS = Object.freeze({ search: "Mod+K", privacy: "Alt+P", focus: "Alt+F", edit: "Alt+E", top: "" });
  const MAX_BOOKMARKS = 50;
  const BOOKMARK_ID_RE = /^[a-z0-9]{8}$/;
  const MAX_BOOKMARK_URL = 500;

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
        keepSchoolColours: true,
      },
      domains: [],
      widgets: { enabled: true, density: "comfortable", motion: "calm", pushPage: true, railWidth: 320, railSticky: true, radius: "round", style: "raised", look: {}, items: [] },
      pet: { enabled: false, kind: "cat", name: "Pip", size: 64, speed: 1, followCursor: false, showOn: "everywhere" },
      activeThemeId: null,
      look: {
        gradient: CO.gradient.defaults(),
        background: { enabled: false, blur: 0, opacity: 1, overlayColour: "#000000", overlayOpacity: 0.35, fit: "cover" },
        font: fontDefaults(),
      },
      grades: gradeDefaults(),
      feeds: [],
      layout: layoutDefaults(),
      privacy: { enabled: false, blurNames: true, blurGrades: true, blurAmount: 6 },
      shortcuts: { ...SHORTCUT_DEFAULTS },
      bookmarks: [],
      custom: { cssEnabled: true, jsEnabled: false },
      profile: { activeId: null, courseMap: {} },
      courses: {},
      setup: {},
    };
  }

  function layoutDefaults() {
    const out = {};
    for (const flag of LAYOUT_FLAGS) out[flag] = flag === "backToTop";
    return out;
  }

  function gradeDefaults() {
    return {
      scale: "standard4",
      cutoffs: { ...DEFAULT_CUTOFFS },
      customPoints: { ...DEFAULT_CUSTOM_POINTS },
      courseOverrides: {},
      recordHistory: false,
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
        item[key] = clamp(key === "opacity" ? raw[key] : Math.round(raw[key]), r.min, r.max);
      } else {
        if (own(raw, key)) errors.push(where + "." + key);
        item[key] = r.def;
      }
    }
    item.col = Math.min(item.col, 12 - item.cols);
    item.rail = raw.rail === true;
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
    // look is only size capped and cleaned here; the widgets module's
    // looks.js knows its fields, so core stays small.
    for (const [key, ok] of [["enabled"], ["pushPage"], ["railSticky"], ["density", DENSITIES], ["motion", MOTIONS], ["radius", RADII], ["style", STYLES], ["railWidth", 1], ["look", 2]]) {
      if (!own(raw, key)) continue;
      const v = raw[key];
      if (ok === 2 ? isPlainObject(v) && jsonLength(v) <= MAX_CONFIG : ok === 1 ? isNumber(v) : ok ? ok.includes(v) : typeof v === "boolean") value[key] = ok === 2 ? cleanClone(v) : ok === 1 ? clamp(Math.round(v), 240, 420) : v;
      else errors.push("widgets." + key);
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
    for (const key of ["remap", "darkenTools", "keepSchoolColours"]) {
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

  function validCutoffs(raw) {
    if (!isPlainObject(raw)) return false;
    let last = Infinity;
    for (const letter of LETTERS) {
      const n = raw[letter];
      if (!isNumber(n) || n < 0 || n > 120 || n > last) return false;
      last = n;
    }
    return true;
  }

  function validateGrades(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("grades");
      return;
    }
    pick(raw, value, "scale", SCALES, "grades", errors);
    if (own(raw, "cutoffs")) {
      if (validCutoffs(raw.cutoffs)) {
        for (const letter of LETTERS) value.cutoffs[letter] = raw.cutoffs[letter];
      } else {
        errors.push("grades.cutoffs");
      }
    }
    if (own(raw, "customPoints")) {
      const cp = raw.customPoints;
      if (!isPlainObject(cp)) {
        errors.push("grades.customPoints");
      } else {
        for (const letter of LETTERS) {
          if (!own(cp, letter)) continue;
          if (isNumber(cp[letter])) value.customPoints[letter] = Math.round(clamp(cp[letter], 0, 10) * 100) / 100;
          else errors.push("grades.customPoints." + letter);
        }
      }
    }
    if (own(raw, "courseOverrides")) {
      const co = raw.courseOverrides;
      if (!isPlainObject(co)) {
        errors.push("grades.courseOverrides");
      } else {
        for (const id of Object.keys(co)) {
          if (BLOCKED.has(id)) continue;
          if (Object.keys(value.courseOverrides).length >= MAX_OVERRIDES) {
            errors.push("grades.courseOverrides");
            break;
          }
          const where = "grades.courseOverrides." + id.slice(0, 24);
          const o = co[id];
          if (!COURSE_ID_RE.test(id) || !isPlainObject(o)) {
            errors.push(where);
            continue;
          }
          const out = { credits: 1, kind: "regular" };
          if (own(o, "credits")) {
            if (isNumber(o.credits)) out.credits = Math.round(clamp(o.credits, 0.5, 10) * 100) / 100;
            else errors.push(where + ".credits");
          }
          pick(o, out, "kind", COURSE_KINDS, where, errors);
          value.courseOverrides[id] = out;
        }
      }
    }
    if (own(raw, "recordHistory")) {
      if (typeof raw.recordHistory === "boolean") value.recordHistory = raw.recordHistory;
      else errors.push("grades.recordHistory");
    }
  }

  // A feed entry holds a name only. Its link is a secret kept in
  // feedSecrets, so a url field found here is dropped and reported.
  function validateFeeds(raw, errors) {
    const out = [];
    if (!Array.isArray(raw)) {
      errors.push("feeds");
      return out;
    }
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
      if (out.length >= MAX_FEEDS) {
        errors.push("feeds");
        break;
      }
      const where = "feeds[" + i + "]";
      const f = raw[i];
      if (isPlainObject(f) && own(f, "url")) errors.push(where + ".url");
      const name = isPlainObject(f) && typeof f.name === "string" ? f.name.trim().slice(0, 40).trim() : "";
      if (!isPlainObject(f) || typeof f.id !== "string" || !FEED_ID_RE.test(f.id) || !name || seen.has(f.id)) {
        errors.push(where);
        continue;
      }
      let enabled = true;
      if (own(f, "enabled")) {
        if (typeof f.enabled === "boolean") enabled = f.enabled;
        else errors.push(where + ".enabled");
      }
      seen.add(f.id);
      out.push({ id: f.id, name, enabled });
    }
    return out;
  }

  function validateBooleans(raw, value, where, keys, errors) {
    if (!isPlainObject(raw)) {
      errors.push(where);
      return;
    }
    for (const key of keys) {
      if (!own(raw, key)) continue;
      if (typeof raw[key] === "boolean") value[key] = raw[key];
      else errors.push(where + "." + key);
    }
  }

  function validatePrivacy(raw, value, errors) {
    validateBooleans(raw, value, "privacy", ["enabled", "blurNames", "blurGrades"], errors);
    if (!isPlainObject(raw) || !own(raw, "blurAmount")) return;
    if (isNumber(raw.blurAmount)) value.blurAmount = Math.round(clamp(raw.blurAmount, 2, 14));
    else errors.push("privacy.blurAmount");
  }

  function validateProfile(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("profile");
      return;
    }
    if (own(raw, "activeId") && raw.activeId !== null) {
      if (typeof raw.activeId === "string" && PROFILE_ID_RE.test(raw.activeId)) value.activeId = raw.activeId;
      else errors.push("profile.activeId");
    }
    if (!own(raw, "courseMap")) return;
    if (!isPlainObject(raw.courseMap)) {
      errors.push("profile.courseMap");
      return;
    }
    for (const key of Object.keys(raw.courseMap)) {
      if (BLOCKED.has(key)) continue;
      const id = raw.courseMap[key];
      if (!COURSE_ID_RE.test(key) || typeof id !== "string" || !PROFILE_ID_RE.test(id)) {
        errors.push("profile.courseMap." + key.slice(0, 24));
      } else if (Object.keys(value.courseMap).length >= MAX_COURSE_MAP) {
        if (!errors.includes("profile.courseMap")) errors.push("profile.courseMap");
      } else {
        value.courseMap[key] = id;
      }
    }
  }

  // An empty combo switches one action off; anything unreadable goes back
  // to the default so a broken file can never leave search unreachable.
  function validateShortcuts(raw, value, errors) {
    if (!isPlainObject(raw)) {
      errors.push("shortcuts");
      return;
    }
    for (const key of Object.keys(raw)) {
      if (BLOCKED.has(key)) continue;
      if (!own(SHORTCUT_DEFAULTS, key)) {
        errors.push("shortcuts." + key.slice(0, 24));
        continue;
      }
      const n = CO.keys.normalise(raw[key]);
      if (n === null) errors.push("shortcuts." + key);
      else value[key] = n;
    }
  }

  // Only https links and same site paths. "//host" and "/\\host" are read
  // by browsers as another site, so a path must not start with either.
  function validBookmarkUrl(url) {
    if (typeof url !== "string" || url.length === 0 || url.length > MAX_BOOKMARK_URL) return false;
    if (/[\s\u0000-\u001f\u007f\\]/.test(url)) return false;
    if (url.startsWith("/")) return !url.startsWith("//");
    // A plain host after https://, so no user name trick like https://a@b.
    return /^https:\/\/[a-z0-9.-]+(:\d{1,5})?([/?#]|$)/i.test(url);
  }

  function bookmarkTitle(raw) {
    return typeof raw === "string" ? raw.trim().slice(0, 60).trim() : "";
  }

  function validateBookmarks(raw, errors) {
    const out = [];
    if (!Array.isArray(raw)) {
      errors.push("bookmarks");
      return out;
    }
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
      if (out.length >= MAX_BOOKMARKS) {
        errors.push("bookmarks");
        break;
      }
      const b = raw[i];
      const title = isPlainObject(b) ? bookmarkTitle(b.title) : "";
      if (!isPlainObject(b) || typeof b.id !== "string" || !BOOKMARK_ID_RE.test(b.id) || seen.has(b.id) || !title || !validBookmarkUrl(b.url)) {
        errors.push("bookmarks[" + i + "]");
        continue;
      }
      seen.add(b.id);
      out.push({ id: b.id, title, url: b.url });
    }
    return out;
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
      if (BLOCKED.has(key) || PRIVATE_KEYS.has(key) || own(value, key)) continue;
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
    if (own(raw, "grades")) validateGrades(raw.grades, value.grades, errors);
    if (own(raw, "feeds")) value.feeds = validateFeeds(raw.feeds, errors);
    if (own(raw, "layout")) validateBooleans(raw.layout, value.layout, "layout", LAYOUT_FLAGS, errors);
    if (own(raw, "privacy")) validatePrivacy(raw.privacy, value.privacy, errors);
    if (own(raw, "shortcuts")) validateShortcuts(raw.shortcuts, value.shortcuts, errors);
    if (own(raw, "bookmarks")) value.bookmarks = validateBookmarks(raw.bookmarks, errors);
    if (own(raw, "custom")) validateBooleans(raw.custom, value.custom, "custom", ["cssEnabled", "jsEnabled"], errors);
    if (own(raw, "profile")) validateProfile(raw.profile, value.profile, errors);
    // Nicknames and Quick setup, checked in full where they are read.
    for (const k of ["courses", "setup"]) {
      if (!own(raw, k)) continue;
      if (isPlainObject(raw[k]) && jsonLength(raw[k]) <= MAX_CONFIG) value[k] = cleanClone(raw[k]);
      else errors.push(k);
    }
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
    // Adds grades and feeds. A stored feeds list is only kept if it is a
    // list, because mergeOver would otherwise copy any odd value across.
    5: (raw) => {
      const out = { ...mergeOver(defaults(), raw), schemaVersion: 5 };
      if (!Array.isArray(out.feeds)) out.feeds = [];
      return out;
    },
    // Adds layout, privacy, shortcuts and bookmarks; the same list rule.
    6: (raw) => {
      const out = { ...mergeOver(defaults(), raw), schemaVersion: 6 };
      if (!Array.isArray(out.bookmarks)) out.bookmarks = [];
      return out;
    },
    // Adds custom (code switches) and profile. Custom code and profiles
    // themselves live in their own storage keys.
    7: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 7 }),
    // Adds appearance.keepSchoolColours. It is on for everyone who had dark
    // mode before, because that is the fix for the menu no longer matching
    // the school's logo.
    8: (raw) => {
      const out = { ...mergeOver(defaults(), raw), schemaVersion: 8 };
      if (isPlainObject(out.appearance)) out.appearance.keepSchoolColours = true;
      return out;
    },
    // Widgets move from window pixels to grid cells of a 1280 by 800
    // window. Validation drops x, y, w and h; the widgets module fixes overlaps.
    9: (raw) => {
      const out = { ...mergeOver(defaults(), raw), schemaVersion: 9 };
      const w = out.widgets;
      if (!isPlainObject(w)) return out;
      w.density = DENSITIES[[4, 8, 16].indexOf(w.grid)] || w.density;
      delete w.grid;
      const c = (n, d, hi) => clamp(Math.round(n / d) || 0, 0, hi);
      const u = 1280 / 12;
      if (Array.isArray(w.items)) w.items = w.items.map((i) => (isPlainObject(i) ? { ...i, col: c(i.x * 1280, u, 11), row: c(i.y * 800, 80, 999), cols: c(i.w, u, 12), rows: c(i.h, 80, 24) } : i));
      return out;
    },
    // Adds the right rail and widget shapes; items get rail false.
    10: (raw) => ({ ...mergeOver(defaults(), raw), schemaVersion: 10 }),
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

  // Saved settings as every feature reads them: migrated and checked, or
  // the defaults when they cannot be read or come from a newer version.
  function read(raw) {
    const m = migrate(raw);
    return m.invalid || m.tooNew ? defaults() : validate(m.value).value;
  }

  CO.schema = {
    read, VERSION, RADII, STYLES, MAX_DOMAINS, MAX_WIDGETS, MAX_DATA_VALUE, ID_RE, TYPE_RE, MIGRATIONS,
    PRESETS, FAMILY_RE, THEME_ID_RE, SCALES, LETTERS, DEFAULT_CUTOFFS, COURSE_KINDS, MAX_FEEDS, MAX_OVERRIDES, FEED_ID_RE, PRIVATE_KEYS,
    LAYOUT_FLAGS, SHORTCUT_DEFAULTS, MAX_BOOKMARKS, BOOKMARK_ID_RE, MAX_BOOKMARK_URL, PROFILE_ID_RE, MAX_COURSE_MAP,
    validBookmarkUrl, bookmarkTitle, layoutDefaults,
    defaults, gradeDefaults, validCutoffs, fontDefaults, validate, validateFont, validFamily, validateWidgetData, migrate, resetPath, parseHost, isDefaultHost,
  };
})();
