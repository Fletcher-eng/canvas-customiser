# Phase 1 Core Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (superpowers:subagent-driven-development is the alternative). The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Build the extension's core engine: 16 colour roles painted by one generated stylesheet, injected with no flash, versioned settings with export and import, safe mode, a selector health check, and custom school domains, with a small popup and options page to drive it.

**Architecture:** Classic scripts (no bundler, no ES modules) share one global namespace `globalThis.CO`. Pure logic lives in small files that Node can load in a `vm` context for unit tests. Browser effects (storage, DOM, permissions) sit in thin files that receive the browser API as an argument. A content script at `document_start` reads settings in one storage call and adopts a generated stylesheet. A service worker handles custom domain registration.

**Tech Stack:** Vanilla JS, Chromium Manifest V3, Node 22 `node:test` for unit tests, Playwright (already installed, use `require("playwright")`) for integration tests, zero npm dependencies.

**Spec:** `docs/PLAN.md` (sections 4, 5, 6, 12 to 15). Draft files in `docs/phase0/` (manifest, selectors, probes) are the starting point and stay as a record. `src/config/selectors.js` supersedes `docs/phase0/selectors.draft.js`.

## Global Constraints

* Manifest V3. `minimum_chrome_version` is `"121"` (Chrome 120 refuses `background.scripts`).
* Vanilla JavaScript only. No frameworks, no vendored libraries, no build step needed to run `src/`.
* Package under 1 MB. Core scripts under 150 KB. Core means every file listed under `content_scripts` in the manifest (JS and CSS).
* No network calls of any kind. No remote code, no `eval`, no `new Function`, no `innerHTML` with anything but constant strings (use `textContent` and `createElement`).
* Default site access is `https://*.instructure.com/*` only. Other hosts only through `optional_host_permissions` (`https://*/*`) requested inside a click handler, one host at a time.
* Every Canvas selector, route and brand variable lives in `src/config/selectors.js` and nowhere else. A `missing` element must never be referenced by a paint rule or feature.
* Quiz taking pages are never touched: no scripts, no stylesheet. The manifest excludes `https://*/courses/*/quizzes/*/take*` and the route table marks it `neverTouch`.
* Settings carry `schemaVersion` (currently `1`). Unknown keys are preserved. Storage is `chrome.storage.local` only in this phase.
* There are exactly 16 colour roles: bg, surface, surfaceRaised, text, textMuted, border, link, accent, onAccent, nav, onNav, header, button, onButton, danger, success.
* Code comments explain why, not what. Files and identifiers use camelCase. No em dashes or en dashes anywhere (code, docs, UI text, tests). Avoid hyphens in prose and UI text. CSS custom property names and real Canvas selectors may contain hyphens.
* Use the browser API through `CO.ext` (`globalThis.browser ?? globalThis.chrome`), never `chrome` directly, so Firefox works later.
* Commit after every task. Follow the harness rules for commit attribution. Work on branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 5, 8, 12 and 13.

## Review Focus

Most likely first. Each line has a test in the named task.

1. Hostile or broken imported settings: a colour like `red;}body{display:none`, a `__proto__` key, a file over 256 KB, wrong `app` field. Expect rejection, nothing written, no CSS injected, no prototype pollution. (Tasks 3, 4, 5)
2. Stored settings that are corrupt (a string, an array) or newer than this version. Expect defaults in memory, no crash, no overwrite until the author explicitly imports or resets. (Tasks 4, 5)
3. Hostnames that look like Canvas but are not: `instructure.com.evil.com`, `evilinstructure.com`. And pasted input like a full URL, uppercase, a port, a trailing dot, an IP, a wildcard. (Tasks 4, 7)
4. A page on an allowed host that is not Canvas (a community or marketing page, a custom domain landing page). Expect our stylesheet removed after `DOMContentLoaded`. (Task 12)
5. The extension reloaded while a Canvas tab stays open, so every `chrome.*` call throws "Extension context invalidated", and rapid colour changes while dragging a picker. Expect no uncaught page errors and one coalesced write. (Tasks 1, 5)

## Facts verified by a spike in this container (use them)

* Launch: `chromium.launchPersistentContext(tmpDir, { headless: false, ignoreHTTPSErrors: true, args: ["--headless=new", "--disable-extensions-except=" + dir, "--load-extension=" + dir, "--host-resolver-rules=MAP canvas.myschool.test 127.0.0.1"] })`. The `headless: false` plus `--headless=new` pair is what makes extensions load.
* Service worker: `context.serviceWorkers()[0] || await context.waitForEvent("serviceworker")`, then `sw.evaluate(() => chrome.storage.local.set(...))`.
* An isolated world content script can assign `document.adoptedStyleSheets` and the page sees the effect. `chrome.scripting.registerContentScripts` for an HTTPS host works with a static `host_permissions` entry, and `unregisterContentScripts` plus reload removes the effect.
* This headless Chromium records no `first-paint` entries. Test "no flash" by checking `document.adoptedStyleSheets.length` inside the first `requestAnimationFrame` callback of a slow page, set up with `page.addInitScript`.
* HTTPS test server: create a self signed cert with `openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=localhost"` into a temp dir. Listen with a callback (`listen(0, "127.0.0.1", cb)`), do not read `address()` before it fires.

## File Map

