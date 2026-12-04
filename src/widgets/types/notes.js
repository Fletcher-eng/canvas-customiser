/*
 * notes.js: a note in simple markdown. The text lives in widget data, not in
 * settings, and while the student is typing nothing from outside redraws it.
 */
(function () {
  const CO = globalThis.CO;
  const W = CO.widgets;
  if (W.get("notes")) return;

  // Saved as {text}, and stored values must stay under 20000 characters once
  // turned into JSON, where every new line takes two characters.
  const MAX_TEXT = 18000;

  W.register("notes", {
    label: "Notes",
    size: { cols: 4, rows: 4 }, min: { cols: 2, rows: 2 },
    defaults: { paper: false },
    fields: [{ key: "paper", label: "Paper tint", kind: "checkbox" }],
    create(ctx) {
      const doc = ctx.doc;
      const el = doc.createElement("div");
      el.className = "notes" + (ctx.config.paper ? " paper" : "");
      const row = doc.createElement("div");
      row.className = "row";
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "btn";
      const count = doc.createElement("span");
      count.className = "muted";
      row.append(count, button);
      const view = doc.createElement("div");
      view.className = "noteView";
      view.tabIndex = 0;
      view.setAttribute("role", "region");
      view.setAttribute("aria-label", String(ctx.label || "Notes").replace(/^Notes/, "Note"));
      el.append(row, view);
      let area = null;

      function text() {
        const t = ctx.data.get().text;
        return typeof t === "string" ? t : "";
      }

      function showView() {
        button.textContent = "Edit";
        button.setAttribute("aria-label", "Edit note");
        count.textContent = "";
        const t = text();
        if (t.trim() === "") {
          const hint = doc.createElement("p");
          hint.className = "hint";
          hint.textContent = "Choose Edit, or double click, to write a note";
          view.replaceChildren(hint);
        } else {
          view.replaceChildren(CO.markdown.toDom(CO.markdown.parse(t), doc));
        }
      }

      // Line breaks and quotes cost extra once stored, so a note under the
      // box limit can still be too long; then the box stays open.
      function save() {
        if (!area) return true;
        const ok = ctx.data.set({ text: area.value.slice(0, MAX_TEXT) });
        count.textContent = ok ? area.value.length + " of " + MAX_TEXT : "Too long to save. Make the note shorter.";
        return ok;
      }

      function finish() {
        if (!area) return;
        if (!save()) {
          area.focus();
          return;
        }
        area.remove();
        area = null;
        view.hidden = false;
        showView();
      }

      function startEditing() {
        if (area) return;
        area = doc.createElement("textarea");
        area.maxLength = MAX_TEXT;
        area.value = text();
        area.setAttribute("aria-label", "Note text");
        area.addEventListener("input", save);
        area.addEventListener("blur", (e) => {
          // Clicking Done also blurs; let the click finish it instead.
          if (e.relatedTarget === button) return;
          finish();
        });
        view.hidden = true;
        el.appendChild(area);
        button.textContent = "Done";
        button.setAttribute("aria-label", "Done editing note");
        count.textContent = area.value.length + " of " + MAX_TEXT;
        area.focus();
      }

      button.addEventListener("click", () => (area ? finish() : startEditing()));
      view.addEventListener("dblclick", startEditing);
      const unsubscribe = ctx.data.subscribe(() => { if (!area) showView(); });
      showView();
      return {
        el,
        update(next) {
          el.classList.toggle("paper", Boolean(next && next.paper));
        },
        destroy() {
          save();
          unsubscribe();
        },
      };
    },
  });
})();
