# Stage 7A: Release Documents and Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. The author wants the build done by an Opus model. Steps use checkbox syntax (`* [ ]`) for tracking.

**Goal:** Write the privacy policy, permission justifications, store listing, manual test checklist and README, produce the Firefox build with zip packaging, and add a size and safety audit tool. This runs in a separate copy of the repository while Stages 5 and 6 are still being built, so the documents describe the planned feature set and Stage 7B refreshes them against the final code.

**Architecture:** No new features. Small tools (`tools/build.mjs --firefox`, `tools/audit.mjs`) and documents.

**Tech Stack:** Unchanged. Zero npm dependencies. Playwright for browser tests. Firefox is **not installed** in this container, so the Firefox build can only be checked statically; say so honestly.

**Spec:** `docs/PLAN.md` (Phase 7 in the brief). Read every existing `docs/PHASE*_REPORT.md` first. Stages 5 and 6 are being built at the same time in another copy: read their plans (`docs/superpowers/plans/2026-12-02-stage5LayoutAndSearch.md` and `...stage6PowerTools.md`) for the features they will add and describe those features as planned, marking each as "added in Stage 5" or "added in Stage 6" so Stage 7B can confirm them.

## Global Constraints

Earlier plans still apply. Changed or new:

* Core scripts under 150 KB, all lazy modules together under 300 KB, package under 1 MB. If a limit has been raised in an earlier stage, keep it and report the real numbers.
* No new features, no new permissions, no new network calls. Fixing, documenting, measuring, packaging.
* All store texts and the privacy policy are plain, short, honest and match what the code really does. If the code and a sentence disagree, fix the sentence or the code, and say which.
* No em or en dashes anywhere (including every document). Avoid hyphens in prose and UI text. camelCase file names.
* Commit after every task. Follow harness attribution rules. Work in your own worktree on its own branch. Do NOT push anything; the author's session will merge your commits.

## Review Focus

1. A sentence in the privacy policy or store text that overclaims ("no data leaves your device" while fonts and feeds make requests the author chose; "works on all Canvas sites" when only some hosts are covered; "tested in Firefox" when it was not). (Task 1)
2. A Firefox manifest key that breaks loading (a Chrome only key left in, a missing id, `service_worker` alone, `userScripts` as a required permission). (Task 2)
3. A budget or safety scan that passes only because it scans the wrong folder (scan `src`, not `dist`, and confirm the scan fails on a planted bad file). (Task 3)

## Facts from earlier stages (use them)

