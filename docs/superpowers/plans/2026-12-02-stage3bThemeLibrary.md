# Stage 3B: Theme Library and Visual Extras Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** A portable theme library (bundled stock themes, save, duplicate, delete, import and export as JSON, palette import from hex codes), gradient headers stored as structured data, a custom background image with blur, opacity and overlay, fonts (system and Google fonts downloaded once and stored locally) with size, weight and line height, and a Network log that shows every outside request.

**Architecture:** A new `look` block in settings (version 4) holds gradient, background and font. Pure builders (`themeLib`, `gradient`, `palette`) feed the existing stylesheet generator. Heavy runtime parts live in one new lazy module `look` (background drawing and font loading). Themes are plain data with a version field and strict validation, never CSS text.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests.

**Spec:** `docs/PLAN.md` and feature B (items 6 and 7) in the brief. Read `docs/PHASE3A_REPORT.md` first: Stage 3A may have deviated from its plan, and its report wins where they differ.

## Global Constraints

Everything in the earlier plans still applies. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 250 KB (raise to 300 KB if this stage needs it and say so in the report), package under 1 MB.
* Settings schema moves to version 4 through a real migration. Older settings and exports must still import.
* No network calls except the two font hosts below, and only after the author picks a Google font. Network requests are made only from an extension page (options) or the service worker, never from a Canvas page, and every one is recorded in the Network log (time, host, purpose; never the full URL and never any query).
* Font hosts `https://fonts.googleapis.com/*` and `https://fonts.gstatic.com/*` are requested as optional host permissions inside the click that picks a Google font. They are already covered by the manifest's `optional_host_permissions` `https://*/*`.
* Theme files hold data only: colours must pass `CO.colour.normalise`, numbers are range checked, names are at most 40 characters and always shown through `textContent`. No CSS text, no URLs, no image data inside a theme file.
* A background image never leaves the device, is not part of exports or theme files, and is stored locally only.
* Everything animated honours `prefers-reduced-motion` and pauses while the tab is hidden.
* No em or en dashes anywhere. Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 3, 6 and 9.

## Review Focus

1. Hostile theme or palette input: a theme file with a colour like `red;}body{display:none`, a gradient stop `url(http://x)`, a 1 MB name, a `__proto__` key, 500 stops; a palette text full of non hex noise. Expect rejection or safe clamping, nothing written on rejection, no injected CSS. (Tasks 1, 2, 3)
2. Unreadable results: a palette whose colours are all close in luminance must still give text on background at least 4.5 to 1 in the assigned roles; a gradient behind nav text must keep `onNav` readable or warn. (Tasks 2, 6)
3. The background image under a strict page CSP (for example `img-src 'self'`): it must still show, which rules out CSS `url(data:)` and `url(blob:)` on the page. Huge or broken uploads (a 40 MB photo, a corrupt file, a GIF, an SVG with a script) must be refused or safely re encoded to WebP. (Task 7)
4. Google font flow: permission denied, no network, a CSS reply with no usable font files, a font family name with quotes or semicolons, and files stored in the wrong size. Expect a calm message, no half installed font, no uncaught error, and nothing requested from a Canvas page. (Tasks 8, 9)
5. Quota and size: a stored background plus fonts must stay under about 6 MB in `storage.local`; going over must give a clear message and keep the old state. (Tasks 7, 8)

## Facts from earlier stages (use them)

* `CO.themes.cssFor(settings, selectors, ctx)` builds the stylesheet from effective colours; the paint rules live in `src/config/selectors.js`; `data-co-dark`, the `co:teardown` and `co:resume` events, the page `localStorage` mirror `easelBoot`, `CO.lazyLoad(module)` and the `MODULES` table in `src/background/lazy.js` exist from Stage 3A.
* Content scripts cannot read the extension's IndexedDB or run network requests that bypass page CORS. Extension pages and the service worker can read `storage.local` and, with host permission, fetch other origins.
* Widgets read colours through `--co-*` variables and have a title bar; they can use a new `--co-gradient` variable.
* The test server and harness are in `tests/helpers`. The test build appends `CO.testHosts = ["127.0.0.1"]` to `core/ns.js`.

## File Map

