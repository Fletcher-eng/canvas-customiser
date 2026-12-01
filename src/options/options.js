/*
 * options.js: the settings page. Every write goes through the settings store,
 * so the same validation applies here as to imported files.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const area = ext.storage.local;
  const painted = CO.themes.paintedRoles(CO.selectors);

  const statusEl = document.getElementById("status");
  const rowsEl = document.getElementById("colourRows");
  const seedBox = document.getElementById("useBrandSeed");
  const domainInput = document.getElementById("domainInput");
  const domainList = document.getElementById("domainList");
  const safeBox = document.getElementById("safeMode");

  let settings = CO.schema.defaults();
  const pickers = {};
  const hexBoxes = {};

  function say(text) {
    statusEl.textContent = text;
  }

  function sixDigit(hex) {
    return hex.length === 9 ? hex.slice(0, 7) : hex;
  }

  function saveSoon() {
    store.saveSoon(settings).catch((err) => say(err.message));
  }

  function setColour(role, value) {
    settings.theme.colours[role] = value;
    saveSoon();
  }

  function buildRows() {
    for (const role of CO.tokens.ROLES) {
      const row = document.createElement("div");
      row.className = "row colourRow";

      const label = document.createElement("label");
      label.htmlFor = "pick_" + role;
      label.textContent = CO.tokens.LABELS[role];

      const picker = document.createElement("input");
      picker.type = "color";
      picker.id = "pick_" + role;
      picker.addEventListener("input", () => {
        hexBoxes[role].value = picker.value;
        setColour(role, picker.value);
      });

      const hexLabel = document.createElement("label");
      hexLabel.htmlFor = "hex_" + role;
      hexLabel.className = "visuallyHidden";
      hexLabel.textContent = CO.tokens.LABELS[role] + " as text";

      const hex = document.createElement("input");
      hex.type = "text";
      hex.id = "hex_" + role;
      hex.spellcheck = false;
      hex.autocomplete = "off";
      hex.placeholder = CO.tokens.DEFAULTS[role];
      hex.addEventListener("change", () => {
        if (hex.value.trim() === "") {
          setColour(role, null);
          return;
        }
        const c = CO.colour.normalise(hex.value);
        if (!c) {
          say("That colour was not understood. Try a code like #1a2b3c.");
          return;
        }
        hex.value = c;
        picker.value = sixDigit(c);
        setColour(role, c);
      });

      const reset = document.createElement("button");
      reset.type = "button";
      reset.textContent = "Reset";
      reset.setAttribute("aria-label", "Reset " + CO.tokens.LABELS[role]);
      reset.addEventListener("click", () => {
        store.reset("theme.colours." + role).then((next) => {
          settings = next;
          render();
          say(CO.tokens.LABELS[role] + " is back to normal.");
        }, (err) => say(err.message));
      });

      row.append(label, picker, hexLabel, hex, reset);
      if (!painted.includes(role)) {
        const note = document.createElement("span");
        note.className = "note";
        note.textContent = "Not painted yet";
        row.append(note);
      }
      pickers[role] = picker;
      hexBoxes[role] = hex;
      rowsEl.append(row);
    }
  }

  function render() {
    seedBox.checked = settings.theme.useBrandSeed;
    for (const role of CO.tokens.ROLES) {
      const value = settings.theme.colours[role];
      pickers[role].value = sixDigit(value || CO.tokens.DEFAULTS[role]);
      // Leave a box alone while someone is typing in it.
      if (document.activeElement !== hexBoxes[role]) hexBoxes[role].value = value || "";
    }
    domainList.replaceChildren();
    for (const host of settings.domains) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = host;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + host);
      remove.addEventListener("click", () => removeDomain(host));
      li.append(name, remove);
      domainList.append(li);
    }
  }

  seedBox.addEventListener("change", () => {
    settings.theme.useBrandSeed = seedBox.checked;
    saveSoon();
  });

  function syncDomains() {
    return ext.runtime.sendMessage({ type: "domains:sync" }).catch(() => undefined);
  }

  // The permission prompt only opens inside a user gesture, so everything
  // before ext.permissions.request below must stay synchronous.
  document.getElementById("addDomain").addEventListener("click", async () => {
    const parsed = CO.schema.parseHost(domainInput.value);
    if (!parsed.ok) {
      say(parsed.reason);
      return;
    }
    if (parsed.covered) {
      say("That address works already. There is nothing to add.");
      return;
    }
    const host = parsed.host;
    let granted = false;
    try {
      granted = await ext.permissions.request({ origins: [CO.domains.originPattern(host)] });
    } catch (_) {
      granted = false;
    }
    if (!granted) {
      say("Permission was not granted");
      return;
    }
    try {
      const { settings: current } = await store.load();
      if (!current.domains.includes(host)) {
        if (current.domains.length >= CO.schema.MAX_DOMAINS) {
          say("You can add up to " + CO.schema.MAX_DOMAINS + " addresses.");
          return;
        }
        current.domains.push(host);
      }
      await store.save(current);
      settings = current;
      render();
      await syncDomains();
      domainInput.value = "";
      say(host + " was added. Reload your Canvas tab to see your colours there.");
    } catch (err) {
      say(err.message);
    }
  });

  async function removeDomain(host) {
    try {
      const { settings: current } = await store.load();
      current.domains = current.domains.filter((h) => h !== host);
      await store.save(current);
      settings = current;
      render();
      try {
        await ext.permissions.remove({ origins: [CO.domains.originPattern(host)] });
      } catch (_) {
        // A permission that was granted in the manifest cannot be removed; the script is still unregistered.
      }
      await syncDomains();
      say(host + " was removed.");
    } catch (err) {
      say(err.message);
    }
  }

  document.getElementById("exportSettings").addEventListener("click", async () => {
    try {
      const text = await store.exportJson();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "easelSettings.json";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say("Settings exported.");
    } catch (err) {
      say(err.message);
    }
  });

  const importFile = document.getElementById("importFile");
  importFile.addEventListener("change", async () => {
    const file = importFile.files && importFile.files[0];
    importFile.value = "";
    if (!file) return;
    try {
      const result = await store.importJson(await file.text());
      if (!result.ok) {
        say("Import failed. " + result.errors.join(" "));
        return;
      }
      settings = (await store.load()).settings;
      render();
      say(result.changed.length ? "Imported. Changed: " + result.changed.join(", ") + "." : "Imported. Nothing changed.");
    } catch (err) {
      say(err.message);
    }
  });

  document.getElementById("resetAll").addEventListener("click", async () => {
    if (!confirm("Reset every Easel setting? A backup is kept.")) return;
    try {
      settings = await store.resetAll();
      render();
      await syncDomains();
      say("Everything is back to normal.");
    } catch (err) {
      say(err.message);
    }
  });

  safeBox.addEventListener("change", () => {
    CO.safeMode.set(area, safeBox.checked).catch((err) => say(err.message));
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.safeMode]) safeBox.checked = changes[CO.KEYS.safeMode].newValue === true;
    if (changes[CO.KEYS.settings]) {
      const v = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value);
      settings = v.value;
      render();
    }
  });

  buildRows();
  render();
  store.load().then((r) => {
    settings = r.settings;
    render();
    if (r.status === "tooNew") say("Your settings come from a newer version of Easel. Import a file or reset everything to change them.");
    if (r.status === "invalid") say("Your saved settings could not be read, so Easel is using the normal ones.");
  }, (err) => say(err.message));
  CO.safeMode.get(area).then((on) => { safeBox.checked = on; });
})();