```
package.json                      scripts only, no dependencies
.gitignore                        dist/, node_modules/
src/manifest.json
src/css/base.css                  tiny, class scoped only
src/config/selectors.js           ONE Canvas config file
src/config/schema.js              defaults, validate, migrate, resetPath, parseHost, isDefaultHost
src/core/ns.js                    CO namespace, CO.ext, CO.KEYS, debounce, guard
src/core/colour.js                strict colour parsing
src/core/tokens.js                16 roles, defaults, brand seed, resolve
src/core/themes.js                buildCss, paintedRoles, cssFor, BUILD_VERSION
src/core/storage.js               createSettingsStore, getStore
src/core/route.js                 detect, isCanvasDocument, layout
src/core/safeMode.js              parseParam, get, set
src/core/health.js                evaluate, run
src/core/injector.js              decide, createSheet, start
src/core/boot.js                  idle script: health run and report
src/background/domains.js         custom domain planning and sync
src/background/serviceWorker.js   events, messages, commands
src/popup/popup.html popup.js popup.css
src/options/options.html options.js options.css
src/icons/16.png 48.png 128.png
tools/build.mjs                   copy, test build flag, size report, checks
tools/makeIcons.mjs               writes the three PNG icons
tests/helpers/load.js server.js harness.js
tests/fixtures/canvasLike.html notCanvas.html
tests/unit/*.test.js
tests/integration/*.test.js
docs/PHASE1_REPORT.md             written in Task 13
```

## Shared Types (referenced by later tasks)

```
Role     = one of the 16 role names
Settings = { schemaVersion: 1, enabled: boolean,
             theme: { useBrandSeed: boolean, colours: { [Role]: string | null } },
             domains: string[] }          // validated lowercase hostnames, max 20
Store    = { load(), save(s), saveSoon(s), reset(path), resetAll(), exportJson(), importJson(text) }
Health   = { routeId, layoutId, features: { [id]: { state: "ok"|"unsupported"|"notApplicable", missing: string[] } } }
Storage keys (CO.KEYS): settings, backups, themeCache, safeMode, health
```

---

### Task 1: Test loader, namespace helpers, strict colour parsing

**Files:**
* Create: `package.json`, `.gitignore`, `tests/helpers/load.js`, `src/core/ns.js`, `src/core/colour.js`
* Test: `tests/unit/ns.test.js`, `tests/unit/colour.test.js`

**Interfaces:**
* Produces `loadCO(files: string[], globals?: object): CO` in `tests/helpers/load.js`. It reads each path relative to `src/`, runs them in order inside one `vm` context whose global has `console` plus `globals`, and returns the context's `CO`.
* Produces `CO.ext` (`globalThis.browser ?? globalThis.chrome`, may be undefined in Node), `CO.KEYS` (`{settings:"settings", backups:"backups", themeCache:"themeCache", safeMode:"safeMode", health:"health"}`), `CO.debounce(fn, ms, timers?) -> fn` with `.cancel()` and `.flush()`, `CO.guard(fn, label) -> fn`, and `CO.colour.normalise(input: unknown): string | null`.
* `package.json` scripts: `test` runs `node --test "tests/unit/*.test.js"`, `test:int` runs `node --test --test-concurrency=1 "tests/integration/*.test.js"`, `build` runs `node tools/build.mjs`, `build:test` runs `node tools/build.mjs --test`.

* [ ] **Step 1: Write failing tests.**
  `ns.test.js`: `CO.KEYS` has exactly the five values above. `debounce` with injected fake timers calls `fn` once with the last arguments after 5 rapid calls, `cancel()` prevents the call, `flush()` runs it immediately. `guard` returns undefined and does not throw when the wrapped function throws synchronously, and when it returns a rejected promise; it logs through `console.debug` at most once per label.
  `colour.test.js`: `normalise("#00AFD7") === "#00afd7"`, `"#0af" -> "#00aaff"`, `"#0af8" -> "#00aaff88"`, `"rgb(0, 175, 215)" -> "#00afd7"`, `"rgba(0,175,215,0.5)" -> "#00afd780"`, `"hsl(193, 100%, 42%)"` returns a 7 character hex, and all of these return null: `"red"`, `"url(x)"`, `"#00AFD7;}body{display:none"`, `"var(--x)"`, `"#12"`, `"rgb(300,0,0)"`, `null`, `42`, a 100 character string.
* [ ] **Step 2: Run `npm test` and confirm both files fail** (modules missing).
* [ ] **Step 3: Implement** `tests/helpers/load.js`, `ns.js` (an IIFE assigning to `globalThis.CO`, creating it if absent) and `colour.js` (anchored regexes per notation, integer and percent range checks, output always lowercase 6 or 8 digit hex, no named colours).
* [ ] **Step 4: Run `npm test` and confirm PASS.**
* [ ] **Step 5: Commit** `Add test loader, namespace helpers and strict colour parsing`.

### Task 2: Selector config and its sanity tests

**Files:**
* Create: `src/config/selectors.js` (copy `docs/phase0/selectors.draft.js`, then change as below)
* Test: `tests/unit/selectors.test.js`

**Interfaces:**
* Produces `CO.selectors = { schema, routes[], brandVars{}, layouts{}, elements{}, features{}, paint[] }` exactly as in the draft, with these changes:
  * Add elements (all `status: "unverified"`, `source: "derived from outline, eyeball in browser"`): `globalNavLinks` = `#menu .ic-app-header__menu-list-link, #menu .menu-item__text`; `globalNavIcons` = `#menu svg`; `contentLinks` = `#content a:not([class*="Button"]):not([class*="baseButton"]):not(.btn)`.
  * Replace `features` with: `theme {pages:["*"], layout:"any", needs:["page"]}`, `shell {pages:["*"], layout:"any", needs:["app","globalNav","content"]}`, `gradesPage {pages:["grades"], layout:"any", needs:["gradesTable"]}`, `dashboardTabs {pages:["dashboard"], layout:"learner", needs:["dashTabs"]}`. Every feature has `pages`, `layout`, `needs`.
  * Replace `paint` with seven rules: `bg` (`background-color`) on `page, app, wrapper`; `surface` (`background-color`) on `contentWrapper, content`; `surfaceRaised` (`background-color`) on `courseNav, rightSide`; `text` (`color`) on `content, courseNav, rightSide`; `link` (`color`) on `contentLinks`; `nav` (`background-color`) on `globalNav, mobileHeader`; `onNav` (`color`, `fill`) on `globalNavLinks, globalNavIcons`.
  * Remove the old dashboard cards features. Keep the `classic` layout entry with its note.