```
src/config/schema.js            (modify) version 4: look, activeThemeId
src/core/gradient.js            gradientCss, validate
src/core/palette.js             parsePalette, assignPalette
src/core/themeLib.js            validateTheme, fromSettings, applyToSettings, export and import text
src/core/netlog.js              network log writer and reader
src/core/themes.js              (modify) gradient, font and background css
src/look/background.js          draws the image on a canvas behind the page
src/look/fonts.js               loads stored fonts with FontFace
src/look/boot.js                starts and stops the look module
src/background/lazy.js          (modify) module "look"
src/options/stockThemes.json    8 bundled themes
src/options/*                   (modify) Themes, Look, Network log sections
src/options/fontsFetch.js       Google font download (options page only)
tests/...                       new unit and integration tests
docs/PHASE3B_REPORT.md
```

## Shared Types

```
Settings v4 adds:
  activeThemeId: string | null
  look: {
    gradient:   { enabled: false, target: "nav" | "navAndWidgets", angle: 90 (0..360), speed: 0 (0..3),
                  stops: [{ colour: hex, pos: 0..100 }] (2 to 5, sorted by pos) },
    background: { enabled: false, blur: 0 (0..30), opacity: 1 (0.1..1),
                  overlayColour: "#000000", overlayOpacity: 0.35 (0..0.9), fit: "cover" | "contain" },
    font:       { family: "" (empty means Canvas default), source: "system" | "google",
                  size: 100 (80..140, percent), weight: 0 (0 is default, else 300..800 in steps of 100),
                  lineHeight: 0 (0 is default, else 1.2..2.0) }
  }
Theme (portable file): { app: "easel", kind: "theme", version: 1, name: string (1..40),
                         colours: {Role: hex|null}, darkColours: {Role: hex|null},
                         preset?: "dark"|"dim"|"amoled"|"pastel", gradient?: Gradient, font?: { family, source, size, weight, lineHeight } }
Library record in storage.local key themeLibrary: { [id: /^[a-z0-9]{8}$/]: Theme }   (max 40)
Storage keys added: themeLibrary, backgroundImage ({ dataUrl: string, w, h, bytes }), fonts ({ [familyKey]: { family, files: [{ weight, style, base64 }], bytes } }), networkLog ([{ t, host, purpose }], newest first, max 100)
Dom hooks: #coBackdropHost (canvas inside an open shadow root), documentElement data-co-look="1" while the look module runs.
```

---

### Task 1: Schema version 4, gradient and theme validation

**Files:** Create `src/core/gradient.js`, `src/core/themeLib.js`. Modify `src/config/schema.js`. Test: `tests/unit/gradient.test.js`, `tests/unit/themeLib.test.js`, `tests/unit/schema.test.js` (extend).

**Interfaces:**
* `CO.gradient.validate(raw): { ok, errors, value }` enforces the Shared Types ranges (stops 2 to 5, positions clamped and sorted, colours normalised, a bad colour drops the stop with the error `look.gradient.stops[i]`; fewer than 2 valid stops disables the gradient). `CO.gradient.css(gradient): string` returns `linear-gradient(<angle>deg, <colour> <pos>%, ...)` built only from validated numbers and normalised hex, or `""` when disabled. No other input reaches the string.
* `CO.themeLib.validateTheme(raw): { ok, errors, value }` for the portable Theme type: rejects `app` not `"easel"`, `kind` not `"theme"`, `version` not 1, and over 100000 characters of JSON; skips blocked keys; normalises colours; validates gradient and font fields with the same rules as settings; clamps the name or rejects an empty one.
* `CO.themeLib.fromSettings(settings, name): Theme`, `CO.themeLib.applyToSettings(settings, theme): Settings` (copies colours, darkColours, preset, gradient and font into settings, leaves modes, schedules, domains, widgets and the background alone), `CO.themeLib.toText(theme): string` (pretty JSON), `CO.themeLib.fromText(text): { ok, errors, theme }`.
* Schema version 4 with a real migration adding `activeThemeId: null` and `look` defaults; `validate` covers every new field (the font family: at most 60 characters, letters, digits, spaces and the characters `.`, `_` and `'` only, else the default plus an error).

