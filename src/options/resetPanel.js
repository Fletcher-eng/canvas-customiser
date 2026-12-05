/*
 * resetPanel.js: the Master reset. It needs the exact word RESET, offers a
 * backup first, clears every Easel key, and gives back optional
 * permissions, so Easel is left like a new install.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);
  const word = $("masterResetWord");
  const go = $("masterReset");
  const statusEl = $("masterStatus");

  const ready = () => word.value === "RESET";
  word.addEventListener("input", () => { go.disabled = !ready(); });

  // The backup is the normal settings export.
  $("masterBackup").addEventListener("click", () => $("exportSettings").click());

  // Hosts the manifest always has cannot be given back, so each is tried
  // on its own.
  async function giveBack() {
    const fixed = new Set(ext.runtime.getManifest().host_permissions || []);
    const all = (await ext.permissions.getAll()) || {};
    for (const origin of all.origins || []) {
      if (fixed.has(origin)) continue;
      try {
        await ext.permissions.remove({ origins: [origin] });
      } catch (_) {
        // Kept by the browser; nothing else to do.
      }
    }
    if ((all.permissions || []).includes("userScripts")) {
      try {
        await ext.permissions.remove({ permissions: ["userScripts"] });
      } catch (_) {
        // Same as above.
      }
    }
  }

  go.addEventListener("click", async () => {
    if (!ready()) {
      statusEl.textContent = "Type RESET in capital letters first.";
      return;
    }
    go.disabled = true;
    statusEl.textContent = "Resetting.";
    try {
      await store.masterReset();
      // Gallery favourites are kept by the settings page only, outside
      // CO.KEYS, so they are removed here too.
      await ext.storage.local.remove(CO.gallery.FAV_KEY);
      // Cached Canvas answers (course scores, assignment groups) live here.
      try {
        if (ext.storage.session) await ext.storage.session.clear();
      } catch (_) {
        // It empties when the browser closes anyway.
      }
      await giveBack();
      await Promise.resolve(ext.runtime.sendMessage({ type: "domains:sync" })).catch(() => {});
      await Promise.resolve(ext.runtime.sendMessage({ type: "userScripts:sync" })).catch(() => {});
      word.value = "";
      statusEl.textContent = "Everything was reset. Easel now works like a new install.";
    } catch (err) {
      statusEl.textContent = err.message;
      go.disabled = !ready();
    }
  });
})();
