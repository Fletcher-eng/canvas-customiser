# canvas-organiser (Easel)

Easel is a free, light browser extension that lets a student change how Canvas LMS looks in their own browser.
It runs in Chrome and other Chromium browsers, needs no account, and nothing leaves your device.
Phase 1 is the core engine: colours, safe mode, a page health check and custom school domains.
Phase 2 adds widgets on the dashboard: a clock, notes, a countdown, your courses and a to do list.
You add, move and resize them in edit mode, from the dock at the bottom right or the popup.
There is also a small cat that walks along the bottom of the page, if you switch it on.
Stage 3A adds dark mode with four styles and a schedule: turn it on from the popup or in settings under Appearance.
Stage 3B adds themes, pasted palettes, gradient headers, a background picture and fonts in settings; a Google font is the only thing ever downloaded, and only when you ask, with every request shown in the Network log.
Stage 4 adds grade tools (GPA, What if, Grade trend) and calendar feeds from any iCal link, such as Google Classroom, shown in a new Agenda widget and the to do list; see `docs/PHASE4_REPORT.md`.

## Commands

* `npm test` runs the unit tests.
* `npm run test:int` runs the browser tests in Chromium.
* `npm run build` builds the extension into `dist/chrome`.
* `npm run build:test` builds the test version into `dist/chromeTest`.

There are no dependencies to install. See `docs/PHASE1_REPORT.md` and `docs/PHASE2_REPORT.md` for how to load and try it.
