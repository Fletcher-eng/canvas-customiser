# Stage 4 report: grade tools and calendar feeds

Stage 4 is built. Easel now has three grade widgets and can show any calendar that gives an iCal link, including Google Classroom.

## What was built

* Settings version 5. It adds a `grades` block (scale, letter cutoffs, custom points, credits and level per course, the history switch) and a `feeds` list (id, name, on or off). Older settings and older export files still load, through a real migration.
* Grade maths in `src/grades/calc.js`: points and weights like Canvas, drop lowest, drop highest, never drop, excused work, ungraded work, extra credit, a target finder and a GPA.
* GPA widget: a GPA from the course list Canvas already sends, with your credits and honors or AP.
* What if widget: pick one course, type scores, see the new percent and letter at once, and find the average you need for a target.
* Grade trend widget: a line of your own daily percentages, only if you switch on grade history.
* Calendar feeds: add an iCal link in settings. Only the service worker downloads it, after you allow that site, and every download is in the Network log.
* Agenda widget: the next days from your feeds and the Canvas planner, by day, in your own time zone.
* The to do widget can now list feed events too, tagged Calendar.

## How to use each tool

All settings are on the settings page (click the Easel icon, then Open settings). Widgets are added on the dashboard with Edit widgets, then Add widget.

* Grades section: pick a GPA scale (4.0, 4.33, 5 point or Custom). Change a letter cutoff if your school uses different ones; a cutoff higher than the letter above it is refused. For Custom, type the points for each letter. Set credits and Regular, Honors or AP for each course (courses show once you have opened your dashboard). Reset grade settings puts it all back.
* GPA: shows the GPA, the credits and a row per course. Courses whose teacher hides grades, or with no grade yet, say No grade and are left out. Its settings let you pick Current or Final and another scale.
* What if: pick a course. Each assignment has a box with its real score. Type a score to see the new percent. Empty a box to go back. Reset what ifs clears them. Type a target percent, or pick a target letter, to see the average you need on the work still to be graded. If our number and Canvas's own number differ by more than 0.5, a warning says so.
* Grade trend: switch on "Save a daily grade history on this device" in Grades first. Each day you open Canvas with the Courses or GPA widget, one percentage per course is saved, with no names. The widget shows one course or the average of all. Delete grade history removes it all.
* Calendar feeds: type a title and paste the link, then Add feed. Chrome asks to allow that site. The list shows the title, the site and when it last loaded, with a switch, Refresh now and Remove.
* Agenda: shows Today, Tomorrow and the next days. Its settings set how many days, whether to show Canvas items, feeds, and a 12 hour clock.

## How to get the Google Classroom calendar link

1. Open Google Calendar on a computer (not the phone app).
2. Click the gear, then Settings.
3. On the left, under Settings for my calendars, click your class calendar.
4. Open Integrate calendar.
5. Copy the Secret address in iCal format.
6. Paste it into Calendar feeds in Easel's settings.

Google Classroom puts assignment due dates on the class calendar, so they appear in the Agenda and the to do list. The link works like a password: anyone with it can read that calendar. Easel keeps it only in `storage.local` under `feedSecrets`, never in settings, exports, the Network log, error messages, the page or the console, and never shows it again. If you think someone saw it, reset it in Google Calendar and add the new one.

## Test results

From the final build, on 2026-12-02:

* `npm test`: 356 passed, 0 failed.
* `npm run test:int`: 111 passed, 0 failed, run twice with the same result.
* `npm run build`: package 434.3 KB of 1 MB, core scripts 102.2 KB of 150 KB, lazy modules 182.1 KB of 300 KB. The lazy limit was raised from 250 KB to 300 KB in `tools/build.mjs`, as the plan asked.

## What could break

