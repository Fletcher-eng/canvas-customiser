# Accessibility findings

**Status after Stage 8:** every problem is fixed. `KNOWN_PROBLEMS` is empty and the audit passes. Problems 8 and 10 to 14 were found by reading the code; Stage 8 added a check for each to `tests/helpers/a11y.js` (live regions that hold a whole list, `aria-label` on a plain element, a toolbar with no arrow keys, two regions with one name) or a browser test (the Move tool keys, the search result count), saw it fail, then fixed the code. Problem 15 needs no fix (the cat is decoration); the pet is now audited and has no problems. The audit now also walks the Stage 6 screens with real content in them: the custom CSS and JavaScript editors with saved items and an error, profiles with a Modified badge, a per course look, master reset with RESET typed, the backup row, and the popup's profile list, in light and dark.

This is the audit of every Easel screen that exists today (Stage 5 code). Nothing in `src/` was changed. The final stage fixes these, and removes each fixed id from `KNOWN_PROBLEMS` in `tests/integration/a11y.test.js`.

## How it was checked

* `tests/helpers/a11y.js` is the checker. It runs inside the page, also inside open shadow roots, and checks names, labels, images, roles, `tabindex`, a Tab walk of up to 200 presses (every control reached, focus visible, focus never stuck), target size (24 by 24 with the WCAG spacing exception), heading levels and `lang` on extension pages, and text contrast with the real maths from `src/core/colour.js`.
* `tests/integration/a11y.test.js` proves the checker works on a bad page and a good page, then audits: the popup (light and dark), every options section one at a time (light, and the whole page dark), the widget dock, edit mode, the palette, every widget type with mock data and with its gear form open, the search dialog, Exit focus mode, Back to top, and Easel's interface in light, the four dark presets and the High contrast stock theme (light and dark). A last part drives the panels with the keyboard and checks where the focus lands when each one closes.
* The test passes when the problems found are exactly `KNOWN_PROBLEMS`: 44 ids, which are the 8 tested problems below. Seven more problems were found by reading the code; they are marked "not tested".

Good news first: the popup and the settings page had no problems in light or dark. Every control there has a name and a label, the Tab walk reaches everything with a visible focus ring, headings do not skip, and every text passes contrast.

## Blocks use

### 1. Next due titles are almost invisible in dark mode and High contrast (fixed in Stage 7B)

* **Screen:** Next due widget, in every dark preset and in the High contrast theme (light and dark).
* **Element:** each assignment title link, `a.dueTitle`.
* **Rule:** contrast. The link keeps the browser's default blue `#0000ee`, so it shows dark blue on a dark surface: 1.37 (Dim), 1.64 (Pastel), 1.69 (Dark), 2.11 (AMOLED), 2.23 (High contrast). It needs 4.5.
* **Why it matters:** a student with low vision, or anyone in a bright room, cannot read what is due next. This is the widget's whole job.
* **Fix:** `src/widgets/styles.js`. The link colour rules list `.notes a,.todo a`, `.agenda a` and `.linkList a`, but not the Next due list. Add `".dueList a{color:" + LINK + "}"`. Safer still, add one rule near the top, `"a{color:" + LINK + "}"`, so no future widget can fall back to the browser blue.
* **Ids:** `<look> | contrast | widget nextDue a.dueTitle` and `<look> editing | contrast | widget nextDue a.dueTitle` for the looks `dark dark`, `dark dim`, `dark amoled`, `dark pastel`, `high contrast`, `high contrast dark` (12 ids).

## Hard to use

### 2. The Overdue badge is white on light red in dark mode and High contrast (fixed in Stage 7B)

