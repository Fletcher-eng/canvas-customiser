/*
 * looks.js: the widget look. Core only stores widgets.look as a small,
 * cleaned plain object, because core has almost no room left; every field
 * is checked here, against a table, each time the look is used. A bad or
 * unknown value is dropped and the look's own value takes its place.
 *
 * A look is a named bundle (Calm, Minimal, Cosy, Vivid, Glass) of these
 * fields plus the shared corners, style, motion and density. Picking one
 * writes the whole bundle; changing one field after that makes it Custom.
 *
 * Loaded by the widgets module and by the options page, so both read the
 * same rules. It needs nothing but CO.colour.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.widgetLooks) return;

  const B = "bool";
  // Every field: its kind (a list of words, a number range or bool).
  const FIELDS = {
    header: ["bar", "title", "hidden"],
    icons: ["none", "line", "chip"],
    stripe: B,
    accent: ["theme", "school", "custom"],
    accentColour: "colour",
    shadow: ["none", "soft", "strong"],
    border: ["none", "hairline", "strong"],
    opacity: [60, 100],
    blur: [0, 24],
    sheen: B,
    tint: B,
    text: ["small", "medium", "large"],
    rings: B,
    // Class progress above the To do list, and the shape it is drawn in.
    progress: B,
    ringShape: ["ring", "donut", "square", "bar", "dots", "rings", "none"],
    dueStyle: ["quiet", "chips"],
    dueChips: B, points: B, dots: B, kinds: B, counts: B, hideDone: B,
    hour12: B, seconds: B, greeting: B, dateStyle: ["long", "short"],
    railSide: ["right", "left"],
    enter: B, lift: B, countUp: B, ringAnim: B,
  };
  // The shared settings that live beside the look in widgets.
  const SHARED = { radius: ["sharp", "soft", "round", "pill"], style: ["flat", "outlined", "raised", "glass", "gradient"], motion: ["full", "calm", "off"], density: ["cosy", "comfortable", "roomy"] };
  // Preferences about content, not looks: changing them keeps the look's name.
  const CONTENT = new Set(["dueChips", "points", "dots", "kinds", "counts", "hideDone", "hour12", "seconds", "greeting", "dateStyle", "railSide", "accentColour"]);
  // What each motion level turns on; the student can still flip each one.
  const ANIMS = {
    full: { enter: true, lift: true, countUp: true, ringAnim: true },
    calm: { enter: true, lift: false, countUp: false, ringAnim: false },
    off: { enter: false, lift: false, countUp: false, ringAnim: false },
  };

  const BASE = {
    radius: "round", style: "raised", motion: "calm", density: "comfortable",
    header: "title", icons: "line", stripe: false, accent: "theme", accentColour: "",
    shadow: "soft", border: "none", opacity: 100, blur: 0, sheen: false, tint: false,
    text: "medium", rings: false, progress: false, ringShape: "ring", dueStyle: "quiet",
    dueChips: true, points: true, dots: true, kinds: true, counts: true, hideDone: false,
    hour12: true, seconds: false, greeting: true, dateStyle: "long", railSide: "right",
    ...ANIMS.calm,
  };
  const LOOKS = {
    calm: { ...BASE },
    minimal: { ...BASE, radius: "soft", style: "outlined", density: "cosy", icons: "none", shadow: "none", border: "hairline", text: "small", ringShape: "bar" },
    cosy: { ...BASE, radius: "pill", density: "roomy", tint: true, rings: true, ringShape: "donut", text: "large", lift: true },
    vivid: { ...BASE, motion: "full", header: "bar", icons: "chip", stripe: true, shadow: "strong", border: "hairline", sheen: true, rings: true, progress: true, ringShape: "rings", dueStyle: "chips", ...ANIMS.full },
    glass: { ...BASE, style: "glass", border: "hairline", opacity: 72, blur: 16 },
  };
  const NAMES = { calm: "Calm", minimal: "Minimal", cosy: "Cosy", vivid: "Vivid", glass: "Glass", custom: "Custom" };
  // What picking a style in Fine tune does to the surface fields.
  const STYLE_SURFACE = {
    flat: { shadow: "none", border: "none", opacity: 100, blur: 0 },
    outlined: { shadow: "none", border: "hairline", opacity: 100, blur: 0 },
    raised: { shadow: "soft", border: "none", opacity: 100, blur: 0 },
    glass: { shadow: "soft", border: "hairline", opacity: 72, blur: 16 },
    gradient: { shadow: "soft", border: "none", opacity: 100, blur: 0 },
  };
  // Two ready made layouts. Top band: Clock and Next due across the top,
  // To do down the right, courses under. Right rail: Next due and To do in
  // the rail, and a wide clock over the courses in the band beside it.
  const STARTERS = {
    band: [
      { type: "clock", col: 0, row: 0, cols: 3, rows: 3 },
      { type: "nextDue", col: 3, row: 0, cols: 5, rows: 3 },
      { type: "todo", col: 8, row: 0, cols: 4, rows: 6 },
      { type: "courseCards", col: 0, row: 3, cols: 8, rows: 3, config: { columns: 3 } },
    ],
    rail: [
      { type: "clock", col: 0, row: 0, cols: 12, rows: 2 },
      { type: "courseCards", col: 0, row: 2, cols: 12, rows: 3, config: { columns: 3 } },
      { type: "nextDue", col: 0, row: 0, cols: 4, rows: 3, rail: true },
      { type: "todo", col: 0, row: 3, cols: 4, rows: 7, rail: true },
    ],
  };
  const MAX_FILE = 4096;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // One field checked against its kind; undefined means "not valid".
  function check(kind, v) {
    if (kind === B) return typeof v === "boolean" ? v : undefined;
    if (kind === "colour") {
      if (v === "") return "";
      const c = typeof v === "string" && CO.colour && CO.colour.normalise ? CO.colour.normalise(v) : null;
      return c ? c.slice(0, 7) : undefined;
    }
    if (typeof kind[0] === "number") return typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(kind[1], Math.max(kind[0], v))) : undefined;
    return kind.includes(v) ? v : undefined;
  }

  // Only known fields with good values survive, so the result is always
  // small and safe to spread into styles or save.
  function clean(raw, table = FIELDS) {
    const out = {};
    if (!isObj(raw)) return out;
    for (const key of Object.keys(table)) {
      if (!own(raw, key) || BLOCKED.has(key)) continue;
      const v = check(table[key], raw[key]);
      if (v !== undefined) out[key] = v;
    }
    return out;
  }

  // The look of a saved widgets block, as a full set of fields plus the
  // shared ones and a name. Settings from before Stage 10 have no name: if
  // the shared choices are still the old or new defaults the student never
  // picked anything, so they get the Calm look; otherwise their corners,
  // style and motion are kept and only the new fields start calm.
  function resolve(widgets) {
    const w = isObj(widgets) ? widgets : {};
    const look = isObj(w.look) ? w.look : {};
    const shared = clean(w, SHARED);
    const named = typeof look.name === "string" && (own(LOOKS, look.name) || look.name === "custom") ? look.name : "";
    let out;
    if (!named) {
      const untouched = shared.style === "raised" && shared.radius === "round" && (shared.motion === "full" || shared.motion === "calm");
      out = untouched ? { ...LOOKS.calm, density: shared.density || BASE.density } : { ...LOOKS.calm, ...shared, ...(ANIMS[shared.motion] || {}), ...surfaceFor(shared.style) };
      out = { ...out, ...clean(look) };
      out.legacy = untouched ? "calm" : "kept";
    } else {
      out = { ...(LOOKS[named] || LOOKS.calm), ...shared, ...clean(look) };
    }
    out.name = match(out);
    return out;
  }

  function surfaceFor(style) {
    return STYLE_SURFACE[style] || {};
  }

  // The look whose every visual field matches, or "custom".
  function match(fields) {
    for (const [name, look] of Object.entries(LOOKS)) {
      let same = true;
      for (const key of [...Object.keys(SHARED), ...Object.keys(FIELDS)]) {
        if (CONTENT.has(key)) continue;
        if (fields[key] !== look[key]) {
          same = false;
          break;
        }
      }
      if (same) return name;
    }
    return "custom";
  }

  // What saving a look writes: the shared settings on widgets and the
  // fields in widgets.look. Content preferences the student set are kept.
  function apply(widgets, name, keep) {
    const look = LOOKS[name] || LOOKS.calm;
    const kept = {};
    for (const key of CONTENT) if (keep && own(keep, key)) kept[key] = keep[key];
    const fields = {};
    for (const key of Object.keys(FIELDS)) fields[key] = own(kept, key) ? kept[key] : look[key];
    for (const key of Object.keys(SHARED)) widgets[key] = look[key];
    widgets.look = { name, ...fields };
    return widgets;
  }

  // One field changed by Fine tune: the full current look is written, so a
  // later change to a look's defaults never moves a student's own choice.
  function setField(widgets, key, value) {
    const now = resolve(widgets);
    if (own(SHARED, key)) {
      const v = check(SHARED[key], value);
      if (v === undefined) return widgets;
      now[key] = v;
      widgets[key] = v;
      if (key === "motion") Object.assign(now, ANIMS[v]);
      if (key === "style") Object.assign(now, surfaceFor(v));
    } else if (own(FIELDS, key)) {
      const v = check(FIELDS[key], value);
      if (v === undefined) return widgets;
      now[key] = v;
    } else return widgets;
    const fields = {};
    for (const k of Object.keys(FIELDS)) fields[k] = now[k];
    for (const k of Object.keys(SHARED)) widgets[k] = now[k];
    widgets.look = { name: match({ ...now }), ...fields };
    return widgets;
  }

  // Animations that may run: the level decides when it is off (or the
  // system asks for less motion), the switches decide otherwise.
  function anims(look, level) {
    const out = {};
    for (const k of Object.keys(ANIMS.full)) out[k] = level !== "off" && look[k] === true;
    return out;
  }

  // A look file: only the visual fields and the shared ones, never content
  // preferences beyond the clock and to do switches, and nothing else.
  function exportLook(widgets) {
    const r = resolve(widgets);
    const out = { easelLook: 1, name: r.name };
    for (const k of [...Object.keys(SHARED), ...Object.keys(FIELDS)]) out[k] = r[k];
    return JSON.stringify(out, null, 2);
  }

  // Same rules as a theme file: a size cap, plain JSON, unknown keys
  // dropped. Returns the fields to save, or an error in plain words.
  function importLook(text) {
    if (typeof text !== "string" || text.length > MAX_FILE) return { ok: false, error: "That file is too big for a look (4 KB at most)." };
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (_) {
      return { ok: false, error: "That file is not a look file." };
    }
    if (!isObj(raw) || raw.easelLook !== 1) return { ok: false, error: "That file is not a look file." };
    const shared = clean(raw, SHARED);
    const fields = clean(raw);
    if (!Object.keys(shared).length && !Object.keys(fields).length) return { ok: false, error: "That look file has nothing Easel can use." };
    return { ok: true, shared, fields };
  }

  // Writes an imported look over the current one.
  function applyImport(widgets, got) {
    const base = resolve(widgets);
    const now = { ...base, ...got.shared, ...got.fields };
    const fields = {};
    for (const k of Object.keys(FIELDS)) fields[k] = now[k];
    for (const k of Object.keys(SHARED)) widgets[k] = now[k];
    widgets.look = { name: match(now), ...fields };
    return widgets;
  }

  // The accent for stripes, rings and chips: never for text.
  function accentCss(look) {
    if (look.accent === "school") return "var(--ic-brand-primary, var(--co-accent, #0374b5))";
    if (look.accent === "custom" && look.accentColour) return look.accentColour;
    return "";
  }

  // Attributes and variables the widget frame takes; the CSS does the rest.
  function frameAttrs(look) {
    const yes = (v) => (v ? "1" : "0");
    return {
      header: look.header, icons: look.icons, stripe: yes(look.stripe), shadow: look.shadow, border: look.border,
      sheen: yes(look.sheen), tint: yes(look.tint), text: look.text, rings: yes(look.rings), due: look.dueStyle,
      tdChips: yes(look.dueChips), tdPoints: yes(look.points), tdDots: yes(look.dots), tdKinds: yes(look.kinds), tdCounts: yes(look.counts),
      greeting: yes(look.greeting), accent: look.accent === "theme" || !accentCss(look) ? "theme" : "own",
    };
  }

  CO.widgetLooks = { STARTERS, FIELDS, SHARED, LOOKS, NAMES, ANIMS, STYLE_SURFACE, CONTENT, clean, resolve, match, apply, setField, anims, exportLook, importLook, applyImport, accentCss, frameAttrs };
})();
