# Stage 7A report: release documents and tools

Stage 7A is built. Easel now has a privacy policy, permission notes, store texts, a manual checklist for a real Canvas, a new README, a Firefox build, zip packaging and a size and safety audit.

This work was done in its own copy of the repository while Stages 5 and 6 were still being built. It starts from commit `e31b03b`, which already holds Stage 5 Tasks 1 to 3 (settings version 6, layout modes, privacy mode). Everything after that is described as planned.

## What was written

* `docs/PRIVACY.md`: the privacy policy, about 400 words of text.
* `docs/PERMISSIONS.md`: a plain reason for every permission, host pattern, content script and the command, plus what is deliberately not requested.
* `docs/STORE_LISTING.md`: single purpose, name options with the trademark note, short and long descriptions, the privacy practices answers, six screenshots to take, keywords, category and link placeholders.
* `docs/TEST_CHECKLIST.md`: 13 sections in the planned order, one line per check, with every "unverified" item from the stage reports turned into a check.
* `docs/FIREFOX.md`: what the Firefox build changes and checks, and a table of APIs Firefox may lack.
* `README.md`: rewritten, 122 lines.
* `tools/build.mjs`: `--firefox`, `--zip` and `--dist`. The zip writer uses only `node:zlib`.
* `tools/audit.mjs`: the size table and safety scans. The build now runs it.
* Two small guards in `src` for Firefox (see Decisions).

## Real outputs

`npm test`, on the final commit:

```
# tests 413
# pass 413
# fail 0
```

`npm run test:int` was not run, as asked, because this stage changes tools and documents only and the other builder needed the computer.

`node tools/audit.mjs` (81 files in the table):

```
Core scripts: 120.8 KB of 150.0 KB
Lazy modules: 184.6 KB of 300.0 KB
Package: 463.1 KB of 1024.0 KB
Ten largest files: config/schema.js 28.1 KB, config/selectors.js 20.6 KB,
options/options.html 19.1 KB, options/options.js 18.2 KB, core/injector.js 15.6 KB, ...
0 findings
```

`node tools/build.mjs --firefox --zip`:

```
Built dist/chrome
Package size: 463.1 KB of 1024.0 KB
Core scripts: 120.8 KB of 150.0 KB
Lazy modules: 184.6 KB of 300.0 KB
Wrote dist/easelChrome.zip (158.2 KB)
Built dist/firefox (Firefox build)
Package size: 463.4 KB of 1024.0 KB
Core scripts: 120.8 KB of 150.0 KB
Lazy modules: 184.6 KB of 300.0 KB
Checked statically (no browser):
  ok     manifest_version is 3
  ok     no Chrome only keys (minimum_chrome_version, key, update_url, side_panel, offline_enabled)
  ok     gecko id is easel@users.noreply.github.com
  ok     gecko strict_min_version is 128.0
  ok     gecko data_collection_permissions says none
  ok     background.scripts is a list (Firefox starts the page from it)
  ok     background.service_worker kept for Chrome
  ok     userScripts is not a required permission
  ok     userScripts, if listed, is only optional
  ok     every file the manifest names exists
Wrote dist/easelFirefox.zip (158.3 KB)
All checks passed
Firefox build not run in a browser here
```

Both zips also passed `unzip -t`, and a unit test reads them back with its own small reader.

## Sentences for Stage 7B to confirm

These depend on Stage 5 or Stage 6 work that was not in the code here:

* README, "Planned, being built now": search with Ctrl or Cmd plus K, rebindable shortcuts, back to top, Next due and Quick links (Stage 5); custom CSS, custom JavaScript, profiles, per course looks, master reset, health report (Stage 6). Move them into the main list once built.
* PRIVACY: "Profiles (planned, added in Stage 6) will be stored the same way"; "Custom CSS and JavaScript you write yourself (planned, added in Stage 6) can make its own requests"; "Master reset (planned, added in Stage 6) will clear every key Easel stores".
* PERMISSIONS: the whole `userScripts` section, including the "Allow custom scripts" button name and the Chrome 138 switch.
* STORE_LISTING: the Stage 5 line under "Layout and privacy" and the whole "Power tools" group.
* TEST_CHECKLIST: Next due and Quick links, Back to top, section 8 (search and shortcuts, including Alt+P, Alt+F, Alt+E), sections 9, 10 and 11, and the Master reset line. The button and section names there are taken from the Stage 5 and 6 plans.
* FIREFOX: the `userScripts.configureWorld` row. Stage 6 code must check for the API first.
* Already in the code from Stage 5 Tasks 2 and 3, but worth a second look once Stage 5 ends: the layout switches, focus mode with Escape, compact mode, privacy mode and the popup switches named in the checklist.

