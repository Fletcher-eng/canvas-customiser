/*
 * safeMode.js: one flag that switches Easel off on every page, so a student
 * can always get plain Canvas back, even if a theme makes a page unreadable.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  function parseParam(search) {
    if (typeof search !== "string") return null;
    const m = /(?:^|[?&])easel_safe=([^&#]*)/.exec(search);
    if (!m) return null;
    if (m[1] === "1") return true;
    if (m[1] === "0") return false;
    return null;
  }

  // Unreadable storage counts as off: the page then behaves as normal, which
  // is what the student sees anyway when the extension is broken.
  async function get(area) {
    try {
      const got = await area.get([CO.KEYS.safeMode]);
      return Boolean(got && got[CO.KEYS.safeMode] === true);
    } catch (_) {
      return false;
    }
  }

  async function set(area, on) {
    await area.set({ [CO.KEYS.safeMode]: on === true });
  }

  CO.safeMode = { parseParam, get, set };
})();
