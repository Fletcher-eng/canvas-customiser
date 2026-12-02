/*
 * boot.js: the last file of the search module. The dialog opens only when
 * asked (the shortcut calls CO.search.open), and closes at once when the
 * page moves into a quiz in page.
 */
(function () {
  const CO = globalThis.CO;
  const S = CO.search;
  if (S.booted) return;
  S.booted = true;
  document.addEventListener("co:teardown", CO.guard(() => S.close(), "search teardown"));
})();