* [ ] **Step 1: Write failing tests.** A theme with `colours.bg = "red;}body{display:none"` is rejected with an error naming `colours.bg`; a gradient stop colour `url(http://x)` drops that stop; 500 stops are refused; `toText` then `fromText` round trips a stock style theme; a theme with extra key `__proto__` leaves `({}).polluted` undefined; `gradient.css` for two stops at angle 90 gives exactly `linear-gradient(90deg, #112233 0%, #445566 100%)`; fewer than 2 valid stops gives `""`; a v3 settings object migrates to v4 keeping its colours and appearance; font family `"A;b"` is rejected, `"Open Sans"` accepted (Review Focus 1).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add settings version 4 with look, gradient and portable theme validation`.

### Task 2: Palette import

**Files:** Create `src/core/palette.js`. Test: `tests/unit/palette.test.js`.

**Interfaces:**
* `CO.palette.parse(text: string): string[]` returns unique normalised hex colours found as `#rgb`, `#rrggbb` or `#rrggbbaa` tokens in the text (any separators, any case), at most 12, ignoring everything else.
* `CO.palette.assign(hexes: string[]): { colours, darkColours }` maps the list to the 16 roles by rules: sort by luminance; lightest becomes light `bg`, next light `surface` (or `bg` mixed toward white when there is only one light colour), darkest becomes light `text` and dark `bg`, the most saturated becomes `accent` and `button` and `nav`, a second saturated one becomes `link` and `header`, `onAccent` `onNav` `onButton` are whichever of white or near black has the better contrast with the role they sit on, `border` is `bg` mixed toward `text` by 0.2, `textMuted` is `text` mixed toward `bg` by 0.35, `danger` and `success` are kept at fixed readable red and green unless the palette has a close match; dark mode colours reverse the lightness mapping. **After assignment every pair that must be readable is corrected by mixing toward black or white until its contrast is at least 4.5** (`text` on `bg` and `surface`, `textMuted` on `bg`, `link` on `surface`, `onAccent` on `accent`, `onNav` on `nav`, `onButton` on `button`) for both light and dark maps. Fewer than 2 input colours returns `{ colours: null, darkColours: null }`.

* [ ] **Step 1: Write failing tests.** `parse("#FF0000, #0f0 blue #00ff0080 #zzz #123456")` gives four colours (three plus the alpha one normalised) and drops noise; a 20 colour list truncates to 12; `assign` of five typical palette colours returns all 16 roles in both maps, valid hex, and passes every contrast pair above; `assign` of two nearly identical greys still passes every pair (Review Focus 2); `assign([])` and a single colour return null maps.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Use `CO.colour.contrast` and `mix`.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add palette import with guaranteed readable pairs`.

### Task 3: Stock themes and the library store

**Files:** Create `src/options/stockThemes.json`. Modify `src/core/themeLib.js`. Test: `tests/unit/themeLib.test.js` (extend), `tests/unit/stockThemes.test.js`.

**Interfaces:**
* `stockThemes.json` is an array of 8 Theme objects: Classic Canvas (all null, no change), Midnight (dark preset `dark`, blue accent), Forest (green), Sunset (warm with a gradient, speed 0), Ocean (teal with a gradient), Paper (high readability light with serif font family `Georgia`, source system), Lavender (soft purple) and High contrast (black and yellow, contrast at least 10). Each has a distinct name and passes `validateTheme`.
* `CO.themeLib.createLibrary(area, opts?: { now, random })` over the `themeLibrary` key returns `{ list(): Promise<{id, theme}[]>, save(theme): Promise<string>, duplicate(id): Promise<string>, remove(id): Promise<void>, rename(id, name): Promise<void> }`. `save` validates, assigns an id from `CO.wutil.newId` (the id pattern is `[a-z0-9]{8}`; if `CO.wutil` is not loaded on the options page, load `widgets/util.js` there or inline a tiny id helper), refuses over 40 themes with a clear error, and never stores a theme that fails validation. `duplicate` appends " copy" and cuts to 40 characters.

* [ ] **Step 1: Write failing tests.** Every stock theme validates, has a unique name, and for those with colours the readability pairs pass (use the same checks as the presets); library `save`, `list`, `duplicate`, `rename`, `remove` against a fake area; the 41st save is refused; a theme that fails validation is never written.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement and write the eight themes.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add stock themes and the theme library`, then push the branch.

### Task 4: Gradient, font and background css in the generator

**Files:** Modify `src/core/themes.js`, `src/core/injector.js`, `src/widgets/styles.js`. Test: `tests/unit/themes.test.js` (extend), `tests/integration/look.test.js` (first part).

