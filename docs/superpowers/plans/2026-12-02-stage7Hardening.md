# Stage 7B: Fixes, Accessibility, Tour and Final Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Fix what the independent reviews found and what the stage reports list as known weak spots, prove cross feature safety, make every control reachable and readable, check the documents against the final code, walk the whole product in one test, and write the final report for the author.

**Architecture:** No new features. Small tools (`tools/build.mjs --firefox`, `tools/audit.mjs`), documents, accessibility and security tests, and fixes to existing code.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests. Firefox is **not installed** in this container, so the Firefox build can only be checked statically; say so honestly.

**Spec:** `docs/PLAN.md` (Phase 7 in the brief). Read every `docs/PHASE*_REPORT.md` first, then `docs/REVIEW_PART1.md`, `docs/REVIEW_PART2.md` and `docs/REVIEW_PART3.md` (independent reviews of everything built), `docs/STAGE7A_REPORT.md` (documents and tools) and `docs/A11Y_FINDINGS.md` plus the audit in `tests/integration/a11y.test.js` (an accessibility audit already written, with a `KNOWN_PROBLEMS` list). All of these are already merged into this branch.

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB, package under 1 MB. If a limit has been raised in an earlier stage, keep it and report the real numbers.
* No new features, no new permissions, no new network calls. Fixing, documenting, measuring, packaging.
* All store texts and the privacy policy are plain, short, honest and match what the code really does. If the code and a sentence disagree, fix the sentence or the code, and say which.
* No em or en dashes anywhere (including every document). Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Branch `claude/upbeat-fermat-3rie3e`. Push after Tasks 2, 5 and 8.

## Review Focus

1. A fix that breaks something else: every review fix needs a test that failed before and passes after, and the whole suite must stay green. (Task 1)
2. Accessibility regressions in dark mode, high contrast themes and widgets inside shadow roots: names, roles, focus order, focus visibility and contrast of Easel's own interface in light and dark. (Task 3)
3. A document that overclaims or describes a feature that is not there (read each claim against the code). (Task 4)

## Facts from earlier stages (use them)

