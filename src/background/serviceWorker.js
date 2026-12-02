/*
 * serviceWorker.js: background events. Chrome runs this as a service worker
 * and loads DEPS with importScripts; Firefox lists the same files in
 * background.scripts, so the build checks that both lists agree.
 */
const DEPS = ["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "core/storage.js", "core/safeMode.js", "core/netlog.js", "core/ics.js", "background/domains.js", "background/lazy.js", "background/feeds.js"];
// importScripts resolves paths against this file, which lives in background/,
// so each path is made absolute from the extension root.
if (typeof importScripts === "function") importScripts(...DEPS.map((p) => "/" + p));

(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;

  // Syncs run one after another, so two events close together cannot both
  // try to register the same script id.
  let chain = Promise.resolve();
  function queueSync() {
    const next = chain.then(() => CO.domains.sync(ext, CO.getStore()));
    chain = next.catch((err) => {
      console.debug("[Easel] domain sync stopped:", err && err.message);
    });
    return next;
  }

  async function startUp() {
    await CO.getStore().load();
    await queueSync();
  }

  // Keyed by document so a second quick request for the same page does not
  // run the module files twice. The set is trimmed because a long lived
  // worker would otherwise keep every page ever seen.
  const injected = new Set();

  async function lazyLoad(message, sender) {
    const name = message.module;
    if (!sender.tab || typeof sender.tab.id !== "number" || sender.frameId !== 0) throw new Error("Only a top frame tab may ask");
    if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(CO.lazy.MODULES, name)) {
      throw new Error("Unknown module");
    }
    let hostname = "";
    try {
      hostname = new URL(sender.url).hostname;
    } catch (_) {
      throw new Error("Bad page address");
    }
    const { settings } = await CO.getStore().load();
    if (!CO.lazy.hostOk(hostname, settings, CO.testHosts)) throw new Error("Not a Canvas address");
    const key = name + ":" + (sender.documentId || sender.tab.id + ":" + sender.url);
    if (injected.has(key)) return;
    if (injected.size > 500) injected.clear();
    injected.add(key);
    try {
      await ext.scripting.executeScript({
        target: { tabId: sender.tab.id, frameIds: [0] },
        files: CO.lazy.MODULES[name],
        world: "ISOLATED",
      });
    } catch (err) {
      injected.delete(key);
      throw err;
    }
  }

  async function toggleSafeMode() {
    const area = ext.storage.local;
    const next = !(await CO.safeMode.get(area));
    await CO.safeMode.set(area, next);
    return next;
  }

  // Content scripts may only read storage.session after this. It runs on
  // every wake, because the access level does not outlive a browser restart.
  // Firefox and older Chrome lack the call, which only costs the cache.
  try {
    if (ext.storage.session && typeof ext.storage.session.setAccessLevel === "function") {
      Promise.resolve(ext.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" })).catch(() => {});
    }
  } catch (_) {
    // See above.
  }

  // Listeners are added at the top level, as service workers require, so
  // they exist when the worker wakes up for an event.
  ext.runtime.onInstalled.addListener(() => { startUp().catch(() => {}); });
  ext.runtime.onStartup.addListener(() => { startUp().catch(() => {}); });
  ext.permissions.onRemoved.addListener(() => { queueSync().catch(() => {}); });
  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[CO.KEYS.settings]) queueSync().catch(() => {});
  });

  ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!sender || sender.id !== ext.runtime.id || !message) return false;
    if (message.type === "domains:sync") {
      queueSync().then(
        (result) => sendResponse({ ok: true, result }),
        (err) => sendResponse({ ok: false, error: String(err && err.message) }),
      );
      return true;
    }
    if (message.type === "lazy:load") {
      lazyLoad(message, sender).then(
        () => sendResponse({ ok: true }),
        (err) => sendResponse({ ok: false, error: String(err && err.message) }),
      );
      return true;
    }
    // Feed replies carry counts, names and hosts only, never a link.
    if (message.type === "feeds:refresh") {
      CO.feeds.refresh(ext, message.id, { force: message.force === true }).then(
        (r) => sendResponse(r.ok ? { ok: true, count: r.count, truncated: r.truncated, cached: r.cached } : { ok: false, code: r.code, reason: r.reason }),
        () => sendResponse({ ok: false, code: "broken", reason: CO.feeds.REASONS.broken }),
      );
      return true;
    }
    if (message.type === "feeds:list") {
      CO.feeds.list(ext).then(
        (feeds) => sendResponse({ ok: true, feeds }),
        () => sendResponse({ ok: false, feeds: [] }),
      );
      return true;
    }
    // The search dialog's "Open Easel settings" action; content scripts
    // cannot open the options page themselves.
    if (message.type === "options:open") {
      Promise.resolve(ext.runtime.openOptionsPage()).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
      return true;
    }
    if (message.type === "safeMode:toggle") {
      toggleSafeMode().then(
        (on) => sendResponse({ ok: true, safeMode: on }),
        (err) => sendResponse({ ok: false, error: String(err && err.message) }),
      );
      return true;
    }
    return false;
  });

  if (ext.commands && ext.commands.onCommand) {
    ext.commands.onCommand.addListener((command) => {
      if (command === "toggle_safe_mode") toggleSafeMode().catch(() => {});
    });
  }
})();
