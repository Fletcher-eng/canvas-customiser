# Competitor notes

Short notes from the Stage 11 planning research (5 December 2026), kept so later stages know why some features exist. They come from the plan `docs/superpowers/plans/2026-12-05-stage11ProgressRingsSharingAndQuickSetup.md`, section "Why".

## Licence caution (read this first)

BetterCanvas is published under AGPL 3.0 with extra restrictions (no commercial use, no public redistribution). Easel is written from scratch. Nobody working on Easel may copy or adapt code, CSS, icons, wording or pictures from BetterCanvas, BetterCampus, Canvas Refined, Tasks for Canvas or any other extension, and builders must not read their source code. Reading a public store or marketing page to understand what a product does and how it presents itself is ordinary research and is fine, and the planner did that on 5 December 2026 (see the design section below). Ideas at the level of "a to do list with a ring per class" are fine; anything at the level of their code, wording or pictures is not. Their marketing screenshots are not kept in this repository. The Stage 11 builder did not open any of these products or their pages: every feature was built from the plan and Easel's own code.

## Sources

Only public pages were read, by research agents, not by the builder:

* the BetterCampus listing in the Chrome Web Store;
* BetterCampus help pages, among them the "To-Do List" help page;
* the BetterCampus changelog;
* one third party guide to BetterCampus;
* public descriptions of Tasks for Canvas.

The research agents can be wrong, and some claims came from search result snippets rather than the pages themselves. The exact addresses were not kept in the plan; add them here if they are needed again.

## What we learned

* **A to do list with a ring per class.** BetterCampus's right hand to do panel shows a progress ring per class. Its settings, from its "To-Do List" help page: ring style (circle by default), show rings for all classes or only classes with current tasks, what counts toward progress, timeframe, grouping by date, due date as a date or as "in 2 days", highlight urgent tasks, and show missing tasks. Some ring visuals are reported to be paid only. When their to do is on, Canvas's own to do list is hidden.
* **Tasks for Canvas** has rings coloured by course that fill as work is done, a course filter and optional streaks.
* **What students say.** Praise: themes and customisation, a simple to do list, rings and streaks for motivation, and that it is free. Complaints: paywalls, options that feel excessive, forced migrations and updates that break things.
* **Other features listed by BetterCampus:** community themes shared as "theme codes", pictures on course cards, renaming a course for yourself, the grade on each card or on hover, widget resizing, Google and Microsoft calendar sync, and a free tier limited to creating three themes.

## Corrections to the first research round

The research agents reported "edit mode not found" and "pets not found" for BetterCampus. Both were wrong. Its public landing page shows an in page "Edit Canvas" panel with tabs (Themes, Widgets, To-Do List, Sidebar, Dashboard, Courses, Other) and a small pixel mascot called Campy with a level. Calendar sync and widget resizing are in its changelog. So Easel's edit mode and cat are not unique. What the research still did not find in any competitor: grade privacy blur, a layout self check, a quiz safety gate, or everything being free with no account.

## Design and audience hooks (public landing page, looked at by the planner, 5 December 2026)

This is about their marketing page and the product screenshots on it, not their live extension on a real Canvas. Numbers such as "2M+ students" and "500+ schools" are their own claims.

* **Tone.** A playful collage: sticky notes, a focus timer, a lofi player, a GPA card ("what if I ace the final?"), a polaroid with meme captions, a pixel mascot with a level. It sells a feeling (your Canvas, but yours and fun) more than a feature list.
* **Proof and ease.** Big user count, a strip of well known university logos, one big "Add to Chrome" button, and a list of the learning systems it works with.
* **Interactive before and after.** A "Canvas / With BetterCampus" switch with a hand drawn "Click this" arrow. The strongest hook on the page: the visitor sees their own boring Canvas turn into the good one in one click.
* **Two headline features only:** "Themes and to-do list." Everything else sits behind them.
* **Themes as a gallery.** In the screenshots, an in page editor panel with a Browse and My themes switch, a search box, filter chips (Minimalist, Forest, Vintage and so on), thumbnails with likes and author names, and "remix". Themes feel social and endless.
* **The to do ring.** One donut with a ring per class and the overall percent in the middle, a month selector, then due items as small cards with a coloured left edge per course and the points. "Check one off and the ring fills a little more" is the whole motivation loop.
* **Cards.** Course cards with picture or pattern backgrounds and colour overlays, and a grade pill on the card.
* **Editing happens in the page.** The editor opens over Canvas with tabs and a live preview, so changing things feels like playing, not like visiting a settings page.

What this suggests for Easel, in our own way and calmer: a concentric multi ring shape for class progress, a bundled theme gallery with tags, search, remix and share codes (all local, no server), an in page customise panel that reuses the existing settings with a live preview, and a before and after demo for the store listing. None of these is built yet.

## What Easel did with it (Stage 11)

* Class progress in the To do widget, six shapes, the same kinds of options, off in the Calm look, a course filter by clicking a class, and an optional streak that never shames.
* A layout switch that hides Canvas's own To Do while an Easel To do shows.
* Theme codes and look codes that stay on the device, nicknames ("Show as"), card pictures from a file for the Courses widget, and the grade on cards always, on pointing or never.
* A one screen Quick setup, so the options do not feel like a wall.

## What Easel will not copy

* No accounts, sign in, paid tier or limits on themes. Everything stays free.
* No calendar sync service: calendar feed links stay the way to bring other calendars in.
* No network calls beyond what the student switches on. Theme codes are text the student copies by hand; card pictures come from a file, never a web address.
