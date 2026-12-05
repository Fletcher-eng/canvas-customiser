# Stage 10: calm by default, very customisable, and it checks its own layout

Author: planner. Builder: Opus. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, no pull request.

## Why

The author does not want to be the tester. The ask, in their words: built properly, visually appealing but not too overwhelming, and very customisable. Stages 9B and 9C gave the widgets a grid, a rail, shapes, motion and detail. Three gaps remain.

1. **Overwhelm.** Defaults are busy: coloured icon chips on every header, accent stripes, rings, gradients, count ups, pulses, many coloured badges. The first impression must be calm. Colour should carry meaning only (overdue red, due today amber), motion should be quiet, and the student turns richness up if they want it.
2. **Customisation depth.** There are density, motion, radius, style and rail width, but nothing for header style, icons, stripe, shadows, opacity, text size, which chips show, clock options, or one click looks.
3. **Built properly on a Canvas nobody has seen.** The real `#content` markup on the new dashboard is guessed. The extension must verify its own layout at run time and back off safely, and report what it measured.

## Hard budgets (read first, they shape the design)

* Core scripts are 149.5 KB of 150 KB. Do not raise it. `src/config/schema.js` is core, so almost nothing new may go there. Put every new setting in ONE object `widgets.look` that core only validates as a plain, size capped, cleaned JSON object (the way `item.config` already works), and validate and normalise its fields in a new lazy file `src/widgets/looks.js` with a defaults table. Export, import, per setting reset and the schema tests must still cover it (core passes the object through; the lazy module normalises on use). Look for savings elsewhere in core (dead code, duplicate helpers) and spend a little of them if you must; say what you did.
* Lazy modules are 333.0 KB of 340 KB. You may raise `LAZY_LIMIT` in `tools/build.mjs` and `tools/audit.mjs` to at most 380 KB, but first trim: share CSS between widgets, drop anything the calm defaults make unnecessary, merge small helpers. Update every doc and test that quotes the number and say so in the report.
* Package well under 1 MB (727 KB now).
* Rules unchanged: vanilla JS and CSS, no libraries, no network, quiz and tool pages untouched except through `CO.integrity.pageState`, camelCase file names, comments say why, NO em dashes or en dashes anywhere (comments, docs, UI text, test names), colours on `--co-*` variables so dark mode and the school colours setting keep working, grades blur in privacy mode, reduced motion respected, accessibility audit keeps KNOWN_PROBLEMS empty, update old tests rather than weakening them.

## Task 1: a design critique with real screenshots (do this before changing anything)

Use the existing screenshot script. At device scale 2, light and dark, take the default state of: the Top band starter, the Right rail starter, each widget alone, Customise mode, the options widget panels. Open the images with the Read tool and write `docs/DESIGN_CRITIQUE.md`: a short honest list of everything that is loud or busy, ranked, with the fix chosen for each. Judge as a calm, minimal product designer would: one accent colour, colour only where it means something, generous space, few borders, quiet shadows, motion you barely notice. Compare with what your own eye finds in the images, not with what the code intends.

## Task 2: calm defaults

Apply the critique. As a floor, the default look must be:

* Header: small title, one line icon in the muted text colour (not a coloured chip), no accent stripe, no tinted bar.
* Surface: solid, a soft single shadow or a hairline border (pick one, not both), 12 pixel radius, no gradient, generous padding.
* Colour only where it means something: overdue red, today amber, and the accent for links and the focus ring. Everything else is text colour and muted text. Due chips: plain text for later items, a coloured chip only for overdue and today. Course dots stay (they are information). Kind icons in muted colour.
* Rings, gauges and the drawing trend line stay available but are off in the default look (a simple number and a thin bar instead); they come back in the Vivid look.
* Motion default is `calm`: a short fade for entrances (no stagger rise), no continuous loops, no pulses, no count ups, hover changes only the border or shadow slightly. `full` keeps today's richer motion; `off` is static. The system reduced motion setting still always wins.
* Starter layouts add at most four widgets and leave breathing room.
* Existing saved settings: do not silently change a look the student already chose. New default values apply when a key is absent. Decide how the existing author's settings (motion "full", style "raised") should behave and say what you chose; a one time "Try the calm look" button in the widgets options panel is fine.

## Task 3: looks (presets) and fine tuning

In `src/widgets/looks.js` define named looks, each a full bundle of the `widgets.look` fields plus radius, style, motion and density: **Calm** (default), **Minimal** (no icons, no shadow, hairline borders, tiny headers), **Cosy** (larger radius and spacing, soft tint, friendly), **Vivid** (the 9B and 9C richness: coloured icon chips, stripe, rings, gradients, full motion), **Glass** (translucent, blur). One click picks a look; then fine tuning changes single fields and the look name shows "Custom" when it no longer matches.

