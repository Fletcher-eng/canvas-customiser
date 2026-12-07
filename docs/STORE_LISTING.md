# Store listing

Draft text for the Chrome Web Store (and later addons.mozilla.org). Everything here must stay true of the code. Every feature listed here is built. Nothing was checked on a real Canvas, Firefox was never run, and custom scripts were never run in a real browser, so check the listing against your own testing before publishing.

## Single purpose statement

Lets a student change how Canvas LMS looks and is organised in their own browser: themes, dark mode, layout, dashboard widgets and a local grade calculator. Everything runs on the device.

## Name

* **Easel** (working name). Store title: "Easel for Canvas LMS".
* Alternative 1: **Paintbox for Canvas LMS**.
* Alternative 2: **Desk Tidy for Canvas LMS**.

Trademark note: Instructure owns the name Canvas. Use "for Canvas LMS" only as a description, never as the name itself, use no Canvas or Instructure logo, and say "not affiliated with Instructure" in the description. Search the store for each name before choosing, to avoid a clash.

## Short description (under 132 characters)

Themes, dark mode, widgets and grade tools for Canvas LMS, in your own browser. Free, no account, no tracking.

(110 characters.)

## Long description

Easel lets you make Canvas LMS look and work the way you like, in your own browser. It is free, needs no account, has no ads and does no tracking. Not affiliated with Instructure.

**Look**
* Your own colours for every part of the page, with a contrast report
* A gallery of sixty ready made themes to search, filter by tag, star, remix and share, plus a Surprise me button
* Make your own theme from one colour, readable in light and dark
* Your own saved themes, and theme files to share
* A Customise drawer that opens your settings right on the Canvas page
* Paste any colour codes and get a readable palette
* Course colours on course pages, if you want them: links take your colour for that course, readable in light and dark
* Gradient headers, a background picture with blur and tint, patterns and soft washes made from your colours, and fonts (from your computer or Google Fonts)

**Dark mode**
* Four styles: Dark, Dim, AMOLED black and Pastel dark
* Always on, or on a schedule (set times, your device, or sunset to sunrise)
* Keeps your school's colours on the main menu and buttons, so the logo still matches (you can turn this off)

**Dashboard widgets**
* Clock, Notes (with simple Markdown), Countdown, Courses, To do, Agenda, GPA, What if and Grade trend
* A Focus timer with focus phases, short and long breaks and one dot per session done today. It keeps time through a reload, and can chime softly when a phase ends (off by default)
* Move and resize them in edit mode, with the mouse or the keyboard
* An optional cat that walks along the bottom of the page

**Grades, on your device only**
* GPA with your own scale, credits and Honors or AP
* What if scores and the average you need for a target
* An optional daily grade history

**Calendar feeds**
* Add any iCal link, such as a Google Classroom calendar, to the Agenda and To do widgets

**Layout and privacy**
* Slim main menu, hide the logo, Help item, right side panel or breadcrumbs
* Focus mode and compact mode
* Privacy mode blurs your name, picture and grades on the pages Easel knows (not while safe mode is on). Check before you share.
* Search with Ctrl or Cmd plus K, rebindable shortcuts, a back to top button, Next due and Quick links widgets

**Power tools**
* Your own custom CSS, per page
* Your own custom JavaScript, off by default, through the browser's user scripts feature (Chrome 135 or newer). Easel ships no scripts and only runs code you typed or imported yourself
* Profiles you switch with one click, and a different look per course
* A master reset

**Safe by design**
* Switches itself off on quiz taking pages and on course pages that hold a quiz or tool frame, such as New Quizzes
* Only reads from Canvas, never changes anything there
* Nothing is sent to the developer or any company. Search words go only to your own school's Canvas site. Google font and calendar feed downloads happen only when you add them, each shown in a Network log
* Safe mode (popup, Alt+Shift+S, or easel_safe=1 in the address) turns everything off on every page until you switch it back

**Honest limits**
* Works on Canvas sites at an instructure.com address. Other school addresses work after you add them in settings and allow them.
* Canvas changes its pages often. Some parts may not be styled yet, and some selectors have not been checked on every school's Canvas.
* Grade numbers are an estimate. Your school's own rules can differ, and the What if widget warns when its number differs from Canvas.
* Made for Chrome and other Chromium browsers. A Firefox build exists but has not been tested in Firefox yet.

## Privacy practices answer sheet

| Question | Answer | Why |
| --- | --- | --- |
| Single purpose | The statement above | |
| Personally identifiable information | Not collected | Nothing is sent to the author or any server |
| Health, financial, authentication, personal communications, location | Not collected | Sunset times use a latitude and longitude typed by the student, kept on the device |
| Web history, user activity | Not collected | Pages are read on the device only, to restyle them |
| Website content | Not collected | Canvas pages and Canvas data are read on the device; nothing is transmitted to the developer or any third party, and search words go only to the student's own Canvas site |
| Sold to third parties | No | |
| Used for purposes unrelated to the single purpose | No | |
| Used for creditworthiness or lending | No | |
| Remote code | No | Every script is in the package |
| Permission justifications | See `docs/PERMISSIONS.md` | |
| Privacy policy link | PRIVACY POLICY LINK PLACEHOLDER (publish `docs/PRIVACY.md` and paste its address) | |

The data categories are ticked "not collected" because Chrome counts data as collected only when it leaves the device for the developer or someone else. Google font and calendar downloads go straight to the site the student picked, are switched on by the student, and carry no Canvas data.

## Store images (ready, Stage 13)

`docs/store/` holds finished images, all of the mock Canvas the tests use with made up course names, never a real school (see `docs/store/README.md`; remake them with `node tests/helpers/storeAssets.js`):

* Five 1280 by 800 screenshots, each in light and dark, with a caption bar: the dashboard with the Calm top band, the right rail To do with class rings, the theme gallery, the Customise drawer over Canvas, and Privacy mode.
* `promoTile.png` (440 by 280) and `marquee.png` (1400 by 560).
* `before.png` and `after.png`: the same mock dashboard without and with Easel.

The store shows at most five screenshots, so pick the light set, the dark set or a mix. They show a mock Canvas, so the real submission should use shots of the real Canvas taken as below, with names and grades covered.

## Screenshots to take on a real Canvas (1280 by 800)

Before each one, turn on Privacy mode or use a test account, and check that no real name, picture, grade or course name a classmate could know is visible.

1. The dashboard with a ready made theme and the starter widgets (Clock, Courses, To do, Notes).
2. The same dashboard in dark mode (Dim or Dark), to show dark mode.
3. Edit mode, with one widget being moved and the Add widget list open.
4. The What if and GPA widgets with made up scores.
5. The settings page, Themes and Look sections, with a gradient header and a background picture.
6. The Agenda widget with a calendar feed, plus the popup open beside it.

## Keywords

Canvas LMS, dark mode, theme, student, dashboard, widgets, GPA, grade calculator, to do, calendar, Google Classroom, focus mode.

## Category

Education (Chrome Web Store: Productivity is the fallback if Education is not offered).

## Links

* Support: SUPPORT LINK PLACEHOLDER
* Source code: SOURCE LINK PLACEHOLDER
* Privacy policy: PRIVACY POLICY LINK PLACEHOLDER
