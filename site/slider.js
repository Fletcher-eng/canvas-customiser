/*
 * slider.js: turns the two stacked pictures into one before and after view.
 * The page works without it (both pictures with captions), so this only
 * adds things: the overlay and a native range input, which already moves
 * with the arrow keys, Page Up, Page Down, Home and End and is announced by
 * screen readers. No timers and no animation, so reduced motion is met.
 */
(function () {
  "use strict";
  var box = document.querySelector("[data-compare]");
  if (!box) return;
  var stage = box.querySelector(".stage");
  if (!stage) return;

  var range = document.createElement("input");
  range.type = "range";
  range.className = "range";
  range.min = "0";
  range.max = "100";
  range.step = "1";
  range.value = "50";
  range.id = "compareRange";
  range.setAttribute("aria-label", "Move the divider between Canvas without Easel and Canvas with Easel");

  function show(value) {
    var n = Math.max(0, Math.min(100, Number(value) || 0));
    stage.style.setProperty("--pos", n + "%");
    // Says what a sighted person sees, not just a number.
    range.setAttribute("aria-valuetext", (100 - n) + " percent of the picture shows Canvas with Easel");
  }

  range.addEventListener("input", function () {
    show(range.value);
  });

  // Clicking or dragging on the picture moves the divider too, for people
  // using a mouse or touch; the range stays the one keyboard control.
  var dragging = false;
  function fromPointer(event) {
    var rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    var n = Math.round(((event.clientX - rect.left) / rect.width) * 100);
    range.value = String(Math.max(0, Math.min(100, n)));
    show(range.value);
  }
  stage.addEventListener("pointerdown", function (event) {
    dragging = true;
    if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
    fromPointer(event);
  });
  stage.addEventListener("pointermove", function (event) {
    if (dragging) fromPointer(event);
  });
  function stop() {
    dragging = false;
  }
  stage.addEventListener("pointerup", stop);
  stage.addEventListener("pointercancel", stop);

  var divider = document.createElement("span");
  divider.className = "divider";
  divider.setAttribute("aria-hidden", "true");
  stage.appendChild(divider);

  var labels = box.querySelector(".labels");
  box.insertBefore(range, labels);
  show(range.value);
  box.classList.add("ready");
})();
