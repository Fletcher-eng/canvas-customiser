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
const SPLIT = "<!-- split -->";

function makeCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "easelCert"));
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  const r = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
    "-keyout", key, "-out", cert], { encoding: "utf8" });
  if (r.error || r.status !== 0) return null;
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

function handler(delayMs) {
  return (req, res) => {
    const url = new URL(req.url, "http://x");
    const file = url.pathname === "/notcanvas" ? "notCanvas.html" : "canvasLike.html";
    const html = fs.readFileSync(path.join(FIXTURES, file), "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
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

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

async function startServers({ delayMs = 0 } = {}) {
  const httpServer = http.createServer(handler(delayMs));
  const httpPort = await listen(httpServer);
  let httpsServer = null;
  let httpsPort = null;
  const cert = makeCert();
  if (cert) {
    httpsServer = https.createServer(cert, handler(delayMs));
    httpsPort = await listen(httpsServer);
  } else {
    console.log("openssl is missing, so the HTTPS tests are skipped");
  }
  return {
    httpPort,
    httpsPort,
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
