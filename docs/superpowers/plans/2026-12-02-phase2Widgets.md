# Phase 2 Widgets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Add a widget layer to the new Canvas dashboard: floating widgets the student can add, move, resize and remove in an edit mode, a small Canvas data client, five starter widgets (clock, notes, countdown, course cards, to do) and one pet, all loaded only when needed.

**Architecture:** Feature code is lazy: the idle boot script asks the service worker to inject the `widgets` module into the tab with `scripting.executeScript`, so pages without widgets pay nothing and the always loaded core stays small. Widgets live in one fixed overlay inside a shadow root, so Canvas CSS cannot break them and they do not depend on Canvas markup. Layout and settings extend the Phase 1 settings schema (version 2). Pure logic sits in small files that Node tests load with the Phase 1 `loadCO` helper.

**Tech Stack:** Same as Phase 1: vanilla JS classic scripts sharing `globalThis.CO`, Chromium MV3, Node 22 `node:test`, Playwright for integration tests, zero npm dependencies.

**Spec:** `docs/PLAN.md` (sections 12 and 15). Phase 1 plan: `docs/superpowers/plans/2026-12-01-phase1CoreEngine.md`. Phase 1 result: `docs/PHASE1_REPORT.md`.

## Global Constraints

All Phase 1 constraints still apply (vanilla JS, no network calls except Canvas same origin GET requests, no `eval`, no non literal `innerHTML`, selectors only in `src/config/selectors.js`, quiz pages never touched, camelCase file names, comments explain why, no em or en dashes anywhere, avoid hyphens in prose and UI text). New or changed in this phase:

* Package under 1 MB. Core scripts (manifest `content_scripts`) stay under 150 KB. **Lazy module scripts** (new, `LAZY` table in `background/lazy.js`) under 120 KB in total. The build prints and enforces both.
* Network calls: only `GET` to same origin paths that start with `/api/v1/`. Read only. No tokens, no cookies read or stored by us. Grade and course data lives only in memory or `storage.session`, never in `storage.local` or an export.
* All user or Canvas supplied text (notes, course names, task titles, widget labels) reaches the page through `textContent` or `createElement`. Links must be `http` or `https`, or a same origin path built by us from a numeric id.
* Widgets run in the top frame only, never in iframes, never on `neverTouch` routes, never in safe mode, never on a page the injector decided is not Canvas.
* The pet and every animation honour `prefers-reduced-motion: reduce` and pause while the tab is hidden.
* Widget code reads colours from the CSS variables Phase 1 already defines (`--co-surface`, `--co-text`, and so on), always with a literal fallback, so Phase 3 themes restyle widgets for free.
* Settings schema moves to version 2 through a real migration. Reading a version 1 settings object or a version 1 export file must keep working.
* Commit after every task. Follow the harness rules for commit attribution. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 4, 8, 12 and 13.

## Review Focus

Most likely first. Each line has a test in the named task.

1. Hostile or odd saved data: widget items with an unknown type, off screen or negative coordinates, 1000 items, a 1 MB config, and notes, course names or task titles containing `<script>`, `<img onerror>`, `javascript:` links. Expect clamped, capped, inert text and no script run. (Tasks 1, 4, 5, 7)
2. Canvas API surprises: a 403 rate limit, an HTML login page returned with status 200, 401, an empty course list, null scores, `hide_final_grades` true, a course with two enrollments, three pages of results, a network failure. Expect a calm message with a retry, strictly one request at a time, no request storm, no uncaught error. (Tasks 3, 8, 9)
3. Typing while storage changes: two tabs open, or a drag saving, while the notes textarea has focus. Expect no re render that steals focus or loses typed text, and writes coalesced. (Tasks 5, 6, 7)
4. Pages where widgets must not appear: quiz taking page, safe mode, `widgets.enabled` false, a non Canvas page, an iframe. Expect the module never injected or torn down at once. (Tasks 2, 5, 12)
5. Small or resized windows and browser zoom: widgets and the dock stay on screen and reachable, keyboard users can move and resize with arrow keys. (Tasks 5, 6)

## Facts from Phase 1 (use them)

* Test harness: `tests/helpers/harness.js` exports `launch, setSettings, setLocal, getLocal, clearLocal, getBg, waitFor`. `tests/helpers/server.js` serves fixtures on HTTP `127.0.0.1` and HTTPS. `node tools/build.mjs --test` appends `CO.testHosts = ["127.0.0.1"]` to `core/ns.js` so the injector allows the local server, and adds `http://127.0.0.1/*` to content script `matches`.
* The service worker lists its files in `const DEPS = [...]` (JSON compatible) and the build checks `background.scripts` equals `DEPS` plus `background/serviceWorker.js`.
* `scripting.executeScript` needs real host permission, which content script `matches` do **not** give. This phase adds `host_permissions: ["https://*.instructure.com/*"]` to `src/manifest.json` (same install warning as today). The test build adds `http://127.0.0.1/*` to `host_permissions` as well. Custom domains are covered by their optional permission.
* Phase 1 left `data-co-state` on `documentElement` (`on`, `safe`, `host`, `disabled`, `notCanvas`) and a `co:applied` performance mark.
* Verified Canvas API facts on the author's account: no `while(1);` prefix, rate bucket starts at 700 with calls costing about 0.05 to 0.2, `Link` has `current next first last`, one `/api/v1/courses?include[]=total_scores` call returns `course_color`, `friendly_name`, `hide_final_grades`, `workflow_state`, `enrollments[]` with `type` and `computed_current_score`, `computed_final_score`, `computed_current_grade`, `computed_final_grade`, `computed_current_letter_grade`. `/api/v1/users/self/colors` returns `{ custom_colors: { ... } }`. The planner item shape is **not verified yet**: write the normaliser defensively and mark it so in the report (Task 13 adds a probe step).

## File Map

