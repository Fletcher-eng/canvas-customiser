# Stage 14: course colours on course pages, a core diet, and a fresher project site

Author: planner. Builder: Opus. A second Opus helper refreshes the static site in its own worktree, and a third Opus agent reviews commits as they land. Work on branch `claude/upbeat-fermat-3rie3e`, push after each task, no pull request.

## Why

The author said "continue" after Stage 13, where the one thing skipped was the course colour accent. The idea: on a course page, the accent (links, buttons, the header accent) takes that course's own colour, so Biology feels red and History green. It is the same colour the To do widget already shows as that course's dot, so the page and the widget agree. It is a small, delightful, personal touch that fits "very customisable but not overwhelming", it is off by default, and it needs no new network access.

It was skipped because core scripts are at 149.9 KB of 150 KB (about 100 bytes free) and lazy modules at 416.4 KB of 420 KB. So this stage starts with a core diet.

Licence rule unchanged: Easel is written from scratch. Do not fetch, read, copy or adapt anything from BetterCanvas, BetterCampus or any other extension.

## Budgets (they shape everything)

* Core scripts 149.9 KB of 150 KB. Hard limit, never raise. Task 1 frees room first; Task 2 may spend at most 300 bytes of core in total (a settings key, one line in the injector) and Task 1 must free at least 600 bytes so there is a margin left over for later fixes.
* Lazy modules 416.4 KB of 420 KB. Do not raise. The new lazy file may be at most 2 KB. Files already in another module group (for example `api/canvasApi.js`, `widgets/util.js`) cost nothing extra when also listed in a second group, check how `tools/build.mjs` and `tools/audit.mjs` count them and say so.
* Package 971.9 KB of 1 MB hard. This stage may add at most 8 KB.
* Rules unchanged: vanilla JS and CSS, no libraries, no new network calls (the only data is the existing read only `users/self/colors` call that widgets already make, through the existing client and its rate limits), camelCase file names, comments say why, NO em dashes or en dashes anywhere (code, comments, docs, UI text, test names, commit messages), colours on `--co-*` variables, system reduced motion wins, accessibility audit keeps KNOWN_PROBLEMS empty, update old tests rather than weakening them, quiz and tool pages untouched (only through `CO.integrity.pageState`), Chrome manifest keeps only `background.service_worker`, the only web accessible resource stays `options/embed.html`, no new permissions, calm by default.
* The embedded Customise drawer hides risky sections (`data-full-only`). The new switch is not risky and should work in the drawer at 420 px.

## Task 1: a core diet (no behaviour change)

Free at least 600 bytes of core script by removing real redundancy: dead code, duplicated helpers, long repeated validation expressions that a small shared helper can replace, unused exports and constants. Look in `src/config/schema.js` (33 KB, the largest), `src/config/selectors.js`, `src/core/injector.js`, `src/core/storage.js`, `src/core/themes.js`, `src/core/ics.js`. Do NOT delete comments to save bytes (comments say why and are part of the project's rules), and do not minify or change how the size is measured. Run the whole unit and integration suites to prove nothing changed. Report the before and after core size and what you removed.

## Task 2: the setting and the hook

* One new boolean `appearance.courseAccent`, default false, validated in the existing appearance key loop in `schema.js` (it should cost about 20 bytes there). Decide whether a schema version bump and migration are needed: a missing key simply takes the default, so a bump is probably not needed. State what you chose and why, and keep export, import, the per setting reset and the schema tests covering it.
* In `CO.injector.wantsLookModule` (core, `src/core/injector.js`) also return true when the setting is on and the page path is `/courses/<digits>` or deeper. Keep it to a line or two. Nothing else in core changes.
* Stay within the 300 byte core allowance and say how many bytes it cost.

## Task 3: the lazy course accent

New file `src/look/courseAccent.js` (at most 2 KB), added to the `look` module group in `src/background/lazy.js` (and the Firefox derived scripts through the existing build rule), loaded by `src/look/boot.js` when the setting is on.

* Runs only on `https://<canvas host>/courses/<digits>` and deeper, never anywhere else (not the dashboard, not account pages, not quiz or tool pages: the integrity gate and the manifest exclusion already keep us off quiz taking pages, do not weaken that, and check `CO.integrity` before doing anything). The course id must be digits only.
* The colour is the SAME function the widgets use: `CO.widgetUtil` (or whatever `src/widgets/util.js` exports) `courseColour(course, customColours)` with the student's custom colours from the existing `colours()` call in `src/api/canvasApi.js` (read only GET `/api/v1/users/self/colors`, `custom_colors["course_<id>"]`), falling back to the same stable id based colour the widgets use, so the page accent equals the course dot colour. No other API call. If the call fails, use the fallback colour and record a health line; never retry in a loop.
* Make it readable: derive the text safe versions with `CO.colour` (contrast, mix) so links on the surface reach at least 4.5:1 and text on the accent reaches at least 4.5:1, in the CURRENT mode (light or dark, read what the theme actually uses: the effective `--co-surface`), by deepening or lightening the course colour just enough.
* Apply by adding ONE `<style data-co="courseAccent">` that overrides only these variables on `:root`: `--co-accent`, `--co-link`, `--co-on-accent`, and, when `appearance.keepSchoolColours` is false or the student has not asked to keep the school's button colour, `--co-button` and `--co-on-button`. Never nav, `--co-on-nav` or the logo area (the school's menu and logo stay as they are). Confirm in the mock Canvas that overriding these variables really changes what the theme paints (if the theme paints some parts with literals instead of variables, say so and fix it only if it fits the budget).
* Cleanup: remove the style on route change away from a course, when the setting is turned off (storage change), on safe mode, on `co:teardown`, and when the dark mode flips (recompute). No timers that run forever, no MutationObserver loops. Idempotent: running twice leaves exactly one style tag.
* The colour string put in CSS must be a validated hex from `CO.colour.normalise`, never raw page or API text.
* Health: one line in the existing health report when it applied ("Course colour used" with the course id removed, or "Course colour: using a steady colour for this course"), nothing with course names.