* [ ] **Step 1: Write failing tests** in `selectors.test.js` (load `core/ns.js`, `config/selectors.js`): every key in `layouts[*].detect` (when not null), `features[*].needs` and `paint[*].targets` exists in `elements`; no referenced element has `status: "missing"`; every `status` is one of `verified`, `missing`, `unverified`; every `paint[*].role` is one of the 16 roles (load `core/tokens.js` only in Task 3, so for now hard code the list in the test and keep it in sync); no `elements[*].css` or route `test` contains `{`, `}`, `;`, `<`, `>` or a backslash outside the route regexes; a route with `id: "quizTake"` exists with `neverTouch: true`; every route `test` compiles with `new RegExp`; every feature has `pages` as a non empty array.
* [ ] **Step 2: Run, confirm FAIL** (file missing).
* [ ] **Step 3: Create `src/config/selectors.js`** with the changes above. Keep the header comment explaining statuses.
* [ ] **Step 4: Run, confirm PASS.**
* [ ] **Step 5: Commit** `Add selector config with verified statuses and paint rules`.

### Task 3: Tokens and the stylesheet generator

**Files:**
* Create: `src/core/tokens.js`, `src/core/themes.js`
* Test: `tests/unit/themes.test.js`

**Interfaces:**
* Consumes `CO.colour.normalise`, `CO.selectors`.
* Produces `CO.tokens`: `ROLES: string[]` (the 16, in the order of the Global Constraints), `LABELS: {[Role]: string}` (plain English, no dashes), `DEFAULTS: {[Role]: string}` (light Canvas like hex values; `accent` is `#0374b5`, `text` is `#273540`, `bg` and `surface` are `#ffffff`), `BRAND_SEED: {[Role]: string}` mapping accent to `primary`, link to `linkColor`, text to `fontDark`, nav to `globalNavBg`, onNav to `globalNavText`, button to `buttonPrimary`, onButton to `buttonPrimaryText`, header to `primary` (values are keys of `CO.selectors.brandVars`), `cssVar(role): string` (`surfaceRaised` becomes `--co-surface-raised`), and `resolve(colours, useBrandSeed, brandVars): {[Role]: string}` (a set colour wins; else with `useBrandSeed` and a seed, `var(<brand var name>,<default>)`; else the default).
* Produces `CO.themes`: `BUILD_VERSION = 1`, `paintedRoles(selectors): Role[]` (roles with at least one paint rule that has a target with a non null `css`), `buildCss(theme, selectors): string`, `cssFor(settings, selectors): string` (empty string when `settings.enabled` is false).
* `buildCss` output format is fixed so caches compare equal: first `:root{--co-bg:#112233;...}` with all 16 variables in `ROLES` order, then one rule per paint rule, joined by `"\n"`, only for roles whose colour in `theme.colours` is non null **after re-running `CO.colour.normalise`**. Rule text is `` `${targets.join(",")}{${props.map(p => `${p}:var(${cssVar(role)}) !important`).join(";")}}` `` where `targets` are the `css` strings of the target elements in listed order, skipping null `css` and any string that fails `/^[^{};<>\\]+$/`. A default theme (all null) therefore emits only the `:root` block and changes nothing on the page.

* [ ] **Step 1: Write failing tests** in `themes.test.js`: default theme output contains `--co-accent:var(--ic-brand-primary,#0374b5);`, contains all 16 variable names, and does not contain `!important`; with `colours.bg = "#112233"` the output contains `--co-bg:#112233;` and the exact substring `body,#application,#wrapper.ic-Layout-wrapper{background-color:var(--co-bg) !important}`; setting `onNav` produces a rule containing both `color:var(--co-on-nav) !important` and `fill:var(--co-on-nav) !important`; setting `accent` (no paint rule yet) adds a variable but no rule; same input twice gives identical strings; `colours.bg = "red;}body{display:none"` produces output without `display:none` and without a bg rule (Review Focus 1); a fake selectors object with a target css of `"a{x:y}"` is skipped; `cssFor({enabled:false,...})` is `""`; `paintedRoles` returns exactly `["bg","surface","surfaceRaised","text","link","nav","onNav"]`; `resolve` with `useBrandSeed:false` returns the plain default for accent. Also extend `selectors.test.js` to import `CO.tokens.ROLES` instead of the hard coded list.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `tokens.js` and `themes.js`** to the formats above.
* [ ] **Step 4: Run, confirm PASS.**
* [ ] **Step 5: Commit** `Add colour roles and stylesheet generator`.

### Task 4: Settings schema, migrations, reset and host parsing

**Files:**
* Create: `src/config/schema.js`
* Test: `tests/unit/schema.test.js`

