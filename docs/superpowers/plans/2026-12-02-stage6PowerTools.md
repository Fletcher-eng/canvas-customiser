# Stage 6: Power Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** A custom CSS editor with per page toggles, a custom JavaScript editor on top of `chrome.userScripts` (off by default, with a clear setup flow and an error list), profiles (whole setups with one click switching), per course overrides, a typed confirmation master reset, safe mode that also stops custom code, and a copyable health report.

**Architecture:** Custom CSS and profile snapshots live in their own storage keys so settings exports stay clean and shareable. The injector applies custom CSS as a second stylesheet and resolves the effective settings for the current course. User scripts are registered by the service worker only, through pure builders that wrap the author's code with route guards and an error reporter.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests.

**Spec:** `docs/PLAN.md` and feature F in the brief (items 16 to 19). Read `docs/PHASE3A_REPORT.md` to `docs/PHASE5_REPORT.md` first; their reports win over their plans where they differ.

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB (raise in `tools/build.mjs` if needed and say so), package under 1 MB.
* Settings schema moves to version 7 through a real migration. Older settings and exports must still import.
* **Every new feature in this stage must call `CO.integrity.pageState` (Task 0) and do nothing on a suspended page.** The user script wrapper checks the same conditions at run time (route test, and for course pages the presence of a tool launch frame or a frame whose source host contains `quiz`) and returns without running the author's code.
* **Custom code is never part of a normal settings export or of a theme file.** It has its own export and import with a plain warning and a confirm step. Imported custom code is saved **disabled**.
* Custom JavaScript: off by default, behind a master switch with a written confirmation the first time, runs only through `chrome.userScripts` (`USER_SCRIPT` world), never fetched from anywhere, never evaluated by Easel itself (no `eval`, no `new Function`; the build still bans both), and **never runs on quiz taking pages or on suspended tool pages, with no way to turn that on**. Safe mode stops it.
* `userScripts` is requested as an optional permission inside a click. Detect when the API is missing and show clear steps. Scripts are cleared on extension update, so register them again on install, update and startup.
* Custom CSS cannot load anything from the network through Easel (`@import` rules are removed before saving and again before injecting). A `url(` in the author's own CSS is theirs to use, and the editor says it makes the page ask that address.
* No em or en dashes anywhere. Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 3, 6 and 8.

## Review Focus

1. Custom code safety: custom CSS or JS must never run on a quiz taking route (including after in page navigation), never after safe mode is on, never when its master switch is off, and imported code must arrive disabled. A script with a syntax error or an exception must not break Easel or other scripts, and its error must show in the options page. (Tasks 2, 3, 4, 7)
2. Wrong effective settings: a per course override must not leak to other courses or to the dashboard, must disappear on leaving the course (also by in page navigation), must survive deleting the profile it points to (fall back to base), and the first paint on a course page must not flash the base look first when an override exists (use the page storage mirror). (Task 6)
3. Profile data loss: switching with unsaved changes must warn; deleting the active profile; saving over a profile; importing a profile with hostile values (validated like settings); a profile that references widgets, themes or fonts that no longer exist. Profiles never include domains, feed secrets, custom code or a background image. (Task 5)
4. Setup flow dead ends: `userScripts` missing, permission denied, the Chrome 138 "Allow User Scripts" switch off, an older Chrome, Firefox. Each state needs a plain sentence and the next step, never a blank panel. (Task 4)
5. Master reset: must need a typed word, offer a settings export first, clear every Easel key, unregister user scripts and content scripts for custom domains, and leave the extension working like a new install. (Task 7)

## Facts from earlier stages (use them)