```
src/background/lazy.js            LAZY module table, hostOk
src/background/serviceWorker.js   (modify) lazy:load handler, DEPS gets lazy.js
src/core/boot.js                  (modify) asks for the widgets module
src/core/ns.js                    (modify) KEYS.widgetData
src/config/schema.js              (modify) version 2, widgets and pet, validateWidgetData
src/core/storage.js               (modify) export and import carry widgetData
src/api/canvasApi.js              Canvas data client (lazy)
src/widgets/util.js               pure helpers
src/widgets/markdown.js           safe markdown parser and DOM builder
src/widgets/styles.js             CSS text for the shadow root
src/widgets/registry.js           register, get, list, normaliseConfig, shouldShow
src/widgets/data.js               widgetData store
src/widgets/overlay.js            host element, shadow root, render, layout, dock
src/widgets/editMode.js           drag, resize, keyboard, palette, field forms
src/widgets/types/clock.js notes.js countdown.js courseCards.js todo.js
src/widgets/pets.js               cat art, state machine, runtime
src/widgets/boot.js               start, listeners, teardown
src/options/*                     (modify) widgets and pet sections
src/popup/*                       (modify) Edit widgets button
tools/build.mjs                   (modify) lazy table checks and budget
tests/helpers/server.js           (modify) mock Canvas API
tests/unit/*.test.js              new unit tests
tests/integration/*.test.js       new integration tests
docs/PHASE2_REPORT.md             Task 13
```

## Shared Types

```
WidgetItem = { id: string, type: string, x: number, y: number, w: number, h: number,
               showOn: "dashboard" | "everywhere", opacity: number, config: object }
             // x and y are fractions of the viewport (0 to 1) of the top left corner.
             // w and h are pixels. Ranges: w 120 to 800, h 60 to 800, opacity 0.2 to 1.
Settings v2 adds:
  widgets: { enabled: boolean (default true), grid: 4 | 8 | 16 (default 8), items: WidgetItem[] (max 30) }
  pet:     { enabled: false, kind: "cat", name: "Pip", size: 64 (32 to 160), speed: 1 (0.5 to 2),
             followCursor: false, showOn: "dashboard" | "everywhere" (default "everywhere") }
widgetData (storage.local key CO.KEYS.widgetData): { [widgetId]: plain object }, max 30 keys, each under 20000 characters when serialised.
Dom hooks for tests: host #coWidgetsHost with an open shadow root; inside it
  [data-co=widget][data-id][data-type], [data-co=dock], [data-co=edit], [data-co=add], [data-co=palette],
  [data-co=handle], [data-co=resize], [data-co=gear], [data-co=delete], [data-co=pet][data-state].
  documentElement gets data-co-widgets="on" while the module is running.
```

---

### Task 1: Schema version 2, widget data validation, export and import

**Files:**
* Modify: `src/config/schema.js`, `src/core/storage.js`, `src/core/ns.js`
* Test: `tests/unit/schema.test.js`, `tests/unit/storage.test.js` (extend), update any Phase 1 test or harness code that hard codes version 1

**Interfaces:**
* `CO.KEYS.widgetData = "widgetData"`.
* `CO.schema.VERSION = 2`. `defaults()` gains `widgets` and `pet` exactly as in Shared Types, `widgets.items` empty. `MIGRATIONS[2] = raw => ({...mergeOver(defaults(), raw), schemaVersion: 2})`.
* `validate` checks the new parts: each item needs `id` matching `/^[a-z0-9]{4,32}$/`, `type` matching `/^[A-Za-z]{1,24}$/`, numbers clamped into range (a number out of range is clamped without an error, a non number is dropped with the error `widgets.items[i].x`), `showOn` in the enum, `config` a plain object whose JSON is at most 4000 characters (else `{}` plus an error). Invalid items are dropped with the error `widgets.items[i]`, duplicate ids dropped, more than 30 items truncated with the error `widgets.items`. Pet fields are clamped or defaulted; `name` is trimmed, at most 24 characters, and `kind` must be `"cat"`.
* `CO.schema.validateWidgetData(raw): { ok, errors, value }` enforces the `widgetData` rules in Shared Types (keys must match the id pattern, blocked keys skipped).
* `exportJson` now writes `exportVersion: 2` and adds `data: { widgetData: <stored value or {}> }`. `importJson` accepts `exportVersion` 1 or 2, validates `data.widgetData` with `validateWidgetData` when present (any error rejects the whole import, nothing written), and writes the `widgetData` key only when present. `MAX_IMPORT` becomes 1000000. `resetAll` and `reset` never touch `widgetData`.

* [ ] **Step 1: Write failing tests.** `schema`: `defaults().widgets.items` is `[]` and `defaults().pet.kind` is `"cat"`; a version 1 object migrates to version 2 with the new defaults and its colours kept; `validate` clamps `w: 5000` to 800 without an error, drops an item with `type: "bad type!"` with `widgets.items[0]`, drops a duplicate id, truncates 31 items to 30; an item `config` of 5000 characters becomes `{}` with an error; `pet.name` of `"  Pip  "` becomes `"Pip"`; `validateWidgetData` rejects a key `"bad key"` and a 25000 character value and skips a `__proto__` key. `storage`: export contains `exportVersion: 2` and `data.widgetData`; importing a v1 export (no `data`) works and leaves any stored `widgetData` alone; importing a v2 export writes `widgetData`; an import whose `data.widgetData` has a key `__proto__` or an oversize value is rejected with nothing written (Review Focus 1); `resetAll` leaves `widgetData` intact.
* [ ] **Step 2: Run `npm test`, confirm the new tests FAIL.**
* [ ] **Step 3: Implement** the schema, storage and `KEYS` changes. Update older tests that expect `schemaVersion: 1` so they expect 2.
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS** (Phase 1 integration tests must still pass).
* [ ] **Step 5: Commit** `Add settings version 2 with widgets and pet, widget data in exports`.

### Task 2: The lazy module loader

**Files:**
* Create: `src/background/lazy.js`
* Modify: `src/background/serviceWorker.js`, `src/core/boot.js`, `src/manifest.json`, `tools/build.mjs`
* Test: `tests/unit/lazy.test.js`, `tests/unit/build.test.js` (extend)

