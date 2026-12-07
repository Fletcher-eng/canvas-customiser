# Manual test checklist for a real Canvas

The automatic tests run on fake Canvas pages on this computer. Only you can check the real thing. Work down this list on your own Canvas, tick each line, and write anything odd in the last section.

Tips:

* Use your normal school Canvas, logged in as yourself.
* Turn on Privacy mode before you take any screenshot to send back.
* If a page looks broken, turn on Safe mode in the popup (or press Alt+Shift+S, or add `?easel_safe=1` to the address), then note what you saw.
* Lines marked "unverified" check a guess the builder could not test. They matter most.
* Nothing in this list was ever checked on a real Canvas. Firefox was never run, and custom scripts were never run in a real browser.

## 1. Install and load

| Check | Expected | Done |
| --- | --- | --- |
| Run `npm run build`, open `chrome://extensions`, turn on Developer mode, Load unpacked, pick `dist/chrome` | Easel appears with no red error | [ ] |
| Pin Easel and click its icon | The popup opens with Safe mode, Dark mode, Privacy, Focus, Compact, Show widgets | [ ] |
| Click Open settings | The settings page opens in a tab | [ ] |
| Open your Canvas dashboard | The page loads normally, no error banner | [ ] |
| If your Canvas address does not end in instructure.com: add it under School domains, allow it, reload | Easel works on your address too | [ ] |
| Popup, Page health list | Most features say OK; note any that say "Not working here" and what it could not find | [ ] |
| Run `docs/phase0/probeAll.js` on the dashboard, a course page and the grades page and send back the output | Output has field names only, no names or grades | [ ] |

## 2. Dashboard widgets

