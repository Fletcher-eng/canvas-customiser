/*
 * serviceWorker.js: background events. Chrome runs this as a service worker
 * and loads DEPS with importScripts. Firefox starts a background page
 * instead, so the Firefox build writes DEPS into background.scripts. The
 * Chrome manifest leaves that key out because Chrome warns about it.
 */
const DEPS = ["core/ns.js", "core/colour.js", "core/tokens.js", "core/gradient.js", "core/keys.js", "config/schema.js", "config/selectors.js", "core/route.js", "core/storage.js", "core/safeMode.js", "core/netlog.js", "core/ics.js", "background/domains.js", "background/lazy.js", "background/customise.js", "background/feeds.js", "background/userScripts.js"];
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

  // User script syncs queue the same way. Chrome clears every user script
  // when the extension updates, so install, update and startup all sync.
  let scriptChain = Promise.resolve();
  function queueScripts() {
    const next = scriptChain.then(() => CO.userScripts.sync(ext, {
      store: CO.getStore(), area: ext.storage.local, userAgent: globalThis.navigator ? navigator.userAgent : "",
    }));
    scriptChain = next.catch((err) => {
      console.debug("[Easel] user script sync stopped:", err && err.message);
    });
    return next;
  }

  async function startUp() {
    await CO.getStore().load();
    await queueSync();
    await queueScripts();
  }

  // Errors come from the user script world. Only Easel's own scripts may
  // report, and only plain strings are stored.
  function onScriptError(message, sender) {
    if (!sender || sender.id !== ext.runtime.id || !message || message.type !== "userScript:error") return false;
    if (typeof message.id !== "string" || typeof message.message !== "string") return false;
    CO.userScripts.recordError(ext.storage.local, message).catch(() => {});
    return false;
  }

  async function scriptStatus() {
    const availability = await CO.userScripts.availability(ext, globalThis.navigator ? navigator.userAgent : "");
    const got = (await ext.storage.local.get([CO.KEYS.userScriptsData])) || {};
    const list = CO.userScripts.validateScripts(got[CO.KEYS.userScriptsData] || []).value;
    let registered = 0;
    if (availability.state === "ready") {
      const regs = (await ext.userScripts.getScripts()) || [];
      registered = regs.filter((r) => String(r.id).startsWith(CO.userScripts.PREFIX)).length;
    }
    return { availability, counts: { scripts: list.length, enabled: list.filter((s) => s.enabled).length, registered } };
  }

  // Keyed by document so a second quick request for the same page does not
  // run the module files twice. The set is trimmed because a long lived
  // worker would otherwise keep every page ever seen.
  const injected = new Set();

  const scriptsRan = new Set();
  async function lazyLoad(message, sender) {
    const { settings } = await CO.getStore().load();
    // Custom scripts are asked for like a module, by a page whose gate is
    // open, and sent to that document only.
    if (message.module === "userScripts") {
      await CO.userScripts.runFor(ext, {
        sender, settings, area: ext.storage.local, userAgent: globalThis.navigator ? navigator.userAgent : "", done: scriptsRan, testHosts: CO.testHosts,
      });
      return;
    }
    await CO.lazy.inject(ext, { message, sender, settings, testHosts: CO.testHosts, injected });
  }

  // The Customise panel: nonces for its frame, the window fallback and the
  // popup's button (customise.js).
  const customise = CO.customiseBg.create(ext);
  async function customiseCall(message, sender) {
    const { settings } = await CO.getStore().load();
    const testHosts = CO.testHosts;
    if (message.type === "customise:mint") return customise.mint({ sender, settings, testHosts });
    if (message.type === "customise:claim") return customise.claim({ message, sender });
    if (message.type === "customise:window") return customise.openWindow({ sender, settings, testHosts });
    // Only Easel's own popup may open the panel in a tab it names.
    if (typeof sender.url !== "string" || !sender.url.startsWith(ext.runtime.getURL("popup/"))) throw new Error("Only the popup may ask");
    return customise.openInTab({ tabId: message.tabId, settings, testHosts });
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
  ext.permissions.onRemoved.addListener(() => {
    queueSync().catch(() => {});
    queueScripts().catch(() => {});
  });
  if (ext.permissions.onAdded) ext.permissions.onAdded.addListener(() => { queueScripts().catch(() => {}); });
  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.settings]) queueSync().catch(() => {});
    if (changes[CO.KEYS.settings] || changes[CO.KEYS.safeMode] || changes[CO.KEYS.userScriptsData]) queueScripts().catch(() => {});
  });
  // Chrome sends user script world messages here, not to onMessage.
  if (ext.runtime.onUserScriptMessage) ext.runtime.onUserScriptMessage.addListener(onScriptError);

  ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!sender || sender.id !== ext.runtime.id || !message) return false;
    if (message.type === "userScript:error") return onScriptError(message, sender);
    if (message.type === "userScripts:status") {
      scriptStatus().then(
        (r) => sendResponse({ ok: true, ...r }),
        (err) => sendResponse({ ok: false, error: String(err && err.message) }),
      );
      return true;
    }
    if (message.type === "userScripts:sync") {
      queueScripts().then(
        (result) => sendResponse({ ok: true, result }),
        (err) => sendResponse({ ok: false, error: String(err && err.message) }),
      );
      return true;
    }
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
    if (/^customise:(mint|claim|window|open)$/.test(message.type)) {
      customiseCall(message, sender).then(
        (r) => sendResponse(r),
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