**Interfaces:**
* `CO.lazy.MODULES`: `{ widgets: [<extension relative paths in load order>] }` written as a JSON compatible object literal on one `const MODULES = ...;` statement. The `widgets` list is, in order: `api/canvasApi.js`, `widgets/util.js`, `widgets/markdown.js`, `widgets/styles.js`, `widgets/registry.js`, `widgets/data.js`, `widgets/types/clock.js`, `widgets/types/notes.js`, `widgets/types/countdown.js`, `widgets/types/courseCards.js`, `widgets/types/todo.js`, `widgets/pets.js`, `widgets/editMode.js`, `widgets/overlay.js`, `widgets/boot.js`.
* `CO.lazy.hostOk(hostname: string, settings: Settings, testHosts?: string[]): boolean` is true for a default Canvas host, a host in `settings.domains`, or a test host.
* Service worker: add `background/lazy.js` to `DEPS` (and so to the manifest `background.scripts`). New message `{type: "lazy:load", module}`: reject unless `sender.id` is ours, `sender.tab` and `sender.frameId === 0` exist, the module name is a key of `MODULES`, and `hostOk(new URL(sender.url).hostname, settings, CO.testHosts)` is true; then `ext.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: MODULES[module], world: "ISOLATED" })` and reply `{ ok: true }`, or `{ ok: false, error }`.
* `core/boot.js`: after the existing health run, when the decision applies, call `CO.lazyLoad("widgets")` if `settings.widgets.enabled` and (the route is `dashboard`, or some item has `showOn` `"everywhere"`, or `pet.enabled`). `CO.lazyLoad(module): Promise<boolean>` sends the message through `CO.ext.runtime.sendMessage` and never throws.
* `src/manifest.json`: add `"host_permissions": ["https://*.instructure.com/*"]`.
* `tools/build.mjs`: parse `MODULES` from `background/lazy.js` the way `DEPS` is parsed; every listed file must exist; print `Lazy modules: X KB of 120.0 KB` and fail over budget; the test build adds `http://127.0.0.1/*` to `host_permissions`.

* [ ] **Step 1: Write failing tests.** `hostOk("school.instructure.com", defaults())` true; `"instructure.com.evil.com"` and `"evilinstructure.com"` false; a host in `settings.domains` true; `"127.0.0.1"` only true when listed in `testHosts`. `build.test.js`: the built manifest has `host_permissions` containing `https://*.instructure.com/*` and the test build adds the local test host; the build fails (exit 1) when a file in `MODULES` is missing, checked by building a temp copy of `src` with a bad entry.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Create empty placeholder files for the not yet written widget files only if needed to keep the build green, and replace them in later tasks (note each in the commit).
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add lazy module loader and host permission`.

### Task 3: The Canvas data client

**Files:**
* Create: `src/api/canvasApi.js`
* Test: `tests/unit/canvasApi.test.js`

**Interfaces:**
* `CO.api.createClient(opts: { fetch, sleep: (ms) => Promise, now: () => number, random?: () => number, cache?: { get(key), set(key, value) } (async), origin: string, ttlMs?: number (default 300000), minGapMs?: number (default 50) }) -> Client`.
* `Client.get(path: string, params?: object, o?: { ttlMs?: number }) -> Promise<{ data: any, status: number, headers: { get(name): string | null } }>`. `path` must start with `/api/v1/` or the call rejects with `ApiError` kind `"badRequest"` before any fetch. `params` values may be arrays, serialised as repeated `key[]=value` pairs. The request is a `GET` with `credentials: "same-origin"` and header `Accept: application/json+canvas-string-ids`. A leading `while(1);` is stripped before `JSON.parse`.
* `Client.getAll(path, params, o?: { maxPages?: number (default 5), ttlMs? }) -> Promise<any[]>` adds `per_page=50`, follows the `Link` header `rel="next"` only when the next URL is on the same origin and starts with `/api/v1/`, stops at `maxPages`, and concatenates arrays.
* `Client.clearCache(): Promise<void>`.
* `ApiError` (`name: "ApiError"`, `kind`, `status`): kinds `"badRequest"`, `"auth"`, `"rateLimit"`, `"server"`, `"network"`, `"parse"`.
* Rules: one request in flight at a time across the whole client (an internal promise chain). At least `minGapMs` between requests. After each response parse `X-Rate-Limit-Remaining` as a float; below 150 add a 500 ms gap, below 40 add 2000 ms. A 403 whose body contains `Rate Limit Exceeded` or whose remaining header parses to 0, and any 429, retry with `min(8000, 500 * 2^attempt) + random() * 250` ms, up to 3 retries, then fail with `"rateLimit"` (honour a numeric `Retry-After` when larger). A 401, a redirected response, or a 200 whose body starts with `<` is `"auth"`. Other 4xx is `"server"` with no retry; a 5xx retries once then `"server"`. A thrown fetch is `"network"`. Cache key is the full request URL; a fresh cache hit makes no request.
* `CO.api.getClient()` builds the singleton for the page: real `fetch`, `setTimeout` sleep, `Date.now`, `location.origin`, and a cache backed by `ext.storage.session` when it exists (else an in memory map). The service worker calls `ext.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" })` in `startUp` so content scripts may use it; guard the call (Firefox, older Chrome). Convenience wrappers: `CO.api.courses()`, `CO.api.colours()` (returns `custom_colors` object or `{}`), `CO.api.planner({ startDate, endDate })`, each returning plain data.
* Wrapper query strings: courses uses `enrollment_state=active`, `include[]=total_scores`, `include[]=term`, `per_page=50`; colours is `/api/v1/users/self/colors`; planner is `/api/v1/planner/items` with `start_date`, `end_date` (ISO dates) and `per_page=50`.

