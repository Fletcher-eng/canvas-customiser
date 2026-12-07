/*
 * lookFiles.js: the parts of the widget look that only the settings page
 * uses: picking a look, Fine tune, and look files and codes. They were in
 * widgets/looks.js, which every Canvas page loads with the widgets, where
 * none of this ever runs. The rules they check against stay in looks.js.
 */
(function () {
  const CO = globalThis.CO;
  const L = CO.widgetLooks;
  if (L.setField) return;
  const { FIELDS, SHARED, LOOKS, ANIMS, STYLE_SURFACE, CONTENT, check, clean, resolve, match } = L;
  const MAX_FILE = 4096;
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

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
      if (key === "style") Object.assign(now, STYLE_SURFACE[v] || {});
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

  Object.assign(L, { apply, setField, exportLook, importLook, applyImport });
})();
