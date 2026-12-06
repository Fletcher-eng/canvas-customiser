# Stage 13: three design nits, a theme maker, patterns without a picture, sixty themes in light and dark pairs

Author: planner. Builder: Opus. A second Opus helper does Task 4 (theme data) in its own worktree, and a third Opus agent reviews commits as they land. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, no pull request.

## Why

The author's words after Stage 12: "fix the design nits then keep going with themes as well". Their standing wishes: built properly, visually appealing but not overwhelming, very customisable, free, nothing leaves the device.

What the competitor research (docs/COMPETITOR_NOTES.md) says students love: themes that feel personal, social and endless, and being able to make their own. Easel already has 30 gallery themes, My themes, share codes, a pasted palette, a per role colour editor, gradients, a background picture and fonts. What is missing:

1. Making a theme is still a chore: sixteen role rows by hand. A student should pick one colour and a mood and get a complete, readable theme in light and dark.
2. A background needs a picture file. Many students have none and the extension should still look lovely: built in patterns and soft washes, tinted by the theme.
3. 30 themes is a start. Sixty, in light and dark pairs, with collections, makes the gallery feel endless, and pairs mean "Follow my device" always matches.
4. Three small design problems found by looking at the Stage 12 screenshots.

Licence rule unchanged: Easel is written from scratch. Do not fetch, read, copy or adapt code, CSS, icons, wording or pictures from BetterCanvas, BetterCampus or any other extension. Build from this plan and Easel's own code.

## Budgets (they shape everything)

* Core scripts 149.9 KB of 150 KB. Do not raise and do not grow. Do NOT touch `schema.js`, `selectors.js` or any file in the manifest's core list unless you free the same number of bytes elsewhere in core in the same commit and say so.
* Lazy modules 415.6 KB of 420 KB. Do not raise. Everything new in this stage lives in the options page (`src/options/*`, counted under "pages", not lazy). Nothing new runs on Canvas pages except what already exists, with one exception: the optional Task 5.
* Package 926.4 KB of 1 MB hard. This stage may add at most about 45 KB in total. `options/embed.html` is a build copy of `options.html`, so every byte of HTML you add costs twice: build new UI in JavaScript, not markup.
* Rules unchanged: vanilla JS and CSS, no libraries, no new network calls (patterns and previews are drawn locally), camelCase file names, comments say why, NO em dashes or en dashes anywhere (comments, docs, UI text, test names, commit messages), colours on `--co-*` variables, grades blur in privacy mode, system reduced motion always wins, accessibility audit keeps KNOWN_PROBLEMS empty, update old tests rather than weakening them, quiz and tool pages untouched. Calm by default: the new tools sit behind quiet disclosures and never add noise to the first screen.
* The embedded Customise drawer (Stage 12) hides some risky sections with `data-full-only`. New UI must work inside the drawer at 420 px wide and must not add any control that belongs on that risky list.

## Task 1: three design nits (do first)

Found by looking at the Stage 12 screenshots (docs/store/screenshot1calm.png, screenshot3gallery.png, screenshot4customise.png).

1. **Empty space under the Courses widget cards** in the Calm top band starter: the widget is taller than its content, leaving about 90 px blank. Fix the cause, not one screenshot: choose starter row counts that fit the content, and make the Courses widget body use the space well (for example cards that grow with the widget height, or a "fits" default). Check the To do rail and the other starters (Right rail, Top band) for the same problem. Show before and after.
2. **Gallery inside the Customise drawer** shows one large card per row, so the drawer scrolls for a long time. Use a two column grid when the container is narrow (container queries, not viewport width, because the drawer is 420 px inside a wide window), with smaller previews, and keep the full page gallery as is. Cards stay keyboard operable with visible focus.
3. **Blank band between the "Themes" heading and "Gallery"** (appears on the full settings page and in the drawer): find the empty element or margin that causes it (probably the empty status line) and remove the gap while keeping the live region.

Tests: integration checks that measure the real layout (no blank band over a few pixels, drawer gallery has two columns at 420 px, Courses widget content fills its box). Screenshots before and after at device scale 2, light and dark.

