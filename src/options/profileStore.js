/*
 * profileStore.js: listing, saving and switching profiles, for the
 * settings page and the popup. Profiles live in their own storage key and
 * travel in a settings export, checked like settings on the way in.
 */
(function () {
  const CO = globalThis.CO;
  const P = CO.profiles;
  const MAX = 12;
  const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

  function diff(settings, snap) {
    const next = P.apply(settings, snap);
    return P.sections().filter((k) => JSON.stringify(next[k]) !== JSON.stringify(settings[k]));
  }

  function cleanName(name) {
    return typeof name === "string" ? name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40) : "";
  }

  // Only the sections a snapshot may hold are kept, each checked by the
  // settings rules.
  function checkSnapshot(raw) {
    const keys = P.sections().filter((k) => Object.prototype.hasOwnProperty.call(raw, k));
    const part = {};
    for (const k of keys) part[k] = raw[k];
    const v = CO.schema.validate(part);
    const out = {};
    for (const k of keys) out[k] = v.value[k];
    return { errors: v.errors, value: out };
  }

  function validateAll(raw) {
    const errors = [];
    const value = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errors: ["profiles"], value };
    for (const id of Object.keys(raw)) {
      if (BLOCKED.has(id)) continue;
      const p = raw[id];
      const name = p && cleanName(p.name);
      if (!CO.schema.PROFILE_ID_RE.test(id) || !p || typeof p !== "object" || !name || !p.settings || typeof p.settings !== "object" || Array.isArray(p.settings)) {
        errors.push("profiles." + id.slice(0, 24));
        continue;
      }
      if (Object.keys(value).length >= MAX) {
        errors.push("profiles");
        break;
      }
      const snap = checkSnapshot(p.settings);
      errors.push(...snap.errors.map((e) => "profiles." + id + "." + e));
      value[id] = { name, settings: snap.value };
    }
    return { ok: errors.length === 0, errors, value };
  }

  function newId() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = "";
    for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function createStore(area, getSettings, saveSettings) {
    const KEY = CO.KEYS.profiles;
    async function read() {
      const got = (await area.get([KEY])) || {};
      return validateAll(got[KEY] === undefined ? {} : got[KEY]).value;
    }
    async function write(all) {
      await area.set({ [KEY]: all });
    }
    async function list() {
      const all = await read();
      return Object.keys(all).map((id) => ({ id, name: all[id].name, settings: all[id].settings }));
    }
    async function need(id) {
      const all = await read();
      if (!Object.prototype.hasOwnProperty.call(all, id)) throw new Error("That profile no longer exists.");
      return all;
    }
    async function setActive(id) {
      const s = await getSettings();
      s.profile.activeId = id;
      await saveSettings(s);
    }
    async function save(name) {
      const all = await read();
      if (Object.keys(all).length >= MAX) throw new Error("You can keep up to " + MAX + " profiles. Delete one first.");
      let id = newId();
      while (all[id]) id = newId();
      all[id] = { name: cleanName(name) || "Profile", settings: P.snapshot(await getSettings()) };
      await write(all);
      await setActive(id);
      return id;
    }
    async function update(id) {
      const all = await need(id);
      all[id].settings = P.snapshot(await getSettings());
      await write(all);
      await setActive(id);
    }
    async function rename(id, name) {
      const all = await need(id);
      all[id].name = cleanName(name) || all[id].name;
      await write(all);
    }
    async function duplicate(id) {
      const all = await need(id);
      if (Object.keys(all).length >= MAX) throw new Error("You can keep up to " + MAX + " profiles. Delete one first.");
      let copy = newId();
      while (all[copy]) copy = newId();
      all[copy] = { name: (all[id].name + " copy").slice(0, 40), settings: JSON.parse(JSON.stringify(all[id].settings)) };
      await write(all);
      return copy;
    }
    // Deleting a profile also drops course links to it, so no course is
    // left pointing at nothing.
    async function remove(id) {
      const all = await read();
      delete all[id];
      await write(all);
      const s = await getSettings();
      if (s.profile.activeId === id) s.profile.activeId = null;
      for (const c of Object.keys(s.profile.courseMap)) if (s.profile.courseMap[c] === id) delete s.profile.courseMap[c];
      await saveSettings(s);
    }
    // Unsaved changes to the active profile are reported instead of lost,
    // unless the caller says to go ahead.
    async function switchTo(id, opts = {}) {
      const all = await need(id);
      const current = await getSettings();
      const active = current.profile.activeId;
      if (opts.force !== true && active && all[active] && active !== id) {
        const dirty = diff(current, all[active].settings);
        if (dirty.length) return { ok: false, dirty };
      }
      const next = P.apply(current, all[id].settings);
      next.profile.activeId = id;
      await saveSettings(next);
      return { ok: true };
    }
    return { list, save, update, rename, duplicate, remove, switchTo, read };
  }

  // Shared by the settings page and the popup, so both ask the same way.
  const NAMES = { enabled: "Easel on or off", theme: "Colours", appearance: "Dark mode", widgets: "Widgets", pet: "Pet",
    activeThemeId: "Theme", look: "Look", grades: "Grades", layout: "Layout", privacy: "Privacy", shortcuts: "Shortcuts", bookmarks: "Bookmarks" };
  const plainNames = (keys) => keys.map((k) => NAMES[k] || k).join(", ");

  Object.assign(P, { diff, validateAll, createStore, MAX, plainNames });
})();
