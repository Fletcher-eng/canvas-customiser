# Stage 6 report: power tools

Stage 6 is built. First the Important findings of the independent review were fixed. Then Easel gained custom CSS, custom JavaScript, profiles, per course looks, a master reset and a health report you can copy.

## Review fixes (Task 0)

* **Quiz and tool pages.** New Quizzes and other tools start in a frame that often says `about:blank`, on an ordinary assignment address. There is now one gate, `CO.integrity.pageState` in `src/core/integrity.js`. A course page that holds a tool launch frame (`toolLaunchFrames` in `src/config/selectors.js`) or any frame whose address host contains `quiz` is treated exactly like a quiz page: everything is taken off and nothing starts. The page is checked on load, on page changes, and whenever a frame is added or removed on a course page. Every feature module now asks this gate. Dark mode never styles a launch frame, and only inverts a frame whose address already names another site that is not a quiz site.
* **Lazy modules** are now sent only to the exact page that asked (`documentIds`), never to a quiz address, and a request without a page id is refused.
* **Grade maths.** Weights that add to more than 100 are no longer scaled down (100 percent weight at 90 plus 10 percent weight at 100 gives 100 percent). Drop lowest and drop highest keep the set of assignments that gives the best (or lowest) group total, so 0 of 1, 50 of 100 and 100 of 100 with drop lowest 1 gives 99 percent. Groups up to 12 assignments are searched exhaustively, larger groups with a ratio search. **These rules come from the reviewer's knowledge of Canvas and were not checked on a real account.** The What if mismatch warning is still there.
* **Removing a feed** no longer gives back the permission for your school's own address, and removing a school address no longer breaks a feed on the same site.

## How to use each tool

All of these are on the settings page.

* **Custom CSS.** Click New snippet, give it a title, tick the pages (Every page, Dashboard, Course home, Assignment, Grades, Inbox, Calendar), type CSS and click Save. The On switch and the "Use custom CSS" switch work at once on open tabs. Tab types two spaces; press Escape, then Tab, to leave the box. The editor counts rules and warns when your CSS has `url(`. Any `@import` is removed.
* **Custom JavaScript.** Read the red box first. The panel under it says what is needed next. Turn on "Run custom scripts" (it asks you to confirm every time), add a script, save it and switch it on. Errors your scripts throw are listed under Last errors.
* **Custom code files.** Export custom code saves `easelCustomCode.json` with your CSS and scripts. Import custom code adds them, always switched off. Custom code is never part of Export settings or a theme file.
* **Profiles.** Type a title and click "Save current setup as a new profile". Switch, Update from current setup, Rename, Duplicate and Delete are on each row. Active shows the one in use, Modified shows you changed something since. Switching with unsaved changes asks first. The popup has a Profile list for one click switching. Profiles never hold school addresses, feeds, custom code or the background picture, and they travel in a settings export.
* **Per course.** Pick a profile for a course in the table (courses appear once your dashboard was opened), or type a course number. "Use main look" removes it.
* **Master reset.** Click "Download a backup now" first if you want one, type `RESET` in capitals, then click Master reset. Every Easel key is deleted, permissions you allowed are given back, domain and user scripts are removed, and Easel works like a new install.
* **Health report.** In the popup, click "Copy health report". It holds the Easel version, browser version, page kind, layout, one line per feature and safe mode. No address, host or course name.

## Turning on custom scripts in Chrome

Chrome 138 and newer:

