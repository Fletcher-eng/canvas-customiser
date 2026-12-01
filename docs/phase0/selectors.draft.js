/*
 * selectors.js (DRAFT for Phase 0, becomes src/config/selectors.js after approval)
 *
 * This is the ONLY place Canvas markup is described. When Canvas ships a redesign,
 * the fix should be a data edit in this file, never a hunt through feature code.
 *
 * status
 *   "verified"   you confirmed it in DevTools on your own Canvas (put the date in `checked`)
 *   "unverified" not confirmed yet. Every feature that needs it must fail soft.
 * source: where the selector came from, so we know how far to trust it.
 *
 * Nothing here is marked verified yet. Run docs/phase0/probe.js to check them in one go.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});

  CO.selectors = {
    schema: 1,

    // Pages recognised from location.pathname. First match wins.
    // neverTouch pages get no scripts, no custom CSS and no theme from us (academic integrity).
    routes: [
      { id: "quizTake",  test: "^/courses/\\d+/quizzes/\\d+/(take|questions)", neverTouch: true, status: "unverified", source: "author memory" },
      { id: "dashboard", test: "^/?$",                          status: "unverified", source: "author memory" },
      { id: "courseHome", test: "^/courses/\\d+/?$",            status: "unverified", source: "author memory" },
      { id: "assignment", test: "^/courses/\\d+/assignments/\\d+", status: "unverified", source: "author memory" },
      { id: "grades",     test: "^/(courses/\\d+/)?grades",      status: "unverified", source: "author memory" },
      { id: "inbox",      test: "^/conversations",               status: "unverified", source: "author memory" },
      { id: "calendar",   test: "^/calendar",                    status: "unverified", source: "author memory" },
    ],

    // Canvas brand variables. We READ these to seed themes from the school colours.
    // Public docs only promise they exist for custom CSS, not that Canvas itself reads them,
    // so a theme must never depend on overriding them alone.
    brandVars: {
      primary:        { name: "--ic-brand-primary",                    status: "unverified", source: "Instructure docs, community posts" },
      linkColor:      { name: "--ic-link-color",                       status: "unverified", source: "community posts" },
      fontDark:       { name: "--ic-brand-font-color-dark",            status: "unverified", source: "author memory" },
      buttonPrimary:  { name: "--ic-brand-button--primary-bgd",        status: "unverified", source: "author memory" },
      buttonPrimaryText: { name: "--ic-brand-button--primary-text",    status: "unverified", source: "author memory" },
      globalNavBg:    { name: "--ic-brand-global-nav-bgd",             status: "unverified", source: "author memory" },
      globalNavText:  { name: "--ic-brand-global-nav-menu-item__text-color", status: "unverified", source: "author memory" },
    },

    // Dashboard layouts, found by feature detection (never by Canvas version numbers).
    layouts: {
      classic: { detect: "dashCardList" },
      // The 2026 Learner Dashboard. Markup unknown until you send a saved copy of the page.
      learner: { detect: null, note: "Needs a saved copy of the page from the user" },
    },

    elements: {
      // Shell (all pages)
      page:          { css: "body",                           status: "unverified", source: "standard HTML" },
      app:           { css: "#application",                   status: "unverified", source: "author memory" },
      globalNav:     { css: "#header.ic-app-header",           status: "unverified", source: "author memory" },
      globalNavLogo: { css: ".ic-app-header__logomark-container", status: "unverified", source: "author memory" },
      courseNav:     { css: "#left-side",                      status: "unverified", source: "author memory" },
      content:       { css: "#content",                        status: "unverified", source: "author memory" },
      rightSide:     { css: "#right-side",                     status: "unverified", source: "user brief" },
      footer:        { css: "#footer",                         status: "unverified", source: "author memory" },

      // Classic dashboard
      dashHeader:    { css: "#dashboard_header_container",     status: "unverified", source: "author memory" },
      dashCardList:  { css: "#DashboardCard_Container",        status: "unverified", source: "user brief, community posts" },
      dashCard:      { css: ".ic-DashboardCard",                status: "unverified", source: "user brief, community posts" },
      dashCardHero:  { css: ".ic-DashboardCard__header_hero",  status: "unverified", source: "community posts" },
      dashCardTitle: { css: ".ic-DashboardCard__header-title", status: "unverified", source: "author memory" },

      // Grades page
      gradesTable:   { css: "#grades_summary",                 status: "unverified", source: "author memory" },

      // Rich text editor (TinyMCE). Its content lives in a same origin iframe.
      rce:           { css: ".tox-tinymce",                    status: "unverified", source: "author memory" },
      rceFrame:      { css: "iframe.tox-edit-area__iframe",    status: "unverified", source: "author memory" },

      // Learner Dashboard placeholder. css stays null until we have real markup.
      learnerRoot:   { css: null, status: "unverified", source: "needs saved page" },
    },

    // Which elements each feature needs, per layout. This drives the health check:
    // if a needed element is missing on its page, the feature is skipped and reported.
    features: {
      theme:       { layout: "any",     needs: ["page"] },
      cardColours: { layout: "classic", needs: ["dashCardList", "dashCard", "dashCardHero"] },
      cardGrades:  { layout: "classic", needs: ["dashCard", "dashCardTitle"] },
      notes:       { layout: "classic", needs: ["rightSide"] },
      todo:        { layout: "classic", needs: ["rightSide"] },
      sidebarTidy: { layout: "any",     needs: ["globalNav"] },
      gradesPage:  { layout: "any",     needs: ["gradesTable"] },
    },

    // The mapping layer. Each rule paints one colour role onto element keys above.
    // A Canvas change should only ever need an edit here. The generated stylesheet is built from this.
    paint: [
      { role: "bg",        props: ["background-color"], targets: ["page", "app"] },
      { role: "surface",   props: ["background-color"], targets: ["content", "dashCard", "rightSide", "gradesTable"] },
      { role: "text",      props: ["color"],            targets: ["page", "content", "dashCardTitle"] },
      { role: "nav",       props: ["background-color"], targets: ["globalNav"] },
      { role: "onNav",     props: ["color"],            targets: ["globalNav"] },
      { role: "header",    props: ["background-color"], targets: ["dashHeader"] },
    ],
  };
})();
