/*
 * selectors.js: every Canvas selector, route and brand variable used by Easel.
 * It supersedes docs/phase0/selectors.draft.js, which stays as a record.
 *
 * This is the ONLY place Canvas markup is described. When Canvas ships a redesign,
 * the fix should be a data edit in this file, never a hunt through feature code.
 *
 * status
 *   "verified"   found by the probe on the author's own Canvas (date in `checked`)
 *   "missing"    the probe looked on the page where it should exist and found nothing. Do not use.
 *   "unverified" not checked yet, usually because the probe has not run on that page type.
 *                Every feature that needs it must fail soft.
 * source: where the selector came from, so we know how far to trust it.
 *
 * Probe run 1: a dashboard showing 12 course cards, 2026-12-01. Layout unconfirmed, probably the OLD dashboard.
 * Probe run 2: assignment page, 2026-12-01, with a structure outline.
 * Probe run 3: grades page, 2026-12-01.
 * Probe run 4: a course page, plus an outline of the new dashboard home page with its Courses tab open.
 * Still to do: the new dashboard's Dashboard tab, and a page with the rich text editor.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  CO.selectors = {
    schema: 1,

    // Pages recognised from location.pathname. First match wins. Course and
    // item ids may be shard ids (12~345) or SIS ids, so any path part counts.
    // neverTouch pages get no scripts, no custom CSS and no theme from us (academic integrity).
    routes: [
      { id: "quizTake",  test: "^/courses/[^/]+/quizzes/[^/]+/(take|questions)", neverTouch: true, status: "unverified", source: "author memory" },
      { id: "dashboard", test: "^/?$",                          status: "verified", checked: "2026-12-01", source: "probe" },
      { id: "courseHome", test: "^/courses/[^/]+/?$",            status: "unverified", source: "author memory" },
      { id: "assignment", test: "^/courses/[^/]+/assignments/[^/]+", status: "verified", checked: "2026-12-01", source: "probe" },
      { id: "grades",     test: "^/(courses/[^/]+/)?grades",      status: "verified", checked: "2026-12-01", source: "probe" },
      { id: "inbox",      test: "^/conversations",               status: "unverified", source: "author memory" },
      { id: "calendar",   test: "^/calendar",                    status: "unverified", source: "author memory" },
    ],

    // Canvas brand variables. We READ these to seed themes from the school colours.
    // All seven exist on the author's Canvas. Still, a theme must never depend on overriding
    // them alone, because nobody has shown that Canvas's own stylesheets read them.
    // Values come back in mixed case (#00AFD7 and #00afd7), so always normalise before comparing.
    brandVars: {
      primary:        { name: "--ic-brand-primary",                    status: "verified", checked: "2026-12-01", source: "probe" },
      linkColor:      { name: "--ic-link-color",                       status: "verified", checked: "2026-12-01", source: "probe" },
      fontDark:       { name: "--ic-brand-font-color-dark",            status: "verified", checked: "2026-12-01", source: "probe" },
      buttonPrimary:  { name: "--ic-brand-button--primary-bgd",        status: "verified", checked: "2026-12-01", source: "probe" },
      buttonPrimaryText: { name: "--ic-brand-button--primary-text",    status: "verified", checked: "2026-12-01", source: "probe" },
      globalNavBg:    { name: "--ic-brand-global-nav-bgd",             status: "verified", checked: "2026-12-01", source: "probe" },
      globalNavText:  { name: "--ic-brand-global-nav-menu-item__text-color", status: "verified", checked: "2026-12-01", source: "probe" },
    },

    // Dashboard layouts, found by feature detection (never by Canvas version numbers).
    // The old container id is missing where 12 cards were seen, so cards are detected directly.
    // The new dashboard has a "switch to old dashboard" button, so both layouts can exist for one student.
    layouts: {
      classic: { detect: "dashCard", note: "Not supported by choice. The author only uses the new dashboard. Features skip cleanly here." },
      // The 2026 Learner Dashboard. Markup unknown until we have an outline of the page.
      learner: { detect: "dashTabs", note: "New dashboard. Its Dashboard tab content is still unseen." },
    },

    elements: {
      // Shell (all pages)
      root:          { css: "html",                           status: "verified", checked: "2026-12-01", source: "every web page has one" },
      page:          { css: "body",                           status: "verified", checked: "2026-12-01", source: "probe" },
      app:           { css: "#application",                   status: "verified", checked: "2026-12-01", source: "probe" },
      globalNav:     { css: "#header.ic-app-header",           status: "verified", checked: "2026-12-01", source: "probe" },
      globalNavLogo: { css: ".ic-app-header__logomark-container", status: "verified", checked: "2026-12-01", source: "probe" },
      courseNav:     { css: "#left-side",                      status: "verified", checked: "2026-12-01", source: "probe, assignment page" },
      content:       { css: "#content",                        status: "verified", checked: "2026-12-01", source: "probe" },
      rightSide:     { css: "#right-side",                     status: "verified", checked: "2026-12-01", source: "probe" },
      footer:        { css: "#footer",                         status: "missing", checked: "2026-12-01", note: "0 matches on the dashboard, an assignment page and the grades page. Gone.", source: "author memory" },

      // Layout frame, seen in the assignment page outline (ids are stable, unlike the css-hash classes)
      mobileHeader:  { css: "#mobile-header",                  status: "verified", checked: "2026-12-01", source: "outline" },
      globalNavList: { css: "#menu.ic-app-header__menu-list",   status: "verified", checked: "2026-12-01", source: "outline" },
      wrapper:       { css: "#wrapper.ic-Layout-wrapper",      status: "verified", checked: "2026-12-01", source: "outline" },
      breadcrumbs:   { css: "#breadcrumbs",                    status: "verified", checked: "2026-12-01", source: "outline" },
      courseMenuToggle: { css: "#courseMenuToggle",            status: "verified", checked: "2026-12-01", source: "outline" },
      sectionTabs:   { css: "#section-tabs",                   status: "verified", checked: "2026-12-01", source: "outline" },
      mainColumns:   { css: "#main.ic-Layout-columns",         status: "verified", checked: "2026-12-01", source: "outline" },
      contentWrapper:{ css: "#content-wrapper",                status: "verified", checked: "2026-12-01", source: "outline" },
      rightSideWrap: { css: "#right-side-wrapper",             status: "verified", checked: "2026-12-01", source: "outline" },

      // Parts of Canvas built with React. Their class names are generated (css-<hash>-<component>)
      // and change between builds, so we never match the hash. data-testid values are the better hook.
      assignmentView: { css: "[data-testid=\"assignments-2-student-view\"]", status: "verified", checked: "2026-12-01", source: "outline" },
      reactPortals:  { css: "#react-router-portals, #StudentTray__Container", status: "verified", checked: "2026-12-01", note: "trays and popups mount here, dark mode must cover them", source: "outline" },
      // Canvas's own hidden helper frames. Never theme, never inject into these.
      internalFrames:{ css: "iframe#post_message_forwarding, iframe#instructure_ajax_error_result", status: "verified", checked: "2026-12-01", source: "outline" },
      // LTI tool launches, New Quizzes included. Canvas often starts them as
      // about:blank and posts a form into them, so the quiz host is never in
      // src. A course page holding one is treated exactly like a quiz page.
      toolLaunchFrames: { css: "iframe#tool_content, iframe[data-lti-launch], iframe.tool_launch, .tool_content_wrapper iframe", status: "unverified", source: "derived" },

      // Dashboard
      dashHeader:    { css: "#dashboard_header_container",     status: "missing", checked: "2026-12-01", note: "0 matches on the dashboard", source: "author memory" },
      dashCardList:  { css: "#DashboardCard_Container",        status: "missing", checked: "2026-12-01", note: "0 matches. Find the list as the parent of the first dashCard instead.", source: "user brief, community posts" },
      dashCard:      { css: ".ic-DashboardCard",                status: "verified", checked: "2026-12-01", source: "probe (12 found)" },
      dashCardHero:  { css: ".ic-DashboardCard__header_hero",  status: "verified", checked: "2026-12-01", source: "probe (12 found)" },
      dashCardTitle: { css: ".ic-DashboardCard__header-title", status: "verified", checked: "2026-12-01", source: "probe (12 found)" },

      // Grades page
      gradesTable:   { css: "#grades_summary",                 status: "verified", checked: "2026-12-01", source: "probe, grades page" },

      // Rich text editor (TinyMCE). Its content lives in a same origin iframe.
      rce:           { css: ".tox-tinymce",                    status: "unverified", note: "needs a page with an editor", source: "author memory" },
      rceFrame:      { css: "iframe.tox-edit-area__iframe",    status: "unverified", note: "needs a page with an editor", source: "author memory" },

      // Learner Dashboard hooks, taken from the outline of its Courses tab.
      dashHeading:   { css: "[data-testid=\"dashboard-heading\"]",             status: "verified", checked: "2026-12-01", source: "outline" },
      switchToOld:   { css: "[data-testid=\"switch-to-old-dashboard-button\"]", status: "verified", checked: "2026-12-01", source: "outline" },
      dashTabs:      { css: "[data-testid=\"dashboard-tabs\"]",                 status: "verified", checked: "2026-12-01", source: "outline" },
      tabDashboard:  { css: "#tab-dashboard",                                    status: "verified", checked: "2026-12-01", source: "outline" },
      tabCourses:    { css: "#tab-courses",                                      status: "verified", checked: "2026-12-01", source: "outline" },
      panelDashboard:{ css: "#dashboard[role=\"tabpanel\"]",                     status: "verified", checked: "2026-12-01", note: "was empty when captured, probably not rendered while its tab is inactive", source: "outline" },
      panelCourses:  { css: "#courses[role=\"tabpanel\"]",                       status: "verified", checked: "2026-12-01", source: "outline" },
      coursesTabContent: { css: "[data-testid=\"courses-tab-content\"]",         status: "verified", checked: "2026-12-01", source: "outline" },

      // Paint targets derived from the outlines but never probed on their own.
      // They are the first thing to eyeball when colours look wrong.
      globalNavLinks: { css: "#menu .ic-app-header__menu-list-link, #menu .menu-item__text", status: "unverified", source: "derived from outline, eyeball in browser" },
      globalNavIcons: { css: "#menu svg", status: "unverified", source: "derived from outline, eyeball in browser" },
      // Buttons are links in Canvas too, so they are excluded here to keep button colours intact.
      contentLinks:   { css: "#content a:not([class*=\"Button\"]):not([class*=\"baseButton\"]):not(.btn)", status: "unverified", source: "derived from outline, eyeball in browser" },

      // Stage 3A: enough targets that every colour role paints something, so a dark
      // palette reaches forms, buttons, dialogs and tables. None of these were probed.
      textInputs:     { css: "input[type=\"text\"], input[type=\"search\"], input[type=\"email\"], input[type=\"number\"], input[type=\"password\"], input[type=\"url\"], input[type=\"date\"], input:not([type])", status: "unverified", source: "derived" },
      textAreas:      { css: "textarea", status: "unverified", source: "derived" },
      selectBoxes:    { css: "select", status: "unverified", source: "derived" },
      primaryButtons: { css: ".Button--primary, .btn-primary", status: "unverified", source: "derived" },
      secondaryButtons: { css: ".Button:not(.Button--primary):not(.Button--link):not(.Button--danger):not(.Button--success), .btn:not(.btn-primary):not(.btn-danger):not(.btn-success)", status: "unverified", source: "derived" },
      dialogs:        { css: ".ui-dialog, .ui-menu, [role=\"dialog\"]", status: "unverified", source: "derived" },
      dialogTitles:   { css: ".ui-dialog-titlebar", status: "unverified", source: "derived" },
      tables:         { css: ".ic-Table, .ic-Table td, .ic-Table th", status: "unverified", source: "derived" },
      tableHeads:     { css: ".ic-Table thead th, .ic-Table thead td", status: "unverified", source: "derived" },
      crumbBar:       { css: ".ic-app-nav-toggle-and-crumbs", status: "unverified", source: "derived" },
      crumbLinks:     { css: "#breadcrumbs a", status: "unverified", source: "derived" },
      rceChrome:      { css: ".tox .tox-toolbar, .tox .tox-toolbar__primary, .tox .tox-menubar, .tox .tox-statusbar, .tox .tox-editor-header", status: "unverified", source: "derived" },
      rules:          { css: "hr", status: "unverified", source: "derived" },
      mutedText:      { css: "small, .subtitle, .ic-description", status: "unverified", source: "derived" },
      errorText:      { css: ".alert-error, .error_text", status: "unverified", source: "derived" },
      successText:    { css: ".alert-success", status: "unverified", source: "derived" },
      focusRing:      { css: "#application :focus-visible", status: "unverified", source: "derived" },
      navBadges:      { css: ".menu-item__badge, .nav-badge", status: "unverified", source: "derived" },
      // React layers. The class hash changes per build, so only the stable suffix is matched.
      reactLayers:    { css: "[class*=\"-modal__\"], [class*=\"-popover\"], [class*=\"-tray\"]", status: "unverified", source: "derived" },

      // Stage 5 layout and privacy. None of these were probed. The help item is
      // found through the verified help link; :has() needs Chrome 105 or newer.
      helpNavItem:    { css: "#menu li:has(#global_nav_help_link)", status: "unverified", source: "derived" },
      navLabels:      { css: "#menu .menu-item__text", status: "unverified", source: "derived" },
      notRightSide:   { css: "#not_right_side", status: "unverified", source: "derived" },
      contentCells:   { css: "#content td, #content th", status: "unverified", source: "derived" },
      // Privacy mode. fs-exclude is Canvas's own mark for personal details
      // (seen on the avatar). The grade list is a starter, not complete.
      privateNames:   { css: ".fs-exclude, #global_nav_profile_link .menu-item-icon-container, .ic-avatar", status: "unverified", source: "derived" },
      // The total, the all courses table and the submission score were added
      // from the review, not seen on a real Canvas.
      privateGrades:  { css: "#grades_summary .grade, #grades_summary .score_holder, .student_assignment .assignment_score, #student-grades-final, #student-grades-right-content .grade, .course_details .percent, .submission_details .grade", status: "unverified", source: "derived" },
    },

    // Frames dark mode looks at. Same origin frames (the editor, about:blank
    // and srcdoc frames) get a small dark sheet; cross origin tool frames can
    // only be inverted from outside. Hosts are matched as substrings of the
    // frame's own host, and a match means the frame is never touched.
    frames: {
      editorFrames:  { css: "iframe.tox-edit-area__iframe", status: "unverified", source: "derived" },
      toolFrames:    { css: "iframe#tool_content, iframe[data-lti-launch], iframe.tool_launch, .tool_content_wrapper iframe", status: "unverified", source: "derived" },
      neverTouchFrameHosts: { hosts: ["quiz"], status: "unverified", source: "derived" },
    },

    // The integrity gate (core/integrity.js). On these pages a tool launch
    // frame, or any frame whose host holds a neverTouchFrameHosts part,
    // suspends Easel completely, the same as a quiz route.
    integrity: {
      courseRoutes: ["courseHome", "assignment"],
      coursePath: "^/courses/[^/]+(/|$)",
    },

    // Which elements each feature needs, per page and layout. This drives the health check:
    // if a needed element is missing on its page, the feature is skipped and reported.
    // pages holds route ids, or "*" for every page.
    features: {
      theme:         { pages: ["*"],         layout: "any",     needs: ["page"] },
      shell:         { pages: ["*"],         layout: "any",     needs: ["app", "globalNav", "content"] },
      gradesPage:    { pages: ["grades"],    layout: "any",     needs: ["gradesTable"] },
      dashboardTabs: { pages: ["dashboard"], layout: "learner", needs: ["dashTabs"] },
      // The widget band sits at the top of #content and pushes it down.
      widgetBand:    { pages: ["dashboard"], layout: "any",     needs: ["content"] },
    },

    // Stage 3B look: which elements a gradient, a font and a background image
    // reach. Keys point into elements above, so a Canvas change is a data edit.
    look: {
      gradientTargets: ["globalNav", "mobileHeader"],
      fontTargets: ["content", "courseNav", "rightSide", "globalNav", "textInputs", "textAreas", "selectBoxes"],
      zoomTarget: "contentWrapper",
      // Made see through while a background image is drawn behind the page.
      clearTargets: ["page", "app", "wrapper", "mainColumns"],
      // Kept mostly solid over the image so text stays readable.
      veilTargets: ["contentWrapper", "content"],
    },

    // Stage 5 layout switches. Each rule hides, moves, resizes or recolours
    // the element keys above when its flag is on; the generator only joins
    // them. How Canvas spaces its content beside the main menu, and which
    // element scrolls, is NOT verified, so every margin, width and padding
    // here is a guess with !important. Look at these first on a real Canvas.
    // Back to top also guesses: it reads document.scrollingElement, so if
    // Canvas scrolls an inner element instead the button never shows.
    layoutRules: [
      { flag: "minimalNav", targets: ["navLabels"], css: "display:none !important" },
      { flag: "minimalNav", targets: ["globalNav"], css: "width:56px !important;min-width:56px !important;max-width:56px !important;overflow-x:hidden !important" },
      { flag: "minimalNav", targets: ["wrapper"], css: "margin-left:56px !important;padding-left:0 !important", media: "(min-width: 768px)" },
      { flag: "hideLogo", targets: ["globalNavLogo"], css: "display:none !important" },
      { flag: "hideHelp", targets: ["helpNavItem"], css: "display:none !important" },
      { flag: "hideRightSide", targets: ["rightSideWrap"], css: "display:none !important" },
      { flag: "hideRightSide", targets: ["notRightSide"], css: "margin-right:0 !important;width:auto !important;max-width:none !important" },
      { flag: "hideBreadcrumbs", targets: ["breadcrumbs"], css: "display:none !important" },
      { flag: "focusMode", targets: ["globalNav", "mobileHeader", "courseNav", "rightSideWrap", "breadcrumbs"], css: "display:none !important" },
      { flag: "focusMode", targets: ["wrapper", "mainColumns", "notRightSide", "contentWrapper"], css: "margin-left:0 !important;margin-right:0 !important;padding-left:0 !important;padding-right:0 !important" },
      { flag: "focusMode", targets: ["content"], css: "max-width:900px !important;margin-left:auto !important;margin-right:auto !important;padding-left:24px !important;padding-right:24px !important;box-sizing:border-box !important" },
      { flag: "compact", targets: ["content"], css: "padding:12px !important;line-height:1.35 !important" },
      { flag: "compact", targets: ["contentCells"], css: "padding:4px 8px !important" },
    ],

    // Privacy mode: which elements each switch blurs. Widgets mark their own
    // grades inside their shadow root, which page CSS cannot reach.
    privacy: {
      nameTargets: ["privateNames"],
      gradeTargets: ["privateGrades"],
    },

    // The mapping layer. Each rule paints one colour role onto element keys above.
    // A Canvas change should only ever need an edit here. The generated stylesheet is built from this.
    paint: [
      { role: "bg",            props: ["background-color"], targets: ["page", "app", "wrapper"] },
      { role: "surface",       props: ["background-color"], targets: ["contentWrapper", "content", "textInputs", "textAreas", "selectBoxes", "dialogs", "reactLayers"] },
      { role: "surfaceRaised", props: ["background-color"], targets: ["courseNav", "rightSide", "secondaryButtons", "tableHeads", "rceChrome", "dialogTitles"] },
      { role: "text",          props: ["color"],            targets: ["content", "courseNav", "rightSide", "textInputs", "textAreas", "selectBoxes", "secondaryButtons", "dialogs", "reactLayers", "rceChrome", "crumbBar", "dialogTitles"] },
      { role: "textMuted",     props: ["color"],            targets: ["mutedText"] },
      { role: "border",        props: ["border-color"],     targets: ["textInputs", "textAreas", "selectBoxes", "tables", "rules"] },
      { role: "link",          props: ["color"],            targets: ["contentLinks", "crumbLinks"] },
      { role: "accent",        props: ["background-color"], targets: ["navBadges"] },
      { role: "accent",        props: ["outline-color"],    targets: ["focusRing"] },
      { role: "onAccent",      props: ["color"],            targets: ["navBadges"] },
      { role: "nav",           props: ["background-color"], targets: ["globalNav", "mobileHeader"] },
      { role: "onNav",         props: ["color", "fill"],    targets: ["globalNavLinks", "globalNavIcons"] },
      { role: "header",        props: ["background-color"], targets: ["crumbBar"] },
      { role: "button",        props: ["background-color", "border-color"], targets: ["primaryButtons"] },
      { role: "onButton",      props: ["color"],            targets: ["primaryButtons"] },
      { role: "danger",        props: ["color"],            targets: ["errorText"] },
      { role: "success",       props: ["color"],            targets: ["successText"] },
    ],
  };
})();
