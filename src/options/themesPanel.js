/*
 * themesPanel.js: the Themes section of the settings page. It writes through
 * the same settings store as the rest of the page, whose storage listener
 * then redraws every other section, so the two never disagree.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const lib = CO.themeLib.createLibrary(ext.storage.local);
  const $ = (id) => document.getElementById(id);

  const statusEl = $("themeStatus");
  const stockList = $("stockThemes");
  const savedList = $("savedThemes");
  const nameBox = $("themeName");
  const fileInput = $("themeFile");
  const paletteText = $("paletteText");
  const paletteUse = $("paletteUse");
  const swatches = $("paletteSwatches");
  const paletteCheck = $("paletteCheck");

  let stock = [];
  let activeId = null;
  let pending = null;

  function say(text) {
    statusEl.textContent = text;
  }

  function chip(colour) {
    const c = document.createElement("span");
    c.className = "chip";
    c.style.background = colour;
    c.title = colour;
    return c;
  }

  function button(text, label, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", () => {
      Promise.resolve().then(onClick).catch((err) => say(err.message));
    });
    return b;
  }

  // Only letters, digits and underscores, so a theme name can never become
  // a path or a hidden file on the student's computer.
  function fileName(name) {
    const base = String(name).replace(/[^A-Za-z0-9 _]/g, "").trim().replace(/\s+/g, "_").slice(0, 40);
    return (base || "theme") + ".easelTheme.json";
  }

  function download(theme) {
    const url = URL.createObjectURL(new Blob([CO.themeLib.toText(theme)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(theme.name);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    say(theme.name + " was exported.");
  }

  async function use(id, theme) {
    const { settings } = await store.load();
    const next = CO.themeLib.applyToSettings(settings, theme);
    next.activeThemeId = id;
    await store.save(next);
    activeId = id;
    say(theme.name + " is on.");
    await render();
  }

  function card(id, theme, saved) {
    const li = document.createElement("li");
    li.className = "themeCard";
    li.dataset.themeId = id;
    if (id === activeId) li.dataset.active = "1";
    const name = document.createElement("span");
    name.className = "themeName";
    name.textContent = theme.name;
    const strip = document.createElement("div");
    strip.className = "swatchRow";
    strip.setAttribute("aria-hidden", "true");
    const settings = CO.themeLib.applyToSettings(CO.schema.defaults(), theme);
    const palette = CO.themes.lightPalette(settings);
    for (const role of ["surface", "text", "accent", "nav"]) strip.append(chip(palette[role]));
    const actions = document.createElement("div");
    actions.className = "actions";
    actions.append(button("Use", "Use " + theme.name, () => use(id, theme)));
    if (saved) {
      actions.append(button("Duplicate", "Duplicate " + theme.name, async () => {
        await lib.duplicate(id);
        say(theme.name + " was copied.");
        await render();
      }));
      actions.append(button("Rename", "Rename " + theme.name, async () => {
        const next = prompt("New name for this theme", theme.name);
        if (next === null) return;
        await lib.rename(id, next);
        say("The theme was renamed.");
        await render();
      }));
      actions.append(button("Delete", "Delete " + theme.name, async () => {
        if (!confirm("Delete the theme " + theme.name + "?")) return;
        await lib.remove(id);
        say(theme.name + " was deleted.");
        await render();
      }));
    }
    actions.append(button("Export", "Export " + theme.name, () => download(theme)));
    li.append(name, strip, actions);
    return li;
  }

  async function render() {
    stockList.replaceChildren(...stock.map((t) => card(CO.themeLib.stockId(t), t, false)));
    const saved = await lib.list();
    if (!saved.length) {
      const li = document.createElement("li");
      li.className = "help";
      li.textContent = "No saved themes yet.";
      savedList.replaceChildren(li);
      return;
    }
    savedList.replaceChildren(...saved.map((x) => card(x.id, x.theme, true)));
  }

  $("saveTheme").addEventListener("click", async () => {
    try {
      const name = nameBox.value.trim() || "My theme";
      const { settings } = await store.load();
      await lib.save(CO.themeLib.fromSettings(settings, name));
      nameBox.value = "";
      say(name.slice(0, 40) + " was saved.");
      await render();
    } catch (err) {
      say(err.message);
    }
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    try {
      if (file.size > 100000) {
        say("This theme file was not accepted. It is too big.");
        return;
      }
      const r = CO.themeLib.fromText(await file.text());
      if (!r.ok) {
        say("This theme file was not accepted. " + r.errors.join(", "));
        return;
      }
      await lib.save(r.theme);
      say("Imported " + r.theme.name + ".");
      await render();
    } catch (err) {
      say(err.message);
    }
  });

  function contrastText(colours, darkColours) {
    const s = CO.schema.defaults();
    s.theme.colours = colours;
    s.theme.darkColours = darkColours;
    const fails = CO.themes.contrastReport(CO.themes.lightPalette(s)).length
      + CO.themes.contrastReport(CO.themes.effectiveColours(s, true)).length;
    return fails === 0 ? "All colours are easy to read." : fails + " colour pairs are hard to read.";
  }

  $("palettePreview").addEventListener("click", () => {
    const list = CO.palette.parse(paletteText.value);
    swatches.replaceChildren(...list.map(chip));
    const r = CO.palette.assign(list);
    pending = r.colours ? r : null;
    paletteUse.disabled = !pending;
    paletteCheck.textContent = pending ? contrastText(r.colours, r.darkColours) : "Paste at least two colour codes, like #102a43.";
  });

  paletteUse.addEventListener("click", async () => {
    if (!pending) return;
    try {
      const { settings } = await store.load();
      settings.theme.colours = pending.colours;
      settings.theme.darkColours = pending.darkColours;
      settings.activeThemeId = null;
      await store.save(settings);
      activeId = null;
      say("Your pasted colours are on. Save them as a theme to keep them in the list.");
      await render();
    } catch (err) {
      say(err.message);
    }
  });

  // Theme codes: the current look as a line of text, and a pasted code
  // checked, described and only used after the student says so.
  CO.shareCodes.panel({
    mount: $("themeCodeBox"),
    what: "theme",
    say,
    copy: async () => CO.shareCodes.themeCode((await store.load()).settings, nameBox.value.trim() || "Shared theme"),
    check: async (text) => {
      const r = await CO.shareCodes.readTheme(text);
      if (!r.ok) return r;
      const { settings } = await store.load();
      const changes = CO.shareCodes.themeChanges(settings, r.theme);
      if (!changes.length) return { ok: false, error: r.theme.name + " looks the same as what you have now. Nothing to change." };
      return {
        ok: true,
        summary: r.theme.name + " changes your " + changes.join(", ") + ". It is also saved in My themes.",
        apply: async () => {
          const { settings: now } = await store.load();
          const next = CO.themeLib.applyToSettings(now, r.theme);
          next.activeThemeId = null;
          await store.save(next);
          activeId = null;
          try {
            await lib.save(r.theme);
          } catch (_) {
            // A full library still lets the theme be used.
          }
          await render();
          return r.theme.name + " is on.";
        },
      };
    },
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.settings]) {
      const v = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
      if (v.activeThemeId !== activeId) {
        activeId = v.activeThemeId;
        render().catch(() => {});
      }
    }
    if (changes[CO.KEYS.themeLibrary]) render().catch(() => {});
  });

  // The stock list ships inside the extension, so this reads a packaged
  // file, never the network.
  async function start() {
    try {
      activeId = (await store.load()).settings.activeThemeId;
      const res = await fetch(ext.runtime.getURL("options/stockThemes.json"));
      const list = await res.json();
      stock = Array.isArray(list) ? list.map((t) => CO.themeLib.validateTheme(t)).filter((r) => r.ok).map((r) => r.value) : [];
    } catch (_) {
      stock = [];
    }
    await render();
  }

  start().catch((err) => say(err.message));
})();