* **Screen:** To do and Next due widgets, every dark preset and High contrast.
* **Element:** `span.badge` in a row with the class `urgency-overdue`.
* **Rule:** contrast. White text on the dark preset's danger colour: 1.91 (Pastel), 2.28 (Dim), 2.52 (Dark), 2.78 (AMOLED), 2.96 (High contrast). It needs 4.5. In light mode it passes.
* **Why it matters:** "Overdue" is the most important word in the list, and it is the hardest one to read.
* **Fix:** `src/widgets/styles.js`, the rule `.urgency-overdue .badge{background:DANGER;color:#ffffff;...}`. Change `color:#ffffff` to `color:var(--co-bg, #ffffff)`. Dark presets have a light danger colour and a dark page colour, light themes the other way round, so the page colour contrasts well with the danger colour in all four presets and High contrast (for example `#15191d` on `#ff7b72` is about 7.0, white on `#c23c2d` is about 5.3).
* **Ids:** `<look> | contrast | widget todo span.badge`, `<look> | contrast | widget nextDue span.badge` and the same with `editing`, for the six looks above (24 ids).

### 3. After Done in the gear form, the focus is lost (fixed in Stage 7B)

* **Screen:** edit mode, any widget's gear form.
* **Element:** the Done button.
* **Rule:** focus return. `closeForm` removes the form, and the focus that was inside it falls to the page body.
* **Why it matters:** a keyboard user is thrown back to the top of the page and must Tab through all of Canvas to get back to the widget. A screen reader says nothing useful.
* **Fix:** `src/widgets/editMode.js`, `closeForm(rec)`. Before `rec.form.remove()`, remember `const had = rec.form.contains(api.root.activeElement)`; after it, `if (had && rec.gear) rec.gear.focus()`.
* **Id:** `focus return | focusReturn | gear form Done`.

### 4. Escape in the gear form leaves edit mode completely (fixed in Stage 7B)

* **Screen:** edit mode, any gear form.
* **Rule:** Escape and focus return. The edit mode Escape listener is on the document in the capture phase, so it runs before anything in the form and closes edit mode, the form and every tool button at once. The focus then falls to the body.
* **Why it matters:** the usual meaning of Escape is "close the thing I am in". A keyboard user who only wanted to close the form loses edit mode and their place.
* **Fix:** `src/widgets/editMode.js`, the `onKey` function made in `enter()`. Before calling `exit()`, close the innermost open panel instead: if the palette is open, `closePalette()` and `dock.add.focus()`; else if a box has `rec.form` and the form contains `api.root.activeElement`, `closeForm(rec)` and `rec.gear.focus()`; only otherwise `exit()`. Call `e.preventDefault()` in the first two cases.
* **Ids:** `focus return | escape | gear form Escape`, `focus return | focusReturn | gear form Escape`.

### 5. After adding a widget from the palette, the focus is lost (fixed in Stage 7B)

* **Screen:** edit mode, palette.
* **Rule:** focus return. `addWidget` closes the palette, and the focused palette button is removed with it.
* **Why it matters:** the new widget is somewhere on the screen but the keyboard user is at the top of the page.
* **Fix:** `src/widgets/editMode.js`, `addWidget(type)`. Keep the new item (`const it = newItem(...)`), and after `addItems([it])` and `closePalette()` focus its move handle: `const rec = api.boxes.get(it.id); (rec ? rec.el.querySelector("[data-co=handle]") : dock.add).focus()`.
* **Id:** `focus return | focusReturn | palette adds a widget`.

### 6. After deleting a widget, the focus is lost (fixed in Stage 7B)

* **Screen:** edit mode, the Delete tool on any widget.
* **Rule:** focus return. The box with the focused Delete button is removed.
* **Fix:** `src/widgets/editMode.js`, `removeWidget(rec)`. Before removing, find the next box in `api.boxes` (or the previous one); after `api.render()`, focus that box's move handle, or `dock.add` when no box is left.
* **Id:** `focus return | focusReturn | widget delete`.

### 7. After Back to top, the focus is lost (fixed in Stage 7B)

* **Screen:** any long Canvas page, the Back to top button.
* **Rule:** focus return. The page scrolls to the top, the button hides itself (it only shows below 600 px), and the focus that was on it falls to the body. The next Tab then starts from wherever the browser guesses.
* **Fix:** `src/layout/backToTop.js`, the click handler. After `scrollTo`, move the focus to the top of the page: find `#content h1` (or the first `h1`, or `[role=main]`), give it `tabindex="-1"` only if it has none, call `focus({ preventScroll: true })`, and remove that `tabindex` again on `blur`.
* **Id:** `focus return | focusReturn | back to top`.

