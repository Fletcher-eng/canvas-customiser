# Stage 3A: Fixes and Dark Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Fix the known problems from Phases 1 and 2 (flash on reload, widgets after in page navigation, quiz safety after in page navigation, tests that never failed first), then build dark mode: four presets, a schedule, readable contrast, painting for every colour role, a runtime pass that darkens the long tail of hard coded white areas, and same origin iframe support.

**Architecture:** Same as before: vanilla classic scripts on `globalThis.CO`, pure logic unit tested through `loadCO`, effects in thin files, heavy features lazy loaded by the service worker with `scripting.executeScript`. Dark mode is a pure colour decision (`schedule` plus `presets`) feeding the existing stylesheet generator, plus one new lazy module (`dark`) that tags hard coded white surfaces and dark text so the generated stylesheet can recolour them.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests.

**Spec:** `docs/PLAN.md` (sections 4 and 15, feature B in the brief), Phase 1 and 2 plans and reports in `docs/`.

## Global Constraints

Everything in the Phase 1 and Phase 2 plans still applies. Changed or new:

* Core scripts (manifest `content_scripts`) under 150 KB. **All lazy modules together under 250 KB** (replaces the 120 KB widgets only limit; update `tools/build.mjs`). Package under 1 MB.
* Settings schema moves to version 3 through a real migration. Version 1 and 2 settings and exports must still import.
* No frameworks, no network calls, no `eval`, no non literal `innerHTML`. No em or en dashes anywhere. Avoid hyphens in prose and UI text. camelCase file names.
* Quiz taking pages (route `quizTake`) get nothing, including after in page navigation. Iframes whose source host contains `quiz` are never touched.
* Dark mode never changes a page's content or behaviour, only colours.
* Everything visual honours `prefers-reduced-motion`.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 3, 6, 9 and 10.

## Review Focus

1. Quiz and tool safety after in page navigation: client side navigation from a normal page to `/courses/1/quizzes/2/take` must remove the stylesheet, the widgets, the dark attributes and pause every observer, and navigating back must restore them. Iframes with `quiz` in the host are never filtered or styled. (Tasks 2, 8)
2. Unreadable combinations: every preset must pass minimum contrast (text on bg and surface at least 7, muted text at least 4.5, link on surface at least 4.5, `onAccent` on accent, `onNav` on nav, `onButton` on button at least 4.5). The runtime pass must never leave light text on a light surface or dark text on a dark surface. (Tasks 4, 7)
3. The runtime pass looping or burning CPU: it must ignore the attribute changes it makes itself, process in small idle time chunks, cap work per second and per page, and switch itself off with a console note at 20000 elements. A 3000 element page must finish its first pass in under 800 ms in the test browser. (Task 7)
4. Schedule edge cases: hours that cross midnight (19:00 to 07:00), `from` equal to `to`, minutes only values, invalid or missing latitude and longitude, polar day and night, a clock or time zone change while a tab is open, the device preference changing live. (Task 5)
5. Iframe surprises: sandboxed frames and cross origin frames that throw on `contentDocument`, frames that reload, frames inserted later, `about:blank` frames, detached frames. None may throw an uncaught error. (Task 8)

## Facts from earlier phases (use them)

* Roles: bg, surface, surfaceRaised, text, textMuted, border, link, accent, onAccent, nav, onNav, header, button, onButton, danger, success. `CO.tokens.cssVar(role)` gives `--co-...`. `CO.themes.cssFor(settings, selectors)` builds the stylesheet; `buildCss` emits the `:root` variable block then one rule per paint rule for each role with a non null colour. Seven roles have paint rules today. The cache key `themeCache` holds `{v, css}` and `CO.themes.BUILD_VERSION` guards it.
* The injector (`src/core/injector.js`) reads `themeCache`, `safeMode` and `settings` in one storage call, applies the cached css at once, reconciles, listens to storage changes, runs a Canvas sanity check at `DOMContentLoaded`, and sets `data-co-state` on `documentElement`. `CO.lazyLoad(module)` asks the service worker for a lazy module (`background/lazy.js` table `MODULES`, all main frame only). Widgets already listen for safe mode through storage.
* Canvas dashboard and course pages carry elements marked `fs-exclude` (privacy markers for names). Dark mode and the runtime pass must not touch those semantics, only colours.
* Verified selectors are in `src/config/selectors.js` with statuses. New selectors you add there must be `status: "unverified"` with `source: "derived"`. A `missing` element must never be referenced.
* React areas use generated class names such as `css-1yv5rps-view--flex-flex`. Never match the hash. Match on the stable suffix with `[class*="-view"]` style selectors only when unavoidable, and on `data-testid`, `role`, ids and long lived Canvas classes first.
* Test harness helpers: `launch, setSettings, setLocal, getLocal, clearLocal, getBg, waitFor`. The mock server serves fixtures and the mock API.