## Task 2: Make a theme (the theme maker)

In the Themes tab of the options page and inside the drawer, a quiet disclosure "Make your own theme" (collapsed by default). When open it is one calm card, not a wizard maze:

* **Colour.** One main colour picker (accent) with a row of eight friendly starting colours, an optional "Page tint" (default: derived), an optional "Menu colour" with three choices: Match my school, Tinted by my colour, Neutral. A small "Pick for me" button gives a pleasing random colour (never the same twice in a row, never ugly: keep saturation and lightness in a good range).
* **Mood.** Light, Soft (warm off white), Dark, Black. Mood sets the page and surface seeds.
* **Both modes at once.** The maker always builds the light colours AND the dark colours so the theme follows the device. A toggle previews Light or Dark.
* **Live preview.** A small drawn mini Canvas (reuse the gallery card preview drawing, do not duplicate it: put the shared drawing function in one place) that updates as the student drags the colour.
* **Readable by construction.** Use the helper's existing `deriveLight` and `deriveDark` (in `src/options/galleryThemes.js`, which already fix every checked pair to at least 4.5:1, text at 7:1). Expose them with one small additive line in `CO.galleryThemes` (for example `derive`), do not copy them. Show a plain one line note when the maker had to adjust a colour for readability ("Your colour was deepened so text stays readable").
* **Start from any theme.** A "Start from this" action on gallery cards and My themes loads that theme's accent, page, menu and text back into the maker (read them from the theme's 16 roles; do not store seeds in saved themes, no schema change).
* **Save and use.** Name box (40 characters), "Use now" and "Save to My themes". Saved themes are ordinary themes, so export, share code and look codes already work for them. The existing per role editor stays for fine control; add a link "Fine tune every colour" that scrolls to it.
* Never touches the school's logo handling (`appearance.keepSchoolColours` stays as it is).

Tests: unit property test over at least 300 random seeds (including awful ones: pure red on pure green, near white accent, near black accent, grey) proving every checked pair passes and every role is a valid colour; derive is deterministic; the "Start from this" round trip returns seeds close to the originals; name and size caps. Integration: open the disclosure, pick a colour, preview changes, Use now paints the mock Canvas in light and dark, Save adds to My themes, share code works, inside the drawer at 420 px, a11y audit with every new control, keyboard only.

## Task 3: patterns and washes (backgrounds without a picture)

In the Look section next to "Background picture", add "Or pick a pattern": about 12 built in tiling patterns (dots, grid, lines, paper grain, waves, topographic, blueprint, checks, stars, confetti, diamonds, plain tint) and about 8 soft gradient washes (two or three colour blends). All drawn locally.

