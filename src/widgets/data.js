/*
 * data.js: storage for what widgets hold, such as note text and ticked
 * tasks. It is kept apart from settings so typing a note never rewrites the
 * theme, and so exports can carry notes without touching settings rules.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const W = (CO.widgets = CO.widgets || {});
  if (W.createDataStore) return;

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function copy(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function createDataStore(area, opts = {}) {
    const timers = opts.timers || globalThis;
    const delay = opts.delay === undefined ? 500 : opts.delay;
    const KEY = CO.KEYS.widgetData;
    const LIMIT = CO.schema.MAX_DATA_VALUE;
    let all = {};
    // Ids changed here and not yet written. Their local value wins over a
    // change seen from another tab, which would otherwise undo typing.
    const dirty = new Set();
    const listeners = new Set();

    async function load() {
      const got = (await area.get([KEY])) || {};
      all = CO.schema.validateWidgetData(got[KEY] || {}).value;
    }

    function get(id) {
      return isPlainObject(all[id]) ? copy(all[id]) : {};
    }

    async function write() {
      if (!dirty.size) return;
      const ids = [...dirty];
      dirty.clear();
      // Read again just before writing, so a note saved in another tab for a
      // different widget is kept rather than overwritten.
      const got = (await area.get([KEY])) || {};
      const merged = CO.schema.validateWidgetData(got[KEY] || {}).value;
      for (const id of ids) {
        if (isPlainObject(all[id])) merged[id] = all[id];
        else delete merged[id];
      }
      all = merged;
      await area.set({ [KEY]: merged });
    }

    let pending = null;
    const writeSoon = CO.debounce(() => {
      pending = write().catch(() => {});
      return pending;
    }, delay, timers);

    function set(id, value) {
      if (typeof id !== "string" || !CO.schema.ID_RE.test(id) || !isPlainObject(value)) return false;
      let text;
      try {
        text = JSON.stringify(value);
      } catch (_) {
        return false;
      }
      if (text.length >= LIMIT) return false;
      if (!(id in all) && Object.keys(all).length >= CO.schema.MAX_WIDGETS) return false;
      all[id] = JSON.parse(text);
      dirty.add(id);
      writeSoon();
      return true;
    }

    function remove(id) {
      if (typeof id !== "string") return;
      delete all[id];
      dirty.add(id);
      writeSoon();
    }

    async function flush() {
      writeSoon.flush();
      if (pending) await pending;
    }

    // Called with the new stored value when another tab writes.
    function applyExternal(value) {
      const next = CO.schema.validateWidgetData(value || {}).value;
      for (const id of dirty) {
        if (isPlainObject(all[id])) next[id] = all[id];
        else delete next[id];
      }
      const changed = new Set([...Object.keys(all), ...Object.keys(next)]
        .filter((id) => JSON.stringify(all[id]) !== JSON.stringify(next[id])));
      all = next;
      if (changed.size) for (const fn of listeners) fn(changed);
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    return { load, get, set, remove, flush, applyExternal, subscribe };
  }

  W.createDataStore = createDataStore;
})();
