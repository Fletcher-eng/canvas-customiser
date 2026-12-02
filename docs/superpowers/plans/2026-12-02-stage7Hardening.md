# Stage 7: Hardening and Release Prep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Turn the finished feature set into something that can go to a store: fix what the independent review found, make every control reachable and readable (accessibility pass), produce a Firefox build, write the privacy policy, permission justifications, store listing text, README and a manual test checklist for the author's real Canvas, audit sizes and code safety, and finish with a whole product tour test.

**Architecture:** No new features. Small tools (`tools/build.mjs --firefox`, `tools/audit.mjs`), documents, accessibility and security tests, and fixes to existing code.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests. Firefox is **not installed** in this container, so the Firefox build can only be checked statically; say so honestly.

**Spec:** `docs/PLAN.md` (Phase 7 in the brief). Read every `docs/PHASE*_REPORT.md` first, then `docs/FINAL_REVIEW.md` (written by an independent reviewer before this stage starts).

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB, package under 1 MB. If a limit has been raised in an earlier stage, keep it and report the real numbers.
* No new features, no new permissions, no new network calls. Fixing, documenting, measuring, packaging.
* All store texts and the privacy policy are plain, short, honest and match what the code really does. If the code and a sentence disagree, fix the sentence or the code, and say which.
* No em or en dashes anywhere (including every document). Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 2, 5 and 8.

## Review Focus

1. A fix that breaks something else: every review fix needs a test that failed before and passes after, and the whole suite must stay green. (Task 1)
2. A sentence in the privacy policy or store text that overclaims ("no data leaves your device" while fonts and feeds make requests the author chose; "works on all Canvas sites" when only some hosts are covered; "tested in Firefox" when it was not). (Task 4)
3. Accessibility regressions in dark mode, high contrast themes and widgets inside shadow roots: names, roles, focus order, focus visibility and contrast of Easel's own interface in light and dark. (Task 3)
4. A Firefox manifest key that breaks loading (a Chrome only key left in, a missing id, `service_worker` alone, `userScripts` as a required permission). (Task 5)
5. A budget or safety scan that passes only because it scans the wrong folder (scan `src`, not `dist`, and confirm the scan fails on a planted bad file). (Task 6)

## Facts from earlier stages (use them)

