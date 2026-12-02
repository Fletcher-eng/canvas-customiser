/*
 * markdown.js: a tiny markdown reader for notes. It turns text into a plain
 * list of blocks, then builds DOM from that list with createElement only, so
 * a note can never become HTML, a script or an unsafe link.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  const MAX_INPUT = 20000;
  const MAX_LINK = 2000;
  const MAX_DEPTH = 4;

  function okLink(url) {
    return typeof url === "string" && url.length < MAX_LINK && /^https?:\/\/[^\s]+$/i.test(url);
  }

  // One pass over the text, taking the earliest marker each time. Unmatched
  // markers simply stay as text.
  const TOKEN = /`([^`]+)`|\*\*([^*]+?)\*\*|\*([^*\s][^*]*?)\*|(?:^|(?<=[^A-Za-z0-9]))_([^_]+?)_(?=[^A-Za-z0-9]|$)|\[([^\]]*)\]\(([^)\s]*)\)/;

  function inline(text, depth = 0) {
    const out = [];
    let rest = text;
    const pushText = (t) => {
      if (!t) return;
      const last = out[out.length - 1];
      if (last && last.kind === "text") last.text += t;
      else out.push({ kind: "text", text: t });
    };
    while (rest.length) {
      const m = depth < MAX_DEPTH ? TOKEN.exec(rest) : null;
      if (!m) {
        pushText(rest);
        break;
      }
      pushText(rest.slice(0, m.index));
      if (m[1] !== undefined) out.push({ kind: "code", text: m[1] });
      else if (m[2] !== undefined) out.push({ kind: "b", children: inline(m[2], depth + 1) });
      else if (m[3] !== undefined) out.push({ kind: "i", children: inline(m[3], depth + 1) });
      else if (m[4] !== undefined) out.push({ kind: "i", children: inline(m[4], depth + 1) });
      else if (okLink(m[6])) out.push({ kind: "a", href: m[6], children: inline(m[5], depth + 1) });
      else for (const node of inline(m[5], depth + 1)) node.kind === "text" ? pushText(node.text) : out.push(node);
      rest = rest.slice(m.index + m[0].length);
    }
    return out;
  }

  const HEADING = /^(#{1,3})\s+(.*)$/;
  const RULE = /^\s*([*_-])(\s*\1){2,}\s*$/;
  const BULLET = /^\s*[-*+]\s+(.*)$/;
  const NUMBER = /^\s*\d{1,9}[.)]\s+(.*)$/;
  const CHECK = /^\[( |x|X)\]\s+(.*)$/;
  const FENCE = /^\s*```/;

  function listItem(text) {
    const c = CHECK.exec(text);
    if (c) return { checked: c[1] !== " ", inline: inline(c[2]) };
    return { checked: null, inline: inline(text) };
  }

  function parse(text) {
    if (typeof text !== "string" || text === "") return [];
    const lines = text.slice(0, MAX_INPUT).replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let para = null;
    let list = null;
    const endPara = () => { para = null; };
    const endList = () => { list = null; };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (FENCE.test(line)) {
        endPara();
        endList();
        const body = [];
        i++;
        while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
        blocks.push({ kind: "code", text: body.join("\n") });
        continue;
      }
      if (line.trim() === "") {
        endPara();
        endList();
        continue;
      }
      const h = HEADING.exec(line);
      if (h) {
        endPara();
        endList();
        blocks.push({ kind: "h", level: h[1].length, inline: inline(h[2].trim()) });
        continue;
      }
      if (RULE.test(line)) {
        endPara();
        endList();
        blocks.push({ kind: "hr" });
        continue;
      }
      const b = BULLET.exec(line);
      const n = b ? null : NUMBER.exec(line);
      if (b || n) {
        endPara();
        const kind = b ? "ul" : "ol";
        if (!list || list.kind !== kind) {
          list = { kind, items: [] };
          blocks.push(list);
        }
        list.items.push(listItem((b || n)[1]));
        continue;
      }
      endList();
      if (!para) {
        para = { kind: "p", inline: [] };
        blocks.push(para);
      } else {
        para.inline.push({ kind: "br" });
      }
      para.inline.push(...inline(line));
    }
    return blocks;
  }

  function inlineDom(nodes, doc, parent) {
    for (const n of nodes) {
      if (n.kind === "text") parent.appendChild(doc.createTextNode(n.text));
      else if (n.kind === "br") parent.appendChild(doc.createElement("br"));
      else if (n.kind === "code") {
        const el = doc.createElement("code");
        el.textContent = n.text;
        parent.appendChild(el);
      } else if (n.kind === "b" || n.kind === "i") {
        const el = doc.createElement(n.kind === "b" ? "strong" : "em");
        inlineDom(n.children || [], doc, el);
        parent.appendChild(el);
      } else if (n.kind === "a" && okLink(n.href)) {
        const el = doc.createElement("a");
        el.href = n.href;
        el.rel = "noopener noreferrer";
        el.target = "_blank";
        inlineDom(n.children || [], doc, el);
        parent.appendChild(el);
      }
    }
  }

  function toDom(blocks, doc) {
    const frag = doc.createDocumentFragment();
    for (const b of blocks || []) {
      let el;
      if (b.kind === "h") {
        el = doc.createElement("h" + Math.min(3, Math.max(1, b.level | 0)));
        inlineDom(b.inline, doc, el);
      } else if (b.kind === "p") {
        el = doc.createElement("p");
        inlineDom(b.inline, doc, el);
      } else if (b.kind === "ul" || b.kind === "ol") {
        el = doc.createElement(b.kind);
        for (const item of b.items) {
          const li = doc.createElement("li");
          if (item.checked !== null) {
            const box = doc.createElement("input");
            box.type = "checkbox";
            box.checked = item.checked;
            box.disabled = true;
            box.setAttribute("aria-label", item.checked ? "Done" : "Not done");
            li.appendChild(box);
            li.appendChild(doc.createTextNode(" "));
          }
          inlineDom(item.inline, doc, li);
          el.appendChild(li);
        }
      } else if (b.kind === "code") {
        el = doc.createElement("pre");
        const code = doc.createElement("code");
        code.textContent = b.text;
        el.appendChild(code);
      } else if (b.kind === "hr") {
        el = doc.createElement("hr");
      } else {
        continue;
      }
      frag.appendChild(el);
    }
    return frag;
  }

  CO.markdown = { parse, toDom, MAX_INPUT };
})();