**Interfaces:**
* Consumes `CO.colour.normalise`, `CO.tokens.ROLES`.
* Produces `CO.schema`:
  * `VERSION: 1`.
  * `defaults(): Settings` (fresh object each call, all 16 colours null, `useBrandSeed: true`, `enabled: true`, `domains: []`).
  * `validate(raw: unknown): { ok: boolean, errors: string[], value: Settings }`. `value` is always usable: invalid parts fall back to defaults and add an error path such as `theme.colours.bg` or `domains[1]`. Colours are stored normalised. Duplicate domains removed, invalid ones dropped, at most 20 kept. Unknown top level keys are copied through, except the keys `__proto__`, `constructor` and `prototype`, which are skipped.
  * `migrate(raw: unknown, migrations = MIGRATIONS, target = VERSION): { value, from: number, changed: boolean, tooNew: boolean, invalid: boolean }`. A missing or non integer `schemaVersion` counts as 0. Migrations are functions keyed by the version they produce and run in order, each once. A non object input gives defaults with `invalid: true`. A version above `target` gives the input untouched with `tooNew: true`. The real `MIGRATIONS` has only `1`, which merges the raw object over `defaults()`.
  * `resetPath(settings: Settings, path: string): Settings` returns a new object with the value at the dotted path replaced by the default at that path. Throws `Error` for unknown paths and for `schemaVersion`. Never mutates its input.
  * `parseHost(input: string): { ok: true, host: string, covered: boolean } | { ok: false, reason: string }`.
  * `isDefaultHost(hostname: string): boolean` true only for `instructure.com` and names ending in `.instructure.com`.

* [ ] **Step 1: Write failing tests.**
  `validate`: `validate(defaults()).ok === true`; `colours.bg = "#ABC"` gives `value.theme.colours.bg === "#aabbcc"` and ok; `colours.bg = "red;}"` gives ok false, an error containing `theme.colours.bg`, and `value.theme.colours.bg === null`; `{foo: 1}` survives in `value.foo`; `validate(JSON.parse('{"__proto__":{"polluted":true}}'))` leaves `({}).polluted` undefined and `value.polluted` undefined (Review Focus 1); `enabled: "yes"` gives default `true` plus an error; 25 valid domains keep 20.
  `migrate`: with a fake registry `{1: r => ({...r, schemaVersion: 1, a: 1}), 2: r => ({...r, schemaVersion: 2, b: 2})}` and target 2, input `{}` runs both once in order; input at version 2 gives `changed: false`; input at version 3 gives `tooNew: true` and the same object; inputs `null`, `"x"`, `[1]` give `invalid: true` and `value` equal to defaults (Review Focus 2); the real registry turns a legacy `{theme: {colours: {bg: "#fff"}}}` into a full Settings at version 1 keeping the bg.
  `resetPath`: `theme.colours.accent` becomes null; `theme` restores the whole theme; `domains` becomes `[]`; `theme.nope` and `schemaVersion` throw; a deep frozen input does not throw.
  `parseHost` table (Review Focus 3): `"Canvas.MySchool.edu"` gives `canvas.myschool.edu`, covered false; `" https://canvas.myschool.edu/courses/12?x=1 "` gives `canvas.myschool.edu`; `"canvas.myschool.edu."` gives `canvas.myschool.edu`; `"canvas.instructure.com"` and `"instructure.com"` give covered true; rejected with a plain English `reason`: `"canvas.myschool.edu:8443"` (port), `"*.myschool.edu"` (wildcard), `"192.168.1.5"` and `"[::1]"` (ip), `"localhost"` (needs a dot), `"cánvas.edu"` (characters), `"canvas..edu"`, `"-bad.edu"`, an empty string, a 300 character host, `"instructure.com.evil.com"` is **accepted** as an ordinary host with covered false, and `isDefaultHost("instructure.com.evil.com")` and `isDefaultHost("evilinstructure.com")` are false.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `schema.js`.** Use `Object.create(null)` style copies or own key checks when copying unknown keys. Reasons are short sentences without dashes.
* [ ] **Step 4: Run, confirm PASS.**
* [ ] **Step 5: Commit** `Add settings schema, migrations, reset and host parsing`.

### Task 5: Settings store with backups, export and import

**Files:**
* Create: `src/core/storage.js`
* Test: `tests/unit/storage.test.js`

**Interfaces:**
* Consumes `CO.schema`, `CO.KEYS`.
* Produces `CO.createSettingsStore(area, opts?) -> Store` where `area` has the `chrome.storage.local` shape (`get(keys): Promise<object>`, `set(obj): Promise<void>`, `remove(keys): Promise<void>`) and `opts = { schema?, now?: () => number, delay?: number (default 300), timers?: {setTimeout, clearTimeout} }`. Also produces `CO.getStore(): Store` (a lazily created singleton over `CO.ext.storage.local`).
* `Store`:
  * `load(): Promise<{ settings: Settings, status: "ok"|"defaulted"|"tooNew"|"invalid", errors: string[] }>`. Missing key gives `defaulted` and writes nothing. When `migrate` reports `changed`, first push `{ts, schemaVersion: from, data: raw}` onto `backups` (newest first, keep 3), then write the migrated value. `tooNew` and `invalid` return defaults in memory and write nothing.
  * `save(settings): Promise<void>` validates and rejects with an `Error` on `ok: false`; also rejects when the last `load` was `tooNew` (message tells the author to import or reset). Writes key `settings`.
  * `saveSoon(settings): Promise<void>` coalesces calls within `delay` into one `set` with the last value; every pending promise resolves after that write.
  * `reset(path): Promise<Settings>`, `resetAll(): Promise<Settings>` (both back up first, and `resetAll` is allowed after `tooNew`).
  * `exportJson(): Promise<string>` returns pretty printed `{ app: "easel", exportVersion: 1, schemaVersion, exportedAt: <ISO string from now()>, settings }`. It never includes `safeMode`, `themeCache`, `health` or `backups`.
  * `importJson(text: string): Promise<{ ok: boolean, errors: string[], changed: string[] }>`. Rejects (nothing written) when text is over 262144 characters, is not JSON, `app` is not `"easel"`, `exportVersion` is not a number, or validation reports any error. Otherwise migrates, backs up the current settings, writes, and returns the top level section names that differ in `changed`. Allowed after `tooNew`.

