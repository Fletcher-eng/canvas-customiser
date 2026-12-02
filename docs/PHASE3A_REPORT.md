# Stage 3A report: fixes and dark mode

Stage 3A is built. The known problems from Phases 1 and 2 are fixed, and Easel now has dark mode.

## What was built

* No more white flash on reload. Easel keeps a copy of your last colours in the Canvas page's own storage and puts them on before Canvas can draw anything. The copy only holds colours and your school addresses.
* In page navigation. When Canvas changes the page without a reload, Easel notices (at once where Chrome supports it, otherwise within a second). Moving to a quiz takes off every colour, widget and dark mode mark, and moving back puts them all back. Widgets switched on later now arrive without a reload too.
* The notes, courses, to do and pet tests were each run against a deliberate break. Every break was caught.
* Dark mode: four styles, a schedule, colours for every one of the 16 colour roles, a pass that darkens hard coded white areas while the page runs, and dark frames.
* Settings version 3. Old settings and old export files still load.

## How to use dark mode

* Popup: the Dark mode control has Off, On and Schedule.
* Settings, Appearance: pick Off, Always dark or On a schedule, and a style.
* Styles: Dark, Dim (the softest, blue grey), AMOLED black (pure black) and Pastel dark.
* Schedule: follow my device, between set times (for example 19:00 until 07:00, which crosses midnight), or from sunset to sunrise. Sunset needs a latitude and longitude that you type in. They never leave your device. Without them the set times are used.
* Darken hard coded areas and Darken external tools are switches. External tools are inverted as a whole, so their colours can look odd. Frames from a quiz site are never touched.
* Colours: choose Editing Light colours or Dark colours. A dark colour you pick wins over the style for that one role.
* The Contrast report under Colours lists any pair that is hard to read, for example "Links on Content background is 1.2 to 1, needs 4.5".

## Test results

From the final build, on 2026-12-02:

* `npm test`: 216 passed, 0 failed.
* `npm run test:int`: 67 passed, 0 failed, run twice with the same result.
* The no flash test now loads the page 20 times in a row on a slow server. It passed 20 of 20, twice, after Task 1, and again in both final runs. With the page copy switched off on purpose it failed on load 2.
* The first darkening pass over a 3000 element page took about 110 ms here (limit 800 ms).
* `npm run build`: package 246.1 KB of 1 MB, core scripts 85.2 KB of 150 KB, lazy modules 114.9 KB of 250 KB.

## What could break

* Every new selector is worked out, not checked on a real Canvas (status unverified). Forms, buttons, dialogs, tables, the editor toolbar and React pop ups are the first things to look at in dark mode.
* The darkening pass is a best guess from each element's colours. It can miss a box or tag one it should not. If a page looks wrong, switch off Darken hard coded areas.
* It stops itself on pages with more than 20000 elements and leaves those pages to the normal colours.
* Tool frames that are inverted can look strange, for example photos in negative. Switch off Darken external tools if so.
* The first dark paint of React parts of Canvas can lag a moment behind the rest of the page.
* Sunset times need a typed latitude and longitude.
* The page copy lives in Canvas's own storage. Clearing site data removes it, which only brings back one flash.

## Known gaps

No theme library, gradients, background image or fonts yet. Those are Stage 3B.

## Decisions the builder made

* The page copy check only looks at the shape of the copy; the address check is a separate step. Reset everything removes the theme cache, and open Canvas tabs clear their page copy when they see that.
* A host Easel may not paint gets its page copy removed. A page that is not Canvas keeps it, the same as the old cache.
* Canvas changing pages fires a third event, `co:route`, so the idle script can fetch widgets or dark mode for the new page. The page watcher is a small tested helper in `route.js`. A quiz visit never overwrites the page copy.
* Task 3 found nothing to add, so its commit is empty and records the check.
* A colour that cannot be read counts as failing every contrast rule.
* Near the poles, where the sun does not rise or set, the schedule checks again at the next midnight. Sunset times use the device's own calendar day.
* `schema.js` keeps its own copy of the time rule, because it also runs where `schedule.js` is not loaded. The export file version stays 2; the settings inside say version 3.
* Dark mode does not start from school colours, since those are picked for a white page.
* The light output test uses a small fixed selector table recorded from Phase 2, because the real table gained paint rules on purpose.
* The pet test now waits 20 seconds instead of 10, because the cat can sleep for up to 15 seconds at random. It failed once in a full run for that reason.
* The darkening pass is limited to 1500 elements a second only after its first pass. The plan also asked for 3000 elements in under 800 ms, which that limit would not allow. The first pass still works in 8 ms slices.
* The darkening pass also knows whether a box was dark to begin with and whether its colour already comes from Easel, so text on a real dark button stays as it is. It takes its own marks off an element before reading it, so it cannot undo itself.
* `data-co-remap-done` holds how long the first pass took, in ms.
* Frame lists carry a status like every other selector. Frame styles only use colours that pass the colour check. A frame address that cannot be read is refused, a frame showing a quiz page is never styled, and Canvas's own helper frames are skipped.
* The contrast report checks both the light and the dark colours each time. The contrast rules live in one place in `themes.js`.
* The page also rechecks dark mode when you come back to the tab. A schedule timer waits at least 1 second and at most 6 hours. Settings refuse a latitude or longitude that is out of range, with a short message.
* The test server can serve another test page with `?fixture=name`, so test pages can sit on the dashboard address.
* The page copy check allows a bit more room for 20 long school addresses next to a large stylesheet. This was found in the final self review and has a test.

## Notes on the tests

* Every new test was seen failing before its code existed, except the light output test (it is there to prove nothing changed) and the dark first frame test in Task 9 (the page copy from Task 1 already covered it).
* The dark, frames and navigation browser tests were also run with their feature switched off, and failed.
* There was no separate reviewer for this build, so the final review was a self review.

## Commit

The last commit of this stage is the one that adds this report, on branch `claude/upbeat-fermat-3rie3e`. Its hash is given in the hand over message.