## Task 4: the switch in the options page

A single calm switch in the Look section of the options page and the drawer: "Use each course's colour on its pages", with one line of help ("On a course page, links and the accent take that course's colour. Your menu and school logo are left alone. Needs no sign in; uses the colour you chose for the course in Canvas.") and a small live sample (two or three course dots with their accent buttons) that does not need network access (use the three mock colours in a fixed preview). Off by default. Built in JavaScript where possible (options/embed.html is a build copy of options.html). Keyboard operable, labelled, in the existing style, checked by the accessibility audit.

## Task 5: tests, look at it, docs

* Unit: route parsing (only digits ids, junk rejected), readable colour derivation over at least 300 random course colours plus awful ones (pure yellow, near white, near black, grey, neon) in light and dark surfaces proving 4.5:1 for link and on accent, the style text contains only validated hex, idempotence, cleanup, setting off does nothing, the setting is covered by export, import, reset and schema tests.
* Integration (mock Canvas): a course page gets the course accent (computed link and button colours), the dashboard and account pages do not, the quiz fixture has nothing of ours, switching the setting off or on live adds and removes it, a route change to a non course page removes it, dark mode keeps it readable, safe mode removes it, a failed colour call falls back and records health, the school's menu and logo colours are unchanged, the switch works in the drawer at 420 px, accessibility audit, and the whole tour test.
* Screenshots with the existing helpers at device scale 2, light and dark: a course page with the accent on and off (two courses with different colours), the switch in the Look section and in the drawer. View them with the Read tool as a calm minimal product designer and fix what looks loud or unfinished; at least two rounds. Put the best in `docs/screens/` (small PNGs, delete obsolete ones).
* Update `docs/MVP_REPORT.md`, `docs/TEST_CHECKLIST.md` (a real Canvas check: does the accent show on a real course page, and are the menu and logo untouched), `README.md`, `docs/A11Y_FINDINGS.md`, `docs/PRIVACY.md` (no new network calls: the existing read only colours call, nothing stored), `docs/STORE_LISTING.md`, and every doc that quotes sizes or counts. Remove the "skipped" design note about this feature from MVP_REPORT.

## Helper task (separate worktree): refresh the static site

The `site/` folder (landing page, privacy page, before and after slider) was made in Stage 12 before Stage 12 and 13 finished. Refresh ONLY `site/`: copy and images that now match what exists (sixty themes in light and dark pairs with search and a New chip, the theme maker, patterns, the Customise drawer, rings per class, privacy blur), using the images already in `docs/store/` (copy and, if needed, resize or convert them into `site/img/`; keep every image under 150 KB and the whole `site/` folder under 1.2 MB; no hotlinking, no external scripts, fonts or analytics). Honest claims only: say it has not yet been tested on a real Canvas by the author where the docs say so, keep the "free, no account, nothing leaves your device unless you switch it on" message in plain words, no invented user numbers, no fake reviews, no store badge links to a store listing that does not exist. Keep the page fast, accessible (landmarks, alt text, contrast, keyboard operable slider, reduced motion), responsive at phone width, vanilla HTML and CSS and a few lines of JS. Update `site/README.md`. Check the privacy page matches `docs/PRIVACY.md` and `docs/PERMISSIONS.md`. No em dashes or en dashes anywhere. Do not touch anything outside `site/`. Commit in the worktree branch only, do not push; the planner merges it.

## Tests to run before every push and at the end

`npm test`, `npm run test:int` (about 9 minutes, use name patterns while iterating and the full suite at the end), `node tools/audit.mjs` (0 findings), `npm run build`, `node tools/build.mjs --zip`. Check core is at most 150 KB (and at least 600 bytes lower than at the start of the stage), lazy at most 420 KB, package under 1 MB, the Chrome manifest unchanged apart from nothing.

## Process and report

Small commits, push after each task, stage only your own files (`git commit --only <paths>`). Commit messages end with these two lines exactly:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Final report, short and plain: what changed per task, test counts, sizes (core before and after, lazy, package), screenshots, deviations, anything skipped and why, what is unverified (a real Canvas: whether the page paints with the variables the way the mock does; Firefox), and what the author sees first.