* [ ] **Step 1: Write failing tests** with an in memory fake `area` and fake timers: empty storage gives `defaulted` and `set` was never called; valid v1 gives `ok`; legacy raw without `schemaVersion` migrates, writes the backup (check `backups[0].data` equals the old raw) and the new settings, and four migrations in a row keep only 3 backups; `schemaVersion: 99` gives `tooNew`, zero writes, and a following `save(defaults())` rejects while `resetAll()` succeeds; a stored string gives `invalid`, no write; five `saveSoon` calls within the delay produce exactly one `set` containing the fifth value (Review Focus 5); `save` of an invalid settings object rejects; `exportJson` parses back to the expected shape with no forbidden keys; `importJson` accepts the export of a modified store and reports `changed: ["theme"]`; it rejects, with `area.set` never called, for: text with `"colours":{"bg":"red;}body{display:none"}`, a `__proto__` payload, 300000 characters, `{"app":"other"}`, plain text `"hello"` (Review Focus 1).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `storage.js`.** Wrap all `area` calls in the store so a throw from an invalidated extension context becomes a rejected promise, never an uncaught exception.
* [ ] **Step 4: Run, confirm PASS.**
* [ ] **Step 5: Commit** `Add settings store with backups, export and import`, then push the branch.

### Task 6: Route detection, safe mode and the health check

**Files:**
* Create: `src/core/route.js`, `src/core/safeMode.js`, `src/core/health.js`
* Test: `tests/unit/route.test.js`, `tests/unit/safeMode.test.js`, `tests/unit/health.test.js`

**Interfaces:**
* Consumes `CO.selectors`, `CO.KEYS`.
* Produces `CO.route`:
  * `detect(pathname: string, routes): { id: string, neverTouch: boolean }` (`id` is `"unknown"` when nothing matches, first match wins).
  * `isCanvasDocument(doc, selectors): boolean` true only when `doc.querySelector` finds both the `app` and `globalNav` element css.
  * `layout(doc, selectors): "learner" | "cards" | "unknown"` (learner wins when both exist; `cards` means the old dashboard cards).
* Produces `CO.safeMode`: `parseParam(search: string): boolean | null` (`easel_safe=1` is true, `=0` is false, anything else null), `get(area): Promise<boolean>`, `set(area, on: boolean): Promise<void>` using key `safeMode`. `get` resolves false when the area throws.
* Produces `CO.health`: `evaluate(selectors, ctx: {routeId, layoutId}, exists: (css: string) => boolean): Health` and `run(selectors, ctx, doc, opts?: {delays?: number[] (default [0,2000,6000]), timers?}): Promise<Health>`. A feature is `notApplicable` when its `pages` lacks `"*"` and the route, or its `layout` is neither `"any"` nor the current layout. Otherwise it is `unsupported` when any needed element has null `css` or does not exist, with those keys in `missing`, else `ok`. `run` stops early once no feature is `unsupported`, and returns the last evaluation after the final delay, because React content mounts late.

* [ ] **Step 1: Write failing tests.**
  `route`: `"/"` is dashboard; `"/courses/123/assignments/9"` assignment; `"/courses/123/grades"` and `"/grades"` grades; `"/conversations"` inbox; `"/courses/123/quizzes/45/take"` and `"/courses/123/quizzes/45/take/questions/9"` are `quizTake` with `neverTouch: true`; `"/courses/123/quizzes/45"` is unknown with `neverTouch: false`; `isCanvasDocument` with a fake doc map is true with both elements, false with one or none; `layout` returns learner, cards, unknown for the three cases and learner when both exist.
  `safeMode`: the `parseParam` table (`"?easel_safe=1"` true, `"?x=1&easel_safe=0"` false, `""` null, `"?easel_safe=yes"` null); `set` then `get` round trips through a fake area; `get` on a throwing area is false.
  `health`: a fake `exists` set drives these: route grades with `#grades_summary` absent gives `gradesPage` unsupported with `missing: ["gradesTable"]`; route dashboard with layout learner and `dashTabs` present gives `dashboardTabs` ok; route assignment gives `gradesPage` notApplicable; layout `cards` makes `dashboardTabs` notApplicable; `run` with fake timers resolves early when everything is ok and otherwise after the last delay with the final evaluation.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement the three files.**
* [ ] **Step 4: Run, confirm PASS.**
* [ ] **Step 5: Commit** `Add route detection, safe mode and health check`.

### Task 7: The injector and the static base stylesheet

**Files:**
* Create: `src/core/injector.js`, `src/css/base.css`
* Test: `tests/unit/injector.test.js`

**Interfaces:**
* Consumes everything from Tasks 1 to 6.
* Produces `CO.injector`:
  * `decide({ hostname, pathname, settings, safe }): { apply: boolean, reason: "ok"|"neverTouch"|"host"|"safe"|"disabled" }`. Checked in that order. `host` fails unless `CO.schema.isDefaultHost(hostname)` or `settings.domains` contains the hostname.
  * `createSheet(doc): { set(css: string): void, clear(): void }`. Uses a `CSSStyleSheet` in `doc.adoptedStyleSheets` when available, otherwise a `<style data-co>` element on `documentElement`. `clear` removes it.
  * `start(env: { ext, doc, loc }): Promise<void>`, invoked at the bottom of the file when `CO.ext` exists. Flow, in this order:
    1. Synchronously from `loc.pathname`, return at once if the route is `neverTouch` (no storage read).
    2. If `CO.safeMode.parseParam(loc.search)` is not null, write it with `safeMode.set` and use that value.
    3. One call `ext.storage.local.get([KEYS.themeCache, KEYS.safeMode, KEYS.settings])`.
    4. If safe mode is on, set `documentElement.dataset.coState = "safe"` and only keep listening.
    5. Else, if `themeCache.v === CO.themes.BUILD_VERSION` and `themeCache.css` is a string and the host is allowed by the settings in that same read, `sheet.set` the cached css immediately and call `performance.mark("co:applied")`.
    6. Then `migrate` and `validate` the stored settings (never write from the content script except the cache), run `decide`, compute `CO.themes.cssFor`, and when it differs from the cache `sheet.set` it, store `{v, css}` under `themeCache`, and when `decide` says no, `sheet.clear()`.
    7. On `DOMContentLoaded` (or immediately if already past it) run `CO.route.isCanvasDocument`; when false, `sheet.clear()` and set `coState = "notCanvas"` (Review Focus 4).
    8. Register `ext.storage.onChanged` for `settings` and `safeMode` and redo steps 4 to 6 live.
  * The whole of `start` and every listener is wrapped with `CO.guard`, so an invalidated extension context never produces an uncaught error (Review Focus 5).
