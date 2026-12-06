/*
 * patternsPanel.js: "Or pick a pattern" under Background image. A pattern
 * or wash is painted here from the theme's colours (patterns.js) and saved
 * as the background picture, so the picture's own switch, blur, strength,
 * tint and Remove image all work on it, and Reset everything clears it.
 * Built in script because the settings page ships twice.
 */
(function () {
  const CO = globalThis.CO;
  const P = CO.patterns;
  const area = CO.ext.storage.local;
  const $ = (id) => document.getElementById(id);
  const look = CO.lookPanel;
  const STEPS = ["subtle", "medium", "bold"];
  const STEP_NAMES = ["Subtle", "Medium", "Bold"];

  let current = null;
  let useTheme = true;
  let step = 1;
  // Arrow keys in the tiles pick one pattern per press; only the newest
  // pick may be saved.
  let token = 0;
  // A photo a pattern replaced, kept for this visit so Undo can bring it back.
  let replaced = null;
  let drawnAccent = null;

  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else e.setAttribute(k, v);
    }
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // The colours of the mode Canvas shows now, so a pattern picked at night
  // in dark mode is drawn in dark colours.
  function palette(settings) {
    const dark = CO.schedule.isDark(settings.appearance, new Date(), matchMedia("(prefers-color-scheme: dark)").matches);
    if (!dark) return CO.themes.lightPalette(settings);
    const out = CO.themes.effectiveColours(settings, true);
    for (const role of CO.tokens.ROLES) out[role] = out[role] || CO.tokens.DEFAULTS[role];
    return out;
  }

  const box = el("details", { class: "patterns", id: "patternBox" });
  box.append(el("summary", {}, "Or pick a pattern"));
  const body = el("div", { class: "patternBody" });
  const grid = el("div", { class: "patternGrid", role: "radiogroup", "aria-label": "Patterns and washes" });
  const swatches = [];
  for (const x of P.ALL) {
    const lab = el("label", { class: "patternTile" });
    const input = el("input", { type: "radio", name: "pattern", value: x.id });
    const swatch = el("span", { class: "patternSwatch", "aria-hidden": "true" });
    swatches.push([x.id, swatch]);
    lab.append(input, swatch, el("span", {}, x.name));
    input.addEventListener("change", () => { if (input.checked) choose(x.id); });
    grid.append(lab);
  }
  // The previews in the colours a pick would use now.
  function drawSwatches(pal) {
    for (const [id, swatch] of swatches) {
      const src = P.source(id, pal.bg, pal.accent, useTheme);
      swatch.style.backgroundColor = pal.bg;
      swatch.style.backgroundImage = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src.svg) + '")';
      swatch.style.backgroundSize = src.repeat ? src.w / 2 + "px " + src.h / 2 + "px" : "cover";
    }
  }
  drawSwatches(CO.themes.lightPalette(CO.schema.defaults()));
  const themeRow = el("div", { class: "row" });
  const themeOn = el("input", { type: "checkbox", role: "switch", id: "patternTheme" });
  themeOn.checked = true;
  themeRow.append(el("label", { for: "patternTheme" }, "Use theme colours"), themeOn);
  const strengthRow = el("div", { class: "row" });
  const strength = el("input", { type: "range", id: "patternStrength", min: "0", max: "2", step: "1", value: "1" });
  const strengthText = el("output", { for: "patternStrength" }, "Medium");
  strengthRow.append(el("label", { for: "patternStrength" }, "Pattern strength"), strength, strengthText);
  const note = el("p", { id: "patternNote", class: "help", role: "status", "aria-live": "polite" });
  const undo = el("button", { type: "button", id: "patternUndo", hidden: "" }, "Bring my picture back");
  body.append(el("p", { class: "help" }, "Drawn on this device in your theme's colours. It follows the page into dark mode. Remove image takes it away."), grid, themeRow, strengthRow, note, undo);
  box.append(body);
  $("bgRemove").parentElement.after(box);

  function showStrength() {
    strength.value = String(step);
    strengthText.textContent = STEP_NAMES[step];
    strength.setAttribute("aria-valuetext", STEP_NAMES[step]);
  }

  // One plain line on whether text reads well where the pattern is
  // strongest, in the same words as the gradient check.
  function readNote(pal, colours, overlay) {
    const worst = CO.colour.mix(colours.ink, colours.page, overlay);
    const ratio = CO.colour.contrast(pal.text, worst);
    note.className = ratio >= 4.5 ? "help" : "help warn";
    note.textContent = ratio >= 4.5
      ? "Text is easy to read on this pattern."
      : "Text may be hard to read on this pattern (" + ratio.toFixed(1) + " to 1, needs 4.5). Try Subtle.";
  }

  // keep: a repaint for a new theme, which only swaps the picture and
  // leaves the student's strength, blur and fit alone.
  async function choose(id, keep) {
    const mine = ++token;
    const settings = look.getSettings();
    const pal = palette(settings);
    const overlay = P.STRENGTH[STEPS[step]];
    look.say("Drawing the pattern...");
    try {
      const img = await P.paint(id, pal.bg, pal.accent, useTheme);
      const fonts = await look.storedBytes(CO.KEYS.fonts);
      const got = (await area.get([CO.KEYS.backgroundImage])) || {};
      if (mine !== token) return;
      if (img.bytes + fonts > CO.look.MAX_TOTAL) {
        look.say("There is not enough room for a pattern next to your fonts. Remove some fonts first.");
        return;
      }
      const old = got[CO.KEYS.backgroundImage];
      if (old && CO.look.validImage(old) && !old.pattern) replaced = { image: old, background: { ...settings.look.background } };
      await area.set({ [CO.KEYS.backgroundImage]: { ...img, pattern: id, neutral: !useTheme } });
      if (!keep) {
        await look.update((s) => {
          Object.assign(s.look.background, { enabled: true, blur: 0, opacity: 1, fit: "cover", overlayColour: pal.bg, overlayOpacity: overlay });
        });
      }
      if (mine !== token) return;
      current = id;
      drawnAccent = pal.accent;
      readNote(pal, P.inks(pal.bg, pal.accent, useTheme), overlay);
      undo.hidden = !replaced;
      look.say((P.ALL.find((x) => x.id === id) || {}).name + " is your background." + (replaced ? " Your picture was replaced; Bring my picture back undoes it." : ""));
    } catch (err) {
      if (mine === token) look.say(err && err.message ? err.message : "The pattern could not be made.");
    }
  }

  undo.addEventListener("click", async () => {
    if (!replaced) return;
    token++;
    const back = replaced;
    replaced = null;
    undo.hidden = true;
    await area.set({ [CO.KEYS.backgroundImage]: back.image });
    await look.update((s) => { Object.assign(s.look.background, back.background); });
    look.say("Your picture is back.");
  });

  themeOn.addEventListener("change", () => {
    useTheme = themeOn.checked;
    drawSwatches(palette(look.getSettings()));
    if (current) choose(current);
  });
  strength.addEventListener("input", () => {
    step = Math.min(2, Math.max(0, Number(strength.value) || 0));
    showStrength();
    if (!current) return;
    const overlay = P.STRENGTH[STEPS[step]];
    const pal = palette(look.getSettings());
    readNote(pal, P.inks(pal.bg, pal.accent, useTheme), overlay);
    look.update((s) => { s.look.background.overlayOpacity = overlay; });
  });

  // The picker shows the pattern that is stored, and nothing once the
  // picture is removed or replaced by a photo.
  async function sync(tries = 0) {
    // Settings load on their own; wait a little for them on first open.
    if (!look.getSettings() && tries < 20) {
      setTimeout(() => sync(tries + 1).catch(() => {}), 100);
      return;
    }
    const got = (await area.get([CO.KEYS.backgroundImage])) || {};
    const img = got[CO.KEYS.backgroundImage];
    current = img && CO.look.validImage(img) && P.ALL.some((x) => x.id === img.pattern) ? img.pattern : null;
    for (const r of grid.querySelectorAll("input")) r.checked = r.value === current;
    if (!current) note.textContent = "";
    const settings = look.getSettings();
    if (current && !drawnAccent && settings) drawnAccent = palette(settings).accent;
    // Show what is stored: the ink choice and the nearest strength.
    if (current) {
      useTheme = img.neutral !== true;
      themeOn.checked = useTheme;
      if (settings) {
        const o = settings.look.background.overlayOpacity;
        step = STEPS.reduce((best, k, i) => (Math.abs(P.STRENGTH[k] - o) < Math.abs(P.STRENGTH[STEPS[best]] - o) ? i : best), 0);
        showStrength();
      }
    }
    if (img && !img.pattern) {
      replaced = null;
      undo.hidden = true;
    }
  }
  // A new theme while a pattern is on: draw the pattern again in its accent,
  // a moment after the last change, so dragging a colour is not slowed.
  let later = 0;
  function themeChanged() {
    const settings = look.getSettings();
    if (!settings) return;
    const pal = palette(settings);
    drawSwatches(pal);
    clearTimeout(later);
    // A neutral ink does not depend on the theme, so it needs no repaint.
    if (current && useTheme && drawnAccent && pal.accent !== drawnAccent) later = setTimeout(() => choose(current, true), 400);
  }
  CO.ext.storage.onChanged.addListener((changes, name) => {
    if (name !== "local") return;
    if (changes[CO.KEYS.backgroundImage]) sync().catch(() => {});
    if (changes[CO.KEYS.settings]) setTimeout(themeChanged, 0);
  });
  showStrength();
  sync().catch(() => {});
})();
