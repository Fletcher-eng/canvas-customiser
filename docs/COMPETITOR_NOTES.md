# Competitor notes

Short notes from the Stage 11 planning research (5 December 2026), kept so later stages know why some features exist. They come from the plan `docs/superpowers/plans/2026-12-05-stage11ProgressRingsSharingAndQuickSetup.md`, section "Why".

## Licence caution (read this first)

BetterCanvas is published under AGPL 3.0 with extra restrictions (no commercial use, no public redistribution). Easel is written from scratch. Nobody working on Easel may fetch, read, copy or adapt code, CSS, icons or text from BetterCanvas, BetterCampus, Canvas Refined, Tasks for Canvas or any other extension. Ideas at the level of "a to do list with a ring per class" are fine; anything at the level of their code, wording or pictures is not. The Stage 11 builder did not open any of these products or their pages: every feature was built from the plan and Easel's own code.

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

## What Easel did with it (Stage 11)

* Class progress in the To do widget, six shapes, the same kinds of options, off in the Calm look, a course filter by clicking a class, and an optional streak that never shames.
* A layout switch that hides Canvas's own To Do while an Easel To do shows.
* Theme codes and look codes that stay on the device, nicknames ("Show as"), card pictures from a file for the Courses widget, and the grade on cards always, on pointing or never.
* A one screen Quick setup, so the options do not feel like a wall.

## What Easel will not copy

* No accounts, sign in, paid tier or limits on themes. Everything stays free.
* No calendar sync service: calendar feed links stay the way to bring other calendars in.
* No network calls beyond what the student switches on. Theme codes are text the student copies by hand; card pictures come from a file, never a web address.
