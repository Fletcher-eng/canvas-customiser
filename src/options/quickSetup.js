/*
 * quickSetup.js: a gentle start. Once after install a quiet banner at the
 * top of the settings page offers one short screen with four choices: a
 * look, dark mode, a starting layout and the school's colours. Nothing is
 * forced: "Not now" hides it for good, the popup's "Set up Easel" link opens
 * it again, and Reset everything brings the banner back, because the
 * "done" mark lives in settings (settings.setup, a small object core only
 * stores).
 *
 * choose() is pure, so what Apply writes has Node tests.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.quickSetup) return;

  const LOOKS = ["calm", "minimal", "cosy", "vivid", "glass"];
  const DARK = ["off", "on", "device"];
  const LAYOUTS = ["band", "rail", "none"];
  const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

  function newId(taken, random) {
    for (;;) {
      let s = "";
      for (let i = 0; i < 8; i++) s += ID_CHARS[Math.min(35, Math.floor(random() * 36))];
      if (!taken.has(s)) {
        taken.add(s);
        return s;
      }
    }
  }

  function done(settings) {
    return Boolean(settings && settings.setup && settings.setup.done === true);
  }

  // The four choices written onto a copy of settings. Unknown choices
  // change nothing. A starter layout goes below any widgets already there,
  // so nothing the student made is lost.
  function choose(settings, c, random = Math.random) {
    const s = JSON.parse(JSON.stringify(settings));
    const L = CO.widgetLooks;
    if (LOOKS.includes(c.look)) L.apply(s.widgets, c.look, L.resolve(s.widgets));
    if (c.dark === "off" || c.dark === "on") s.appearance.mode = c.dark;
    if (c.dark === "device") {
      s.appearance.mode = "schedule";
      s.appearance.schedule.kind = "device";
    }
    if (c.layout === "band" || c.layout === "rail") {
      const items = s.widgets.items;
      const taken = new Set(items.map((i) => i.id));
      const bottom = (rail) => items.filter((i) => Boolean(i.rail) === rail).reduce((m, i) => Math.max(m, i.row + i.rows), 0);
      const below = { band: bottom(false), rail: bottom(true) };
      for (const t of L.STARTERS[c.layout]) {
        if (items.length >= CO.schema.MAX_WIDGETS) break;
        items.push({
          id: newId(taken, random), type: t.type, col: t.col, row: t.row + below[t.rail ? "rail" : "band"], cols: t.cols, rows: t.rows,
          rail: Boolean(t.rail), showOn: "dashboard", opacity: 1, config: JSON.parse(JSON.stringify(t.config || {})),
        });
      }
      s.widgets.enabled = true;
    }
    if (typeof c.school === "boolean") s.appearance.keepSchoolColours = c.school;
    s.setup = { done: true };
    return s;
  }

  CO.quickSetup = { LOOKS, DARK, LAYOUTS, choose, done };
  if (typeof document === "undefined" || !document.getElementById("quickSetup")) return;

  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);
  const banner = $("setupBanner");
  const screen = $("quickSetup");
  const statusEl = $("setupStatus");
  const L = CO.widgetLooks;
  const WORDS = { calm: "Quiet and clear", minimal: "Lines only", cosy: "Rounder, softly tinted", vivid: "Colour and motion", glass: "See through" };

  function make(tag, props, text) {
    const el = document.createElement(tag);
    Object.assign(el, props || {});
    if (text !== undefined) el.textContent = text;
    return el;
  }

  // Small live samples: one real widget box per look, drawn with the real
  // widget styles in a shadow root that shares one style sheet.
  let sheet = null;
  function sample(name) {
    const host = make("div", { className: "setupSample" });
    host.setAttribute("aria-hidden", "true");
    const root = CO.attachRoot(host);
    try {
      if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(CO.widgetStyles + "\n.box{height:92px;overflow:hidden}.frame{zoom:.9}.body{padding:2px 10px 8px;overflow:hidden}.sRow{display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0;white-space:nowrap;overflow:hidden}.sRow .pShape{flex:none}.sRow span{overflow:hidden;text-overflow:ellipsis}");
      }
      root.adoptedStyleSheets = [sheet];
    } catch (_) {
      root.append(make("style", {}, CO.widgetStyles));
    }
    const look = L.resolve(L.apply({}, name));
    const frame = make("div", { className: "frame" });
    for (const [k, v] of Object.entries(L.frameAttrs(look))) frame.dataset[k] = v;
    Object.assign(frame.dataset, { radius: look.radius, style: look.style, density: look.density, motion: "off", see: look.opacity < 100 ? "1" : "0" });
    frame.style.setProperty("--wop", look.opacity + "%");
    if (look.opacity < 100 && look.blur > 0) frame.style.setProperty("--wbf", "blur(" + look.blur + "px)");
    const box = make("section", { className: "box" });
    box.dataset.radius = look.radius;
    box.dataset.style = look.style;
    const bar = make("div", { className: "bar" });
    const icon = make("span", { className: "typeIcon" });
    icon.append(CO.widgets.icon(document, "todo"));
    bar.append(icon, make("span", { className: "title" }, "To do"));
    const body = make("div", { className: "body" });
    for (const [t, c] of [["Lab notes", "#3e7c6b"], ["Essay", "#6b5b95"]]) {
      const row = make("div", { className: "sRow" });
      const dot = make("span", { className: "todoDot" });
      dot.style.setProperty("--dot", c);
      row.append(dot, make("span", {}, t));
      body.append(row);
    }
    if (look.progress) {
      const p = make("div", { className: "sRow" });
      p.style.setProperty("--dot", "#3e7c6b");
      p.append(CO.progress.build(document, CO.progress.shape(look.ringShape, 2, 3)));
      body.prepend(p);
    }
    box.append(bar, body);
    frame.append(box);
    root.append(frame);
    return host;
  }

  function radios(boxId, name, list, words, extra) {
    const box = $(boxId);
    for (const v of list) {
      const card = make("label", { className: "setupChoice" });
      const input = make("input", { type: "radio", name, value: v, id: name + "_" + v });
      card.append(input);
      if (extra) card.append(extra(v));
      card.append(make("strong", {}, words[v][0]));
      if (words[v][1]) card.append(make("span", {}, words[v][1]));
      box.append(card);
    }
  }

  radios("setupLooks", "setupLook", LOOKS, Object.fromEntries(LOOKS.map((n) => [n, [L.NAMES[n], WORDS[n]]])), sample);
  radios("setupDark", "setupDark", DARK, { off: ["Off"], on: ["On"], device: ["Follow my device"] });
  radios("setupLayout", "setupLayout", LAYOUTS, { band: ["Top band", "Clock, Next due, To do and Courses above Canvas"], rail: ["Right rail", "Clock and Courses above, Next due and To do beside Canvas"], none: ["Nothing yet", "Add widgets later on the dashboard"] });

  const pick = (name) => {
    const hit = document.querySelector('input[name="' + name + '"]:checked');
    return hit ? hit.value : "";
  };

  // The screen starts from what is saved now, so Apply with no changes
  // changes nothing but the "done" mark.
  function fill(settings) {
    const look = L.resolve(settings.widgets);
    const set = (name, v) => {
      const el = document.querySelector('input[name="' + name + '"][value="' + v + '"]');
      if (el) el.checked = true;
    };
    set("setupLook", LOOKS.includes(look.name) ? look.name : "calm");
    const a = settings.appearance;
    set("setupDark", a.mode === "schedule" && a.schedule.kind === "device" ? "device" : a.mode === "on" ? "on" : "off");
    set("setupLayout", "none");
    const none = document.querySelector('#setupLayout input[value="none"]');
    if (none) none.closest("label").querySelector("strong").textContent = settings.widgets.items.length ? "Keep what I have" : "Nothing yet";
    $("setupSchool").checked = a.keepSchoolColours !== false;
  }

  async function open() {
    const { settings } = await store.load();
    fill(settings);
    banner.hidden = true;
    screen.hidden = false;
    screen.scrollIntoView({ block: "start" });
    $("quickSetupHeading").focus();
  }

  async function finish(apply) {
    try {
      const { settings } = await store.load();
      const next = apply
        ? choose(settings, { look: pick("setupLook"), dark: pick("setupDark"), layout: pick("setupLayout"), school: $("setupSchool").checked })
        : { ...settings, setup: { done: true } };
      await store.save(next);
      screen.hidden = true;
      banner.hidden = true;
      statusEl.textContent = apply ? "Easel is set up. Everything here can be changed later in Settings." : "Quick setup is put away. Open it again from the Easel popup any time.";
      statusEl.hidden = false;
      statusEl.focus();
    } catch (err) {
      statusEl.hidden = false;
      statusEl.textContent = err.message;
    }
  }

  $("setupStart").addEventListener("click", () => open().catch(() => {}));
  $("setupLater").addEventListener("click", () => finish(false));
  $("setupNotNow").addEventListener("click", () => finish(false));
  $("setupApply").addEventListener("click", () => finish(true));

  // A reset brings the banner back while the page is open.
  CO.ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[CO.KEYS.settings]) return;
    const v = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
    if (screen.hidden) banner.hidden = done(v);
  });

  store.load().then(({ settings }) => {
    if (location.hash === "#setup") open().catch(() => {});
    else banner.hidden = done(settings);
  }, () => {});
})();
