/*
 * bookmarks.js: the Quick links widget. It shows the bookmarks kept in
 * settings, so the settings page, search and this widget share one list.
 * Links are checked by the same rules as settings before they are shown.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("bookmarks")) return;

  W.register("bookmarks", {
    label: "Quick links",
    size: { cols: 3, rows: 3 }, min: { cols: 2, rows: 2 },
    defaults: {},
    fields: [],
    create(ctx) {
      const doc = ctx.doc;
      const make = (...a) => CO.wutil.make(doc, ...a);
      const el = make("div", "quickLinks");
      const list = make("ul", "linkList");
      // Only shown in edit mode, by the overlay's editing class.
      const add = make("form", "addLink");
      const title = make("input", "", null, { type: "text", maxlength: 60, placeholder: "Title", "aria-label": "Link title" });
      const url = make("input", "", null, { type: "text", maxlength: CO.schema.MAX_BOOKMARK_URL, placeholder: "https:// or /path", "aria-label": "Link address" });
      const button = make("button", "btn", "Add link", { type: "submit" });
      const note = make("p", "linkNote muted", null, { role: "status" });
      add.append(title, url, button, note);
      el.append(list, add);
      let bookmarks = [];

      function draw() {
        const items = bookmarks.filter((b) => CO.schema.validBookmarkUrl(b.url));
        if (!items.length) {
          list.replaceChildren(make("li", "muted", "No links yet. Add them in edit mode or in settings."));
          return;
        }
        list.replaceChildren(...items.map((b) => {
          const li = make("li");
          const a = make("a", "quickLink");
          a.href = b.url;
          // The title is in a span so it can shrink and wrap inside the chip.
          a.append(W.icon(doc, "bookmarks"), make("span", "", b.title));
          li.appendChild(a);
          return li;
        }));
      }

      add.addEventListener("submit", CO.guard(async (e) => {
        e.preventDefault();
        const t = CO.schema.bookmarkTitle(title.value);
        const u = url.value.trim();
        if (!t) {
          note.textContent = "Give the link a title.";
          return;
        }
        if (!CO.schema.validBookmarkUrl(u)) {
          note.textContent = "Use an address that starts with https:// or with / for a Canvas page.";
          return;
        }
        const store = CO.getStore();
        const { settings } = await store.load();
        if (settings.bookmarks.length >= CO.schema.MAX_BOOKMARKS) {
          note.textContent = "You have 50 links, the most there can be.";
          return;
        }
        const ids = new Set(settings.bookmarks.map((b) => b.id));
        let id = CO.wutil.newId();
        while (ids.has(id)) id = CO.wutil.newId();
        settings.bookmarks.push({ id, title: t, url: u });
        await store.save(settings);
        title.value = "";
        url.value = "";
        note.textContent = t + " was added.";
      }, "quick links add"));

      const unwatch = CO.grades.watchSettings((s) => {
        bookmarks = s.bookmarks;
        draw();
      });
      draw();
      return { el, destroy: unwatch };
    },
  });
})();
