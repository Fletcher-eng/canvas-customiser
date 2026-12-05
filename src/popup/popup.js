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
    widgetBand: "Widgets above the dashboard",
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
    showPrivacyState();
  }

  // The blur is part of the theme sheet, so safe mode or the main switch
  // silently turn it off; the help line says so instead of a switch that lies.
  const privacyHelp = document.getElementById("privacyHelp");
  let lastSettings = null;
  function showPrivacyState() {
    const on = Boolean(lastSettings && lastSettings.privacy.enabled);
    let text = "Blurs names and grades for screenshots.";
    if (on && safeBox.checked) text = "Privacy mode is on but paused by safe mode, so nothing is blurred.";
    else if (on && lastSettings.enabled === false) text = "Privacy mode is on but paused because Easel is switched off, so nothing is blurred.";
    privacyHelp.textContent = text;
  }

  safeBox.addEventListener("change", () => {
    showPrivacyState();
    CO.safeMode.set(area, safeBox.checked).catch(() => showSafe());
  });

  const widgetsBox = document.getElementById("widgetsOn");
  const popupStatus = document.getElementById("popupStatus");
  const store = CO.getStore();

  const modeRadios = [...document.querySelectorAll('input[name="darkMode"]')];

  // Each switch is a getter and a setter on settings. They work from the
  // popup alone, so a page that looks broken can always be put right.
  const switches = [
    [document.getElementById("privacyOn"), (s) => s.privacy.enabled, (s, v) => { s.privacy.enabled = v; }],
    [document.getElementById("focusOn"), (s) => s.layout.focusMode, (s, v) => { s.layout.focusMode = v; }],
    [document.getElementById("compactOn"), (s) => s.layout.compact, (s, v) => { s.layout.compact = v; }],
  ];
  for (const [box, , write] of switches) {
    box.addEventListener("change", async () => {
      try {
        const { settings } = await store.load();
        write(settings, box.checked);
        await store.save(settings);
      } catch (err) {
        popupStatus.textContent = err.message;
        showWidgets().catch(() => {});
      }
    });
  }

  async function showWidgets() {
    const { settings } = await store.load();
    lastSettings = settings;
    showPrivacyState();
    widgetsBox.checked = settings.widgets.enabled;
    for (const [box, read] of switches) box.checked = read(settings);
    for (const r of modeRadios) r.checked = r.value === settings.appearance.mode;
  }

  for (const radio of modeRadios) {
    radio.addEventListener("change", async () => {
      if (!radio.checked) return;
      try {
        const { settings } = await store.load();
        settings.appearance.mode = radio.value;
        await store.save(settings);
      } catch (err) {
        popupStatus.textContent = err.message;
        showWidgets().catch(() => {});
      }
    });
  }

  widgetsBox.addEventListener("change", async () => {
    try {
      const { settings } = await store.load();
      settings.widgets.enabled = widgetsBox.checked;
      await store.save(settings);
    } catch (err) {
      popupStatus.textContent = err.message;
      showWidgets().catch(() => {});
    }
  });

  // The widgets module answers this message only on a Canvas tab where it
  // is running, so a failed send means the student is somewhere else.
  document.getElementById("editWidgets").addEventListener("click", async () => {
    popupStatus.textContent = "";
    try {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      const r = tab ? await ext.tabs.sendMessage(tab.id, { type: "widgets:edit" }) : null;
      if (!r || !r.ok) throw new Error("no widgets");
      window.close();
    } catch (_) {
      popupStatus.textContent = "Open your Canvas dashboard first";
    }
  });

  // Opens the settings drawer over the Canvas page in this tab. The service
  // worker checks the tab is a Canvas page Easel may change first.
  document.getElementById("customiseCanvas").addEventListener("click", async () => {
    popupStatus.textContent = "";
    try {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      const r = tab ? await ext.runtime.sendMessage({ type: "customise:open", tabId: tab.id }) : null;
      if (!r || !r.ok) throw new Error("not here");
      window.close();
    } catch (_) {
      popupStatus.textContent = "Open a Canvas page first";
    }
  });

  document.getElementById("openSettings").addEventListener("click", () => {
    ext.runtime.openOptionsPage();
  });
  // Quick setup is one short screen on the settings page.
  document.getElementById("setupEasel").addEventListener("click", async () => {
    try {
      await ext.tabs.create({ url: ext.runtime.getURL("options/options.html#setup") });
      window.close();
    } catch (_) {
      ext.runtime.openOptionsPage();
    }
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
    const got = await area.get([CO.KEYS.health, CO.KEYS.layoutCheck]);
    renderHealth(got[CO.KEYS.health]);
    renderLayout(got[CO.KEYS.layoutCheck]);
  }

  // The widgets' own layout check, in plain words.
  function renderLayout(layout) {
    document.getElementById("layoutState").textContent = CO.healthReport.layoutLine(layout);
  }

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.safeMode]) {
      safeBox.checked = changes[CO.KEYS.safeMode].newValue === true;
      showPrivacyState();
    }
    if (changes[CO.KEYS.health]) renderHealth(changes[CO.KEYS.health].newValue);
    if (changes[CO.KEYS.layoutCheck]) renderLayout(changes[CO.KEYS.layoutCheck].newValue);
    if (changes[CO.KEYS.settings]) showWidgets().catch(() => {});
  });

  showSafe();
  showWidgets().catch(() => {});
  showHealth().catch(() => renderHealth(null));
  // One click profile switching, with the same unsaved changes question
  // as the settings page.
  const profileSelect = document.getElementById("profileSelect");
  const profiles = CO.profiles.createStore(area, async () => (await store.load()).settings, (s) => store.save(s));
  async function showProfiles() {
    const [{ settings }, list] = await Promise.all([store.load(), profiles.list()]);
    profileSelect.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = list.length ? "No profile" : "No profiles saved";
    profileSelect.append(none);
    for (const p of list) {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      profileSelect.append(o);
    }
    profileSelect.value = list.some((p) => p.id === settings.profile.activeId) ? settings.profile.activeId : "";
    profileSelect.disabled = !list.length;
  }
  profileSelect.addEventListener("change", async () => {
    const id = profileSelect.value;
    if (!id) return showProfiles();
    try {
      let r = await profiles.switchTo(id);
      if (!r.ok && window.confirm("You changed " + CO.profiles.plainNames(r.dirty) + " since you last saved this profile. Switch anyway and lose those changes?")) {
        r = await profiles.switchTo(id, { force: true });
      }
      popupStatus.textContent = r.ok ? "Switched to " + profileSelect.selectedOptions[0].textContent + "." : "Nothing was changed.";
    } catch (err) {
      popupStatus.textContent = err.message;
    }
    return showProfiles();
  });
  showProfiles().catch(() => {});
  // The report is shown as well as copied, so it can still be copied by
  // hand where the clipboard is blocked.
  async function copyText(text, done) {
    const box = document.getElementById("healthReportText");
    box.value = text;
    box.hidden = false;
    document.getElementById("reportLabel").hidden = false;
    try {
      await navigator.clipboard.writeText(text);
      popupStatus.textContent = done;
    } catch (_) {
      box.select();
      popupStatus.textContent = "Select the report below and copy it.";
    }
  }
  document.getElementById("copyReport").addEventListener("click", async () => {
    const got = (await area.get([CO.KEYS.health, CO.KEYS.safeMode])) || {};
    await copyText(CO.healthReport.build({
      version: ext.runtime.getManifest().version, userAgent: navigator.userAgent, health: got[CO.KEYS.health], safe: got[CO.KEYS.safeMode] === true,
    }), "Health report copied.");
  });
  document.getElementById("copyLayout").addEventListener("click", async () => {
    const got = (await area.get([CO.KEYS.layoutCheck])) || {};
    await copyText(CO.healthReport.buildLayout({
      version: ext.runtime.getManifest().version, userAgent: navigator.userAgent, layout: got[CO.KEYS.layoutCheck],
    }), "Layout report copied.");
  });
})();