Fine controls (all in `widgets.look`, all with live preview in the options page, grouped and collapsed under "Fine tune" so the panel is not overwhelming; the look picker and a live sample come first):

* Header style: full bar, title only, hidden (shows on hover or focus). Header icons on or off. Accent stripe on or off.
* Accent source: theme accent, the school's primary colour, or a colour the student picks (validated with `CO.colour.normalise`). Used for stripe, rings and chips only, never for text.
* Shadow: none, soft, strong. Surface opacity 60 to 100 percent. Glass blur 0 to 24 pixels. Border: none, hairline, strong.
* Widget text size: small, medium, large (scales the widget only, not Canvas).
* To do: show or hide due chips, points, course dots, kind icons and group counts; hide completed after a day.
* Clock: 12 or 24 hour, seconds on or off, greeting on or off, date format short or long.
* Rail side: right or left of the content (the spacer follows).
* Animations as separate switches that the three motion levels set but the student can override: entrance, hover lift, count up, ring animation. The reduced motion setting still wins.
* Per widget (in the existing gear form, next to Look): title text, hide title, accent colour, opacity. "Match the rest" stays the default.
* Settings page layout: a "Widget look" group at the top of the widgets panel with the look picker and live sample, then "Fine tune" sections (Header, Surface, Colour, Text, To do, Clock, Rail, Motion) each collapsible with a plain one line description. Keyboard operable, labelled, in the existing panel style. A "Reset look" button.
* A look can be exported and imported as a small JSON file validated by the lazy module (same pattern as theme import, 4 KB cap, unknown keys dropped), so students can share looks.

## Task 4: self checking layout and safe fallback

* After the band and rail are placed, and again on resize, route change, a ResizeObserver on `#content` and its wrapper, and a debounced MutationObserver on `#content` children, measure: is the anchor found, does the band or rail rectangle overlap the first visible block of Canvas content (for example the dashboard heading or the content's first child), is anything of ours outside the viewport width, is the spacer actually moving Canvas content (`#content` content top moved by about the band height).
* If there is an overlap, grow the reserved space until there is none (bounded, say at most 3 corrections, then stop). If the spacer does not move content, try the padding fallback, then if still wrong switch to overlay mode with no push and say so. If the anchor is missing, try `[role=main]`, `main`, `#wrapper`, `#main` in that order from the selector config (add them as `status: "unverified"` entries in `src/config/selectors.js`, which is core, so keep it to a couple of lines). Never hide, move or restyle Canvas content other than the one spacer rule, and never loop forever (cap the work, back off with a timer, pause while the tab is hidden).
* Record the result in the health report: which anchor was used, band top and height, rail width, corrections made, final overlap in pixels, and which fallback is active. Add a "Layout check" line in the popup (plain words: "Widgets fit", "Adjusted spacing", "Using overlay mode, tell the developer") and a "Copy layout report" button that copies a privacy safe report (selector names, numbers and structure only, never text from the page, names, grades or course names).
* Unit and integration tests with deliberately awkward fixtures: `#content` missing, `#content` as a flex container, `#content` with large top padding, a `position:absolute` heading, a sticky header over the content, a page where the spacer rule is overridden with `!important`, a narrow window. Each must end with zero overlap or an honest fallback and a health line. Include a fixture that shuffles the content after load (late rendering) to prove the observers recover.

## Task 5: look at it again and finish

Retake the screenshots of the new defaults and each look (Calm, Minimal, Cosy, Vivid, Glass) in light and dark, the options panel with the look picker and Fine tune collapsed and open, and the rail starter. Look at them with the Read tool and iterate at least twice until the default is clearly calmer than the 9C screenshots and every look is coherent. Replace the old screenshots in `docs/screens/` with the best set (small PNGs, 200 KB or less each, delete obsolete ones). Update `docs/MVP_REPORT.md`, `docs/TEST_CHECKLIST.md`, `README.md`, `docs/A11Y_FINDINGS.md` and `docs/DESIGN_CRITIQUE.md` (what was loud, what changed).

## Tests

Unit: `looks.js` (normalisation of every field, bad values dropped, look name detection, export and import round trip and rejection of junk), schema passes `widgets.look` through with the size cap and the schema tests stay green. Integration: each look changes the computed styles it promises; calm default has no coloured header chip, no stripe, no animation running and exactly the quiet motion; Vivid has them; fine tune switches change the right thing live; per widget overrides; rail left or right; layout self check fixtures from Task 4; quiz fixture still has nothing; privacy blur; reduced motion wins over every setting; a11y audit with all new controls; the tour test still passes. Run `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`.

## Process and report

Small commits, push after each, stage only your files. Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: what the critique found and changed, the five looks, the list of new customisation controls, how the layout self check works and what it reports, test counts, sizes (core, lazy, package), screenshots, deviations, what is still unverified (a real Canvas, Firefox), and what the author sees first on opening their dashboard.
