/*
 * feedData.js: calendar feed events for widgets. Widgets only read what the
 * service worker already saved and ask it to refresh; a Canvas page never
 * downloads a feed and never sees a feed link.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.feedData) return;

  const REFRESH_MS = 30 * 60000;

  function isObj(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function cleanEvent(e) {
    if (!isObj(e) || typeof e.start !== "number" || !Number.isFinite(e.start)) return null;
    return {
      uid: typeof e.uid === "string" ? e.uid.slice(0, 200) : "",
      title: typeof e.title === "string" ? e.title.slice(0, 200) : "Untitled event",
      start: e.start,
      end: typeof e.end === "number" && Number.isFinite(e.end) ? e.end : null,
      allDay: e.allDay === true,
      location: typeof e.location === "string" ? e.location.slice(0, 200) : null,
    };
  }

  // Enabled feeds with their saved events, each event tagged with its feed.
  async function load() {
    const ext = CO.ext;
    const got = (await ext.storage.local.get([CO.KEYS.settings, CO.KEYS.feedEvents])) || {};
    const settings = CO.schema.read(got[CO.KEYS.settings]);
    const stored = isObj(got[CO.KEYS.feedEvents]) ? got[CO.KEYS.feedEvents] : {};
    const feeds = settings.feeds.filter((f) => f.enabled);
    const events = [];
    feeds.forEach((f, index) => {
      const entry = isObj(stored[f.id]) ? stored[f.id] : null;
      for (const raw of entry && Array.isArray(entry.events) ? entry.events : []) {
        const e = cleanEvent(raw);
        if (e) events.push({ ...e, feedId: f.id, feedName: f.name, feedIndex: index });
      }
    });
    return { feeds, events };
  }

  // A plain refresh, which the service worker skips while its copy is
  // under 30 minutes old, so asking often costs nothing.
  async function refreshAll() {
    const { feeds } = await load();
    for (const f of feeds) {
      try {
        await CO.ext.runtime.sendMessage({ type: "feeds:refresh", id: f.id });
      } catch (_) {
        // The worker may be restarting; the next tick tries again.
      }
    }
  }

  function subscribe(fn) {
    const onChange = CO.guard((changes, areaName) => {
      if (areaName === "local" && (changes[CO.KEYS.feedEvents] || changes[CO.KEYS.settings])) fn();
    }, "feed events");
    CO.ext.storage.onChanged.addListener(onChange);
    return () => CO.ext.storage.onChanged.removeListener(onChange);
  }

  // Refreshes now and every 30 minutes while the tab is visible.
  function keepFresh(doc) {
    refreshAll().catch(() => {});
    return W.ticker(doc, REFRESH_MS, () => refreshAll());
  }

  // What a widget needs in one call: the events now, again after every
  // change, kept fresh while the tab is visible. Returns one stop function.
  function follow(doc, fn) {
    const run = () => load().then(fn, () => fn({ feeds: [], events: [] }));
    const off = subscribe(run);
    const fresh = keepFresh(doc);
    run();
    return () => {
      off();
      fresh();
    };
  }

  W.feedData = { load, refreshAll, subscribe, keepFresh, follow, REFRESH_MS };
})();