1. On Easel's settings page, in Custom JavaScript, click "Allow custom scripts" and accept.
2. Copy the address shown (`chrome://extensions/?id=` plus Easel's id) into a new tab.
3. Turn on "Allow User Scripts" on Easel's page.
4. Come back and press Check again. The panel says the scripts are ready.

Chrome 120 to 137: do steps 1 and 2, then turn on Developer mode at the top right of the extensions page instead of step 3.

Older Chrome and Firefox show "This browser cannot run custom scripts." (Firefox support is for Stage 7.)

## Real test results

On the final code, 2026-12-03:

* `npm test`: 481 passed, 0 failed.
* `npm run test:int`: 186 passed, 0 failed. Run twice, same result both times.
* `npm run build`: package 597.0 KB of 1024 KB, core scripts 142.6 KB of 150 KB, lazy modules 225.9 KB of 300 KB. The audit found 0 problems.

## What could break

* **Real script execution was not verified in a browser.** The userScripts API cannot be switched on in the test browser. The wrapper, the route guard, the error reporter and registration were tested in Node and with a stand in API inside the real service worker. The real API, its messaging and its error delivery were never run.
* A typing mistake (syntax error) in a custom script stops it from starting and only shows in the page console, not in Last errors. Errors thrown later inside timers or promises are not caught either.
* A `url(` in custom CSS makes the page ask that address for the file.
* A per course look costs a second stylesheet build on that course's pages.
* Every course page with any tool frame is now fully switched off, so tools inside a course no longer get the dark invert. The tool frame list and the quiz host rule are not checked on a real Canvas.
* The first paint on a tool page can still show the theme for a moment before the frame appears and Easel steps back.
* The grade rules above are not checked on a real Canvas.

## Known gaps

* A course profile changes colours, dark mode, layout, privacy and custom CSS. Widgets, the pet, the background picture and fonts follow the main settings.
* Imported custom code is appended, never merged with snippets of the same name.
* The "Worth fixing" and "Minor" review items were not part of this stage, except W1.

## Decisions the builder made

* The integrity gate treats a page as a course page from the route (`courseHome`, `assignment`) or a `/courses/<number>` address. Tool and quiz frames only suspend course pages, so the dashboard keeps its look.
* Drop rules count never drop and extra credit items in the group total they compare.
* The service worker now loads `selectors.js` and `route.js`, so it can refuse a quiz address.
* Settings version 7 adds `custom` and `profile`. Settings can never hold custom code, profiles, the background picture or fonts as top level keys. An import with a bad `data.profiles` fails as a whole.
* Custom CSS code is split in two files: `core/customCss.js` (what the first paint needs) and `options/customCssCheck.js` (checks and the rule count), to save core budget. Profiles are split the same way (`core/profiles.js` and `options/profileStore.js`).
* `@import` removal also drops at rules written with an escape, which could spell import.
* The page copy stays one flat object: the base css, custom CSS for the route it was built for, and up to 20 course looks, oldest dropped first.
* The custom CSS sheet always sits after the theme sheet.
* User script errors are taken from `onUserScriptMessage`, where Chrome sends them, as well as `onMessage`. The http quiz exclusion only exists in the test build.
* The JavaScript switch asks every time it is turned on, and new scripts start switched off.
* With no active profile there is nothing saved to compare against, so switching does not ask.
* Labels are "Profile title" and "Code title", because an older test looks for a box labelled Name.
* Chrome 158 in the test machine exposes the `browser` namespace, so `CO.ext` is not `chrome` there; the stand in API test covers both.
* Three tests were wrong and were fixed, not the code: the feeds list and the profile badges are now polled after a write (races), and the Back to top tool page test now expects no button at all.

## Commit

The last code commit before this report is `6dfa888`. The hash of the commit that adds this report is given in the hand over message.

## Corrections after Stage 7B

Some sentences above were found wrong by the third review and were fixed in the code in Stage 7B:

* The gate missed course addresses with ids like `12~345` or `sis_course_id:ABC`. It knows them now.
* Custom JavaScript did not use the gate and could step out of its wrapper. It is no longer registered; the service worker sends it with `userScripts.execute` only to a page whose gate is open (Chrome 135 or newer). It was still never run in a real browser.
* A settings import could switch custom scripts on without the question. Imports now keep the current switch.
* Master reset left cached Canvas data and the page copies on sites with no open tab. The cache is cleared now; the settings page says where a page copy can stay.
* A course profile can change colours, dark mode and most layout flags, but never custom CSS, privacy mode, focus mode or the main switch.
