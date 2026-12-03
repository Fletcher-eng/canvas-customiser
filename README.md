# Easel (working name)

Easel is a free, light browser extension that lets a student change how Canvas LMS looks and is organised, in their own browser. It needs no account, has no ads and does no tracking.

Easel is not affiliated with Instructure. Canvas is a trademark of Instructure.

## Features

Look

* Your own colours for all 16 colour roles, light and dark, with a contrast report
* Eight ready made themes, a library of your own themes, theme files to share
* Paste colour codes to get a readable palette
* Gradient headers, a background picture (blur, strength, tint, fit), fonts from your computer or Google Fonts, text size, weight and line spacing

Dark mode

* Four styles (Dark, Dim, AMOLED black, Pastel dark), always on or on a schedule
* Darkens hard coded white areas and same site frames while the page runs

Dashboard widgets

* Clock, Notes (simple Markdown), Countdown, Courses, To do, Agenda, GPA, What if, Grade trend
* Edit mode to add, move and resize widgets with the mouse or keyboard
* An optional cat that walks along the bottom of the page

Grades and calendars

* GPA with your scale, credits and Honors or AP; What if scores and target finder; optional daily grade history
* Calendar feeds from any iCal link (for example Google Classroom) in the Agenda and To do widgets

Layout and privacy

* Slim main menu, hide the logo, Help item, right side panel or breadcrumbs
* Focus mode (with an Exit focus mode button and Escape) and compact mode
* Privacy mode that blurs names, pictures and grades for screenshots
* Search with Ctrl or Cmd plus K, shortcuts you can change, a Back to top button, and Next due and Quick links widgets (see `docs/PHASE5_REPORT.md`)

Planned, being built now

* Added in Stage 6: custom CSS per page, custom JavaScript through the browser's user scripts feature (off by default), profiles, per course looks, a master reset and a copyable health report

Safety

* Never runs on quiz taking pages
* Reads your Canvas data through your own login and never changes anything in Canvas
* Safe mode turns everything off: popup switch, Alt+Shift+S, or `?easel_safe=1` in the address

## Install in Chrome and other Chromium browsers

Easel is built for Chrome 121 and newer. The same build should load in Edge, Brave, Vivaldi, Opera and Arc, but the automatic tests run in Chromium only.

From the source:

1. Install Node (version 22 was used here). There is nothing else to install.
2. Run `npm run build`. This makes the folder `dist/chrome`.
3. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions` and so on).
4. Turn on Developer mode.
5. Click Load unpacked and pick `dist/chrome`.

From a release zip:

1. Run `node tools/build.mjs --zip`, or download `easelChrome.zip` from a release.
2. Unzip it into a folder of its own.
3. Follow steps 3 to 5 above and pick that folder.

If your Canvas address does not end in `instructure.com`, open Easel's settings, add it under School domains and allow it when the browser asks.

## Firefox

`node tools/build.mjs --firefox` writes `dist/firefox`, and `--zip` also writes `dist/easelFirefox.zip`. The Firefox build is only checked statically here: its manifest and files are checked by the build, but **it has never been run in Firefox**, because Firefox is not installed on the build machine. See `docs/FIREFOX.md` for what was checked and what may not work.

To try it: open `about:debugging`, This Firefox, the button "Load Temporary Add-on" (that is Firefox's own label), and pick `dist/firefox/manifest.json`. Firefox may ask you to allow Easel on your Canvas site; you can also allow it from the Easel entry in `about:addons`.

## Tests

* `npm test` runs the unit tests with Node's own test runner.
* `npm run test:int` runs the browser tests in Chromium with Playwright, against fake Canvas pages and a mock Canvas API on this computer. Playwright and its Chromium must already be installed on the machine; they are not a project dependency.
* `npm run build` builds `dist/chrome` and checks the manifest, the file lists and the size budget.
* `npm run build:test` builds the test version into `dist/chromeTest`.
* `node tools/audit.mjs` prints the size table and runs the safety scans on `src`.

The project has zero npm dependencies. Nothing was tested on a real Canvas site by the builder; `docs/TEST_CHECKLIST.md` is the list to work through on yours.

## Project layout

```
src/
  manifest.json      the extension manifest
  core/              always loaded content scripts: storage, themes, injector, routes, safe mode
  config/            settings schema and every Canvas selector
  background/        service worker, school domains, lazy loading, calendar feeds
  api/               the read only Canvas data client
  widgets/           widget layer, edit mode, the cat and every widget type
  grades/            grade maths and Canvas grade data
  dark/              dark mode runtime pass and frames
  look/              background picture and fonts
  options/  popup/   the settings page and the popup
  css/  icons/
tools/               build, audit and icon scripts (Node, no dependencies)
tests/unit/          Node unit tests
tests/integration/   Playwright browser tests
tests/helpers/       test harness, mock server and loaders
docs/                plans, stage reports, privacy policy, store texts, checklist
```

## Privacy in short

Everything is stored on your device. Easel reads Canvas pages and your own Canvas data only to show them to you. Nothing leaves your device unless you switch it on: a Google font download or a calendar feed download, each listed in the Network log in settings. No accounts, no analytics, no tracking, no ads, no remote code. The full policy is in [`docs/PRIVACY.md`](docs/PRIVACY.md).

## Documents

* [`docs/PRIVACY.md`](docs/PRIVACY.md): privacy policy
* [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md): why each permission is needed
* [`docs/STORE_LISTING.md`](docs/STORE_LISTING.md): store texts and screenshot list
* [`docs/TEST_CHECKLIST.md`](docs/TEST_CHECKLIST.md): manual checks for a real Canvas
* [`docs/FIREFOX.md`](docs/FIREFOX.md): the Firefox build and its open questions
* `docs/PHASE1_REPORT.md` and later: what each stage built

## Licence

MIT. See [`LICENSE`](LICENSE).
