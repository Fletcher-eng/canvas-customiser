/*
 * profilesPanel.js: the Profiles section. A profile is a saved look the
 * student can switch to with one click; switching never drops unsaved
 * changes without asking first.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const $ = (id) => document.getElementById(id);
  const statusEl = $("profileStatus");
  const listEl = $("profileList");

  const NAMES = { enabled: "Easel on or off", theme: "Colours", appearance: "Dark mode", widgets: "Widgets", pet: "Pet",
    activeThemeId: "Theme", look: "Look", grades: "Grades", layout: "Layout", privacy: "Privacy", shortcuts: "Shortcuts", bookmarks: "Bookmarks" };
  const plainNames = (keys) => keys.map((k) => NAMES[k] || k).join(", ");

  const ps = CO.profiles.createStore(ext.storage.local, async () => (await store.load()).settings, (s) => store.save(s));

  function say(text) {
    statusEl.textContent = text;
  }

  // Shared with the popup: asks before unsaved changes are lost.
  async function switchWithCheck(profiles, id, name) {
    let r = await profiles.switchTo(id);
    if (!r.ok) {
      const ok = window.confirm("You changed " + plainNames(r.dirty) + " since you last saved this profile. Switch to " + name + " anyway and lose those changes?");
      if (!ok) return false;
      r = await profiles.switchTo(id, { force: true });
    }
    return r.ok;
  }

  function button(text, label, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", () => Promise.resolve().then(onClick).catch((err) => say(err.message)));
    return b;
  }

  function badge(text) {
    const s = document.createElement("span");
    s.className = "badge";
    s.textContent = text;
    return s;
  }

  async function render() {
    const [{ settings }, list] = await Promise.all([store.load(), ps.list()]);
    listEl.replaceChildren();
    if (!list.length) {
      const li = document.createElement("li");
      li.className = "help";
      li.textContent = "No profiles yet. Save your current setup to make one.";
      listEl.append(li);
      return;
    }
    for (const p of list) {
      const li = document.createElement("li");
      li.className = "profile";
      li.dataset.id = p.id;
      const name = document.createElement("strong");
      name.textContent = p.name;
      li.append(name);
      if (settings.profile.activeId === p.id) {
        li.append(" ", badge("Active"));
        if (CO.profiles.diff(settings, p.settings).length) li.append(" ", badge("Modified"));
      }
      li.append(" ",
        button("Switch", "Switch to " + p.name, async () => {
          if (await switchWithCheck(ps, p.id, p.name)) say("Switched to " + p.name + ".");
        }),
        button("Update from current setup", "Update " + p.name + " from current setup", async () => {
          await ps.update(p.id);
          say(p.name + " now holds your current setup.");
        }),
        button("Rename", "Rename " + p.name, async () => {
          const next = window.prompt("New name for " + p.name, p.name);
          if (next === null) return;
          await ps.rename(p.id, next);
          say("Renamed.");
        }),
        button("Duplicate", "Duplicate " + p.name, async () => {
          await ps.duplicate(p.id);
          say(p.name + " was copied.");
        }),
        button("Delete", "Delete " + p.name, async () => {
          if (!window.confirm("Delete the profile " + p.name + "? Your current setup stays as it is.")) return;
          await ps.remove(p.id);
          say(p.name + " was deleted.");
        }));
      listEl.append(li);
    }
  }

  $("saveProfile").addEventListener("click", async () => {
    try {
      const name = $("profileName").value;
      await ps.save(name);
      $("profileName").value = "";
      say("Your current setup was saved as " + (name.trim() || "Profile") + ".");
    } catch (err) {
      say(err.message);
    }
  });

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && (changes[CO.KEYS.settings] || changes[CO.KEYS.profiles])) render().catch(() => {});
  });

  CO.profilesPanel = { render, switchWithCheck };
  render().catch(() => {});
})();