## File Map

```
src/core/injector.js          (modify) sync mirror, route watcher, dark state, timers
src/core/darkPresets.js       four presets
src/core/schedule.js          isDark, nextChange, sunTimes
src/core/colour.js            (modify) luminance, contrast, mix helpers
src/core/themes.js            (modify) effective colours, dark extras, BUILD_VERSION 2
src/core/boot.js              (modify) route change handling, dark module request
src/config/schema.js          (modify) version 3
src/config/selectors.js       (modify) more elements, full paint list, frame lists
src/background/lazy.js        (modify) module "dark"
src/dark/remap.js frames.js boot.js   lazy dark module
src/options/*                 (modify) appearance section, contrast report
src/popup/*                   (modify) dark mode quick switch
tests/...                     new unit and integration tests, fixtures
docs/PHASE3A_REPORT.md
```

## Shared Types

```
Settings v3 adds:
  appearance: { mode: "off"|"on"|"schedule" (default "off"),
                preset: "dark"|"dim"|"amoled"|"pastel" (default "dark"),
                schedule: { kind: "device"|"hours"|"sunset" (default "device"),
                            from: "HH:mm" (default "19:00"), to: "HH:mm" (default "07:00"),
                            lat: number|null, lon: number|null },
                remap: boolean (default true), darkenTools: boolean (default true) }
  theme.darkColours: { [Role]: string|null }   // like theme.colours, applies only while dark
Mirror (page localStorage key "easelBoot"): { v: number, css: string, safe: boolean, domains: string[] }
Event on document: "co:teardown" and "co:resume" (no detail), same JS world as every Easel module.
documentElement attributes: data-co-state gains "neverTouch"; data-co-dark="1" while dark is active.
Remap attributes: data-co-s="surface"|"raised", data-co-t="text"|"muted"|"link", data-co-b="border".
```

---

### Task 1: Flash fix: a synchronous mirror of the last theme

**Files:** Modify `src/core/injector.js`. Test: `tests/unit/injector.test.js` (extend), `tests/integration/engine.test.js` (harden the flash test).

**Why:** the async storage read finishes after the first frame about half the time, so a dark theme can blink white. A page `localStorage` read is synchronous, so the sheet can be adopted before any frame.

* [ ] **Step 1: Write failing tests.** Unit: `CO.injector.readMirror(storage, hostname, testHosts)` returns `null` for missing, malformed, wrong `v`, or over 300000 characters; returns the object for a good one; `CO.injector.mirrorDecision(mirror, hostname, pathname)` is `{apply: true}` only when `mirror.safe` is false, the route is not `neverTouch`, and the hostname is a default host, a test host, or in `mirror.domains`. Integration: replace the flash test with one that runs the page load 20 times in a loop (fresh page each time, slow server) and asserts every time that `adoptedStyleSheets.length >= 1` at the first `requestAnimationFrame` after the cache has been written once. All 20 must pass.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** At the very start of `start` read the mirror from `localStorage` in a try block (access can throw), apply its css at once when `mirrorDecision` allows, then continue with the existing async path. Whenever the async path settles on css, safe state or domains, write the mirror back (skip writing when the css is over 300000 characters). Clear the mirror on `resetAll`. The mirror holds colours and domains only, never grades, notes or tokens.
* [ ] **Step 4: Run `npm test` and the engine integration tests; confirm all 20 loops pass, twice.**
* [ ] **Step 5: Commit** `Apply the last theme synchronously from a page storage mirror`.

### Task 2: In page navigation: teardown, resume and late loading

**Files:** Modify `src/core/injector.js`, `src/core/boot.js`, `src/widgets/boot.js`. Test: `tests/unit/route.test.js` (extend), `tests/integration/navigation.test.js`.

