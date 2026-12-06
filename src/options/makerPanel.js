/*
 * makerPanel.js: "Make your own theme" in the Themes section. One quiet
 * disclosure, closed at first, holding one card: a colour, a mood, a menu
 * choice, a live preview in light or dark, a name, Use now and Save. The
 * rules live in themeMaker.js; this file only builds the controls, which are
 * made here rather than in options.html because the page ships twice.
 * A made theme is an ordinary theme, kept only on this device.
 */
(function () {
  const CO = globalThis.CO;
  const M = CO.themeMaker;
  const store = CO.getStore();
  const lib = CO.themeLib.createLibrary(CO.ext.storage.local);
  const $ = (id) => document.getElementById(id);
  const statusEl = $("themeStatus");

  const NAMES = ["Blue", "Teal", "Green", "Rust", "Rose", "Violet", "Gold", "Slate"];
  const MOOD_NAMES = { light: "Light", soft: "Soft", dark: "Dark", black: "Black" };
  const MENU_NAMES = { school: "Match my school", tinted: "Tinted by my colour", neutral: "Neutral" };

  let seeds = { accent: M.STARTERS[0], tint: null, mood: "light", menu: "tinted" };
  let showDark = false;

  function say(text) {
    statusEl.textContent = text;
  }

  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else e.setAttribute(k, v);
    }
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(text, attrs, onClick) {
    const b = el("button", { type: "button", ...attrs }, text);
    b.addEventListener("click", () => {
      Promise.resolve().then(onClick).catch((err) => say(err.message));
    });
    return b;
  }

  // A small row of choices with radio semantics, so arrow keys move within
  // it and it is one tab stop, like any radio group.
  function radios(name, legend, choices, current, onPick) {
    const set = el("fieldset", { class: "makerChoice" });
    const list = el("div");
    set.append(el("legend", {}, legend), list);
    for (const [value, label] of Object.entries(choices)) {
      const lab = el("label");
      const input = el("input", { type: "radio", name, value });
      input.checked = value === current;
      input.addEventListener("change", () => { if (input.checked) onPick(value); });
      lab.append(input, el("span", {}, label));
      list.append(lab);
    }
    return set;
  }

  const details = el("details", { class: "maker", id: "makerBox" });
  const summary = el("summary", {}, "Make your own theme");
  details.append(summary);
  const card = el("div", { class: "makerCard" });
  card.append(el("p", { class: "help" }, "Pick one colour and a mood. Easel makes the light and dark colours to match and keeps text easy to read."));

  // Each setting is a row: its name on the left, its controls on the right.
  function row(labelFor, text, ...controls) {
    const r = el("div", { class: "makerRow" });
    const body = el("div", { class: "makerRowBody" });
    body.append(...controls);
    r.append(el("label", { for: labelFor }, text), body);
    return r;
  }

  // Colour: the picker, eight starting colours and Pick for me.
  const accent = el("input", { type: "color", id: "makerAccent" });
  const swatches = el("div", { class: "makerSwatches", role: "group", "aria-label": "Starting colours" });
  M.STARTERS.forEach((c, i) => {
    const b = button("", { class: "makerSwatch", "aria-label": NAMES[i], "data-colour": c }, () => setSeeds({ accent: c }));
    b.style.background = c;
    swatches.append(b);
  });
  const pick = button("Pick for me", { id: "makerPick" }, () => setSeeds({ accent: M.pick(seeds.accent) }));
  accent.addEventListener("input", () => setSeeds({ accent: accent.value }));

  const mood = radios("makerMood", "Mood", MOOD_NAMES, seeds.mood, (m) => {
    showDark = m === "dark" || m === "black";
    setSeeds({ mood: m });
  });

  // Page tint: made from the main colour, unless the student picks one.
  const tint = el("input", { type: "color", id: "makerTint" });
  const tintAuto = button("From my colour", { id: "makerTintAuto", "aria-pressed": "true" }, () => setSeeds({ tint: null }));
  tint.addEventListener("input", () => setSeeds({ tint: tint.value }));
  const menu = radios("makerMenu", "Menu colour", MENU_NAMES, seeds.menu, (m) => setSeeds({ menu: m }));
  menu.id = "makerMenu";
  const controls = el("div", { class: "makerControls" });
  controls.append(row("makerAccent", "Main colour", accent, pick, swatches), mood, row("makerTint", "Page tint", tint, tintAuto), menu);

  // Preview: the same tiny page the gallery draws, in light or dark.
  const previewBox = el("div", { class: "makerPreview" });
  const mini = el("div", { class: "mini" });
  const modes = el("div", { class: "makerModes", role: "group", "aria-label": "Preview" });
  const lightBtn = button("Light", { "aria-pressed": "true" }, () => { showDark = false; render(); });
  const darkBtn = button("Dark", { "aria-pressed": "false" }, () => { showDark = true; render(); });
  modes.append(lightBtn, darkBtn);
  previewBox.append(modes, mini);
  const note = el("p", { class: "help makerNote", id: "makerNote", role: "status", "aria-live": "polite" });

  // Actions, then the name next to the Save button it belongs to.
  const name = el("input", { type: "text", id: "makerName", maxlength: "40", autocomplete: "off", placeholder: "My theme" });
  const nameRow = el("div", { class: "row makerNameRow" });
  const actions = el("div", { class: "row makerActions" });
  const useNow = button("Use now", { id: "makerUse", class: "primary" }, () => useTheme());
  const save = button("Save to My themes", { id: "makerSave" }, () => saveTheme());
  nameRow.append(el("label", { for: "makerName" }, "Name this new theme"), name, save);
  const fine = button("Fine tune every colour", { id: "makerFine", class: "quiet" }, () => {
    const h = $("coloursHeading");
    if (!h) return;
    h.tabIndex = -1;
    h.scrollIntoView({ block: "start" });
    h.focus({ preventScroll: true });
  });
  actions.append(useNow, fine);

  card.append(controls, previewBox, note, actions, nameRow);
  details.append(card);
  const anchor = $("galleryMore");
  anchor.after(details);

  function made() {
    return M.make(seeds, name.value);
  }

  function render() {
    const { theme, note: line } = made();
    CO.miniPage.draw(CO.miniPage.palette(theme, showDark), mini);
    // Dark and Black stay dark in both modes, so there is nothing to switch.
    modes.hidden = seeds.mood === "dark" || seeds.mood === "black";
    lightBtn.setAttribute("aria-pressed", String(!showDark));
    darkBtn.setAttribute("aria-pressed", String(showDark));
    if (note.textContent !== line) note.textContent = line;
    if (accent.value !== seeds.accent) accent.value = seeds.accent;
    tintAuto.setAttribute("aria-pressed", String(!seeds.tint));
    // With no tint of their own, the picker shows the page the maker made.
    const page = seeds.tint || theme.colours.bg;
    if (page && tint.value !== page) tint.value = page;
    for (const r of menu.querySelectorAll("input")) r.checked = r.value === seeds.menu;
    for (const r of mood.querySelectorAll("input")) r.checked = r.value === seeds.mood;
    for (const b of swatches.children) b.setAttribute("aria-pressed", String(b.dataset.colour === seeds.accent));
  }

  function setSeeds(change) {
    seeds = M.clean({ ...seeds, ...change });
    render();
  }

  async function useTheme() {
    const { theme } = made();
    const { settings } = await store.load();
    const next = CO.themeLib.applyToSettings(settings, theme);
    next.activeThemeId = null;
    await store.save(next);
    say(theme.name + " is on. Save it to keep it in My themes.");
  }

  async function saveTheme() {
    const { theme } = made();
    await lib.save(theme);
    say(theme.name + " was saved in My themes.");
  }

  // "Start from this" on a gallery card or in My themes: the theme's own
  // colours come back as seeds, and the maker opens on them.
  function load(theme) {
    seeds = M.seedsFrom(theme);
    showDark = seeds.mood === "dark" || seeds.mood === "black";
    name.value = String(theme.name || "").slice(0, 40);
    details.open = true;
    render();
    summary.scrollIntoView({ block: "start" });
    accent.focus({ preventScroll: true });
    say("The maker starts from " + (theme.name || "this theme") + ". Change the colour or mood, then Use now or Save.");
  }

  render();
  CO.makerPanel = Object.freeze({ load });
})();
