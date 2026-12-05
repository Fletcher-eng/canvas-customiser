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
    ["hideCanvasTodo", "Hide Canvas's own To Do list when an Easel To do widget is showing"],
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

  // Shortcuts. The page shortcut listener reads the same settings.
  const ACTION_LABELS = [
    ["search", "Search"],
    ["privacy", "Privacy mode"],
    ["focus", "Focus mode"],
    ["edit", "Edit widgets"],
    ["top", "Back to top"],
  ];
  const nameOf = (action) => ACTION_LABELS.find((a) => a[0] === action)[1];
  const isMac = /Mac|iPhone|iPad|iPod/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "");
  const shortcutBoxes = {};
  const changeButtons = {};
  const shortcutStatus = $("shortcutStatus");
  let listening = null;

  function shown(text) {
    return CO.keys.format(CO.keys.parse(text), isMac);
  }

  function stopListening() {
    if (!listening) return;
    document.removeEventListener("keydown", listening.onKey, true);
    changeButtons[listening.action].removeEventListener("blur", listening.onBlur);
    changeButtons[listening.action].textContent = "Change";
    listening = null;
  }

  function startListening(action) {
    stopListening();
    shortcutStatus.textContent = "Press the new keys for " + nameOf(action) + ", or Escape to stop.";
    changeButtons[action].textContent = "Press keys";
    const onKey = (e) => {
      // Bare modifiers are the start of a combo, not the combo.
      if (["Shift", "Control", "Alt", "Meta", "AltGraph", "OS"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      stopListening();
      if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        shortcutStatus.textContent = "Nothing was changed.";
        return;
      }
      const combo = CO.keys.fromEvent(e, isMac);
      if (!combo) {
        const why = CO.keys.reserved(CO.keys.eventText(e, isMac));
        shortcutStatus.textContent = (why || "Use Ctrl, Alt or an F key in the shortcut.") + " Nothing was changed.";
        return;
      }
      const other = ACTION_LABELS.find(([a]) => a !== action && CO.keys.normalise(settings.shortcuts[a]) === combo);
      if (other) {
        shortcutStatus.textContent = shown(combo) + " is already used by " + other[1] + ". Nothing was changed.";
        return;
      }
      update((s) => { s.shortcuts[action] = combo; }).then(() => {
        shortcutStatus.textContent = nameOf(action) + " is now " + shown(combo) + ".";
      });
    };
    // Leaving the button means the student went elsewhere, so the next key
    // belongs to whatever they clicked.
    const onBlur = () => {
      stopListening();
      shortcutStatus.textContent = "Nothing was changed.";
    };
    listening = { action, onKey, onBlur };
    document.addEventListener("keydown", onKey, true);
    changeButtons[action].addEventListener("blur", onBlur);
  }

  for (const [action, label] of ACTION_LABELS) {
    const row = document.createElement("div");
    row.className = "row";
    const l = document.createElement("label");
    l.htmlFor = "shortcut_" + action;
    l.textContent = label;
    const box = document.createElement("input");
    box.type = "text";
    box.id = "shortcut_" + action;
    box.readOnly = true;
    box.placeholder = "Off";
    box.className = "shortcutBox";
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = "Change";
    change.setAttribute("aria-label", "Change " + label + " shortcut");
    change.addEventListener("click", () => startListening(action));
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear";
    clear.setAttribute("aria-label", "Clear " + label + " shortcut");
    clear.addEventListener("click", () => {
      stopListening();
      update((s) => { s.shortcuts[action] = ""; }, "").then(() => {
        shortcutStatus.textContent = label + " has no shortcut now.";
      });
    });
    row.append(l, box, change, clear);
    $("shortcutRows").append(row);
    shortcutBoxes[action] = box;
    changeButtons[action] = change;
  }
  $("resetShortcuts").addEventListener("click", () => {
    stopListening();
    store.reset("shortcuts").then((next) => {
      settings = next;
      render();
      shortcutStatus.textContent = "Shortcuts are back to normal.";
    }, (err) => { shortcutStatus.textContent = err.message; });
  });

  function renderShortcuts() {
    for (const [action] of ACTION_LABELS) shortcutBoxes[action].value = shown(settings.shortcuts[action]);
    const groups = CO.keys.conflicts(settings.shortcuts);
    $("shortcutConflicts").textContent = groups.map((g) => {
      const names = g.map(nameOf);
      return names.join(" and ") + " use the same keys, " + shown(settings.shortcuts[g[0]]) + ". Only " + names[0] + " will run.";
    }).join(" ");
  }

  // Bookmarks: add, rename, move and delete, each one checked by the same
  // rules as settings, so a bad link never reaches storage.
  const bookmarkStatus = $("bookmarkStatus");
  const bookmarkList = $("bookmarkList");

  function sayBookmark(text) {
    bookmarkStatus.textContent = text;
  }

  $("addBookmark").addEventListener("click", () => {
    const title = CO.schema.bookmarkTitle($("bookmarkTitle").value);
    const url = $("bookmarkUrl").value.trim();
    if (!title) {
      sayBookmark("Give the bookmark a title.");
      return;
    }
    if (!CO.schema.validBookmarkUrl(url)) {
      sayBookmark("Use an address that starts with https:// or with / for a Canvas page. Nothing was saved.");
      return;
    }
    if (settings.bookmarks.length >= CO.schema.MAX_BOOKMARKS) {
      sayBookmark("You have 50 bookmarks, the most there can be.");
      return;
    }
    update((s) => {
      const ids = new Set(s.bookmarks.map((b) => b.id));
      let id = CO.wutil.newId();
      while (ids.has(id)) id = CO.wutil.newId();
      s.bookmarks.push({ id, title, url });
    }).then(() => {
      $("bookmarkTitle").value = "";
      $("bookmarkUrl").value = "";
      sayBookmark(title + " was added.");
    });
  });

  function moveBookmark(id, step) {
    update((s) => {
      const i = s.bookmarks.findIndex((b) => b.id === id);
      const j = i + step;
      if (i < 0 || j < 0 || j >= s.bookmarks.length) return;
      const [b] = s.bookmarks.splice(i, 1);
      s.bookmarks.splice(j, 0, b);
    });
  }

  function smallButton(text, label, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    return b;
  }

  function renderBookmarks() {
    // Leave the list alone while a title is being typed.
    if (bookmarkList.contains(document.activeElement) && document.activeElement.type === "text") return;
    bookmarkList.replaceChildren();
    if (!settings.bookmarks.length) {
      const li = document.createElement("li");
      li.className = "help";
      li.textContent = "No bookmarks yet.";
      bookmarkList.append(li);
      return;
    }
    settings.bookmarks.forEach((b, i) => {
      const li = document.createElement("li");
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 60;
      input.value = b.title;
      input.setAttribute("aria-label", "Title of " + b.title);
      input.addEventListener("change", () => {
        const t = CO.schema.bookmarkTitle(input.value);
        if (!t) {
          sayBookmark("A bookmark needs a title.");
          input.value = b.title;
          return;
        }
        update((s) => {
          const hit = s.bookmarks.find((x) => x.id === b.id);
          if (hit) hit.title = t;
        });
      });
      const where = document.createElement("span");
      where.className = "help";
      where.textContent = b.url;
      const up = smallButton("Up", "Move " + b.title + " up", () => moveBookmark(b.id, -1));
      up.disabled = i === 0;
      const down = smallButton("Down", "Move " + b.title + " down", () => moveBookmark(b.id, 1));
      down.disabled = i === settings.bookmarks.length - 1;
      const del = smallButton("Delete", "Delete " + b.title, () => {
        update((s) => { s.bookmarks = s.bookmarks.filter((x) => x.id !== b.id); }).then(() => sayBookmark(b.title + " was deleted."));
      });
      li.append(input, where, up, down, del);
      bookmarkList.append(li);
    });
  }
  $("resetBookmarks").addEventListener("click", () => {
    if (settings.bookmarks.length && !confirm("Delete every bookmark?")) return;
    store.reset("bookmarks").then((next) => {
      settings = next;
      render();
      sayBookmark("Bookmarks are back to normal.");
    }, (err) => sayBookmark(err.message));
  });

  function render() {
    renderShortcuts();
    renderBookmarks();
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