* [ ] **Step 1: Write failing tests.** Integration: on a dashboard page with a clock widget and a painted theme, `history.pushState({}, "", "/courses/1/quizzes/2/take")` makes, within 1.5 seconds, `adoptedStyleSheets.length` 0, `data-co-state` equal `neverTouch`, the widgets host gone and `data-co-widgets` absent; `pushState` back to `/` restores the sheet and widgets. A settings page where Easel loaded nothing (widgets off) followed by `pushState` to `/` after turning widgets on loads the widgets module without a reload.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement** a route watcher in the injector: listen to `window.navigation` `currententrychange` when it exists, and always keep a 1000 ms poll of `location.pathname` while the tab is visible as a fallback. On a change into a `neverTouch` route: `sheet.clear()`, set `data-co-state="neverTouch"`, remove `data-co-dark` and every `data-co-s`, `data-co-t`, `data-co-b` attribute, and dispatch `co:teardown` on `document`. On a change out of it: redo the normal start decision, dispatch `co:resume`. In `core/boot.js` re run the "does this route want widgets or dark mode" check on every route change and call `CO.lazyLoad`. In `widgets/boot.js` and later `dark/boot.js`, tear down on `co:teardown` and rebuild on `co:resume`.
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Handle in page navigation for quiz safety and late widget loading`.

### Task 3: Make the unwritten failures real

**Files:** none new. Modify only to restore code after checks.

* [ ] **Step 1:** For each of `notes`, `courseCards`, `todo` and `pet` browser test files, make one targeted break in the implementation (for example: render notes with `innerHTML`, drop the nickname preference, stop hiding submitted planner items, ignore reduced motion), run just that test file, and confirm at least one assertion fails. Restore the code with `git checkout` of the file. If a break does not fail any test, add the missing assertion and rerun.
* [ ] **Step 2:** Run `npm test` and `npm run test:int`; confirm PASS and a clean `git status` apart from added assertions.
* [ ] **Step 3: Commit** `Strengthen widget tests after checking they can fail`, then push the branch.

### Task 4: Colour maths and dark presets

**Files:** Modify `src/core/colour.js`. Create `src/core/darkPresets.js`. Test: `tests/unit/colour.test.js` (extend), `tests/unit/darkPresets.test.js`.

**Interfaces:**
* `CO.colour.luminance(hex: string): number` relative luminance 0 to 1 (WCAG formula) of a normalised hex, alpha ignored. `CO.colour.contrast(a: string, b: string): number` ratio 1 to 21. `CO.colour.mix(a, b, t: number): string` linear mix in sRGB returning normalised hex. `CO.colour.parseToRgba(css: string): {r,g,b,a} | null` for `rgb(...)`, `rgba(...)` and hex, used by the runtime pass on computed styles.
* `CO.darkPresets`: `{ dark, dim, amoled, pastel }`, each a full map of the 16 roles to normalised hex, plus `CO.darkPresets.LABELS` (`Dark`, `Dim`, `AMOLED black`, `Pastel dark`). `amoled` uses `#000000` for `bg`. `dim` is the softest (a blue grey around `#1f2933`). `pastel` uses soft tinted surfaces with light text. Keep `accent` readable on `surface` (at least 3 to 1) and `link` at least 4.5 to 1 on `surface`.

