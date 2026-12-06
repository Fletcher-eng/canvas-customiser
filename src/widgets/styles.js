/*
 * styles.js: the CSS for the widget shadow root. Colours come from the theme
 * variables the core engine sets on the page, each with a fallback, so a
 * later theme, dark mode or the school's colours restyle widgets without
 * touching this file. Everything that moves sits inside a reduced motion
 * query and is also gated by the motion setting on .frame (full, calm or
 * off), and only transform and opacity are animated where that is enough.
 *
 * Shapes are CSS variables picked by data-radius and data-style on the frame
 * (the shared choice) and on each box (its own choice, which wins), so a
 * change of look costs one attribute and no script work.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.widgetStyles) return;

  const SURFACE = "var(--co-surface, #ffffff)";
  const RAISED = "var(--co-surface-raised, #f5f5f5)";
  const TEXT = "var(--co-text, #273540)";
  const MUTED = "var(--co-text-muted, #6b7780)";
  const BORDER = "var(--co-border, #c7cdd1)";
  const ACCENT = "var(--co-accent, #0374b5)";
  const ON_ACCENT = "var(--co-on-accent, #ffffff)";
  const LINK = "var(--co-link, #0374b5)";
  const DANGER = "var(--co-danger, #c23c2d)";
  const SUCCESS = "var(--co-success, #127a1b)";
  const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
  // A share of a theme colour over transparent, so tints follow every theme.
  const tint = (c, pct) => "color-mix(in srgb," + c + " " + pct + "%,transparent)";
  // An opaque tint over the surface, for anything with words on it, so the
  // contrast never depends on whatever Canvas paints behind the band.
  const solid = (c, pct) => "color-mix(in srgb," + c + " " + pct + "%," + SURFACE + ")";
  // The accent for stripes, rings and chips; the look may swap it for the
  // school's colour or one the student picked. Never used for text.
  const WA = "var(--wa," + ACCENT + ")";
  // One soft shadow for the calm look, the old layered one for strong.
  const SOFT = "0 4px 18px -8px rgba(16,24,40,.16)";
  const SHADOW = "0 1px 2px rgba(16,24,40,.06),0 6px 16px -6px rgba(16,24,40,.12)";
  const SHADOW_UP = "0 2px 4px rgba(16,24,40,.08),0 14px 28px -10px rgba(16,24,40,.22)";
  const SHADOW_LIFT = "0 8px 16px rgba(16,24,40,.12),0 28px 48px -16px rgba(16,24,40,.36)";
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  // Motion that only runs when the system allows it and the setting is not off.
  const MOVES = "@media (prefers-reduced-motion: no-preference){";
  const ON = ".frame:not([data-motion=off]) ";
  const FULL = ".frame[data-motion=full] ";
  // The header wash of the gradient style, fading into the surface so the
  // title keeps the same contrast as on a plain card.
  const WASH = "linear-gradient(180deg,color-mix(in srgb," + SURFACE + " 52%,transparent)," + SURFACE + " 84px) 0 0/100% 100% no-repeat,"
    + "var(--co-gradient,linear-gradient(120deg," + ACCENT + ",color-mix(in srgb," + ACCENT + " 30%," + SURFACE + "))) 0 0/100% 84px no-repeat";

  CO.widgetStyles = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".frame{font:14px/1.45 " + FONT + ";color:" + TEXT + "}",
    // Native checkboxes and scroll bars follow dark mode where the browser can tell.
    ":host-context(html[data-co-dark]) .frame{color-scheme:dark}",
    ".editing .bar{gap:2px}",
    ".editing .bar .chip{display:none}",
    ".editing .typeIcon{margin-right:6px}",
    // The band is its own stacking layer, so no widget can ever cover the
    // dock or the palette, which sit above it.
    ".band{position:absolute;left:0;top:0;width:0;pointer-events:none;z-index:1}",
    ".grid{position:relative;display:grid;width:100%}",
    ".dragFrom{z-index:3}",
    // Corner sizes: boxes, the parts inside them, and chips. Pill keeps
    // chips and check boxes fully round.
    "[data-radius]{--r:12px;--ri:10px;--rc:999px}",
    "[data-radius=sharp]{--r:0px;--ri:0px;--rc:3px}",
    "[data-radius=soft]{--r:8px;--ri:6px;--rc:6px}",
    "[data-radius=pill]{--r:28px;--ri:18px;--rc:999px}",

    // The widget card. Its surface is a set of variables the look fills
    // in on the frame (shadow, border, stripe, sheen, tint, see through) and
    // a widget with its own style overrides on its box, so a change of look
    // costs a few attributes and no script work.
    ".box{position:relative;z-index:1;pointer-events:auto;display:flex;flex-direction:column;min-width:0;min-height:0;--wsurf:var(--wbase," + SURFACE + ");"
      + "background:var(--wstr,none) 0 0/100% 3px no-repeat,var(--wsheen,none),var(--wsurf);color:" + TEXT + ";"
      + "border:var(--wbw,0px) solid var(--wbc,transparent);border-radius:var(--r,12px);box-shadow:var(--wsh,none);"
      + "-webkit-backdrop-filter:var(--wbf,none);backdrop-filter:var(--wbf,none);overflow:visible}",
    ".box.formOpen,.box.peeking{z-index:6}",
    ".frame[data-shadow=soft]{--wsh:" + SOFT + "}",
    ".frame[data-shadow=strong]{--wsh:" + SHADOW + "}",
    ".frame[data-border=hairline]{--wbw:1px;--wbc:" + tint(BORDER, 70) + "}",
    ".frame[data-border=strong]{--wbw:1.5px;--wbc:" + BORDER + "}",
    ".frame[data-stripe='1']{--wstr:linear-gradient(" + WA + "," + WA + ")}",
    ".frame[data-stripe='1'][data-accent=theme]{--wstr:var(--co-gradient,linear-gradient(" + ACCENT + "," + ACCENT + "))}",
    // Sheen: the 9B surface, a faint top highlight and a soft gradient.
    ".frame[data-sheen='1']{--wsheen:linear-gradient(color-mix(in srgb," + SURFACE + " 82%,#ffffff),transparent) 0 1px/100% 1px no-repeat,linear-gradient(180deg,transparent 35%,color-mix(in srgb," + RAISED + " 45%,transparent))}",
    ".frame[data-tint='1']{--wbase:color-mix(in srgb," + WA + " 5%," + SURFACE + ")}",
    ".frame[data-style=gradient]{--wsheen:" + WASH + "}",
    // See through: the share of surface is set on the frame from the look.
    ".frame[data-see='1'] .box{--wsurf:color-mix(in srgb,var(--wbase," + SURFACE + ") var(--wop,100%),transparent)}",
    // A widget's own style, chosen in its settings form, wins over the look.
    ".box[data-own][data-style=flat]{--wsh:none;--wbw:0px}",
    ".box[data-own][data-style=outlined]{--wsh:none;--wbw:1px;--wbc:" + BORDER + "}",
    ".box[data-own][data-style=raised]{--wsh:" + SOFT + ";--wbw:0px}",
    // 85 per cent surface: enough to show the blur, still enough for muted
    // text to pass contrast whatever sits behind.
    ".box[data-own][data-style=glass]{--wop:85%;--wsurf:color-mix(in srgb,var(--wbase," + SURFACE + ") 85%,transparent);--wbf:blur(18px) saturate(1.6);--wbw:1px;--wbc:" + tint(BORDER, 60) + "}",
    ".box[data-own][data-style=gradient]{--wsheen:" + WASH + "}",
    // Without a blur, or when the system asks for less see through, the
    // surface is solid.
    ".frame[data-solid='1'] .box{--wsurf:var(--wbase," + SURFACE + ")!important;--wbf:none!important}",
    "@media (prefers-reduced-transparency: reduce){.box{--wsurf:var(--wbase," + SURFACE + ")!important;--wbf:none!important}}",
    ".frame[data-style=gradient] .typeIcon,.box[data-style=gradient] .typeIcon{background:color-mix(in srgb," + SURFACE + " 82%,transparent)}",
    ".bar{display:flex;align-items:center;gap:8px;padding:12px 12px 4px 16px;min-height:40px;border-radius:var(--r,12px) var(--r,12px) 0 0;user-select:none}",
    // Header styles: a full bar with a line under it, the title alone (the
    // calm default), or hidden until the widget is hovered or focused.
    ".frame[data-header=bar] .bar{padding-bottom:9px;margin-bottom:8px;border-bottom:1px solid " + tint(BORDER, 45) + ";background:" + tint(TEXT, 2.5) + "}",
    ".frame[data-header=hidden]:not(.editing) .bar,.frame:not(.editing) .noTitle .bar{position:absolute;left:0;right:0;top:0;z-index:2;opacity:0;pointer-events:none;background:var(--wsurf," + SURFACE + ")}",
    ".frame[data-header=hidden]:not(.editing) .box:is(:hover,:focus-within) .bar,.frame:not(.editing) .noTitle:is(:hover,:focus-within) .bar{opacity:1}",
    ".frame[data-header=hidden]:not(.editing) .body,.frame:not(.editing) .noTitle .body{padding-top:16px}",
    // Text size scales the widget only, never Canvas.
    ".frame[data-text=small] .box>:is(.bar,.body){zoom:.9}",
    ".frame[data-text=large] .box>:is(.bar,.body){zoom:1.12}",
    "[data-radius=pill] .bar{padding-left:20px;padding-right:14px}",
    "[data-radius=pill] .body{padding-left:20px;padding-right:20px}",
    // Header icons: a plain line icon in the muted colour, a coloured chip
    // (the Vivid look) or none.
    ".typeIcon{flex:none;display:inline-grid;place-items:center;width:16px;height:16px;color:" + MUTED + "}",
    ".frame[data-icons=chip] .typeIcon{width:24px;height:24px;border-radius:8px;color:" + WA + ";background:" + tint(WA, 13) + "}",
    // No icons means none in the rows either, so Minimal stays text only.
    ".frame[data-icons=none] :is(.typeIcon,.todoKind){display:none}",
    ".icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}",
    ".title{flex:1;min-width:0;font-weight:600;font-size:13px;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".frame[data-header=bar] .title{font-weight:650;font-size:13.5px}",
    // The count in the header: quiet words, or an accent chip on a full bar.
    ".bar .chip{background:none;color:" + MUTED + ";font-weight:550;padding:0}",
    ".frame[data-header=bar] .bar .chip{background:" + solid(WA, 14) + ";color:" + TEXT + ";font-weight:650;padding:0 7px}",
    ".body{flex:1;overflow:auto;padding:4px 16px 16px;min-height:0;scrollbar-width:thin;container-type:inline-size}",
    // The header bar is a container too: on a narrow widget in Customise
    // mode the tools need the room, so the type icon steps aside and the
    // title keeps its words.
    ".bar{container:bar/inline-size}",
    "@container bar (max-width:240px){.editing .typeIcon{display:none}}",
    // A narrow widget drops its picture first and keeps the words.
    "@container (max-width: 210px){.countRing{display:none}.clockTime{font-size:26px}}",
    ".tool,.resize,.narrowOnly{display:none}",
    ".editing .tool{display:inline-flex}",
    ".editing:not([data-columns='1']) .tool.narrowOnly{display:none}",
    ".editing[data-columns='1'] .tool[data-co=handle]{cursor:default}",
    ".editing:not([data-columns='1']) .resize{display:block}",
    "button{font:inherit;color:inherit;cursor:pointer}",
    ".tool{align-items:center;justify-content:center;flex:none;width:26px;height:26px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:" + MUTED + "}",
    ".tool:hover{background:" + tint(TEXT, 8) + ";color:" + TEXT + "}",
    ".tool[data-co=delete]:hover{color:" + DANGER + ";background:" + tint(DANGER, 10) + "}",
    ".tool[data-co=handle]{cursor:grab;touch-action:none}",
    ".editing:not([data-columns='1']) .bar{cursor:grab;touch-action:none}",
    ".resize{position:absolute;right:3px;bottom:3px;width:18px;height:18px;cursor:nwse-resize;touch-action:none;border-radius:0 0 11px 0;"
      + "background:radial-gradient(circle," + MUTED + " 1.2px,transparent 1.6px) 0 0/6px 6px;clip-path:polygon(100% 0,100% 100%,0 100%);opacity:.8}",
    ".resize:hover{opacity:1}",
    "button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,[tabindex]:focus-visible{outline:2px solid " + ACCENT + ";outline-offset:2px}",
    ".placeholder,.hint,.muted{color:" + MUTED + "}",
    ".body p{margin:.35em 0}",

    // Customise mode: soft dashed cells, a ghost where the widget will land
    // and an Add widget tile in the row below the last widget.
    ".cell{z-index:0;border:1.5px dashed " + tint(BORDER, 70) + ";border-radius:var(--ri,12px);background:" + tint(ACCENT, 3) + "}",
    ".dropTarget .cell{border-color:" + tint(ACCENT, 60) + ";background:" + tint(ACCENT, 8) + "}",
    // The rail in Customise mode: its own dashed column beside the band.
    ".editing .rail::before{content:\"\";position:absolute;inset:-8px;border:2px dashed " + tint(ACCENT, 30) + ";border-radius:calc(var(--r,16px) + 8px);background:" + tint(ACCENT, 3) + ";pointer-events:none}",
    ".editing .rail.dropTarget::before{border-color:" + ACCENT + ";background:" + tint(ACCENT, 10) + "}",
    ".addTile.railEmpty{flex-direction:column;gap:4px}",
    ".addTile.railEmpty::after{content:\"or drag a widget here\";font-weight:500;font-size:12px;color:" + MUTED + "}",
    ".editing .box{box-shadow:" + SHADOW_UP + "}",
    ".box.lifted,.box.sizing{z-index:8;box-shadow:" + SHADOW_LIFT + ";cursor:grabbing}",
    ".box.lifted .bar{cursor:grabbing}",
    ".box.lifted{scale:1.02;opacity:.96}",
    ".ghost{z-index:0;position:relative;border-radius:var(--r,16px);border:2px solid " + tint(ACCENT, 55) + ";background:" + tint(ACCENT, 14) + ";display:grid;place-items:center;pointer-events:none}",
    ".ghostLabel{padding:3px 10px;border-radius:999px;background:" + ACCENT + ";color:" + ON_ACCENT + ";font-weight:650;font-size:12px}",
    ".addTile{z-index:1;grid-column:1/-1;pointer-events:auto;display:flex;align-items:center;justify-content:center;gap:8px;border:1.5px dashed " + tint(ACCENT, 40) + ";border-radius:var(--r,16px);background:" + solid(ACCENT, 5) + ";color:" + TEXT + ";font-weight:650}",
    ".addTile .icon{color:" + ACCENT + "}",
    ".addTile:hover{background:" + solid(ACCENT, 11) + "}",
    ".emptyCard{z-index:1;grid-column:1/-1;grid-row:1/span 3;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;padding:16px;"
      + "border:2px dashed " + tint(ACCENT, 45) + ";border-radius:16px;background:radial-gradient(120% 90% at 50% 0%," + tint(ACCENT, 9) + ",transparent 70%)," + SURFACE + "}",
    ".emptyArt{display:grid;place-items:center;width:44px;height:44px;border-radius:14px;background:" + tint(ACCENT, 14) + ";color:" + ACCENT + ";margin-bottom:6px}",
    ".emptyArt .icon{width:24px;height:24px}",
    ".emptyTitle{font-size:17px;font-weight:700;margin:0}",
    ".emptyCard .muted{max-width:440px;margin:2px 0 10px}",
    ".emptyActions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}",

    ".form{position:absolute;left:0;top:100%;margin-top:8px;z-index:9;min-width:250px;max-height:60vh;overflow:auto;padding:12px;background:" + SURFACE + ";color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:12px;box-shadow:" + SHADOW_LIFT + ";display:grid;gap:10px}",
    ".form.above{top:auto;bottom:100%;margin:0 0 8px}",
    ".form.right{left:auto;right:0}",
    ".form label{display:grid;gap:3px;font-size:13px}",
    ".form label.check{display:flex;align-items:center;gap:8px}",
    ".formHead{margin:2px 0 -4px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:" + MUTED + "}",
    // 24 pixel boxes, the smallest target size the accessibility pass allows.
    ".form input[type=checkbox]{flex:none;width:24px;height:24px;margin:0;accent-color:" + ACCENT + "}",
    "input,select,textarea{font:inherit;color:" + TEXT + ";background:" + SURFACE + ";border:1px solid " + BORDER + ";border-radius:8px;padding:5px 8px}",
    "input[type=checkbox]{accent-color:" + ACCENT + ";width:16px;height:16px}",
    "input[type=range]{accent-color:" + ACCENT + ";padding:0}",

    // The dock: one frosted pill at the bottom right of the window.
    ".dock{position:fixed;z-index:10;right:14px;bottom:14px;pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:4px;padding:4px;max-width:calc(100vw - 28px);"
      + "font:13px/1.3 " + FONT + ";color:" + TEXT + ";background:color-mix(in srgb," + SURFACE + " 90%,transparent);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);"
      + "border:1px solid " + tint(BORDER, 80) + ";border-radius:20px;box-shadow:" + SHADOW_UP + "}",
    ".dock button{padding:7px 12px;border:1px solid transparent;border-radius:16px;background:transparent;color:" + TEXT + ";font-weight:550}",
    ".dock button:hover{background:" + tint(TEXT, 8) + "}",
    ".dock button[aria-pressed=true]{background:" + ACCENT + ";color:" + ON_ACCENT + "}",
    ".dock button[data-co=add],.dock button[data-co=starter]{background:" + solid(ACCENT, 12) + ";color:" + TEXT + "}",
    ".btn{padding:6px 12px;border:1px solid " + BORDER + ";border-radius:10px;background:" + SURFACE + ";color:" + TEXT + ";font-weight:550}",
    ".btn:hover{background:" + RAISED + "}",
    ".btn.primary{background:" + ACCENT + ";border-color:" + ACCENT + ";color:" + ON_ACCENT + "}",
    ".palette{position:fixed;z-index:11;right:14px;bottom:64px;width:min(360px,calc(100vw - 28px));pointer-events:auto;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:12px;background:" + SURFACE + ";color:" + TEXT
      + ";border:1px solid " + tint(BORDER, 80) + ";border-radius:16px;box-shadow:" + SHADOW_LIFT + ";font:13px/1.3 " + FONT + ";max-height:calc(100vh - 96px);overflow:auto}",
    ".paletteTitle{grid-column:1/-1;margin:0 0 4px;font-weight:700;font-size:14px}",
    ".palette .muted{grid-column:1/-1;margin:0}",
    ".palette button{display:flex;align-items:center;gap:8px;text-align:left;padding:8px 10px;border:1px solid " + tint(BORDER, 70) + ";border-radius:10px;background:" + RAISED + "}",
    ".palette button .icon{color:" + ACCENT + "}",
    ".palette button:hover:not([disabled]){border-color:" + ACCENT + "}",
    ".palette button[disabled]{opacity:.55;cursor:not-allowed}",
    ".palette .starterChoice{grid-column:1/-1;justify-content:center;background:" + solid(ACCENT, 12) + ";color:" + TEXT + ";font-weight:650}",

    // Shared widget parts.
    ".visuallyHidden{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}",
    ".row{display:flex;align-items:center;gap:6px;justify-content:space-between}",
    ".badge{display:inline-block;font-size:12px;line-height:1.5;padding:0 8px;border-radius:var(--rc,999px);background:" + RAISED + ";border:1px solid " + tint(BORDER, 80) + ";white-space:nowrap;font-variant-numeric:tabular-nums}",
    ".chip{display:inline-flex;align-items:center;min-width:22px;justify-content:center;height:20px;padding:0 7px;border-radius:var(--rc,999px);font-size:12px;font-weight:650;background:" + solid(WA, 14) + ";color:" + TEXT + "}",
    ".skeleton{display:grid;gap:10px;padding-top:6px}",
    ".skLine{display:block;height:12px;border-radius:6px;background:" + tint(TEXT, 9) + "}",
    ".skLine:first-of-type{height:18px}",
    ".ring{display:block}",
    ".ringTrack{fill:none;stroke:" + tint(TEXT, 10) + "}",
    ".ringArc{fill:none;stroke:" + WA + ";stroke-linecap:round}",
    // Rings and gauges are off in the calm looks: a number and a thin bar instead.
    ".frame[data-rings='0'] :is(.dueRing,.countRing,.gauge .ring){display:none}",
    ".frame[data-rings='0'] .gauge .gpaValue{position:static;font-size:26px}",
    ".frame[data-rings='1'] .thinBar{display:none}",
    ".thinBar{display:block;height:4px;margin-top:8px;border-radius:4px;background:" + tint(TEXT, 10) + ";overflow:hidden}",
    ".thinBar[hidden]{display:none}",
    ".thinBar>span{display:block;height:100%;width:100%;background:" + WA + ";transform-origin:left}",
    ".roll{display:inline-block}",

    // Clock.
    ".clock{display:flex;flex-direction:column;justify-content:safe center;height:100%;min-height:0}",
    ".clockTop{display:flex;align-items:center;gap:6px;min-width:0}",
    ".clockDot{flex:none;width:6px;height:6px;border-radius:50%;background:" + WA + "}",
    ".frame:not([data-sheen='1']) .clockDot,.frame[data-greeting='0'] .clockTop{display:none}",
    ".dayBar{margin-top:12px;flex:none;height:3px;border-radius:3px;background:" + tint(TEXT, 8) + ";overflow:hidden}",
    ".dayFill{display:block;height:100%;background:" + tint(TEXT, 30) + ";transform-origin:left}",
    ".frame[data-sheen='1'] .dayFill{background:var(--co-gradient," + WA + ")}",
    ".clockGreet{font-size:13px;font-weight:550;color:" + MUTED + ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".clockTime{margin:2px 0;font-size:clamp(30px,15cqi,48px);font-weight:700;line-height:1.1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".clockSec{font-size:15px;font-weight:600;color:" + MUTED + ";margin-left:2px}",
    ".clockDate{color:" + MUTED + ";font-size:13px;text-wrap:balance}",

    // Countdown and Next due.
    ".countdown{display:flex;align-items:center;gap:14px;height:100%}",
    ".countRing{position:relative;flex:none;display:grid;place-items:center}",
    ".countRing .ring{width:60px;height:60px}",
    ".countRing .countDays{position:absolute;font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}",
    ".countNum{font-size:clamp(15px,9cqi,22px);font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".countLabel{font-size:13px;font-weight:550;color:" + MUTED + "}",
    ".dueList,.linkList{list-style:none;margin:0;padding:0}",
    ".dueRow{align-items:center}",
    ".dueRing{position:relative;flex:none;width:30px;height:30px;display:grid;place-items:center}",
    ".dueRing .pulseDot{position:absolute}",
    ".dueRing .ring{width:30px;height:30px}",
    ".urgency-overdue .ringArc{stroke:" + DANGER + "}",
    ".urgency-today .ringArc{stroke:#b45f06}",
    ".dueLeft{white-space:nowrap;font-variant-numeric:tabular-nums}",
    // In a very narrow Next due the time left wraps under the title, so the
    // title and course keep the width instead of one word a line.
    "@container (max-width:190px){.dueRow{flex-wrap:wrap;row-gap:4px}.dueRow .todoMain{flex-basis:calc(100% - 38px)}.dueRow .todoMain+.badge{margin-left:38px}}",
    ".pulseDot{flex:none;width:8px;height:8px;border-radius:50%;background:#b45f06;box-shadow:0 0 0 0 " + tint("#b45f06", 50) + "}",
    // Titles read as text and are underlined only when pointed at, the
    // same in every widget.
    ".dueList .todoTitle,.todo .todoTitle{color:" + TEXT + ";text-decoration:none}",
    ".dueList a.todoTitle:is(:hover,:focus-visible),.todo a.todoTitle:is(:hover,:focus-visible){text-decoration:underline}",
    ".dueTitle{font-weight:600}",
    ".urgency-overdue .pulseDot{background:" + DANGER + "}",

    // Notes.
    ".notes{display:flex;flex-direction:column;height:100%}",
    ".notes .noteView{flex:1;min-height:0;overflow:auto;border-radius:10px}",
    ".notes.paper .noteView,.notes.paper textarea{background:color-mix(in srgb,#f6d860 14%," + SURFACE + ");padding:8px 10px;border-color:color-mix(in srgb,#f6d860 30%," + BORDER + ")}",
    ".notes h1,.notes h2,.notes h3{margin:.2em 0;font-size:1.15em}",
    ".notes h1{font-size:1.3em}",
    ".notes p,.notes ul,.notes ol,.notes pre{margin:.3em 0}",
    ".notes ul,.notes ol{padding-left:1.3em}",
    ".notes pre{background:" + RAISED + ";padding:6px;border-radius:6px;overflow:auto}",
    ".notes a,.todo a,.dueList a,.agenda a,.linkList a{color:" + LINK + "}",
    ".notes textarea{width:100%;flex:1;min-height:60px;resize:none;margin-top:6px}",
    ".notes .row{margin-bottom:4px}",

    // Course cards.
    // The cards fill the widget's height, the colour band taking the extra,
    // so a tall Courses box never ends in an empty strip.
    ".body:has(>*>.cards){display:flex;flex-direction:column}.body>:has(>.cards){flex:1 0 auto;display:flex;flex-direction:column}",
    ".cards{display:grid;gap:10px;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr));flex:1 0 auto;grid-auto-rows:1fr}",
    ".card{position:relative;display:flex;flex-direction:column;text-decoration:none;color:" + TEXT + ";border:1px solid " + tint(BORDER, 55) + ";border-radius:var(--ri,10px);overflow:hidden;background:" + SURFACE + "}",
    ".frame[data-sheen='1'] .card{border-color:" + tint(BORDER, 70) + ";box-shadow:0 1px 2px rgba(16,24,40,.06)}",
    ".card:hover{border-color:" + tint(ACCENT, 50) + "}",
    ".frame[data-sheen='1'] .card:hover{box-shadow:" + SHADOW_UP + "}",
    // A flat band of the course colour; the Vivid look adds the gloss.
    ".swatch{position:relative;height:32px;flex:1 0 auto}",
    ".frame[data-sheen='1'] .swatch{height:44px;background-image:linear-gradient(135deg,rgba(255,255,255,.22),rgba(255,255,255,0) 55%),linear-gradient(0deg,rgba(0,0,0,.16),rgba(0,0,0,0))}",
    ".frame[data-sheen='1'] .swatch::after{content:\"\";position:absolute;right:-14px;top:-18px;width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.14)}",
    ".condensed .swatch{height:10px;flex:none}",
    // A picture the student chose, in place of the colour band.
    // One picture makes every band in the widget the same taller height, so
    // the cards stay one row of equal shapes; the picture is cut to fit.
    ".body:has(.swatch.pic) .swatch:not(.condensed .swatch){height:76px}",
    ".swatch.pic::after{display:none}",
    ".swatch canvas{display:block;width:100%;height:100%;object-fit:cover}",
    // Grade only when pointed at or focused, in the same place.
    ".card .badge.onPoint{opacity:0}",
    ".card:is(:hover,:focus-visible,:focus-within) .badge.onPoint{opacity:1}",
    ".condensed .swatch::after{display:none}",
    ".cardText{padding:8px 10px 10px;display:grid;grid-template-columns:minmax(0,1fr);gap:2px}",
    ".cardName{font-weight:650;line-height:1.3;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}",
    ".cardCode{font-size:12px;color:" + MUTED + ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".card .badge{justify-self:start;max-width:100%;overflow:hidden;text-overflow:ellipsis;margin-top:4px;font-weight:650}",
    // A narrow Courses widget keeps at most two cards a row, and the
    // narrowest one card, so a grade chip is never cut off at the card edge.
    "@container (max-width:240px){.cards:not([data-cols='1']){grid-template-columns:repeat(2,minmax(0,1fr))}.cards{gap:8px}.cardText{padding:7px 8px 8px}.card .badge{padding:0 6px}}",
    "@container (max-width:190px){.cards[data-cols]{grid-template-columns:minmax(0,1fr)}}",

    // To do.
    ".todo ul{list-style:none;margin:0;padding:0}",
    ".todo h3,.agenda h3,.whatIf h3{display:flex;align-items:center;gap:6px;margin:10px 0 2px;font-size:12.5px;font-weight:650;color:" + MUTED + "}",
    ".todoRow{display:flex;align-items:flex-start;gap:8px;padding:7px 0;border-bottom:1px solid " + tint(BORDER, 55) + "}",
    ".todoRow:last-child{border-bottom:0}",
    ".todoMain{flex:1;min-width:0}",
    ".todoTitle{position:relative;background:linear-gradient(currentColor,currentColor) 0 55%/0 1.5px no-repeat}",
    // Titles wrap between words and clamp to two lines; a word breaks only
    // when it alone is wider than the line. The hover preview has the rest.
    ".todo .todoTitle{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-weight:600;line-height:1.35;text-decoration:none;overflow-wrap:break-word;background:none}",
    // The strike line is on the inline words, so it crosses every line.
    ".todoText{background:linear-gradient(currentColor,currentColor) 0 55%/0 1.5px no-repeat;-webkit-box-decoration-break:clone;box-decoration-break:clone}",
    ".todo a.todoTitle:hover{text-decoration:underline}",
    ".todoCourse{font-size:12px;color:" + MUTED + "}",
    // One line: the course gives way first, the time always shows.
    // The meta line wraps the time under the course in a narrow widget, so the
    // course name is never cut to "Bi...". The separator dot is part of the
    // time text, so a wrapped line never starts or ends with a lone dot.
    ".todoMeta{display:flex;flex-wrap:wrap;align-items:center;column-gap:5px;margin-top:1px;font-size:12px;color:" + MUTED + ";font-variant-numeric:tabular-nums;white-space:nowrap;min-width:0}",
    ".todoMeta .todoCourse{flex:0 1 auto;min-width:0;max-width:calc(100% - 12px);overflow:hidden;text-overflow:ellipsis}",
    ".todoWhen{flex:none}",
    ".todoDot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dot," + ACCENT + ")}",
    // Kind icons are muted; the Vivid look tints them in the course colour.
    ".todoKind{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;margin-top:-1px;border-radius:var(--ri,8px);color:" + MUTED + "}",
    ".frame[data-icons=chip] .todoKind{color:var(--dot," + ACCENT + ");background:color-mix(in srgb,var(--dot," + ACCENT + ") 13%,transparent)}",
    ".todoKind .icon{width:14px;height:14px}",
    ".todoSide{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px}",
    ".todoPts{font-size:11px;font-weight:650;color:" + MUTED + "}",
    ".todo h3 .chip{height:18px;min-width:18px;font-size:11px;letter-spacing:0;background:none;color:inherit;padding:0 2px}",
    ".frame[data-due=chips] .todo h3 .chip{background:" + tint(TEXT, 8) + ";padding:0 7px}",
    ".frame[data-due=chips] .todo h3.g-overdue .chip{background:" + DANGER + ";color:var(--co-bg, #ffffff)}",
    ".frame[data-due=chips] .todo h3.g-today .chip{background:#b45f06;color:#ffffff}",
    ".todo h3.g-overdue{color:" + DANGER + "}",
    // Fine tune switches for the To do parts.
    ".frame[data-td-chips='0'] .todo .todoSide .badge,.frame[data-td-points='0'] .todo .todoPts,.frame[data-td-dots='0'] .todo .todoDot,"
      + ".frame[data-td-kinds='0'] .todo .todoKind,.frame[data-td-counts='0'] .todo h3 .chip{display:none}",
    // Check boxes drawn by Easel, so their shape can follow the setting:
    // a circle, a rounded square or a square. The tick is an SVG on top.
    // The tick box looks 20 pixels wide but takes a 24 pixel click: the
    // ring is an inset shadow inside a clear 2 pixel border, so a row
    // scrolled half under the title row still leaves room to the tools.
    ".cb{position:relative;flex:none;display:inline-grid;place-items:center;width:24px;height:24px;margin:-1px -2px -2px}",
    ".cb input{-webkit-appearance:none;appearance:none;margin:0;width:24px;height:24px;border:2px solid transparent;box-shadow:inset 0 0 0 2px " + tint(TEXT, 40) + ";border-radius:50%;background:" + SURFACE + " padding-box;cursor:pointer}",
    ".cb input:hover{box-shadow:inset 0 0 0 2px " + ACCENT + "}",
    ".cb input:checked{background:" + ACCENT + " padding-box;box-shadow:inset 0 0 0 2px " + ACCENT + "}",
    "@media (forced-colors:active){.cb input{border-color:CanvasText}}",
    ".cb svg{position:absolute;inset:2px;width:20px;height:20px;pointer-events:none;fill:none;stroke:" + ON_ACCENT + ";stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;opacity:0}",
    ".cb input:checked+svg{opacity:1}",
    "[data-check=rounded] .cb input{border-radius:6px}",
    "[data-check=square] .cb input{border-radius:2px}",
    "[data-radius=pill] .cb input{border-radius:50%}",
    // Cards and chips, the other two ways to show the rows.
    ".todo[data-view=cards] .todoRow{margin:6px 0;padding:9px 10px;border:1px solid " + tint(BORDER, 65) + ";border-left:3px solid var(--dot," + ACCENT + ");border-radius:var(--ri,12px);background:" + SURFACE + "}",
    ".todo[data-view=cards] .todoRow:last-child{border-bottom:1px solid " + tint(BORDER, 65) + "}",
    ".todo[data-view=chips] ul{display:flex;flex-wrap:wrap;gap:6px}",
    ".todo[data-view=chips] .todoRow{align-items:center;max-width:100%;padding:3px 10px 3px 4px;border:1px solid " + tint(BORDER, 70) + ";border-radius:var(--rc,999px);background:" + RAISED + "}",
    ".todo[data-view=chips] .todoRow:last-child{border-bottom:1px solid " + tint(BORDER, 70) + "}",
    ".todo[data-view=chips] .todoMeta,.todo[data-view=chips] .todoKind,.todo[data-view=chips] .todoPts{display:none}",
    ".todo[data-view=chips] .todoMain{display:flex;align-items:center;gap:6px;min-width:0}",
    ".todo[data-view=chips] .todoTitle{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}",
    ".todo[data-view=chips] .todoSide{flex-direction:row}",
    ".todo[data-view=chips] .cb,.todo[data-view=chips] .cb input{width:22px;height:22px;margin:0}",
    ".todo[data-view=chips] .cb svg{width:18px;height:18px}",
    // A narrow To do: beside the title there is only room for a few letters,
    // so the due chip and points move to their own line under it, the kind
    // icon steps under the tick box, and the title gets the whole width.
    // Chips go full width and keep their words; the group heading already
    // says how soon, so the due chip is kept for screen readers only.
    "@container (max-width:270px){"
      + ".todo:not([data-view=chips]) li[data-key]{display:grid;grid-template-columns:22px minmax(0,1fr);gap:5px 8px;align-items:center;justify-items:center}"
      + ".todo:not([data-view=chips]) li[data-key]>.cb{align-self:start}"
      + ".todo:not([data-view=chips]) li[data-key]>.todoMain{grid-area:1/2;justify-self:stretch}"
      + ".todo:not([data-view=chips]) li[data-key]>.todoKind{grid-area:2/1;margin:0}"
      // A plain line icon alone on its own line reads as a stray mark, so
      // only the coloured chips keep the kind icon this narrow.
      + ".frame:not([data-icons=chip]) .todo:not([data-view=chips]) li[data-key]>.todoKind{display:none}"
      + ".todo:not([data-view=chips]) li[data-key]>.todoSide{grid-area:2/2;justify-self:start;flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px 6px}"
      + ".todo[data-view=chips] .todoRow{flex:1 1 100%}"
      + ".todo[data-view=chips] .todoSide{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}"
      + "}",
    // The preview card on hover or focus, beside the widget.
    ".peek{position:absolute;z-index:20;width:240px;padding:12px 14px;display:grid;gap:4px;pointer-events:none;color:" + TEXT + ";background:" + SURFACE + ";border:1px solid " + tint(BORDER, 80) + ";border-radius:var(--ri,12px);box-shadow:" + SHADOW_LIFT + ";font-size:13px}",
    ".peek[hidden]{display:none}",
    ".peekKind{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:" + MUTED + "}",
    ".peekTitle{font-size:15px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}",
    ".peekRow{display:flex;align-items:center;gap:6px;color:" + MUTED + "}",
    ".peek .badge{justify-self:start;margin-top:4px}",
    ".todoRow input[type=checkbox]{margin-top:2px}",
    ".todoRow .cb input[type=checkbox]{margin:0}",
    // The page colour is dark where the danger colour is light, and the
    // other way round, so it reads well in every preset.
    ".urgency-overdue .badge{background:" + DANGER + ";color:var(--co-bg, #ffffff);border-color:" + DANGER + "}",
    ".urgency-today .badge{background:#b45f06;color:#ffffff;border-color:#b45f06}",
    ".urgency-soon .badge{border-color:" + ACCENT + "}",
    // Quiet due times: plain words unless overdue or today. In To do the
    // group heading already says how soon (Overdue in red), so the row
    // chips would only repeat it and they go.
    ".frame[data-due=quiet] :is(.urgency-soon,.urgency-later) .badge:not(.tagCalendar){background:none;border-color:transparent;padding:0;color:" + MUTED + "}",
    ".frame[data-due=quiet] .todo .todoSide .badge:not(.tagCalendar){display:none}",
    // Highlight urgent off: overdue and today read like any other row.
    ".todo[data-urgent='0'] h3.g-overdue{color:" + MUTED + "}",
    ".todo[data-urgent='0'] :is(.urgency-overdue,.urgency-today) .badge{background:none;border-color:transparent;padding:0;color:" + MUTED + "}",
    // Class progress: small quiet tiles in the course colour above the
    // list. Bars and plain numbers sit in rows instead. Each tile is a
    // button that shows only that class's tasks.
    ".progStrip{margin:2px 0 4px}",
    ".progStrip[hidden]{display:none}",
    ".progList{display:flex;flex-wrap:wrap;gap:2px}",
    ".prog{display:grid;justify-items:center;align-content:start;gap:4px;width:60px;min-height:24px;padding:6px 2px 5px;border:0;border-radius:var(--ri,10px);background:none;color:" + MUTED + ";font:11px/1.2 " + FONT + ";cursor:pointer}",
    ".prog:hover,.prog[aria-pressed=true]{background:" + tint(TEXT, 6) + ";color:" + TEXT + "}",
    ".progName{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".progNum{display:none;font-variant-numeric:tabular-nums}",
    ".progList:is([data-shape=bar],[data-shape=none]){display:grid}",
    ".progList:is([data-shape=bar],[data-shape=none]) .prog{display:flex;align-items:center;gap:8px;width:auto;padding:4px 6px;font-size:12px;text-align:left}",
    ".progList:is([data-shape=bar],[data-shape=none]) .progName{flex:1;min-width:0}",
    ".progList:is([data-shape=bar],[data-shape=none]) .progNum{display:inline;order:2}",
    ".progList[data-shape=bar] .pShape{order:1}",
    ".pShape{display:block;flex:none}",
    ".pTrack{fill:none;stroke:" + tint(TEXT, 12) + "}",
    ".pFill{fill:none;stroke:var(--dot," + ACCENT + ");stroke-linecap:round}",
    // Nothing done yet draws no fill at all, not a round dot.
    ".zero .pFill{stroke:none}",
    ".pNum{font:650 11px " + FONT + ";fill:" + TEXT + "}",
    ".p-square{position:relative;width:22px;height:22px;margin:3px;border-radius:6px;overflow:hidden;box-shadow:inset 0 0 0 1.5px var(--dot," + ACCENT + ")}",
    ".p-square>span{position:absolute;left:0;right:0;bottom:0;background:var(--dot," + ACCENT + ")}",
    ".p-bar{width:56px;height:6px;border-radius:3px;background:" + tint(TEXT, 10) + ";overflow:hidden}",
    ".p-bar>span{display:block;height:100%;border-radius:inherit;background:var(--dot," + ACCENT + ")}",
    ".p-dots{display:flex;flex-wrap:wrap;justify-content:center;align-content:center;gap:3px;width:56px;min-height:28px}",
    ".p-dots>span{width:7px;height:7px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--dot," + ACCENT + ")}",
    ".p-dots>span.on{background:var(--dot," + ACCENT + ")}",
    // Rings: one donut, a thin ring per class, the total in the middle,
    // and a wrapping legend of the same class buttons under it.
    ".pDonutWrap{display:flex;justify-content:center;margin:4px 0 6px}",
    ".pDonut{display:block;width:min(128px,58%);aspect-ratio:1;height:auto;overflow:visible}",
    ".pDonut .pNone{stroke:none}",
    ".pDonut .pOther{stroke:" + tint(MUTED, 70) + "}",
    ".pPct{font:700 22px " + FONT + ";fill:" + TEXT + ";font-variant-numeric:tabular-nums}",
    ".pOf{font:500 10.5px " + FONT + ";fill:" + MUTED + "}",
    ".progList[data-shape=rings]{justify-content:center;gap:0 2px}",
    ".progList[data-shape=rings] .prog{display:flex;align-items:center;gap:6px;width:auto;max-width:100%;padding:3px 8px;font-size:12px}",
    ".progList[data-shape=rings] .progNum{display:inline;flex:none}",
    ".p-rings{width:8px;height:8px;border-radius:50%;background:var(--dot," + MUTED + ")}",
    MOVES + ".frame[data-a-ring='1'] .pFill{transition:stroke-dasharray .5s " + EASE + "}.frame[data-a-ring='1'] :is(.p-square,.p-bar)>span{transition:height .5s " + EASE + ",width .5s " + EASE + "}}",
    ".body .progTip{margin:2px 0 0;font-size:12px;color:" + MUTED + ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".streak{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:8px;margin:2px 0 0;font-size:12px;color:" + MUTED + "}",
    ".streak .btn{padding:0;border:0;background:none;color:" + MUTED + ";font-size:12px;font-weight:500;text-decoration:underline;text-underline-offset:2px}",
    ".formGroup{display:grid;gap:10px}",
    ".formGroup>summary{cursor:pointer;font-size:13px;font-weight:650}",
    ".done .todoTitle{color:" + MUTED + "}",
    ".done .todoText{background-size:100% 1.5px}",
    ".allClear{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;padding:10px 0;color:" + MUTED + "}",
    ".allClear svg{width:56px;height:56px}",
    ".allClear .acBack{fill:" + tint(SUCCESS, 14) + "}",
    ".allClear .acTick{fill:none;stroke:" + SUCCESS + ";stroke-width:3;stroke-linecap:round;stroke-linejoin:round}",
    ".addRow{display:flex;gap:6px;margin-top:8px}",
    ".addRow input{flex:1;min-width:0}",
    ".ok{color:" + SUCCESS + "}",

    // GPA, what if and the trend.
    ".gpaHead{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px}",
    ".gauge{position:relative;flex:none;display:grid;place-items:center}",
    ".gauge .ring{width:72px;height:72px}",
    ".gauge .gpaValue{position:absolute}",
    ".gpaValue{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}",
    ".gpaMeta{display:grid;gap:2px;min-width:0}",
    ".gradeTable{width:100%;border-collapse:collapse;font-size:13px}",
    ".gradeTable td{padding:4px;border-bottom:1px solid " + tint(BORDER, 55) + ";font-variant-numeric:tabular-nums}",
    ".gradeTable tr:last-child td{border-bottom:0}",
    ".gradeTable .gName{width:100%;overflow-wrap:break-word;hyphens:auto}",
    "@container (max-width:240px){.gradeTable .gPoints{display:none}}",
    ".gradeTable .gPct,.gradeTable .gPoints,.gradeTable .gNone{white-space:nowrap;text-align:right}",
    ".gradeTable .gLetter{font-weight:650}",
    ".whatIf select,.whatIf .wiTargetInput{max-width:100%}",
    ".wiList{list-style:none;margin:0;padding:0}",
    ".wiRow{display:flex;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid " + tint(BORDER, 55) + "}",
    ".wiName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}",
    ".wiRow .score{width:5.5em}",
    ".wiProjected{font-weight:650}",
    ".trend{display:flex;flex-direction:column;gap:6px;height:100%}",
    ".trendChart{flex:1;min-height:0}",
    ".trendChart svg{display:block;width:100%;height:100%;max-height:220px;overflow:visible}",
    ".trendChart .axis{stroke:" + tint(BORDER, 80) + ";stroke-width:1}",
    ".trendChart .gridLine{stroke:" + tint(BORDER, 45) + ";stroke-width:1;stroke-dasharray:3 4}",
    ".trendChart .line{fill:none;stroke:" + WA + ";stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}",
    ".trendChart .area{stroke:none}",
    ".trendChart .last{fill:" + WA + ";stroke:" + SURFACE + ";stroke-width:2}",
    ".trendChart .halo{fill:" + ACCENT + ";opacity:0}",
    ".trendChart .tick{fill:" + MUTED + ";font-size:10px}",

    // Agenda: a day timeline with a now marker.
    ".agendaList{list-style:none;margin:0;padding:0 0 0 20px;position:relative}",
    ".agendaList::before{content:\"\";position:absolute;left:4px;top:6px;bottom:6px;width:2px;border-radius:2px;background:" + tint(BORDER, 70) + "}",
    ".agendaRow{position:relative;display:flex;align-items:flex-start;gap:8px;padding:4px 0}",
    ".agendaRow::before{content:\"\";position:absolute;left:-20px;top:7px;width:10px;height:10px;border-radius:50%;background:" + SURFACE + ";border:2px solid var(--dot," + ACCENT + ")}",
    ".agendaRow.past{opacity:.6}",
    ".agendaTime{min-width:5.2em;font-variant-numeric:tabular-nums;color:" + MUTED + ";font-size:13px}",
    ".agendaMain{flex:1;min-width:0;overflow-wrap:break-word}",
    // A narrow Agenda puts the time and source on one line and the title
    // on the next, so the title is not squeezed to a letter or two.
    "@container (max-width:260px){.agendaRow{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;align-items:center}.agendaRow>.agendaMain{grid-column:1/-1;grid-row:2}.agendaSource{justify-self:start;max-width:100%;overflow:hidden;text-overflow:ellipsis}}",
    ".nowMark{position:relative;display:flex;align-items:center;gap:6px;margin:2px 0;font-size:12px;font-weight:650;color:" + DANGER + "}",
    ".nowMark::before{content:\"\";position:absolute;left:-20px;width:10px;height:10px;border-radius:50%;background:" + DANGER + "}",
    ".nowMark::after{content:\"\";flex:1;height:2px;border-radius:2px;background:" + tint(DANGER, 55) + "}",
    ".tagCalendar{margin-right:4px}",

    // Quick links as chips.
    ".linkList{display:flex;flex-wrap:wrap;gap:8px}",
    ".linkList li.muted{flex-basis:100%}",
    ".quickLink{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:var(--rc,999px);border:1px solid " + tint(BORDER, 80) + ";background:" + RAISED + ";text-decoration:none;font-weight:550}",
    ".quickLink:hover{border-color:" + ACCENT + ";background:" + tint(ACCENT, 9) + "}",
    ".quickLink .icon{width:14px;height:14px;color:" + ACCENT + "}",
    // A long link title wraps between words; one word wider than the widget
    // breaks rather than making the widget scroll sideways.
    ".linkList li{max-width:100%}",
    ".quickLink{max-width:100%}.quickLink span{min-width:0;overflow-wrap:break-word}",
    ".addLink{display:none;gap:6px;margin-top:10px;flex-wrap:wrap}",
    ".editing .addLink{display:flex}",
    ".addLink input{flex:1 1 8em;min-width:0}",
    ".linkNote{flex-basis:100%;margin:0;font-size:12px}",
    ".alert{padding:6px 8px;margin:6px 0;border:1px solid " + DANGER + ";border-left-width:4px;border-radius:6px}",

    ".pet{position:fixed;left:0;bottom:0;pointer-events:auto;cursor:pointer;transition-property:transform;transition-timing-function:linear}",
    ".pet svg{display:block;width:100%;height:100%}",
    ".pet .legB{visibility:hidden}",
    ".pet[data-state=walk] .legA{animation:coLegA .4s steps(1) infinite}",
    ".pet[data-state=walk] .legB{animation:coLegB .4s steps(1) infinite}",
    ".pet[data-state=sleep] .eyeOpen{visibility:hidden}",
    ".pet:not([data-state=sleep]) .eyeShut{visibility:hidden}",
    ".pet[data-state=happy] .heart{visibility:visible}",
    ".pet .heart{visibility:hidden}",
    ".pet[data-state=happy] .figure{transform:translateY(-6%)}",
    "@keyframes coLegA{0%{visibility:visible}50%{visibility:hidden}}",
    "@keyframes coLegB{0%{visibility:hidden}50%{visibility:visible}}",

    // Privacy mode. The radius comes from the page css on the host.
    ":host([data-privacy]) [data-co-private]{filter:blur(var(--co-blur, 6px));user-select:none}",
    ".privacyNote{align-self:center;padding:5px 10px;border-radius:16px;background:" + ACCENT + ";color:" + ON_ACCENT + ";font-weight:650}",

    // Motion. The level (full, calm, off) sets four switches the student
    // can flip in Fine tune: entrance, hover lift, count up and ring
    // animation, each an attribute on the frame. Hovers change the shadow or
    // border a little at every level but off; loops, tilts and pulses run
    // only on full; nothing at all runs with reduced motion.
    MOVES
      + ON + ".box{transition:box-shadow .22s " + EASE + ",border-color .22s " + EASE + ",transform .22s " + EASE + ",scale .18s " + EASE + "}"
      + ".frame[data-a-lift='1'] .box:not(.lifted):not(.sizing):hover{transform:translateY(-2px)}"
      + ".frame[data-shadow=soft]:not([data-motion=off]) .box:not(.lifted):not(.sizing):hover{--wsh:0 6px 22px -8px rgba(16,24,40,.22)}"
      + ".frame[data-shadow=strong]:not([data-motion=off]) .box:not(.lifted):not(.sizing):hover{--wsh:" + SHADOW_UP + "}"
      + ".frame[data-shadow=none]:not([data-motion=off]) .box:not([data-own]):not(.lifted):hover{--wbc:" + tint(ACCENT, 45) + "}"
      + ON + ".box[data-own][data-style=outlined]:not(.lifted):hover{--wbc:" + tint(ACCENT, 55) + "}"
      + ".frame[data-a-enter='1'][data-motion=full] .box.enter{animation:coRise .5s " + EASE + " var(--d,0ms) both}"
      + ".frame[data-a-enter='1'][data-motion=calm] .box.enter{animation:coIn .24s ease both}"
      + ON + ".ghost{transition:none}"
      + ON + ".card{transition:transform .18s " + EASE + ",box-shadow .18s " + EASE + ",border-color .18s}"
      + ".frame[data-a-lift='1'] .card:hover{transform:translateY(-2px)}"
      + ON + ".quickLink{transition:transform .15s " + EASE + ",border-color .15s}"
      + ".frame[data-a-lift='1'] .quickLink:hover{transform:translateY(-1px)}"
      + ".frame[data-a-count='1'] .roll{animation:coRoll .34s " + EASE + "}"
      + ".frame[data-a-ring='1'] .ringArc{transition:stroke-dasharray .8s " + EASE + "}"
      + ".frame[data-a-ring='1'] .thinBar>span{transition:transform .8s " + EASE + "}"
      + ON + ".todoTitle,.todoText{transition:background-size .3s " + EASE + ",color .3s}"
      + FULL + ".todoRow input[type=checkbox]:checked{animation:coPop .32s " + EASE + "}"
      + FULL + ".peek{animation:coRise .18s " + EASE + "}"
      + ".frame[data-motion=calm] .peek{animation:coIn .15s ease}"
      + ON + ".todo[data-view=cards] .todoRow,.todo[data-view=chips] .todoRow{transition:transform .15s " + EASE + ",border-color .15s}"
      + ".frame[data-a-lift='1'] .todo:is([data-view=cards],[data-view=chips]) .todoRow:hover{transform:translateX(2px)}"
      + ON + ".todo[data-view=cards] .todoRow:hover,.todo[data-view=chips] .todoRow:hover{border-color:" + tint(ACCENT, 50) + "}"
      + ".frame[data-a-ring='1'] .trendChart .line.draw{stroke-dasharray:1;stroke-dashoffset:1;animation:coDraw 1.1s " + EASE + " .1s forwards}"
      + ".frame[data-a-ring='1'] .trendChart .area.draw{opacity:0;animation:coFade .6s ease .7s forwards}"
      + FULL + ".allClear svg{animation:coPop .5s " + EASE + "}"
      + FULL + ".pulseDot.loop[data-live]{animation:coPulse 2s ease-out infinite}"
      + FULL + ".trendChart .halo.loop[data-live]{animation:coHalo 2.2s ease-out infinite;transform-box:fill-box;transform-origin:center}"
      + FULL + ".skLine.loop[data-live]{background-image:linear-gradient(90deg,transparent," + tint(SURFACE, 70) + ",transparent);background-size:200% 100%;background-repeat:no-repeat;animation:coShimmer 1.4s linear infinite}"
      + FULL + ".pet[data-state=sit] .eyeOpen{animation:coBlink 5s infinite;transform-box:fill-box;transform-origin:center}"
      + FULL + ".clockDot.loop[data-live]{animation:coTick 1s " + EASE + " infinite}"
      + "}",
    "@keyframes coIn{from{opacity:0}to{opacity:1}}",
    "@keyframes coBlink{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}",
    "@keyframes coRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}",
    "@keyframes coRoll{from{opacity:0;transform:translateY(45%)}to{opacity:1;transform:none}}",
    "@keyframes coPop{0%{transform:scale(1)}45%{transform:scale(1.25)}100%{transform:scale(1)}}",
    "@keyframes coDraw{to{stroke-dashoffset:0}}",
    "@keyframes coFade{to{opacity:1}}",
    "@keyframes coPulse{0%{box-shadow:0 0 0 0 " + tint("#b45f06", 55) + "}70%{box-shadow:0 0 0 7px transparent}100%{box-shadow:0 0 0 0 transparent}}",
    "@keyframes coHalo{0%{opacity:.45;transform:scale(1)}100%{opacity:0;transform:scale(3.2)}}",
    "@keyframes coShimmer{from{background-position:-150% 0}to{background-position:250% 0}}",
    "@keyframes coTick{0%{transform:scale(1.5);opacity:1}35%{transform:scale(1);opacity:.75}100%{transform:scale(1);opacity:.75}}",
    // A hidden tab runs nothing.
    ".frame.asleep *{animation-play-state:paused!important}",
    "@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}",
    "@media print{:host{display:none}}",
  ].join("\n");
})();