### 8. Whole widgets are live regions (fixed in Stage 8, now tested by the `live` rule)

* **Screen:** Course cards, GPA, To do and Agenda widgets.
* **Element:** the widget's outer element has `aria-live="polite"` (`src/widgets/types/courseCards.js` around line 89, `gpa.js` line 44, `todo.js` line 68, `agenda.js` line 70).
* **Why it matters:** every time the data loads or refreshes, a screen reader reads the whole widget aloud: every course card, every task, every event, often while the student is doing something else on the page.
* **Fix:** remove `aria-live` from those outer elements. If a change must be announced, add one small `role="status"` element per widget with a short message such as "6 courses loaded" or "Could not load grades".
* **What was done:** `aria-live` was removed from the four outer elements. No extra status element was added, because the loading and error messages are plain text the student can read when they visit the widget.

## Polish

### 9. The note view is a tab stop with no role (tested) (fixed in Stage 7B)

* **Screen:** Notes widget.
* **Element:** the view `div` with `tabIndex = 0` in `src/widgets/types/notes.js`.
* **Rule:** role. It takes focus, but a screen reader cannot say what it is. The empty hint also says "Double click to write a note", which a keyboard user cannot do (the Edit button works, but the hint does not say so).
* **Fix:** `src/widgets/types/notes.js`. Keep the tab stop (it lets a keyboard user scroll a long note) but add `view.setAttribute("role", "region")` and `view.setAttribute("aria-label", "Note")`. Change the hint to "Choose Edit, or double click, to write a note".
* **Ids:** `widget notes | role | widget notes div "Plan Read the notes and revise ."` and the same with `widget notes editing`.

### 10. The countdown's spoken text is ignored (fixed in Stage 8, now tested by the `ariaLabel` rule)

* **Screen:** Next due widget.
* **Element:** `span.dueLeft` in `src/widgets/types/nextDue.js` (around line 100).
* **Why it matters:** `aria-label` on a plain `span` is not read by most screen readers, so "2d 4h" is read as "2 d 4 h".
* **Fix:** put the short text in a `span` with `aria-hidden="true"` and add a visually hidden `span` with the long words ("Due in 2 days 4 hours", or "Overdue"). The widget shadow root needs a `.visuallyHidden` rule in `src/widgets/styles.js` for this.

### 11. The dock says toolbar but arrow keys do nothing (fixed in Stage 8, now tested by the `toolbar` rule)

* **Screen:** the widget dock.
* **Element:** `role="toolbar"` set in `buildDock` in `src/widgets/editMode.js`.
* **Why it matters:** a screen reader tells the user it is a toolbar, which means "use the arrow keys", but only Tab works.
* **Fix:** change the role to `group` (keep the `aria-label`). Arrow keys with a roving `tabindex` would also work but is more code.

### 12. Moving and resizing by keyboard is a secret (fixed in Stage 8, tested in `editMode.test.js`)

* **Screen:** edit mode, the Move tool on each widget.
* **Why it matters:** arrow keys move a widget and Shift with arrow keys resizes it, which is great, but nothing on screen or in the accessible name says so.
* **Fix:** `src/widgets/editMode.js`, `decorate(rec)`. Make the Move tool's `title` "Move Clock. Arrow keys move it, Shift and arrow keys change its size", and set `aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight"` on it.

### 13. Two widgets of the same type have the same name (fixed in Stage 8, now tested by the `regionName` rule)

* **Screen:** the dashboard with two Notes (or two Countdown) widgets.
* **Element:** the `section` with `role="region"` and `aria-label` set to the type label in `buildBox` in `src/widgets/overlay.js`.
* **Fix:** add a number when the label is already used ("Notes 2"), or the widget's own title when it has one (the countdown label).
* **What was done:** exactly that in `buildBox`. The note view inside a Notes widget follows the number too ("Note 2"), since it is a region of its own.

### 14. Search does not say how many results there are (fixed in Stage 8, tested in `search.test.js`)