* Reports for each stage list what is unverified on real Canvas (derived selectors, layout CSS guesses, planner and assignment shapes, user script execution, the new dashboard's own widgets). Do not hide these; the checklist in Task 4 turns each one into a step the author can do.
* The manifest declares both `background.service_worker` and `background.scripts`, optional host permissions `https://*/*`, an optional `userScripts` permission, `host_permissions` for `https://*.instructure.com/*`, content scripts on `https://*.instructure.com/*`, and a quiz exclusion pattern.
* The working name is Easel. Instructure owns the name Canvas; store text says "for Canvas LMS" and "not affiliated with Instructure".
* Test helpers, the mock server and the harness are in `tests/helpers`.

## File Map

```
docs/REVIEW_PART1.md  docs/REVIEW_PART2.md  docs/STAGE7A_REPORT.md   (inputs)
docs/MVP_REPORT.md              final summary for the author
tests/helpers/a11y.js
tests/integration/safety.test.js a11y.test.js tour.test.js
```

---

### Task 1: Fix the review findings and the known weak spots

**Files:** whatever the findings name. Test: new tests per fix.

* [ ] **Step 1:** Read `docs/REVIEW_PART1.md` and `docs/REVIEW_PART2.md`. For every finding marked important or confirmed, write a test that fails (watch it fail), fix the code, watch it pass. For each finding you do not fix, write one line in the report with the reason (for example "needs real Canvas to check").
* [ ] **Step 2:** Also fix these known weak spots from the stage reports, each with a failing test first:
  * **Dropped scores:** `CO.grades.calcCourse` drops the lowest scores one by one, but Canvas chooses the drops that give the student the best total. Implement the best total choice (try dropping each allowed combination for the group sizes involved, or the equivalent greedy that Canvas uses for equal weighting by points; keep it fast for groups up to 60 assignments) and keep the mismatch warning in the what if tool.
  * **Calendar feed redirects:** a feed request with `redirect: "manual"` returns an opaque response, so every redirect is refused even to the same host. Use `redirect: "follow"` with `credentials: "omit"` instead, then after the response compare `new URL(response.url).host` with the host the author granted: refuse and store nothing when it differs, accept when it is the same host. Hosts without permission already fail because of browser rules, so say so in a comment. Add tests with the mock server (same host redirect works, other host redirect is refused, no secret in any message).
  * **The audit tool misses real violations** (`REVIEW_PART2.md` I2): it passed on 15 planted violations (`Function(...)`, indirect eval, `innerHTML +=`, `el["innerHTML"] =`, `sendBeacon`, `XMLHttpRequest`, `WebSocket`, `srcdoc`, `setHTMLUnsafe`, dynamic `import()`, and a `.cjs` file was not scanned). Make `tools/audit.mjs` catch every one with a test per rule on a planted temp copy, scan `.js`, `.mjs` and `.cjs`, and keep it free of false positives on `src`.
  * **`tools/build.mjs --out` deletes its target** (I3): pointing it at `src` deleted the source. Refuse any `--out` that is not inside this repo's `dist/` folder or the system temp folder, refuse paths that contain `src`, the repo root or a parent of the repo, and only delete a folder that holds a marker file the build wrote earlier (`.easelBuild`). Test each refusal.
  * **Privacy mode state** (I4): the popup shows privacy as on while safe mode or the master switch makes it do nothing. Show the real state ("Privacy mode is on but paused by safe mode") and test it.
  * **Firefox lazy loading** (W1): `lazy.js` refuses to load a module when `sender.documentId` is missing, but Firefox probably does not send it. When it is missing, fall back to `frameIds: [0]` and have every lazy module's start code re check the integrity gate for the page it actually runs in; fix `docs/FIREFOX.md` to match.
  * **Shortcut keys** (W2, W3): key matching must use the typed character first and the physical key only when the typed one is not a letter or digit (Dvorak, AZERTY, QWERTZ must not trigger two shortcuts); refuse reserved combos (Ctrl or Cmd plus C, V, X, A, Z, Y, W, T, N, R, F5, Alt plus F4, and the safe mode command key) with a clear message.
  * **Search terms** (W4): do not keep typed search words in `storage.session`; keep them in memory only.
  * **Grades blur** (W5, unconfirmed): add a grades page total and score cells to the privacy targets as derived guesses and say so in the checklist.
  * Any item listed under "Open problems" in `docs/PHASE3A_REPORT.md`, `docs/PHASE3B_REPORT.md`, `docs/PHASE4_REPORT.md`, `docs/PHASE5_REPORT.md` and `docs/PHASE6_REPORT.md` that can be fixed without a real Canvas.
* [ ] **Step 3:** Run `npm test` and `npm run test:int` twice; confirm all PASS.
* [ ] **Step 4: Commit** one commit per fix, message `Fix: <short name>`.

### Task 2: Cross feature safety checks

**Files:** Create `tests/integration/safety.test.js`.

* [ ] **Step 1: Write the tests** (they should pass if earlier work was right; if one fails, fix the code): on a quiz take path nothing of Easel exists (no stylesheet, no host elements, no `data-co-*` attributes, no `lazy:load` message sent, no custom CSS, no user script registration for that match, no shortcut action) even when every feature is switched on; navigating into the path by `pushState` removes everything and navigating out restores it; safe mode removes every visible trace and every observer (count adopted sheets, `[data-co-s]` tags, host elements) and turning it off restores them; `widgets.enabled false`, `appearance.mode off` and every layout flag off leave computed styles on the dashboard fixture equal to the unmodified page; an extension reload while a tab is open (call `chrome.runtime.reload()` in the service worker) produces no uncaught page errors; no console error mentions an undefined property from a missing module.
* [ ] **Step 2: Run `npm run test:int`; fix the code (not the tests) until PASS.**
* [ ] **Step 3: Commit** `Add cross feature safety tests`, then push the branch.

### Task 3: Accessibility fixes

**Files:** `docs/A11Y_FINDINGS.md` (input), `tests/integration/a11y.test.js` (already written: it fails on a new problem and on a known problem that has disappeared), any UI file the findings name.

* [ ] **Step 1:** Read `docs/A11Y_FINDINGS.md` and the `KNOWN_PROBLEMS` list. Extend the audit to cover the screens added since it was written (Stage 6: custom CSS and JavaScript editors, profiles, per course overrides, master reset, the Stage 6 popup controls) and any screen it skipped; record new problems in `A11Y_FINDINGS.md` and `KNOWN_PROBLEMS`.
* [ ] **Step 2:** Fix every problem, worst first (blocks use, then hard to use, then polish): names, labels, focus styles, focus order, target sizes, contrast in light, every dark preset and the High contrast theme, heading levels, `lang`, consistent Escape and focus return in dialogs. Remove each id from `KNOWN_PROBLEMS` as it is fixed. The target is an empty list; for anything that cannot be fixed, keep the id and write the reason next to it in the findings file.
* [ ] **Step 3:** Run `npm test` and `npm run test:int` twice; confirm PASS.
* [ ] **Step 4: Commit** `Fix accessibility problems`.

### Task 4: Check the documents against the final code

**Files:** `docs/PRIVACY.md`, `docs/PERMISSIONS.md`, `docs/STORE_LISTING.md`, `docs/TEST_CHECKLIST.md`, `docs/FIREFOX.md`, `README.md`.

* [ ] **Step 1:** Read `docs/STAGE7A_REPORT.md`, the section "Document claims that are wrong" in `docs/REVIEW_PART2.md` (about 26 sentences: "never runs on quiz taking pages", "nothing leaves your device" while search asks the school's Canvas, the privacy mode wording, the Firefox `documentId` line, features still marked planned, a missing `search/` and `layout/` in the README layout, the `?easel_safe=1` description, and more) and the list of sentences that depend on Stage 5 and 6 features. The manifest `description` in `src/manifest.json` must also stop saying nothing leaves the device (suggested wording: "Theme and organise Canvas LMS in your own browser. No accounts, no tracking. Anything that leaves your device is something you switched on."). For every claim in every document, find the code that makes it true (search the source). Fix each sentence that is wrong, add each feature that is missing, and remove each claim that is not true. Make sure every item that is unverified on a real Canvas (see every stage report) has a specific step in `docs/TEST_CHECKLIST.md`.
* [ ] **Step 2:** Run `node tools/audit.mjs` and `node tools/build.mjs --firefox --zip`; confirm clean.
* [ ] **Step 3: Commit** `Check documents against the final code`, then push the branch.

### Task 5: The product tour test

**Files:** Create `tests/integration/tour.test.js`.

* [ ] **Step 1: Write one long test** that starts a fresh profile and walks the product as a person would: load the dashboard, add the starter widget set, edit and move one, set a Google font through the mock, apply a stock theme, turn on dark mode with a schedule, enable a gradient and a background image, add a feed (mock) and see the agenda, open the GPA and what if widgets with the mock courses, use the search shortcut, turn on focus mode and privacy mode, add a custom CSS snippet, save a profile, switch profiles, map a course override, use the master reset, and finally confirm the page matches an untouched page. After every step assert there is no `pageerror` and no console message of type `error`. Record timings of the dashboard load with everything on and assert the added main thread work stays under a loose limit (for example the `load` event no more than 1.5 seconds slower than with the extension disabled in the same container).
* [ ] **Step 2: Run `npm run test:int` twice; fix the code (not the test) for real bugs; if a step is flaky find the cause.**
* [ ] **Step 3: Commit** `Add the whole product tour test`.

### Task 6: The final report

**Files:** Create `docs/MVP_REPORT.md`. Modify `README.md` if numbers changed.

* [ ] **Step 1: Run `npm test`, `npm run test:int` twice, `node tools/audit.mjs`, `npm run build`, `node tools/build.mjs --firefox --zip`; keep the real outputs.**
* [ ] **Step 2: Write `docs/MVP_REPORT.md`** for a 15 year old author who will now test everything on their real Canvas: what the extension does today, feature by feature in one line each; how to get the build onto their computer (the release zips from the build, and how to load them in Chrome and another Chromium browser, and Firefox with the warning that it was not run in Firefox here); the real test counts and size numbers; the **ordered list of things to look at first on real Canvas** (the riskiest guesses, with what a failure looks like and what to send back, for example a screenshot or the probe); everything known to be unverified; everything intentionally left out; what to do first when something looks broken (safe mode, `?easel_safe=1`, Alt+Shift+S); next steps toward a store release. No dashes.
* [ ] **Step 3: Commit** `Add the final MVP report`, push, and stop.

---

## Self Review (done when writing)

* **Spec coverage:** independent review fixes and known weak spots (Task 1), cross feature safety (Task 2), accessibility pass (Task 3), documents match the code (Task 4), whole product tour (Task 5), final report with the author's real Canvas checklist (Task 6). Documents, Firefox build and the audit tool come from Stage 7A.
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