* [ ] **Step 1: Write failing tests.** `luminance("#ffffff") === 1`, `luminance("#000000") === 0`; `contrast("#000000", "#ffffff")` is 21 within 0.01; `contrast("#777777", "#ffffff")` is about 4.48; `mix("#000000", "#ffffff", 0.5)` is `#808080` or `#7f7f7f`; `parseToRgba("rgba(0, 175, 215, 0.5)")` and `"rgb(1, 2, 3)"` and `"#0af"` parse and `"banana"` is null. For every preset: all 16 roles are valid hex; `contrast(text, bg) >= 7`, `contrast(text, surface) >= 7`, `contrast(textMuted, bg) >= 4.5`, `contrast(textMuted, surface) >= 4.5`, `contrast(link, surface) >= 4.5`, `contrast(onAccent, accent) >= 4.5`, `contrast(onNav, nav) >= 4.5`, `contrast(onButton, button) >= 4.5`, `contrast(accent, surface) >= 3`, and `luminance(bg) < 0.1` (Review Focus 2).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement** both files; tune preset values until the tests pass.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add contrast maths and four dark presets`.

### Task 5: The schedule

**Files:** Create `src/core/schedule.js`. Test: `tests/unit/schedule.test.js`.

**Interfaces:**
* `CO.schedule.isDark(appearance, date: Date, deviceDark: boolean): boolean`. `mode "off"` false, `"on"` true, `"schedule"` by `schedule.kind`: `device` returns `deviceDark`; `hours` is true from `from` up to but not including `to`, wrapping midnight when `from > to`, always false when `from === to`; `sunset` is true from sunset to next sunrise using `sunTimes` for `lat` and `lon`, falling back to the `hours` rule when either is null or invalid.
* `CO.schedule.nextChange(appearance, date, deviceDark): number | null` the epoch milliseconds of the next boundary, or null when there is none (`off`, `on`, `device`, or `from === to`).
* `CO.schedule.sunTimes(date: Date, lat: number, lon: number): { sunrise: Date, sunset: Date } | { polar: "day" | "night" }` using the simple NOAA sunrise equation, accurate to within 5 minutes outside polar regions.
* `CO.schedule.parseTime(text: string): number | null` minutes since midnight for `H:mm` or `HH:mm`, else null.

* [ ] **Step 1: Write failing tests** with fixed dates built from local components: hours 19:00 to 07:00 is dark at 22:00, 03:00 and 06:59, light at 07:00 and 12:00 and 18:59; hours 07:00 to 19:00 is the reverse; `from === to` is never dark; `"7:5"` and `"25:00"` parse to null and make the schedule fall back to the defaults; `nextChange` at 12:00 for 19:00 to 07:00 is today 19:00, and at 22:00 it is tomorrow 07:00; across a DST change the result is still a real later time; `sunTimes` for lat 40.7, lon minus 74.0 on 2026-06-21 has sunrise between 05:20 and 05:40 and sunset between 20:20 and 20:40 local to New York (compare in UTC with a 15 minute tolerance), and for lat 78 on that date returns `{polar: "day"}`; invalid lat 95 falls back to hours; `device` follows `deviceDark` (Review Focus 4).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add dark mode schedule with hours, sunset and device`.

### Task 6: Settings version 3 and effective colours

**Files:** Modify `src/config/schema.js`, `src/core/themes.js`, `src/core/tokens.js` if needed. Test: `tests/unit/schema.test.js`, `tests/unit/themes.test.js` (extend). Update tests that expect version 2.

**Interfaces:**
* `CO.schema.VERSION = 3`; `defaults()` gains `appearance` and `theme.darkColours` as in Shared Types; `MIGRATIONS[3]` merges the new defaults over a version 2 object. `validate` checks the new fields (enums, `HH:mm` strings that `parseTime` accepts else the default plus an error, `lat` in minus 90 to 90 and `lon` in minus 180 to 180 or null, booleans, dark colours normalised like light ones).
* `CO.themes.BUILD_VERSION = 2`. `CO.themes.effectiveColours(settings, dark: boolean): {[Role]: string | null}` returns, when dark, the preset's 16 colours overlaid by non null `theme.darkColours`; when light, `theme.colours`.
* `CO.themes.cssFor(settings, selectors, ctx?: { dark: boolean })` (the `ctx` defaults to light) builds from the effective colours. When `dark`: also emits `html{color-scheme:dark}`, and when `appearance.remap` the remap attribute rules (Task 7), and when `appearance.darkenTools` the tool frame rule (Task 8). The `:root` variable block always lists all 16 variables.

* [ ] **Step 1: Write failing tests.** v2 object migrates to v3 keeping its colours; invalid `appearance.preset` falls back with an error; `lat: 95` is rejected with an error and null; `effectiveColours` in dark mode with `darkColours.accent = "#ff0000"` returns the preset values for everything else and `#ff0000` for accent; light mode returns only user light colours; `cssFor` with dark true contains `color-scheme:dark` and a rule for **every** role's `--co-` variable usage (Task 7 adds the paint rules, so for now assert the dark css contains the `bg` and `surface` values from the preset); `cssFor` with dark false is byte for byte identical to the old behaviour for the same light settings.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add settings version 3 with appearance and dark colours`, then push the branch.

### Task 7: Paint every role, then the runtime pass