* The injector reads `themeCache`, `safeMode`, `settings` in one call, mirrors css into page `localStorage` key `easelBoot`, handles in page navigation with `co:teardown` and `co:resume`, and sets `data-co-state`. `CO.themes.cssFor(settings, selectors, ctx)` builds the stylesheet. Routes come from `CO.selectors.routes` (`quizTake` is `neverTouch`).
* The service worker handles `lazy:load`, `domains:sync`, `safeMode:toggle`, feeds, and registers storage listeners. `CO.lazy.hostOk` decides allowed hosts. The manifest has `host_permissions` for `https://*.instructure.com/*`, `optional_host_permissions` `https://*/*`.
* The options page patterns (section per feature, `aria-live` status, permission requests as the first await in a click), the popup, the Network log and the theme library exist.
* **The `userScripts` API cannot be switched on automatically in the test browser** (it needs the per extension "Allow User Scripts" switch in Chrome 138 and newer, or developer mode before that). Test the pure builders, a fake API object, the unavailable state, and the user interface with the real API absent. Say plainly in the report that real script execution was not verified in a browser.

## File Map

```
src/config/schema.js            (modify) version 7
src/core/customCss.js           validate, strip imports, per page selection
src/core/profiles.js            snapshot, apply, diff, effective settings
src/core/injector.js            (modify) custom sheet, per course effective settings
src/background/userScripts.js   availability, wrap, sync, error store
src/background/serviceWorker.js (modify) messages and listeners
src/options/editors.js          editors UI (CSS and JS)
src/options/*                   (modify) Profiles, Editors, Reset sections
src/popup/*                     (modify) profile switcher, copy report
tests/... docs/PHASE6_REPORT.md
```

## Shared Types

```
Settings v7 adds:
  custom:  { cssEnabled: true, jsEnabled: false }
  profile: { activeId: string | null, courseMap: { [courseId digits]: profileId } }   // courseMap max 60
Storage keys added:
  customCss: [{ id: /^[a-z0-9]{8}$/, name: 1..40, enabled: boolean, pages: string[], css: string (max 30000) }]   // max 20, total max 120000
    pages holds "*" or route ids from CO.selectors.routes (never "quizTake")
  userScriptsData: [{ id, name, enabled, pages: string[], code: string (max 60000) }]   // max 10
  userScriptErrors: [{ id, t: epochMs, message: string (max 300) }]   // newest first, max 30
  profiles: { [profileId /^[a-z0-9]{8}$/]: { name: 1..40, settings: Partial<Settings> } }   // max 12
Profile snapshot content: settings minus schemaVersion, domains, feeds, profile, custom.
Mirror (page localStorage "easelBoot") becomes { v, safe, domains, base: { css }, custom: string, courses: { [courseId]: { css } } } with at most 20 courses.
Availability = { state: "ready" | "noPermission" | "switchOff" | "unsupported", chromeMajor: number | null }
```

---

### Task 0: Fix the Important review findings first

**Why first:** an independent reviewer found real problems in earlier work (`docs/REVIEW_PART1.md`). One breaks the academic integrity rule, so nothing new is built until it is fixed, and the new code in this stage must use the fix.

**Files:** whatever `docs/REVIEW_PART1.md` names. New: `src/core/integrity.js`. Test: new unit and integration tests per fix.

