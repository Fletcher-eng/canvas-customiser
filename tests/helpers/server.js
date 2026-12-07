"use strict";
// Local HTTP and HTTPS servers for the integration tests. The HTTPS one uses a
// throwaway self signed certificate, which Chromium accepts because the tests
// launch it with ignoreHTTPSErrors.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const { spawnSync } = require("node:child_process");
const { makeFont, FAMILY } = require("./mockFont.js");

const FIXTURES = path.join(__dirname, "..", "fixtures");
const API = path.join(FIXTURES, "api");
const SPLIT = "<!-- split -->";
const LOGIN_PAGE = "<!doctype html><html><head><title>Log In to Canvas</title></head><body><form>Log in</form></body></html>";

function defaultState() {
  return { coursePages: 1, rateLimitNext: 0, loginPage: false, hideGrades: false, delayMs: 0, fontMode: "ok", coursesFixture: "courses", feedMode: "ok", plannerFixture: "planner", nowMs: 0, userId: "1", colorsFail: false };
}

// Planner fixtures hold "@day:N@HH:MM" and "@today" so due dates stay
// relative to the moment the test runs, in local time like the widget.
function resolveDates(text, nowMs) {
  // "@min:N" is N minutes from the test's own fixed clock, so countdowns
  // can be checked exactly.
  const base = Number(nowMs) > 0 ? Number(nowMs) : Math.floor(Date.now() / 60000) * 60000;
  return text
    .replace(/@min:(-?\d+)/g, (_, m) => new Date(base + Number(m) * 60000).toISOString())
    .replace(/@day:(-?\d+)@(\d\d):(\d\d)/g, (_, d, h, m) => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(d), Number(h), Number(m)).toISOString();
    })
    .replace(/@today/g, () => {
      const now = new Date();
      const late = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 58);
      // Just after midnight the end of today is still ahead; just before it,
      // a minute from now may already be tomorrow, which only shifts a group.
      return (late > now ? late : new Date(now.getTime() + 60000)).toISOString();
    });
}

function readJson(name, nowMs) {
  return JSON.parse(resolveDates(fs.readFileSync(path.join(API, name), "utf8"), nowMs));
}

function apiAnswer(url, state, origin) {
  if (url.pathname === "/api/v1/courses") {
    const fixture = /^[A-Za-z]{1,40}$/.test(String(state.coursesFixture)) ? state.coursesFixture : "courses";
    let courses = readJson(fixture + ".json");
    if (state.hideGrades) courses = courses.map((c) => ({ ...c, hide_final_grades: true }));
    const pages = Math.max(1, Number(state.coursePages) || 1);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const size = Math.ceil(courses.length / pages);
    const body = courses.slice((page - 1) * size, page * size);
    const link = (n, rel) => "<" + origin + "/api/v1/courses?page=" + n + "&per_page=" + size + '>; rel="' + rel + '"';
    const parts = [link(page, "current"), link(1, "first"), link(pages, "last")];
    if (page < pages) parts.unshift(link(page + 1, "next"));
    return { body, headers: { Link: parts.join(",") } };
  }
  const groups = /^\/api\/v1\/courses\/(\d{1,20})\/assignment_groups$/.exec(url.pathname);
  if (groups) {
    const file = path.join(API, "groups" + groups[1] + ".json");
    return fs.existsSync(file) ? { body: readJson("groups" + groups[1] + ".json"), headers: {} } : null;
  }
  // Course search: the fixture list filtered by search_term, like Canvas.
  const search = /^\/api\/v1\/courses\/(\d{1,20})\/(assignments|pages)$/.exec(url.pathname);
  if (search) {
    const file = path.join(API, search[2] + search[1] + ".json");
    if (!fs.existsSync(file)) return { body: [], headers: {} };
    const term = (url.searchParams.get("search_term") || "").toLowerCase();
    const list = JSON.parse(fs.readFileSync(file, "utf8").replace(/@origin/g, origin));
    return { body: list.filter((x) => String(x.name || x.title).toLowerCase().includes(term)), headers: {} };
  }
  // Who is signed in; a test changes userId to play a second student.
  if (url.pathname === "/api/v1/users/self") return { body: { id: String(state.userId), name: "Student" }, headers: {} };
  // colorsFail plays a Canvas that cannot answer the course colours.
  if (url.pathname === "/api/v1/users/self/colors") return state.colorsFail ? null : { body: readJson("colors.json"), headers: {} };
  if (url.pathname === "/api/v1/planner/items") {
    const fixture = /^[A-Za-z]{1,40}$/.test(String(state.plannerFixture)) ? state.plannerFixture : "planner";
    return { body: readJson(fixture + ".json", state.nowMs), headers: {} };
  }
  return null;
}

function makeCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easelCert"));
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  const r = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
    "-keyout", key, "-out", cert], { encoding: "utf8" });
  if (r.error || r.status !== 0) return null;
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

function handler(delayMs, ctl) {
  return (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/__test/")) {
      testControl(req, res, url, ctl);
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      apiRequest(req, res, url, ctl);
      return;
    }
    if (url.pathname.endsWith(".ics")) {
      feedRequest(req, res, url, ctl);
      return;
    }
    if (url.pathname === "/css2" || url.pathname.startsWith("/fontfile/")) {
      fontRequest(req, res, url, ctl);
      return;
    }
    // ?fixture=name serves another page at any path, so a route such as
    // the dashboard can be tested with different markup.
    const named = url.searchParams.get("fixture");
    let file = url.pathname === "/notcanvas" ? "notCanvas.html" : "canvasLike.html";
    if (named && /^[A-Za-z]{1,40}$/.test(named) && fs.existsSync(path.join(FIXTURES, named + ".html"))) file = named + ".html";
    const html = fs.readFileSync(path.join(FIXTURES, file), "utf8");
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
    // A page that blocks data and blob images, like the strictest schools.
    if (file === "strictCsp.html") headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self'";
    // A page that allows no frames and nothing else. Chrome still lets the
    // Customise panel's extension frame through, and a test proves it.
    if (file === "frameBlocked.html") headers["Content-Security-Policy"] = "default-src 'none'; frame-src 'none'; style-src 'unsafe-inline'";
    res.writeHead(200, headers);
    if (!delayMs || !html.includes(SPLIT)) {
      res.end(html);
      return;
    }
    // Send the top half now and the rest later, so the browser has a chance
    // to paint a half loaded page, which is when a flash would show.
    const [first, rest] = html.split(SPLIT);
    res.write(first);
    setTimeout(() => res.end(rest), delayMs);
  };
}

// A stand in for Google Fonts: a stylesheet like theirs, with a Latin block
// pointing at the mock font and a Cyrillic block that must be ignored.
function fontRequest(req, res, url, ctl) {
  ctl.fontLog.push({ path: url.pathname, query: url.search });
  const origin = "http://" + req.headers.host;
  if (url.pathname.startsWith("/fontfile/")) {
    res.writeHead(200, { "Content-Type": "font/woff2", "Cache-Control": "no-store" });
    res.end(makeFont());
    return;
  }
  let css = "";
  if (ctl.state.fontMode === "ok") {
    css = "/* cyrillic */\n@font-face {\n  font-family: '" + FAMILY + "';\n  font-style: normal;\n  font-weight: 400;\n"
      + "  src: url(" + origin + "/fontfile/mock-cyr.woff2) format('woff2');\n  unicode-range: U+0400-045F, U+0490-0491;\n}\n"
      + "/* latin */\n@font-face {\n  font-family: '" + FAMILY + "';\n  font-style: normal;\n  font-weight: 400;\n"
      + "  src: url(" + origin + "/fontfile/mock-latin.woff2) format('woff2');\n  unicode-range: U+0000-00FF, U+0131, U+2000-206F;\n}\n";
  } else if (ctl.state.fontMode === "foreign") {
    css = "@font-face {\n  font-family: '" + FAMILY + "';\n  src: url(https://evil.example/x.woff2) format('woff2');\n}\n";
  }
  res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" });
  res.end(css);
}

// Feed fixtures hold "@utc:N@HHMM" (a UTC time on the local day N days
// from today, so it lands on the right local date), "@rel:M" (M minutes
// from now) and "@date:N".
function resolveIcs(text) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = (t) => t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate()) + "T" + pad(t.getUTCHours()) + pad(t.getUTCMinutes()) + "00Z";
  return text
    .replace(/@rel:(-?\d+)/g, (_, m) => stamp(new Date(Math.floor(Date.now() / 60000) * 60000 + Number(m) * 60000)))
    .replace(/@utc:(-?\d+)@(\d\d)(\d\d)/g, (_, d, h, m) => {
      const now = new Date();
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(d), Number(h), Number(m));
      return t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate()) + "T" + pad(t.getUTCHours()) + pad(t.getUTCMinutes()) + "00Z";
    })
    .replace(/@date:(-?\d+)/g, (_, d) => {
      const now = new Date();
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(d));
      return t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate());
    })
    .replace(/\r?\n/g, "\r\n");
}