## What could not be checked

* **Firefox was not run.** It is not installed here. Every Firefox statement is static: the manifest, the code and Node tests. `docs/FIREFOX.md` lists what may still break.
* Nothing was checked on a real Canvas. The checklist is for the author.
* The browser tests (`npm run test:int`) were not run in this stage.
* The store answers follow the Chrome Web Store form as the builder understands it; the author should read each question on the real form.

## Decisions the builder made

* The worktree branch started at the very first commit, without the plan. It was fast forwarded to `e31b03b` before any work. Nothing was lost.
* The plan named "two alternatives from the plan" for the store name, but no plan file has any. The builder suggested Paintbox and Desk Tidy, with a note to search the store first.
* `src/manifest.json` has no `optional_permissions` yet, so the Firefox build adds none. It keeps `userScripts` optional if Stage 6 adds it, and fails if `userScripts` ever appears under `permissions`.
* `--zip` always builds both Chrome and Firefox, so a release is one command. `--dist` picks the folder for both builds and zips (used by the tests). `--test` cannot be combined with `--firefox` or `--zip`, and `--zip` refuses `--out`.
* The zip uses a fixed date (1 January 1980), so the same files give the same zip. A unit test checks the Chrome folder is byte for byte the same with and without `--zip`.
* The Firefox build also removes other Chrome only keys if they ever appear (`key`, `update_url`, `side_panel`, `offline_enabled`). None are in the manifest today.
* Audit allowances: `fetch(ext.runtime.getURL(...))` is allowed anywhere, because it reads a packaged file (the stock themes), not the network. `http://127.0.0.1` (the test host list) and `http://www.w3.org/2000/svg` (an SVG namespace name, never fetched) are allowed. JavaScript comments are blanked before the code rules run, by a small reader that keeps strings and regex literals, so prose in comments is never a finding and a `//` inside a string cannot hide code. Dashes are checked everywhere, comments included. `insertAdjacentHTML` counts as an `innerHTML` finding too.
* Audit groups: core (content scripts), one group per lazy module, background (background only files), pages (popup and settings page, including shared helpers their HTML loads), icons and config, and other (nothing is in it today).
* The build's own eval, `new Function` and `innerHTML` scans were replaced by the audit's, which cover the same and more. Budget findings are left to the build's own measure of the built folder, so they are not reported twice.
* The real `src` had no audit findings, so no audit fix was needed.
* Two `src` changes for Firefox, each with a unit test that was seen failing before the fix:
  * `core/injector.js`: if adopting the stylesheet throws, the theme switches to a `<style>` element for good.
  * `background/domains.js`: if registering school domain scripts fails and the error names `persistAcrossSessions`, it registers again without that option. Other errors still fail.
* `dark/frames.js` was left without a fallback: each frame runs through `CO.guard`, so an error only leaves that one frame light.
* Open problem for Stage 7B: the manifest `description` says "nothing leaves your device", which overclaims, because Google fonts and calendar feeds can make requests the student switches on. It is in `src`, which this stage was told not to change beyond Tasks 2 and 3, so it is left as it is. A suggestion: "Theme and organise Canvas LMS in your own browser. No accounts, no tracking."
* The privacy practices sheet ticks "not collected" for every data type, because nothing goes to the author or a server; font and feed downloads go straight to the site the student picked.

## Commit

The last commit of this stage is the one that adds this report, on the worktree branch `worktree-agent-a836f133a2caeccae`. The commit before it is `b378300`. The report's own hash is given in the hand over message. Nothing was pushed.
