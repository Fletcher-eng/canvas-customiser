/*
 * lookPanel.js: the Look section of the settings page (gradient header,
 * and later the background image and fonts). Writes are queued one after
 * another, because sliders fire many events and each one reads then saves.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);

  const statusEl = $("lookStatus");
  const g = {
    enabled: $("gradEnabled"), target: $("gradTarget"), angle: $("gradAngle"), speed: $("gradSpeed"),
    stops: $("gradStops"), add: $("gradAddStop"), preview: $("gradPreview"), note: $("gradNote"),
  };

  let settings = CO.schema.defaults();
  // The stops being edited. They can drop below two while the student is
  // working, which storage never holds, so they live here.
  let stops = settings.look.gradient.stops.map((s) => ({ ...s }));

  function say(text) {
    statusEl.textContent = text;
  }

  let chain = Promise.resolve();
  function update(change) {
    chain = chain.then(async () => {
      const { settings: current } = await store.load();
      change(current);
      await store.save(current);
      settings = current;
    }).catch((err) => say(err.message));
    return chain;
  }

  function average(list) {
    const sum = { r: 0, g: 0, b: 0 };
    for (const s of list) {
      const c = CO.colour.parseToRgba(s.colour);
      sum.r += c.r;
      sum.g += c.g;
      sum.b += c.b;
    }
    const hex = (n) => Math.round(n / list.length).toString(16).padStart(2, "0");
    return "#" + hex(sum.r) + hex(sum.g) + hex(sum.b);
  }

  function renderNote() {
    if (stops.length < 2) {
      g.note.textContent = "";
      return;
    }
    const onNav = CO.themes.lightPalette(settings).onNav;
    const ratio = CO.colour.contrast(onNav, average(stops));
    if (ratio >= 4.5) {
      g.note.className = "";
      g.note.textContent = "Main menu text is easy to read on this gradient.";
    } else {
      g.note.className = "warn";
      g.note.textContent = "Main menu text may be hard to read on this gradient (" + ratio.toFixed(1) + " to 1, needs 4.5). Try darker colours or change Main menu text and icons.";
    }
  }

  function renderPreview() {
    const css = stops.length >= 2 ? CO.gradient.css({ ...settings.look.gradient, enabled: true, stops }) : "";
    g.preview.style.backgroundImage = css || "none";
  }

  function saveStops() {
    if (stops.length < 2) return update((s) => { s.look.gradient.enabled = false; });
    const copy = stops.map((x) => ({ ...x }));
    return update((s) => { s.look.gradient.stops = copy; });
  }

  function stopRow(stop, i) {
    const li = document.createElement("li");
    li.className = "row";
    const colour = document.createElement("input");
    colour.type = "color";
    colour.value = stop.colour.slice(0, 7);
    colour.setAttribute("aria-label", "Stop " + (i + 1) + " colour");
    colour.addEventListener("input", () => {
      stops[i].colour = colour.value;
      renderPreview();
      renderNote();
      saveStops();
    });
    const pos = document.createElement("input");
    pos.type = "number";
    pos.min = "0";
    pos.max = "100";
    pos.value = String(stop.pos);
    pos.setAttribute("aria-label", "Stop " + (i + 1) + " position");
    pos.addEventListener("change", () => {
      const n = Number(pos.value);
      if (!Number.isFinite(n)) return;
      stops[i].pos = Math.min(100, Math.max(0, n));
      stops.sort((a, b) => a.pos - b.pos);
      renderStops();
      saveStops();
    });
    const pct = document.createElement("span");
    pct.textContent = "%";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove stop " + (i + 1));
    remove.addEventListener("click", () => {
      if (stops.length <= 1) {
        say("Keep at least one colour. Add another to turn the gradient back on.");
        return;
      }
      stops.splice(i, 1);
      if (stops.length < 2) {
        say("A gradient needs at least two colours, so it is off for now.");
        g.enabled.checked = false;
      }
      renderStops();
      saveStops();
    });
    li.append(colour, pos, pct, remove);
    return li;
  }

  function renderStops() {
    g.stops.replaceChildren(...stops.map(stopRow));
    renderPreview();
    renderNote();
  }

  // Course colours. Built here rather than in options.html, because the page
  // ships twice (options.html and its embed.html copy). The sample uses
  // three fixed colours, so it needs no Canvas and no network.
  const SAMPLE = [["Biology", "#e03e2d"], ["History", "#127a1b"], ["Homeroom", "#000000"]];
  const ca = {};
  function buildCourseAccent() {
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    const heading = $("lookSection").querySelector("h3");
    const row = make("div", { className: "row" });
    ca.input = make("input", { type: "checkbox", id: "courseAccent" });
    ca.input.setAttribute("role", "switch");
    ca.input.setAttribute("aria-describedby", "courseAccentHelp");
    row.append(make("label", { htmlFor: "courseAccent", textContent: "Use each course's colour on its pages" }), ca.input);
    const help = make("p", {
      className: "help", id: "courseAccentHelp",
      textContent: "On a course page, links take that course's colour, the same as its dot in the Courses widget, made easy to read. Buttons do too when \"Keep my school's colours\" is off. Your menu and school logo are left alone.",
    });
    ca.sample = make("div", { className: "courseSample" });
    ca.sample.setAttribute("aria-hidden", "true");
    heading.before(make("h3", { textContent: "Course colours" }), row, help, ca.sample);
    ca.input.addEventListener("change", () => {
      const on = ca.input.checked;
      update((s) => { s.appearance.courseAccent = on; });
      say(on ? "Course pages use each course's colour." : "Course pages use your theme's colours again.");
    });
  }

  // Both readable versions are set and the stylesheet picks one, so the
  // sample is right the moment the page turns light or dark. These are this
  // page's own --bg values in options.css.
  const PAGE = ["#ffffff", "#1f2428"];
  function renderCourseAccent() {
    ca.input.checked = settings.appearance.courseAccent === true;
    ca.sample.replaceChildren(...SAMPLE.map(([name, colour]) => {
      const item = document.createElement("span");
      PAGE.forEach((bg, i) => item.style.setProperty(i ? "--cd" : "--cl", CO.look.courseAccent.readable(colour, bg)[0]));
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = colour;
      const link = document.createElement("span");
      link.className = "link";
      link.textContent = name;
      const pill = document.createElement("span");
      pill.className = "pill";
      // Outlined, as a quiet stand in for a button in the course colour.
      pill.textContent = "Open";
      item.append(dot, link, pill);
      return item;
    }));
  }

  function setIfIdle(input, value) {
    if (document.activeElement !== input) input.value = String(value);
  }

  function render() {
    const grad = settings.look.gradient;
    g.enabled.checked = grad.enabled;
    g.target.value = grad.target;
    setIfIdle(g.angle, grad.angle);
    setIfIdle(g.speed, grad.speed);
    // Storage wins unless the student is in the middle of a short list.
    if (stops.length >= 2 && document.activeElement && !g.stops.contains(document.activeElement)) {
      stops = grad.stops.map((s) => ({ ...s }));
    }
    renderStops();
    renderBackground();
    renderFont();
    renderCourseAccent();
  }

  g.enabled.addEventListener("change", () => {
    if (g.enabled.checked && stops.length < 2) {
      g.enabled.checked = false;
      say("Add a second colour first. A gradient needs at least two.");
      return;
    }
    const copy = stops.map((x) => ({ ...x }));
    const on = g.enabled.checked;
    update((s) => {
      s.look.gradient.stops = copy;
      s.look.gradient.enabled = on;
    });
    say(on ? "The gradient header is on." : "The gradient header is off.");
  });
  g.target.addEventListener("change", () => update((s) => { s.look.gradient.target = g.target.value; }));
  g.angle.addEventListener("input", () => {
    const n = Number(g.angle.value);
    settings.look.gradient.angle = n;
    renderPreview();
    update((s) => { s.look.gradient.angle = n; });
  });
  g.speed.addEventListener("input", () => {
    const n = Number(g.speed.value);
    update((s) => { s.look.gradient.speed = n; });
  });
  g.add.addEventListener("click", () => {
    if (stops.length >= CO.gradient.MAX_STOPS) {
      say("A gradient can have up to 5 colours.");
      return;
    }
    const last = stops[stops.length - 1] || { colour: "#0374b5", pos: 0 };
    stops.push({ colour: last.colour, pos: 100 });
    if (stops.length >= 2) {
      // Spread the stops evenly so a new one is never hidden under another.
      stops.forEach((s, i) => { s.pos = Math.round((i * 100) / (stops.length - 1)); });
    }
    renderStops();
    saveStops();
    say("Stop " + stops.length + " was added.");
  });

  // Background picture.
  const b = {
    enabled: $("bgEnabled"), file: $("bgFile"), remove: $("bgRemove"), preview: $("bgPreview"), blur: $("bgBlur"),
    opacity: $("bgOpacity"), overlayColour: $("bgOverlayColour"), overlayOpacity: $("bgOverlayOpacity"), fit: $("bgFit"),
  };
  const area = ext.storage.local;
  let hasImage = false;

  async function storedBytes(key) {
    const got = (await area.get([key])) || {};
    const v = got[key];
    if (!v || typeof v !== "object") return 0;
    if (key === CO.KEYS.backgroundImage) return typeof v.bytes === "number" ? v.bytes : 0;
    return Object.values(v).reduce((sum, f) => sum + (f && typeof f.bytes === "number" ? f.bytes : 0), 0);
  }

  async function renderImage() {
    const got = (await area.get([CO.KEYS.backgroundImage])) || {};
    const img = got[CO.KEYS.backgroundImage];
    hasImage = CO.look.validImage(img);
    b.preview.hidden = !hasImage;
    if (hasImage) b.preview.src = img.dataUrl;
    else b.preview.removeAttribute("src");
    b.remove.disabled = !hasImage;
  }

  function renderBackground() {
    const bg = settings.look.background;
    b.enabled.checked = bg.enabled;
    setIfIdle(b.blur, bg.blur);
    setIfIdle(b.opacity, bg.opacity);
    setIfIdle(b.overlayColour, bg.overlayColour.slice(0, 7));
    setIfIdle(b.overlayOpacity, bg.overlayOpacity);
    b.fit.value = bg.fit;
  }

  b.file.addEventListener("change", async () => {
    const file = b.file.files && b.file.files[0];
    b.file.value = "";
    if (!file) return;
    say("Getting your picture ready...");
    try {
      const img = await CO.look.prepareImage(file);
      const fonts = await storedBytes(CO.KEYS.fonts);
      if (img.bytes + fonts > CO.look.MAX_TOTAL) {
        say("There is not enough room for this picture next to your fonts. Remove some fonts or pick a smaller picture.");
        return;
      }
      await area.set({ [CO.KEYS.backgroundImage]: img });
      await update((s) => { s.look.background.enabled = true; });
      await renderImage();
      say("Your background picture is on.");
    } catch (err) {
      // The old picture stays as it was when anything above fails.
      say(err && err.message ? err.message : "The picture could not be used.");
    }
  });

  b.remove.addEventListener("click", async () => {
    try {
      await area.remove(CO.KEYS.backgroundImage);
      await update((s) => { s.look.background.enabled = false; });
      await renderImage();
      say("The background picture was removed.");
    } catch (err) {
      say(err.message);
    }
  });

  b.enabled.addEventListener("change", () => {
    const on = b.enabled.checked;
    if (on && !hasImage) say("Choose a picture first.");
    update((s) => { s.look.background.enabled = on; });
  });
  for (const key of ["blur", "opacity", "overlayOpacity"]) {
    b[key].addEventListener("input", () => {
      const n = Number(b[key].value);
      update((s) => { s.look.background[key] = n; });
    });
  }
  b.overlayColour.addEventListener("input", () => {
    const c = b.overlayColour.value;
    update((s) => { s.look.background.overlayColour = c; });
  });
  b.fit.addEventListener("change", () => update((s) => { s.look.background.fit = b.fit.value; }));

  // Fonts.
  const f = {
    family: $("fontFamily"), google: $("googleFont"), download: $("fontDownload"), size: $("fontSize"),
    sizeValue: $("fontSizeValue"), weight: $("fontWeight"), lineHeight: $("fontLineHeight"), remove: $("fontRemove"),
  };

  function renderFont() {
    const font = settings.look.font;
    if (document.activeElement !== f.family) f.family.value = font.source === "system" ? font.family : "";
    if (document.activeElement !== f.google && font.source === "google") f.google.value = font.family;
    setIfIdle(f.size, font.size);
    f.sizeValue.textContent = font.size + "%";
    f.weight.value = String(font.weight);
    f.lineHeight.value = String(font.lineHeight);
  }

  f.family.addEventListener("change", () => {
    const text = f.family.value.trim();
    if (text === "" || text === "System default") {
      update((s) => { s.look.font.family = ""; s.look.font.source = "system"; });
      say("Canvas uses its own font again.");
      return;
    }
    if (!CO.fonts.validFamily(text)) {
      say("Font names can only use letters, numbers and spaces, up to three words.");
      return;
    }
    update((s) => { s.look.font.family = text; s.look.font.source = "system"; });
    say(text + " is in use if your computer has it.");
  });

  // Nothing may be awaited before the download starts: it asks Chrome for
  // permission first, and Chrome only allows that straight after a click.
  f.download.addEventListener("click", () => {
    const name = f.google.value;
    say("Downloading the font...");
    CO.fontsFetch.download(name).then(async (r) => {
      if (r.ok) await update((s) => { s.look.font.family = r.family; s.look.font.source = "google"; });
      say(r.message);
    });
  });

  f.remove.addEventListener("click", async () => {
    try {
      await CO.fontsFetch.removeAll();
      await update((s) => {
        if (s.look.font.source === "google") {
          s.look.font.family = "";
          s.look.font.source = "system";
        }
      });
      f.google.value = "";
      say("Downloaded fonts were removed.");
    } catch (err) {
      say(err.message);
    }
  });

  f.size.addEventListener("input", () => {
    const n = Number(f.size.value);
    f.sizeValue.textContent = n + "%";
    update((s) => { s.look.font.size = n; });
  });
  f.weight.addEventListener("change", () => {
    const n = Number(f.weight.value);
    update((s) => { s.look.font.weight = n; });
  });
  f.lineHeight.addEventListener("change", () => {
    const n = Number(f.lineHeight.value);
    update((s) => { s.look.font.lineHeight = n; });
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.KEYS.backgroundImage]) renderImage().catch(() => {});
    if (!changes[CO.KEYS.settings]) return;
    settings = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
    render();
  });

  CO.lookPanel = { update, say, storedBytes, getSettings: () => settings };

  buildCourseAccent();

  store.load().then((r) => {
    settings = r.settings;
    stops = settings.look.gradient.stops.map((s) => ({ ...s }));
    render();
    return renderImage();
  }).catch((err) => say(err.message));
})();