* [ ] **Step 1: Write failing tests** with a scripted fake `fetch` and fake `sleep`: a 3 page `Link` chain returns 3 arrays concatenated; a `next` link to another origin is not followed; `maxPages: 2` stops after 2; requests never overlap (the fake counts concurrent calls over 10 parallel `get` calls, max 1); two identical `get` calls in the TTL make one fetch; a `while(1);[1]` body parses; a 403 `Rate Limit Exceeded` followed by 200 succeeds and the fake `sleep` was called with a value between 500 and 750; three 403 in a row end in `"rateLimit"` after exactly 4 fetches; `X-Rate-Limit-Remaining: 20` adds a 2000 ms sleep; an HTML body with status 200 is `"auth"`; 401 is `"auth"`; a thrown fetch is `"network"` and is not retried; `get("/courses")` and `get("https://evil.test/api/v1/x")` reject with `"badRequest"` and never call fetch; arrays serialise as `include[]=a&include[]=b` (Review Focus 2).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `canvasApi.js`** and the service worker `setAccessLevel` call.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add Canvas data client with pagination, throttling and caching`.

### Task 4: Pure widget helpers and the safe markdown renderer

**Files:**
* Create: `src/widgets/util.js`, `src/widgets/markdown.js`
* Test: `tests/unit/wutil.test.js`, `tests/unit/markdown.test.js`

**Interfaces:**
* `CO.wutil`:
  * `newId(random = Math.random): string` returns 8 characters from `[a-z0-9]`.
  * `snap(n: number, grid: number): number` rounds to the nearest multiple of `grid`.
  * `placeBox(item: WidgetItem, viewport: {w, h}, grid: number): { left, top, width, height }` converts fractions to pixels, snaps, then clamps so the whole box is on screen (if the box is larger than the viewport it is shrunk to fit with a 120 by 60 minimum).
  * `boxToFraction(box: {left, top}, viewport): { x, y }` the inverse, each clamped 0 to 1.
  * `courseColour(course, customColours): string` returns the normalised `custom_colors["course_" + id]` if valid, else `course.course_color` if valid, else a stable colour chosen from 8 fixed muted hex values by hashing the id.
  * `gradeText(course, type: "current" | "final"): { text: string, hidden: boolean }`. Uses the first enrollment with `type === "student"` (else the first). `course.hide_final_grades === true` gives `{ text: "Hidden", hidden: true }`. A null or non number score gives `{ text: "No grade", hidden: false }`. Otherwise text is the score with one decimal and `%`, plus a space and the grade letter when present (`computed_current_grade` or `computed_current_letter_grade` for current, `computed_final_grade` for final).
  * `urgency(dueIso: string | null, nowMs: number): "overdue" | "today" | "soon" | "later" | "none"` using the local calendar day: before now is overdue, same local day is today, within the next 3 local days is soon, further is later, null or unparseable is none.
  * `normalisePlannerItem(raw: object): Item | null` with `Item = { key: string, title: string, courseId: string | null, courseName: string, dueAt: string | null, kind: "assignment"|"quiz"|"discussion"|"page"|"event"|"note"|"other", path: string | null, canvasDone: boolean }`. Be defensive about the unverified shape: title from `raw.plannable.title` or `raw.plannable.name` or `raw.title`; `dueAt` from `raw.plannable.due_at` or `raw.plannable_date`; `courseId` from `raw.course_id` or `raw.plannable.course_id` as a digits only string; `courseName` from `raw.context_name`; `kind` from `raw.plannable_type`; `path` from `raw.html_url` kept only when it is a path starting with `/` or a URL whose origin is passed in `normalisePlannerItem(raw, origin)` (converted to its path); `canvasDone` is true when `raw.planner_override.marked_complete` is true or `raw.submissions` has `submitted` or `excused` true; `key` is `kind + ":" + (raw.plannable_id || title)`. Returns null when there is no title.
  * `countdownParts(targetMs: number, nowMs: number): { past: boolean, days, hours, minutes, seconds }` with whole numbers, using the absolute difference.
* `CO.markdown`:
  * `parse(text: string): Block[]` and `toDom(blocks: Block[], doc: Document): DocumentFragment`. Block kinds `h` (levels 1 to 3), `p`, `ul`, `ol` (items carry `checked: boolean | null` for `* [ ]` and `* [x]`), `code`, `hr`. Inline kinds `text`, `b`, `i`, `code`, `a`, `br`. Links are kept only when the target matches `^https?://` and is under 2000 characters, otherwise the label is emitted as plain text. Text is never interpreted as HTML; `toDom` uses `createElement` and `textContent`, links get `rel="noopener noreferrer"` and `target="_blank"`. Input over 20000 characters is truncated first.

