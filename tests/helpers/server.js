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

const FIXTURES = path.join(__dirname, "..", "fixtures");
const API = path.join(FIXTURES, "api");
const SPLIT = "<!-- split -->";
const LOGIN_PAGE = "<!doctype html><html><head><title>Log In to Canvas</title></head><body><form>Log in</form></body></html>";

function defaultState() {
  return { coursePages: 1, rateLimitNext: 0, loginPage: false, hideGrades: false, delayMs: 0 };
}

// Planner fixtures hold "@day:N@HH:MM" and "@today" so due dates stay
// relative to the moment the test runs, in local time like the widget.
function resolveDates(text) {
  return text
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

function readJson(name) {
  return JSON.parse(resolveDates(fs.readFileSync(path.join(API, name), "utf8")));
}

function apiAnswer(url, state, origin) {
  if (url.pathname === "/api/v1/courses") {
    let courses = readJson("courses.json");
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
  if (url.pathname === "/api/v1/users/self/colors") return { body: readJson("colors.json"), headers: {} };
  if (url.pathname === "/api/v1/planner/items") return { body: readJson("planner.json"), headers: {} };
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
    // ?fixture=name serves another page at any path, so a route such as
    // the dashboard can be tested with different markup.
    const named = url.searchParams.get("fixture");
    let file = url.pathname === "/notcanvas" ? "notCanvas.html" : "canvasLike.html";
    if (named && /^[A-Za-z]{1,40}$/.test(named) && fs.existsSync(path.join(FIXTURES, named + ".html"))) file = named + ".html";
    const html = fs.readFileSync(path.join(FIXTURES, file), "utf8");
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
    // A page that blocks data and blob images, like the strictest schools.
    if (file === "strictCsp.html") headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self'";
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

function testControl(req, res, url, ctl) {
  if (url.pathname === "/__test/log") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ requests: ctl.log, maxInFlight: ctl.maxInFlight }));
    return;
  }
  if (url.pathname === "/__test/state" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      ctl.state = { ...defaultState(), ...(body ? JSON.parse(body) : {}) };
      ctl.log = [];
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
  if (state.rateLimitNext > 0) {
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
  const ctl = { state: defaultState(), log: [], inFlight: 0, maxInFlight: 0 };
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
