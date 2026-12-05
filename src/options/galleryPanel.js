/*
 * galleryPanel.js: the theme gallery at the top of the Themes section. Every
 * theme is drawn as a tiny Canvas page in its own colours, made of plain
 * boxes, so the student sees the look before using it. Search, tag chips
 * and favourites only hide cards; nothing here is fetched, and favourites
 * stay on this device.
 */
(function () {
  const CO = globalThis.CO;
  const ext = CO.ext;
  const store = CO.getStore();
  const lib = CO.themeLib.createLibrary(ext.storage.local);
  const G = CO.galleryThemes;
  const $ = (id) => document.getElementById(id);

  const list = $("stockThemes");
  const search = $("gallerySearch");
  const chips = $("galleryTags");
  const countEl = $("galleryCount");
  const statusEl = $("themeStatus");
  const surprise = $("gallerySurprise");
  const undo = $("galleryUndo");
  const more = $("galleryMore");

  const FAVS = "Favourites";
  // Three calm rows to start with, so the rest of the section is not pushed
  // a long way down; a search, a tag or Show all brings every match.
  const FIRST = 9;
  let expanded = false;
  let tag = "All";
  let favs = [];
  let activeId = null;
  let undoSnap = null;
  const items = G.list();

  function say(text) {
    statusEl.textContent = text;
  }

  function make(tagName, cls, text) {
    const e = document.createElement(tagName);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(text, label, onClick) {
    const b = make("button", "", text);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", () => {
      Promise.resolve().then(onClick).catch((err) => say(err.message));
    });
    return b;
  }

  // The theme's own colours, worked out the way Canvas would get them, so
  // the little page matches what Use paints.
  function paletteOf(theme) {
    return CO.themes.lightPalette(CO.themeLib.applyToSettings(CO.schema.defaults(), theme));
  }

  // A tiny Canvas page: the dark menu on the left, a header, two cards
  // with a coloured top and a few lines of text, and one button. It is a
  // picture, so screen readers skip it; the name says what it is.
  function mini(theme) {
    const p = paletteOf(theme);
    const m = make("div", "mini");
    m.setAttribute("aria-hidden", "true");
    const vars = { bg: p.bg, surface: p.surface, nav: p.nav, onNav: p.onNav, accent: p.accent, text: p.text, muted: p.textMuted, border: p.border, header: p.header };
    for (const [k, v] of Object.entries(vars)) m.style.setProperty("--m-" + k, v);
    const nav = make("div", "mNav");
    for (let i = 0; i < 4; i++) nav.append(make("i"));
    const body = make("div", "mBody");
    const head = make("div", "mHead");
    head.append(make("b"), make("span", "mBtn"));
    const cards = make("div", "mCards");
    for (let i = 0; i < 2; i++) {
      const c = make("div", "mCard");
      c.append(make("i", "mTop"), make("i", "mLine"), make("i", "mLine short"));
      cards.append(c);
    }
    body.append(head, cards);
    m.append(nav, body);
    return m;
  }

  // The gallery finds a theme by its own id or by the saved "stock" id.
  const isActive = (item) => {
    const hit = activeId ? G.get(activeId) : null;
    return Boolean(hit && hit.id === item.id);
  };

  // Saved as "stock" plus the name, the id the settings page always used,
  // so profiles and backups made before the gallery still match.
  async function use(item, note) {
    const { settings } = await store.load();
    const next = CO.themeLib.applyToSettings(settings, item.theme);
    next.activeThemeId = CO.themeLib.stockId(item.theme);
    await store.save(next);
    activeId = next.activeThemeId;
    say(note || item.name + " is on.");
    draw();
  }

  // Remix: a copy in My themes, put on at once, then straight to the
  // colour editor so the student can change it.
  async function remix(item) {
    const taken = (await lib.list()).map((x) => x.theme.name);
    const copy = JSON.parse(JSON.stringify(item.theme));
    copy.name = CO.gallery.remixName(item.name, taken);
    const id = await lib.save(copy);
    const { settings } = await store.load();
    const next = CO.themeLib.applyToSettings(settings, copy);
    next.activeThemeId = id;
    await store.save(next);
    activeId = id;
    draw();
    say(copy.name + " is on and saved in My themes. Change its colours below.");
    const colours = $("coloursHeading");
    if (colours) {
      colours.tabIndex = -1;
      colours.scrollIntoView({ block: "start" });
      colours.focus({ preventScroll: true });
    }
  }

  async function share(item) {
    const code = await CO.shareCodes.themeCode(CO.themeLib.applyToSettings(CO.schema.defaults(), item.theme), item.name);
    const box = $("code_themeText");
    try {
      await navigator.clipboard.writeText(code);
      if (box) box.value = code;
      say("The code for " + item.name + " was copied. Send it to a friend to paste in Share with a code.");
    } catch (_) {
      if (box) {
        box.value = code;
        box.focus();
        box.select();
      }
      say("The code for " + item.name + " is in the Share with a code box. Select it and copy it.");
    }
  }

  async function favourite(item) {
    favs = await CO.gallery.toggleFavourite(ext.storage.local, item.id);
    say(favs.includes(item.id) ? item.name + " is in your favourites." : item.name + " was taken out of your favourites.");
    draw();
  }

  function card(item) {
    const li = make("li", "themeCard galleryCard");
    li.dataset.themeId = item.id;
    if (isActive(item)) li.dataset.active = "1";
    const top = make("div", "cardTop");
    const name = make("span", "themeName", item.name);
    const fav = favs.includes(item.id);
    const star = button(fav ? "★" : "☆", "Favourite " + item.name, () => favourite(item));
    star.className = "star";
    star.setAttribute("aria-pressed", String(fav));
    top.append(name, star);
    const tags = make("span", "cardTags", item.tags.join(", "));
    const actions = make("div", "actions");
    actions.append(
      button("Use", "Use " + item.name, () => use(item)),
      button("Remix", "Remix " + item.name, () => remix(item)),
      button("Share code", "Share code for " + item.name, () => share(item)),
    );
    li.append(mini(item.theme), top, tags, actions);
    return li;
  }

  function shown() {
    const opts = { query: search.value };
    if (tag === FAVS) opts.ids = favs;
    else if (tag !== "All") opts.tag = tag;
    return G.filter(opts);
  }

  function drawChips() {
    const names = ["All", FAVS, ...G.TAGS];
    chips.replaceChildren(...names.map((n) => {
      const b = button(n, "", () => {
        tag = n;
        draw();
      });
      b.removeAttribute("aria-label");
      b.className = "tagChip";
      b.setAttribute("aria-pressed", String(n === tag));
      return b;
    }));
  }

  function draw() {
    drawChips();
    const found = shown();
    const browsing = !search.value.trim() && tag === "All";
    const cut = browsing && !expanded && found.length > FIRST;
    list.replaceChildren(...(cut ? found.slice(0, FIRST) : found).map(card));
    more.hidden = !cut;
    more.textContent = "Show all " + found.length + " themes";
    if (found.length) {
      countEl.textContent = found.length === items.length ? items.length + " themes" : found.length + " of " + items.length + " themes";
    } else {
      countEl.textContent = tag === FAVS && !search.value.trim() ? "No favourites yet. Tap the star on a theme to keep it here." : "No themes match. Try another word.";
    }
  }

  // Focus goes to the first new card, so a keyboard user carries on from
  // where the short list ended.
  more.addEventListener("click", () => {
    expanded = true;
    draw();
    const next = list.children[FIRST] && list.children[FIRST].querySelector(".actions button");
    if (next) next.focus();
  });

  // Surprise me puts on a random theme and keeps what was there, so Undo
  // can put it back exactly, gradient and font included.
  surprise.addEventListener("click", async () => {
    try {
      const { settings } = await store.load();
      undoSnap = CO.gallery.snapshot(settings);
      const pick = G.random(settings.activeThemeId);
      await use(pick, pick.name + " is on. Undo puts your last look back.");
      undo.hidden = false;
    } catch (err) {
      say(err.message);
    }
  });

  undo.addEventListener("click", async () => {
    if (!undoSnap) return;
    try {
      const { settings } = await store.load();
      const next = CO.gallery.restore(settings, undoSnap);
      undoSnap = null;
      await store.save(next);
      activeId = next.activeThemeId;
      undo.hidden = true;
      surprise.focus();
      say("Your last look is back.");
      draw();
    } catch (err) {
      say(err.message);
    }
  });

  search.addEventListener("input", draw);

  ext.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[CO.gallery.FAV_KEY]) favs = CO.gallery.cleanFavourites(changes[CO.gallery.FAV_KEY].newValue);
    if (changes[CO.KEYS.settings]) {
      const v = CO.schema.read(changes[CO.KEYS.settings].newValue);
      if (v.activeThemeId === activeId && !changes[CO.gallery.FAV_KEY]) return;
      activeId = v.activeThemeId;
    }
    if (changes[CO.gallery.FAV_KEY] || changes[CO.KEYS.settings]) draw();
  });

  async function start() {
    activeId = (await store.load()).settings.activeThemeId;
    favs = await CO.gallery.readFavourites(ext.storage.local);
    draw();
  }

  start().catch((err) => say(err.message));
})();
