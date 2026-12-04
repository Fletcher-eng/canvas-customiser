# Stage 9B: widgets on a real grid, in the page, alive and good looking

Author: planner. Builder: Opus. Starts after Stage 9A, which has landed (settings schema is now 8; this stage bumps it to 9, but read the real current version first). Known flaky test from 9A: "the trend widget draws one point per day" failed once on a course name not loaded yet; if you touch the trend widget, make that test wait for its data. Work on branch `claude/upbeat-fermat-3rie3e`, push when done, no pull request.

## Why

The author tested the widgets on a real Canvas dashboard and said: they should feel more alive, with more detail and motion; they should actually clip onto a grid; and they should behave like Canvas's own "Customize dashboard" where you press add widget and the page gets longer as you keep adding more down the line. Everything else works. The brief for this stage is visual appeal.

Today the widgets are free floating boxes. `src/widgets/overlay.js` puts them on a `position:fixed` full window layer at pixel positions (`x`, `y` as fractions of the window, `w`, `h` in pixels, snapped to an 8 pixel grid). They do not scroll with the page, never make the page taller, and snapping to 8 pixels does not feel like a grid. This stage replaces that with a column grid that lives in the page flow.

## Design decisions (made, build them)

### 1. The grid model

* 12 columns, rows of a fixed height, with a gap. CSS grid inside the widget shadow root.
* Each item has `col` (0 to 11), `row` (0 and up), `cols` (1 to 12), `rows` (1 to 24). These replace `x`, `y`, `w`, `h` in the item schema. Each widget type declares its default and minimum size in its definition (for example clock 3 by 2, courseCards 6 by 4, notes 4 by 4).
* No two widgets ever overlap. Dropping or resizing onto another widget pushes it down. Gaps float up (vertical compaction, like Canvas and react-grid-layout), so there are never empty rows above a widget.
* Put the pure maths in one new lazy file `src/widgets/gridMath.js` with no DOM: `place(items, id, col, row)`, `resize`, `compact`, `firstFreeSlot(items, cols, rows)`, `clampToColumns`, `fromPixels` (for migration), and `collapse(items, columnsNow)` for narrow screens. Write thorough unit tests for it first.
* Settings: `widgets.grid` (4, 8 or 16 pixel snap) goes away. Add `widgets.density`: `"cosy" | "comfortable" | "roomy"` (row height and gap), default `"comfortable"`. Add `widgets.motion`: `"full" | "calm" | "off"`, default `"full"` (the operating system's reduced motion setting always wins and forces off). Add `widgets.pushPage`: boolean, default true (see 2).
* Schema bump with a real migration that converts old items: use a reference window of 1280 by 800 pixels to turn `x`, `y`, `w`, `h` into `col`, `row`, `cols`, `rows`, then run compaction so the result has no overlaps. Map old `grid` 4 to cosy, 8 to comfortable, 16 to roomy. Validation, export, import, per setting reset and the schema tests follow the pattern of earlier migrations. Keep `MAX_WIDGETS` 30.
* Narrow screens: below 1000 pixels the grid is 6 columns (spans scaled with a minimum of 2 columns), below 640 pixels it is one column stacked in reading order (row, then col). Positions on narrow screens are derived, never saved. Dragging is disabled when one column; the move up and move down buttons work instead.

### 2. In the page flow, and the page grows

* Keep the host element on `<html>` (React cannot remove it) and keep the closed or open shadow root rules from Stage 8 (`CO.attachRoot`, `CO.openRoots`).
* The host becomes document anchored: `position:absolute; top:0; left:0; width:100%; height:0; pointer-events:none`. Things that must stay glued to the window (the dock, the add palette, the pet) stay `position:fixed` inside it.
* The widget band is a child positioned at the top of Canvas's `#content` (selector key `content`, verified): left, top and width are read from `#content` each render (and on resize, on route change, on a ResizeObserver for `#content` and the wrapper, so a collapsing main menu moves the band). Its height is the height of the grid.
* To make Canvas's own dashboard sit below the widgets (and the page get taller), reserve the space: the lazy module adds its own stylesheet to the page with a spacer, preferably `#content::before{content:"";display:block;height:var(--co-band,0px)}` and falls back to a `padding-top` rule if `#content` is not a block container (check computed display). Set `--co-band` on the root element from the band's measured height. Because the spacer lives in a stylesheet the module owns, removing the stylesheet restores Canvas exactly.
* While editing, the grid shows one extra empty row below the lowest widget, with an "Add widget" tile in it. Adding widgets until they pass the bottom makes the band, and so the page, taller. That is the "expands as you keep adding more down the line" behaviour. Prove it with a test (document scroll height grows).
* `widgets.pushPage` false means the band overlays Canvas content without reserving space (for someone who wants widgets floating over the top).
* If `#content` cannot be found, anchor at the top of the page below the main menu bar, do not push, and add a health report line. Never hide or break Canvas.
* The spacer stylesheet and the band must be removed on safe mode, on `co:teardown`, when widgets are switched off, and on any page the integrity gate suspends (quiz routes, tool frames). A test must prove a quiz fixture page has no host and no spacer.

### 3. Customise mode (Canvas style)

* Entering edit mode shows the real cells as soft rounded dashed tiles (not hairlines), the extra row, and an "Add widget" tile. Rename the dock entry to "Customise widgets" and the picker to "Add widget". Read the existing dock, palette and form code in `src/widgets/editMode.js` and keep its working parts (settings form per widget, remove, privacy, focus handling).
* The whole header bar is the drag handle. While dragging: the widget lifts (bigger shadow, small tilt that follows horizontal speed), a translucent accent ghost snaps to the target cell, and the other widgets glide out of the way (FLIP animation, transform only). On drop the widget settles with a short spring.
* Resize by the corner grip, snapping in cells, with the ghost showing the new size and a small "4 by 3" label.
* Keyboard (must stay accessible): arrow keys move the focused widget one cell, Shift plus arrow resizes one cell, Escape cancels, and an `aria-live` line says the new position ("Next due, column 3, row 2"). Pointer events with capture so mouse, pen and touch work.
* Empty state: with no widgets, edit mode shows a friendly card "Add your first widget" with a "Starter layout" button that adds Clock, Next due, To do and Course cards in a good arrangement. Starter layout is also in the picker.
* Saving: one drag is one write (the store already coalesces), as today.

### 4. Alive and detailed

Quality bar: it should look like a polished product, not a form. Keep every colour on the theme variables (`--co-*` with fallbacks) so themes, dark mode and the school colours setting keep working. Contrast rules from `tests/unit/darkPresets.test.js` and the audit still apply to all four dark presets and the light default.

* Surface: 14 pixel radius, layered soft shadow, a faint top highlight, and a very subtle gradient from surface to raised surface. The header bar gets a small inline SVG icon per widget type (draw them yourself, simple 16 pixel line icons in one small map) and a thin accent stripe that follows `--co-gradient` when the student set a theme gradient.
* Entrance: widgets rise 8 pixels and fade in with a 40 millisecond stagger in grid order on first render and when added; removal scales out. Hover lifts 2 pixels and deepens the shadow (transform and box shadow only, no layout shift).
* Per widget detail (do as many as fit the budget, in this order):
  1. Clock: large time, the date, a time of day greeting, a thin ring or bar for the progress of the day, and a soft tick on the seconds.
  2. Next due and Countdown: a ring that drains toward the due time, digits that roll when they change, urgency colours with a gentle pulse dot for today and overdue (never colour alone: keep the text badge).
  3. To do: checkbox pop and animated strike through, a count chip, a friendly "All clear" empty state with a small inline SVG.
  4. Course cards: gradient header from the course colour, hover raise, grade chip (still blurs in privacy mode), unread dot if the data is already there. No new API calls beyond what exists.
  5. GPA and Grade trend: the number counts up once, a gauge ring, and the trend line draws itself with a gradient area under it and a pulse on the last point.
  6. Agenda: timeline with a "now" marker.
  7. Notes and Bookmarks: notes get a soft paper tint option, bookmarks become chips.
  8. Skeleton shimmer while data loads, replacing plain "Loading".
  9. Pet (stretch, only if size allows): idle blink and an occasional sit on top of a widget.
* Motion rules: everything animated is inside `@media (prefers-reduced-motion: no-preference)` and also gated by `widgets.motion` (`calm` keeps entrances and hovers but drops continuous loops and tilts; `off` is static). Animate only transform and opacity where possible. No animation may run when the tab is hidden. Cap the number of simultaneous continuous animations. A test emulates reduced motion and asserts no animation names are active.
* Options UI: add "Widget density" and "Widget motion" controls and "Push Canvas content below widgets" to the widgets panel in the options page, styled like the neighbours, labelled, keyboard reachable.

## Budgets and limits

* Core scripts are 147.9 KB of 150 KB after 9A, so only about 2 KB is free. `src/config/schema.js` IS core, so the schema change (new item fields, density, motion, pushPage, the migration) must be written very compactly and should net out near zero by deleting what it replaces (the old `x`, `y`, `w`, `h` and `grid` rules). Keep the migration in core to plain integer coordinate mapping only (reference window 1280 by 800, no collision logic). Overlap resolution and compaction live in lazy `gridMath.js` and run when the widget module first renders, which then saves the cleaned layout. Everything else is lazy. If core would still go over 149.5 KB, find savings in core first (dead code, shared helpers) and say what you did. Do not raise the 150 KB limit.
* All new code is lazy (widgets). Lazy total is 232.4 KB of 300 KB now. If you really need more, raise `LAZY_LIMIT` in `tools/build.mjs` to at most 340 KB, update the docs that quote the number, and say so in the report. The whole package must stay well under 1 MB (now 615.7 KB).
* Hard rules, unchanged: vanilla JS and CSS only, no libraries, no network calls, camelCase file names, comments say why, no em dashes or en dashes anywhere (code comments, docs, UI text, test names), quiz and tool pages never touched except through `CO.integrity.pageState`, no accounts or tracking, grades stay on device and still blur in privacy mode.

## Tests

* Unit: `gridMath` (place, resize, compaction, first free slot, collapse to 6 and 1 columns, migration from old pixels, many random cases checking no overlap and everything inside 12 columns), schema (migration, validation of the new fields and the removed ones, import and export round trip), each widget's size defaults, registry.
* Integration (Playwright, existing helpers and fixture pages, keep the mock Canvas fixture realistic, add a `#content` block with fake dashboard content below): widgets sit at the right cell; drag snaps to the expected cell and neighbours move; resize snaps; keyboard moves; adding widgets until past the bottom makes `document.documentElement.scrollHeight` larger and the Canvas content moves down by the band height; with `pushPage` false nothing moves; narrow window (900 and 500 pixels wide) collapses to 6 and 1 columns; reduced motion emulation; safe mode and quiz fixture remove host and spacer; privacy mode still blurs grade values in widgets; the old tests in `widgets.test.js`, `editMode.test.js`, `layoutWidgets.test.js`, `pet.test.js`, `notes.test.js`, `todo.test.js`, `gpa.test.js`, `trend.test.js`, `courseCards.test.js`, `agenda.test.js`, `tour.test.js`, `a11y.test.js`, `safety.test.js` and any other that assumed pixel boxes are updated to the grid, not deleted or weakened. The whole product tour must still pass and its timing note updated.
* Accessibility: audit with the new controls and the extra screens, KNOWN_PROBLEMS stays empty. Check focus order, names, contrast on gradients in light and all four dark presets.
* Run: `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build` (size table), `node tools/build.mjs --zip`.

## Look at it (required)

You have Chromium and Playwright. Build a screenshot script (not shipped, put it in `tools/` or `tests/helpers`, keep it out of the package) that loads the mock Canvas dashboard fixture with a starter layout and takes screenshots at device scale factor 2: light, dark, the four dark presets side by side if cheap, edit mode with a drag in progress, empty state, 900 and 500 pixel widths. Open the images with the Read tool and judge them honestly as a designer would: spacing, alignment, hierarchy, contrast, empty states, whether the motion states look right frozen mid animation. Fix what looks cheap and repeat at least twice. Save the best five to `docs/screens/` as small PNGs (under 200 KB each) and mention them in the report. Say clearly that this is the mock Canvas, not the real one.

## Docs

Update `docs/MVP_REPORT.md` (what the widgets do now, new checklist lines for the real Canvas: widgets sit under the main menu and above or below the right things, pushing works, Customise mode feels right), `docs/TEST_CHECKLIST.md`, `docs/PRIVACY.md` only if something changed (it should not), `docs/PERMISSIONS.md` no change expected.

## Process

Commit in small steps and push after each task so work is never lost. Stage only files you changed. Commit messages end with:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: what changed, test counts, sizes (core, lazy, package), screenshots, deviations, what is not verified (real Canvas, Firefox), and the exact things the author should look at first on their dashboard.
