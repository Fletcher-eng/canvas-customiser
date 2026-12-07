# Easel privacy policy

Easel (working name) is a free extension that changes how Canvas LMS looks in your own browser. It is not affiliated with Instructure.

## What Easel stores

Everything is saved on your device in the browser's local extension storage: your settings, saved themes and widget layout; what your widgets hold (note text, ticked tasks, What if scores, and for the Focus timer only its phase, its end time and how many sessions you finished today); a daily grade history, only if you switch it on; the calendar feed links you paste; a background picture and Google fonts, if you choose them; and a short Network log. Profiles, custom CSS and custom scripts are stored the same way, and so are the names you give your courses ("Show as"), the pictures you choose for course cards (made small on your device first, 400 KB in all at most), a To do streak if you switch it on, whether you finished Quick setup, and the gallery themes you star as favourites (Reset everything deletes them too). The theme gallery is packaged with Easel and downloads nothing. Themes you make in the theme maker are ordinary saved themes, and patterns and washes are drawn on your device from your theme colours and kept in the same place as a background picture; neither downloads or sends anything. The Customise drawer on a Canvas page shows Easel's own settings page from inside the extension, so it sends nothing anywhere either; for the few seconds between opening and loading, a single use code for that tab sits in the browser's session storage. Easel never uses sync storage, so it copies nothing to your other devices.

Two smaller copies also stay on the device:

* The Canvas page's own storage holds Easel's current page styles and a yes or no for whether Easel may paint that one site, so the theme shows at once. Canvas can read it. It holds no school addresses, grades, names or notes.
* Canvas data the widgets read is kept in the browser's session storage until the browser closes, and reused for up to five minutes. It is filed under a scrambled code (a hash) of who is signed in, never your Canvas id itself, and it is all deleted when a different person signs in or Canvas says you are signed out. To know who is signed in, Easel asks your school's Canvas once per page (`/api/v1/users/self`). The words you type in the search box are never stored: they stay in the open tab's memory only.
* If you switch on "Use each course's colour on its pages", a course page asks your school's Canvas for your course colours (`/api/v1/users/self/colors`, read only, the same call the Courses widget makes) through the same client, so the answer is filed in the same session cache and nothing new is kept. Nothing else is asked for and nothing is sent anywhere else.

Theme codes and look codes are text you copy and paste yourself. Easel makes them on your device and reads them on your device; it never sends them anywhere. A code holds only colours, a dark style, a gradient, a font or widget look settings: never course names, course ids, nicknames, pictures or grades (a test checks this). Card pictures only ever come from a file you pick, never from a web address.

## What Easel reads

Easel reads the Canvas pages you open and your own Canvas data (who is signed in, courses, colours, planner items, assignment groups and, when you search, the open course's assignments and pages) from your school's Canvas site, using the login you already have. It only reads. It never changes anything in Canvas. It switches itself off on quiz taking pages and on course pages that hold a quiz or another tool (New Quizzes start that way); this was tested on copies of Canvas pages, not yet on a real Canvas.

## What leaves your device

Nothing goes to the developer or to any company. Three things can leave your device:

* Words you type in the search box, sent only to your own school's Canvas site to search the open course.
* Google font files from fonts.googleapis.com and fonts.gstatic.com, when you pick a Google font.
* Calendar downloads from the link you paste, when you add a calendar feed.

For fonts and feeds the browser asks for your permission first, except for a feed on an instructure.com address, which Easel can already reach. Each request is listed in the Network log in settings with the time, the site and the reason, never the full address.

Custom CSS and JavaScript you write or import yourself can make its own requests, which Easel cannot see or list. Custom scripts were never run in a real browser during testing.

## What Easel never does

Easel's own panels on Canvas pages (widgets, search, buttons) are closed to the page's own scripts, so a script on the Canvas site cannot read your notes, grades or calendar events out of them.


No accounts, analytics, tracking, ads or selling of data, and no code downloaded from anywhere. Everything Easel runs is inside the extension.

The Focus timer shows no notifications and never changes the page title. Its chime, if you switch it on, is a tone made on your device after you press Start; no sound file is downloaded.

## How to delete everything

* Reset everything in settings puts every setting back to the start and deletes every saved calendar link with its events. It leaves notes and custom code in storage; use Master reset to delete those too.
* Delete all calendar links, in the Calendar feeds section, deletes every saved calendar link and its events, also one that no longer shows in the list.
* Master reset in settings deletes every key Easel stores, the cached Canvas data, and gives back the permissions you allowed.
* Removing the extension deletes all of its storage. The style copy in the Canvas page's storage goes when you clear that site's data in the browser.

## Contact

CONTACT PLACEHOLDER: add an email address or link before publishing.