* `css/base.css` contains only class scoped utility rules (a `.coHidden{display:none !important}` and a reduced motion rule for classes starting `co`). It must not contain any element, id, attribute or universal selector at the top level, so it is inert until our code adds classes.

* [ ] **Step 1: Write failing tests** for `decide`: `school.instructure.com` with default settings applies; a `quizTake` path gives `neverTouch` even with everything else on; `safe: true` gives `safe`; `enabled: false` gives `disabled`; `example.com` gives `host`; `instructure.com.evil.com` and `evilinstructure.com` give `host`; a hostname listed in `settings.domains` applies. A test reads `base.css` and asserts it has no top level selector that does not start with `.co`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `injector.js` and `base.css`.** Keep the browser touching parts small; the order of steps 5 and 6 is what makes first paint fast, so say why in a comment.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add injector with cached first paint and live updates`.

### Task 8: Custom domains and the service worker

**Files:**
* Create: `src/background/domains.js`, `src/background/serviceWorker.js`
* Test: `tests/unit/domains.test.js`

**Interfaces:**
* Consumes `CO.schema`, `CO.getStore`, `CO.safeMode`.
* Produces `CO.domains`:
  * `originPattern(host: string): string` returns `` `https://${host}/*` ``.
  * `hostsFromOrigins(origins: string[]): string[]` extracts hosts from `https://host/*` patterns and ignores everything else.
  * `scriptIds(host: string): [string, string]` returns `["coEarly:" + host, "coIdle:" + host]`.
  * `planSync({ wanted, registeredIds, granted }): { register: string[], unregister: string[], drop: string[] }`. `wanted` is `settings.domains`, `granted` is hosts we hold permission for. `register` is wanted and granted and not default hosts and not fully registered. `unregister` is every registered id whose host is not wanted or not granted, plus a half registered host's leftover id. `drop` is wanted hosts that are not granted (permission revoked) and not default hosts.
  * `sync(ext, store): Promise<{ registered: string[], unregistered: string[], dropped: string[] }>`. Reads settings and `ext.permissions.getAll()` and `ext.scripting.getRegisteredContentScripts()` (only ids starting `coEarly:` or `coIdle:`), applies the plan, and removes dropped hosts from settings through `store.save`. To register, it copies `js`, `css`, `run_at`, `exclude_matches` from the manifest's two `content_scripts` blocks (`ext.runtime.getManifest()`), replaces `matches` with `[originPattern(host)]`, and passes `persistAcrossSessions: true`. Copying from the manifest keeps one source of truth for the file lists.
* `serviceWorker.js` begins with `const DEPS = [...]` written as a JSON compatible array of the extension relative paths `core/ns.js`, `core/colour.js`, `core/tokens.js`, `config/schema.js`, `core/storage.js`, `core/safeMode.js`, `background/domains.js`, followed by `if (typeof importScripts === "function") importScripts(...DEPS)`. Then it registers: `runtime.onInstalled` and `runtime.onStartup` (load the store to run migrations, then `domains.sync`), `permissions.onRemoved` (`domains.sync`), `storage.onChanged` when `settings` changes (`domains.sync`), `runtime.onMessage` for `{type:"domains:sync"}` (reply with the sync result) and `{type:"safeMode:toggle"}` (flip and reply with the new value), and `commands.onCommand` for `toggle_safe_mode`.

* [ ] **Step 1: Write failing tests** for the pure functions: `originPattern("canvas.myschool.edu")` is `"https://canvas.myschool.edu/*"`; `hostsFromOrigins(["https://a.edu/*","http://b.edu/*","*://c.edu/*"])` is `["a.edu"]`; `scriptIds` shape; `planSync` table: wanted `[a]`, granted `[a]`, nothing registered gives `register: [a]`; wanted `[a]`, granted `[]` gives `drop: [a]` and unregisters its ids; wanted `[]` with a registered `coEarly:a` and `coIdle:a` unregisters both; only `coEarly:a` registered with a wanted granted `a` registers `a` again and unregisters the stray id first; `canvas.instructure.com` in wanted is never registered or dropped.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement both files.** Message handlers return `true` to keep the channel open for async replies.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add custom domain registration and service worker`, then push the branch.

### Task 9: The popup

**Files:**
* Create: `src/popup/popup.html`, `src/popup/popup.js`, `src/popup/popup.css`

**Interfaces:**
* Consumes `CO.ext`, `CO.KEYS`, `CO.safeMode` (the page loads `core/ns.js` and `core/safeMode.js` with `<script src>`; no inline scripts).
* Produces a small page: a heading "Easel", a labelled switch "Safe mode" bound to `CO.safeMode.get/set`, a button "Open settings" calling `ext.runtime.openOptionsPage()`, and a "Page health" list rendered from the `health` storage key (one row per feature with a text label for ok, unsupported or not applicable, never colour alone; "Nothing checked yet" when the key is absent). Updates live through `storage.onChanged`.

* [ ] **Step 1: Implement** the three files. Use `textContent` and `createElement` only. Ensure labels are tied with `for`, the switch is a real `<input type="checkbox" role="switch">`, focus outlines are visible, and the layout fits 320 px wide.
* [ ] **Step 2: Verify by hand later in Task 12** (an integration test opens `chrome-extension://<id>/popup/popup.html`, toggles the switch, and checks the `safeMode` key).
* [ ] **Step 3: Commit** `Add popup with safe mode switch and page health`.

