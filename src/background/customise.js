/*
 * customise.js: the service worker side of the in page Customise panel.
 *
 * The panel shows the settings page inside a frame over Canvas, under the
 * one name Canvas may load (options/embed.html, a copy the build writes).
 * Any page on the listed hosts could try to load that name too, so it shows
 * nothing unless it holds a nonce this file minted for that very tab
 * moments ago, and each nonce works once. The table lives in storage.session, and a copy
 * of what was claimed stays in memory so two claims racing each other
 * cannot both win.
 *
 * Schools on their own domains cannot be listed in web_accessible_resources
 * (the list is fixed in the manifest), so for them the panel opens the
 * settings page in a small window instead, which needs no new permission.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const KEY = "customiseNonces";
  // Long enough for a slow page to load the frame, short enough that a
  // nonce seen later is worthless.
  const TTL_MS = 60000;
  const MAX_OPEN = 20;
  const NONCE_RE = /^[A-Za-z0-9_-]{32}$/;
  const PAGE = "options/options.html";
  // The same page under the one name Canvas may load (the build writes it).
  const PANEL = "options/embed.html";
  const WINDOW = { width: 460, height: 760 };

  function newNonce(random) {
    const bytes = new Uint8Array(24);
    random(bytes);
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_");
  }

  // The frame is only allowed where the manifest lists the settings page
  // as web accessible: instructure.com, and the local test host.
  function canFrame(hostname, testHosts) {
    return CO.schema.isDefaultHost(hostname) || (Array.isArray(testHosts) && testHosts.includes(hostname));
  }

  // The tab asking must be a top frame on a Canvas address Easel may run
  // on, and not a quiz page. Returns where the panel may show settings.
  function check(sender, settings, testHosts) {
    if (!sender || !sender.tab || typeof sender.tab.id !== "number" || sender.frameId !== 0) throw new Error("Only a top frame tab may ask");
    let url;
    try {
      url = new URL(sender.url);
    } catch (_) {
      throw new Error("Bad page address");
    }
    if (CO.route.detect(url.pathname, CO.selectors.routes).neverTouch) throw new Error("Never on a quiz page");
    if (!CO.lazy.hostOk(url.hostname, settings, testHosts)) throw new Error("Not a Canvas address");
    return url;
  }

  function live(table, now) {
    const out = {};
    if (!table || typeof table !== "object") return out;
    for (const [n, e] of Object.entries(table)) {
      if (NONCE_RE.test(n) && e && typeof e === "object" && typeof e.at === "number" && now - e.at < TTL_MS) out[n] = e;
    }
    return out;
  }

  function create(ext, opts = {}) {
    const area = opts.area || ext.storage.session;
    const now = opts.now || (() => Date.now());
    const random = opts.random || ((a) => globalThis.crypto.getRandomValues(a));
    const claimed = new Set();
    const base = ext.runtime.getURL(PAGE);
    const panelPage = ext.runtime.getURL(PANEL);
    // From the root address, because URL's origin for an extension scheme
    // is "null" in some engines.
    const origin = ext.runtime.getURL("").replace(/\/$/, "");

    async function mint({ sender, settings, testHosts }) {
      const url = check(sender, settings, testHosts);
      if (!canFrame(url.hostname, testHosts)) return { ok: true, mode: "window" };
      const nonce = newNonce(random);
      const got = (await area.get([KEY])) || {};
      const table = live(got[KEY], now());
      // Only the newest few, so a page asking in a loop cannot fill storage.
      // A claim may have spent a nonce while this read was in flight, so
      // nothing claimed is ever written back.
      const keep = Object.entries(table).filter(([n]) => !claimed.has(n)).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_OPEN - 1);
      const next = Object.fromEntries(keep);
      next[nonce] = { tabId: sender.tab.id, origin: url.origin, at: now() };
      await area.set({ [KEY]: next });
      return { ok: true, mode: "frame", url: panelPage + "?nonce=" + nonce, origin };
    }

    // Asked by the panel page in a frame. It must be our own page, in
    // the same tab the nonce was made for, and the nonce must be fresh and
    // unused. Whatever the answer, the nonce is spent.
    async function claim({ message, sender }) {
      const nonce = message && message.nonce;
      if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) return { ok: false };
      if (claimed.has(nonce)) return { ok: false };
      claimed.add(nonce);
      // Drop the oldest only: those are long past their 60 seconds anyway.
      if (claimed.size > 500) claimed.delete(claimed.values().next().value);
      const got = (await area.get([KEY])) || {};
      const table = live(got[KEY], now());
      const entry = table[nonce];
      delete table[nonce];
      await area.set({ [KEY]: table });
      if (!entry) return { ok: false };
      if (!sender || typeof sender.url !== "string" || sender.url.split(/[?#]/)[0] !== panelPage) return { ok: false };
      if (!sender.tab || sender.tab.id !== entry.tabId) return { ok: false };
      if (sender.frameId === 0) return { ok: false };
      // The frame must sit directly in the page the nonce was made for:
      // one ancestor, that page's origin. Firefox cannot say (null), so
      // there only the checks above apply.
      const anc = message.ancestors;
      if (anc !== null && (!Array.isArray(anc) || anc.length !== 1 || anc[0] !== entry.origin)) return { ok: false };
      return { ok: true, parentOrigin: entry.origin };
    }

    // The fallback: the settings page in a small window of its own, or a
    // tab where windows cannot be made (Firefox for Android has none).
    async function openWindow({ sender, settings, testHosts }) {
      check(sender, settings, testHosts);
      if (ext.windows && typeof ext.windows.create === "function") {
        await ext.windows.create({ url: base, type: "popup", width: WINDOW.width, height: WINDOW.height });
      } else {
        await ext.tabs.create({ url: base });
      }
      return { ok: true };
    }

    // The popup's "Customise Canvas": asks Easel's own page script in the
    // tab's top frame to open the panel. It loads the module the way every
    // lazy module loads, bound to that document, and a quiz page has no
    // Easel to answer, so nothing runs there even if the tab moved on.
    async function openInTab({ tabId }) {
      if (typeof tabId !== "number") throw new Error("No tab");
      let answer = null;
      try {
        answer = await ext.tabs.sendMessage(tabId, { type: "customise:open" }, { frameId: 0 });
      } catch (_) {
        answer = null;
      }
      if (!answer || answer.ok !== true) throw new Error("The panel cannot open on this page");
      return { ok: true };
    }

    return { mint, claim, openWindow, openInTab };
  }

  CO.customiseBg = { KEY, TTL_MS, NONCE_RE, PAGE, PANEL, WINDOW, newNonce, canFrame, create };
})();