* **Screen:** the search dialog.
* **Element:** the `role="status"` paragraph in `src/search/ui.js`. It only ever says "Nothing found" or "Searching this course".
* **Fix:** in `render()`, when there are results, set the status to "N results" (and leave it alone while a course search is running), so a screen reader user knows the list changed.

### 15. The pet can only be petted with a mouse (no fix needed; the pet is now audited)

* **Screen:** any page with the cat on.
* **Element:** the `div` with `role="img"` in `src/widgets/pets.js`.
* **Fix:** none needed for use, because the cat is decoration. If it should be reachable, make it a `button` with the cat's name as its label.

### 16. The To do tick box crowds the Customise tools (fixed in Stage 10, found by the `target` rule)

After the calm To do rows got shorter, a row scrolled half under the title row left a 20 pixel tick box within 12 pixels of the Move button in Customise mode. The tick box is still drawn at 20 pixels but now takes a 24 pixel click. The new Widget look cards and Fine tune controls on the options page are covered by the existing options page audits, and `KNOWN_PROBLEMS` stays empty.

### 17. The Quick setup heading took focus without a ring (fixed in Stage 11, found by the `focusVisible` rule)

Starting Quick setup moves the focus to its heading, so a screen reader reads the screen from the top. The heading had its outline removed, so a keyboard user could not see where the focus went. It now shows the same focus ring as everything else.

Stage 11 added these to the audit, in light and dark where colour matters: the Quick setup banner and screen, the popup's "Set up Easel" button (part of the popup audit), the To do widget with class progress (donut) and a streak, with its gear form, and the Courses widget with grades shown on pointing, with its gear form. The theme and look code boxes and the Per course nickname and picture controls are inside sections the options audit already walks. Each class progress indicator is a real button with the whole sentence as its name ("Biology: 3 of 5 done this week, 1 missing") and `aria-pressed` for the class filter; the drawn shape, the short name, the number and the hover line are `aria-hidden`, so nothing is read twice. `KNOWN_PROBLEMS` stays empty.

Stage 12 added these to the audit, in light and dark: the theme gallery with all thirty cards shown, a tag chip pressed and a favourite starred, and the Customise drawer on a Canvas page with each of its four tabs open, including a keyboard walk of each tab (the walk allows up to 300 presses there). The audit found four things, all fixed before commit: the drawer's page started at an h2 (the h1 is now visually hidden instead of removed); the Look tab began at an h3 (the Widgets h2 now shows in both tabs); the favourite star was too light on white (now a darker amber, `--star`); and the tab buttons lost their ring inside the frame edge (the ring is now drawn inside). The concentric rings are one button per class, like the other shapes, with the drawing `aria-hidden`. `KNOWN_PROBLEMS` stays empty.

Stage 13 added these to the audit, in light and dark: the theme maker open on the settings page and inside the Customise drawer (main colour, eight starting colours, Pick for me, Mood radios, Page tint, Menu colour, the Light and Dark preview toggle, the name box and its three buttons), and the pattern picker (twenty tiles as one radio group with arrow keys, the Use theme colours switch and the Strength slider, which reads Subtle, Medium or Bold through `aria-valuetext`). Both are walked by keyboard in the drawer. The maker's note ("Your colour was deepened so text stays readable.") and the pattern note are polite live regions. Every theme the maker can make passes the same contrast checks as the gallery (a unit test tries over 300 seeds, including pure red on pure green, near white, near black and grey). `KNOWN_PROBLEMS` stays empty.

Stage 14 added the Course colours switch to the Look section, so the options audit walks it in light and dark, on the settings page and in the Customise drawer at 420 px. It is a checkbox with `role="switch"` (its checked state is read as on or off) and a visible label ("Use each course's colour on its pages") and its help line as `aria-describedby`; Space flips it. The small sample beside it (three courses, each a dot, a name and an outlined Open) is `aria-hidden`, since the help line says the same in words. On course pages the link colour is moved toward black or white only as far as 4.5 to 1 against the page colour needs, and text on a course coloured button is the page colour, black or white, whichever reaches 4.5 to 1 first; a unit test tries over 300 random colours plus pure yellow, near white, near black, grey and neon on light and dark pages. Breadcrumbs and the focus ring are left alone, because they sit on the header colour or the menu. `KNOWN_PROBLEMS` stays empty.