**Interfaces:**
* `cssFor` additionally emits, only when enabled: the `--co-gradient` variable in `:root`; for `gradient.enabled` a rule on the `nav` targets (and when `target === "navAndWidgets"` the widget title bars use `var(--co-gradient)`) with `background-image:var(--co-gradient) !important`; when `speed > 0` also `background-size:300% 300%` and an `@keyframes coGradient` animation of `60 / speed` seconds, **only inside** `@media (prefers-reduced-motion: no-preference)`; for the font, rules on the content targets (`content`, `courseNav`, `rightSide`, `globalNav`, inputs) setting `font-family` (the validated name quoted, then `sans-serif`), `font-weight` when not 0, `line-height` when not 0, and `zoom:<size/100>` on `#content-wrapper` when `size !== 100`; for the background, the transparent background rules (Task 7 sets the value `data-co-look`). The page `localStorage` mirror keeps working because it stores whatever css `cssFor` returns.
* Widgets: the title bar background becomes `var(--co-gradient, var(--co-surface-raised, #f5f5f5))`.

* [ ] **Step 1: Write failing tests.** Unit: with a gradient enabled the css contains `--co-gradient:linear-gradient(` and `background-image:var(--co-gradient) !important` on the nav targets; speed 2 adds the keyframes inside a `prefers-reduced-motion: no-preference` block and nothing animated outside it; a font family `Open Sans`, weight 600, line height 1.6, size 110 produces `font-family:"Open Sans",sans-serif`, `font-weight:600`, `line-height:1.6` and `zoom:1.1`; default look produces css identical to Stage 3A output for the same settings. Integration: applying a gradient makes the nav's computed `background-image` contain `linear-gradient`; with emulated reduced motion no `animation-name` is set.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Generate gradient, font and look css`.

### Task 5: Themes section in options

**Files:** Modify `src/options/options.html`, `options.js`, `options.css`. Test: `tests/integration/themes.test.js`.

**Interfaces:**
* New options section "Themes": a grid of stock themes and saved themes, each with name, a small swatch strip (surface, text, accent, nav), and buttons "Use", "Duplicate" (saved only), "Rename" (saved only), "Delete" (saved only, with `confirm`), "Export". "Use" writes `applyToSettings` and sets `activeThemeId`. A "Save current look as a theme" button with a name box. "Import theme file" (file input, reads text, `fromText`, shows errors in the `aria-live` region, saves on success). A "Paste colours" box: textarea, "Preview" shows the swatches from `assign(parse(text))` with the contrast check result, "Use these colours" applies them as a new unsaved look. Everything renders through `textContent` and `createElement`. Export downloads the theme text as `<name>.easelTheme.json` with a sanitised file name.

* [ ] **Step 1: Write failing integration tests.** Using the stock Midnight theme repaints an open dashboard tab live and sets `activeThemeId`; saving the current look then duplicating then renaming then deleting works and the library key reflects each step; exporting a saved theme and importing it into a cleared profile restores it; importing a hostile file shows an error, writes nothing and leaves the page unchanged; pasting `#102a43 #243b53 #f0f4f8 #ffb703` previews four colours, passes the contrast check, and "Use these colours" repaints the tab.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add themes section with stock themes, library, import and export`.

### Task 6: Gradient and look controls

**Files:** Modify `src/options/options.html`, `options.js`, `options.css`. Test: `tests/integration/look.test.js` (extend).

**Interfaces:**
* Options section "Look": gradient switch, target select, angle range, speed range (with the note "Needs motion allowed in your system settings"), and a stop editor (2 to 5 rows, each a colour input and a position number, "Add stop", "Remove"); a live preview bar using the validated css; a readability note comparing `onNav` with the average of the stop colours and warning when contrast is under 4.5 (Review Focus 2). Font controls are added in Task 9 and background controls in Task 7 inside this same section.

* [ ] **Step 1: Write failing integration tests.** Enabling a two stop gradient repaints the nav live; adding a third stop works and the 6th is refused; removing down to one stop shows a message and disables the gradient; a low contrast gradient shows the warning.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add gradient controls`, then push the branch.

### Task 7: Background image

**Files:** Create `src/look/background.js`, `src/look/boot.js`. Modify `src/background/lazy.js`, `src/core/injector.js`, `src/core/themes.js`, `src/options/options.js`. Test: `tests/unit/background.test.js`, `tests/integration/background.test.js`, a fixture served with `Content-Security-Policy: default-src 'self'; img-src 'self'`.