* Each pattern is generated at pick time in the options page from the current theme colours (accent and page), as a small tiling image (SVG drawn to a canvas, or drawn directly on a canvas) of at most 20 KB, and saved through the EXISTING background image store and its existing blur, opacity, overlay and fit controls. No schema change, no new storage key, no core change. If the existing validation rejects a generated image, adjust the generator (for example PNG or WebP), never loosen the validator for page supplied data.
* Small tile previews in a grid with names, keyboard operable, radio group semantics. A "Use theme colours" toggle (default on), and a strength slider (subtle, medium, bold) that maps to the existing overlay opacity so text stays readable. Show the same one line readability note the picture path already uses (reuse, do not rewrite).
* Calm: nothing animates. Patterns look good in dark mode (derive pattern ink from the active mode's colours).
* Removing the background removes the pattern. Reset everything already clears the image store.

Tests: unit (each generator produces a valid image under the size cap, deterministic for the same colours, different colours give different output, nothing throws on odd colour input), integration (pick pattern, mock Canvas shows it, strength changes the overlay, remove clears it, drawer at 420 px, a11y audit, quiz fixture untouched).

## Task 4: sixty themes in light and dark pairs (the helper does this in a worktree)

The helper may edit only two files: `src/options/galleryThemes.js` (the DATA lines and TAGS only, nothing else in that file) and `tests/unit/galleryThemes.test.js`. The builder owns every other file, the docs included.

* Grow the bundled themes from 30 to 60. Keep all existing 30 ids, names and results unchanged (saved choices and favourites depend on them).
* Every new theme has BOTH a light and a dark variant from seeds (the `light` and `dark` fields), so it follows the device. Dark only themes are allowed only for deliberate dark designs (say which).
* Add collections as new tags appended to the END of TAGS (do not reorder: tag digits are indexes): Cosy, Bold, Seasonal, Accessible. Collections to cover: Cosy study (warm, soft), Clean and bright, Dark and calm, Bold and colourful, Seasonal (autumn, winter, spring, summer, and at least two festive palettes that are not tied to one religion), Accessible (at least six: high contrast variants, and colour blind safe accent choices that never rely on red against green; name them plainly, say in a comment which kind of colour vision each helps, and do not make medical claims).
* Names: friendly, short, distinct from the existing 30 and from each other, and not the names of real brands, schools, teams or products. Calm tone, no jokes at anyone's expense.
* Size: at most 12 KB added to the data. Seed based lines only.
* Tests: ids unique, tags valid, every theme builds, every role normalises, every light and dark pair passes the same contrast checks the existing tests use, share code round trip for every new theme, `CO.galleryThemes` API unchanged apart from data. Keep the existing 19 tests green.
* Do not change the derive functions. If you find a derive problem, report it to the builder in your final report instead of fixing it.

The builder merges the helper's branch when it reaches Task 2 or at the end, whichever comes first (`git pull --no-rebase` or a merge of the helper branch, resolving by keeping the helper's DATA and TAGS and the builder's `derive` export). The gallery UI must handle the new tags (chip row wraps calmly; keep "All" and "Favourites" first) and 60 cards (still 9 then "Show all"; add a count line).

## Task 5 (stretch, only if it fits): course colour accent

Optional per student setting, off by default: on a course page, the accent (links, buttons) takes that course's own colour, so Biology feels red and History green. Only attempt this if ALL of these hold: it adds at most 2 KB to lazy modules in total (lazy stays at 420 KB or less), adds nothing to core, makes no new network request beyond what the widgets already make for course colours, does nothing on quiz or tool pages, and degrades to doing nothing with a health line when the colour is unknown. If any condition fails, skip it, say why in the report, and leave a short design note in docs/MVP_REPORT.md. Do not spend more than a small share of the stage on this.

## Task 6: look at it, docs, store images

Use the screenshot scripts. Device scale 2, light and dark, take: the three nit fixes before and after; the theme maker closed and open (light, dark, in the page and in the 420 px drawer); the patterns picker; the gallery with 60 themes (page and drawer); a few themes applied to the mock Canvas (one pattern, one pair in light and dark, one accessible theme). Open the images with the Read tool as a calm minimal product designer and fix what looks loud, cramped, unfinished or inconsistent; repeat at least twice. Replace obsolete screenshots in `docs/screens/` and regenerate `docs/store/` with `node tests/helpers/storeAssets.js` (the gallery caption currently says thirty: make it say the real number). Update `docs/MVP_REPORT.md`, `docs/TEST_CHECKLIST.md`, `README.md`, `docs/A11Y_FINDINGS.md`, `docs/PRIVACY.md` (patterns and made themes are local only), `docs/STORE_LISTING.md`, and every doc that quotes counts or sizes.

## Tests to run before every push and at the end

`npm test`, `npm run test:int` (about 9 minutes, run it at the end of each task that touches the page, use test name patterns while iterating), `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`. Check core 150 KB or less, lazy 420 KB or less, package under 1 MB, Chrome manifest still has only `background.service_worker`, and that the only web accessible file is still `options/embed.html`.

## Process and report

Small commits, push after each task, stage only your own files (`git commit --only <paths>`), tell the reviewer nothing: it reads your commits itself. Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: what changed per task, test counts, sizes (core, lazy, package), screenshots, deviations, what you skipped and why (Task 5 especially), what is unverified (a real Canvas, Firefox), and what the author sees first.