### Task 10: The options page

**Files:**
* Create: `src/options/options.html`, `src/options/options.js`, `src/options/options.css`

**Interfaces:**
* Consumes `CO.getStore`, `CO.tokens`, `CO.themes.paintedRoles`, `CO.selectors`, `CO.domains.originPattern`, `CO.schema.parseHost`, `CO.safeMode` (the page loads `core/ns.js`, `core/colour.js`, `config/selectors.js`, `core/tokens.js`, `config/schema.js`, `core/themes.js`, `core/storage.js`, `core/safeMode.js`, `background/domains.js`).
* Produces four sections:
  * **Colours:** one row per role: label from `CO.tokens.LABELS`, a colour input and a hex text box (`id` and `for` linked), a per role "Reset" button using `store.reset("theme.colours.<role>")`, and the note "Not painted yet" for roles missing from `paintedRoles`. A checkbox "Start from my school colours" bound to `theme.useBrandSeed`. Edits use `store.saveSoon` so dragging a picker writes once.
  * **School domains:** a text box and an "Add" button. In the click handler the **first await** is `ext.permissions.request({ origins: [CO.domains.originPattern(host)] })` (a user gesture is required, so call `parseHost` synchronously before it and do nothing async earlier). On grant, add the host to `settings.domains`, save, and send `{type:"domains:sync"}`. List current hosts with a "Remove" button that removes the host, saves, calls `ext.permissions.remove` for its origin, and syncs. Show the `parseHost` reason or "Permission was not granted" in an `aria-live="polite"` status area.
  * **Backup:** "Export settings" (downloads a Blob through a temporary `<a download>`), "Import settings" (file input, shows the returned `errors` or the `changed` sections), "Reset everything" behind a native `confirm`.
  * **Safe mode:** the same switch as the popup.
* All status text goes to one `aria-live` region. Every control is keyboard reachable with visible focus.

* [ ] **Step 1: Implement** the three files, using only `textContent` and `createElement`.
* [ ] **Step 2: Verify by hand later in Task 12** (an integration test sets a colour through the page and checks live repaint).
* [ ] **Step 3: Commit** `Add options page for colours, domains and backups`.

### Task 11: Manifest, icons and the build tool

**Files:**
* Create: `src/manifest.json`, `src/icons/16.png`, `48.png`, `128.png`, `tools/makeIcons.mjs`, `tools/build.mjs`
* Test: `tests/unit/build.test.js`

**Interfaces:**
* `src/manifest.json` is `docs/phase0/manifest.draft.json` changed to match this phase: remove `optional_permissions` (userScripts comes in Phase 6); the early content script js list is `core/ns.js`, `core/colour.js`, `config/selectors.js`, `core/tokens.js`, `config/schema.js`, `core/themes.js`, `core/storage.js`, `core/route.js`, `core/safeMode.js`, `core/injector.js` with css `css/base.css` at `document_start`; the idle block lists `core/health.js`, `core/boot.js`; `background.scripts` is the `DEPS` array from `serviceWorker.js` followed by `background/serviceWorker.js`; keep `commands`, `action`, `options_ui`, `optional_host_permissions: ["https://*/*"]`, `permissions: ["storage","scripting"]`, `minimum_chrome_version: "121"`.
* `src/core/boot.js` (create here as part of this task): idle script. Runs `CO.health.run` for the current route and layout when the host is allowed and the route is not `neverTouch`, then writes `{ ts, routeId, layoutId, features }` to the `health` key. Wrapped in `CO.guard`.
* `tools/makeIcons.mjs` writes solid colour PNGs with a tiny hand written encoder using `node:zlib` (no libraries). Run it once and commit the output.
* `tools/build.mjs` (`node tools/build.mjs [--test] [--out dir]`): copies `src/` into `dist/chrome` (or `dist/chromeTest` with `--test`). With `--test` it adds `http://127.0.0.1/*` to both content script `matches` lists and `host_permissions: ["https://canvas.myschool.test/*"]`, and suffixes the name with ` (TEST BUILD)`. It then checks: every file named in the manifest exists; `background.scripts` equals `DEPS` plus `background/serviceWorker.js`; no `.js` file in `src` contains `eval(`, `new Function` or `innerHTML =` with a non literal; it prints total size and core script size against the 1 MB and 150 KB budgets and exits 1 when over.

* [ ] **Step 1: Write failing tests** in `build.test.js`: running the build into a temp dir exits 0; the built manifest parses and has `manifest_version` 3 and `minimum_chrome_version` `"121"`; every referenced file exists; the `--test` build matches include `http://127.0.0.1/*` and the normal build does not; a scan of `src`, `docs`, `tools`, `tests` and `README.md` finds no U+2013 or U+2014 characters; a scan of `src` finds no `fetch(`, `XMLHttpRequest` or `WebSocket` outside `tests`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement** `boot.js`, the manifest, icons script and build tool; run `node tools/makeIcons.mjs` and commit the PNGs.
* [ ] **Step 4: Run `npm test` and `npm run build`; confirm PASS and a printed size report.**
* [ ] **Step 5: Commit** `Add manifest, icons and build tool`.

### Task 12: Integration tests in a real Chromium

**Files:**
* Create: `tests/helpers/server.js`, `tests/helpers/harness.js`, `tests/fixtures/canvasLike.html`, `tests/fixtures/notCanvas.html`
* Test: `tests/integration/engine.test.js`, `tests/integration/domains.test.js`, `tests/integration/ui.test.js`

