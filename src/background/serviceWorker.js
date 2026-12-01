/*
 * serviceWorker.js: background events. Chrome runs this as a service worker
 * and loads DEPS with importScripts; Firefox lists the same files in
 * background.scripts, so the build checks that both lists agree.
 */
const DEPS = ["core/ns.js", "core/colour.js", "core/tokens.js", "config/schema.js", "core/storage.js", "core/safeMode.js", "background/domains.js"];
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

  async function toggleSafeMode() {
    const area = ext.storage.local;
    const next = !(await CO.safeMode.get(area));
    await CO.safeMode.set(area, next);
    return next;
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
