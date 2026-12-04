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
  // Which set of colours the pickers edit: theme.colours or theme.darkColours.
  let editing = "light";

  function colourKey() {
    return editing === "dark" ? "darkColours" : "colours";
  }

  // What an empty role falls back to, shown as the picker value and hint.
  function fallbackFor(role) {
    if (editing !== "dark") return CO.tokens.DEFAULTS[role];
    const preset = CO.darkPresets[settings.appearance.preset] || CO.darkPresets.dark;
    return preset[role];
  }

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
    settings.theme[colourKey()][role] = value;
    saveSoon();
    renderReport();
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
        store.reset("theme." + colourKey() + "." + role).then((next) => {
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
    renderWidgets();
    seedBox.checked = settings.theme.useBrandSeed;
    for (const role of CO.tokens.ROLES) {
      const value = settings.theme[colourKey()][role];
      pickers[role].value = sixDigit(value || fallbackFor(role));
      hexBoxes[role].placeholder = fallbackFor(role);
      // Leave a box alone while someone is typing in it.
      if (document.activeElement !== hexBoxes[role]) hexBoxes[role].value = value || "";
    }
    renderAppearance();
    renderReport();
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

  for (const radio of document.querySelectorAll('input[name="editing"]')) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      editing = radio.value === "dark" ? "dark" : "light";
      render();
    });
  }

  // Appearance: dark mode, its style and its schedule.
  const ap = {
    mode: document.getElementById("appearanceMode"),
    preset: document.getElementById("appearancePreset"),
    swatch: document.getElementById("presetSwatch"),
    kind: document.getElementById("scheduleKind"),
    from: document.getElementById("scheduleFrom"),
    to: document.getElementById("scheduleTo"),
    lat: document.getElementById("scheduleLat"),
    lon: document.getElementById("scheduleLon"),
    remap: document.getElementById("appearanceRemap"),
    tools: document.getElementById("appearanceTools"),
    school: document.getElementById("appearanceSchool"),
  };
  for (const name of CO.darkPresets.NAMES) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = CO.darkPresets.LABELS[name];
    ap.preset.append(o);
  }

  function renderAppearance() {
    const a = settings.appearance;
    ap.mode.value = a.mode;
    ap.preset.value = a.preset;
    ap.kind.value = a.schedule.kind;
    setIfIdle(ap.from, a.schedule.from.padStart(5, "0"));
    setIfIdle(ap.to, a.schedule.to.padStart(5, "0"));
    setIfIdle(ap.lat, a.schedule.lat === null ? "" : a.schedule.lat);
    setIfIdle(ap.lon, a.schedule.lon === null ? "" : a.schedule.lon);
    ap.remap.checked = a.remap;
    ap.tools.checked = a.darkenTools;
    ap.school.checked = a.keepSchoolColours;
    const preset = CO.darkPresets[a.preset] || CO.darkPresets.dark;
    ap.swatch.replaceChildren();
    for (const role of ["bg", "surface", "text", "link", "accent"]) {
      const chip = document.createElement("span");
      chip.style.background = preset[role];
      ap.swatch.append(chip);
    }
  }

  function reportFor(title, palette) {
    const head = document.createElement("li");
    const fails = CO.themes.contrastReport(palette);
    if (!fails.length) {
      head.textContent = "All " + title + " colours are easy to read.";
      contrastList.append(head);
      return;
    }
    head.textContent = "Some " + title + " colours are hard to read:";
    contrastList.append(head);
    for (const f of fails) {
      const li = document.createElement("li");
      li.className = "fail";
      const ratio = Number.isFinite(f.ratio) ? f.ratio.toFixed(1) : "not readable";
      li.textContent = CO.tokens.LABELS[f.fg] + " on " + CO.tokens.LABELS[f.bg] + " is " + ratio + " to 1, needs " + f.min;
      contrastList.append(li);
    }
  }

  const contrastList = document.getElementById("contrastReport");
  function renderReport() {
    contrastList.replaceChildren();
    reportFor("light", CO.themes.lightPalette(settings));
    reportFor("dark", CO.themes.effectiveColours(settings, true));
  }

  function setAppearance(change, message) {
    change(settings.appearance);
    saveSoon();
    render();
    if (message) say(message);
  }

  ap.mode.addEventListener("change", () => {
    const text = { off: "Dark mode is off.", on: "Dark mode is on.", schedule: "Dark mode follows the schedule." };
    setAppearance((a) => { a.mode = ap.mode.value; }, text[ap.mode.value]);
  });
  ap.preset.addEventListener("change", () => setAppearance((a) => { a.preset = ap.preset.value; }));
  ap.kind.addEventListener("change", () => setAppearance((a) => { a.schedule.kind = ap.kind.value; }));
  for (const [input, key] of [[ap.from, "from"], [ap.to, "to"]]) {
    input.addEventListener("change", () => {
      if (CO.schedule.parseTime(input.value) === null) {
        say("Pick a time like 19:00.");
        return;
      }
      setAppearance((a) => { a.schedule[key] = input.value; });
    });
  }
  for (const [input, key, limit, word] of [[ap.lat, "lat", 90, "Latitude"], [ap.lon, "lon", 180, "Longitude"]]) {
    input.addEventListener("change", () => {
      const text = input.value.trim();
      const n = Number(text);
      if (text !== "" && !(Number.isFinite(n) && n >= -limit && n <= limit)) {
        say(word + " must be between minus " + limit + " and " + limit + ".");
        return;
      }
      setAppearance((a) => { a.schedule[key] = text === "" ? null : n; });
    });
  }
  ap.remap.addEventListener("change", () => setAppearance((a) => { a.remap = ap.remap.checked; }));
  ap.tools.addEventListener("change", () => setAppearance((a) => { a.darkenTools = ap.tools.checked; }));
  ap.school.addEventListener("change", () => setAppearance((a) => { a.keepSchoolColours = ap.school.checked; }));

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
      // A calendar feed on the same host still needs the permission.
      const got = (await ext.storage.local.get([CO.KEYS.feedSecrets])) || {};
      const secrets = got[CO.KEYS.feedSecrets] && typeof got[CO.KEYS.feedSecrets] === "object" ? got[CO.KEYS.feedSecrets] : {};
      const feedHosts = [];
      for (const u of Object.values(secrets)) {
        const p = CO.feeds ? CO.feeds.parseFeedUrl(u) : { ok: false };
        if (p.ok) feedHosts.push(p.host);
      }
      if (!CO.domains.hostStillNeeded(host, { domains: current.domains, feedHosts })) {
        try {
          await ext.permissions.remove({ origins: [CO.domains.originPattern(host)] });
        } catch (_) {
          // A permission that was granted in the manifest cannot be removed; the script is still unregistered.
        }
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
      const text = await file.text();
      // A shared file can carry someone else's profiles, which replace the
      // student's own, so they are asked first.
      let theirs = null;
      try {
        theirs = JSON.parse(text).data.profiles;
      } catch (_) {
        theirs = null;
      }
      const mine = Object.keys((await area.get([CO.KEYS.profiles]))[CO.KEYS.profiles] || {}).length;
      if (theirs && typeof theirs === "object" && mine
        && !confirm("This file also replaces your " + mine + " saved profile" + (mine === 1 ? "" : "s") + ". Import it anyway?")) {
        say("Nothing was imported.");
        return;
      }
      const result = await store.importJson(text);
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
    if (!confirm("Reset every Easel setting? Your calendar links are deleted too. A backup of your settings is kept.")) return;
    try {
      settings = await store.resetAll();
      render();
      // The feed rows are gone with the settings, so the secret links must
      // go too, or nothing on this page could delete them.
      await CO.feedsPanel.deleteAll();
      await syncDomains();
      say("Everything is back to normal.");
    } catch (err) {
      say(err.message);
    }
  });

  safeBox.addEventListener("change", () => {
    CO.safeMode.set(area, safeBox.checked).catch((err) => say(err.message));
  });

  // The options page lists widgets by their stored type only, so it never
  // needs the widget code itself.
  const WIDGET_LABELS = {
    clock: "Clock", notes: "Notes", countdown: "Countdown", courseCards: "Courses", todo: "To do",
    gpa: "GPA", whatIf: "What if", gradeTrend: "Grade trend", agenda: "Agenda",
    nextDue: "Next due", bookmarks: "Quick links",
  };
  const el = (id) => document.getElementById(id);
  const widgetsEnabled = el("widgetsEnabled");
  const widgetsDensity = el("widgetsDensity");
  const widgetsMotion = el("widgetsMotion");
  const widgetsPushPage = el("widgetsPushPage");
  const widgetsRadius = el("widgetsRadius");
  const widgetsStyle = el("widgetsStyle");
  const widgetsRailWidth = el("widgetsRailWidth");
  const widgetsRailWidthValue = el("widgetsRailWidthValue");
  const widgetsRailSticky = el("widgetsRailSticky");
  const shapePreview = el("shapePreview");
  const widgetList = el("widgetList");
  const pet = {
    enabled: el("petEnabled"), name: el("petName"), size: el("petSize"),
    speed: el("petSpeed"), follow: el("petFollow"), showOn: el("petShowOn"),
  };

  function setIfIdle(input, value) {
    if (document.activeElement !== input) input.value = String(value);
  }

  function renderWidgets() {
    widgetsEnabled.checked = settings.widgets.enabled;
    widgetsDensity.value = settings.widgets.density;
    widgetsMotion.value = settings.widgets.motion;
    widgetsPushPage.checked = settings.widgets.pushPage;
    widgetsRadius.value = settings.widgets.radius;
    widgetsStyle.value = settings.widgets.style;
    setIfIdle(widgetsRailWidth, settings.widgets.railWidth);
    widgetsRailWidthValue.textContent = settings.widgets.railWidth + " px";
    widgetsRailSticky.checked = settings.widgets.railSticky;
    previewShape();
    widgetList.replaceChildren();
    if (!settings.widgets.items.length) {
      const li = document.createElement("li");
      li.className = "help";
      li.textContent = "No widgets yet.";
      widgetList.append(li);
    }
    for (const item of settings.widgets.items) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      const label = Object.prototype.hasOwnProperty.call(WIDGET_LABELS, item.type) ? WIDGET_LABELS[item.type] : item.type;
      name.textContent = label + ", " + (item.showOn === "everywhere" ? "every Canvas page" : "dashboard only");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + label);
      remove.addEventListener("click", () => removeWidget(item.id, label));
      li.append(name, remove);
      widgetList.append(li);
    }
    pet.enabled.checked = settings.pet.enabled;
    setIfIdle(pet.name, settings.pet.name);
    setIfIdle(pet.size, settings.pet.size);
    setIfIdle(pet.speed, settings.pet.speed);
    pet.follow.checked = settings.pet.followCursor;
    pet.showOn.value = settings.pet.showOn;
  }

  async function removeWidget(id, label) {
    if (!confirm("Remove this " + label + " widget and anything it holds?")) return;
    try {
      const { settings: current } = await store.load();
      current.widgets.items = current.widgets.items.filter((i) => i.id !== id);
      await store.save(current);
      settings = current;
      const got = await area.get([CO.KEYS.widgetData]);
      const data = got[CO.KEYS.widgetData];
      if (data && typeof data === "object" && Object.prototype.hasOwnProperty.call(data, id)) {
        delete data[id];
        await area.set({ [CO.KEYS.widgetData]: data });
      }
      render();
      say(label + " was removed.");
    } catch (err) {
      say(err.message);
    }
  }

  widgetsEnabled.addEventListener("change", () => {
    settings.widgets.enabled = widgetsEnabled.checked;
    saveSoon();
    say(widgetsEnabled.checked ? "Widgets are on." : "Widgets are off.");
  });
  widgetsDensity.addEventListener("change", () => {
    settings.widgets.density = widgetsDensity.value;
    saveSoon();
  });
  widgetsMotion.addEventListener("change", () => {
    settings.widgets.motion = widgetsMotion.value;
    saveSoon();
  });
  // Off leaves the band floating over the top of the dashboard, the way
  // widgets worked before the grid, for anyone who liked that better.
  widgetsPushPage.addEventListener("change", () => {
    settings.widgets.pushPage = widgetsPushPage.checked;
    saveSoon();
    say(widgetsPushPage.checked ? "Canvas content moves below your widgets." : "Widgets float over Canvas content.");
  });
  // The sample widget takes the same attributes the real widgets do.
  function previewShape() {
    shapePreview.dataset.radius = widgetsRadius.value;
    shapePreview.dataset.style = widgetsStyle.value;
  }
  for (const [input, key] of [[widgetsRadius, "radius"], [widgetsStyle, "style"]]) {
    input.addEventListener("change", () => {
      settings.widgets[key] = input.value;
      previewShape();
      saveSoon();
    });
  }
  widgetsRailWidth.addEventListener("input", () => {
    settings.widgets.railWidth = Number(widgetsRailWidth.value);
    widgetsRailWidthValue.textContent = widgetsRailWidth.value + " px";
    saveSoon();
  });
  widgetsRailSticky.addEventListener("change", () => {
    settings.widgets.railSticky = widgetsRailSticky.checked;
    saveSoon();
  });
  pet.enabled.addEventListener("change", () => {
    settings.pet.enabled = pet.enabled.checked;
    saveSoon();
    say(pet.enabled.checked ? settings.pet.name + " is on." : "The cat is off.");
  });
  pet.name.addEventListener("input", () => {
    const name = pet.name.value.trim().slice(0, 24);
    if (!name) return;
    settings.pet.name = name;
    saveSoon();
  });
  pet.size.addEventListener("input", () => {
    settings.pet.size = Number(pet.size.value);
    saveSoon();
  });
  pet.speed.addEventListener("input", () => {
    settings.pet.speed = Number(pet.speed.value);
    saveSoon();
  });
  pet.follow.addEventListener("change", () => {
    settings.pet.followCursor = pet.follow.checked;
    saveSoon();
  });
  pet.showOn.addEventListener("change", () => {
    settings.pet.showOn = pet.showOn.value;
    saveSoon();
  });
  el("resetWidgets").addEventListener("click", async () => {
    if (!confirm("Remove every widget and what they hold?")) return;
    try {
      settings = await store.reset("widgets");
      // Notes of widgets that no longer exist would only use up the 30 slots.
      await area.set({ [CO.KEYS.widgetData]: {} });
      render();
      say("Widgets are back to normal.");
    } catch (err) {
      say(err.message);
    }
  });
  el("resetPet").addEventListener("click", () => {
    store.reset("pet").then((next) => {
      settings = next;
      render();
      say("The pet is back to normal.");
    }, (err) => say(err.message));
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