**Files:** Modify `src/config/selectors.js`, `src/core/themes.js`, `src/background/lazy.js`, `tools/build.mjs`, `src/core/boot.js`. Create `src/dark/remap.js`, `src/dark/boot.js`. Test: `tests/unit/selectors.test.js`, `tests/unit/themes.test.js`, `tests/unit/remap.test.js`, `tests/integration/dark.test.js`, fixture `tests/fixtures/darkTail.html`.

**Part A, full paint coverage (selectors config).** Add derived, `unverified` elements and paint rules so that **every one of the 16 roles has at least one paint rule** (`paintedRoles(selectors).length === 16`). Starting set (add only well formed selectors, keep the list small, about 25 new elements): text inputs and textareas and selects (surface and text and border), primary buttons `.Button--primary, .btn-primary` (button and onButton), secondary buttons (surfaceRaised and text), dialogs and menus (`.ui-dialog, .ui-menu, [role=dialog]`: surface), tables (`.ic-Table`, borders and surfaceRaised for header rows), the breadcrumb bar `.ic-app-nav-toggle-and-crumbs` (header), the right sidebar and course menu (already), the rich text editor chrome (`.tox .tox-toolbar, .tox .tox-menubar, .tox .tox-statusbar`: surfaceRaised and text), `hr` and generic borders (border), links in the content (link, already), muted text (`.ic-Dashboard-header__title`-like helpers are unknown, so use `small, .subtitle, .ic-description` as a starter set for textMuted), `.alert-error, .error_text` (danger), `.alert-success` (success), and accent for focus outlines `:focus-visible` inside `#application` as an outline colour rule. React popovers, modals and trays: `[class*="-modal__"], [class*="-popover"], [class*="-tray"]` background surface and text colour. Mark every new element `status: "unverified"`, `source: "derived"`.

**Part B, `dark/remap.js`.** `CO.dark.createRemap(env: { doc, win, now, schedule }) -> { start(), stop(), scan(root) }`.
* Walks `doc.body` in idle chunks (`requestIdleCallback` when present else `setTimeout 0`), at most 8 ms of work per chunk, processing at most 1500 elements per second. Skips `svg, img, picture, video, canvas, iframe, script, style, noscript, link, meta`, the `#coWidgetsHost` host, anything inside `[data-co-skip]`, and any element inside an iframe.
* For each element read `getComputedStyle` once: if the background colour parses with alpha at least 0.6 and `luminance(bg) >= 0.72` set `data-co-s="surface"` (or `"raised"` when the luminance is below 0.92 and the element has a parent already tagged `surface`); else if it is darker leave it alone. If the element has a direct non empty text node and `luminance(color) <= 0.35` set `data-co-t="text"`, or `"muted"` when luminance is between 0.18 and 0.35 and the colour is greyish (channel spread under 24), and for `a` elements set `data-co-t="link"` when `luminance <= 0.4`. If a border colour has luminance at least 0.7 set `data-co-b="border"`. Never tag an element whose own text is already light on a dark surface. Remove stale tags when a re scan finds the element no longer matches.
* `MutationObserver` on `doc.body` (`childList`, `subtree`, `attributes` limited to `class` and `style`) queues the changed subtree roots; records made by its own `setAttribute` calls are ignored by checking `attributeName` for `data-co-*`. A hard stop at 20000 processed elements per page: `stop()`, `console.debug("Easel: remap stopped, page too large")`, and set `data-co-remap="off"` on `documentElement`.
* `stop()` disconnects the observer, cancels pending chunks and removes every `data-co-s`, `data-co-t`, `data-co-b`.
* The rules that act on the tags live in the generated css when `appearance.remap` and dark: `[data-co-s="surface"]{background-color:var(--co-surface) !important}`, `[data-co-s="raised"]{background-color:var(--co-surface-raised) !important}`, `[data-co-t="text"]{color:var(--co-text) !important}`, `[data-co-t="muted"]{color:var(--co-text-muted) !important}`, `[data-co-t="link"]{color:var(--co-link) !important}`, `[data-co-b="border"]{border-color:var(--co-border) !important}`.
* `dark/boot.js` starts the remap when `data-co-dark` is `1` and the settings allow it, stops on `co:teardown`, restarts on `co:resume`, stops when dark turns off. `core/boot.js` and the injector request the lazy module `dark` (add a `dark` entry to `MODULES` listing `dark/remap.js`, `dark/frames.js` and `dark/boot.js`; `core/colour.js` is already loaded by the core scripts) through `CO.lazyLoad("dark")` whenever the effective state is dark. The injector sets and removes `data-co-dark`.