// A stand in for a calendar host. The file is picked by the last part of
// the path, so a test link can carry a long secret looking path.
function feedRequest(req, res, url, ctl) {
  ctl.feedLog.push({ path: url.pathname, query: url.search, cookie: req.headers.cookie || "", host: req.headers.host || "" });
  const name = url.pathname.split("/").pop();
  if (ctl.state.feedMode === "html") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<!doctype html><html><body>Sign in</body></html>");
    return;
  }
  // Redirect stand ins: one to the same host, one to the other test host.
  if (name === "toSame.ics" || name === "toOther.ics") {
    const [hostName, port] = String(req.headers.host || "").split(":");
    const target = name === "toSame.ics" ? hostName : hostName === "feeds.myschool.test" ? "canvas.myschool.test" : "feeds.myschool.test";
    res.writeHead(302, { Location: "https://" + target + ":" + port + url.pathname.replace(/[^/]+$/, "feed.ics") });
    res.end();
    return;
  }
  const file = path.join(FIXTURES, name);
  if (!/^[A-Za-z]{1,40}\.ics$/.test(name) || !fs.existsSync(file)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" });
  res.end(resolveIcs(fs.readFileSync(file, "utf8")));
}

function testControl(req, res, url, ctl) {
  if (url.pathname === "/__test/log") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ requests: ctl.log, maxInFlight: ctl.maxInFlight, fontRequests: ctl.fontLog, feedRequests: ctl.feedLog }));
    return;
  }
  if (url.pathname === "/__test/state" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      ctl.state = { ...defaultState(), ...(body ? JSON.parse(body) : {}) };
      ctl.log = [];
      ctl.fontLog = [];
      ctl.feedLog = [];
      ctl.maxInFlight = 0;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });
    return;
  }
  res.writeHead(404);
  res.end();
}

function apiRequest(req, res, url, ctl) {
  const state = ctl.state;
  ctl.inFlight++;
  ctl.maxInFlight = Math.max(ctl.maxInFlight, ctl.inFlight);
  ctl.log.push({ method: req.method, path: url.pathname, query: url.search, accept: req.headers.accept || "", ts: Date.now() });
  const proto = req.socket.encrypted ? "https" : "http";
  const origin = proto + "://" + req.headers.host;
  const finish = (status, headers, body) => {
    setTimeout(() => {
      ctl.inFlight--;
      res.writeHead(status, { "Cache-Control": "no-store", "X-Rate-Limit-Remaining": "700.0", "X-Request-Cost": "0.1", ...headers });
      res.end(body);
    }, Number(state.delayMs) || 0);
  };
  // The "who is signed in" lookup is never the request a rate limit test
  // means to slow down.
  if (state.rateLimitNext > 0 && url.pathname !== "/api/v1/users/self") {
    state.rateLimitNext--;
    finish(403, { "Content-Type": "text/plain", "X-Rate-Limit-Remaining": "0" }, "403 Forbidden (Rate Limit Exceeded)");
    return;
  }
  if (state.loginPage) {
    finish(200, { "Content-Type": "text/html" }, LOGIN_PAGE);
    return;
  }
  const answer = req.method === "GET" ? apiAnswer(url, state, origin) : null;
  if (!answer) {
    finish(404, { "Content-Type": "application/json" }, '{"errors":[{"message":"not found"}]}');
    return;
  }
  finish(200, { "Content-Type": "application/json; charset=utf-8", ...answer.headers }, JSON.stringify(answer.body));
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

async function startServers({ delayMs = 0 } = {}) {
  // One control state for both servers, set by tests through /__test/state.
  const ctl = { state: defaultState(), log: [], fontLog: [], feedLog: [], inFlight: 0, maxInFlight: 0 };
  const httpServer = http.createServer(handler(delayMs, ctl));
  const httpPort = await listen(httpServer);
  let httpsServer = null;
  let httpsPort = null;
  const cert = makeCert();
  if (cert) {
    httpsServer = https.createServer(cert, handler(delayMs, ctl));
    httpsPort = await listen(httpsServer);
  } else {
    console.log("openssl is missing, so the HTTPS tests are skipped");
  }
  const base = "http://127.0.0.1:" + httpPort;
  return {
    httpPort,
    httpsPort,
    async setState(state = {}) {
      await fetch(base + "/__test/state", { method: "POST", body: JSON.stringify(state) });
    },
    async log() {
      return (await fetch(base + "/__test/log")).json();
    },
    close() {
      httpServer.closeAllConnections();
      httpServer.close();
      if (httpsServer) {
        httpsServer.closeAllConnections();
        httpsServer.close();
      }
    },
  };
}

module.exports = { startServers };