* [ ] **Step 1:** Read the whole "Important" section of `docs/REVIEW_PART1.md` (and skim "Worth fixing"). Fix **every** Important finding, test first (watch the new test fail, fix, watch it pass). The ones already known are:
  * **Quiz and tool pages.** New Quizzes and other LTI tools often start in an iframe with `src="about:blank"` and the quiz host is never visible, and the page address (`/courses/N/assignments/N`) is not a quiz route. Add `CO.integrity.pageState(doc, routeId, selectors): { suspended: boolean, reason: "quizRoute" | "toolFrame" | "quizFrame" | null }` in `src/core/integrity.js` (a core script, pure over a document like object). A page is **suspended** when the route is `neverTouch`, or when the route is `assignment` (or any course page) and the document contains a frame matching a new derived `toolLaunchFrames` element in `src/config/selectors.js` (`iframe#tool_content, iframe[data-lti-launch], iframe.tool_launch, .tool_content_wrapper iframe`), or contains any iframe whose `src` host contains `quiz`. A suspended page is treated exactly like a quiz take route: full teardown (`co:teardown`, stylesheet cleared, widgets, dock, pet, dark remap, tool frame filter, shortcuts, search, custom CSS and custom JS off, `data-co-state="neverTouch"`), and nothing starts on it. The injector re checks on load, on route change, and watches for tool frames being added later on course pages with a `MutationObserver` limited to added `iframe` nodes (disconnected when the page is not a course page). `dark/frames.js` must never filter or style such frames. Update every module that decides "may I run here" to call the one function. Tests: a fixture assignment page with a late inserted `iframe[src="about:blank"].tool_launch` inside `.tool_content_wrapper` suspends everything within 1.5 seconds and removing the frame resumes; a frame with a `quiz` host is never styled; widgets and the pet never appear; custom CSS never applies.
  * **Bind lazy injection to the exact document.** In `src/background/serviceWorker.js` inject with `target: { tabId, documentIds: [sender.documentId] }` and refuse when `sender.documentId` is missing, so a fast navigation to a quiz page can never receive a module meant for the previous page. Test with a fake `scripting`.
  * **Grade maths vs Canvas.** Follow the reviewer's description exactly: weights that add to more than 100 are not scaled down (a weight 100 group at 90 percent plus a weight 10 group at 100 percent gives 100 percent), and drop lowest and drop highest choose the kept set that gives the best group total (scores 0 of 1, 50 of 100 and 100 of 100 with drop lowest 1 give 99 percent, not 75). Implement the best total choice (exhaustive for groups up to 12 assignments, an iterative ratio search above that, always fast for 60 assignments), update every existing grade test that encoded the old behaviour, and keep the mismatch warning in the what if tool. Say in `docs/PHASE6_REPORT.md` that these rules come from the reviewer's knowledge of Canvas and were not checked on a real account.
  * **Removing a feed must not remove school access.** `forget` in `src/options/feedsPanel.js` must only give back a host permission when no other feed uses that host, the host is not in `settings.domains`, and it is not a default Canvas host; the same on a failed first download. Test: a feed on the school's own custom domain is removed and the domain, its scripts and its permission survive.
  * Any other finding marked Important in the report.
* [ ] **Step 2:** Run `npm test` and `npm run test:int`; confirm PASS.
* [ ] **Step 3: Commit** one commit per fix, message `Fix: <short name>`, then push the branch.

### Task 1: Schema version 7, keys and export rules

**Files:** Modify `src/config/schema.js`, `src/core/storage.js`, `src/core/ns.js`. Test: `tests/unit/schema.test.js`, `tests/unit/storage.test.js` (extend).

**Interfaces:** `VERSION = 7` with a real migration; `defaults()` and `validate` for `custom` and `profile` (a `courseMap` key must be digits, a value must match the id pattern, max 60); `CO.KEYS` gains `customCss`, `userScriptsData`, `userScriptErrors`, `profiles`. Settings export now also writes `data.profiles` (validated on import with `CO.profiles.validateAll`, available after Task 5, so for now keep a TODO free stub that accepts only plain objects and caps size) but **never** `customCss`, `userScriptsData`, `userScriptErrors`, `feedSecrets`, `backgroundImage`, `fonts`. Import never writes those keys. `resetAll` and `reset` leave them alone (only the master reset in Task 7 clears them).

