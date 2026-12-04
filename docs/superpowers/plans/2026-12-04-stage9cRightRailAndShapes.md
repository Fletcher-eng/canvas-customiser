# Stage 9C: a right hand rail for to dos, and customisable widget shapes

Author: planner. Builder: Opus. Starts after Stage 9B has landed and been verified (it changes the same widget files). Work on branch `claude/upbeat-fermat-3rie3e`, push when done, no pull request.

## Why

The author compared Easel with BetterCampus (formerly BetterCanvas, a paid freemium Canvas extension) and likes its right hand side of the dashboard: a column of to dos beside the main content, where the shapes can be customised. The store text only lists features (dashboard notes, better to do list, condensed cards, dashboard grades, gradient cards, custom fonts, remove sidebar logo, customisable card links, preview assignments and announcements from the dashboard, GPA calculator, user made themes), so exact looks are a guess. If the author sends a screenshot it overrides anything here that disagrees.

Easel already has notes, a to do widget, condensed cards, grades, gradients, fonts, a GPA calculator and shareable themes. What it lacks is a right column and shape controls. Stage 9B put widgets on a 12 column grid across the top of the page. This stage adds the rail and the shapes.

## 1. The right rail

* Each item gets a `rail` flag (boolean, default false). Items with `rail` live in a single column at the right of Canvas's `#content`; all other items stay in the 12 column band from 9B. A new setting `widgets.railWidth` (px, 240 to 420, default 320) sets its width. If the band and the rail are both used, the rail starts at the same top as the band and runs alongside the Canvas content, the band spans the remaining width to the left of the rail. Decide the cleanest layout that makes both look intentional, and say what you chose.
* Rail items use the same rows and gap as the band and stack top to bottom with vertical compaction (reuse `gridMath.js` with columns = 1). Widths are always the rail width.
* Room for the rail: the module's own stylesheet from 9B reserves it with `padding-right` (or the equivalent that works for `#content`'s display type) set from a root variable, exactly as the band reserves space at the top. Removing the stylesheet restores Canvas. `widgets.pushPage` false means the rail overlays instead.
* Narrow windows: under 1000 pixels wide the rail items fold into the band, stacked below the other widgets, in rail order. Derived, never saved.
* The rail is sticky by default (`position:sticky` is not possible in a document anchored shadow host, so follow the scroll position with transform and requestAnimationFrame throttling, or skip stickiness if it is janky; add `widgets.railSticky`, default true, and respect reduced motion by jumping rather than gliding). If stickiness cannot be made smooth, drop it and say so.
* Customise mode: the rail shows as its own dashed column with an "Add widget" tile. A widget can be dragged between the band and the rail (drop zones highlight, ghost snaps, others glide), and keyboard users get "Move to rail" and "Move to main area" actions on the widget's tool row, announced through the existing aria-live line.
* Starter layouts: replace the single starter with two choices in the empty state and the picker: "Top band" (9B's) and "Right rail" (To do and Next due in the rail, Clock and Course cards in the band).
* Schema: a bump to the next version with a tiny migration (`rail` false everywhere, `railWidth` 320, `railSticky` true). Core scripts are about 148 KB of 150 KB and 9B may have used some of what was left: read the current number first. `schema.js` is core, so write the additions compactly and find savings elsewhere in core if needed. Do not raise the 150 KB limit.

## 2. Shapes

All of this is styling driven by CSS variables on the widget host, so it costs almost nothing at runtime and everything remains on the `--co-*` theme variables.

* `widgets.radius`: `"sharp" | "soft" | "round" | "pill"` (0, 8, 16 and 28 pixels for boxes, always fully round for chips and checkboxes in `pill`), default `"round"` to match 9B's look.
* `widgets.style`: `"flat" | "outlined" | "raised" | "glass" | "gradient"`, default `"raised"`. Flat has no border or shadow, outlined a border only, raised the soft layered shadow, glass a translucent surface with backdrop blur (fall back to solid when `backdrop-filter` is unsupported or reduced transparency is requested), gradient uses the theme gradient or the course or accent colour as a header wash.
* `widgets.density` from 9B stays as is.
* To do widget extras (this is the part most like what the author liked): rows can be shown as `"list"`, `"cards"` or `"chips"` (config field); the checkbox is a circle, a rounded square or a square (config field); rows are grouped Overdue, Today, Tomorrow, This week, Later with a count chip each; each row shows a course colour dot, an icon for assignment, quiz or discussion, the points if known and a due chip with urgency text. Clicking the title opens the item in Canvas as it does now (same origin link only, existing `safePath` rule). A hover or focus preview card shows title, course, due time and points from data the widget already holds. No new network requests. Do not build announcement previews in this stage.
* Options UI: a "Widget shapes" group in the widgets panel with a live preview strip showing one sample widget in the chosen radius and style, plus the rail controls (width, sticky). Follow the style, labelling and keyboard rules of the neighbouring panels.
* Per widget override (small, only if core budget allows): a "Look" section in the existing per widget settings form with radius and style set to "match the rest" by default. If it needs core schema space beyond a few hundred bytes, skip it and say so.

## Budgets, rules, process

Same as 9B: vanilla JS and CSS, no libraries, no network calls, quiz and tool pages untouched except through `CO.integrity.pageState`, lazy modules under 300 KB (raise `LAZY_LIMIT` to at most 340 KB only if truly needed and say so), package well under 1 MB, camelCase file names, comments say why, NO em dashes or en dashes anywhere (comments, docs, UI text, test names), grades blur in privacy mode, reduced motion respected, all colours on theme variables so dark mode and the school colours setting keep working. Commit in small steps, push after each, stage only your files. Commit messages end with:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

## Tests

* Unit: gridMath with one column, rail item migration, schema validation of the new fields, to do grouping and shape helpers.
* Integration: rail items land in the rail column at the configured width; page content makes room on the right (and does not with `pushPage` false); drag between band and rail; keyboard move to rail; narrow window folds the rail into the band; shape settings change computed radius, border and shadow; glass falls back when blur is unsupported or reduced transparency is set; to do grouping, chips and cards, checkbox shapes, hover preview; quiz fixture has no rail and no spacer; privacy blur still works; a11y audit still has empty KNOWN_PROBLEMS with the new controls; whole tour test still passes. Update older tests rather than weakening them.
* Run `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`.

## Look at it (required)

Use the screenshot script from 9B. Take screenshots at device scale factor 2 of: the right rail starter layout in light and in dark, each radius and each style on one sample widget, the to do widget in list, cards and chips, edit mode with a drag from band to rail in progress, and 900 pixel width. Open them with the Read tool, judge them as a designer would, fix what looks cheap, repeat at least twice. Save the best five to `docs/screens/` (small PNGs). Say clearly this is the mock Canvas.

## Docs

Update `docs/MVP_REPORT.md` and `docs/TEST_CHECKLIST.md` with the rail and shapes checks for the real Canvas, and the README feature list. Report: what changed, test counts, sizes (core, lazy, package), screenshots, deviations, what is not verified, what the author should look at first.