**Interfaces:**
* `server.js` produces `startServers({ delayMs = 0 }): Promise<{ httpPort, httpsPort, close() }>`. HTTP on `127.0.0.1`, HTTPS using a certificate generated into a temp dir with `openssl` (skip the HTTPS tests with a printed reason when `openssl` is missing). It serves `canvasLike.html` for any path except `/notcanvas`, which serves `notCanvas.html`.
* `harness.js` produces `launch(): Promise<{ ctx, sw, extId, close() }>` that runs the test build (`node tools/build.mjs --test`) and launches Chromium with the flags in the verified facts section, plus helpers `setSettings(sw, patch)`, `getBg(page)` returning `getComputedStyle(document.body).backgroundColor`.
* `canvasLike.html` includes `#application.ic-app`, `header#header.ic-app-header` with `#menu.ic-app-header__menu-list`, `#wrapper.ic-Layout-wrapper`, `#main.ic-Layout-columns`, `#content-wrapper`, `#content[role=main]` with an `<a>`, `#left-side`, `aside#right-side`. `notCanvas.html` is a plain page.

* [ ] **Step 1: Write the tests** (they fail until the build and engine work together):
  `engine.test.js`:
  1. Live colour: store `theme.colours.bg = "#112233"`, load `/`, expect `getBg` to be `rgb(17, 34, 51)`; change it to `#445566` through the service worker with the page open and poll up to 2 seconds for `rgb(68, 85, 102)` without reloading; reload and expect it still applied.
  2. No flash: `delayMs: 400`; `page.addInitScript` records `window.__sheetsAtFirstFrame = document.adoptedStyleSheets.length` in the first `requestAnimationFrame`; with a saved theme expect it to be at least 1 and a `performance.getEntriesByName("co:applied")` entry to exist.
  3. Safe mode: with `safeMode` true the bg stays the page's own colour and `documentElement.dataset.coState` is `safe`; flipping `safeMode` to false repaints live; visiting `/?easel_safe=1` turns it on, `/?easel_safe=0` off.
  4. Quiz page: `/courses/1/quizzes/2/take` is never painted and has no `data-co-state`.
  5. Not Canvas: `/notcanvas` ends with no adopted stylesheet and `coState` `notCanvas` (Review Focus 4).
  6. Corrupt storage: set `settings` to the string `"garbage"` and to `{schemaVersion: 99}`; the page loads with no console errors of type `pageerror` and is not painted.
  7. Health: on `/` the `health` key appears after load with `shell` ok.
  `domains.test.js`: add `canvas.myschool.test` to `settings.domains` through the service worker, send `domains:sync`, and expect `chrome.scripting.getRegisteredContentScripts` to list both ids; load `https://canvas.myschool.test:<httpsPort>/` (with the host resolver flag) and expect the painted bg; remove the domain, sync, reload and expect no paint and no registered ids.
  `ui.test.js`: open the popup page, toggle the switch and expect `safeMode` true in storage; open the options page, set the bg colour input to `#abcdef` and expect, within 2 seconds, an open `/` page to read `rgb(171, 205, 239)`; click Export and expect a download whose JSON has `app: "easel"`; import that file after changing a colour and expect the colour restored.
* [ ] **Step 2: Run `npm run test:int`, read failures, and fix the extension code** (not the tests) until all pass. Each fix is its own small commit.
* [ ] **Step 3: Confirm `npm test` still passes.**
* [ ] **Step 4: Commit** `Add integration tests for the core engine`, then push the branch.

### Task 13: Report and final checks

**Files:**
* Create: `docs/PHASE1_REPORT.md`
* Modify: `README.md`

* [ ] **Step 1: Run `npm test`, `npm run test:int` and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE1_REPORT.md`** with: how to load the unpacked extension (Chrome or any Chromium browser, Developer mode, Load unpacked, pick `dist/chrome`); how to test the three done criteria on the author's own Canvas (change a colour in settings and watch an open tab; reload and watch for a flash; add the school domain in settings, approve the permission, reload); the package size and core script size from the build output against 1 MB and 150 KB; what could break (the three derived selectors `globalNavLinks`, `globalNavIcons`, `contentLinks` are unverified, link painting may catch buttons, `fill` on nav icons may not override Canvas, React areas are not painted yet); known gaps (roles without paint rules, no sync, no dark mode, widgets next); the next step is Phase 2 widgets. No dashes.
* [ ] **Step 3: Update `README.md`** with a three line description and the commands from `package.json`.
* [ ] **Step 4: Commit** `Add Phase 1 report and README`, push, and stop. Do not start Phase 2.

---

## Self Review (done when writing)

* **Spec coverage:** colour roles and one generated stylesheet (Tasks 2, 3), no flash and cached first paint (Tasks 7, 12), live update and survives reload (Tasks 7, 12), settings with version, migrations, validated import and export, per setting reset (Tasks 4, 5, 10), safe mode and health check (Tasks 6, 9), custom domains with optional permission, registration and cleanup on revoke (Tasks 8, 10, 12), quiz exclusion (Tasks 6, 7, 11, 12), size budgets and checks (Task 11), both background keys and one source for the dependency list (Tasks 8, 11). Not in this phase by design: dark mode, widgets, sync, userScripts.
* **Type consistency:** `CO.getStore`, `CO.createSettingsStore`, `planSync`, `scriptIds`, `originPattern`, `parseHost`, `isDefaultHost`, `cssFor`, `buildCss`, `paintedRoles`, `decide`, `createSheet`, `evaluate`, `run`, `KEYS` are each defined once and used with the same names in later tasks.
* **Proportion:** each task states signatures, exact values and tests, and leaves bodies to the implementer.
