/*
 * layoutPanel.js: the Layout section of the settings page. Each switch is
 * one flag in settings.layout; the page CSS for it lives in the selectors
 * config, so this file never knows anything about Canvas markup.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);

  const LAYOUT_LABELS = [
    ["minimalNav", "Slim main menu (icons only)"],
    ["hideLogo", "Hide the school logo"],
    ["hideHelp", "Hide the Help menu item"],
    ["hideRightSide", "Hide the right side panel"],
    ["hideBreadcrumbs", "Hide the breadcrumb trail"],
    ["focusMode", "Focus mode (only the page content)"],
    ["compact", "Compact mode (less spacing)"],
    ["backToTop", "Back to top button"],
  ];

  let settings = CO.schema.defaults();
  const boxes = {};
  const statusEl = $("layoutStatus");

  function say(text) {
    statusEl.textContent = text;
  }

  // One change at a time, each on top of the freshest stored settings, so
  // a switch flipped here never undoes one flipped in the popup.
  let chain = Promise.resolve();
  function update(change, message) {
    chain = chain.then(async () => {
      const { settings: current } = await store.load();
      change(current);
      await store.save(current);
      settings = current;
      render();
      if (message) say(message);
    }).catch((err) => say(err.message));
    return chain;
  }

  for (const [flag, label] of LAYOUT_LABELS) {
    const row = document.createElement("div");
    row.className = "row";
    const l = document.createElement("label");
    l.htmlFor = "layout_" + flag;
    l.textContent = label;
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("role", "switch");
    box.id = "layout_" + flag;
    box.addEventListener("change", () => update((s) => { s.layout[flag] = box.checked; }));
    row.append(l, box);
    $("layoutRows").append(row);
    boxes[flag] = box;
  }
  $("resetLayout").addEventListener("click", () => {
    store.reset("layout").then((next) => {
      settings = next;
      render();
      say("Layout is back to normal.");
    }, (err) => say(err.message));
  });

  // Privacy mode, in the same file because it is the same kind of switch.
  const privacy = {
    enabled: $("privacyEnabled"), names: $("privacyNames"), grades: $("privacyGrades"), blur: $("privacyBlur"),
  };
  privacy.enabled.addEventListener("change", () => update((s) => { s.privacy.enabled = privacy.enabled.checked; },
    privacy.enabled.checked ? "Privacy mode is on." : "Privacy mode is off."));
  privacy.names.addEventListener("change", () => update((s) => { s.privacy.blurNames = privacy.names.checked; }));
  privacy.grades.addEventListener("change", () => update((s) => { s.privacy.blurGrades = privacy.grades.checked; }));
  privacy.blur.addEventListener("change", () => update((s) => { s.privacy.blurAmount = Number(privacy.blur.value); }));
  $("resetPrivacy").addEventListener("click", () => {
    store.reset("privacy").then((next) => {
      settings = next;
      render();
      say("Privacy mode is back to normal.");
    }, (err) => say(err.message));
  });

  function render() {
    for (const [flag] of LAYOUT_LABELS) boxes[flag].checked = settings.layout[flag] === true;
    privacy.enabled.checked = settings.privacy.enabled;
    privacy.names.checked = settings.privacy.blurNames;
    privacy.grades.checked = settings.privacy.blurGrades;
    if (document.activeElement !== privacy.blur) privacy.blur.value = String(settings.privacy.blurAmount);
  }

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[CO.KEYS.settings]) return;
    settings = CO.schema.validate(CO.schema.migrate(changes[CO.KEYS.settings].newValue).value).value;
    render();
  });

  CO.layoutPanel = { render, update, say, get settings() { return settings; } };
  store.load().then((r) => {
    settings = r.settings;
    render();
  }, (err) => say(err.message));
})();