* Reports for each stage list what is unverified on real Canvas (derived selectors, layout CSS guesses, planner and assignment shapes, user script execution, the new dashboard's own widgets). Do not hide these; the checklist in Task 4 turns each one into a step the author can do.
* The manifest declares both `background.service_worker` and `background.scripts`, optional host permissions `https://*/*`, an optional `userScripts` permission, `host_permissions` for `https://*.instructure.com/*`, content scripts on `https://*.instructure.com/*`, and a quiz exclusion pattern.
* The working name is Easel. Instructure owns the name Canvas; store text says "for Canvas LMS" and "not affiliated with Instructure".
* Test helpers, the mock server and the harness are in `tests/helpers`.

## File Map

```
docs/FINAL_REVIEW.md            (input, written before this stage)
docs/PRIVACY.md  docs/PERMISSIONS.md  docs/STORE_LISTING.md  docs/TEST_CHECKLIST.md
docs/MVP_REPORT.md              final summary for the author
README.md                       full rewrite
tools/build.mjs                 (modify) --firefox
tools/audit.mjs                 size table and rule scans
tests/helpers/a11y.js           small accessibility checker (no libraries)
tests/integration/a11y.test.js tour.test.js
tests/unit/audit.test.js
```

---

### Task 1: Fix the review findings

**Files:** whatever the findings name. Test: new tests per fix.

* [ ] **Step 1:** Read `docs/FINAL_REVIEW.md`. For every finding marked important or confirmed, write a test that fails (watch it fail), fix the code, watch it pass. For each finding you do not fix, write one line in the report with the reason (for example "needs real Canvas to check").
* [ ] **Step 2:** Run `npm test` and `npm run test:int` twice; confirm all PASS.
* [ ] **Step 3: Commit** one commit per fix, message `Fix: <short name>`.

### Task 2: Cross feature safety checks

**Files:** Create `tests/integration/safety.test.js`.

* [ ] **Step 1: Write the tests** (they should pass if earlier work was right; if one fails, fix the code): on a quiz take path nothing of Easel exists (no stylesheet, no host elements, no `data-co-*` attributes, no `lazy:load` message sent, no custom CSS, no user script registration for that match, no shortcut action) even when every feature is switched on; navigating into the path by `pushState` removes everything and navigating out restores it; safe mode removes every visible trace and every observer (count adopted sheets, `[data-co-s]` tags, host elements) and turning it off restores them; `widgets.enabled false`, `appearance.mode off` and every layout flag off leave computed styles on the dashboard fixture equal to the unmodified page; an extension reload while a tab is open (call `chrome.runtime.reload()` in the service worker) produces no uncaught page errors; no console error mentions an undefined property from a missing module.
* [ ] **Step 2: Run `npm run test:int`; fix the code (not the tests) until PASS.**
* [ ] **Step 3: Commit** `Add cross feature safety tests`, then push the branch.

### Task 3: Accessibility pass

**Files:** Create `tests/helpers/a11y.js`, `tests/integration/a11y.test.js`. Modify any UI file the checks flag.

**Interfaces:** `a11y.audit(page, { roots }): Promise<{ problems: string[] }>` runs in the page and checks, for the given roots (open shadow roots included): every `button`, `a[href]`, `input`, `select`, `textarea` and `[role=button]` has an accessible name (text, `aria-label`, `aria-labelledby` or an associated `label`); every input has a label; images have `alt` (or are `aria-hidden`); `role`s used are in a short allowed list; `tabindex` is never above 0; every element with `onclick` style behaviour is a button or link (check `div` and `span` with click listeners is not possible, so check by the allowed roles list and by a keyboard walk); a **keyboard walk** presses `Tab` up to 200 times and verifies that every interactive element in the roots receives focus at least once, focus is visible (computed `outline` or box shadow not none, or a `:focus-visible` rule exists), and focus never gets stuck on one element for 3 presses; a touch target check that interactive elements are at least 24 by 24 CSS pixels; a heading order check on options (no skipped levels); `html[lang]` exists on every extension page; a contrast check using `CO.colour.contrast` on computed text and background colours of visible text nodes (ignoring transparent backgrounds by walking up) requiring 4.5 (3 for large text).

* [ ] **Step 1: Write the tests.** Run the audit on the popup, every options section (open each in turn), the widgets overlay (dock, edit mode, palette, gear form, each widget type with mock data), the search dialog, the focus mode exit button, back to top, in light and in each dark preset and in the High contrast stock theme. Include a case that the audit fails on a deliberately bad fixture (a button with no name) to prove it works (Review Focus 5 applies here too).
* [ ] **Step 2: Run, read the problems, fix the UI code** (names, labels, focus styles, sizes, contrast) until the audit is clean. Add `lang`, fix heading levels, make `Escape` and focus return consistent in dialogs.
* [ ] **Step 3: Run `npm test` and `npm run test:int`; confirm PASS.**
* [ ] **Step 4: Commit** `Add accessibility checks and fixes`.

### Task 4: Documents

**Files:** Create `docs/PRIVACY.md`, `docs/PERMISSIONS.md`, `docs/STORE_LISTING.md`, `docs/TEST_CHECKLIST.md`. Rewrite `README.md`.

* [ ] **Step 1: `docs/PRIVACY.md`:** a short plain policy (under 400 words): what is stored (settings, notes, themes, optional grade history, feed links, background image, downloaded fonts) all on the device in the browser's extension storage; what is read (Canvas pages and the author's own Canvas data through the page's existing login, read only); what leaves the device (nothing by default; only requests the author switches on: Google font files when they pick a Google font, calendar feed downloads from the link they paste; each is listed in the Network log); no accounts, no analytics, no tracking, no ads, no remote code; how to delete everything (Master reset, removing the extension); browser sync is off unless the browser itself syncs extension storage; contact line left as a clearly marked placeholder for the author. No overclaiming (Review Focus 2).
* [ ] **Step 2: `docs/PERMISSIONS.md`:** each permission and host pattern with a plain justification written for the Chrome Web Store form (`storage`, `scripting`, `host_permissions` for `*.instructure.com`, `optional_host_permissions` `https://*/*` and exactly when it is used, optional `userScripts`, content scripts, `commands`), and the list of permissions deliberately not requested.
* [ ] **Step 3: `docs/STORE_LISTING.md`:** the single purpose statement; name options (Easel as working name, plus the two alternatives from the plan) with the trademark note; a short description under 132 characters; a long description (features grouped, honest limits, "not affiliated with Instructure"); a privacy practices answer sheet (what to tick and why); a list of screenshots the author needs to take (6 suggestions, with what each should show and a reminder to hide names and grades); keywords; category; support and source links as placeholders.
* [ ] **Step 4: `docs/TEST_CHECKLIST.md`:** the author's manual checklist for the real Canvas, grouped by feature, one line each with the expected result and a column to tick, in this order: install and load, dashboard widgets (add starter set, edit mode, each widget), dark mode (preset, schedule), themes (stock, import, gradient, background, font), grades (GPA, what if, compare with Canvas), calendar feed (Google Classroom link), layout (minimal nav, focus mode, compact, privacy blur), search and shortcuts, custom CSS, custom JavaScript (including the Allow User Scripts steps), profiles and per course, master reset, safe mode, and a final "what looked wrong" free text section. Every item listed under "unverified on real Canvas" in the stage reports becomes a specific check here (derived selectors, layout rules, planner shape, assignment groups shape, privacy blur targets, the dark mode runtime pass on React areas, no flash on reload).
* [ ] **Step 5: `README.md`:** what it is, a features list, install steps for Chrome and other Chromium browsers (build or release zip, Developer mode, Load unpacked), a Firefox note (build output and what is untested), how to run tests, project layout, the privacy summary with a link to `docs/PRIVACY.md`, licence (MIT, already in `LICENSE`), the "not affiliated with Instructure" line. Under 250 lines.
* [ ] **Step 6: Re read every claim against the code** (search the source for each feature and permission claimed). Fix wrong sentences.
* [ ] **Step 7: Commit** `Add privacy policy, permission justifications, store listing, checklist and README`.

### Task 5: Firefox build

**Files:** Modify `tools/build.mjs`. Test: `tests/unit/build.test.js` (extend).

**Interfaces:** `node tools/build.mjs --firefox` writes `dist/firefox` from `src` with these manifest changes: remove `minimum_chrome_version`; add `browser_specific_settings: { gecko: { id: "easel@users.noreply.github.com", strict_min_version: "128.0", data_collection_permissions: { required: ["none"] } } }`; keep both `background` keys (Firefox 121 and later starts the page from `scripts` even when `service_worker` is present); keep `host_permissions` and content scripts (Firefox asks the author to grant them); keep `optional_permissions: ["userScripts"]` as optional only; keep `optional_host_permissions`; drop nothing else. The build prints a clear list of what is checked statically and ends with the line `Firefox build not run in a browser here`. Add a `--zip` option that writes `dist/easelChrome.zip` and `dist/easelFirefox.zip` using a small zip writer built on `node:zlib` (no libraries) so releases can be produced without any other tool.

* [ ] **Step 1: Write failing tests.** The firefox manifest has no `minimum_chrome_version`, has the gecko id, `strict_min_version` and `data_collection_permissions`, keeps both background keys, lists `userScripts` only under `optional_permissions`, every referenced file exists, and parsing the zip with a small reader (also `node:zlib`) lists `manifest.json` at the root; the Chrome build is unchanged byte for byte by the new option (Review Focus 4).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Also scan `src` for APIs Firefox lacks and make each one guarded or optional: `storage.session.setAccessLevel`, `userScripts.configureWorld`, `scripting.registerContentScripts` option `persistAcrossSessions`, `window.navigation`, `CSS :has`, `adoptedStyleSheets` from a content script; record each in a table in `docs/FIREFOX.md` with "guarded" or "not guarded, reason".
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add Firefox build and zip packaging`, then push the branch.

### Task 6: Size and safety audit

**Files:** Create `tools/audit.mjs`. Test: `tests/unit/audit.test.js`. Modify `tools/build.mjs` to call it.

**Interfaces:** `node tools/audit.mjs` prints a table of every file under `src` with its size, grouped as core, lazy module (by `MODULES`), pages (popup and options), icons and config, the three totals against their limits, and the ten largest files. It also scans `src` for: `fetch(` outside `api/canvasApi.js`, `background/feeds.js`, `options/fontsFetch.js`; `eval(`, `new Function`, `document.write`; assignments to `innerHTML` or `outerHTML` that are not constant strings; `http://` URLs other than inside comments and the test host list; any `chrome.` use outside `core/ns.js` (everything else must use `CO.ext`); any em or en dash; any file name containing a hyphen. It exits 1 on a finding.

* [ ] **Step 1: Write failing tests** that run the audit on `src` (expect 0 findings) and on a temp copy with one planted violation per rule (each must exit 1 with the rule named), proving the scan really looks (Review Focus 5).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Fix any real findings the audit turns up in `src`.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add the size and safety audit`.

### Task 7: The product tour test

**Files:** Create `tests/integration/tour.test.js`.

* [ ] **Step 1: Write one long test** that starts a fresh profile and walks the product as a person would: load the dashboard, add the starter widget set, edit and move one, set a Google font through the mock, apply a stock theme, turn on dark mode with a schedule, enable a gradient and a background image, add a feed (mock) and see the agenda, open the GPA and what if widgets with the mock courses, use the search shortcut, turn on focus mode and privacy mode, add a custom CSS snippet, save a profile, switch profiles, map a course override, use the master reset, and finally confirm the page matches an untouched page. After every step assert there is no `pageerror` and no console message of type `error`. Record timings of the dashboard load with everything on and assert the added main thread work stays under a loose limit (for example the `load` event no more than 1.5 seconds slower than with the extension disabled in the same container).
* [ ] **Step 2: Run `npm run test:int` twice; fix the code (not the test) for real bugs; if a step is flaky find the cause.**
* [ ] **Step 3: Commit** `Add the whole product tour test`.

### Task 8: The final report

**Files:** Create `docs/MVP_REPORT.md`. Modify `README.md` if numbers changed.

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice, `node tools/audit.mjs`, `npm run build`, `node tools/build.mjs --firefox --zip`; keep the real outputs.**
* [ ] **Step 2: Write `docs/MVP_REPORT.md`** for a 15 year old author who will now test everything on their real Canvas: what the extension does today, feature by feature in one line each; how to get the build onto their computer (the release zips from the build, and how to load them in Chrome and another Chromium browser, and Firefox with the warning that it was not run in Firefox here); the real test counts and size numbers; the **ordered list of things to look at first on real Canvas** (the riskiest guesses, with what a failure looks like and what to send back, for example a screenshot or the probe); everything known to be unverified; everything intentionally left out; what to do first when something looks broken (safe mode, `?easel_safe=1`, Alt+Shift+S); next steps toward a store release. No dashes.
* [ ] **Step 3: Commit** `Add the final MVP report`, push, and stop.

---

## Self Review (done when writing)

* **Spec coverage (Phase 7 in the brief):** test checklist (Task 4), size audit (Task 6), accessibility pass (Task 3), Firefox build (Task 5), store listing text, privacy policy and permission justifications (Task 4), README and MIT licence (Task 4, licence already present), plus fixing the independent review (Task 1), cross feature safety (Task 2) and a whole product tour (Task 7).
* **Type consistency:** tool names, flags and file names (`--firefox`, `--zip`, `tools/audit.mjs`, `a11y.audit`) are each defined once and spelled the same later.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
