// embedPage.mjs: writes the Customise panel's page from the settings page.
//
// embed.html is options.html with every element marked data-full-only taken
// out, start tag to matching end tag. Those are the controls the drawer must
// never hold (code, new sites, import, reset, permissions), so in the panel
// they are not hidden but simply not there. The rule is plain on purpose:
// a marked element must be a section or a div, and its end tag is found by
// counting tags of the same name. Anything it cannot match exactly throws,
// so the build fails instead of writing a broken page.

const MARK = /<(section|div)\b[^>]*\sdata-full-only(?=[\s>=])[^>]*>/;

export function embedPage(html) {
  let out = html;
  for (let m = MARK.exec(out); m; m = MARK.exec(out)) {
    const name = m[1];
    const tags = new RegExp("<(/?)" + name + "\\b[^>]*>", "g");
    tags.lastIndex = m.index;
    let depth = 0;
    let end = -1;
    for (let t = tags.exec(out); t; t = tags.exec(out)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = t.index + t[0].length;
        break;
      }
    }
    if (end < 0) throw new Error("A data-full-only " + name + " in options.html has no end tag");
    // The whole lines go: the indent before the start tag, the new line after the end tag.
    let start = m.index;
    while (start > 0 && (out[start - 1] === " " || out[start - 1] === "\t")) start--;
    if (out[end] === "\n") end++;
    out = out.slice(0, start) + out.slice(end);
  }
  if (out.includes("data-full-only")) throw new Error("options.html marks data-full-only on something other than a section or a div");
  return out;
}
