/*
 * gallery.js: the small rules behind the theme gallery's buttons, kept
 * apart from the page so they have Node tests: remix names, favourites and
 * the snapshot that lets Surprise me be undone. The themes themselves come
 * from galleryThemes.js, which ships in the extension; nothing is fetched
 * or shared with anyone.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  // Favourites are a short list of theme ids on this device only.
  const FAV_KEY = "galleryFavourites";
  const MAX_FAVS = 60;
  // The same shape as a theme id in settings.
  const FAV_RE = /^[A-Za-z0-9]{1,40}$/;

  // "Name remix", then "Name remix 2" and so on, never over the name limit,
  // so a second remix never looks like the first in My themes.
  function remixName(name, taken = []) {
    const max = CO.themeLib.MAX_NAME;
    const used = new Set(taken);
    for (let n = 1; n < 100; n++) {
      const tail = n === 1 ? " remix" : " remix " + n;
      const candidate = String(name).slice(0, max - tail.length).trim() + tail;
      if (!used.has(candidate)) return candidate;
    }
    return String(name).slice(0, max - 6).trim() + " remix";
  }

  function cleanFavourites(raw) {
    const out = [];
    for (const id of Array.isArray(raw) ? raw : []) {
      if (typeof id === "string" && FAV_RE.test(id) && !out.includes(id)) out.push(id);
      if (out.length >= MAX_FAVS) break;
    }
    return out;
  }

  async function readFavourites(area) {
    const got = (await area.get([FAV_KEY])) || {};
    return cleanFavourites(got[FAV_KEY]);
  }

  async function toggleFavourite(area, id) {
    const list = await readFavourites(area);
    const next = list.includes(id) ? list.filter((x) => x !== id) : cleanFavourites([...list, id]);
    await area.set({ [FAV_KEY]: next });
    return next;
  }

  // What Surprise me changes, so Undo can put exactly that back.
  function snapshot(settings) {
    const s = JSON.parse(JSON.stringify(settings));
    return { theme: s.theme, preset: s.appearance.preset, gradient: s.look.gradient, font: s.look.font, activeThemeId: s.activeThemeId };
  }

  function restore(settings, snap) {
    const out = JSON.parse(JSON.stringify(settings));
    out.theme = JSON.parse(JSON.stringify(snap.theme));
    out.appearance.preset = snap.preset;
    out.look.gradient = JSON.parse(JSON.stringify(snap.gradient));
    out.look.font = JSON.parse(JSON.stringify(snap.font));
    out.activeThemeId = snap.activeThemeId;
    return out;
  }

  CO.gallery = { FAV_KEY, MAX_FAVS, remixName, cleanFavourites, readFavourites, toggleFavourite, snapshot, restore };
})();
