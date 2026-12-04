/*
 * feedsPanel.js: the Calendar feeds section of the settings page. The page
 * itself never downloads a feed; it stores the link as a secret and asks
 * the service worker to refresh. After saving, the link is cleared from
 * the box and is never read back into the page.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const area = ext.storage.local;
  const $ = (id) => document.getElementById(id);

  const nameInput = $("feedName");
  const urlInput = $("feedUrl");
  const statusEl = $("feedStatus");
  const listEl = $("feedList");

  let settings = CO.schema.defaults();
  let rows = [];

  function say(text) {
    statusEl.textContent = text;
  }

  function resultText(r) {
    if (!r || !r.ok) return (r && r.reason) || CO.feeds.REASONS.broken;
    const extra = r.truncated ? " Only the first ones are kept." : "";
    return r.count + (r.count === 1 ? " event found." : " events found.") + extra;
  }

  function send(message) {
    return Promise.resolve(ext.runtime.sendMessage(message)).catch(() => null);
  }

  async function readSecrets(key) {
    const got = (await area.get([key])) || {};
    const v = got[key];
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  }

  function when(t) {
    if (typeof t !== "number") return "Not loaded yet";
    try {
      return "Last refreshed " + new Date(t).toLocaleString();
    } catch (_) {
      return "Loaded";
    }
  }

  function render() {
    listEl.replaceChildren();
    if (!rows.length) {
      const li = document.createElement("li");
      li.className = "help";
      li.textContent = "No calendar feeds yet.";
      listEl.append(li);
      return;
    }
    for (const f of rows) {
      const li = document.createElement("li");
      li.className = "feed";
      li.dataset.id = f.id;
      const name = document.createElement("strong");
      name.textContent = f.name;
      const host = document.createElement("span");
      host.className = "help";
      host.textContent = " " + (f.host || "link missing") + ". " + when(f.lastOk);
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.setAttribute("role", "switch");
      box.checked = f.enabled;
      box.setAttribute("aria-label", "Show " + f.name);
      box.addEventListener("change", () => setEnabled(f.id, box.checked));
      label.append(box, document.createTextNode(" Show"));
      const refresh = document.createElement("button");
      refresh.type = "button";
      refresh.textContent = "Refresh now";
      refresh.setAttribute("aria-label", "Refresh " + f.name + " now");
      refresh.addEventListener("click", () => refreshFeed(f.id, f.name));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + f.name);
      remove.addEventListener("click", () => removeFeed(f.id, f.name));
      li.append(name, host, label, refresh, remove);
      listEl.append(li);
    }
  }

  async function reload() {
    const r = await send({ type: "feeds:list" });
    rows = r && r.ok && Array.isArray(r.feeds) ? r.feeds : [];
    render();
  }

  async function refreshFeed(id, name) {
    say("Refreshing " + name + ".");
    const r = await send({ type: "feeds:refresh", id, force: true });
    say(name + ": " + resultText(r));
    await reload();
    return r;
  }

  async function setEnabled(id, on) {
    try {
      const { settings: current } = await store.load();
      const hit = current.feeds.find((f) => f.id === id);
      if (hit) hit.enabled = on;
      await store.save(current);
      settings = current;
      await reload();
    } catch (err) {
      say(err.message);
    }
  }

  // Removes the secret, the events and the entry, then gives the host
  // permission back only if no other feed and no school domain uses it.
  async function forget(id) {
    const secrets = await readSecrets(CO.KEYS.feedSecrets);
    const gone = CO.feeds.parseFeedUrl(secrets[id]);
    delete secrets[id];
    const events = await readSecrets(CO.KEYS.feedEvents);
    delete events[id];
    const { settings: current } = await store.load();
    current.feeds = current.feeds.filter((f) => f.id !== id);
    // The secret goes first, so a failed second write can never leave a
    // link behind for a feed that no longer shows in the list.
    await area.set({ [CO.KEYS.feedSecrets]: secrets, [CO.KEYS.feedEvents]: events });
    await store.save(current);
    settings = current;
    if (gone.ok) {
      const feedHosts = [];
      for (const u of Object.values(secrets)) {
        const p = CO.feeds.parseFeedUrl(u);
        if (p.ok) feedHosts.push(p.host);
      }
      if (!CO.domains.hostStillNeeded(gone.host, { domains: current.domains, feedHosts })) {
        try {
          await ext.permissions.remove({ origins: [CO.feeds.originPattern(gone.host)] });
        } catch (_) {
          // A host the extension always has cannot be given back.
        }
      }
    }
  }

  async function removeFeed(id, name) {
    try {
      await forget(id);
      await reload();
      say(name + " was removed.");
    } catch (err) {
      say(err.message);
    }
  }

  // Everything before the permission request is synchronous, because the
  // prompt only opens while the click is still being handled.
  $("addFeed").addEventListener("click", async () => {
    const name = nameInput.value.trim().slice(0, 40);
    if (!name) {
      say("Give the feed a title first, like Biology class.");
      return;
    }
    const parsed = CO.feeds.parseFeedUrl(urlInput.value);
    if (!parsed.ok) {
      say(parsed.reason);
      return;
    }
    if (settings.feeds.length >= CO.schema.MAX_FEEDS) {
      say("You can add up to " + CO.schema.MAX_FEEDS + " feeds. Remove one first.");
      return;
    }
    let granted = false;
    try {
      granted = await ext.permissions.request({ origins: [CO.feeds.originPattern(parsed.host)] });
    } catch (_) {
      granted = false;
    }
    if (!granted) {
      say("No problem. Nothing was saved. Easel needs permission for " + parsed.host + " to read this calendar.");
      return;
    }
    const id = CO.wutil.newId();
    try {
      const secrets = await readSecrets(CO.KEYS.feedSecrets);
      secrets[id] = parsed.url;
      await area.set({ [CO.KEYS.feedSecrets]: secrets });
      const { settings: current } = await store.load();
      current.feeds.push({ id, name, enabled: true });
      await store.save(current);
      settings = current;
    } catch (err) {
      say(err.message);
      return;
    }
    say("Loading " + name + ".");
    const r = await send({ type: "feeds:refresh", id, force: true });
    if (!r || !r.ok) {
      // A first download that fails leaves nothing behind, so a wrong link
      // never sits in storage. The link stays in the box to be fixed.
      try {
        await forget(id);
      } catch (_) {
        // Shown below either way.
      }
      say(resultText(r) + " Nothing was saved.");
      await reload();
      return;
    }
    urlInput.value = "";
    nameInput.value = "";
    say(resultText(r));
    await reload();
  });

  // Every stored link goes, also one whose row a reset or an old import
  // already removed, so no secret can stay behind out of sight.
  async function deleteAll() {
    const ids = new Set([...Object.keys(await readSecrets(CO.KEYS.feedSecrets)), ...Object.keys(await readSecrets(CO.KEYS.feedEvents))]);
    for (const f of settings.feeds) ids.add(f.id);
    for (const id of ids) await forget(id);
    await reload();
    return ids.size;
  }

  $("deleteFeeds").addEventListener("click", async () => {
    if (!confirm("Delete every saved calendar link and its events? This cannot be undone.")) return;
    try {
      const n = await deleteAll();
      say(n ? "All calendar links were deleted." : "There were no calendar links to delete.");
    } catch (err) {
      say(err.message);
    }
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.settings]) {
      settings = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
    }
  });

  CO.feedsPanel = { reload, say, deleteAll };
  render();
  store.load().then((r) => {
    settings = r.settings;
    return reload();
  }).catch(() => {});
})();
