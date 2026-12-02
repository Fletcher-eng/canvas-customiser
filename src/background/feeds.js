/*
 * feeds.js: calendar feed downloads, done only here in the service worker.
 * A feed link is a secret (anyone holding a Google "secret address" can read
 * that calendar), so the link is read from feedSecrets only for the request
 * itself and never put in a reply, an error, the Network log or the console.
 * Requests send no cookies, follow no redirect to another host, stop after
 * 15 seconds and stop reading after 2 MB.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.feeds) return;

  const MAX_URL = 2000;
  const MAX_BYTES = 2 * 1024 * 1024;
  const TIMEOUT_MS = 15000;
  const FRESH_MS = 30 * 60000;
  const PAST_MS = 7 * 86400000;
  const AHEAD_MS = 60 * 86400000;
  const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa", ".intranet"];

  // Fixed sentences only: none of them may ever include the link.
  const REASONS = {
    notFeed: "That feed is not in your settings any more.",
    missing: "The link for this feed is missing. Remove the feed and add it again.",
    permission: "Easel does not have permission to read this calendar yet. Remove the feed and add it again to allow it.",
    redirect: "The calendar link sends Easel to another address, so nothing was loaded. Copy the link again from your calendar.",
    notFound: "The calendar was not found. The link may be old. Copy it again from your calendar.",
    refused: "The calendar site refused the request. The link may have been reset. Copy it again from your calendar.",
    server: "The calendar site had a problem. Try again later.",
    timeout: "The calendar took too long to answer. Try again later.",
    network: "The calendar could not be reached. Check your internet connection and try again.",
    tooBig: "That calendar is too big for Easel to read (over 2 MB).",
    notCalendar: "That link is not a calendar. Use the secret address in iCal format.",
    broken: "Something went wrong while reading the calendar. Try again later.",
  };

  class FeedError extends Error {
    constructor(code) {
      super(REASONS[code] || REASONS.broken);
      this.code = code;
    }
  }

  function isIp(host) {
    return host.startsWith("[") || /^[0-9.]+$/.test(host) || /^[0-9]+$/.test(host.split(".").pop());
  }

  function parseFeedUrl(text) {
    if (typeof text !== "string" || text.trim() === "") return { ok: false, reason: "Paste the calendar link first." };
    let s = text.trim();
    if (s.length > MAX_URL) return { ok: false, reason: "That link is too long to be a calendar link." };
    if (/^webcal:\/\//i.test(s)) s = "https://" + s.slice(9);
    let u;
    try {
      u = new URL(s);
    } catch (_) {
      return { ok: false, reason: "That does not look like a link. Copy the whole address, starting with https." };
    }
    if (u.protocol !== "https:") return { ok: false, reason: "The link must start with https or webcal." };
    if (u.username || u.password) return { ok: false, reason: "The link must not have a user name or password in it." };
    const host = u.hostname.toLowerCase();
    if (isIp(host)) return { ok: false, reason: "Links to a number address are not allowed. Use the calendar site's link." };
    if (!host.includes(".") || host === "localhost" || LOCAL_SUFFIXES.some((x) => host.endsWith(x))) {
      return { ok: false, reason: "Links to this computer or a home network are not allowed." };
    }
    if (u.href.length > MAX_URL) return { ok: false, reason: "That link is too long to be a calendar link." };
    return { ok: true, url: u.href, host };
  }

  function originPattern(host) {
    return "https://" + host + "/*";
  }

  async function readKey(area, key) {
    const got = (await area.get([key])) || {};
    const v = got[key];
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  }

  async function settingsFeeds(area) {
    const got = (await area.get([CO.KEYS.settings])) || {};
    const m = CO.schema.migrate(got[CO.KEYS.settings]);
    if (m.invalid || m.tooNew) return [];
    return CO.schema.validate(m.value).value.feeds;
  }

  async function readCapped(res, maxBytes) {
    const reader = res.body && typeof res.body.getReader === "function" ? res.body.getReader() : null;
    if (!reader) {
      const text = await res.text();
      if (text.length > maxBytes) throw new FeedError("tooBig");
      return text;
    }
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch (_) {
          // The stream is dropped either way.
        }
        throw new FeedError("tooBig");
      }
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return new TextDecoder("utf-8").decode(all);
  }

  async function download(url, host, d) {
    let target = url;
    for (let hop = 0; hop < 2; hop++) {
      // Logged first, so even a request that fails is on the list.
      await d.log.add({ host, purpose: "calendar feed" });
      const ctl = new AbortController();
      const timer = d.setTimeout(() => ctl.abort(), d.timeoutMs);
      let res;
      try {
        res = await d.fetch(target, {
          method: "GET", credentials: "omit", redirect: "manual", cache: "no-store", referrerPolicy: "no-referrer", signal: ctl.signal,
        });
        if (res.type === "opaqueredirect" || res.status === 0) throw new FeedError("redirect");
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers && typeof res.headers.get === "function" ? res.headers.get("location") : null;
          let next = null;
          try {
            next = loc ? new URL(loc, target) : null;
          } catch (_) {
            next = null;
          }
          if (!next || hop > 0 || next.protocol !== "https:" || next.hostname.toLowerCase() !== host || next.username || next.password) {
            throw new FeedError("redirect");
          }
          target = next.href;
          continue;
        }
        if (res.status === 404 || res.status === 410) throw new FeedError("notFound");
        if (res.status === 401 || res.status === 403) throw new FeedError("refused");
        if (res.status < 200 || res.status >= 300) throw new FeedError("server");
        return await readCapped(res, d.maxBytes);
      } catch (err) {
        if (err instanceof FeedError) throw err;
        if (ctl.signal.aborted || (err && err.name === "AbortError")) throw new FeedError("timeout");
        throw new FeedError("network");
      } finally {
        d.clearTimeout(timer);
      }
    }
    throw new FeedError("redirect");
  }

  // One refresh at a time, so the agenda and the settings page asking at
  // once share one download instead of racing.
  let chain = Promise.resolve();

  function refresh(ext, id, deps) {
    const run = chain.then(() => refreshNow(ext, id, deps || {}));
    chain = run.catch(() => {});
    return run;
  }

  async function refreshNow(ext, id, deps) {
    const area = ext.storage.local;
    const d = {
      fetch: deps.fetch || ((u, i) => globalThis.fetch(u, i)),
      now: deps.now || (() => Date.now()),
      log: deps.log || CO.netlog.createLog(area),
      setTimeout: deps.setTimeout || ((fn, ms) => setTimeout(fn, ms)),
      clearTimeout: deps.clearTimeout || ((t) => clearTimeout(t)),
      timeoutMs: deps.timeoutMs || TIMEOUT_MS,
      maxBytes: deps.maxBytes || MAX_BYTES,
    };
    try {
      if (typeof id !== "string" || !CO.schema.FEED_ID_RE.test(id)) throw new FeedError("notFeed");
      const feeds = await settingsFeeds(area);
      if (!feeds.some((f) => f.id === id)) throw new FeedError("notFeed");
      const cache = (await readKey(area, CO.KEYS.feedEvents))[id];
      if (!deps.force && cache && typeof cache.t === "number" && d.now() - cache.t < FRESH_MS && d.now() >= cache.t) {
        return { ok: true, count: Array.isArray(cache.events) ? cache.events.length : 0, truncated: false, cached: true };
      }
      const secret = (await readKey(area, CO.KEYS.feedSecrets))[id];
      const parsed = parseFeedUrl(secret);
      if (!parsed.ok) throw new FeedError("missing");
      const granted = await ext.permissions.contains({ origins: [originPattern(parsed.host)] });
      if (!granted) throw new FeedError("permission");
      const text = await download(parsed.url, parsed.host, d);
      if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 4096))) throw new FeedError("notCalendar");
      const now = d.now();
      const result = CO.ics.parse(text, { fromMs: now - PAST_MS, toMs: now + AHEAD_MS, tzOffset: CO.ics.tzOffsetFromIntl });
      // Read again just before writing, so another feed's fresh events are kept.
      const all = await readKey(area, CO.KEYS.feedEvents);
      all[id] = { t: now, events: result.events };
      await area.set({ [CO.KEYS.feedEvents]: all });
      return { ok: true, count: result.events.length, truncated: result.truncated, cached: false };
    } catch (err) {
      const code = err instanceof FeedError ? err.code : "broken";
      return { ok: false, code, reason: REASONS[code] || REASONS.broken };
    }
  }

  async function list(ext) {
    const area = ext.storage.local;
    const feeds = await settingsFeeds(area);
    const secrets = await readKey(area, CO.KEYS.feedSecrets);
    const events = await readKey(area, CO.KEYS.feedEvents);
    return feeds.map((f) => {
      const p = parseFeedUrl(secrets[f.id]);
      const e = events[f.id];
      return { id: f.id, name: f.name, enabled: f.enabled, host: p.ok ? p.host : "", lastOk: e && typeof e.t === "number" ? e.t : null };
    });
  }

  CO.feeds = { parseFeedUrl, refresh, list, originPattern, REASONS, FRESH_MS, MAX_BYTES };
})();
