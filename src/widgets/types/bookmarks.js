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
      const el = doc.createElement("div");
      el.className = "quickLinks";
      const list = doc.createElement("ul");
      list.className = "linkList";
      // Only shown in edit mode, by the overlay's editing class.
      const add = doc.createElement("form");
      add.className = "addLink";
      const title = doc.createElement("input");
      title.type = "text";
      title.maxLength = 60;
      title.placeholder = "Title";
      title.setAttribute("aria-label", "Link title");
      const url = doc.createElement("input");
      url.type = "text";
      url.maxLength = CO.schema.MAX_BOOKMARK_URL;
      url.placeholder = "https:// or /path";
      url.setAttribute("aria-label", "Link address");
      const button = doc.createElement("button");
      button.type = "submit";
      button.className = "btn";
      button.textContent = "Add link";
      const note = doc.createElement("p");
      note.className = "linkNote muted";
      note.setAttribute("role", "status");
      add.append(title, url, button, note);
      el.append(list, add);
      let bookmarks = [];

      function draw() {
        const items = bookmarks.filter((b) => CO.schema.validBookmarkUrl(b.url));
        if (!items.length) {
          const li = doc.createElement("li");
          li.className = "muted";
          li.textContent = "No links yet. Add them in edit mode or in settings.";
          list.replaceChildren(li);
          return;
        }
        list.replaceChildren(...items.map((b) => {
          const li = doc.createElement("li");
          const a = doc.createElement("a");
          a.className = "quickLink";
          a.href = b.url;
          // The title is in a span so it can shrink and wrap inside the chip.
          const words = doc.createElement("span");
          words.textContent = b.title;
          a.append(W.icon(doc, "bookmarks"), words);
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