* [ ] **Step 1: Write failing tests.** v6 migrates to v7 keeping data; a fake `customCss` and `userScriptsData` in storage never appear in the export text; importing a v6 file works; a settings file with a `data.userScriptsData` key is rejected or ignored without writing it (Review Focus 1); `courseMap` with a key `abc` is dropped with an error.
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add settings version 7 and storage keys for custom code and profiles`.

### Task 2: Custom CSS

**Files:** Create `src/core/customCss.js`, `src/options/editors.js`. Modify `src/core/injector.js`, `src/options/*`. Test: `tests/unit/customCss.test.js`, `tests/integration/customCss.test.js`.

**Interfaces:**
* `CO.customCss.stripImports(css: string): string` removes every `@import` statement (case insensitive, any whitespace, with or without `url(`), and comments are removed first so a hidden `@im/**/port` cannot survive; `CO.customCss.validateList(raw): { ok, errors, value }` (caps from Shared Types, `pages` must be `"*"` or known route ids and never `quizTake`, names cut, imports stripped, ids unique, an `enabled` flag defaults to false for items that fail checks); `CO.customCss.forRoute(list, routeId): string` joins the enabled snippets whose `pages` include `"*"` or the route id, in list order, each preceded by a comment `/* name */` with the name sanitised (letters, digits, spaces only); `CO.customCss.stats(css): { rules: number, hasUrl: boolean }` (a rule count by scanning braces outside strings and comments).
* Injector: reads `customCss` in the same single storage call, keeps a second adopted sheet `customSheet`, sets it from `forRoute(list, routeId)` when `settings.custom.cssEnabled` and not safe mode and not `neverTouch`, updates on route change, clears on `co:teardown`, and keeps the `custom` string in the page mirror.
* Options "Custom CSS" editor: a list of snippets, "New snippet", name box, enable switch, page checkboxes ("Every page" plus one per route with plain names: Dashboard, Course home, Assignment, Grades, Inbox, Calendar), a monospace textarea (Tab inserts two spaces, Escape then Tab moves focus out, announced in a hint), a live count "12 rules" and a warning when `hasUrl`, a note that `@import` is removed, and a master switch `custom.cssEnabled`. "Export custom code" downloads `easelCustomCode.json` containing the CSS list only after a `confirm` explaining it is code; "Import custom code" validates and saves everything **disabled** after a `confirm`.

* [ ] **Step 1: Write failing tests.** Unit: `stripImports` removes `@import url(x);`, `@IMPORT "y";`, `@im/**/port "z";` but keeps `@media` and `@font-face`; `validateList` rejects `quizTake` pages, caps size, forces imported items disabled when asked; `forRoute` returns only matching enabled snippets and sanitises the name comment; `stats` counts rules and sees `url(`. Integration: a snippet `body{outline:3px solid red}` for the dashboard only applies on `/` and not on `/courses/1/grades` (compare computed `outline-width`); toggling off removes it live; the master switch and safe mode remove it; `pushState` into a quiz take path removes it and back restores it; an `@import` in a saved snippet is never applied (inject a poisoned stored value directly and assert no request to the mock server's `/imported.css`); export contains the CSS and a normal settings export does not; importing a file arrives disabled (Review Focus 1).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add custom CSS with per page toggles`.

### Task 3: User scripts engine (service worker)

**Files:** Create `src/background/userScripts.js`. Modify `src/background/serviceWorker.js`, `src/manifest.json` (add `"optional_permissions": ["userScripts"]`), `src/core/ns.js` (if needed). Test: `tests/unit/userScripts.test.js`.

**Interfaces:**
* `CO.userScripts.availability(ext, userAgent: string): Promise<Availability>`: `unsupported` when `ext.userScripts` is undefined and the Chrome major version is below 120 or the browser is not Chromium; `noPermission` when `ext.permissions.contains({permissions:["userScripts"]})` is false; `switchOff` when the permission is granted but `ext.userScripts` is undefined or `getScripts()` throws; else `ready`. Takes `userAgent` so tests can pass strings.
* `CO.userScripts.wrap(script: {id, pages}, quizPattern: string, pageRegexes: string[] | null): string` returns the code string described below. `pageRegexes` is a list of regex sources built by `CO.userScripts.pagesToRegex(pages, routes)` from route `test` strings (null for every page).
  The wrapper is an IIFE that: reads `location.pathname`; returns at once when it matches the `quizTake` route test string from `CO.selectors.routes` (embedded with `JSON.stringify`); returns when `pageRegexes` is not null and none match; then runs the author's code inside `try { ... } catch (e) { report(e) }`, where `report` sends `{type: "userScript:error", id, message}` (message cut to 300 characters) through `chrome.runtime.sendMessage` inside its own try. Data is embedded only with `JSON.stringify`; the author's code is inserted verbatim after a newline so a trailing comment cannot swallow the closing code. Add a line comment at the top `// Easel custom script: <name without newlines>`.
* `CO.userScripts.sync(ext, deps): Promise<{ registered: number, removed: number, state: string }>`: reads `settings` (`custom.jsEnabled`), `safeMode`, `userScriptsData`, availability; when not `ready`, the master switch is off, or safe mode is on, unregisters every script whose id starts with `coUser:` and returns; otherwise calls `ext.userScripts.configureWorld({ messaging: true })` once and registers each enabled script as `{ id: "coUser:" + id, matches: [default host patterns plus https://<domain>/* for each allowed custom domain], excludeMatches: ["https://*/courses/*/quizzes/*/take*", "http://*/courses/*/quizzes/*/take*"], js: [{ code: wrapped }], runAt: "document_idle", world: "USER_SCRIPT" }`, replacing existing ids (diff with `getScripts`). 
* Service worker: calls `sync` on install, startup, **update** (the reason is `"update"`, because scripts are cleared then), when `userScriptsData`, `settings` or `safeMode` change, and on `permissions.onAdded` and `onRemoved`. New messages (from this extension only): `{type: "userScript:error", id, message}` (from the user script world; verify `sender.id` is ours and the message fields are strings; store in `userScriptErrors`, newest first, max 30, the message cut to 300) and `{type: "userScripts:status"}` replying with the availability and counts.

* [ ] **Step 1: Write failing tests** with a fake `ext`: availability table over fake combinations and UA strings (`Chrome/119`, `Chrome/121`, `Chrome/140`, `Firefox/130`); `wrap` output evaluated in Node `vm` with fake `location` and `chrome`: returns early on a quiz path (a marker the author code would set stays unset), runs on `/`, honours a pages list, a throwing script calls the reporter once with a cut message, a script ending in a `// comment` still closes properly, a `name` with a newline cannot inject code (assert no extra line outside the header comment), hostile ids are embedded as JSON strings; `sync` with a fake `userScripts` registers enabled scripts only, never when safe mode or the master switch is off, unregisters ids that were removed, calls `configureWorld` once, and registers again after a simulated update clears everything (Review Focus 1, 4).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add the user scripts engine`, then push the branch.

### Task 4: Custom JavaScript editor and setup flow

**Files:** Modify `src/options/editors.js`, `src/options/*`. Test: `tests/integration/customJs.test.js`.

**Interfaces:** Options "Custom JavaScript" section. At the top a red bordered warning in plain words: custom code can read everything on the page including grades and messages; only use code you wrote or fully trust; it never runs on quiz pages. Status panel from `userScripts:status` with one of four states and the next step in plain words: `unsupported` ("This browser cannot run custom scripts."); `noPermission` (a button "Allow custom scripts" whose click handler calls `ext.permissions.request({permissions:["userScripts"]})` as its first await); `switchOff` (steps: open the extensions page for Easel, turn on "Allow User Scripts", come back and press "Check again", with a copyable text of the extension page address and the sentence that older Chrome versions need Developer mode); `ready`. A master switch `custom.jsEnabled` that, the first time it is turned on, shows a `confirm` with the warning text. Editor list like the CSS one (name, enable, page checkboxes, monospace textarea with the same Tab handling, "Save"), plus a "Last errors" list from `userScriptErrors` (time, script name, message, via `textContent`) with "Clear errors". "Export custom code" and "Import custom code" extend the Task 2 pair to include scripts (disabled on import).

* [ ] **Step 1: Write failing integration tests** (the real API is absent in the test browser): the status panel shows `switchOff` or `noPermission` text with the next step and never a blank panel; with a stubbed `userScripts:status` reply for each of the four states the right text shows; turning the master switch on shows the confirm and stays off when dismissed; saving a script stores it in `userScriptsData` and not in settings, and a normal settings export does not contain it; an injected `userScriptErrors` entry with `<img onerror>` is plain text; export then import of custom code lands disabled (Review Focus 1, 4).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add the custom JavaScript editor and setup flow`.

### Task 5: Profiles

**Files:** Create `src/core/profiles.js`. Modify `src/options/*`, `src/popup/*`, `src/core/storage.js`. Test: `tests/unit/profiles.test.js`, `tests/integration/profiles.test.js`.

**Interfaces:**
* `CO.profiles.snapshot(settings): Partial<Settings>` (the content rule from Shared Types), `CO.profiles.apply(settings, snapshot): Settings` (validates the snapshot with `CO.schema.validate` over defaults merged with it, then copies only the snapshot sections over the current settings, keeping `domains`, `feeds`, `profile`, `custom`, `schemaVersion`), `CO.profiles.diff(settings, snapshot): string[]` (names of top level sections that differ), `CO.profiles.validateAll(raw): { ok, errors, value }` (max 12, names cut, each snapshot validated, hostile keys skipped), `CO.profiles.createStore(area, getSettings, saveSettings)` returning `{ list(), save(name), update(id), rename(id, name), duplicate(id), remove(id), switchTo(id, { force }) }`. `switchTo` returns `{ ok: false, dirty: string[] }` when `diff(current, active snapshot)` is not empty and `force` is not true; a switch writes the new settings through the existing store and sets `profile.activeId`; `remove` of the active profile sets `activeId` to null and any `courseMap` entries pointing at it are removed.
* Options "Profiles" section: list with name, "Active" badge, "Modified" badge when the current setup differs from its snapshot, buttons "Switch", "Save current setup as a new profile", "Update from current setup", "Rename", "Duplicate", "Delete" (`confirm`). Switching with unsaved changes asks first with the changed section names. Popup: a select "Profile" for one click switching (with the same unsaved changes confirm).

* [ ] **Step 1: Write failing tests.** Unit: a snapshot never contains domains, feeds, profile or custom; `apply` of a snapshot with `appearance.preset: "evil"` falls back with the rest applied and domains untouched; `diff` names `theme` after a colour change; `switchTo` with dirty state refuses unless forced; removing the active profile clears `activeId` and cleans `courseMap`; 13th profile refused; `validateAll` skips `__proto__`. Integration: saving two profiles (light and dark) and switching between them repaints an open tab live; the Modified badge appears after a colour edit; the popup switch works; an export contains `data.profiles` and importing it restores them (Review Focus 3).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add profiles`.

### Task 6: Per course overrides

**Files:** Modify `src/core/profiles.js`, `src/core/injector.js`, `src/options/*`. Test: `tests/unit/profiles.test.js` (extend), `tests/integration/courseOverride.test.js`.

**Interfaces:** `CO.profiles.effective(settings, profilesData, courseId: string | null): Settings` returns the settings with the snapshot of `profile.courseMap[courseId]` applied when that profile exists, else the settings unchanged. The injector computes `courseId` with `CO.search.sources.courseIdFromPath` if loaded or its own digits only parser, builds css from the effective settings for course routes, keeps the page mirror `courses[courseId].css`, re evaluates on route change (also by in page navigation) and applies the right css before the first frame when a mirrored course entry exists. Options "Per course" section: a table of courses (from the cached `CO.api.courses()`; when unavailable, a number box for a course id) with a select of profiles ("Use main look"), saved to `profile.courseMap`.

* [ ] **Step 1: Write failing tests.** Unit: `effective` for an unmapped course, for a mapped course, for a mapped course whose profile was deleted (falls back), and with a null course id. Integration: with a dark profile mapped to course 5, `/courses/5/` is dark and `/courses/6/` and `/` are light; `pushState` from `/courses/6/` to `/courses/5/` switches to dark and back; deleting the profile removes the override; reload on `/courses/5/` has `adoptedStyleSheets.length >= 1` at the first frame and the first frame colour is already dark (read from the mirror) (Review Focus 2).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add per course overrides`, then push the branch.

### Task 7: Master reset, safe mode for custom code, health report

**Files:** Modify `src/options/*`, `src/popup/*`, `src/background/serviceWorker.js`, `src/core/storage.js`. Test: `tests/integration/reset.test.js`.

**Interfaces:**
* `store.masterReset(): Promise<void>` removes every Easel key (`settings`, `backups`, `themeCache`, `safeMode`, `health`, `widgetData`, `themeLibrary`, `backgroundImage`, `fonts`, `networkLog`, `feedSecrets`, `feedEvents`, `gradeHistory`, `customCss`, `userScriptsData`, `userScriptErrors`, `profiles`), clears the page mirror (a message to open tabs through the storage change is enough), writes fresh default settings, and the service worker then unregisters custom domain scripts and user scripts (`domains:sync` and `userScripts` sync) and removes the optional host permissions it had granted.
* Options "Reset" section: "Reset all settings" (existing), and "Master reset" which needs the author to type `RESET`, first offers "Download a backup now" (the normal settings export), and then runs `masterReset`; status in the `aria-live` region.
* Safe mode now also stops custom CSS and user scripts (Task 2 and Task 3 already read `safeMode`; add an explicit test).
* Health report: the popup gets "Copy health report" which copies plain text: extension version, browser version from the user agent, route id, layout id, one line per feature with its state and missing element keys, the safe mode state. It contains no URL, no hostname, no course name.

* [ ] **Step 1: Write failing integration tests.** Master reset with a populated profile (settings, notes, theme library, feed secret, custom CSS, a stubbed user script, a registered custom domain) leaves none of the keys except fresh settings, unregisters the domain script, and the page returns to its default look; it does nothing until `RESET` is typed exactly (case sensitive); the backup button downloads JSON; safe mode removes custom CSS and the user script registration (fake API) and turning it off restores them; the health report text has the version and feature lines and contains no `127.0.0.1` and no course names (Review Focus 5).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.**
* [ ] **Step 4: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 5: Commit** `Add master reset, safe mode for custom code and the health report`.

### Task 8: Report and final checks

**Files:** Create `docs/PHASE6_REPORT.md`. Modify `README.md` (one line).

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice and `npm run build`; keep the real outputs.**
* [ ] **Step 2: Write `docs/PHASE6_REPORT.md`:** what was built and how to use each tool; the exact steps to enable `userScripts` in Chrome 138 and newer and in older versions; real test counts and the three size numbers; what could break (real user script execution was **not** verified in a browser, syntax errors in custom scripts only show in the page console, custom CSS `url(` makes the page request that address, per course overrides cost a second stylesheet build on course pages); known gaps; decisions the builder made; the exact commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 6 report`, push, and stop. Do not start the next stage.

---

## Self Review (done when writing)

* **Spec coverage:** custom CSS editor with per page toggles (Task 2), custom JavaScript through `chrome.userScripts` with detection, instructions, off switch, error display, quiz exclusion and re registration on update (Tasks 3, 4), profiles with one click switching (Task 5), per course overrides (Task 6), master reset and safe mode (Task 7); the selector health check already exists and gains a copyable report (Task 7). Firefox treatment of `userScripts` is Stage 7.
* **Type consistency:** `CO.customCss.stripImports/validateList/forRoute/stats`, `CO.userScripts.availability/wrap/pagesToRegex/sync`, `CO.profiles.snapshot/apply/diff/validateAll/createStore/effective`, `store.masterReset`, the storage keys and message names are each defined once and spelled the same later.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
