/*
 * sources.js: turns courses, page links, bookmarks and actions into search
 * items. Every path is rebuilt here from parts we checked, so the dialog
 * can only ever navigate to this Canvas site or to a saved https bookmark.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  const S = (CO.search = CO.search || {});
  if (S.sources) return;

  const MAX_TITLE = 80;
  const DIGITS = /^\d{1,20}$/;

  function clean(text) {
    return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) : "";
  }

  // extra is settings.courses: the student's own name for a course wins,
  // then Canvas's nickname, then the course name.
  function fromCourses(courses, extra) {
    if (!Array.isArray(courses)) return [];
    const names = extra && typeof extra.names === "object" && extra.names ? extra.names : {};
    const out = [];
    for (const c of courses) {
      if (!c || typeof c !== "object") continue;
      const id = String(c.id);
      const title = (Object.prototype.hasOwnProperty.call(names, id) ? clean(names[id]).slice(0, 40) : "") || clean(c.friendly_name) || clean(c.name);
      if (!DIGITS.test(id) || !title) continue;
      out.push({ kind: "course", title, hint: clean(c.course_code), path: "/courses/" + id });
    }
    return out;
  }

  function fromLinks(anchors, origin, kind) {
    if (!Array.isArray(anchors)) return [];
    const out = [];
    const seen = new Set();
    for (const a of anchors) {
      if (!a || typeof a.href !== "string") continue;
      const href = a.href.trim();
      // A bare fragment is the page we are on; a back slash path is read
      // by browsers as another site.
      if (href === "" || href.startsWith("#") || href.includes("\\")) continue;
      let url;
      try {
        url = new URL(href, origin);
      } catch (_) {
        continue;
      }
      if (url.origin !== origin || (url.protocol !== "https:" && url.protocol !== "http:")) continue;
      const path = url.pathname + url.search;
      const title = clean(a.text);
      if (!title || seen.has(path)) continue;
      seen.add(path);
      out.push({ kind: kind === "nav" ? "nav" : "page", title, hint: kind === "nav" ? "Main menu" : "Course menu", path });
    }
    return out;
  }

  function fromBookmarks(bookmarks) {
    if (!Array.isArray(bookmarks)) return [];
    return bookmarks
      .filter((b) => b && CO.schema.validBookmarkUrl(b.url) && clean(b.title))
      .map((b) => ({ kind: "bookmark", title: clean(b.title), hint: "Quick link", path: b.url }));
  }

  function fromActions(settings, isMac) {
    const s = settings || CO.schema.defaults();
    const keys = s.shortcuts || {};
    const hint = (name) => (keys[name] ? CO.keys.format(CO.keys.parse(keys[name]), isMac) : "");
    const flip = (on, what) => "Turn " + what + (on ? " off" : " on");
    const dark = s.appearance && s.appearance.mode === "on";
    return [
      { kind: "action", title: flip(s.layout && s.layout.focusMode, "focus mode"), hint: hint("focus"), path: "action:focus" },
      { kind: "action", title: flip(s.privacy && s.privacy.enabled, "privacy mode"), hint: hint("privacy"), path: "action:privacy" },
      { kind: "action", title: flip(dark, "dark mode"), hint: "", path: "action:dark" },
      { kind: "action", title: "Edit widgets", hint: hint("edit"), path: "action:edit" },
      { kind: "action", title: "Open Easel settings", hint: "", path: "action:settings" },
    // A one word toggle would throw away a schedule, so it is only offered
    // when dark mode is simply on or off.
    ].filter((a) => a.path !== "action:dark" || !s.appearance || s.appearance.mode !== "schedule");
  }

  function courseIdFromPath(pathname) {
    const m = typeof pathname === "string" ? /^\/courses\/(\d{1,20})(?:\/|$)/.exec(pathname) : null;
    return m ? m[1] : null;
  }

  S.sources = { fromCourses, fromLinks, fromBookmarks, fromActions, courseIdFromPath, clean };
})();
