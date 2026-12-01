/*
 * popup.js: the toolbar popup. It only talks to storage, so it still works
 * when a theme has made a Canvas page hard to read.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const area = ext.storage.local;

  const FEATURE_NAMES = {
    theme: "Colours",
    shell: "Page frame",
    gradesPage: "Grades page",
    dashboardTabs: "New dashboard tabs",
  };
  const STATE_TEXT = {
    ok: "OK",
    unsupported: "Not working here",
    notApplicable: "Not used on this page",
  };

  const safeBox = document.getElementById("safeMode");
  const list = document.getElementById("health");

  async function showSafe() {
    safeBox.checked = await CO.safeMode.get(area);
  }

  safeBox.addEventListener("change", () => {
    CO.safeMode.set(area, safeBox.checked).catch(() => showSafe());
  });

  document.getElementById("openSettings").addEventListener("click", () => {
    ext.runtime.openOptionsPage();
  });

  function renderHealth(health) {
    list.replaceChildren();
    if (!health || typeof health !== "object" || !health.features) {
      const li = document.createElement("li");
      li.textContent = "Nothing checked yet";
      list.append(li);
      return;
    }
    for (const [id, f] of Object.entries(health.features)) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = (FEATURE_NAMES[id] || id) + ": ";
      const state = document.createElement("span");
      state.className = "state";
      state.textContent = STATE_TEXT[f.state] || String(f.state);
      li.append(name, state);
      if (f.state === "unsupported" && Array.isArray(f.missing) && f.missing.length) {
        const why = document.createElement("div");
        why.className = "help";
        why.textContent = "Could not find: " + f.missing.join(", ");
        li.append(why);
      }
      list.append(li);
    }
  }

  async function showHealth() {
    const got = await area.get([CO.KEYS.health]);
    renderHealth(got[CO.KEYS.health]);
  }

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.safeMode]) safeBox.checked = changes[CO.KEYS.safeMode].newValue === true;
    if (changes[CO.KEYS.health]) renderHealth(changes[CO.KEYS.health].newValue);
  });

  showSafe();
  showHealth().catch(() => renderHealth(null));
})();
