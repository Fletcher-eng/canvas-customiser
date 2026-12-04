/*
 * styles.js: the CSS for the widget shadow root. Colours come from the theme
 * variables the core engine sets on the page, each with a fallback, so a
 * later theme restyles widgets without touching this file.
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

  CO.widgetStyles = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".layer,.grid{position:fixed;inset:0;pointer-events:none}",
    ".grid{display:none;background-image:linear-gradient(to right," + BORDER + " 1px,transparent 1px),linear-gradient(to bottom," + BORDER + " 1px,transparent 1px);opacity:.35}",
    ".editing .grid{display:block}",

    ".box{position:absolute;pointer-events:auto;display:flex;flex-direction:column;background:" + SURFACE + ";color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.15);font:14px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;overflow:visible}",
    ".editing .box{outline:2px dashed " + ACCENT + ";outline-offset:2px}",
    ".bar{display:flex;align-items:center;gap:4px;padding:4px 8px;border-bottom:1px solid " + BORDER + ";background:var(--co-gradient, " + RAISED + ");color:var(--co-gradient-text, inherit);border-radius:8px 8px 0 0;min-height:28px}",
    ".title{flex:1;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".body{flex:1;overflow:auto;padding:8px;min-height:0}",
    ".tool,.resize{display:none}",
    ".editing .tool{display:inline-flex}",
    ".editing .resize{display:block}",
    "button{font:inherit;color:inherit;cursor:pointer}",
    ".tool{align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 4px;border:1px solid " + BORDER + ";border-radius:4px;background:" + SURFACE + "}",
    ".tool[data-co=handle]{cursor:move;touch-action:none}",
    ".resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 50%," + ACCENT + " 50%);border-radius:0 0 8px 0}",
    "button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid " + ACCENT + ";outline-offset:2px}",
    ".placeholder,.hint,.muted{color:" + MUTED + "}",

    ".form{position:absolute;left:0;top:100%;margin-top:6px;z-index:2;min-width:240px;max-height:60vh;overflow:auto;padding:10px;background:" + SURFACE + ";color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.2);display:grid;gap:8px}",
    ".form.above{top:auto;bottom:100%;margin:0 0 6px}",
    ".form label{display:grid;gap:2px;font-size:13px}",
    ".form label.check{display:flex;align-items:center;gap:6px}",
    "input,select,textarea{font:inherit;color:" + TEXT + ";background:" + SURFACE + ";border:1px solid " + BORDER + ";border-radius:4px;padding:3px 6px}",

    ".dock{position:fixed;right:12px;bottom:12px;pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;max-width:calc(100vw - 24px);font:13px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
    ".dock button,.btn{padding:6px 10px;border:1px solid " + BORDER + ";border-radius:16px;background:" + SURFACE + ";color:" + TEXT + ";box-shadow:0 1px 4px rgba(0,0,0,.15)}",
    ".dock button[aria-pressed=true]{background:" + ACCENT + ";color:" + ON_ACCENT + ";border-color:" + ACCENT + "}",
    ".palette{position:fixed;right:12px;bottom:56px;pointer-events:auto;display:grid;gap:4px;padding:8px;background:" + SURFACE + ";color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.2);font:13px/1.3 system-ui,sans-serif;max-height:calc(100vh - 80px);overflow:auto}",
    ".palette button{text-align:left;padding:6px 10px;border:1px solid " + BORDER + ";border-radius:4px;background:" + RAISED + "}",

    ".clockTime{font-size:28px;font-weight:600;font-variant-numeric:tabular-nums}",
    ".countNum{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}",
    ".notes h1,.notes h2,.notes h3{margin:.2em 0;font-size:1.15em}",
    ".notes h1{font-size:1.3em}",
    ".notes p,.notes ul,.notes ol,.notes pre{margin:.3em 0}",
    ".notes ul,.notes ol{padding-left:1.3em}",
    ".notes pre{background:" + RAISED + ";padding:6px;border-radius:4px;overflow:auto}",
    ".notes a,.todo a,.dueList a{color:" + LINK + "}",
    ".visuallyHidden{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}",
    ".notes textarea{width:100%;height:calc(100% - 30px);min-height:60px;resize:none}",
    ".row{display:flex;align-items:center;gap:6px;justify-content:space-between}",

    ".cards{display:grid;gap:8px}",
    ".card{display:flex;flex-direction:column;text-decoration:none;color:" + TEXT + ";border:1px solid " + BORDER + ";border-radius:6px;overflow:hidden;background:" + SURFACE + "}",
    ".card:hover{border-color:" + ACCENT + "}",
    ".swatch{height:28px}",
    ".condensed .swatch{height:8px}",
    ".cardText{padding:6px 8px;display:grid;gap:2px}",
    ".cardName{font-weight:600}",
    ".cardCode{font-size:12px;color:" + MUTED + "}",
    ".badge{display:inline-block;font-size:12px;padding:1px 6px;border-radius:10px;background:" + RAISED + ";border:1px solid " + BORDER + "}",

    ".todo ul{list-style:none;margin:0;padding:0}",
    ".todo h3{margin:8px 0 4px;font-size:13px}",
    ".todoRow{display:flex;align-items:flex-start;gap:6px;padding:3px 0;border-bottom:1px solid " + BORDER + "}",
    ".todoMain{flex:1;min-width:0}",
    ".todoCourse{font-size:12px;color:" + MUTED + "}",
    // The page colour is dark where the danger colour is light, and the
    // other way round, so it reads well in every preset.
    ".urgency-overdue .badge{background:" + DANGER + ";color:var(--co-bg, #ffffff);border-color:" + DANGER + "}",
    ".urgency-today .badge{background:#b45f06;color:#ffffff;border-color:#b45f06}",
    ".urgency-soon .badge{border-color:" + ACCENT + "}",
    ".done .todoTitle{text-decoration:line-through;color:" + MUTED + "}",
    ".addRow{display:flex;gap:4px;margin-top:6px}",
    ".addRow input{flex:1;min-width:0}",
    ".ok{color:" + SUCCESS + "}",

    ".gpaHead{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}",
    ".gpaValue{font-size:26px;font-weight:600;font-variant-numeric:tabular-nums}",
    ".gradeTable{width:100%;border-collapse:collapse;font-size:13px}",
    ".gradeTable td{padding:2px 4px;border-bottom:1px solid " + BORDER + ";font-variant-numeric:tabular-nums}",
    ".gradeTable .gName{width:100%}",
    ".whatIf select,.whatIf .wiTargetInput{max-width:100%}",
    ".whatIf h3{margin:8px 0 4px;font-size:13px}",
    ".wiList{list-style:none;margin:0;padding:0}",
    ".wiRow{display:flex;align-items:center;gap:6px;padding:2px 0;border-bottom:1px solid " + BORDER + "}",
    ".wiName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}",
    ".wiRow .score{width:5.5em}",
    ".wiProjected{font-weight:600}",
    ".trendChart svg{display:block;max-height:160px}",
    ".trendChart .axis{stroke:" + BORDER + ";stroke-width:1}",
    ".trendChart .line{fill:none;stroke:" + ACCENT + ";stroke-width:2;stroke-linejoin:round}",
    ".trendChart .tick{fill:" + MUTED + ";font-size:10px}",
    ".agenda h3{margin:8px 0 4px;font-size:13px}",
    ".agendaList{list-style:none;margin:0;padding:0}",
    ".agendaRow{display:flex;align-items:flex-start;gap:6px;padding:3px 0;border-bottom:1px solid " + BORDER + "}",
    ".agendaTime{min-width:5.5em;font-variant-numeric:tabular-nums;color:" + MUTED + "}",
    ".agendaMain{flex:1;min-width:0}",
    ".agenda a{color:" + LINK + "}",
    ".tagCalendar{margin-right:4px}",
    ".dueList,.linkList{list-style:none;margin:0;padding:0}",
    ".dueLeft{white-space:nowrap;font-variant-numeric:tabular-nums}",
    ".linkList li{padding:3px 0;border-bottom:1px solid " + BORDER + "}",
    ".linkList a{color:" + LINK + "}",
    ".addLink{display:none;gap:4px;margin-top:6px;flex-wrap:wrap}",
    ".editing .addLink{display:flex}",
    ".addLink input{flex:1 1 8em;min-width:0}",
    ".linkNote{flex-basis:100%;margin:0;font-size:12px}",
    ".alert{padding:6px 8px;margin:6px 0;border:1px solid " + DANGER + ";border-left-width:4px;border-radius:4px}",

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
    ".privacyNote{align-self:center;padding:4px 10px;border-radius:16px;background:" + ACCENT + ";color:" + ON_ACCENT + ";font-weight:600}",

    "@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}",
    "@media print{:host{display:none}}",
  ].join("\n");
})();
