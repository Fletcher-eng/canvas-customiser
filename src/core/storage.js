/*
 * storage.js: the only code that writes settings. Everything goes through one
 * store so backups, validation and the "newer version" lock cannot be skipped.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // Room for 30 notes of 20000 characters each plus the settings.
  const MAX_IMPORT = 1000000;
  const EXPORT_VERSION = 2;
  const MAX_BACKUPS = 3;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  function hasBlockedKey(value, depth = 0) {
    if (depth > 20 || value === null || typeof value !== "object") return false;
    for (const key of Object.keys(value)) {
      if (BLOCKED.has(key) || hasBlockedKey(value[key], depth + 1)) return true;
    }
    return false;
  }

  // Profiles travel with a settings export; custom code never does. Until
  // CO.profiles is loaded only a plain, size capped object is accepted.
  function checkProfiles(raw) {
    if (CO.profiles && CO.profiles.validateAll) return CO.profiles.validateAll(raw);
    const ok = raw !== null && typeof raw === "object" && !Array.isArray(raw) && !hasBlockedKey(raw)
      && JSON.stringify(raw).length <= 200000;
    return ok ? { ok, errors: [], value: JSON.parse(JSON.stringify(raw)) } : { ok, errors: ["profiles"], value: {} };
  }

  function createSettingsStore(area, opts = {}) {
    const schema = opts.schema || CO.schema;
    const now = opts.now || (() => Date.now());
    const delay = opts.delay === undefined ? 300 : opts.delay;
    const timers = opts.timers || globalThis;
    const KEY = CO.KEYS.settings;
    let lastStatus = null;

    // async wrappers turn a synchronous throw from an invalidated extension
    // context into a rejected promise the caller can handle.
    async function readRaw(key) {
      const got = await area.get([key]);
      return got ? got[key] : undefined;
    }
    async function write(obj) {
      await area.set(obj);
    }

    async function pushBackup(schemaVersion, data) {
      if (data === undefined) return;
      const list = await readRaw(CO.KEYS.backups);
      const backups = Array.isArray(list) ? list : [];
      backups.unshift({ ts: now(), schemaVersion, data });
      await write({ [CO.KEYS.backups]: backups.slice(0, MAX_BACKUPS) });
    }

    function versionOf(raw) {
      return raw && typeof raw === "object" && Number.isInteger(raw.schemaVersion) ? raw.schemaVersion : 0;
    }

    async function load() {
      const raw = await readRaw(KEY);
      if (raw === undefined) {
        lastStatus = "defaulted";
        return { settings: schema.defaults(), status: "defaulted", errors: [] };
      }
      const m = schema.migrate(raw);
      if (m.invalid) {
        lastStatus = "invalid";
        return { settings: schema.defaults(), status: "invalid", errors: ["settings"] };
      }
      if (m.tooNew) {
        lastStatus = "tooNew";
        return { settings: schema.defaults(), status: "tooNew", errors: ["schemaVersion"] };
      }
      const v = schema.validate(m.value);
      if (m.changed) {
        await pushBackup(m.from, raw);
        await write({ [KEY]: v.value });
      }
      lastStatus = "ok";
      known = JSON.stringify(v.value);
      return { settings: v.value, status: "ok", errors: v.errors };
    }

    async function save(settings) {
      if (lastStatus === "tooNew") {
        throw new Error("Your saved settings come from a newer version of Easel. Import a settings file or reset everything first.");
      }
      const v = schema.validate(settings);
      if (!v.ok) throw new Error("These settings are not valid: " + v.errors.join(", "));
      await write({ [KEY]: v.value });
      known = JSON.stringify(v.value);
    }

    // A delayed save writes only what this page changed since it last read
    // or wrote settings, on top of what is stored now, so a change made in
    // another page meanwhile is kept.
    function patch(fresh, base, mine) {
      for (const k of Object.keys(mine)) {
        const a = base[k];
        const b = mine[k];
        const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
        if (obj(a) && obj(b) && obj(fresh[k])) patch(fresh[k], a, b);
        else if (JSON.stringify(a) !== JSON.stringify(b)) fresh[k] = b;
      }
      for (const k of Object.keys(base)) if (!Object.prototype.hasOwnProperty.call(mine, k)) delete fresh[k];
      return fresh;
    }
    async function saveMerged(mine) {
      const base = known ? JSON.parse(known) : null;
      if (!base) return save(mine);
      const { settings: fresh } = await load();
      return save(patch(fresh, base, mine));
    }

    let known = null;
    let waiting = [];
    const flushSoon = CO.debounce((settings) => {
      const batch = waiting;
      waiting = [];
      saveMerged(settings).then(
        () => batch.forEach((w) => w.resolve()),
        (err) => batch.forEach((w) => w.reject(err)),
      );
    }, delay, timers);

    function saveSoon(settings) {
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        flushSoon(settings);
      });
    }

    async function reset(path) {
      const raw = await readRaw(KEY);
      const { settings } = await load();
      const next = schema.resetPath(settings, path);
      await save(next);
      await pushBackup(versionOf(raw), raw);
      return schema.validate(next).value;
    }

    async function resetAll() {
      const raw = await readRaw(KEY);
      await pushBackup(versionOf(raw), raw);
      const next = schema.defaults();
      await write({ [KEY]: next });
      // Open Canvas tabs watch for this removal and drop their page mirror.
      if (typeof area.remove === "function") await area.remove(CO.KEYS.themeCache);
      lastStatus = "ok";
      return next;
    }

    // Every Easel key goes, then fresh settings, so the extension behaves
    // like a new install. The service worker sees the settings change and
    // unregisters domain scripts and user scripts itself.
    async function masterReset() {
      flushSoon.cancel();
      waiting.forEach((w) => w.resolve());
      waiting = [];
      await area.remove(Object.values(CO.KEYS));
      await write({ [KEY]: schema.defaults() });
      lastStatus = "ok";
    }

    async function exportJson() {
      const { settings } = await load();
      const storedData = await readRaw(CO.KEYS.widgetData);
      const widgetData = storedData === undefined ? {} : schema.validateWidgetData(storedData).value;
      // What if scores are grades the student typed, and grades never leave
      // the device in an export.
      // An allow list: data of widgets that no longer exist never leaves.
      const keep = new Set(settings.widgets.items.filter((i) => i.type !== "whatIf").map((i) => i.id));
      for (const id of Object.keys(widgetData)) if (!keep.has(id)) delete widgetData[id];
      const storedProfiles = await readRaw(CO.KEYS.profiles);
      const profiles = storedProfiles === undefined ? {} : checkProfiles(storedProfiles).value;
      return JSON.stringify({
        app: "easel",
        exportVersion: EXPORT_VERSION,
        schemaVersion: settings.schemaVersion,
        exportedAt: new Date(now()).toISOString(),
        settings,
        data: { widgetData, profiles },
      }, null, 2);
    }

    function fail(...errors) {
      return { ok: false, errors, changed: [] };
    }

    async function importJson(text) {
      if (typeof text !== "string") return fail("The file could not be read.");
      if (text.length > MAX_IMPORT) return fail("The file is too big to be an Easel settings file.");
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        return fail("The file is not an Easel settings file.");
      }
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return fail("The file is not an Easel settings file.");
      }
      if (hasBlockedKey(parsed)) return fail("The file has a key that is not allowed.");
      if (parsed.app !== "easel") return fail("The file is not an Easel settings file.");
      if (typeof parsed.exportVersion !== "number") return fail("The file is missing its export version.");
      if (parsed.exportVersion > EXPORT_VERSION) return fail("The file comes from a newer version of Easel.");
      if (parsed.exportVersion !== 1 && parsed.exportVersion !== 2) return fail("The file has an export version Easel does not know.");
      let widgetData;
      let profiles;
      if (Object.prototype.hasOwnProperty.call(parsed, "data")) {
        const data = parsed.data;
        if (data === null || typeof data !== "object" || Array.isArray(data)) return fail("The file has broken widget data.");
        if (Object.prototype.hasOwnProperty.call(data, "widgetData")) {
          const w = schema.validateWidgetData(data.widgetData);
          if (!w.ok) return fail(...w.errors.map((e) => "Not valid: " + e));
          widgetData = w.value;
        }
        if (Object.prototype.hasOwnProperty.call(data, "profiles")) {
          const pr = checkProfiles(data.profiles);
          if (!pr.ok) return fail(...pr.errors.map((e) => "Not valid: " + e));
          profiles = pr.value;
        }
      }
      const m = schema.migrate(parsed.settings);
      if (m.invalid) return fail("The file has no settings in it.");
      if (m.tooNew) return fail("The file comes from a newer version of Easel.");
      const v = schema.validate(m.value);
      if (!v.ok) return fail(...v.errors.map((e) => "Not valid: " + e));

      const raw = await readRaw(KEY);
      const before = schema.validate(schema.migrate(raw).value).value;
      // Custom scripts are only switched on by their own switch, which asks.
      v.value.custom.jsEnabled = before.custom.jsEnabled === true;
      await pushBackup(versionOf(raw), raw);
      // One write, so settings and notes can never be restored half way.
      const next = { [KEY]: v.value };
      if (widgetData !== undefined) next[CO.KEYS.widgetData] = widgetData;
      if (profiles !== undefined) next[CO.KEYS.profiles] = profiles;
      await write(next);
      lastStatus = "ok";
      const keys = new Set([...Object.keys(before), ...Object.keys(v.value)]);
      const changed = [...keys].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(v.value[k]));
      return { ok: true, errors: [], changed };
    }

    return { load, save, saveSoon, reset, resetAll, masterReset, exportJson, importJson };
  }

  let singleton = null;
  function getStore() {
    if (!singleton) singleton = createSettingsStore(CO.ext.storage.local);
    return singleton;
  }

  CO.createSettingsStore = createSettingsStore;
  CO.getStore = getStore;
})();