**Interfaces:**
* Upload happens in the options page: `CO.look.prepareImage(file: File): Promise<{ dataUrl, w, h, bytes }>` refuses files over 25 MB, decodes with `createImageBitmap`, scales the long side down to at most 2560 px, re encodes to WebP at quality 0.82 on a canvas (so GIFs, SVGs with scripts and corrupt files become either a plain static image or an error), and refuses the result when it is over 3.5 MB. The result is stored under `backgroundImage` in `storage.local`. (The earlier plan said IndexedDB. Content scripts cannot read the extension's IndexedDB, so `storage.local` is used; record this under decisions.) A "Remove image" button deletes it. Total stored image plus fonts is kept under 6 MB with a clear message when exceeded (Review Focus 5).
* Display: lazy module `look`. `look/background.js` creates `#coBackdropHost` on `documentElement` with `position:fixed; inset:0; z-index:-1; pointer-events:none`, an open shadow root, and a `<canvas>` it draws with `createImageBitmap` from the stored bytes, `ctx.filter = "blur(<n>px)"` and `fit` handling, plus an overlay layer with the overlay colour and opacity, and `opacity` on the canvas. Drawing from decoded bytes means the page's CSP cannot block it (Review Focus 3). While `background.enabled` and an image exists, the generated css makes `html`, `body` and the main wrapper backgrounds `transparent !important`, and the `surface` colour becomes `color-mix(in srgb, var(--co-surface) 88%, transparent)` on content wrappers so text stays readable. Redraws on `resize` (debounced 150 ms), pauses nothing else. Tears down on `co:teardown` and safe mode, rebuilds on `co:resume`, removes cleanly when disabled. `data-co-look` is `1` while running.
* Options: in the Look section, "Choose image", "Remove image", blur range, opacity range, overlay colour and overlay opacity, "Fit" select, and a small preview.

* [ ] **Step 1: Write failing tests.** Unit: a pure `CO.look.fitRect(srcW, srcH, dstW, dstH, fit): {x, y, w, h}` for cover and contain; `CO.look.scaleDown(w, h, max)` keeps the aspect ratio. Integration: uploading a generated PNG through the options page stores `backgroundImage` as `data:image/webp`; on a page served with the strict CSP fixture the canvas exists in `#coBackdropHost`, has non zero size, and a pixel sampled from it matches the uploaded colour within a tolerance; `html` and `body` computed backgrounds are transparent; blur, opacity and overlay controls change the canvas filter, opacity and overlay style; disabling removes the host and restores backgrounds; quiz take path (via `pushState`) removes it; a 30 MB file, a text file renamed to `.png`, and an SVG containing `<script>` are refused or become a harmless image with `window.__pwned` undefined.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add custom background image with blur, opacity and overlay`.

### Task 8: Network log

**Files:** Create `src/core/netlog.js`. Modify `src/options/*`. Test: `tests/unit/netlog.test.js`, `tests/integration/netlog.test.js`.

**Interfaces:**
* `CO.netlog.createLog(area, opts?: { now }) -> { add({ host, purpose }): Promise<void>, list(): Promise<{t, host, purpose}[]>, clear(): Promise<void> }`. `host` is reduced to a bare hostname (any path, query or credentials removed, lowercased, at most 100 characters) and `purpose` is a short plain string (at most 60 characters). Newest first, at most 100 entries.
* Options section "Network log": a list (time, host, purpose), an empty state "Nothing has left your device", a "Clear log" button, and a sentence explaining that Canvas requests to your own school are not listed because they go to the page you are already on. Phase 1 and 2 made no outside requests, so the log stays empty until fonts or calendar feeds are used.

* [ ] **Step 1: Write failing tests.** `add({host: "https://User:pw@Fonts.Gstatic.com/a/b?x=1", purpose: "font file"})` stores host `fonts.gstatic.com`; 120 adds keep 100 newest first; `clear` empties; the integration test checks the section shows the empty state and then an entry after the font flow in Task 9.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add the network log`.

### Task 9: Fonts

**Files:** Create `src/options/fontsFetch.js`, `src/look/fonts.js`. Modify `src/look/boot.js`, `src/options/*`, `tools/build.mjs`, `tests/helpers/server.js`. Test: `tests/unit/fonts.test.js`, `tests/integration/fonts.test.js`.

**Interfaces:**
* Options section "Fonts" (inside Look): a font family text box with a short list of system choices (`System default`, `Georgia`, `Verdana`, `Trebuchet MS`, `Courier New`, `Arial`), a "Use a Google font" box and "Download and use" button, plus size, weight and line height controls. The button click handler calls `ext.permissions.request({ origins: ["https://fonts.googleapis.com/*", "https://fonts.gstatic.com/*"] })` as its **first await** (a user gesture is required).
* `CO.fonts.parseFontCss(cssText: string): { family, files: { weight: number, style: string, url: string }[] }` is pure: extracts `@font-face` blocks, keeps only blocks whose `unicode-range` includes `U+0000-00FF` (the Latin subset) or that have no range, takes the first `url(...)` ending in `.woff2` whose host is `fonts.gstatic.com`, and returns at most 4 files. Anything else is ignored.
* `CO.fonts.validFamily(name: string): boolean` accepts only the family rule from Task 1 plus no more than 3 words.
* `fontsFetch.js`: after permission, fetches `https://fonts.googleapis.com/css2?family=<name>:wght@400;700&display=swap` and each `.woff2` (from the options page, never from Canvas), writes a `netlog` entry for each request (purpose `font css` and `font file`), stores `fonts[familyKey]` with the files as base64 (family at most 500 KB total, whole `fonts` key at most 3 MB), sets `look.font` family and source `google`, and shows a calm message for each failure kind (denied, offline, no usable files, too big). A "Remove downloaded fonts" button clears them.
* `look/fonts.js` (lazy `look` module): reads `fonts` and `look.font`, decodes base64 to `ArrayBuffer`, `new FontFace(family, buffer, { weight, style })`, `document.fonts.add`, so no CSP `font-src` rule applies. Idempotent; removes the faces when the font changes or on teardown.
* Test build: the Google endpoints can be replaced by a local mock. Add a `CO.testFontOrigin` read from a storage key `testFontOrigin` that is honoured **only** when `CO.testHosts` exists (never in a normal build), and extend the mock server to answer a `/css2` request with a stylesheet pointing at a generated minimal `.woff2` served by `/fontfile`. In the test build `host_permissions` gains the local test host so no permission prompt appears.

* [ ] **Step 1: Write failing tests.** Unit: `parseFontCss` on a realistic Google style reply (write the fixture yourself with latin and cyrillic blocks) returns only latin files with `fonts.gstatic.com` hosts; a block pointing at another host is dropped; `validFamily("Open Sans")` true, `validFamily("a;b")` false, `validFamily('x" y')` false, `validFamily("one two three four")` false (Review Focus 4). Integration: with the mock, "Download and use" stores `fonts`, sets `look.font`, `document.fonts.check('16px "Mock Sans"')` becomes true on a dashboard tab, the netlog has exactly the css and file entries with host `127.0.0.1` and no entry from any Canvas page, a second reload loads the font with zero outside requests, removing the fonts restores the default, a mock reply with no usable file shows the calm message and stores nothing, and size, weight and line height controls change computed styles on `#content`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add fonts with local storage and the network log`, then push the branch.

### Task 10: Report and final checks

**Files:** Create `docs/PHASE3B_REPORT.md`. Modify `README.md` (one line).

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE3B_REPORT.md`:** what was built, how to use each part from the options page, the real test counts, package, core and lazy sizes against their limits, what could break (the derived selectors, `zoom` support, the transparent backgrounds when a background image is on, third party fonts and CSP), known gaps (no animated backgrounds, one background only, fonts limited to Latin subset), decisions the builder made (including `storage.local` instead of IndexedDB and why), the exact commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 3B report`, push, and stop. Do not start the next stage.

---

## Self Review (done when writing)

* **Spec coverage:** portable theme JSON with version and strict validation, bundled stock themes, palette import from hex codes (Tasks 1 to 3, 5), gradient headers as structured data with colour stops, angle, speed and reduced motion (Tasks 1, 4, 6), custom background with blur, opacity and overlay stored locally and drawn so CSP cannot block it (Task 7), any Google font plus size, weight and line height with downloads only after consent and a visible log (Tasks 8, 9). Background by URL is left out on purpose (strict CSP and the privacy log); the report says so.
* **Type consistency:** `CO.gradient.validate/css`, `CO.themeLib.validateTheme/fromSettings/applyToSettings/toText/fromText/createLibrary`, `CO.palette.parse/assign`, `CO.netlog.createLog`, `CO.fonts.parseFontCss/validFamily`, `CO.look.prepareImage/fitRect/scaleDown`, the storage keys and DOM hooks are each defined once and spelled the same in later tasks.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
