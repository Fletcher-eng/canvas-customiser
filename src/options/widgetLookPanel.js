/*
 * widgetLookPanel.js: the Widget look group of the settings page. The five
 * looks and a live sample come first; the many fine controls sit in Fine
 * tune sections that stay closed until opened, so the page is not a wall of
 * settings. Every rule about what a value may be lives in looks.js, the
 * same file the widgets use, so the page and the widgets always agree.
 */
(function () {
  const CO = globalThis.CO;
  const L = CO.widgetLooks;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);

  const LOOK_WORDS = {
    calm: "Quiet and clear. The default.",
    minimal: "Lines only, small headers, no icons.",
    cosy: "Rounder, roomier, softly tinted.",
    vivid: "Colour icons, stripes, rings and full motion.",
    glass: "See through, with a blur behind.",
  };
  // Fine tune: [section, title, one line, controls]. A control is
  // [key, kind, label, options or range, element id, where]; where "top"
  // means a plain widgets setting rather than a look field.
  const opts = (...pairs) => pairs.map((p) => p.split("="));
  const SECTIONS = [
    ["header", "Header", "The title row of each widget.", [
      ["header", "select", "Header style", opts("bar=Full bar", "title=Title only", "hidden=Hidden until you point at it")],
      ["icons", "select", "Header icon", opts("line=Plain line icon", "chip=Coloured chip", "none=No icon")],
      ["stripe", "check", "Accent stripe along the top"],
    ]],
    ["surface", "Surface", "Corners, shadow, edges and how see through widgets are.", [
      ["radius", "select", "Corners", opts("sharp=Sharp", "soft=Soft", "round=Round", "pill=Pill"), "widgetsRadius"],
      ["style", "select", "Style", opts("flat=Flat", "outlined=Outlined", "raised=Raised", "glass=Glass", "gradient=Gradient"), "widgetsStyle"],
      ["shadow", "select", "Shadow", opts("none=None", "soft=Soft", "strong=Strong")],
      ["border", "select", "Border", opts("none=None", "hairline=Hairline", "strong=Strong")],
      ["opacity", "range", "Surface opacity", [60, 100, 5, "%"]],
      ["blur", "range", "Glass blur", [0, 24, 1, " px"]],
      ["sheen", "check", "Soft gradient on the surface"],
      ["tint", "check", "Soft tint of the accent colour"],
      ["density", "select", "Widget density", opts("cosy=Cosy", "comfortable=Comfortable", "roomy=Roomy"), "widgetsDensity"],
    ]],
    ["colour", "Colour", "Where the accent shows: stripes, rings and chips, never text.", [
      ["accent", "select", "Accent colour from", opts("theme=Your theme", "school=Your school's colour", "custom=A colour you pick")],
      ["accentColour", "colour", "Your accent colour"],
      ["rings", "check", "Rings and gauges"],
      ["dueStyle", "select", "Due times", opts("quiet=Plain words, colour only when overdue or today", "chips=Coloured chips")],
    ]],
    ["text", "Text", "Text size inside widgets. Canvas itself is not changed.", [
      ["text", "select", "Widget text size", opts("small=Small", "medium=Medium", "large=Large")],
    ]],
    ["todo", "To do", "What each To do row shows, and class progress above the list.", [
      ["progress", "check", "Class progress above the list"],
      ["ringShape", "select", "Ring style", opts("ring=Ring", "donut=Donut with number", "square=Filling square", "bar=Bar", "dots=Dots", "rings=One ring per class", "none=Numbers only")],
      ["dueChips", "check", "Due chips"],
      ["points", "check", "Points"],
      ["dots", "check", "Course dots"],
      ["kinds", "check", "Kind icons"],
      ["counts", "check", "Group counts"],
      ["hideDone", "check", "Hide completed items after a day"],
    ]],
    ["clock", "Clock", "How the Clock shows the time. A clock with its own settings keeps them.", [
      ["hour12", "check", "12 hour clock"],
      ["seconds", "check", "Show seconds"],
      ["greeting", "check", "Greeting"],
      ["dateStyle", "select", "Date", opts("long=Long, like Saturday 5 December", "short=Short, like Sat 5 Dec")],
    ]],
    ["rail", "Rail", "The column of widgets beside Canvas's content, and the room made for widgets.", [
      ["railSide", "select", "Rail side", opts("right=Right of the content", "left=Left of the content")],
      ["railWidth", "range", "Rail width", [240, 420, 10, " px"], "widgetsRailWidth", "top"],
      ["railSticky", "check", "Rail follows the page as you scroll", null, "widgetsRailSticky", "top"],
      ["pushPage", "check", "Push Canvas content below widgets", null, "widgetsPushPage", "top"],
    ]],
    ["motion", "Motion", "How much moves. If your computer asks for reduced motion, widgets stay still whatever this says.", [
      ["motion", "select", "Widget motion", opts("full=Full", "calm=Calm", "off=Off"), "widgetsMotion"],
      ["enter", "check", "Fade in when shown"],
      ["lift", "check", "Lift on hover"],
      ["countUp", "check", "Numbers count up"],
      ["ringAnim", "check", "Rings and lines animate"],
    ]],
  ];

  let settings = CO.schema.defaults();
  const controls = {};
  const radios = {};
  const status = $("lookNow");

  function say(text) {
    status.textContent = text;
  }

  // One change at a time on top of the freshest stored settings, so a
  // change here never undoes one made in the popup or on the dashboard.
  let chain = Promise.resolve();
  function update(change, message) {
    chain = chain.then(async () => {
      const { settings: current } = await store.load();
      change(current.widgets);
      await store.save(current);
      settings = current;
      render(settings);
      if (message) say(message);
    }).catch((err) => say(err.message));
    return chain;
  }

  function make(tag, props, text) {
    const el = document.createElement(tag);
    Object.assign(el, props || {});
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function buildPicker() {
    const box = $("lookPicker");
    for (const name of Object.keys(L.LOOKS)) {
      const card = make("label", { className: "lookCard" });
      const input = make("input", { type: "radio", name: "widgetLook", value: name, id: "look_" + name });
      input.addEventListener("change", () => {
        if (!input.checked) return;
        update((w) => L.apply(w, name, L.resolve(w)), "The " + L.NAMES[name] + " look is on.");
      });
      card.append(input, make("strong", {}, L.NAMES[name]), make("span", {}, LOOK_WORDS[name]));
      box.append(card);
      radios[name] = input;
    }
  }

  function setValue(key, where, value) {
    update((w) => {
      if (where === "top") {
        const ok = { railWidth: () => Math.round(Number(value)), railSticky: () => Boolean(value), pushPage: () => Boolean(value) }[key];
        w[key] = ok();
      } else L.setField(w, key, value);
    });
  }

  function buildFine() {
    const box = $("fineTune");
    for (const [id, title, words, list] of SECTIONS) {
      const det = make("details", { id: "fine_" + id });
      const sum = make("summary");
      sum.append(make("strong", {}, title), make("span", {}, words));
      const body = make("div", { className: "fineBody" });
      for (const [key, kind, label, extra, elId, where] of list) {
        const row = make("div", { className: "row" });
        const cid = elId || "look_" + key;
        const lab = make("label", { htmlFor: cid }, label);
        let c;
        if (kind === "select") {
          c = make("select", { id: cid });
          for (const [v, t] of extra) c.append(make("option", { value: v }, t));
          c.addEventListener("change", () => setValue(key, where, c.value));
          row.append(lab, c);
        } else if (kind === "check") {
          c = make("input", { type: "checkbox", id: cid });
          c.setAttribute("role", "switch");
          c.addEventListener("change", () => setValue(key, where, c.checked));
          row.append(lab, c);
        } else if (kind === "range") {
          const [min, max, step, unit] = extra;
          c = make("input", { type: "range", id: cid, min, max, step });
          const out = make("output", { id: cid + "Value", htmlFor: cid });
          c.setAttribute("aria-describedby", out.id);
          c.unit = unit;
          c.out = out;
          c.addEventListener("input", () => {
            out.textContent = c.value + unit;
            setValue(key, where, Number(c.value));
          });
          row.append(lab, c, out);
        } else {
          c = make("input", { type: "color", id: cid });
          c.addEventListener("input", () => setValue(key, where, c.value));
          row.append(lab, c);
        }
        controls[key] = { el: c, kind, where };
        body.append(row);
      }
      det.append(sum, body);
      box.append(det);
    }
  }

  // The sample: two real widget boxes drawn with the real widget styles in
  // their own shadow root, so what you see is what the dashboard shows.
  let sample = null;
  function buildSample() {
    const host = $("lookSample");
    const root = CO.attachRoot(host);
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CO.widgetStyles + "\n.sampleGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}.sampleGrid .box{min-height:170px}");
      root.adoptedStyleSheets = [sheet];
    } catch (_) {
      const style = make("style", {}, CO.widgetStyles);
      root.append(style);
    }
    const W = CO.widgets;
    const frame = make("div", { className: "frame" });
    const grid = make("div", { className: "sampleGrid" });
    const box = (type, title, body, chip) => {
      const b = make("section", { className: "box" });
      b.setAttribute("aria-hidden", "true");
      const bar = make("div", { className: "bar" });
      const icon = make("span", { className: "typeIcon" });
      icon.append(W.icon(document, type));
      bar.append(icon, make("span", { className: "title" }, title));
      if (chip) bar.append(make("span", { className: "chip" }, chip));
      const bodyEl = make("div", { className: "body" });
      bodyEl.append(body);
      b.append(bar, bodyEl);
      return b;
    };
    const due = make("ul", { className: "dueList" });
    for (const [u, t, c, left, f] of [["overdue", "Late worksheet", "Biology", "Overdue", 1], ["today", "Lab write up", "Chemistry", "3h 10m", 0.2], ["later", "Essay draft", "History", "5d 2h", 0.7]]) {
      const li = make("li", { className: "dueRow todoRow urgency-" + u });
      const ring = W.ring(document, 30, 4);
      ring.set(f);
      const holder = make("span", { className: "dueRing" });
      holder.append(ring.el);
      const main = make("div", { className: "todoMain" });
      main.append(make("span", { className: "dueTitle todoTitle" }, t), make("div", { className: "todoCourse" }, c));
      li.append(holder, main, make("span", { className: "badge dueLeft" }, left));
      due.append(li);
    }
    const clock = make("div", { className: "clock" });
    const top = make("div", { className: "clockTop" });
    top.append(make("span", { className: "clockDot" }), make("span", { className: "clockGreet" }, "Good morning"));
    const bar = make("div", { className: "dayBar" });
    const fill = make("span", { className: "dayFill" });
    fill.style.transform = "scaleX(.4)";
    bar.append(fill);
    clock.append(top, make("div", { className: "clockTime" }, "9:41"), make("div", { className: "clockDate muted" }, "Saturday, 5 December"), bar);
    grid.append(box("nextDue", "Next due", due, "3 open"), box("clock", "Clock", clock));
    frame.append(grid);
    root.append(frame);
    sample = frame;
  }

  // The sample takes the same attributes the overlay puts on the real frame.
  function paintSample(look) {
    if (!sample) return;
    const f = sample;
    for (const [k, v] of Object.entries(L.frameAttrs(look))) f.dataset[k] = v;
    f.dataset.radius = look.radius;
    f.dataset.style = look.style;
    f.dataset.density = look.density;
    f.dataset.motion = "off";
    const accent = L.accentCss(look);
    if (accent) f.style.setProperty("--wa", accent);
    else f.style.removeProperty("--wa");
    f.dataset.see = look.opacity < 100 ? "1" : "0";
    f.style.setProperty("--wop", look.opacity + "%");
    if (look.opacity < 100 && look.blur > 0) f.style.setProperty("--wbf", "blur(" + look.blur + "px) saturate(1.5)");
    else f.style.removeProperty("--wbf");
    for (const b of f.querySelectorAll(".box")) {
      b.dataset.radius = look.radius;
      b.dataset.style = look.style;
    }
  }

  function render(next) {
    settings = next;
    const w = settings.widgets;
    const look = L.resolve(w);
    for (const [name, r] of Object.entries(radios)) r.checked = look.name === name;
    for (const [key, c] of Object.entries(controls)) {
      const v = c.where === "top" ? w[key] : look[key];
      if (document.activeElement === c.el) continue;
      if (c.kind === "check") c.el.checked = Boolean(v);
      else if (c.kind === "colour") c.el.value = v || "#0374b5";
      else c.el.value = String(v);
      if (c.el.out) c.el.out.textContent = c.el.value + c.el.unit;
    }
    controls.accentColour.el.disabled = look.accent !== "custom";
    controls.blur.el.disabled = look.opacity >= 100;
    $("tryCalm").hidden = !(look.legacy === "kept");
    if (!status.textContent || /^Current look/.test(status.textContent)) say("Current look: " + L.NAMES[look.name] + ".");
    paintSample(look);
  }

  buildPicker();
  buildFine();
  buildSample();

  $("resetLook").addEventListener("click", () => {
    update((w) => L.apply(w, "calm", L.resolve(w)), "The look is back to Calm.");
  });
  $("tryCalmButton").addEventListener("click", () => {
    update((w) => L.apply(w, "calm", L.resolve(w)), "The Calm look is on. Pick another look above any time.");
  });
  // Export and import follow the theme file rules: plain JSON, 4 KB at
  // most, unknown keys dropped, checked by looks.js.
  $("exportLook").addEventListener("click", () => {
    const blob = new Blob([L.exportLook(settings.widgets)], { type: "application/json" });
    const a = make("a", { href: URL.createObjectURL(blob), download: "easelLook.json" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say("The look was saved as easelLook.json.");
  });
  const file = $("importLookFile");
  $("importLook").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    if (f.size > 4096) {
      say("That file is too big for a look (4 KB at most).");
      return;
    }
    const got = L.importLook(await f.text());
    if (!got.ok) {
      say(got.error);
      return;
    }
    update((w) => L.applyImport(w, got), "The look was imported.");
  });

  // Look codes: the same fields as a look file, as a line of text.
  CO.shareCodes.panel({
    mount: $("lookCodeBox"),
    what: "look",
    say,
    copy: async () => CO.shareCodes.lookCode((await store.load()).settings.widgets),
    check: async (text) => {
      const r = await CO.shareCodes.readLook(text);
      if (!r.ok) return r;
      const c = CO.shareCodes.lookChanges(settings.widgets, r.look);
      if (!c.count) return { ok: false, error: "That look is the same as yours. Nothing to change." };
      return {
        ok: true,
        summary: "This code sets the " + c.name + " look and changes " + c.count + (c.count === 1 ? " setting." : " settings."),
        apply: async () => {
          await update((w) => L.applyImport(w, r.look));
          return "The look from the code is on.";
        },
      };
    },
  });

  CO.ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[CO.KEYS.settings]) return;
    const v = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value);
    render(v.value);
  });
  store.load().then((r) => render(r.settings), () => {});
  CO.widgetLookPanel = { render };
})();
