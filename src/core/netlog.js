/*
 * netlog.js: the Network log. Easel promises that nothing leaves the device
 * without the student seeing it, so every outside request is written here
 * first. Only the bare host and a short purpose are kept: a full address
 * could hold a name or a search, which a log must never store.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MAX_ENTRIES = 100;
  const MAX_HOST = 100;
  const MAX_PURPOSE = 60;
  const CONTROL = /[\u0000-\u001f\u007f]/g;

  function cleanHost(input) {
    let s = String(input || "").trim().toLowerCase();
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    s = s.split(/[/?#\\]/)[0];
    if (s.includes("@")) s = s.slice(s.lastIndexOf("@") + 1);
    s = s.startsWith("[") ? s.slice(0, s.indexOf("]") + 1) : s.split(":")[0];
    s = s.replace(/[^a-z0-9.\-[\]:]/g, "");
    return s.slice(0, MAX_HOST) || "unknown";
  }

  function cleanPurpose(input) {
    return String(input || "").replace(CONTROL, "").trim().slice(0, MAX_PURPOSE);
  }

  function validEntry(e) {
    return e !== null && typeof e === "object" && typeof e.t === "number" && typeof e.host === "string" && typeof e.purpose === "string";
  }

  function createLog(area, opts = {}) {
    const now = opts.now || (() => Date.now());
    const KEY = (CO.KEYS && CO.KEYS.networkLog) || "networkLog";
    // Writes run one at a time, so two requests close together both land.
    let chain = Promise.resolve();

    async function list() {
      const got = (await area.get([KEY])) || {};
      const raw = got[KEY];
      if (!Array.isArray(raw)) return [];
      return raw.filter(validEntry).slice(0, MAX_ENTRIES).map((e) => ({ t: e.t, host: e.host, purpose: e.purpose }));
    }

    function add({ host, purpose } = {}) {
      const entry = { t: now(), host: cleanHost(host), purpose: cleanPurpose(purpose) };
      const next = chain.then(async () => {
        const entries = await list();
        entries.unshift(entry);
        await area.set({ [KEY]: entries.slice(0, MAX_ENTRIES) });
      });
      chain = next.catch(() => {});
      return next;
    }

    function clear() {
      const next = chain.then(() => area.set({ [KEY]: [] }));
      chain = next.catch(() => {});
      return next;
    }

    return { add, list, clear };
  }

  CO.netlog = { MAX_ENTRIES, cleanHost, cleanPurpose, createLog };
})();
