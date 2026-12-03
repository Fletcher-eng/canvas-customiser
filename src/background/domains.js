/*
 * domains.js: keeps school domains, granted permissions and registered
 * content scripts in agreement. Settings say what the student wants, the
 * browser says what is allowed, and the plan below fixes any difference.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const EARLY = "coEarly:";
  const IDLE = "coIdle:";

  function originPattern(host) {
    return "https://" + host + "/*";
  }

  function hostsFromOrigins(origins) {
    const hosts = [];
    for (const o of origins || []) {
      const m = /^https:\/\/([^/*:]+)\/\*$/.exec(o);
      if (m && !hosts.includes(m[1])) hosts.push(m[1]);
    }
    return hosts;
  }

  function scriptIds(host) {
    return [EARLY + host, IDLE + host];
  }

  function hostOfId(id) {
    if (id.startsWith(EARLY)) return id.slice(EARLY.length);
    if (id.startsWith(IDLE)) return id.slice(IDLE.length);
    return null;
  }

  function planSync({ wanted, registeredIds, granted }) {
    const want = (wanted || []).filter((h) => !CO.schema.isDefaultHost(h));
    const ok = new Set(want.filter((h) => (granted || []).includes(h)));
    const ids = (registeredIds || []).filter((id) => hostOfId(id) !== null);
    const register = [];
    const unregister = [];
    for (const id of ids) {
      if (!ok.has(hostOfId(id))) unregister.push(id);
    }
    for (const host of ok) {
      const both = scriptIds(host);
      const have = both.filter((id) => ids.includes(id));
      if (have.length === both.length) continue;
      // A half registered host is cleared and registered again, because
      // registering an id that already exists throws.
      unregister.push(...have);
      register.push(host);
    }
    const drop = want.filter((h) => !ok.has(h));
    return { register, unregister, drop };
  }

  function scriptsFor(host, manifest) {
    const blocks = manifest.content_scripts || [];
    const early = blocks.find((b) => b.run_at === "document_start");
    const idle = blocks.find((b) => b.run_at === "document_idle");
    const [earlyId, idleId] = scriptIds(host);
    const out = [];
    for (const [id, block] of [[earlyId, early], [idleId, idle]]) {
      if (!block) continue;
      const s = { id, matches: [originPattern(host)] };
      if (block.exclude_matches) s.excludeMatches = block.exclude_matches.slice();
      if (block.css) s.css = block.css.slice();
      if (block.js) s.js = block.js.slice();
      s.runAt = block.run_at;
      s.persistAcrossSessions = true;
      out.push(s);
    }
    return out;
  }

  async function sync(ext, store) {
    const { settings } = await store.load();
    const perms = await ext.permissions.getAll();
    const granted = hostsFromOrigins(perms && perms.origins);
    const regs = await ext.scripting.getRegisteredContentScripts();
    const registeredIds = (regs || []).map((r) => r.id).filter((id) => hostOfId(id) !== null);
    const plan = planSync({ wanted: settings.domains, registeredIds, granted });

    if (plan.unregister.length) await ext.scripting.unregisterContentScripts({ ids: plan.unregister });
    if (plan.register.length) {
      const manifest = ext.runtime.getManifest();
      const list = [];
      for (const host of plan.register) list.push(...scriptsFor(host, manifest));
      try {
        await ext.scripting.registerContentScripts(list);
      } catch (err) {
        // Firefox may not know persistAcrossSessions. Every start syncs
        // again, so the scripts come back without it; other errors still fail.
        if (!/persistAcrossSessions/.test(String(err && err.message))) throw err;
        await ext.scripting.registerContentScripts(list.map(({ persistAcrossSessions, ...rest }) => rest));
      }
    }
    if (plan.drop.length) {
      const next = { ...settings, domains: settings.domains.filter((h) => !plan.drop.includes(h)) };
      await store.save(next);
    }
    return { registered: plan.register, unregistered: plan.unregister, dropped: plan.drop };
  }

  // Feeds and school domains share host permissions, so giving one back
  // for a removed feed could switch Easel off on the school's own site
  // (and the reverse). A permission goes back only when nothing else uses it.
  function hostStillNeeded(host, { domains, feedHosts } = {}) {
    if (typeof host !== "string" || host === "") return true;
    if (CO.schema.isDefaultHost(host)) return true;
    if (Array.isArray(domains) && domains.includes(host)) return true;
    return Array.isArray(feedHosts) && feedHosts.includes(host);
  }

  CO.domains = { originPattern, hostsFromOrigins, scriptIds, planSync, sync, hostStillNeeded };
})();