* The assignment group and submission shapes are documented by Canvas but not checked on your Canvas. `src/grades/data.js` reads them defensively. The grade maths is not confirmed against a real school, which is why the What if widget compares itself with Canvas's own score.
* Schools can use rules Easel does not know: late penalties, missing work counted as zero by policy, grading periods, letter grade only assignments, pass or fail work, and custom rules. The mismatch warning is the sign of this.
* Drop rules: Canvas picks drops to give the best total, which can differ from dropping the lowest percentages one by one, as Easel does. With different point totals in one group the two can disagree.
* The mismatch warning uses the current score only. Final view what ifs are not compared.
* Feeds that redirect are refused. In Chrome every redirect looks the same to the extension, so even a redirect to the same site is refused. A feed that moves needs its new link.
* Feeds that expire, or a link Google resets, give "The calendar was not found" or "refused". Google could also change how its calendar links work.
* The time zone for feed times comes from the browser. All day events are placed by the service worker's local date, which is the same as the page's in a normal browser.
* Repeating events support daily, weekly (with days of the week) and monthly on the same day number, with interval, count, until and skipped dates. Other repeats show only their first time.

## Known gaps

No writing back to feeds, no Canvas planner overrides, no drag order of courses, no grading period selection, no yearly repeats, no feed colour choice, and fonts and pictures from Stage 3B are unchanged.

## Decisions the builder made

* Settings never keep a top level `feedSecrets`, `feedEvents` or `gradeHistory` key, so a settings file can never carry or write them. A feed entry with a `url` field loses it and reports `feeds[i].url`, which also makes that import fail as a whole, the same as any bad field.
* Custom points start as the 4.0 table, so switching to Custom changes nothing until you edit it.
* When every group weight is zero, the plain points total is used. Drops never remove extra credit and always keep one assignment. A what if box left empty means "not graded yet".
* The grade files ride in the existing widgets lazy module rather than a separate "grades" module, so the grade widgets appear in Add widget like the others.
* The GPA widget has a Scale select in its settings, because the plan's empty default could not otherwise be changed.
* What if scores live in the widget's own data, which is now left out of exports, because they are grades. Picking another course clears them.
* The Grade trend and What if widgets keep the chosen course in their own data with a select inside the widget, since widget settings cannot list your courses.
* History saves Canvas's current score only, never a hidden grade. A 41st course is skipped.
* The ICS reader also handles a changed single occurrence (RECURRENCE-ID), daily repeats limited to some weekdays, and skips nested parts such as alarms. A repeat is walked at most 10000 steps and jumps straight to the window when it has no count.
* Missing permission gives a plain sentence and the code `permission`, not the bare words "needs permission".
* Feed refreshes run one at a time in the service worker, so the agenda, the to do list and the settings page never download the same feed twice at once.
* A feed whose first download fails is removed again, so a wrong link never sits in storage. The link stays in the (hidden) box so it can be fixed.
* The feed title box is labelled "Feed title", because "Feed name" clashed with the pet's Name box in an older test.
* Feed links may include a port. Hosts that are number addresses, `localhost`, or end in `.local`, `.localhost`, `.internal`, `.lan`, `.home.arpa` or `.intranet` are refused.
* The to do widget leaves out feed events that ended more than an hour ago, and an all day event is due at 23:59 on its day.
* The test build adds `https://feeds.myschool.test/*` for the mock calendar, and the browser tests start Chromium with `--ignore-certificate-errors`, because the service worker's own downloads ignore Playwright's page setting for the throwaway certificate. `launch` can also take a time zone.
* The stale data test counts requests that reach the mock calendar, rather than messages.

## Notes on the tests

* The unit tests for every task were seen failing before their code existed. The browser tests for the What if widget, the trend widget, calendar feeds and the agenda first ran against missing code and failed. The GPA, history, feed and agenda browser tests were also run once against a deliberate break (credits ignored, history always on, the link written to the console, times shown in UTC, feed rows dropped from the to do list), and each break was caught.
* One agenda test helper had a race: a redraw could detach a row while it was being read. The helper now reads only rows still on the page. This was a test problem, not an extension one.
* There was no separate reviewer for this build, so the final review was a self review. It found one real problem, What if scores going into exports, which is fixed with a test.

## Commit

The last commit of this stage is the one that adds this report, on branch `claude/upbeat-fermat-3rie3e`. Its hash is given in the hand over message.
