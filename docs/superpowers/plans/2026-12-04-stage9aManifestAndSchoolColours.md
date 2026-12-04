# Stage 9A: clean Chrome manifest and keep the school's colours in dark mode

Author: planner. Builder: Opus. Work on branch `claude/upbeat-fermat-3rie3e`, push when done, no pull request.

## Why

The author loaded the extension in real Chrome and reported two things.

1. Chrome shows `'background.scripts' requires manifest version of 2 or lower.` The source manifest carries both background keys (`service_worker` for Chrome, `scripts` for Firefox). Chrome 121 and newer warns about `scripts` in a version 3 manifest. It still loads, but a clean manifest is wanted for the Chrome build and the store.
2. Dark mode works, but the school's colours are gone and the logo at the top left no longer matches. Cause: `effectiveColours` in `src/core/themes.js` fills every one of the 16 colour roles from the dark preset, including `nav`, `onNav`, `button` and `onButton`, so the main menu bar and the buttons stop using the school's brand colours. The school's logo image is drawn for the school's menu colour, so it clashes with a near black bar.

## Task 1: Chrome manifest without background.scripts

* `src/manifest.json` keeps only `background.service_worker` (Chrome form, the single source of truth).
* `tools/build.mjs`: the Firefox build builds `background.scripts` from the `DEPS` list in `src/background/serviceWorker.js` (the build already reads it to cross check) and removes `service_worker` for Firefox only if the Firefox checks need that. Read `firefoxManifest` and `firefoxChecks` first and keep every existing Firefox check passing or replace it with an equivalent one. Do not change the order of the DEPS list.
* The Chrome build and the test build must NOT contain `background.scripts`. Add a build check for that, and keep the "every file the manifest names exists" check working for both targets (the file list for the Chrome build now comes from `service_worker` only; the DEPS files still ship because the service worker imports them, so make sure `namedFiles` or the size/audit tool still counts and ships them).
* Update `tests/unit/build.test.js` and any other test that expects both keys in the source manifest. Update `docs/FIREFOX.md`, `docs/PERMISSIONS.md`, `docs/STORE_LISTING.md` and any README line that says the manifest carries both keys.
* Verify: `node tools/build.mjs` output manifest has no `scripts` key; `node tools/build.mjs --firefox` has `scripts` and the Firefox checks pass; the integration tests still load the test build.

## Task 2: keep the school's colours in dark mode

Default behaviour: in dark mode the roles `nav`, `onNav`, `button` and `onButton` are NOT painted by Easel. Canvas keeps painting them with the school's brand colours, so the menu bar, its icons and the logo match again and primary buttons keep the school's look. Everything else (page, surfaces, text, borders, links, accent, header, danger, success) stays dark so reading stays comfortable. Accent stays from the preset on purpose: the focus ring and badges must contrast against a dark page.

* New setting `appearance.keepSchoolColours`, boolean, default `true`. Bump the settings schema version (7 to 8) with a real migration that sets it to `true` for existing data, validation (reject non boolean through the normal error path), export and import round trip, per setting reset. Update `tests/unit/schema.test.js` the way earlier migrations were tested.
* `src/core/themes.js` `effectiveColours(settings, dark)`: when dark and the setting is on, a role in `["nav","onNav","button","onButton"]` returns `null` unless the student chose their own dark colour for it in `theme.darkColours` (their own choice always wins). `buildCss` already skips unpainted roles, and `CO.tokens.resolve` already falls back to the school's brand variable for them, so `--co-nav` and friends follow the school colour for anything of ours that uses them (widgets, gradient text).
* Check what else repaints the menu in dark mode and stop it: the runtime remap in `src/dark/remap.js` (it tags elements with `data-co-s`, `data-co-t`, `data-co-b`), the frame and tool code in `src/dark/frames.js`, any gradient target, `globalNavLogo`, `mobileHeader` and the invert filter. The global nav and its logo container must come out untouched when the setting is on. Be careful that the nav text and icon colours Canvas draws stay readable: they are paired with the school's nav colour by the school, so they are fine as long as both stay the school's.
* A school with a light menu bar stays light in dark mode when the setting is on. That is intended (it matches the logo) and the toggle is how the student turns it off.
* The first paint mirror (`easelBoot` in page localStorage, see `src/core/injector.js` and the theme cache) must produce the same colours as the normal path, so there is no flash of a dark menu bar that then turns school coloured. Add a test for this.
* Options UI: in the dark mode / appearance panel add one checkbox "Keep my school's colours on the main menu and buttons" with a short help line, default on. Follow the existing panel style, labels and a11y rules (real label, keyboard, audit must still pass with KNOWN_PROBLEMS empty). Copy rule: no em dashes or en dashes anywhere.
* Core size: core scripts are 146.7 KB of 150 KB. Keep the change tiny. The manifest edit and any lazy or page file cost nothing against core; schema.js and themes.js are core. If you would go over 149 KB, find a saving elsewhere in core first and say what you did.

## Tests

* Unit: `effectiveColours` with the setting on and off, with a student's own dark colour for `nav`, and in light mode (unchanged); `buildCss` output has no nav or button paint rules in dark mode with the setting on and has them with it off; schema migration and validation; tokens resolve to the brand variable for the kept roles.
* Integration (Playwright, existing fixture pages and helpers in `tests/helpers`): fixture Canvas page with brand variables set to a recognisable colour such as `--ic-brand-global-nav-bgd:#8b1a1a`. Dark mode on, setting on: computed background of `#header.ic-app-header` equals the brand colour, the logo container is unchanged, the page body is dark. Setting off: the nav is the dark preset. Reload and check there is no frame where the nav is the wrong colour (first paint).
* Existing suites must stay green: `npm test`, `npm run test:int`, `node tools/audit.mjs` (0 findings), `npm run build`.

## Hard rules (unchanged, repeat)

Vanilla JS, no new libraries. No network. Quiz and tool pages are never touched, only through the central gate. camelCase file names. No em dashes or en dashes in code comments, docs or UI text. Comments say why. Stage only the files you changed. Commit messages end with these two lines:

```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UiUA26dPhchF9N62tPjYV2
```

Push to `claude/upbeat-fermat-3rie3e`. Report: what changed, test counts, sizes, anything you could not verify, and what the author should look at on the real Canvas (menu colour and logo in each dark preset).