Stage 15 added the Focus timer to the audit: on its own with all rules (paused mid focus with two sessions done, and on a short break), with its gear form open, and in light, the four dark presets and the High contrast theme (light and dark). No problems were found. The time has `role="timer"` with `aria-live="off"`, so a screen reader is not told every second; a phase start, end, pause, reset or skip is said once through the existing polite live region instead ("Focus started.", "Focus done. Short break is next."). The dots are one image named "Focus sessions today: N". Start, Pause, Reset and Skip are real buttons; a browser test drives them with Tab, Space and Enter only. In a box under 150 pixels wide Skip is left out and Start or Pause and Reset get smaller (11 pixel) text, so a keyboard user can still pause and reset at 2 by 2; Skip comes back when the box is wider. A one off audit of that 2 by 2 box, light and dark, found no problems, and in a short box the ring is hidden and the time stands alone. No real screen reader was run, so how the live region words sound is unverified.

### Status colours are always red and green (open, documented)

Every theme, gallery or made, keeps `danger` red and `success` green, and the Accessible gallery themes do too. So overdue against done relies on red against green where colour is the cue. For people with red green colour blindness (deuteranopia and protanopia) those two can look alike, and under simulated deuteranopia Clear orange's accent, danger and success all fall into similar olive tones. The Accessible themes' code comment now says so instead of claiming the Clear themes stay distinct for colour blind readers. What keeps this usable: the To do widget always says Overdue, Today and so on in words, so on Easel's own To do list colour is not the only cue. What it does not fix: the colours themselves. A later stage could give Accessible themes a blue and orange status pair.

## Counts

* Blocks use: 1 (problem 1). Fixed.
* Hard to use: 7 (problems 2 to 8). All fixed.
* Polish: 9 (problems 9 to 17). 9 to 14, 16 and 17 fixed; 15 needs no fix.
* Open: no problems; one documented limit (status colours are always red and green, see above).

## What the checker cannot check

* Text on a picture or a gradient (the gradient title bar, the background image) is skipped, because there is no single colour behind it.
* The colour behind text is found by walking up the parent elements. Something drawn under the text by position (not by being a parent) is not seen. Every Easel panel has its own background, so this did not matter here.
* `opacity` below 1 on a parent (the widget opacity setting) is ignored. At opacity 1, the default, contrast is exact.
* Placeholder text, the text shown inside a closed `select`, and the colour of the focus ring itself are not measured.
* The accessible name is a close copy of the browser's rules, not the full specification. No real screen reader was run, and live region behaviour (problem 8) cannot be seen from the page.
* The walk uses Tab only. Shift+Tab, arrow keys inside lists and Escape are only checked in the few steps of the focus test.
* Date and time fields have one Tab stop per part, so the walk allows up to 10 presses on one of them before it calls it a trap.
* Canvas's own pages, tool frames and New Quizzes were not audited, only Easel's own interface.
* The code boxes in the custom CSS and JavaScript editors type two spaces on Tab. Their hint (read through `aria-describedby`) says to press Escape first, so the walk presses Escape in a box with such a hint before the next Tab, as a person would. A box without that hint is still reported as a trap.
* The Overdue badges come from the mock planner, whose dates are relative to now. Very close to midnight a row can move between groups, which could change which badges show.
* Glass widgets blur the page behind them, and the checker cannot see a blurred picture, only colours. The Glass look is 72 percent solid by default (60 to 100 with the Surface opacity slider). Over a busy background picture the real contrast can be lower; raise Surface opacity or switch Style to Raised if it is hard to read.
* A course card picture is drawn on a canvas inside the coloured band, which is decoration; the course name below it carries the text, so the picture never sits behind text.
* The To do preview card is `aria-hidden`, because the row it belongs to already carries every fact it shows. The audit checks its contrast while it is open.
