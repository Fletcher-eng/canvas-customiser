/*
 * canvasApi.js: a small, polite reader for the Canvas REST API. It only ever
 * sends same origin GET requests to /api/v1/ paths, one at a time, with the
 * student's own session cookie, so it can never do more than the student can
 * already see, and never floods the school's rate limit.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  // The widgets and search modules both bring this file. One client means
  // one request queue for the whole page.
  if (CO.api) return;

  const PREFIX = "/api/v1/";
  const ACCEPT = "application/json+canvas-string-ids";
  const MAX_RATE_RETRIES = 3;
  const CACHE_PREFIX = "apiCache:";
  // Only these headers are kept in the cache, because the rest are never read.
  const KEPT_HEADERS = ["link", "x-rate-limit-remaining", "x-request-cost"];

  class ApiError extends Error {
    constructor(kind, status, message) {
      super(message || kind);
      this.name = "ApiError";
      this.kind = kind;
      this.status = status === undefined ? 0 : status;
    }
  }

  function headerBag(map) {
    return { get: (name) => (Object.prototype.hasOwnProperty.call(map, String(name).toLowerCase()) ? map[String(name).toLowerCase()] : null) };
  }

  function keepHeaders(h) {
    const out = {};
    for (const name of KEPT_HEADERS) {
      const v = h && typeof h.get === "function" ? h.get(name) : null;
      if (v !== null && v !== undefined) out[name] = String(v);
    }
    return out;
  }

  // Resolves the path against our origin and checks the result, so a "//"
  // path, a full URL or a ".." cannot point the request anywhere else.
  function buildUrl(origin, path, params) {
    if (typeof path !== "string" || !path.startsWith(PREFIX)) return null;
    let url;
    try {
      url = new URL(path, origin);
    } catch (_) {
      return null;
    }
    if (url.origin !== origin || !url.pathname.startsWith(PREFIX)) return null;
    for (const [key, value] of Object.entries(params || {})) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        const name = key.endsWith("[]") ? key : key + "[]";
        for (const v of value) url.searchParams.append(name, String(v));
      } else {
        url.searchParams.append(key, String(value));
      }
    }
    return url;
  }

  function nextLink(linkHeader, origin) {
    if (typeof linkHeader !== "string") return null;
    for (const part of linkHeader.split(",")) {
      const m = /<([^>]*)>\s*;\s*rel="?next"?/.exec(part);
      if (!m) continue;
      try {
        const u = new URL(m[1], origin);
        if (u.origin === origin && u.pathname.startsWith(PREFIX)) return u.pathname + u.search;
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  function withBag(r) {
    return { data: r.data, status: r.status, headers: headerBag(r.headers || {}) };
  }

  async function sha256(text) {
    const d = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function memoryCache() {
    const map = new Map();
    return {
      async get(key) { return map.get(key); },
      async set(key, value) { map.set(key, value); },
      async clear() { map.clear(); },
    };
  }

  function createClient(opts) {
    const fetchFn = opts.fetch;
    const sleep = opts.sleep;
    const now = opts.now;
    const random = opts.random || Math.random;
    const cache = opts.cache || memoryCache();
    const origin = opts.origin;
    const defaultTtl = opts.ttlMs === undefined ? 300000 : opts.ttlMs;
    const minGapMs = opts.minGapMs === undefined ? 50 : opts.minGapMs;
    const keys = new Set();
    // perUser keys the shared cache by who is signed in, so a second student
    // on the same browser never gets the first one's grades.
    const perUser = opts.perUser === true;
    const hash = opts.hash || sha256;
    let tag = perUser ? undefined : "";

    // Every request waits for the one before it: a chain, not a pool.
    let chain = Promise.resolve();
    let lastEnd = -Infinity;
    let extraGap = 0;

    async function cacheGet(key) {
      try {
        return await cache.get(key);
      } catch (_) {
        return undefined;
      }
    }
    async function cacheSet(key, value) {
      keys.add(key);
      try {
        await cache.set(key, value);
      } catch (_) {
        // A full or locked cache only costs a repeat request later.
      }
    }

    function noteBudget(h) {
      const remaining = parseFloat(h.get("x-rate-limit-remaining"));
      if (!Number.isFinite(remaining)) extraGap = 0;
      else if (remaining < 40) extraGap = 2000;
      else if (remaining < 150) extraGap = 500;
      else extraGap = 0;
      return remaining;
    }

    async function waitTurn() {
      const wait = lastEnd + minGapMs + extraGap - now();
      if (wait > 0) await sleep(wait);
    }

    async function fetchOnce(url) {
      await waitTurn();
      let response;
      try {
        response = await fetchFn(url.href, {
          method: "GET",
          credentials: "same-origin",
          headers: { Accept: ACCEPT },
        });
      } catch (err) {
        throw new ApiError("network", 0, String(err && err.message));
      } finally {
        lastEnd = now();
      }
      let text = "";
      try {
        text = await response.text();
      } catch (_) {
        throw new ApiError("network", response.status);
      }
      return { response, text };
    }

    async function request(url) {
      let rateTries = 0;
      let serverTries = 0;
      for (;;) {
        const { response, text } = await fetchOnce(url);
        const status = response.status;
        const remaining = noteBudget(response.headers);
        if (response.redirected || status === 401) throw new ApiError("auth", status);
        const limited = status === 429 || (status === 403 && (text.includes("Rate Limit Exceeded") || remaining === 0));
        if (limited) {
          if (rateTries >= MAX_RATE_RETRIES) throw new ApiError("rateLimit", status);
          let wait = Math.min(8000, 500 * 2 ** rateTries) + random() * 250;
          const after = parseFloat(response.headers.get("retry-after"));
          if (Number.isFinite(after) && after * 1000 > wait) wait = after * 1000;
          rateTries++;
          await sleep(wait);
          continue;
        }
        if (status >= 500) {
          if (serverTries >= 1) throw new ApiError("server", status);
          serverTries++;
          await sleep(1000);
          continue;
        }
        if (status < 200 || status >= 300) throw new ApiError("server", status);
        const body = text.replace(/^\s*while\(1\);/, "").trim();
        // Canvas answers an expired session with its login page and a 200.
        if (body.startsWith("<")) throw new ApiError("auth", status);
        let data = null;
        if (body !== "") {
          try {
            data = JSON.parse(body);
          } catch (_) {
            throw new ApiError("parse", status);
          }
        }
        return { data, status, headers: keepHeaders(response.headers) };
      }
    }

    async function dropAll() {
      try {
        await cache.clear();
      } catch (_) {
        // Entries left behind still expire by their TTL.
      }
    }

    // Asked once per page, never cached. Only a hash of the id is kept, so
    // the raw id never sits in a storage key. A changed user drops every
    // cached answer. null means "unknown user": no cache at all.
    async function userTag() {
      if (tag !== undefined) return tag;
      tag = null;
      const r = await request(buildUrl(origin, PREFIX + "users/self"));
      const id = r.data && r.data.id;
      if ((typeof id !== "string" && typeof id !== "number") || String(id) === "") return null;
      const t = (await hash(origin + "|" + id)).slice(0, 24) + ":";
      const mark = CACHE_PREFIX + "user:" + origin;
      if ((await cacheGet(mark)) !== t) {
        await dropAll();
        await cacheSet(mark, t);
      }
      tag = t;
      return t;
    }

    function get(path, params, o = {}) {
      const url = buildUrl(origin, path, params);
      if (!url) return Promise.reject(new ApiError("badRequest", 0, "Only same origin /api/v1/ paths are allowed"));
      const ttl = o.ttlMs === undefined ? defaultTtl : o.ttlMs;
      // The cache is checked inside the queue, so a second identical call
      // waiting behind the first one finds the fresh answer instead of
      // fetching again.
      const run = chain.then(async () => {
        let t = null;
        try {
          t = await userTag();
        } catch (err) {
          if (err.kind === "auth") {
            await dropAll();
            throw err;
          }
        }
        if (t === null) return withBag(await request(url));
        const key = CACHE_PREFIX + t + url.href;
        const hit = await cacheGet(key);
        if (hit && typeof hit === "object" && typeof hit.ts === "number" && now() - hit.ts <= ttl) return withBag(hit);
        let r;
        try {
          r = await request(url);
        } catch (err) {
          // Signed out: nothing cached may outlive the session.
          if (err.kind === "auth") await dropAll();
          throw err;
        }
        await cacheSet(key, { ts: now(), data: r.data, status: r.status, headers: r.headers });
        return withBag(r);
      });
      chain = run.catch(() => {});
      return run;
    }

    async function getAll(path, params, o = {}) {
      const maxPages = o.maxPages === undefined ? 5 : o.maxPages;
      const out = [];
      let r = await get(path, { ...(params || {}), per_page: 50 }, o);
      for (let page = 1; ; page++) {
        if (!Array.isArray(r.data)) throw new ApiError("parse", r.status, "Expected a list");
        out.push(...r.data);
        const next = nextLink(r.headers.get("link"), origin);
        if (!next || page >= maxPages) return out;
        r = await get(next, {}, o);
      }
    }

    async function clearCache() {
      if (typeof cache.clear === "function") {
        try {
          await cache.clear();
        } catch (_) {
          // Fall through to forgetting the keys this client wrote.
        }
      }
      for (const key of keys) {
        try {
          await cache.set(key, undefined);
        } catch (_) {
          // Nothing more to do; an entry left behind expires by its TTL.
        }
      }
      keys.clear();
    }

    return { get, getAll, clearCache };
  }

  // storage.session keeps course data in memory only and lets a reload or a
  // second tab reuse it, so the school's API is asked less often.
  function sessionCache() {
    const area = CO.ext && CO.ext.storage && CO.ext.storage.session;
    const fallback = memoryCache();
    if (!area) return fallback;
    let broken = false;
    return {
      async get(key) {
        if (broken) return fallback.get(key);
        try {
          const got = await area.get([key]);
          return got ? got[key] : undefined;
        } catch (_) {
          broken = true;
          return fallback.get(key);
        }
      },
      async set(key, value) {
        if (broken) return fallback.set(key, value);
        try {
          if (value === undefined) await area.remove([key]);
          else await area.set({ [key]: value });
        } catch (_) {
          broken = true;
          await fallback.set(key, value);
        }
        return undefined;
      },
      async clear() {
        await fallback.clear();
        if (broken) return;
        try {
          const all = (await area.get(null)) || {};
          const ours = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
          if (ours.length) await area.remove(ours);
        } catch (_) {
          broken = true;
        }
      },
    };
  }

  let singleton = null;
  function getClient() {
    if (!singleton) {
      singleton = createClient({
        fetch: (url, init) => globalThis.fetch(url, init),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: () => Date.now(),
        origin: location.origin,
        cache: sessionCache(),
        perUser: true,
      });
    }
    return singleton;
  }

  async function courses() {
    return getClient().getAll("/api/v1/courses", { enrollment_state: "active", include: ["total_scores", "term"] });
  }

  async function colours() {
    const r = await getClient().get("/api/v1/users/self/colors");
    const c = r.data && r.data.custom_colors;
    return c && typeof c === "object" && !Array.isArray(c) ? c : {};
  }

  async function planner({ startDate, endDate }) {
    return getClient().getAll("/api/v1/planner/items", { start_date: startDate, end_date: endDate });
  }

  // One course only, picked by the student, so grades are never pulled for
  // every course at once. The id must be digits so it cannot change the path.
  async function assignmentGroups(courseId) {
    const id = typeof courseId === "string" ? courseId : "";
    if (!/^\d{1,20}$/.test(id)) throw new ApiError("badRequest", 0, "A course id must be digits");
    return getClient().getAll("/api/v1/courses/" + id + "/assignment_groups", { include: ["assignments", "submission"] });
  }

  const SEARCH_TTL = 60000;
  // Search has its own client with a memory only cache, so the words a
  // student types never reach storage and vanish with the tab.
  let searchClient = null;
  function getSearchClient() {
    if (!searchClient) {
      searchClient = createClient({
        fetch: (url, init) => globalThis.fetch(url, init),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: () => Date.now(),
        origin: location.origin,
        cache: memoryCache(),
      });
    }
    return searchClient;
  }
  const SLUG = /^[A-Za-z0-9._~%-]{1,200}$/;

  function cut(text) {
    return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  }

  // Keeps the html_url path only when it is on this site and inside the
  // course; anything else is rebuilt from the digits we already checked.
  function assignmentPath(raw, courseId, origin) {
    const id = String(raw.id);
    const own = "/courses/" + courseId + "/assignments/" + id;
    if (typeof raw.html_url === "string") {
      try {
        const u = new URL(raw.html_url, origin);
        if (u.origin === origin && u.pathname.startsWith("/courses/" + courseId + "/") && !u.pathname.includes("\\")) return u.pathname;
      } catch (_) {
        // Falls back to the rebuilt path.
      }
    }
    return own;
  }

  // The search box's course results. Two small requests, one after the
  // other, for the course the student is looking at. Any API failure,
  // including a login page, just means no course results.
  async function searchCourse(courseId, term) {
    const id = typeof courseId === "string" ? courseId : "";
    const t = typeof term === "string" ? term.trim().slice(0, 100) : "";
    if (!/^\d{1,20}$/.test(id) || t.length < 2) return [];
    const client = getSearchClient();
    const origin = location.origin;
    const out = [];
    try {
      const a = await client.get("/api/v1/courses/" + id + "/assignments", { search_term: t, per_page: 10 }, { ttlMs: SEARCH_TTL });
      for (const x of Array.isArray(a.data) ? a.data.slice(0, 10) : []) {
        if (!x || !/^\d{1,20}$/.test(String(x.id)) || !cut(x.name)) continue;
        out.push({ kind: "assignment", title: cut(x.name), hint: "Assignment", path: assignmentPath(x, id, origin) });
      }
      const p = await client.get("/api/v1/courses/" + id + "/pages", { search_term: t, per_page: 10 }, { ttlMs: SEARCH_TTL });
      for (const x of Array.isArray(p.data) ? p.data.slice(0, 10) : []) {
        if (!x || typeof x.url !== "string" || !SLUG.test(x.url) || x.url.includes("..") || !cut(x.title)) continue;
        out.push({ kind: "page", title: cut(x.title), hint: "Page", path: "/courses/" + id + "/pages/" + x.url });
      }
    } catch (err) {
      if (err instanceof ApiError) return [];
      throw err;
    }
    return out;
  }

  CO.api = { ApiError, createClient, getClient, courses, colours, planner, assignmentGroups, searchCourse };
})();