* [ ] **Step 1: Write failing tests.** `wutil`: `newId` length and charset; `snap(13, 8) === 16`; `placeBox` for `{x: 0.5, y: 0.2, w: 300, h: 200}` in 1280 by 800 with grid 8 gives `left 640, top 160`; `x: 0.99` clamps so `left + width <= 1280`; negative or `NaN` fractions clamp to 0; `courseColour` precedence and the hash fallback is stable for the same id; `gradeText` for hidden, null, `"93.456"` (gives `93.5%`), with a letter, and with two enrollments (first student wins); `urgency` table using a fixed `nowMs` in local time; `normalisePlannerItem` on three shaped fixtures (assignment, quiz, planner note) and on `{}` (null) and on an item with `<img onerror>` in the title (kept as text); `countdownParts` for a future, past and exact equal case. `markdown`: headings, bold, italic, inline code, a list, a checkbox list, a code block, an `https` link kept, `javascript:alert(1)` and `data:` links turned into plain text, a raw `<script>alert(1)</script>` stays as text nodes in the parsed result, 30000 characters is truncated (Review Focus 1). For `toDom`, run it in Playwright later (Task 7); here test only `parse`.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement both files.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add widget helpers and safe markdown parser`, then push the branch.

### Task 5: Widget platform: styles, registry, data store, overlay

**Files:**
* Create: `src/widgets/styles.js`, `src/widgets/registry.js`, `src/widgets/data.js`, `src/widgets/overlay.js`, `src/widgets/boot.js`
* Test: `tests/unit/registry.test.js`

**Interfaces:**
* `CO.widgetStyles: string` is CSS text for the shadow root. It uses `var(--co-surface, #ffffff)`, `var(--co-text, #273540)`, `var(--co-border, #c7cdd1)`, `var(--co-accent, #0374b5)` and similar, always with a literal fallback. The host rule is `:host{all:initial}`. Includes `@media (prefers-reduced-motion: reduce)` and `@media print{:host{display:none}}`.
* `CO.widgets.register(type, def)`, `get(type)`, `list(): {type, label}[]`. `def = { label, size: {w, h}, defaults: object, fields: Field[], create(ctx) -> { el: HTMLElement, update(config), destroy() } }`. `Field = { key, label, kind: "text"|"checkbox"|"number"|"select"|"datetime", min?, max?, step?, options?: {value, label}[], maxLength? }`. `ctx = { id, config, doc, data: { get(): any, set(value): void }, api: CO.api client, requestRender(): void }`.
* `CO.widgets.normaliseConfig(def, config): object` coerces every field by its kind (text trimmed and cut to `maxLength` or 80; checkbox to boolean; number clamped to `min` and `max`; select to a listed value; datetime to a valid `YYYY-MM-DDTHH:mm` string or `""`), fills missing keys from `def.defaults`, and drops unknown keys.
* `CO.widgets.shouldShow(item, routeId): boolean` is true when `item.showOn === "everywhere"` or `routeId === "dashboard"`. `CO.widgets.dockVisible(routeId, settings): boolean` is true on the `dashboard` route, or when some item or the pet shows on this route.
* `CO.widgets.data = { load(): Promise<void>, get(id): object, set(id, value): void, remove(id): void, flush(): Promise<void> }` over `KEYS.widgetData`. `set` is debounced 500 ms. `set` with a value that serialises over 20000 characters is rejected (the old value stays) and `get` always returns a plain object (`{}` when none).
* `overlay.js` creates `<div id="coWidgetsHost">` on `document.documentElement` (never `body`, so React cannot remove it), `position: fixed; inset: 0; pointer-events: none; z-index: 1000`, with an **open** shadow root, the styles through `adoptedStyleSheets` (fall back to a `<style>` element). It renders one `[data-co=widget]` box per item that passes `shouldShow`, positioned with `placeBox`, with `pointer-events: auto`, `opacity` from the item, a title bar, and the widget body from `def.create`. Unknown widget types render a small placeholder box that says the type is unknown (and are never deleted). It re renders on window `resize`, on `visibilitychange`, and when `settings.widgets` changes in storage, **but a box whose widget body contains the focused element is left alone** (Review Focus 3). It re checks the route every second while the page is visible and shows or hides items when `location.pathname` changes.
* `boot.js` (`CO.widgets.start(env)` called at file end): returns at once when `window.top !== window`, when `CO.widgets.started` is already true, or when the document's `data-co-state` is not `on`. Otherwise loads settings and widget data, builds the overlay, and subscribes to `storage.onChanged` for `settings`, `safeMode` (tear everything down at once when safe mode turns on, rebuild when it turns off), and `widgetData`. Sets `documentElement.dataset.coWidgets = "on"` while running and removes it on teardown. All of it runs inside `CO.guard`.

* [ ] **Step 1: Write failing tests** for the pure parts: `normaliseConfig` table (a number below `min` clamps up; `"abc"` for a number falls back to the default; a select value not in `options` falls back; a 500 character text is cut to `maxLength`; `"2026-13-45T99:99"` for datetime becomes `""`; an unknown key is dropped); `shouldShow` and `dockVisible` tables; the registry rejects a duplicate type and a `type` that does not match `/^[A-Za-z]{1,24}$/`; `data.set` with an oversize value keeps the old value (use a fake `area`).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement the five files.** Keep rendering code small: one function that builds a box from an item, one that diffs by id.
* [ ] **Step 4: Run `npm test`, confirm PASS.** (Browser behaviour is covered in Task 12.)
* [ ] **Step 5: Commit** `Add widget registry, data store and overlay`.

### Task 6: Dock and edit mode

**Files:**
* Create: `src/widgets/editMode.js`
* Modify: `src/widgets/overlay.js`, `src/widgets/styles.js`

**Interfaces:**
* The dock: a small group at the bottom right of the overlay, `[data-co=dock]`, shown when `dockVisible`. Buttons with text labels and `aria-label`: `[data-co=edit]` "Edit widgets" (a toggle with `aria-pressed`), `[data-co=add]` "Add widget" (only in edit mode), and a "Hide widgets" toggle (stored as a `widgetsHidden` boolean in `sessionStorage` of the page so it is per tab, never in settings). When the dashboard has no widgets and not in edit mode the dock also shows a "Add a starter set" button that adds a clock, course cards, to do and notes (positions fixed in the code, fractions between 0.05 and 0.75).
* Edit mode (`CO.widgets.edit`): `enter()`, `exit()`, `toggle()`, `isEditing()`. In edit mode the overlay shows a grid (background lines every `settings.widgets.grid` px), and each box shows `[data-co=handle]` (a real `<button>` with `aria-label="Move <label>"`), `[data-co=resize]` (bottom right), `[data-co=gear]` (settings) and `[data-co=delete]`. `Escape` exits edit mode.
* Pointer drag on the handle and resize on the resize grip use pointer capture and update the box live; on release the new position is written with `store.saveSoon` (one write per gesture), converting back with `boxToFraction`, snapped to the grid, clamped on screen. Keyboard on the focused handle: arrow keys move by one grid step, Shift plus arrows resize by one grid step, both clamped.
* `[data-co=add]` opens `[data-co=palette]`, a list of buttons from `CO.widgets.list()`; choosing one appends an item with `id` from `newId`, `type`, the def's `size`, `defaults`, `showOn: "dashboard"`, `opacity: 1`, placed with a small cascade so new boxes do not overlap exactly.
* `[data-co=gear]` opens an inline form built from the def's `fields` plus two common fields, "Show on" (dashboard or everywhere) and "Opacity" (a range 0.2 to 1). Changes apply live through `saveSoon`.
* `[data-co=delete]` removes the item (a native `confirm` first when `CO.widgets.data.get(id)` is not empty), calls `data.remove(id)`, and saves.
* The popup message `{type: "widgets:edit"}` received by `runtime.onMessage` in `boot.js` calls `toggle()`.

* [ ] **Step 1: Implement** (this task is covered by the browser tests in Task 12, which should be written alongside; write the drag and keyboard tests first and watch them fail).
* [ ] **Step 2: Add tests** `tests/integration/editMode.test.js` per Task 12's list for edit mode, run them, and fix until they pass.
* [ ] **Step 3: Run `npm test` and the edit mode integration tests, confirm PASS.**
* [ ] **Step 4: Commit** `Add dock and edit mode for widgets`.

### Task 7: Widgets clock, notes and countdown

**Files:**
* Create: `src/widgets/types/clock.js`, `notes.js`, `countdown.js`
* Test: covered in Task 12 plus unit tests for pure bits already in Task 4

**Interfaces (each registers itself with `CO.widgets.register`):**
* `clock`: label "Clock", size 200 by 90, defaults `{ hour12: true, seconds: false, date: true }`, fields `hour12`, `seconds`, `date` (checkboxes). Updates once a second only while the document is visible (pause on `visibilitychange`) and uses `Intl.DateTimeFormat` with the browser locale.
* `notes`: label "Notes", size 260 by 180, defaults `{}`, data `{ text: string }` capped at 20000 characters. Shows rendered markdown (`CO.markdown.toDom`). A "Edit" button swaps to a `<textarea>` with a character count; "Done" or blur saves through `ctx.data.set` and swaps back. While the textarea is focused the widget is never re rendered by outside changes. Empty text shows a hint "Double click to write a note".
* `countdown`: label "Countdown", size 220 by 110, defaults `{ label: "Next exam", target: "", showSeconds: false }`, fields `label` (text, `maxLength` 40), `target` (datetime), `showSeconds`. With no target it shows "Set a date in edit mode". Uses `countdownParts`; past targets show "Done" plus how long ago. Ticks every second when `showSeconds`, else every 30 seconds, paused while hidden.

* [ ] **Step 1: Implement** the three files, with `textContent` and `createElement` only.
* [ ] **Step 2: Write the integration tests listed in Task 12 for these three widgets and watch them fail first,** then fix until they pass.
* [ ] **Step 3: Run `npm test`, confirm PASS.**
* [ ] **Step 4: Commit** `Add clock, notes and countdown widgets`.

### Task 8: Course cards widget

**Files:**
* Create: `src/widgets/types/courseCards.js`

**Interfaces:**
* `courseCards`: label "Courses", size 360 by 300, defaults `{ showGrades: true, gradeType: "current", columns: 2, condensed: false }`, fields `showGrades` (checkbox), `gradeType` (select current or final), `columns` (number 1 to 4), `condensed` (checkbox).
* Loads `ctx.api.courses()` then `ctx.api.colours()` (one request at a time, as the client enforces). Keeps only courses with `workflow_state === "available"`, not `homeroom_course`, that have a student enrollment. Sorted by name (nickname `friendly_name` first when present, else `name`). Each card is an `<a>` to `"/courses/" + id` (only when the id is digits only) with a colour block from `courseColour`, the display name, the `course_code`, and (when `showGrades`) a badge from `gradeText`. Text is set with `textContent`.
* States: a loading line, a calm message with a "Try again" button for each `ApiError` kind (`"auth"` says "Sign in to Canvas to see your courses", `"rateLimit"` says "Canvas asked us to slow down. Trying again soon", others "Could not load courses"), and "No active courses" for an empty list. A retry button never fires while a request is in flight. The widget refreshes every 10 minutes while visible, and never more often (the client cache enforces it).

* [ ] **Step 1: Implement.**
* [ ] **Step 2: Write the Task 12 integration tests for it and watch them fail first,** then fix until they pass.
* [ ] **Step 3: Run `npm test`, confirm PASS.**
* [ ] **Step 4: Commit** `Add course cards widget`, then push the branch.

### Task 9: To do widget

**Files:**
* Create: `src/widgets/types/todo.js`

**Interfaces:**
* `todo`: label "To do", size 300 by 320, defaults `{ showCanvas: true, daysAhead: 14, showDone: false }`, fields `showCanvas` (checkbox), `daysAhead` (number 1 to 30), `showDone` (checkbox). Data `{ tasks: {id, text, done}[] (max 100, text at most 120 characters), doneKeys: { [itemKey]: true } }`.
* When `showCanvas`, loads `ctx.api.planner({ startDate: today minus 7 days, endDate: today plus daysAhead })`, maps with `normalisePlannerItem(raw, location.origin)`, drops null items and items with `canvasDone`, and groups by local date (a heading per date, "Overdue" first) then by course. Each row shows a checkbox, the title (a link to `path` when present), the course name, and gets a class `urgency-<value>` from `urgency`, shown with a text badge as well as colour. Ticking a Canvas row stores `doneKeys[key] = true` locally (Canvas is never written to) and hides the row unless `showDone`. Custom tasks: an input and "Add" button; rows can be ticked and removed with "Remove".
* Same error and retry states as course cards.

* [ ] **Step 1: Implement.**
* [ ] **Step 2: Write the Task 12 integration tests for it and watch them fail first,** then fix until they pass.
* [ ] **Step 3: Run `npm test`, confirm PASS.**
* [ ] **Step 4: Commit** `Add to do widget`.

### Task 10: The pet

**Files:**
* Create: `src/widgets/pets.js`
* Modify: `src/widgets/boot.js`
* Test: `tests/unit/pets.test.js`

**Interfaces:**
* `CO.pets.plan(random: () => number, state: {x: number, minX: number, maxX: number, sleepy: boolean}): { action: "walk"|"sit"|"sleep", ms: number, toX?: number }`. Pure and deterministic given `random`. Rules: `sit` lasts 2000 to 5000 ms, `sleep` 8000 to 15000 ms and only when `sleepy` or `random() < 0.25`, `walk` picks `toX` within `[minX, maxX]` at least 80 px away from `x`, duration is `abs(toX - x) / (40 * speed)` seconds, where `speed` is passed in `state.speed`, so add `speed` to the state type.
* `CO.pets.start(root: ShadowRoot, settings, env)` returns `{ stop() }`. Draws an original cat as inline SVG built with `createElementNS` (body, head, ears, tail, eyes, two leg frames) in a `[data-co=pet]` element with `data-state` of `walk`, `sit`, `sleep`, `happy` or `still`. Walking is a CSS `transform: translateX` transition with the computed duration (no per frame JavaScript), facing flips with `scaleX(-1)`, legs alternate with a CSS animation while `walk`. A click makes `happy` for 600 ms then returns. With `followCursor` the pet walks toward the last known pointer x while the pointer is inside the window. The pet sits on the bottom edge of the viewport (above any dock), size from `pet.size`, shows its name as a `title` and `aria-label`. It is `pointer-events: auto` only on the pet itself.
* Under `prefers-reduced-motion: reduce` the pet stays at the bottom left in `data-state="still"` with no timers. Timers are cleared when `document.hidden` and restarted on `visibilitychange`. The pet follows `pet.showOn` with `shouldShow`-like logic (`everywhere`, or only on the dashboard). `boot.js` starts or stops it as `settings.pet.enabled` changes.

* [ ] **Step 1: Write failing tests** for `plan` with scripted `random` sequences: a walk stays inside `[minX, maxX]` and is at least 80 px away; the duration for `speed: 2` is half that for `speed: 1`; `sleepy: true` always yields `sleep` when the first draw is high; two calls with the same sequence give the same result.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement `pets.js` and wire it in `boot.js`.**
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add the cat pet`.

### Task 11: Options page and popup

**Files:**
* Modify: `src/options/options.html`, `options.js`, `options.css`, `src/popup/popup.html`, `popup.js`

**Interfaces:**
* Options, new section "Widgets and pet": a switch for `widgets.enabled`; a select for `widgets.grid` (4, 8, 16); a list of current widgets (label, "Show on" text, a "Remove" button that also drops its data after a `confirm`); a "Reset widgets" button (`store.reset("widgets")`); then the pet controls: enabled switch, name text (24 characters), size range 32 to 160, speed range 0.5 to 2, "Follow my mouse" switch, "Show on" select, and a "Reset pet" button (`store.reset("pet")`). All edits go through `store.saveSoon`. Status text goes to the existing `aria-live` region. The options page does not load the widget registry. It lists widgets by their stored `type` with a small label map in `options.js` (`{ clock: "Clock", notes: "Notes", countdown: "Countdown", courseCards: "Courses", todo: "To do" }`, unknown types show their type name).
* Popup: a button "Edit widgets" that finds the active tab with `ext.tabs.query({ active: true, currentWindow: true })` and calls `ext.tabs.sendMessage(tab.id, { type: "widgets:edit" })`, showing "Open your Canvas dashboard first" when the send fails. A switch "Show widgets" bound to `widgets.enabled`.

* [ ] **Step 1: Implement.** Use only `textContent` and `createElement`; every control labelled, keyboard reachable, visible focus.
* [ ] **Step 2: The browser tests in Task 12 cover these pages;** write them first and watch them fail.
* [ ] **Step 3: Commit** `Add widget and pet settings to options and popup`.

### Task 12: Mock Canvas API and integration tests

**Files:**
* Modify: `tests/helpers/server.js`
* Create: `tests/integration/widgets.test.js`, `editMode.test.js`, `notes.test.js`, `courseCards.test.js`, `todo.test.js`, `pet.test.js`, `lazy.test.js`, `tests/fixtures/api/*.json`

**Interfaces:**
* `server.js` serves `/api/v1/courses`, `/api/v1/users/self/colors`, `/api/v1/planner/items` from `tests/fixtures/api/*.json` and a mutable server state set by tests through `POST /__test/state`: `{ coursePages: 1|3 (paginate with Link headers), rateLimitNext: n (the next n API calls answer 403 with body "403 Forbidden (Rate Limit Exceeded)" and header X-Rate-Limit-Remaining 0), loginPage: boolean (API paths answer 200 with an HTML login page), hideGrades: boolean, delayMs }`. It records every API request in a log readable at `GET /__test/log` with the `Accept` header and a concurrency counter (`maxInFlight`). Headers on API answers: `X-Rate-Limit-Remaining: 700.0`, `X-Request-Cost: 0.1`. Fixture content: 6 courses (one with `hide_final_grades: true`, one with a null score, one with two enrollments, one with `friendly_name`, one with `homeroom_course: true`, one `workflow_state: "completed"`), colours for three of them, and 7 planner items covering overdue, today, soon, later, a quiz, a planner note, and one already submitted. Titles and course names include a `<img src=x onerror="window.__pwned=1">` string in one fixture.
* Tests, each listing exact assertions:
  * `widgets.test.js`: with settings `widgets.items` = clock at `x 0.5, y 0.2` on `/` (viewport 1280 by 800) the box exists in the shadow root with left 640 and top 160 (within 1 px); not shown on `/courses/1/grades` unless `showOn: "everywhere"`; `data-co-widgets` is `on`; turning safe mode on removes the host and the attribute live and turning it off restores them; `widgets.enabled: false` means the host never exists and `data-co-widgets` never appears (Review Focus 4); `/courses/1/quizzes/2/take` never has either; `/notcanvas` never has either; a settings object with 1000 items, an unknown type, `x: -5`, and `w: 99999` loads, caps at 30, shows a placeholder for the unknown type and keeps every box on screen; shrinking the viewport to 400 by 300 keeps every box and the dock on screen (Review Focus 5); no `pageerror` events.
  * `editMode.test.js`: clicking `[data-co=edit]` shows the grid and handles; dragging the handle by +104 px and +56 px changes the stored item to `x` and `y` within one grid step of the expected fractions and causes exactly one settings write for the gesture (count `chrome.storage.onChanged` events in the service worker); arrow keys on the focused handle move by `grid` px; Shift plus arrow resizes; `Escape` exits; the add palette adds a `notes` item; the gear form changes the clock to 24 hour live; delete removes the item and its `widgetData` key; the popup's "Edit widgets" button toggles edit mode on an open dashboard tab.
  * `notes.test.js`: typing in the textarea and blurring stores `widgetData[id].text`; reload shows rendered markdown (a heading and a list); text `<script>window.__pwned=1</script>` and a `[x](javascript:alert(1))` link produce no `script` element in the shadow root and no `a` with a `javascript:` href and `window.__pwned` stays undefined; changing `settings` from the service worker while the textarea is focused leaves the typed text and focus intact (Review Focus 3); export contains the note and importing it into a cleared profile restores it.
  * `courseCards.test.js`: shows only the 3 eligible courses sorted, uses the nickname, the custom colour on the colour block (computed `background-color`), `Hidden` for the hidden grade course, `No grade` for the null score, the first student enrollment for the two enrollment course, and links to `/courses/<id>`; with `coursePages: 3` all pages load and the server log shows `maxInFlight` of 1 and an `Accept` header containing `canvas-string-ids`; with `rateLimitNext: 1` the cards still appear and the log shows exactly one retried request; with `loginPage: true` the "Sign in to Canvas" message shows and the log does not grow while idle for 3 seconds; the course name with `<img onerror>` stays text and `window.__pwned` is undefined (Review Focus 2).
  * `todo.test.js`: planner rows are grouped with an "Overdue" group first, show the urgency text badge, hide the already submitted item; ticking a row hides it and survives a reload without any request other than the planner calls; a custom task can be added, ticked and removed; the only API path requested is `/api/v1/planner/items`.
  * `pet.test.js`: with `pet.enabled` true a `[data-co=pet]` exists on `/` and `/courses/1/grades` (`showOn: "everywhere"`); with `showOn: "dashboard"` only on `/`; disabled means absent; after about 8 seconds the pet's transform has changed at least once or the state has changed (not asserted tighter); under emulated `prefers-reduced-motion: reduce` it is `data-state="still"`; clicking sets `happy` then returns; never on the quiz page or in safe mode.
  * `lazy.test.js`: a page where widgets are off sends no `lazy:load` and `data-co-widgets` is absent; a `lazy:load` for the module `"nope"` returns `{ok:false}`; a `lazy:load` message from an extension page (no `sender.tab`) returns `{ok:false}`; the module is injected only once even after two quick `lazy:load` messages (check by counting widget hosts).
* [ ] **Step 1: Write the server changes and fixtures.**
* [ ] **Step 2: Write the tests above (some already exist from Tasks 6 to 11).** Run `npm run test:int` and read each failure.
* [ ] **Step 3: Fix the extension code, not the tests,** unless a test is wrong (then say so in the report). One small commit per fix.
* [ ] **Step 4: Run `npm test` and `npm run test:int` fully; confirm every test passes, including all Phase 1 tests.**
* [ ] **Step 5: Commit** `Add mock Canvas API and widget integration tests`, then push the branch.

### Task 13: Report, probe update and final checks

**Files:**
* Create: `docs/PHASE2_REPORT.md`
* Modify: `README.md`, `docs/phase0/probe.js`, `docs/phase0/probeAll.js` (rebuild by joining `selectors.draft.js` and `probe.js` as before), `docs/PLAN.md` (add a short "Phase 2 done" line only)

* [ ] **Step 1: Run `npm test`, `npm run test:int` and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Extend `probe.js`** with one more peek: `/api/v1/planner/items?per_page=2` printing the keys of the first item and the keys of any nested object under `plannable`, `submissions` and `planner_override` (field names only, never values). Rebuild `probeAll.js`. This lets the author confirm the planner shape on a real Canvas.
* [ ] **Step 3: Write `docs/PHASE2_REPORT.md`:** what was built; how to load it (rebuild and reload the unpacked extension, then open the dashboard, click Easel, "Edit widgets", or use the dock's "Add a starter set"); how to try each widget; the real test counts and the three size numbers (package, core, lazy) against 1 MB, 150 KB and 120 KB; what could break (the unverified planner shape, the overlay z index of 1000 against Canvas modals, floating widgets cover dashboard content so move them to free space, the new dashboard changing tabs without a page load is only noticed by the one second route check, `storage.session` access level on older Chrome); known gaps (no recurring tasks, priority tags, progress rings, drag reorder of course cards, countdown from the next assignment, other pets, custom pet art, grades not yet compared with Canvas's own screen, planner write back); decisions the builder made; next step Phase 3 themes and dark mode. No dashes.
* [ ] **Step 4: Update `README.md`** (three lines on widgets and the pet) and `docs/PLAN.md`.
* [ ] **Step 5: Commit** `Add Phase 2 report and probe update`, push, and stop. Do not start Phase 3.

---

## Self Review (done when writing)

* **Spec coverage:** overlay that needs no Canvas markup, edit mode with drag, resize, keyboard and palette (Tasks 5, 6); data client with pagination, throttling, cache, one at a time (Task 3); course cards from the API with colours, nicknames, grades, hidden grades (Tasks 4, 8); to do with urgency colours and local check off (Tasks 4, 9); clock, notes, countdown (Task 7); one pet that honours reduced motion (Task 10); settings v2 with migration, export and import of widget data (Task 1); lazy loading to protect the core budget (Task 2); options and popup controls (Task 11); quiz and safe mode rules (Tasks 2, 5, 12). Left for later phases by design: recurring tasks, priority tags, progress rings, card drag reorder, calendar feeds, dark mode, other pets.
* **Type consistency:** `WidgetItem`, `Settings v2`, `widgetData`, `CO.api.createClient`, `getClient`, `ApiError.kind`, `CO.wutil.*`, `CO.markdown.parse/toDom`, `CO.widgets.register/get/list/normaliseConfig/shouldShow/dockVisible/data/edit/start`, `CO.pets.plan/start`, `CO.lazy.MODULES/hostOk`, `CO.lazyLoad` and the DOM hook names are each defined once and used with the same spelling later. The `pets.plan` state gains `speed` as noted in Task 10.
* **Proportion:** each task gives signatures, exact values and test assertions, and leaves bodies to the implementer.