* Reports for each stage list what is unverified on real Canvas (derived selectors, layout CSS guesses, planner and assignment shapes, user script execution, the new dashboard's own widgets). Do not hide these; the checklist in Task 1 turns each one into a step the author can do.
* The manifest declares both `background.service_worker` and `background.scripts`, optional host permissions `https://*/*`, an optional `userScripts` permission, `host_permissions` for `https://*.instructure.com/*`, content scripts on `https://*.instructure.com/*`, and a quiz exclusion pattern.
* The working name is Easel. Instructure owns the name Canvas; store text says "for Canvas LMS" and "not affiliated with Instructure".
* Test helpers, the mock server and the harness are in `tests/helpers`.

## File Map

```
docs/PRIVACY.md  docs/PERMISSIONS.md  docs/STORE_LISTING.md  docs/TEST_CHECKLIST.md  docs/FIREFOX.md
README.md                       full rewrite
tools/build.mjs                 (modify) --firefox and --zip
tools/audit.mjs                 size table and rule scans
tests/unit/audit.test.js        tests/unit/build.test.js (extend)
```

---

### Task 1: Documents

**Files:** Create `docs/PRIVACY.md`, `docs/PERMISSIONS.md`, `docs/STORE_LISTING.md`, `docs/TEST_CHECKLIST.md`. Rewrite `README.md`.

* [ ] **Step 1: `docs/PRIVACY.md`:** a short plain policy (under 400 words): what is stored (settings, notes, themes, optional grade history, feed links, background image, downloaded fonts) all on the device in the browser's extension storage; what is read (Canvas pages and the author's own Canvas data through the page's existing login, read only); what leaves the device (nothing by default; only requests the author switches on: Google font files when they pick a Google font, calendar feed downloads from the link they paste; each is listed in the Network log); no accounts, no analytics, no tracking, no ads, no remote code; how to delete everything (Master reset, removing the extension); browser sync is off unless the browser itself syncs extension storage; contact line left as a clearly marked placeholder for the author. No overclaiming (Review Focus 2).
* [ ] **Step 2: `docs/PERMISSIONS.md`:** each permission and host pattern with a plain justification written for the Chrome Web Store form (`storage`, `scripting`, `host_permissions` for `*.instructure.com`, `optional_host_permissions` `https://*/*` and exactly when it is used, optional `userScripts`, content scripts, `commands`), and the list of permissions deliberately not requested.
* [ ] **Step 3: `docs/STORE_LISTING.md`:** the single purpose statement; name options (Easel as working name, plus the two alternatives from the plan) with the trademark note; a short description under 132 characters; a long description (features grouped, honest limits, "not affiliated with Instructure"); a privacy practices answer sheet (what to tick and why); a list of screenshots the author needs to take (6 suggestions, with what each should show and a reminder to hide names and grades); keywords; category; support and source links as placeholders.
* [ ] **Step 4: `docs/TEST_CHECKLIST.md`:** the author's manual checklist for the real Canvas, grouped by feature, one line each with the expected result and a column to tick, in this order: install and load, dashboard widgets (add starter set, edit mode, each widget), dark mode (preset, schedule), themes (stock, import, gradient, background, font), grades (GPA, what if, compare with Canvas), calendar feed (Google Classroom link), layout (minimal nav, focus mode, compact, privacy blur), search and shortcuts, custom CSS, custom JavaScript (including the Allow User Scripts steps), profiles and per course, master reset, safe mode, and a final "what looked wrong" free text section. Every item listed under "unverified on real Canvas" in the stage reports becomes a specific check here (derived selectors, layout rules, planner shape, assignment groups shape, privacy blur targets, the dark mode runtime pass on React areas, no flash on reload).
* [ ] **Step 5: `README.md`:** what it is, a features list, install steps for Chrome and other Chromium browsers (build or release zip, Developer mode, Load unpacked), a Firefox note (build output and what is untested), how to run tests, project layout, the privacy summary with a link to `docs/PRIVACY.md`, licence (MIT, already in `LICENSE`), the "not affiliated with Instructure" line. Under 250 lines.
* [ ] **Step 6: Re read every claim against the code** (search the source for each feature and permission claimed). Fix wrong sentences.
* [ ] **Step 7: Commit** `Add privacy policy, permission justifications, store listing, checklist and README`.

### Task 2: Firefox build

**Files:** Modify `tools/build.mjs`. Test: `tests/unit/build.test.js` (extend).

**Interfaces:** `node tools/build.mjs --firefox` writes `dist/firefox` from `src` with these manifest changes: remove `minimum_chrome_version`; add `browser_specific_settings: { gecko: { id: "easel@users.noreply.github.com", strict_min_version: "128.0", data_collection_permissions: { required: ["none"] } } }`; keep both `background` keys (Firefox 121 and later starts the page from `scripts` even when `service_worker` is present); keep `host_permissions` and content scripts (Firefox asks the author to grant them); keep `optional_permissions: ["userScripts"]` as optional only; keep `optional_host_permissions`; drop nothing else. The build prints a clear list of what is checked statically and ends with the line `Firefox build not run in a browser here`. Add a `--zip` option that writes `dist/easelChrome.zip` and `dist/easelFirefox.zip` using a small zip writer built on `node:zlib` (no libraries) so releases can be produced without any other tool.

* [ ] **Step 1: Write failing tests.** The firefox manifest has no `minimum_chrome_version`, has the gecko id, `strict_min_version` and `data_collection_permissions`, keeps both background keys, lists `userScripts` only under `optional_permissions`, every referenced file exists, and parsing the zip with a small reader (also `node:zlib`) lists `manifest.json` at the root; the Chrome build is unchanged byte for byte by the new option (Review Focus 4).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Also scan `src` for APIs Firefox lacks and make each one guarded or optional: `storage.session.setAccessLevel`, `userScripts.configureWorld`, `scripting.registerContentScripts` option `persistAcrossSessions`, `window.navigation`, `CSS :has`, `adoptedStyleSheets` from a content script; record each in a table in `docs/FIREFOX.md` with "guarded" or "not guarded, reason".
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add Firefox build and zip packaging`, .

### Task 3: Size and safety audit

**Files:** Create `tools/audit.mjs`. Test: `tests/unit/audit.test.js`. Modify `tools/build.mjs` to call it.

**Interfaces:** `node tools/audit.mjs` prints a table of every file under `src` with its size, grouped as core, lazy module (by `MODULES`), pages (popup and options), icons and config, the three totals against their limits, and the ten largest files. It also scans `src` for: `fetch(` outside `api/canvasApi.js`, `background/feeds.js`, `options/fontsFetch.js`; `eval(`, `new Function`, `document.write`; assignments to `innerHTML` or `outerHTML` that are not constant strings; `http://` URLs other than inside comments and the test host list; any `chrome.` use outside `core/ns.js` (everything else must use `CO.ext`); any em or en dash; any file name containing a hyphen. It exits 1 on a finding.

* [ ] **Step 1: Write failing tests** that run the audit on `src` (expect 0 findings) and on a temp copy with one planted violation per rule (each must exit 1 with the rule named), proving the scan really looks (Review Focus 5).
* [ ] **Step 2: Run, confirm FAIL.**
* [ ] **Step 3: Implement.** Fix any real findings the audit turns up in `src`.
* [ ] **Step 4: Run `npm test`, confirm PASS.**
* [ ] **Step 5: Commit** `Add the size and safety audit`.

### Task 4: Hand over

* [ ] **Step 1: Run `npm test` and `node tools/audit.mjs` and `node tools/build.mjs --firefox --zip`; keep the real outputs.**
* [ ] **Step 2: Write `docs/STAGE7A_REPORT.md`:** what was written, the real outputs, every sentence in the documents that depends on a Stage 5 or Stage 6 feature (a list for Stage 7B to confirm), anything you could not check (Firefox was not run here), and your final commit hash. No dashes.
* [ ] **Step 3: Commit** `Add Stage 7A report`. Do not push. Stop.

---

## Self Review (done when writing)

* **Spec coverage (Phase 7 in the brief):** privacy policy, permission justifications, store listing text, test checklist, README with the MIT licence mention (Task 1), Firefox build (Task 2), size audit (Task 3).
* **Proportion:** signatures, exact values and assertions per task; bodies left to the implementer.