* [ ] **Step 1: Write failing tests.** Unit: selectors test asserts `paintedRoles` returns all 16 roles and that every selector string passes the existing safety regex; `remap.test.js` tests a pure classifier `CO.dark.classify({ bg, color, tag, hasText, border, parentSurface }) -> { s, t, b }` over a table: white bg dark text gives surface and text; `#f4f4f4` bg gives raised only inside a surface parent; blue button bg `#0374b5` gives no surface; grey text `#8b969e` gives muted; blue link `#0e68b3` on `a` gives link; light text `#ffffff` on a dark surface gives nothing; transparent bg gives nothing. Integration (`dark.test.js`, fixture with a hard coded white nested structure, a `css-1abc-view` container, a blue button, a muted grey line, a blue link, an image, a `fs-exclude` avatar, and 3000 filler elements): with `appearance.mode "on"` and preset dark, the computed bg of the white structure equals the preset `surface` within 2 seconds, text is readable (contrast of computed colour and bg at least 7), the muted line and link meet 4.5, the blue button keeps its colour, the image has no `filter`, `data-co-dark` is `1`; first pass over the 3000 element page finishes in under 800 ms (record start and `data-co-remap-done` timing in the test via a dataset timestamp the module sets); adding 200 elements later gets them tagged; turning dark off removes every tag; `pushState` to a quiz take path removes every tag and pauses (Task 2 event); 25000 elements stops the pass with `data-co-remap="off"` and no page error (Review Focus 3).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement Parts A and B.** Update the lazy budget check in `tools/build.mjs` to 250 KB for all lazy modules together.
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Paint every colour role and darken hard coded areas at runtime`.

### Task 8: Iframes and external tools

**Files:** Create `src/dark/frames.js`. Modify `src/config/selectors.js`, `src/dark/boot.js`, `src/core/themes.js`. Test: `tests/unit/frames.test.js`, `tests/integration/frames.test.js`, fixtures.

**Interfaces:**
* Selectors config gets `frames`: `{ editorFrames: "iframe.tox-edit-area__iframe", toolFrames: "iframe#tool_content, .tool_content_wrapper iframe, iframe.tool_launch", neverTouchFrameHosts: ["quiz"] }` (substrings matched against the frame source host), all `unverified`, `source: "derived"`.
* `CO.dark.frameBaseCss(): string` builds the small css for a same origin frame document: `html,body{background:var(--co-bg,#1b1f23) !important;color:var(--co-text,#e6e9ec) !important}`, `a{color:var(--co-link) !important}`, `table,td,th{border-color:var(--co-border) !important}`, with the `--co-` variables defined at `html`. `CO.dark.frameAllowed(src: string | null, hostname: string): boolean` false when the source host contains a `neverTouchFrameHosts` entry.
* `dark/frames.js` handles frames: for each same origin `iframe` (try on `contentDocument`; a thrown error or null skips the frame silently) it adopts a sheet built with that frame window's own `CSSStyleSheet` (or falls back to a `<style>` element), and re applies on the frame's `load` event and when the frame is replaced. A `MutationObserver` on the main document catches frames added later. Removing dark mode removes the frame styles. For cross origin tool frames matching `toolFrames` the generated css (when `appearance.darkenTools`) adds `filter:invert(1) hue-rotate(180deg)` on the iframe element itself, never on frames that fail `frameAllowed` (the filter rule cannot test the host, so `frames.js` marks allowed frames with `data-co-tool="1"` and the css targets `iframe[data-co-tool="1"]`).

* [ ] **Step 1: Write failing tests.** Unit: `frameAllowed("https://quiz-lti-iad-prod.instructure.com/x", "school.instructure.com")` false; a normal tool host true; null true. Integration: a fixture with a same origin `about:blank` frame and a `srcdoc` frame with a white page and dark text becomes dark; a frame added 1 second later also does; a sandboxed frame (`sandbox=""`) and a cross origin frame produce no `pageerror`; a cross origin tool frame inside `.tool_content_wrapper` gets `data-co-tool="1"` and the inverting filter, while a frame whose src host contains `quiz` gets neither; turning dark off removes all of it (Review Focus 1 and 5).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Wrap each frame operation in `CO.guard`.
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Darken same origin frames and external tools`.

### Task 9: Live dark state in the injector, plus options and popup

**Files:** Modify `src/core/injector.js`, `src/options/options.html`, `options.js`, `options.css`, `src/popup/popup.html`, `popup.js`. Test: `tests/integration/appearance.test.js`.

**Interfaces:**
* The injector computes `dark = CO.schedule.isDark(settings.appearance, new Date(), matchMedia("(prefers-color-scheme: dark)").matches)` before building css, passes `{ dark }` to `cssFor`, sets `data-co-dark`, listens to the media query change, schedules a timeout for `nextChange` (re armed on every settings change and on `visibilitychange`, and never longer than 6 hours so clock or zone changes self correct), and requests `CO.lazyLoad("dark")` when dark and remap or frames are on. The mirror (Task 1) stores the css of the state used last.
* Options page, new section "Appearance": mode select (Off, Always dark, On a schedule), preset select with a small colour swatch strip, schedule kind select with `from` and `to` time inputs, latitude and longitude number inputs with a short note that they never leave the device and are optional, switches "Darken hard coded areas" and "Darken external tools (can change their colours)". A "Contrast report" list under the colours section checks the current effective palette against the rules from Task 4 and shows each failing pair in words with the ratio ("Link on surface is 3.1 to 1, needs 4.5"), with a pass message when all pass. The Colours section gets a "Editing: Light colours / Dark colours" toggle that edits `theme.colours` or `theme.darkColours`.
* Popup: a three way "Dark mode" control (Off, On, Schedule) bound to `appearance.mode`.

* [ ] **Step 1: Write failing integration tests.** Setting `appearance.mode "on"` repaints an open tab dark without a reload and `data-co-dark` is `1`; switching to `"off"` restores the light theme; `schedule` with hours covering the current time makes it dark and hours not covering it light (build the hours from the test machine's clock); changing the preset repaints live; `darkColours.accent` overrides only accent; the popup control changes `appearance.mode`; the options contrast report lists a deliberately bad pair after setting `darkColours.link` to a low contrast value and shows the pass message for the default presets; the page that was dark when closed is dark on reload with `adoptedStyleSheets.length >= 1` at first frame (the mirror).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int` (twice); confirm PASS.**
* [ ] **Step 5: Commit** `Add live dark state, appearance settings and contrast report`, then push the branch.

### Task 10: Report and final checks

**Files:** Create `docs/PHASE3A_REPORT.md`. Modify `README.md` (one line).

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE3A_REPORT.md`:** what was built; how to turn dark mode on (popup control or settings), the four presets, the schedule options; real test counts; package, core and lazy sizes against 1 MB, 150 KB and 250 KB; what could break (all new selectors are derived and unverified, the runtime pass is a heuristic, third party tool frames can look odd with the invert filter, the first dark paint of React areas can lag a moment behind the shell, sunset needs a typed latitude and longitude); known gaps (no theme library, gradients, background image or fonts yet: Stage 3B); decisions the builder made; the exact commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 3A report`, push, and stop. Do not start Stage 3B.

---

## Self Review (done when writing)

* **Spec coverage:** flash (Task 1), in page navigation and quiz safety (Task 2), tests proven able to fail (Task 3), presets with contrast (Task 4), schedule by hours, sunset or device (Task 5), versioned settings (Task 6), all roles painted plus long tail runtime pass (Task 7), iframes, editor and tools (Task 8), live state, options, popup, contrast checker (Task 9). Theme library, gradients, background image, fonts are Stage 3B.
* **Type consistency:** `CO.schedule.isDark/nextChange/sunTimes/parseTime`, `CO.darkPresets`, `CO.colour.luminance/contrast/mix/parseToRgba`, `CO.themes.effectiveColours/cssFor(settings, selectors, ctx)`, `CO.dark.classify/createRemap/frameBaseCss/frameAllowed`, `CO.injector.readMirror/mirrorDecision`, the `data-co-*` attribute names and the `co:teardown` and `co:resume` events are each defined once and spelled the same in later tasks.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