| Check | Expected | Done |
| --- | --- | --- |
| Click "Add a starter set" in the dock (bottom right) | Clock, Next due, To do and Courses appear in a row at the top of the dashboard | [ ] |
| Look at the Dashboard heading and your course cards | They start below the widgets, about 20 px under the last row, and nothing is hidden underneath (unverified: the real `#content` markup) | [ ] |
| Settings, Widgets and pet, switch off "Push Canvas content below widgets" | The dashboard moves back up and the widgets sit over it; switch it on again | [ ] |
| Customise widgets, drag a widget by its header | A blue target cell shows where it will land, the other widgets slide out of the way, and it snaps into the grid; it stays there after a reload | [ ] |
| Drag the corner grip | It grows in whole cells and a "4 by 3" label shows; it cannot shrink below its smallest size | [ ] |
| With the move button focused, use arrow keys and Shift plus arrows | It moves one cell or grows one cell; Escape leaves Customise mode | [ ] |
| Press Escape in the middle of a drag | The widget goes back where it was | [ ] |
| Make the window narrower than about 1000 px, then about 640 px | Six columns, then one column with the widgets stacked; in one column the up and down buttons move a widget | [ ] |
| Widget density in settings (Cosy, Comfortable, Roomy) | Rows and gaps get smaller or bigger | [ ] |
| Fine tune, Motion: Widget motion set to Off, and your computer's reduce motion setting | Nothing slides, counts or pulses; with reduce motion on, even Vivid is still | [ ] |
| Widgets do not cover Canvas pop ups (open the account menu, a date picker, a dialog) | Canvas pop ups show above widgets (unverified: widgets sit at z index 1000) | [ ] |
| Collapse and expand Canvas's main menu, and open the dashboard's card or list view | The widgets stay lined up with the dashboard content | [ ] |
| Customise widgets, Starter layouts, Right rail | Next due and To do sit in a column at the right; the dashboard cards make room and nothing is covered (unverified: the right padding of `#content` on your Canvas) | [ ] |
| With the rail, show and hide Canvas's right side panel (Layout, "Hide the right side panel") | The rail sits beside the content in both cases and never covers the panel | [ ] |
| With the rail, scroll a long dashboard | The rail stays in view and stops at the end of the content, without jumping | [ ] |
| With the rail, make the window narrower than 1000 px | The rail widgets move into the band at the top, two across; widen it again and they go back | [ ] |
| Customise: drag To do from the band to the rail, then press its "Move to main area" button | It moves each time and stays there after a reload | [ ] |
| Settings, Widgets and pet, Fine tune, Surface: try every Corners and Style choice | The sample and the dashboard widgets follow; Glass looks solid when the system asks for less transparency | [ ] |
| First look at the dashboard after updating | Quiet widgets: small titles, grey line icons, no coloured stripes, no rings, nothing moving after a short fade; only overdue (red) and due today (amber) have coloured chips | [ ] |
| Settings, Widget look: click each of Calm, Minimal, Cosy, Vivid and Glass | The sample and the open dashboard change at once; Vivid brings back chips, stripes, rings and full motion | [ ] |
| Fine tune: change one thing (for example Header style to Full bar) | The dashboard follows; "Current look" says Custom; clicking a look card puts the whole look back | [ ] |
| Export look, then pick another look and Import look with that file | The exported look comes back | [ ] |
| Fine tune, Rail, Rail side Left (with the Right rail starter) | The rail moves to the left of the content and nothing is covered | [ ] |
| Open the popup on your dashboard | "Layout check" says Widgets fit or Adjusted spacing (unverified: the real `#content` markup). If it says overlay or could not find the content area, press Copy layout report and send the text; it has no names or addresses | [ ] |
| A widget's gear: give it its own title, hide its title, give it its own accent colour | Only that widget changes; a hidden title shows when you point at the widget | [ ] |
| A widget's gear, Look: give one widget other corners and style | Only that widget changes; "Match the rest" brings it back | [ ] |
| To do: try Show as list, cards and chips, and each Check box shape | The list follows each choice; groups say Overdue, Today, Tomorrow, This week and Later with a count | [ ] |
| To do: point at a row, then tab to it | A preview with the course, due time, kind and points shows, and Escape closes it | [ ] |
| To do gear: press "Add class progress" (Stage 11) | A row of small rings, one per class with work this week, shows above the list, in each course's colour | [ ] |
| Class progress: compare each ring with Canvas | "Biology: 3 of 5 done this week" matches what you handed in or ticked; missing work from before the week counts too (unverified: the planner's `submissions` and `missing` fields on your Canvas) | [ ] |
| Class progress: try each Ring style (ring, donut, square, bar, dots, none) and each Timeframe | Each one draws cleanly at 225 px wide and wider; dots turn into a bar above ten items | [ ] |
| Class progress: click a class, then click it again | Only that class's tasks show, then all of them again | [ ] |
| To do gear: Group by class, and Due format "Date and time" | Headings are class names; due times show as dates | [ ] |
| To do gear: switch on Streak | "Streak: 0 days, start fresh any time" at first; it grows on days everything due was done, holds on days nothing was due, and Reset puts it back | [ ] |
| Clock: try 12 hour, seconds and date | The clock follows each setting | [ ] |
| Notes: type `# Title`, `* item`, `* [ ] box`, `**bold**`, Done | It shows as formatted text | [ ] |
| Countdown: pick a date | It counts down; it says Done at the time | [ ] |
| Courses: compare with your Canvas cards | Same courses, colours and nicknames; hidden grades say Hidden | [ ] |
| Settings, Per course: type a name in "Show as" for one course | The Courses widget, the To do strip and Ctrl+K search show your name; clear it and Canvas's nickname comes back | [ ] |
| Settings, Per course: Choose a picture for a course (a photo from your phone is fine) | Its card in the Courses widget shows the picture across the top; Remove takes it away; the line under the table says how much of 400 KB is used. Canvas's own dashboard cards do not change (on purpose) | [ ] |
| Courses gear: Show grade "When you point at a card" | Grades show only when you point at a card or tab to it, and stay blurred in privacy mode | [ ] |
| Log out, log in as someone else on the same browser (a parent or friend), open the dashboard within five minutes | Their courses and grades show, never yours (unverified: the `/api/v1/users/self` answer on your Canvas) | [ ] |
| To do: compare with the Canvas planner or To Do list | Same items and due dates, overdue first (unverified: the planner item shape) | [ ] |
| To do: tick an item, then look in Canvas | It hides in Easel only; Canvas is unchanged | [ ] |
| Agenda: with a feed added (section 6) | Today, Tomorrow and the next days, in your time zone | [ ] |
| The cat: Settings, Widgets and pet, Show the cat | It walks, sits and sleeps; never on a quiz page | [ ] |
| Move to another page inside Canvas without reloading (new dashboard) | Widgets come back within about a second | [ ] |
| Next due and Quick links widgets | Next due shows countdowns; Quick links opens your links | [ ] |
| Focus timer: Add widget, Focus timer, then Start | 25:00 counts down in the ring; the phase says Focus; Start becomes Pause | [ ] |
| Focus timer: Pause, wait a minute, Start | The time held still while paused and carries on from there | [ ] |
| Focus timer: start a focus phase, reload the page, then close the tab and come back a few minutes later | The time is still right each time (it comes from the saved end time) | [ ] |
| Focus timer gear: Focus minutes 1, Start, wait | After a minute it says Focus done, Short break is next, and a dot appears | [ ] |
| Focus timer gear: Chime when a phase ends, Start the next phase by itself, Focus minutes 1 | A soft tone when the minute ends, and the break starts by itself | [ ] |
| Focus timer: start a 1 minute focus, switch to another tab for 5 minutes, come back | It says Focus done, a dot appears and the chime (if on) sounds when you come back | [ ] |
| Focus timer: start a 1 minute focus, close the tab, open the dashboard again 15 minutes later | It is back at Ready and counted nothing; within 10 minutes it shows Focus done | [ ] |
| Focus timer: one real 25 minute session, started at the same moment as a phone timer, with the widget set to show everywhere; go to a course page and back during it (unverified by the builder) | It ends within a second or two of the phone timer, the time is right on the course page and back on the dashboard, and the dot count starts again the next day | [ ] |
| Focus timer: make it 2 by 2 in edit mode | The time, the phase, Start or Pause and Reset still show without a scroll bar (Skip only when there is room) | [ ] |
| If you use a screen reader: Next due, two Notes widgets, the dock | Next due says "Due in 2 days 4 hours"; the Notes widgets are called Notes and Notes 2; the dock is a group (no real screen reader was run) | [ ] |

## 3. Dark mode

| Check | Expected | Done |
| --- | --- | --- |
| Popup, Dark mode On, for each style: Dark, Dim, AMOLED black, Pastel dark | The whole page turns dark and text stays readable | [ ] |
| Dark mode on, for each style | The main menu, its icons, the logo and primary buttons keep the school's colours and the logo matches the menu (unverified: real brand variables and logo images) | [ ] |
| Settings, Appearance, switch off Keep my school's colours | The menu and primary buttons turn dark too | [ ] |
| Reload a dark page five times | No white flash before it turns dark (unverified: no flash on reload on a real network) | [ ] |
| Look at forms, buttons, dialogs, tables and the rich text editor toolbar | All dark and readable (unverified: every dark selector is derived) | [ ] |
| Look at newer React parts: the new assignment view, pop up menus, the new dashboard | Dark, maybe a moment late (unverified: the runtime darkening pass on React areas) | [ ] |
| Find a white box that stays white, switch off Darken hard coded areas | Note which box; the page should still be usable | [ ] |
| An external tool in a frame (for example a video or a publisher tool) | Inverted to look dark; photos may look odd. Darken external tools off turns it off | [ ] |
| Settings, Appearance, Schedule between set times (for example now until in two minutes) | It turns dark and back at those times | [ ] |
| Schedule from sunset to sunrise with your latitude and longitude | It follows sunset; the numbers stay on the device | [ ] |

## 4. Themes and look

| Check | Expected | Done |
| --- | --- | --- |
| Themes, Use on each ready made theme | The page changes at once; text stays readable | [ ] |
| Main menu links, icons and the links inside page content | All take the theme colour (unverified: `globalNavLinks`, `globalNavIcons`, `contentLinks`) | [ ] |
| Buttons that Canvas builds as links | Note any that look wrong after painting | [ ] |
| Save current look as a theme, Export, then Import theme file | The theme comes back the same | [ ] |
| Paste colours, Preview, Use these colours | All 16 colour roles fill and stay readable | [ ] |
| Look, Gradient header, on the main menu | The menu shows the gradient (unverified: main menu gradient target) | [ ] |
| Look, Background image, with blur and tint | The picture shows behind content; note any white part covering it (unverified: see through wrappers) | [ ] |
| Look, Font: a font on your computer, then a Google font with Download and use | Chrome asks first; the font changes; Network log lists the download (unverified: font targets) | [ ] |
| Themes gallery: search, a tag chip, Favourites, Show all, Surprise me then Undo | Cards filter at once; the count line matches; Undo brings the old theme back | [ ] |
| Gallery: Use, Remix, Share code on one card | Use paints Canvas; Remix opens a copy to edit; Share code fills the code box and the clipboard | [ ] |
| Customise button on the dashboard (Stage 12) | A drawer opens on the right with the settings inside in under 2 seconds; changing a colour paints the page behind it. If a small window opens instead, note it: the frame was blocked on your Canvas | [ ] |
| Customise from the popup, and with Canvas in dark mode | Same drawer; it is dark when Canvas is dark; Escape and Close shut it | [ ] |
| Customise on a quiz or New Quiz page | Nothing opens | [ ] |
| Themes, Make your own theme (Stage 13): pick a colour, try each mood, Use now | Canvas takes the colours at once; switch your device to dark and back: both stay readable | [ ] |
| Theme maker: Save to My themes, then Start from this on a gallery card | The saved theme shows in My themes; Start from this fills the maker with that theme's colours | [ ] |
| Look, Or pick a pattern: Dots, then a wash, then Strength Subtle and Bold | The pattern shows behind content and text stays readable (unverified: see through wrappers, as for a picture); Remove image clears it | [ ] |
| Gallery with sixty themes, a light and dark pair on a dark device | The dark version is used when your device or schedule is dark | [ ] |
| To do, class progress shape Rings | One ring per class around a centre number; each ring's button reads the whole sentence | [ ] |
| Look, Course colours (Stage 14): switch on "Use each course's colour on its pages", then open two courses with different colours | Links in each course's page content take that course's colour (the dot in the Courses widget), darkened or lightened just enough to read. The main menu, its icons and badges, your school's logo and the breadcrumbs keep their colours. Buttons change too only with Keep my school's colours off (unverified: `contentLinks`, `primaryButtons` inside `#wrapper.ic-Layout-wrapper`) | [ ] |
| Course colours on a quiz, a New Quiz and a course page with a tool, and with Canvas in dark mode | Nothing of Easel's on quiz and tool pages; in dark mode the links stay readable; the popup's health report says "Course colour used" on a course page | [ ] |
| Look, Text size above 100% | Text grows; check that pop ups and menus still open in the right place | [ ] |

## 5. Grades

| Check | Expected | Done |
| --- | --- | --- |
| Add the GPA widget, set credits and Honors or AP in Grades | The GPA uses your scale; courses with no grade are left out | [ ] |
| Work out one course GPA by hand | It matches the widget | [ ] |
| Add What if, pick a course | Each assignment shows its real score (unverified: assignment groups shape) | [ ] |
| Compare What if's percent with your Canvas grades page | Within 0.5; if not, a warning shows. Note the course and why (late rules, drops, grading periods) | [ ] |
| Type a target percent | It shows the average you need on the work left | [ ] |
| Switch on grade history, open the dashboard on two days, add Grade trend | One point a day per course | [ ] |

## 6. Calendar feed

| Check | Expected | Done |
| --- | --- | --- |
| Copy your Google Classroom calendar's Secret address in iCal format (see `docs/PHASE4_REPORT.md`) | You have a link starting with https | [ ] |
| Calendar feeds, Feed title, paste the link, Add feed, allow the site | The list shows the title, the site and when it loaded | [ ] |
| Agenda and To do | Classroom due dates appear, tagged Calendar, at the right times | [ ] |
| Network log | Lists the feed site, never the full link | [ ] |
| Remove the feed | It leaves the Agenda and the list | [ ] |
| Add a feed again, then Delete all calendar links and answer OK | Every link and its events are gone, and it says so | [ ] |

## 7. Layout and privacy

| Check | Expected | Done |
| --- | --- | --- |
| Layout, Slim main menu | Only icons; the page content moves left to fit with no gap and no overlap (unverified: the margin is a guess) | [ ] |
| Hide the school logo, Help item, right side panel, breadcrumbs, one at a time | Only that part goes; the page still scrolls (unverified: layout rules) | [ ] |
| With an Easel To do widget on the dashboard, Layout, "Hide Canvas's own To Do list" (Stage 11) | Canvas's To Do list on the right goes; remove the Easel To do and it comes back. If it stays, the popup's Layout check line says "Could not find Canvas's To Do": copy the layout report and send it (unverified: Canvas's To Do markup, especially on the new dashboard) | [ ] |
| Popup, Focus mode | Only the content shows, centred; an "Exit focus mode" button shows (unverified: layout rules) | [ ] |
| Press Escape, or click Exit focus mode | Everything comes back | [ ] |
| In focus mode, type in a Canvas search or filter box and press Escape | Focus mode stays on | [ ] |
| Popup, Compact mode on a course page and a table page | Less spacing, nothing cut off | [ ] |
| Back to top button | Shows after you scroll down; brings you back up | [ ] |
| Popup, Privacy mode | Your name, avatar and grades on the grades page are blurred, including the Total line in the right column (unverified: privacy blur targets, the total was added as a guess) | [ ] |
| Popup with Safe mode on and Privacy mode on | The popup says privacy mode is paused by safe mode | [ ] |
| Privacy mode on the dashboard with Courses and GPA | Grade badges and the GPA are blurred, course names are not | [ ] |
| Privacy mode, find any name or grade still visible | Note where. Names inside to do titles are known not to be blurred | [ ] |
| The dock shows "Privacy mode on" while it is on | The note is visible | [ ] |

## 8. Search and shortcuts

| Check | Expected | Done |
| --- | --- | --- |
| Press Ctrl+K (Cmd+K on a Mac) on the dashboard | The search box opens | [ ] |
| Type a few letters | The line under the list says how many results there are | [ ] |
| With dark mode on a schedule, open search and type dark | No "Turn dark mode" action shows, so the schedule is kept | [ ] |
| Type part of a course name, Enter | That course opens | [ ] |
| On a course page, type part of an assignment name | It appears after a short pause | [ ] |
| Press Ctrl+K while typing in a comment box or the rich text editor | Search does not open | [ ] |
| Alt+P, Alt+F, Alt+E | Privacy, focus and edit mode toggle | [ ] |
| Settings, Shortcuts, Change one, then use it | The new keys work without a reload | [ ] |
| Try to set a shortcut to Ctrl+C | It is refused: that combo belongs to the browser | [ ] |
| Press Ctrl+K and Alt+F on a New Quiz assignment page | Nothing happens | [ ] |
| Use the shortcuts with a non QWERTY keyboard layout (Dvorak, AZERTY) | Only the keys shown in settings work | [ ] |

## 9. Custom CSS

| Check | Expected | Done |
| --- | --- | --- |
| New snippet `body { outline: 3px solid red; }` for the Dashboard only | Red outline on the dashboard, not on a course page | [ ] |
| Turn the snippet off, then the master switch off | The outline goes each time, without a reload | [ ] |
| Open a quiz | No custom CSS on the quiz | [ ] |

## 10. Custom JavaScript

| Check | Expected | Done |
| --- | --- | --- |
| Settings, Custom JavaScript, read the status panel | It says what to do next, never blank | [ ] |
| Click "Allow custom scripts" | Chrome asks for the user scripts permission | [ ] |
| Chrome 138 or newer: open `chrome://extensions`, click Details on Easel, turn on "Allow User Scripts", come back and press "Check again" | The panel says ready | [ ] |
| Older Chrome: turn on Developer mode on `chrome://extensions` instead | The panel says ready | [ ] |
| Turn on the master switch | A warning asks you to confirm first | [ ] |
| Save a script `document.title = "Easel test";` for every page, reload | The tab title changes (unverified: real user script runs were never tested in a browser, and need Chrome 135 or newer) | [ ] |
| Save a script with an error, reload | The error shows under Last errors; the rest of Easel still works | [ ] |
| Open a quiz, and a New Quiz assignment | The script does not run there | [ ] |

## 11. Profiles and per course

| Check | Expected | Done |
| --- | --- | --- |
| Save a light profile and a dark profile, switch in the popup | The open tab repaints at once | [ ] |
| Import a settings file that has profiles while you have saved ones | It asks before replacing your profiles; Cancel changes nothing | [ ] |
| Change a colour, then switch | It warns about unsaved changes first | [ ] |
| Map the dark profile to one course | That course is dark, others and the dashboard are not, with no flash | [ ] |
| Themes, Copy theme code; paste it on another computer or after Reset everything, Check code, Use this theme | It lists what changes and asks first; then the colours match. The code has no course names in it | [ ] |
| Widget look, Share with a code: the same with a look code | The look comes back | [ ] |
| After installing, open Settings (Stage 11) | A quiet "New to Easel?" banner offers Quick setup; Apply sets the look, dark mode, starter layout and school colours; it never comes back by itself; the popup's "Set up Easel" opens it again; Reset everything brings the banner back | [ ] |

## 12. Resets and safe mode

| Check | Expected | Done |
| --- | --- | --- |
| Popup, Safe mode on | Every Easel change goes away on every tab | [ ] |
| Safe mode off | Everything comes back | [ ] |
| Alt+Shift+S on a Canvas page | Safe mode toggles | [ ] |
| Add `?easel_safe=1` to a Canvas address | Easel turns off on every page until you switch safe mode off again | [ ] |
| Open a quiz (taking it, the page ending in `/take`), also a New Quiz | Easel does nothing at all there (unverified: New Quizzes were never checked) | [ ] |
| Open a New Quiz in a course whose address has a `~` or `sis_course_id:` in it | Easel does nothing at all there | [ ] |
| Settings, Backup, Reset everything | It says calendar links are deleted too; settings go back to the start, the feed list is empty, and a backup is kept | [ ] |
| Master reset: type RESET | Every Easel key is cleared; Easel works like a new install | [ ] |
| On a mapped course with focus mode in its profile, press Exit focus mode | Focus mode leaves (course profiles never change focus or privacy) | [ ] |
| A calendar feed whose link redirects to the same site | It loads (unverified on real calendar sites) | [ ] |

## 13. What looked wrong

Write anything odd here: the page, what you did, what you saw, and a screenshot with Privacy mode on.

*
*
*
