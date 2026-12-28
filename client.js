// Client half — the DSH module system evaluates this file as a CLASSIC script
// (plain browser JS: no import/export, no JSX; ES2015+ syntax is fine) and
// requires it to call window.__ModuleLoader__.load exactly once.
//
// Loader contract honored here:
//   * top-level code touches `window` only — `document` and every other page
//     global is used inside the factory, so script evaluation has no side
//     effects and materialization is the single place work happens;
//   * factory(require) receives the host's synchronous require, which resolves
//     ONLY the frozen seed table (here: react, react/jsx-runtime);
//   * the factory return is the module: named `apply(ctx)` + `inject`
//     (client services the module wants), any extra keys are ignored;
//   * CSS is injected inside the factory as
//     <style data-plugin="<id>" data-plugin-css="<id>/<name>.css"> appended to
//     document.head — that data-plugin attribute is how the module system
//     claims (and evicts on teardown/HMR) our stylesheet; a guard keeps
//     remounts from duplicating the tag.
//
// What apply(ctx) wires (ticket 02, the 智能体委派 settings section):
//   * locale dictionaries for zh + en under the plugin namespace;
//   * a `settings.section` slot registration rendered by the settings shell;
//   * a ConfigFormController over the plugin's settings namespace
//     ('opencode-slim' — the Loader row id), whose snapshots drive a derived
//     page state exposed to the component through the face's `hooks.page`
//     (framework turns it into props.usePage);
//   * every user action is a version-checked write (planWrite → form.mutate
//     with the snapshot revision); a foreign revision change while we have no
//     write in flight shows the「设置已更新」notice.
//
// `__test` convention: the module may expose `__test` with pure,
// host-independent pieces (constants, components, dictionaries) for the test
// harness. The loader ignores unknown keys; see README dev notes.
(function () {
  'use strict';

  var PLUGIN_ID = 'dsh-opencode-slim';
  // Settings namespace — must equal the Loader row id in cordis.patch.yml.
  var NS = 'opencode-slim';
  var CSS_PREFIX = 'dsh-opencode-slim';

  function clientCssText() {
    return [
      '.' + CSS_PREFIX + '-settings{display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px}',
      '.' + CSS_PREFIX + '-title{margin:0;font-size:16px;line-height:24px;font-weight:600}',
      '.' + CSS_PREFIX + '-intro{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}',
      '.' + CSS_PREFIX + '-notice{margin:0;background:var(--dsw-alias-bg-module-platform);border-radius:16px;padding:10px 14px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-error{margin:0;color:var(--dsw-alias-label-critical, #d0342c);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-all}',
      '.' + CSS_PREFIX + '-card{display:flex;align-items:center;gap:12px;background:var(--dsw-alias-bg-module-platform);border:1px solid var(--dsw-alias-border-l3);border-radius:16px;padding:12px 16px}',
      '.' + CSS_PREFIX + '-rowmain{flex:1;min-width:0}',
      '.' + CSS_PREFIX + '-rowtitle{margin:0;font-weight:500;display:flex;align-items:center;gap:6px}',
      '.' + CSS_PREFIX + '-rowcode{margin-left:8px;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px;font-weight:400}',
      '.' + CSS_PREFIX + '-rowdesc{margin:2px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-cells{display:flex;gap:16px}',
      '.' + CSS_PREFIX + '-cell{min-width:96px;max-width:160px}',
      '.' + CSS_PREFIX + '-cellcaption{margin:0;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-cellvalue{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.' + CSS_PREFIX + '-muted .' + CSS_PREFIX + '-cells{opacity:.4}',
      // spec H 2026-12-12: the -footnote rule is gone with the footnote copy.
      '.' + CSS_PREFIX + '-switch{position:relative;width:40px;height:24px;border-radius:12px;border:none;padding:0;background:var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.25));cursor:pointer;transition:background .15s;flex:none}',
      '.' + CSS_PREFIX + '-switch::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:999px;background:var(--dsw-alias-switch-thumb,#fff);box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .15s}',
      '.' + CSS_PREFIX + '-switch.is-on{background:var(--dsw-alias-state-business-primary)}',
      '.' + CSS_PREFIX + '-switch.is-on::after{transform:translateX(18px);background:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.' + CSS_PREFIX + '-switch:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-switch:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      // ticket 12: guidance card shown while no service is connected.
      '.' + CSS_PREFIX + '-svchint{margin:0;background:var(--dsw-alias-bg-module-platform);border-radius:16px;padding:10px 14px}',
      '.' + CSS_PREFIX + '-svchintguide{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-svchintnote{margin:4px 0 0;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px}',
      // ticket 10: composer model-menu row (compact menu-width layout).
      '.' + CSS_PREFIX + '-composerrow{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:34px;padding:6px 12px;box-sizing:border-box;user-select:none}',
      '.' + CSS_PREFIX + '-composerrowtext{display:flex;align-items:baseline;min-width:0}',
      '.' + CSS_PREFIX + '-composerrowlabel{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);white-space:nowrap}',
      '.' + CSS_PREFIX + '-composerrowmeta{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,var(--dsw-alias-label-tertiary));margin-left:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.' + CSS_PREFIX + '-select{height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3);background:transparent;color:inherit;padding:0 8px;font-size:12px;line-height:18px;cursor:pointer}',
      '.' + CSS_PREFIX + '-select:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-btn{height:28px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:0 10px;font-size:12px;line-height:18px;cursor:pointer}',
      '.' + CSS_PREFIX + '-btn:disabled{opacity:.4;cursor:default}',
      // ticket 27: ghost icon buttons — no border, the host interactive hover
      // token paints the light fill on enabled buttons only (the greyed
      // factory-scheme pair keeps its flat look). The 28px hit area, the
      // default focus ring and the disabled dimming stay untouched.
      '.' + CSS_PREFIX + '-ib{width:28px;height:28px;flex:none;border:none;border-radius:8px;background:none;color:var(--dsw-alias-label-primary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}',
      '.' + CSS_PREFIX + '-ib:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-ib svg{width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;display:block}',
      '.' + CSS_PREFIX + '-ib:not(:disabled):hover{background:var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.25))}',
      '.' + CSS_PREFIX + '-btn:focus-visible,' + CSS_PREFIX + '-select:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      // ticket 03: scheme dropdown + popovers (plugin-written per spec H).
      '.' + CSS_PREFIX + '-card{position:relative;flex-wrap:wrap}',
      '.' + CSS_PREFIX + '-menu{position:relative}',
      '.' + CSS_PREFIX + '-trigger{display:inline-flex;align-items:center;gap:6px;min-width:96px;max-width:220px;height:30px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);color:inherit;padding:0 8px 0 10px;font-size:13px;line-height:20px;cursor:pointer}',
      '.' + CSS_PREFIX + '-trigger.is-bad{border-color:var(--dsw-alias-state-danger,#e5484d)}',
      '.' + CSS_PREFIX + '-triggervalue{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.' + CSS_PREFIX + '-triggerarrow{display:inline-flex;flex:none;color:var(--dsw-alias-label-tertiary);transition:transform .15s}',
      '.' + CSS_PREFIX + '-triggerarrow.is-open{transform:rotate(180deg)}',
      '.' + CSS_PREFIX + '-triggerarrow svg{width:12px;height:12px;display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
      '.' + CSS_PREFIX + '-cell .' + CSS_PREFIX + '-trigger{width:100%;max-width:none}',
      '.' + CSS_PREFIX + '-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      // Disabled triggers (designer/fixer fixed 全部 per spec C, not-connected
      // read-only rows per spec H) must look disabled: same 置灰 convention as
      // -switch/-select/-btn, otherwise a dead control reads as broken.
      '.' + CSS_PREFIX + '-trigger:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-menupop{position:absolute;top:calc(100% + 4px);left:0;min-width:240px;max-width:340px;max-height:240px;overflow-y:auto;border:1px solid var(--dsw-alias-border-l3);border-radius:12px;background:var(--dsw-alias-bg-module-platform);box-shadow:var(--dsw-alias-shadow-overlay,0 8px 24px rgba(0,0,0,.16));padding:4px;z-index:30}',
      '.' + CSS_PREFIX + '-option{display:flex;align-items:center;gap:6px;width:100%;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:6px 10px;font-size:12px;line-height:18px;text-align:left;cursor:pointer;white-space:nowrap}',
      '.' + CSS_PREFIX + '-option.is-current{color:var(--dsw-alias-brand-primary);font-weight:600}',
      '.' + CSS_PREFIX + '-option.is-highlight{background:var(--dsw-alias-bg-module-hover,transparent)}',
      '.' + CSS_PREFIX + '-option:focus{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      '.' + CSS_PREFIX + '-optionmark{flex:none;width:14px}',
      '.' + CSS_PREFIX + '-optionlabel{overflow:hidden;text-overflow:ellipsis}',
      // ticket 04: provider group headers, the 「当前不可用」 tag on unavailable
      // models, the empty-catalog status line, and the red unavailable hint
      // under an agent row. Colors ride theme variables (danger fallback only).
      '.' + CSS_PREFIX + '-optgroup{padding:6px 10px 4px;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px;font-weight:600;white-space:nowrap}',
      '.' + CSS_PREFIX + '-optiontag{flex:none;margin-left:auto;color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d));font-size:11px;line-height:16px}',
      '.' + CSS_PREFIX + '-menustatus{margin:0;padding:8px 10px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      // issue 23: the error-state retry button under the empty-catalog line.
      '.' + CSS_PREFIX + '-menuretry{margin:2px 10px 10px;align-self:flex-start;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:2px 10px;font-size:12px;line-height:18px;cursor:pointer}',
      '.' + CSS_PREFIX + '-menuretry:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:0}',
      '.' + CSS_PREFIX + '-rowalert{flex:1 1 100%;margin:8px 0 0;color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d));font-size:12px;line-height:18px}',
      // ticket 10: muted vision note under the observer row (non-alert tone).
      '.' + CSS_PREFIX + '-rowvisionnote{flex:1 1 100%;margin:8px 0 0;color:var(--dsw-alias-label-muted,var(--dsw-alias-text-muted,#6c6c78));font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-dialog{position:absolute;top:calc(100% + 4px);right:16px;left:auto;min-width:240px;max-width:320px;border:1px solid var(--dsw-alias-border-l3);border-radius:12px;background:var(--dsw-alias-bg-module-platform);box-shadow:var(--dsw-alias-shadow-overlay,0 8px 24px rgba(0,0,0,.16));padding:14px;z-index:30}',
      '.' + CSS_PREFIX + '-dialogtitle{margin:0 0 8px;font-size:13px;line-height:20px;font-weight:600}',
      '.' + CSS_PREFIX + '-dialogmessage{margin:0 0 10px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.' + CSS_PREFIX + '-field{width:100%;height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3);background:transparent;color:inherit;padding:0 8px;font-size:12px;line-height:18px;margin-bottom:8px}',
      '.' + CSS_PREFIX + '-field:focus{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:0}',
      '.' + CSS_PREFIX + '-hint{margin:0 0 8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d))}',
      '.' + CSS_PREFIX + '-dialogactions{display:flex;justify-content:flex-end;gap:8px}',
      '.' + CSS_PREFIX + '-btnprimary{background:var(--dsw-alias-brand-primary);border:1px solid var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.' + CSS_PREFIX + '-btndanger{color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d))}',
      // ticket 05: the external-tools checkbox list (one row per connected
      // service; rows without query-class tools render grayed and uncheckable).
      '.' + CSS_PREFIX + '-svc{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:6px 10px;font-size:12px;line-height:18px;text-align:left;cursor:pointer;white-space:nowrap}',
      '.' + CSS_PREFIX + '-svc:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      '.' + CSS_PREFIX + '-svc.is-muted{opacity:.4;cursor:default}',
      // Native checkboxes follow the document `color-scheme`, so on a themed
      // surface they render as solid dark squares (or vanish) instead of a
      // readable box. Draw the control from theme tokens so every theme and
      // OS-level color-scheme gets the same visible unchecked/checked box.
      '.' + CSS_PREFIX + '-svc input[type=checkbox]{appearance:none;-webkit-appearance:none;flex:none;width:14px;height:14px;margin:0;border:1px solid var(--dsw-alias-border-l3);border-radius:4px;background:transparent;position:relative;cursor:pointer}',
      '.' + CSS_PREFIX + '-svc input[type=checkbox]:checked{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.' + CSS_PREFIX + '-svc input[type=checkbox]:checked::after{content:"";position:absolute;left:3.5px;top:0.5px;width:4px;height:8px;border:solid var(--dsw-alias-label-primary-foreground,#fff);border-width:0 2px 2px 0;transform:rotate(45deg)}',
      '.' + CSS_PREFIX + '-svc input[type=checkbox]:disabled{cursor:default}',
      '.' + CSS_PREFIX + '-svcname{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.' + CSS_PREFIX + '-svctag{flex:none;margin-left:auto;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px}',
      // Row = [checkbox + name] label, a status badge, and (for undecided
      // services) the confirmation link. The label keeps the whole
      // checkbox+name area clickable without swallowing the action button.
      '.' + CSS_PREFIX + '-svclabel{display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer}',
      '.' + CSS_PREFIX + '-svcbadge{flex:none;margin-left:auto;font-size:11px;line-height:16px;color:var(--dsw-alias-label-caption)}',
      '.' + CSS_PREFIX + '-svcbadge.is-write{color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d))}',
      '.' + CSS_PREFIX + '-svcbadge.is-unknown{color:var(--dsw-alias-label-secondary)}',
      '.' + CSS_PREFIX + '-svcaction{flex:none;border:none;background:transparent;color:var(--dsw-alias-state-business-primary);font-size:11px;line-height:16px;padding:2px 6px;border-radius:6px;cursor:pointer;white-space:nowrap}',
      '.' + CSS_PREFIX + '-svcaction:hover{background:var(--dsw-alias-bg-module-hover,rgba(0,0,0,.06))}',
      '.' + CSS_PREFIX + '-svcaction:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      // 工具级例外 (spec Q5): the per-service expander and the expanded
      // per-tool region (three-state buttons: name + state + reason).
      '.' + CSS_PREFIX + '-svcexpander{flex:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;padding:2px 6px;border-radius:6px;cursor:pointer;white-space:nowrap}',
      '.' + CSS_PREFIX + '-svcexpander:hover{background:var(--dsw-alias-bg-module-hover,rgba(0,0,0,.06))}',
      '.' + CSS_PREFIX + '-svcexpander:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      '.' + CSS_PREFIX + '-toolregion{display:flex;flex-direction:column;gap:4px;margin:4px 0 2px 24px}',
      '.' + CSS_PREFIX + '-toolrow{display:flex;align-items:center;gap:8px;border:none;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;padding:4px 8px;border-radius:8px;cursor:pointer;text-align:left}',
      '.' + CSS_PREFIX + '-toolrow:hover{background:var(--dsw-alias-bg-module-hover,rgba(0,0,0,.06))}',
      '.' + CSS_PREFIX + '-toolrow:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      '.' + CSS_PREFIX + '-toolname{flex:none}',
      '.' + CSS_PREFIX + '-toolstate{flex:none;color:var(--dsw-alias-label-secondary)}',
      '.' + CSS_PREFIX + '-toolreason{margin-left:auto;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px}',
      // ticket 21: one page card holds the scheme / master / preference rows
      // with divider lines; per-agent cards follow under their heading. The
      // dialog anchors to the row's action cluster instead of the card.
      '.' + CSS_PREFIX + '-pagecard{background:var(--dsw-alias-bg-module-platform);border:1px solid var(--dsw-alias-border-l3);border-radius:16px;padding:0 16px}',
      '.' + CSS_PREFIX + '-prow{position:relative;display:flex;align-items:center;gap:16px;padding:12px 0}',
      '.' + CSS_PREFIX + '-prow + .' + CSS_PREFIX + '-prow{border-top:1px solid var(--dsw-alias-border-l3)}',
      '.' + CSS_PREFIX + '-pinfo{flex:1;min-width:0}',
      '.' + CSS_PREFIX + '-help{position:relative;display:inline-flex;flex:none}',
      '.' + CSS_PREFIX + '-helpbtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border-radius:50%;border:none;background:transparent;color:var(--dsw-alias-label-secondary,inherit);font-size:14px;line-height:1;cursor:pointer}',
      '.' + CSS_PREFIX + '-helpbtn:hover{color:var(--dsw-alias-label-primary,inherit)}',
      '.' + CSS_PREFIX + '-helpbtn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      '.' + CSS_PREFIX + '-helppop{position:absolute;top:calc(100% + 6px);left:0;z-index:30;width:min(420px,90vw);max-width:420px;padding:12px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary,inherit);font-size:12px;line-height:19px;box-shadow:var(--dsw-alias-shadow-overlay,0 8px 24px rgba(0,0,0,.16));text-align:left;white-space:normal}',
      '.' + CSS_PREFIX + '-helpcode{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;padding:1px 5px;border-radius:5px;background:var(--dsw-alias-bg-embed,rgba(127,127,127,.14))}',
      '.' + CSS_PREFIX + '-pacts{position:relative;display:flex;align-items:center;gap:8px;flex:none}',
      '.' + CSS_PREFIX + '-sechead{margin:0 2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px;font-weight:400}',
      // ticket 21: the specialist card stacks vertically — a name row over a
      // 3-cell grid (模型 / 推理强度 / 外部工具) with the fallback chain panel
      // below (ticket 26 hosts the chain itself; the indent row is gone).
      // The old flex -card rules above are overridden here; position:relative
      // survives for the popovers.
      '.' + CSS_PREFIX + '-card{display:block}',
      '.' + CSS_PREFIX + '-arow{display:flex;align-items:center;gap:8px;margin-bottom:10px}',
      '.' + CSS_PREFIX + '-aname{font-weight:600;white-space:nowrap}',
      '.' + CSS_PREFIX + '-acode{color:var(--dsw-alias-label-caption);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1;font-weight:400}',
      '.' + CSS_PREFIX + '-aduty{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-chip{flex:none;border:1px solid var(--dsw-alias-border-l3);border-radius:4px;padding:2px 6px;color:var(--dsw-alias-label-caption);font-size:12px;line-height:1;white-space:nowrap}',
      '.' + CSS_PREFIX + '-agrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 12px}',
      // Ticket 08: the conversation-route row is a two-column read-only grid.
      '.' + CSS_PREFIX + '-agrid.is-two{grid-template-columns:repeat(2,minmax(0,1fr))}',
      '.' + CSS_PREFIX + '-asub{display:block;margin-top:10px}',
      '.' + CSS_PREFIX + '-agrid .' + CSS_PREFIX + '-cell{min-width:0;max-width:none}',
      '.' + CSS_PREFIX + '-muted .' + CSS_PREFIX + '-agrid,.' + CSS_PREFIX + '-muted .' + CSS_PREFIX + '-asub{opacity:.4}',
      // ticket 04 (upstream-parity): the one-shot self-check — a full-width
      // result block under its page row; verdict dots ride the state tokens.
      '.' + CSS_PREFIX + '-doctor{flex:1 1 100%;display:flex;flex-direction:column;gap:4px;margin:2px 0 12px;padding-left:2px}',
      '.' + CSS_PREFIX + '-doctorline{display:flex;align-items:baseline;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);flex-wrap:wrap}',
      '.' + CSS_PREFIX + '-doctorname{color:var(--dsw-alias-label-primary);white-space:nowrap}',
      '.' + CSS_PREFIX + '-dot{flex:none;align-self:center;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#22c55e)}',
      '.' + CSS_PREFIX + '-dot.is-bad{background:var(--dsw-alias-state-danger,#e5484d)}',
      '.' + CSS_PREFIX + '-dot.is-muted{background:var(--dsw-alias-label-muted,var(--dsw-alias-text-muted,#6c6c78))}',
      '.' + CSS_PREFIX + '-doctorreason{color:var(--dsw-alias-label-danger,var(--dsw-alias-state-danger,#e5484d))}',
      '.' + CSS_PREFIX + '-doctorhint{color:var(--dsw-alias-label-muted,var(--dsw-alias-text-muted,#6c6c78))}',
      '.' + CSS_PREFIX + '-doctorprobe{margin:0;padding-left:2px}',
      '.' + CSS_PREFIX + '-doctorprobesummary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-muted,var(--dsw-alias-text-muted,#6c6c78))}',
      '.' + CSS_PREFIX + '-doctorprobesummary::-webkit-details-marker{display:none}',
      '.' + CSS_PREFIX + '-doctorprobe[open] .' + CSS_PREFIX + '-probechevron svg{transform:rotate(180deg)}',
      '.' + CSS_PREFIX + '-probechevron{display:inline-flex}',
      '.' + CSS_PREFIX + '-probechevron svg{width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;transition:transform .15s ease}',
      '.' + CSS_PREFIX + '-doctor.is-empty{display:none}',
      // ticket 26 (spec 2026-12-15 美化定稿 决策 1+2): the fallback chain
      // panel — an embedded full-width card with caption, numbered rows and
      // a dashed add bar; the remove control is a 22px × ghost icon.
      '.' + CSS_PREFIX + '-fbpanel{display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-embed,rgba(127,127,127,.14));border:1px solid var(--dsw-alias-border-l3);border-radius:8px;padding:10px 12px}',
      '.' + CSS_PREFIX + '-fbpanel.is-locked{opacity:.4}',
      // ticket 07 (2026-12-27): the top-level chain card roots on -mainchain,
      // not -fbpanel, so it needs its own locked rule.
      '.' + CSS_PREFIX + '-mainchain.is-locked{opacity:.4}',
      '.' + CSS_PREFIX + '-fbrows{display:flex;flex-direction:column;gap:8px}',
      '.' + CSS_PREFIX + '-fbentry{display:flex;align-items:center;gap:8px;min-width:0}',
      '.' + CSS_PREFIX + '-fbno{flex:none;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:16px;font-weight:500;text-align:center}',
      '.' + CSS_PREFIX + '-fbentry .' + CSS_PREFIX + '-menu{flex:1 1 0;min-width:0;width:auto}',
      '.' + CSS_PREFIX + '-fbentry .' + CSS_PREFIX + '-trigger{width:100%;max-width:none;min-width:0}',
      '.' + CSS_PREFIX + '-fbremove{flex:none;width:22px;height:22px;border:none;border-radius:6px;background:none;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}',
      '.' + CSS_PREFIX + '-fbremove svg{width:12px;height:12px;display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
      '.' + CSS_PREFIX + '-fbremove:not(:disabled):hover{background:var(--dsw-alias-hover-danger);color:var(--dsw-alias-state-error-primary)}',
      '.' + CSS_PREFIX + '-fbremove:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-fbremove:focus-visible,.' + CSS_PREFIX + '-fbadd:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      '.' + CSS_PREFIX + '-fbadd{width:100%;height:30px;border:1px dashed var(--dsw-alias-border-l3);border-radius:8px;background:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;cursor:pointer;padding:0}',
      '.' + CSS_PREFIX + '-fbadd:not(:disabled):hover{color:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary)}',
      '.' + CSS_PREFIX + '-fbadd:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-fbnotes{display:flex;flex-direction:column;gap:2px}',
      '.' + CSS_PREFIX + '-fbnote{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      // ticket 28 (spec 2026-12-15 增量决策 4): self-check row polish — the
      // verdict words ride the same state tokens as the dots (word and dot
      // resolve to one color), hints align to the dot center, and a running
      // button pulses three 4px dots (static under prefers-reduced-motion).
      '.' + CSS_PREFIX + '-docstate{color:var(--dsw-alias-state-success-primary,#22c55e)}',
      '.' + CSS_PREFIX + '-docstate.is-ok{color:var(--dsw-alias-state-success-primary,#22c55e)}',
      '.' + CSS_PREFIX + '-docstate.is-bad{color:var(--dsw-alias-state-danger,#e5484d)}',
      '.' + CSS_PREFIX + '-doctorline{margin:0}',
      '.' + CSS_PREFIX + '-doctorhint{margin:0;padding-left:14px}',
      '.' + CSS_PREFIX + '-dotrun{display:inline-flex;align-items:center;gap:3px;margin-left:6px;vertical-align:middle}',
      '.' + CSS_PREFIX + '-dotrun i{width:4px;height:4px;border-radius:50%;background:currentColor;animation:dsh-opencode-slim-dotpulse 1.2s ease-in-out infinite}',
      '.' + CSS_PREFIX + '-dotrun i:nth-child(2){animation-delay:0.2s}',
      '.' + CSS_PREFIX + '-dotrun i:nth-child(3){animation-delay:0.4s}',
      '@keyframes dsh-opencode-slim-dotpulse{0%,100%{opacity:.3}50%{opacity:1}}',
      '@media (prefers-reduced-motion: reduce){.' + CSS_PREFIX + '-dotrun i{animation:none;opacity:1}}',
      // ticket 29: the delete-confirmation confirm button upgrades to the
      // danger-solid variant — state-error fill under the inverted primary
      // label; the cancel button keeps the ghost -btn. The host ships no
      // danger-solid hover token, so no hover recolor is defined, and the
      // focus ring stays on the shared -btn:focus-visible rule
      // (--dsw-focus-ring-color). Overrides the red-ghost -btndanger above.
      '.' + CSS_PREFIX + '-btndanger{background:var(--dsw-alias-state-error-primary,#ec1313);border:1px solid var(--dsw-alias-state-error-primary,#ec1313);color:var(--dsw-alias-label-primary-foreground,#fff)}',
    ].join('\n');
  }

  function ensureStylesheet(document) {
    var head = document.head;
    if (head === null) {
      throw new Error('dsh-opencode-slim: document.head missing at materialization');
    }
    var cssText = clientCssText();
    var existing = head.querySelector('style[data-plugin="' + PLUGIN_ID + '"]');
    if (existing !== null) {
      // A long-lived host document keeps the first <style> across face
      // reloads, so an updated CSS payload would never apply if we just
      // reused it — refresh the text in lockstep with this bundle.
      if (existing.textContent !== cssText) {
        existing.textContent = cssText;
      }
      return existing;
    }
    var tag = document.createElement('style');
    tag.setAttribute('data-plugin', PLUGIN_ID);
    tag.setAttribute('data-plugin-css', PLUGIN_ID + '/client.css');
    tag.textContent = cssText;
    head.appendChild(tag);
    return tag;
  }

  // ── pure configuration layer ─────────────────────────────────────────────
  // Mirrors config.js verbatim (zero-import JSON in / JSON out); a parity test
  // asserts both copies agree. Keep the two in lockstep.

  var AGENT_IDS = ['explorer', 'oracle', 'designer', 'fixer', 'observer'];

  var FACTORY_SCHEME_ID = 'default';

  /** 子智能体调用策略 (ADR 0005): propensity tiers of the routing section. */
  var DELEGATION_STRATEGIES = ['conservative', 'balanced', 'aggressive'];

  /** Max scheme-name length after trimming (spec B: 1–40 characters). */
  var SCHEME_NAME_MAX = 40;

  /** Ticket 05 (ADR 0008): at most three ordered fallback routes per specialist. */
  var MAX_FALLBACKS = 3;

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  // Connection hands every unary RPC back as the {ok, value} envelope; a bare
  // read of the shell is the issue-25 bug (permanent 不可用). Every consumer
  // goes through here — the envelope scan test asserts no naked reads remain.
  function unwrapRpc(response) {
    if (response !== null && typeof response === 'object' && response.ok === true && isPlainObject(response.value)) {
      return response.value;
    }
    return null;
  }

  // The failure half of the same envelope: the gateway answers a failed face
  // call with {ok: false, error: {message}}. One reader keeps the failure
  // shape out of the consumer too — a shape change stays a one-place edit,
  // and the scan test keeps both ok-comparisons inside these two helpers.
  function unwrapRpcError(response) {
    if (
      response !== null &&
      typeof response === 'object' &&
      response.ok === false &&
      response.error !== null &&
      typeof response.error === 'object' &&
      typeof response.error.message === 'string' &&
      response.error.message !== ''
    ) {
      return response.error.message;
    }
    return null;
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function defaultAssignment() {
    return {
      enabled: true,
      model: 'inherit',
      effort: 'default',
      // Ticket 05 (ADR 0008): ordered fallback list replacing the legacy
      // fallbackModel/fallbackEffort single slot; entries are concrete routes
      // ({provider, model, effort}) or the '' placeholder addFallback writes.
      fallbacks: [],
      externalTools: 'all',
    };
  }

  function factoryScheme() {
    var specialists = {};
    for (var i = 0; i < AGENT_IDS.length; i++) specialists[AGENT_IDS[i]] = defaultAssignment();
    return { id: FACTORY_SCHEME_ID, name: '', specialists: specialists };
  }

  function defaultConfig() {
    return { enabled: true, specialistsFirst: true, delegationStrategy: 'balanced', activeScheme: FACTORY_SCHEME_ID, schemes: [factoryScheme()], externalToolPolicies: {}, externalToolExceptions: {}, mainFallbacks: [] };
  }

  function isModelRef(value) {
    return isPlainObject(value) && typeof value.provider === 'string' && typeof value.model === 'string';
  }

  /** Repair one fallback-list entry into schema-valid shape (ADR 0008): a
   * non-string provider/model repairs to '' (the unset placeholder addFallback
   * writes), an unknown effort repairs to 'default' — tiers are
   * catalog-dependent, so stored values stay plain strings. */
  function normalizeFallbackEntry(value) {
    var entry = isPlainObject(value) ? cloneJson(value) : {};
    return {
      provider: typeof entry.provider === 'string' ? entry.provider : '',
      model: typeof entry.model === 'string' ? entry.model : '',
      effort: typeof entry.effort === 'string' ? entry.effort : 'default',
    };
  }

  /** A concrete fallback entry: both the provider and the model are set. */
  function isConcreteFallback(entry) {
    return isPlainObject(entry)
      && typeof entry.provider === 'string' && entry.provider !== ''
      && typeof entry.model === 'string' && entry.model !== '';
  }

  /** Repair the main-session fallback list (ADR 0013) into schema-valid shape
   * (never mutating the input). Same per-entry repair as the per-specialist
   * fallbacks, truncating to MAX_FALLBACKS; a non-list lands empty — the chain
   * is off. Placeholder entries (empty provider or model) are kept: the
   * settings UI writes them for half-finished rows, and the fallback chain
   * filters them out at read time (isConcreteFallback). */
  function normalizeMainFallbacks(values, limit) {
    if (limit === undefined) limit = MAX_FALLBACKS;
    if (!Array.isArray(values)) return [];
    return values.slice(0, limit).map(normalizeFallbackEntry);
  }

  /** Repair one assignment object into schema-valid shape (never mutating input). */
  function normalizeAssignment(value) {
    var out = isPlainObject(value) ? cloneJson(value) : {};
    out.enabled = typeof out.enabled === 'boolean' ? out.enabled : true;
    out.model = isModelRef(out.model) ? out.model : 'inherit';
    out.effort = typeof out.effort === 'string' ? out.effort : 'default';
    // Ticket 05 (ADR 0008): the ordered fallback list replaced the legacy
    // fallbackModel/fallbackEffort single slot. A stored legacy shape migrates
    // into the list on read (a concrete legacy slot becomes entry 0); the old
    // fields are dropped afterwards, so the next whole-schemes write stores the
    // converged shape and the migration happens exactly once. Entries repair
    // item by item and the list truncates to MAX_FALLBACKS.
    if (Array.isArray(out.fallbacks)) {
      out.fallbacks = out.fallbacks.slice(0, MAX_FALLBACKS).map(normalizeFallbackEntry);
    } else if (isModelRef(out.fallbackModel)) {
      out.fallbacks = [normalizeFallbackEntry({ provider: out.fallbackModel.provider, model: out.fallbackModel.model, effort: out.fallbackEffort })];
    } else {
      out.fallbacks = [];
    }
    delete out.fallbackModel;
    delete out.fallbackEffort;
    var tools = out.externalTools;
    var validList = Array.isArray(tools) && tools.every(function (item) { return typeof item === 'string'; });
    out.externalTools = tools === 'all' || validList ? (tools === 'all' ? 'all' : tools.slice()) : 'all';
    // ADR 0009: the per-specialist promptAppend track was removed; a stored
    // value is dropped so the next whole-schemes write converges the shape
    // (same one-write convergence as the legacy fallback-slot migration).
    delete out.promptAppend;
    return out;
  }

  /** One scheme entry: repaired in place (never mutating the input). */
  function normalizeScheme(entry) {
    var out = cloneJson(entry);
    if (typeof out.id !== 'string' || out.id === '') out.id = FACTORY_SCHEME_ID;
    if (typeof out.name !== 'string') out.name = '';
    if (!isPlainObject(out.specialists)) {
      out.specialists = {};
    } else {
      var specialists = {};
      var keys = Object.keys(out.specialists);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var value = out.specialists[key];
        if (AGENT_IDS.indexOf(key) !== -1) {
          specialists[key] = normalizeAssignment(value);
        } else if (isPlainObject(value)) {
          specialists[key] = cloneJson(value);
        }
        // unknown keys with non-object values are dropped
      }
      for (var j = 0; j < AGENT_IDS.length; j++) {
        if (!(AGENT_IDS[j] in specialists)) specialists[AGENT_IDS[j]] = defaultAssignment();
      }
      out.specialists = specialists;
    }
    return out;
  }

  /**
   * Repair an arbitrary stored config into the canonical shape. Returns a new
   * object; the input is never mutated.
   */
  function normalizeConfig(raw) {
    var base = isPlainObject(raw) ? raw : {};
    var enabled = typeof base.enabled === 'boolean' ? base.enabled : true;

    var rawSchemes = Array.isArray(base.schemes) ? base.schemes.filter(isPlainObject) : [];
    var schemes = [];
    var seenIds = {};
    var hasFactory = false;
    for (var i = 0; i < rawSchemes.length; i++) {
      var scheme = normalizeScheme(rawSchemes[i]);
      if (seenIds[scheme.id]) continue;
      seenIds[scheme.id] = true;
      if (scheme.id === FACTORY_SCHEME_ID) hasFactory = true;
      schemes.push(scheme);
    }
    if (!hasFactory) schemes.unshift(factoryScheme());

    var activeScheme = typeof base.activeScheme === 'string' ? base.activeScheme : FACTORY_SCHEME_ID;
    var known = false;
    for (var k = 0; k < schemes.length; k++) {
      if (schemes[k].id === activeScheme) known = true;
    }
    if (!known) activeScheme = FACTORY_SCHEME_ID;

    var delegationStrategy = DELEGATION_STRATEGIES.indexOf(base.delegationStrategy) !== -1 ? base.delegationStrategy : 'balanced';

    return {
      enabled: enabled,
      specialistsFirst: typeof base.specialistsFirst === 'boolean' ? base.specialistsFirst : true,
      delegationStrategy: delegationStrategy,
      activeScheme: activeScheme,
      schemes: schemes,
      externalToolPolicies: normalizeExternalToolPolicies(base.externalToolPolicies),
      externalToolExceptions: normalizeExternalToolExceptions(base.externalToolExceptions),
      mainFallbacks: normalizeMainFallbacks(base.mainFallbacks),
    };
  }

  /** The active scheme object of a normalized config (always exists post-normalization). */
  function activeSchemeOf(config) {
    for (var i = 0; i < config.schemes.length; i++) {
      if (config.schemes[i].id === config.activeScheme) return config.schemes[i];
    }
    return null;
  }

  // ── scheme CRUD (ticket 03) ──────────────────────────────────────────────
  // Validation and the create / rename / delete / select rules of spec B as
  // pure functions. Reason codes are locale-neutral ('empty' | 'long' |
  // 'duplicate'); the client maps them to zh/en hint copy. Mirrors config.js
  // verbatim (parity-tested).

  /**
   * Validate a user-entered scheme name against the stored schemes.
   * Trimmed length must be 1–SCHEME_NAME_MAX; unique case-insensitively against
   * every other scheme's stored (trimmed) name. `excludeId` leaves one scheme
   * out of the duplicate check so a scheme may keep its own name on rename.
   * Returns { ok: true, name } with the trimmed name, or
   * { ok: false, reason: 'empty' | 'long' | 'duplicate' }.
   */
  function validateSchemeName(name, schemes, excludeId) {
    if (typeof name !== 'string') return { ok: false, reason: 'empty' };
    var trimmed = name.trim();
    if (trimmed.length === 0) return { ok: false, reason: 'empty' };
    if (trimmed.length > SCHEME_NAME_MAX) return { ok: false, reason: 'long' };
    var lower = trimmed.toLowerCase();
    var list = Array.isArray(schemes) ? schemes : [];
    for (var i = 0; i < list.length; i++) {
      var scheme = list[i];
      if (!isPlainObject(scheme)) continue;
      if (typeof scheme.id === 'string' && scheme.id === excludeId) continue;
      if (typeof scheme.name === 'string' && scheme.name.trim().toLowerCase() === lower) {
        return { ok: false, reason: 'duplicate' };
      }
    }
    return { ok: true, name: trimmed };
  }

  /**
   * The smallest unused 'scheme-N' id (N ≥ 1). Deliberately deterministic (no
   * Math.random / Date.now) so the pure layer stays JSON-in / JSON-out and the
   * parity test can compare both copies exactly.
   */
  function nextSchemeId(schemes) {
    var taken = {};
    var list = Array.isArray(schemes) ? schemes : [];
    for (var i = 0; i < list.length; i++) {
      var scheme = list[i];
      if (isPlainObject(scheme) && typeof scheme.id === 'string' && scheme.id !== '') {
        taken[scheme.id] = true;
      }
    }
    for (var n = 1; ; n++) {
      var id = 'scheme-' + n;
      if (!taken[id]) return id;
    }
  }

  /** A brand-new scheme object: full deep copy of the source, new id and name. */
  function createSchemeFrom(source, id, name) {
    var scheme = cloneJson(isPlainObject(source) ? source : {});
    scheme.id = id;
    scheme.name = name;
    return scheme;
  }

  /**
   * Apply one user action to a (possibly unnormalized) config.
   * Returns the full next config, or null when the action is invalid.
   */
  function applyAction(config, action) {
    if (!isPlainObject(action) || typeof action.type !== 'string') return null;
    var next = normalizeConfig(config);
    if (action.type === 'toggleMaster') {
      if (typeof action.value !== 'boolean') return null;
      next.enabled = action.value;
      return next;
    }
    if (action.type === 'toggleSpecialistsFirst') {
      if (typeof action.value !== 'boolean') return null;
      next.specialistsFirst = action.value;
      return next;
    }
    if (action.type === 'setDelegationStrategy') {
      if (DELEGATION_STRATEGIES.indexOf(action.value) === -1) return null;
      next.delegationStrategy = action.value;
      return next;
    }
    if (action.type === 'toggleSpecialist') {
      if (AGENT_IDS.indexOf(action.agent) === -1 || typeof action.value !== 'boolean') return null;
      return withSpecialistField(next, action.agent, 'enabled', action.value);
    }
    if (action.type === 'selectScheme') {
      if (typeof action.id !== 'string') return null;
      var known = false;
      for (var k = 0; k < next.schemes.length; k++) {
        if (next.schemes[k].id === action.id) known = true;
      }
      if (!known) return null;
      next.activeScheme = action.id;
      return next;
    }
    if (action.type === 'createScheme') {
      var verdict = validateSchemeName(action.name, next.schemes);
      if (!verdict.ok) return null;
      var source = activeSchemeOf(next);
      if (source === null) return null;
      // Full independent copy of the current scheme, appended in creation
      // order, and the new scheme becomes active (spec B: 新建方案).
      next.schemes.push(createSchemeFrom(source, nextSchemeId(next.schemes), verdict.name));
      next.activeScheme = next.schemes[next.schemes.length - 1].id;
      return next;
    }
    if (action.type === 'renameScheme') {
      if (typeof action.id !== 'string') return null;
      var target = null;
      for (var r = 0; r < next.schemes.length; r++) {
        if (next.schemes[r].id === action.id) target = next.schemes[r];
      }
      if (target === null || target.id === FACTORY_SCHEME_ID) return null; // factory: no rename
      var renameVerdict = validateSchemeName(action.name, next.schemes, target.id);
      if (!renameVerdict.ok) return null;
      var targetIndex = -1;
      for (var t2 = 0; t2 < next.schemes.length; t2++) {
        if (next.schemes[t2] === target) targetIndex = t2;
      }
      var renamedScheme = cloneJson(target);
      renamedScheme.name = renameVerdict.name;
      next.schemes[targetIndex] = renamedScheme;
      return next;
    }
    if (action.type === 'deleteScheme') {
      if (typeof action.id !== 'string' || action.id === FACTORY_SCHEME_ID) return null; // factory: no delete
      var deleteIndex = -1;
      for (var d = 0; d < next.schemes.length; d++) {
        if (next.schemes[d].id === action.id) deleteIndex = d;
      }
      if (deleteIndex === -1) return null;
      next.schemes.splice(deleteIndex, 1);
      // Deleting the current scheme falls back to 默认; deleting any other
      // scheme leaves the selection untouched (spec B).
      if (next.activeScheme === action.id) next.activeScheme = FACTORY_SCHEME_ID;
      return next;
    }
    if (action.type === 'selectModel') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      var model = action.model;
      if (model !== 'inherit' && !isModelRef(model)) return null;
      // Shape-only validation on purpose: the catalog gates which options the
      // UI lists, but stored settings stay catalog-independent so schemes
      // survive catalogs changing underneath them (spec B: plain stored values).
      var written = model === 'inherit'
        ? 'inherit'
        : { provider: model.provider, model: model.model };
      return withSpecialistField(next, action.agent, 'model', written);
    }
    if (action.type === 'selectEffort') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      if (typeof action.effort !== 'string' || action.effort === '') return null;
      var effortScheme = activeSchemeOf(next);
      if (effortScheme === null) return null;
      // The effort control is locked while the model follows the main session
      // (spec H): no effort write may slip through in that state.
      if (normalizeAssignment(effortScheme.specialists[action.agent]).model === 'inherit') return null;
      return withSpecialistField(next, action.agent, 'effort', action.effort);
    }
    if (action.type === 'selectFallbackModel') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      var fbModel = action.model;
      // Ticket 05: a list entry is always a concrete route — 跟随主会话 is the
      // empty list, not an entry state; removal goes through removeFallback.
      if (!isModelRef(fbModel)) return null;
      var fbScheme = activeSchemeOf(next);
      if (fbScheme === null) return null;
      // The whole fallback group is locked while the primary model follows
      // the main session (spec H, tickets 17/05): no fallback write slips
      // through in that state.
      if (normalizeAssignment(fbScheme.specialists[action.agent]).model === 'inherit') return null;
      var fbAssignment = normalizeAssignment(fbScheme.specialists[action.agent]);
      if (action.index >= fbAssignment.fallbacks.length) return null;
      return withFallbackEntry(next, action.agent, action.index, {
        provider: fbModel.provider,
        model: fbModel.model,
      });
    }
    if (action.type === 'selectFallbackEffort') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      if (typeof action.effort !== 'string' || action.effort === '') return null;
      var fbeScheme = activeSchemeOf(next);
      if (fbeScheme === null) return null;
      var fbeAssignment = normalizeAssignment(fbeScheme.specialists[action.agent]);
      // Locked while the primary model follows the main session (group lock)
      // or the entry's own model is unset (two-stage lock, per entry — spec H):
      // no write slips through.
      if (fbeAssignment.model === 'inherit') return null;
      if (action.index >= fbeAssignment.fallbacks.length) return null;
      if (!isConcreteFallback(fbeAssignment.fallbacks[action.index])) return null;
      return withFallbackEntry(next, action.agent, action.index, { effort: action.effort });
    }
    if (action.type === 'addFallback') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      var addScheme = activeSchemeOf(next);
      if (addScheme === null) return null;
      // Group lock (spec H): no fallback write while the primary follows.
      if (normalizeAssignment(addScheme.specialists[action.agent]).model === 'inherit') return null;
      var addAssignment = normalizeAssignment(addScheme.specialists[action.agent]);
      if (addAssignment.fallbacks.length >= MAX_FALLBACKS) return null;
      return withFallbackEntry(next, action.agent, addAssignment.fallbacks.length, { provider: '', model: '', effort: 'default' });
    }
    if (action.type === 'removeFallback') {
      if (AGENT_IDS.indexOf(action.agent) === -1) return null;
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      var rmScheme = activeSchemeOf(next);
      if (rmScheme === null) return null;
      if (normalizeAssignment(rmScheme.specialists[action.agent]).model === 'inherit') return null;
      var rmAssignment = normalizeAssignment(rmScheme.specialists[action.agent]);
      if (action.index >= rmAssignment.fallbacks.length) return null;
      return withoutFallbackEntry(next, action.agent, action.index);
    }
    // Main-session fallback chain (ADR 0013, ticket 03): a top-level ordered
    // route list, independent of schemes. Entries are always concrete routes
    // — the two-stage per-entry lock still applies (an entry's effort stays
    // locked while that entry's model is unset). No group lock: the chain has
    // no 跟随主会话 state; the master switch only greys the panel in the UI.
    if (action.type === 'addMainFallback') {
      if (next.mainFallbacks.length >= MAX_FALLBACKS) return null;
      next.mainFallbacks.push({ provider: '', model: '', effort: 'default' });
      return next;
    }
    if (action.type === 'removeMainFallback') {
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      if (action.index >= next.mainFallbacks.length) return null;
      next.mainFallbacks.splice(action.index, 1);
      return next;
    }
    if (action.type === 'selectMainFallbackModel') {
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      if (action.index >= next.mainFallbacks.length) return null;
      // Ticket 05 precedent: a list entry is always a concrete route.
      if (!isModelRef(action.model)) return null;
      var mainEntry = next.mainFallbacks[action.index];
      mainEntry.provider = action.model.provider;
      mainEntry.model = action.model.model;
      return next;
    }
    if (action.type === 'selectMainFallbackEffort') {
      if (!Number.isInteger(action.index) || action.index < 0) return null;
      if (action.index >= next.mainFallbacks.length) return null;
      if (typeof action.effort !== 'string' || action.effort === '') return null;
      var mainEffortEntry = next.mainFallbacks[action.index];
      // Two-stage lock: no effort write while the entry model is unset.
      if (!isConcreteFallback(mainEffortEntry)) return null;
      mainEffortEntry.effort = action.effort;
      return next;
    }
    if (action.type === 'selectExternalTools') {
      // Only the read-only agents (侦察/顾问/观察) may narrow their tool set;
      // designer/fixer keep the fixed 全部 policy and are not writable.
      if (READ_ONLY_AGENT_IDS.indexOf(action.agent) === -1) return null;
      var toolsValue = action.value;
      var toolsValid = toolsValue === 'all'
        || (Array.isArray(toolsValue) && toolsValue.every(function (item) { return typeof item === 'string'; }));
      if (!toolsValid) return null;
      // Shape-only validation on purpose: the service list gates which rows the
      // UI shows, but stored settings stay snapshot-independent so explicit
      // lists survive services coming and going (spec B: plain stored values).
      return withSpecialistField(next, action.agent, 'externalTools', toolsValue === 'all' ? 'all' : toolsValue.slice());
    }
    if (action.type === 'setExternalPolicy') {
      // Service-level read-only confirmation (mirror of config.js): unlocks a
      // service whose readOnly status could not be determined; 'auto' revokes.
      if (typeof action.id !== 'string' || action.id === '') return null;
      if (action.mode !== 'read-only' && action.mode !== 'auto') return null;
      var policies = normalizeExternalToolPolicies(next.externalToolPolicies);
      if (action.mode === 'read-only') policies[action.id] = 'read-only';
      else delete policies[action.id];
      next.externalToolPolicies = policies;
      return next;
    }
    if (action.type === 'setToolException') {
      // Tool-level exception over the read-only mask (mirror of config.js,
      // spec Q6): 'allow' rescues a blocked query, 'deny' silences an
      // allowed one, null returns to the default verdict. Exact
      // `mcp__<service>__<tool>` names only — the action layer is the scope
      // guard, the dict layer stays permissive for older payloads.
      if (typeof action.name !== 'string' || !action.name.startsWith(MCP_TOOL_PREFIX)) return null;
      const exceptions = toggleToolException(next.externalToolExceptions, action.name, action.verdict);
      if (exceptions === null) return null;
      next.externalToolExceptions = exceptions;
      return next;
    }
    return null;
  }

  /** Replace one field of one specialist assignment in the active scheme. */
  function withSpecialistField(next, agent, field, value) {
    var scheme = activeSchemeOf(next);
    if (scheme === null) return null;
    var schemeIndex = -1;
    for (var w = 0; w < next.schemes.length; w++) {
      if (next.schemes[w] === scheme) schemeIndex = w;
    }
    var assignment = normalizeAssignment(scheme.specialists[agent]);
    var specialists = cloneJson(scheme.specialists);
    specialists[agent] = cloneJson(assignment);
    specialists[agent][field] = value;
    var nextScheme = cloneJson(scheme);
    nextScheme.specialists = specialists;
    next.schemes[schemeIndex] = nextScheme;
    return next;
  }

  /** Patch one fallback-list entry (ticket 05): merges the given fields into
   * the entry at `index` and stores the whole assignment back. */
  function withFallbackEntry(next, agent, index, patch) {
    var scheme = activeSchemeOf(next);
    if (scheme === null) return null;
    var schemeIndex = -1;
    for (var w = 0; w < next.schemes.length; w++) {
      if (next.schemes[w] === scheme) schemeIndex = w;
    }
    var assignment = normalizeAssignment(scheme.specialists[agent]);
    var specialists = cloneJson(scheme.specialists);
    specialists[agent] = cloneJson(assignment);
    var fallbacks = specialists[agent].fallbacks.slice();
    fallbacks[index] = { ...fallbacks[index], ...patch };
    specialists[agent].fallbacks = fallbacks;
    var nextScheme = cloneJson(scheme);
    nextScheme.specialists = specialists;
    next.schemes[schemeIndex] = nextScheme;
    return next;
  }

  /** Remove the fallback-list entry at `index` (ticket 05) and store the whole
   * assignment back. */
  function withoutFallbackEntry(next, agent, index) {
    var scheme = activeSchemeOf(next);
    if (scheme === null) return null;
    var schemeIndex = -1;
    for (var w = 0; w < next.schemes.length; w++) {
      if (next.schemes[w] === scheme) schemeIndex = w;
    }
    var assignment = normalizeAssignment(scheme.specialists[agent]);
    var specialists = cloneJson(scheme.specialists);
    specialists[agent] = cloneJson(assignment);
    var fallbacks = specialists[agent].fallbacks.slice();
    fallbacks.splice(index, 1);
    specialists[agent].fallbacks = fallbacks;
    var nextScheme = cloneJson(scheme);
    nextScheme.specialists = specialists;
    next.schemes[schemeIndex] = nextScheme;
    return next;
  }

  /**
   * Turn one user action into settings path operations (version-checked writes).
   * Whole-top-level-field writes only: every path targets a volatile field, the
   * write replaces that volatile subtree atomically, and values are schema-valid
   * because they come from normalizeConfig. Returns operations or null.
   */
  function planWrite(config, action) {
    var next = applyAction(config, action);
    if (next === null) return null;
    if (action.type === 'toggleMaster') {
      return [{ op: 'set', path: ['enabled'], value: next.enabled }];
    }
    if (action.type === 'toggleSpecialistsFirst') {
      return [{ op: 'set', path: ['specialistsFirst'], value: next.specialistsFirst }];
    }
    if (action.type === 'setDelegationStrategy') {
      return [{ op: 'set', path: ['delegationStrategy'], value: next.delegationStrategy }];
    }
    if (action.type === 'selectScheme') {
      return [{ op: 'set', path: ['activeScheme'], value: next.activeScheme }];
    }
    if (action.type === 'createScheme' || action.type === 'deleteScheme') {
      // One versioned write (one revision) covering both changed fields: the
      // schemes list plus the selection (create always switches; delete falls
      // back to 默认 only when the current scheme was removed).
      return [
        { op: 'set', path: ['schemes'], value: next.schemes },
        { op: 'set', path: ['activeScheme'], value: next.activeScheme },
      ];
    }
    if (action.type === 'setExternalPolicy') {
      return [{ op: 'set', path: ['externalToolPolicies'], value: next.externalToolPolicies }];
    }
    if (action.type === 'setToolException') {
      return [{ op: 'set', path: ['externalToolExceptions'], value: next.externalToolExceptions }];
    }
    // Main-chain actions (ticket 03) touch the top-level mainFallbacks list;
    // they must NOT fall through to the schemes branch below — an op that
    // only re-sets the unchanged schemes list lets the optimistic render live
    // until the authoritative fold-back wipes the row (observed live:
    // 添加备选 appears then vanishes).
    if (action.type === 'addMainFallback' || action.type === 'removeMainFallback'
      || action.type === 'selectMainFallbackModel' || action.type === 'selectMainFallbackEffort') {
      return [{ op: 'set', path: ['mainFallbacks'], value: next.mainFallbacks }];
    }
    // toggleSpecialist, renameScheme, selectModel, selectEffort,
    // selectFallbackModel, selectFallbackEffort, addFallback, removeFallback
    // and selectExternalTools only touch the schemes subtree.
    return [{ op: 'set', path: ['schemes'], value: next.schemes }];
  }

  // ── model catalog views (ticket 04) ──────────────────────────────────────
  // Mirror of config.js (parity-tested). Availability follows the spec
  // glossary 「不可用」: provider not routable, provider has a catalog failure
  // record, or the model is no longer in the catalog.

  /** Harden the raw session catalog into the canonical view (never throws). */
  function normalizeCatalogView(raw) {
    var out = { groups: [], failures: [], default: null };
    if (!isPlainObject(raw)) return out;
    if (Array.isArray(raw.groups)) {
      for (var g = 0; g < raw.groups.length; g++) {
        var group = raw.groups[g];
        if (!isPlainObject(group) || typeof group.id !== 'string' || group.id === '') continue;
        var models = [];
        if (Array.isArray(group.models)) {
          for (var m = 0; m < group.models.length; m++) {
            var model = group.models[m];
            if (!isPlainObject(model)) continue;
            if (typeof model.id !== 'string' || model.id === '' || typeof model.name !== 'string') continue;
            var efforts = [];
            var defaultEffort = null;
            if (isPlainObject(model.reasoning)) {
              if (Array.isArray(model.reasoning.efforts)) {
                for (var e = 0; e < model.reasoning.efforts.length; e++) {
                  var tier = model.reasoning.efforts[e];
                  if (!isPlainObject(tier)) continue;
                  if (typeof tier.id !== 'string' || tier.id === '' || typeof tier.name !== 'string') continue;
                  efforts.push({ id: tier.id, name: tier.name });
                }
              }
              if (typeof model.reasoning.defaultEffort === 'string' && model.reasoning.defaultEffort !== '') {
                defaultEffort = model.reasoning.defaultEffort;
              }
            }
            models.push({ id: model.id, name: model.name, efforts: efforts, defaultEffort: defaultEffort });
          }
        }
        out.groups.push({
          id: group.id,
          name: typeof group.name === 'string' ? group.name : group.id,
          models: models,
        });
      }
    }
    if (Array.isArray(raw.failures)) {
      for (var f = 0; f < raw.failures.length; f++) {
        var failure = raw.failures[f];
        if (!isPlainObject(failure) || typeof failure.id !== 'string' || failure.id === '') continue;
        out.failures.push({
          id: failure.id,
          name: typeof failure.name === 'string' ? failure.name : failure.id,
          message: typeof failure.message === 'string' ? failure.message : '',
        });
      }
    }
    // The stored default model reference survives only in the { provider,
    // model } object shape — any other form (including the compact 'p/m'
    // string) collapses to null so the store keeps exactly one contract.
    if (isPlainObject(raw.default) && isModelRef(raw.default)) {
      out.default = { provider: raw.default.provider, model: raw.default.model };
    }
    return out;
  }

  /** Find one model entry in a normalized catalog view. Returns the entry or null. */
  function findCatalogModel(view, provider, modelId) {
    if (!isPlainObject(view) || !Array.isArray(view.groups)) return null;
    var group = null;
    for (var i = 0; i < view.groups.length; i++) {
      if (view.groups[i].id === provider) group = view.groups[i];
    }
    if (group === null) return null;
    for (var j = 0; j < group.models.length; j++) {
      if (group.models[j].id === modelId) return group.models[j];
    }
    return null;
  }

  /**
   * Availability of a stored model reference against a ready catalog view.
   * Returns { available, reason } with reason 'ok' | 'provider-failed' |
   * 'provider-missing' | 'model-missing' | 'no-catalog' | 'invalid'.
   */
  function modelAvailability(view, ref) {
    if (!isModelRef(ref)) return { available: false, reason: 'invalid' };
    if (!isPlainObject(view) || !Array.isArray(view.groups)) return { available: false, reason: 'no-catalog' };
    if (Array.isArray(view.failures)) {
      for (var i = 0; i < view.failures.length; i++) {
        if (view.failures[i].id === ref.provider) return { available: false, reason: 'provider-failed' };
      }
    }
    var group = null;
    for (var g = 0; g < view.groups.length; g++) {
      if (view.groups[g].id === ref.provider) group = view.groups[g];
    }
    if (group === null) return { available: false, reason: 'provider-missing' };
    var present = false;
    for (var m = 0; m < group.models.length; m++) {
      if (group.models[m].id === ref.model) present = true;
    }
    if (!present) return { available: false, reason: 'model-missing' };
    return { available: true, reason: 'ok' };
  }

  /**
   * The effort tiers a concrete model declares. Returns { ok, tiers,
   * defaultEffort }; tiers is [{ id, name }] in catalog order.
   */
  function effortTiers(view, ref) {
    if (!isModelRef(ref)) return { ok: false, tiers: [], defaultEffort: null };
    var model = findCatalogModel(view, ref.provider, ref.model);
    if (model === null) return { ok: false, tiers: [], defaultEffort: null };
    var tiers = [];
    if (Array.isArray(model.efforts)) {
      for (var i = 0; i < model.efforts.length; i++) tiers.push({ id: model.efforts[i].id, name: model.efforts[i].name });
    }
    return {
      ok: true,
      tiers: tiers,
      defaultEffort: typeof model.defaultEffort === 'string' ? model.defaultEffort : null,
    };
  }

  // ── vision (ticket 10) ────────────────────────────────────────────────────
  // Mirror of config.js (parity-tested). Which models of which providers
  // accept images; a missing boolean stays undefined (「未知」), never false.

  /** Harden the raw vision endpoint payload (never throws). */
  function normalizeVisionView(raw) {
    var out = { providers: [], failures: [] };
    if (!isPlainObject(raw)) return out;
    if (Array.isArray(raw.providers)) {
      for (var p = 0; p < raw.providers.length; p++) {
        var provider = raw.providers[p];
        if (!isPlainObject(provider) || typeof provider.id !== 'string' || provider.id === '') continue;
        var models = [];
        if (Array.isArray(provider.models)) {
          for (var m = 0; m < provider.models.length; m++) {
            var model = provider.models[m];
            if (!isPlainObject(model) || typeof model.id !== 'string' || model.id === '') continue;
            models.push({ id: model.id, vision: model.vision === true });
          }
        }
        out.providers.push({ id: provider.id, models: models });
      }
    }
    if (Array.isArray(raw.failures)) {
      for (var f = 0; f < raw.failures.length; f++) {
        var failure = raw.failures[f];
        if (!isPlainObject(failure) || typeof failure.id !== 'string' || failure.id === '') continue;
        out.failures.push({ id: failure.id, message: typeof failure.message === 'string' ? failure.message : '' });
      }
    }
    return out;
  }

  /**
   * Stamp each catalog model with its vision flag from a ready vision view.
   * Catalog models the snapshot did not query stay undefined; vision entries
   * without a catalog model are ignored — merges annotate, never add. Returns
   * a new view; neither input is mutated.
   */
  function mergeVisionIntoCatalog(view, visionView) {
    var flags = {};
    if (isPlainObject(visionView) && Array.isArray(visionView.providers)) {
      for (var p = 0; p < visionView.providers.length; p++) {
        var provider = visionView.providers[p];
        if (!isPlainObject(provider) || typeof provider.id !== 'string' || !Array.isArray(provider.models)) continue;
        for (var m = 0; m < provider.models.length; m++) {
          var model = provider.models[m];
          if (isPlainObject(model) && typeof model.id === 'string') {
            flags[provider.id + '\u0000' + model.id] = model.vision;
          }
        }
      }
    }
    var merged = {
      groups: [],
      failures: [],
      default: null,
    };
    var rawDefault = view !== undefined && view !== null ? view.default : undefined;
    if (isPlainObject(rawDefault)) {
      var defaultCopy = {};
      for (var dk in rawDefault) defaultCopy[dk] = rawDefault[dk];
      merged.default = defaultCopy;
    }
    if (isPlainObject(view) && Array.isArray(view.groups)) {
      for (var g = 0; g < view.groups.length; g++) {
        var group = view.groups[g];
        var models = [];
        if (Array.isArray(group.models)) {
          for (var i = 0; i < group.models.length; i++) {
            var stamped = {};
            for (var key in group.models[i]) stamped[key] = group.models[i][key];
            stamped.vision = flags[group.id + '\u0000' + group.models[i].id];
            models.push(stamped);
          }
        }
        var mergedGroup = {};
        for (var gk in group) mergedGroup[gk] = group[gk];
        mergedGroup.models = models;
        merged.groups.push(mergedGroup);
      }
    }
    if (isPlainObject(view) && Array.isArray(view.failures)) {
      for (var f = 0; f < view.failures.length; f++) {
        var copy = {};
        for (var fk in view.failures[f]) copy[fk] = view.failures[f][fk];
        merged.failures.push(copy);
      }
    }
    return merged;
  }

  // ── external tools (ticket 05) ────────────────────────────────────────────
  // Mirror of config.js (parity-tested). The live service snapshot comes from
  // the host half's remote face ({ connected: [{ id, tools }], failures:
  // [{ id, message }] }); everything below re-derives from that snapshot on
  // every call, so connection changes show up without any cached state.
  //
  // 「查询类工具」 (query-class tools) is THE shared notion of spec F's
  // read-only whitelist: a tool whose name (after the `mcp__<service>__`
  // prefix) starts with one of QUERY_TOOL_PREFIXES. Ticket 08 reuses
  // isQueryToolName + QUERY_TOOL_PREFIXES from the pure module.

  var MCP_TOOL_PREFIX = 'mcp__';

  var QUERY_TOOL_PREFIXES = ['get_', 'list_', 'search_', 'read_', 'query_', 'find_', 'fetch_', 'describe_', 'lookup_'];

  /** The agents whose external tools may be narrowed (侦察/顾问/观察). */
  var READ_ONLY_AGENT_IDS = ['explorer', 'oracle', 'observer'];

  /**
   * Is this tool name a query-class tool? MCP tools arrive as
   * `mcp__<service>__<tool>`; the predicate isolates the tool part (everything
   * after the first `__` inside the `mcp__` namespace) and matches it
   * case-insensitively against QUERY_TOOL_PREFIXES. A bare tool name without
   * the prefix (as some hosts register non-MCP tools) is treated as the tool
   * part itself. Accepts anything; non-strings are never query tools.
   */
  function isQueryToolName(name) {
    if (typeof name !== 'string' || name === '') return false;
    var bare = name.toLowerCase().indexOf(MCP_TOOL_PREFIX) === 0 ? name.slice(MCP_TOOL_PREFIX.length) : name;
    var segments = bare.split('__');
    var tool = segments.length >= 2 ? segments.slice(1).join('__') : segments[0];
    var lower = tool.toLowerCase();
    for (var i = 0; i < QUERY_TOOL_PREFIXES.length; i++) {
      if (lower.indexOf(QUERY_TOOL_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  /**
   * Canonical tool entry `{ name, readOnly }` (mirror of config.js). The host
   * sends objects carrying MCP's readOnlyHint when declared; a bare string
   * (older snapshots, fixtures) means "no metadata".
   */
  function normalizeToolEntry(tool) {
    if (typeof tool === 'string') return tool === '' ? null : { name: tool, readOnly: null };
    if (!isPlainObject(tool) || typeof tool.name !== 'string' || tool.name === '') return null;
    return { name: tool.name, readOnly: typeof tool.readOnly === 'boolean' ? tool.readOnly : null };
  }

  /** Tool names of a canonical service entry (drops malformed entries). */
  function toolNamesOf(tools) {
    var names = [];
    if (!Array.isArray(tools)) return names;
    for (var i = 0; i < tools.length; i++) {
      var entry = typeof tools[i] === 'string' ? normalizeToolEntry(tools[i]) : tools[i];
      if (entry !== null && entry !== undefined && typeof entry.name === 'string' && entry.name !== '') names.push(entry.name);
    }
    return names;
  }

  /** Does this service's tool list contain at least one query-class tool? */
  function hasQueryTools(tools) {
    var names = toolNamesOf(tools);
    for (var i = 0; i < names.length; i++) {
      if (isQueryToolName(names[i])) return true;
    }
    return false;
  }

  /** Mirror of config.js: services whose entire toolset is query-class. */
  var ALWAYS_QUERY_SERVICES = ['context7', 'sequential-thinking'];

  function isAlwaysQueryService(serviceId) {
    if (typeof serviceId !== 'string' || serviceId === '') return false;
    var lower = serviceId.toLowerCase();
    for (var i = 0; i < ALWAYS_QUERY_SERVICES.length; i++) {
      if (ALWAYS_QUERY_SERVICES[i].toLowerCase() === lower) return true;
    }
    return false;
  }

  /**
   * Harden the raw host snapshot into the canonical view. Drops malformed
   * entries, keeps snapshot order, keeps only non-empty string tool names.
   * Accepts anything; never throws.
   */
  function normalizeServiceSnapshot(raw) {
    var out = { connected: [], failures: [], chainSupported: true };
    if (!isPlainObject(raw)) return out;
    // Ticket 05: the host's chain-support probe rides along (undefined keeps
    // the value true so an older payload degrades to "supported" instead of
    // locking the panel on absent data).
    out.chainSupported = raw.chainSupported === false ? false : true;
    if (Array.isArray(raw.connected)) {
      for (var c = 0; c < raw.connected.length; c++) {
        var entry = raw.connected[c];
        if (!isPlainObject(entry) || typeof entry.id !== 'string' || entry.id === '') continue;
        var tools = [];
        if (Array.isArray(entry.tools)) {
          for (var t = 0; t < entry.tools.length; t++) {
            var normalizedTool = normalizeToolEntry(entry.tools[t]);
            if (normalizedTool !== null) tools.push(normalizedTool);
          }
        }
        out.connected.push({ id: entry.id, tools: tools });
      }
    }
    if (Array.isArray(raw.failures)) {
      for (var f = 0; f < raw.failures.length; f++) {
        var failure = raw.failures[f];
        if (!isPlainObject(failure) || typeof failure.id !== 'string' || failure.id === '') continue;
        out.failures.push({ id: failure.id, message: typeof failure.message === 'string' ? failure.message : '' });
      }
    }
    return out;
  }

  /**
   * Repair stored per-service policies: `{ [serviceId]: 'read-only' }` only
   * (mirror of config.js). Anything else is dropped — unknown modes never
   * unlock a service. Returns a new object; never throws.
   */
  function normalizeExternalToolPolicies(raw) {
    var out = {};
    if (!isPlainObject(raw)) return out;
    for (var id in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, id)) continue;
      if (typeof id === 'string' && id !== '' && raw[id] === 'read-only') out[id] = 'read-only';
    }
    return out;
  }

  /**
   * Repair the stored tool-level exception dict (mirror of config.js, spec
   * Q6): flat `{ [mcp__service__tool]: 'allow' | 'deny' }` only — every
   * other shape or verdict value is dropped (an unparsable entry can never
   * widen the mask). Returns a new object; never throws.
   */
  function normalizeExternalToolExceptions(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const [name, verdict] of Object.entries(raw)) {
      if (typeof name === 'string' && name !== '' && (verdict === 'allow' || verdict === 'deny')) {
        out[name] = verdict;
      }
    }
    return out;
  }

  /**
   * Set or clear one tool's exception (mirror of config.js). `verdict`
   * 'allow'|'deny' stores it, null clears it (back to the default verdict —
   * the three-state UI's 「默认」). Returns the NEW dict, or null when the
   * input is invalid (the caller keeps its stored dict unchanged).
   */
  function toggleToolException(exceptions, toolName, verdict) {
    if (typeof toolName !== 'string' || toolName === '') return null;
    if (verdict !== 'allow' && verdict !== 'deny' && verdict !== null) return null;
    const next = normalizeExternalToolExceptions(exceptions);
    if (verdict === null) delete next[toolName];
    else next[toolName] = verdict;
    return next;
  }

  /**
   * `mcp__<service>__<tool>` → `<service>`; anything else → '' (mirror of
   * config.js's private exceptionServiceOf, kept local for the same reason:
   * no import from delegation.js).
   */
  function exceptionServiceOf(name) {
    const bare = name.slice(MCP_TOOL_PREFIX.length);
    const sep = bare.indexOf('__');
    return sep > 0 ? bare.slice(0, sep) : '';
  }

  /**
   * Why a tool is allowed by default (mirror of config.js, spec Q7's
   * display reason behind the runtime verdict; ordering follows
   * readonlyAllowList: policy > always > predicate, 'blocked' = the default
   * denies it). Only MCP-face names carry a reason — builtin candidates are
   * out of scope and read null.
   */
  function toolDefaultReason(toolName, serviceId, policies) {
    if (typeof toolName !== 'string' || !toolName.startsWith(MCP_TOOL_PREFIX)) return null;
    const confirmed = normalizeExternalToolPolicies(policies);
    if (confirmed[serviceId] === 'read-only') return 'policy';
    if (isAlwaysQueryService(serviceId)) return 'always';
    if (isQueryToolName(toolName)) return 'predicate';
    return 'blocked';
  }

  /**
   * Exception entries the connected-service snapshot can no longer explain
   * (mirror of config.js, spec Q8 doctor staleness): 'missing-service',
   * 'missing-tool' and 'no-detail'. An 'allow' under the first two kinds is
   * a security hint; a stale 'deny' is only noise. Input order preserved;
   * never throws.
   */
  function staleToolExceptions(exceptions, snapshot) {
    const out = [];
    const dict = normalizeExternalToolExceptions(exceptions);
    const view = normalizeServiceSnapshot(snapshot);
    const byId = new Map(view.connected.map((entry) => [entry.id, entry]));
    for (const [name, verdict] of Object.entries(dict)) {
      const serviceId = name.startsWith(MCP_TOOL_PREFIX) ? exceptionServiceOf(name) : '';
      const entry = serviceId === '' ? undefined : byId.get(serviceId);
      if (entry === undefined) {
        out.push({ name, verdict, kind: 'missing-service' });
        continue;
      }
      if (entry.tools.some((tool) => tool.name === name)) continue;
      out.push({ name, verdict, kind: entry.tools.length === 0 ? 'no-detail' : 'missing-tool' });
    }
    return out;
  }

  /**
   * Per-tool rows of one connected service for the exceptions popover
   * (mirror of config.js, spec Q7): snapshot order, the stored exception
   * ('allow'/'deny'/'default') and the default verdict's reason. A
   * no-detail service (tools: []) yields no rows — there is nothing to
   * point at. Never throws.
   */
  function toolRowsForService(entry, policies, exceptions) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string' || !Array.isArray(entry.tools)) return [];
    const dict = normalizeExternalToolExceptions(exceptions);
    const rows = [];
    for (const tool of entry.tools) {
      if (typeof tool?.name !== 'string' || tool.name === '') continue;
      const verdict = dict[tool.name];
      rows.push({
        name: tool.name,
        exception: verdict === 'allow' || verdict === 'deny' ? verdict : 'default',
        defaultReason: toolDefaultReason(tool.name, entry.id, policies),
      });
    }
    return rows;
  }

  /**
   * Classify one connected service (mirror of config.js). Order:
   * 1. any tool flagged readOnly:false → 'write' (never unlockable);
   * 2. always-query services → 'read-only';
   * 3. user policy → 'read-only';
   * 4. no tool detail (tools: [], ticket 13-A) → 'undetermined' — counts as
   *    usable so the button stays honest, but the row renders greyed and
   *    unchecked (the runtime gate is name-based and grants it nothing);
   * 5. query-named tool present → 'read-only';
   * 6. every tool flagged readOnly:true → 'read-only';
   * 7. otherwise → 'unknown'.
   */
  function serviceReadOnlyness(entry, policies) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string') return { status: 'unknown', source: null };
    var tools = Array.isArray(entry.tools) ? entry.tools : [];
    var hasWrite = false;
    for (var w = 0; w < tools.length; w++) {
      if (tools[w] !== null && tools[w] !== undefined && tools[w].readOnly === false) hasWrite = true;
    }
    if (hasWrite) return { status: 'write', source: 'write' };
    if (isAlwaysQueryService(entry.id)) return { status: 'read-only', source: 'always' };
    var confirmed = normalizeExternalToolPolicies(policies);
    if (confirmed[entry.id] === 'read-only') return { status: 'read-only', source: 'policy' };
    if (tools.length === 0) return { status: 'undetermined', source: 'no-detail' };
    if (hasQueryTools(tools)) return { status: 'read-only', source: 'heuristic' };
    var allReadOnly = tools.length > 0;
    for (var a = 0; a < tools.length; a++) {
      if (tools[a] === null || tools[a] === undefined || tools[a].readOnly !== true) allReadOnly = false;
    }
    if (allReadOnly) return { status: 'read-only', source: 'metadata' };
    return { status: 'unknown', source: null };
  }

  /**
   * Service ids that count as usable for the tools button and the picker
   * (mirror of config.js, ticket 13-A): read-only services plus undetermined
   * no-detail ones. Undetermined ids keep the button honest while the
   * runtime gate stays name-based and grants them nothing.
   */
  function usableServiceNames(snapshot, policies) {
    var view = normalizeServiceSnapshot(snapshot);
    var usable = [];
    for (var i = 0; i < view.connected.length; i++) {
      var status = serviceReadOnlyness(view.connected[i], policies).status;
      if (status === 'read-only' || status === 'undetermined') usable.push(view.connected[i].id);
    }
    return usable;
  }

  /** Repair a stored externalTools value: 'all' or a string[] copy, else 'all'. */
  function normalizeExternalTools(value) {
    if (value === 'all') return 'all';
    if (Array.isArray(value)) {
      var ok = true;
      for (var i = 0; i < value.length; i++) {
        if (typeof value[i] !== 'string') ok = false;
      }
      if (ok) return value.slice();
    }
    return 'all';
  }

  /**
   * The button state for one agent's stored externalTools against the live
   * snapshot. mode is the locale-neutral label derivation the client maps to
   * copy: 'not-connected' (button disabled, only when no service is connected)
   * | 'all' | 'none' (stored empty list) | 'partial' (「已选 N 个」 counting the
   * stored list verbatim — stale names stay stored and count, spec B/H; the
   * client may still show 「全部」 for a partial list that exactly equals the
   * usable set — ticket 31, display only, see explicitListEqualsUsable).
   * Never throws.
   */
  function externalToolsState(externalTools, snapshot, policies) {
    var usable = usableServiceNames(snapshot, policies);
    if (usable.length === 0) return { mode: 'not-connected', usable: usable, selected: [] };
    var value = normalizeExternalTools(externalTools);
    if (value === 'all') return { mode: 'all', usable: usable, selected: [] };
    var selected = value;
    if (selected.length === 0) return { mode: 'none', usable: usable, selected: selected };
    return { mode: 'partial', usable: usable, selected: selected };
  }

  /**
   * True when the stored explicit list, as a set, is exactly the current
   * usable set (ticket 31, mirror of config.js): the button may then show
   * 「全部」 while the stored value stays the explicit list — no write-back
   * to 'all'. A stale name (list-only) or a newly connected usable service
   * (usable-only) breaks the equality, so the label falls back to
   * 「已选 N 个」; order and duplicates do not matter (set semantics).
   * Never throws.
   */
  function explicitListEqualsUsable(selected, usable) {
    var chosen = [];
    if (Array.isArray(selected)) {
      for (var c = 0; c < selected.length; c++) {
        if (typeof selected[c] === 'string' && chosen.indexOf(selected[c]) === -1) chosen.push(selected[c]);
      }
    }
    var live = [];
    if (Array.isArray(usable)) {
      for (var u = 0; u < usable.length; u++) {
        if (typeof usable[u] === 'string' && live.indexOf(usable[u]) === -1) live.push(usable[u]);
      }
    }
    if (chosen.length !== live.length) return false;
    for (var i = 0; i < chosen.length; i++) {
      if (live.indexOf(chosen[i]) === -1) return false;
    }
    return true;
  }

  /**
   * Checkbox rows for the popover: every connected service in snapshot order,
   * usable when it has query tools; checked only for usable services present in
   * the stored explicit list (in 'all' mode the client renders all usable rows
   * checked — stored value stays 'all').
   */
  /** Ticket 13-D: fatal labels name the failing stage so a dead face is
   * diagnosable from the surface itself — 'mount' (the remote face never
   * mounted / inject never settled) vs 'rpc' (the service answered too
   * slowly or died). A snapshot without a recorded reason keeps the plain
   * 连接异常 wording, which also covers hand-built test stores. */
  function fatalNotConnectedLabel(services, copy) {
    if (services && services.reason === 'mount' && copy.notConnectedErrorMount) {
      return copy.notConnectedErrorMount;
    }
    if (services && services.reason === 'rpc' && copy.notConnectedErrorRpc) {
      return copy.notConnectedErrorRpc;
    }
    return copy.notConnectedError;
  }

  function serviceRows(snapshot, externalTools, policies) {
    var view = normalizeServiceSnapshot(snapshot);
    var chosen = normalizeExternalTools(externalTools);
    var confirmedPolicies = normalizeExternalToolPolicies(policies);
    var rows = [];
    for (var i = 0; i < view.connected.length; i++) {
      var entry = view.connected[i];
      var verdict = serviceReadOnlyness(entry, confirmedPolicies);
      var usable = verdict.status === 'read-only';
      rows.push({
        id: entry.id,
        tools: toolNamesOf(entry.tools),
        status: verdict.status,
        source: verdict.source,
        confirmed: verdict.source === 'policy',
        usable: usable,
        checked: usable && chosen !== 'all' && chosen.indexOf(entry.id) !== -1,
      });
    }
    return rows;
  }

  /**
   * Toggle one service in an agent's externalTools list. `usable` is the live
   * usable-service list (usableServiceNames output). Checking starts or grows
   * the explicit list; unchecking shrinks it, and unchecking inside 'all' mode
   * starts the explicit list as every usable service except that one (an empty
   * result means 「无」 — stored as [], never conflated with 'all'). Returns the
   * next value ('all' | string[]) or null for no-ops / invalid input.
   */
  function toggleExternalService(externalTools, serviceId, checked, usable) {
    if (typeof serviceId !== 'string' || serviceId === '' || typeof checked !== 'boolean') return null;
    var ids = [];
    if (Array.isArray(usable)) {
      for (var u = 0; u < usable.length; u++) {
        if (typeof usable[u] === 'string') ids.push(usable[u]);
      }
    }
    var current = normalizeExternalTools(externalTools);
    if (checked) {
      if (current !== 'all' && current.indexOf(serviceId) !== -1) return null; // already chosen
      var list = current === 'all' ? [] : current.slice();
      if (list.indexOf(serviceId) === -1) list.push(serviceId);
      return list;
    }
    if (current === 'all') {
      // 'all' minus one service: the full usable list without it.
      var next = [];
      for (var n = 0; n < ids.length; n++) {
        if (ids[n] !== serviceId) next.push(ids[n]);
      }
      return next;
    }
    if (current.indexOf(serviceId) === -1) return null; // not chosen — no-op
    var remaining = [];
    for (var r = 0; r < current.length; r++) {
      if (current[r] !== serviceId) remaining.push(current[r]);
    }
    return remaining;
  }

  // ── locale dictionaries ──────────────────────────────────────────────────

  var zh = {
    nav: '智能体团队',
    title: '智能体团队',
    intro: '给每个智能体指定模型，改完立即生效。',
    schemeLabel: '智能体团队名称',
    schemeDescription: '保存好的模型分配，可备多套随时切换。',
    schemeNameDefault: '默认',
    schemeNew: '新建',
    schemeRename: '重命名',
    schemeDelete: '删除',
    schemeCreateTitle: '新建方案',
    schemeRenameTitle: '重命名方案',
    schemeDeleteTitle: '删除方案「{name}」？',
    schemeDeleteMessage: '方案里的模型分配会一并清除，此操作不能撤销。',
    schemeNamePlaceholder: '输入方案名称',
    schemeConfirm: '确定',
    schemeDeleteConfirm: '确认删除',
    schemeCancel: '取消',
    schemeNameHintEmpty: '名称不能为空',
    schemeNameHintLong: '名称不能超过 40 个字符',
    schemeNameHintDuplicate: '已存在同名方案',
    schemeMenuTrigger: '选择方案',
    masterLabel: '启用智能体团队',
    masterDescription: '关掉后全部停用，设置保留。至少启用一名专家才会生效。',
    specialistsFirstLabel: '智能体团队优先',
    specialistsFirstDescription: '默认只走智能体团队，隐藏 subagent、subagent_fork、workflow 三个子智能体工具。',
    specialistsFirstHelp: '打开后只走智能体团队，`subagent_fork`、`workflow` 与通用 `subagent` 一并隐藏，委派只经五名专家。继承当前会话上下文或大规模并行扇出没有专用工具承载，需要时请先关闭本开关。关掉后恢复全部子智能体工具。',
    specialistsFirstHelpLabel: '智能体团队优先说明',
    strategyLabel: '子智能体调用策略',
    strategyDescription: '控制主智能体派活给智能体的积极程度。',
    strategyConservative: '保守',
    strategyBalanced: '标准',
    strategyAggressive: '激进',
    strategyMenuTrigger: '选择调用策略',
    modelColumn: '模型',
    effortColumn: '推理强度',
    fallbackChainColumn: '备选模型链',
    fallbackAdd: '添加备选',
    fallbackRemove: '移除',
    fallbackGroupLockNote: '主模型跟随主会话时，备选链不可编辑',
    fallbackCapNote: '最多 3 条，已满',
    fallbackEmptyGuide: '主模型不可用时按顺序改用备选。',
    fallbackModelColumn: '备选模型',
    fallbackEffortColumn: '备选强度',
    mainChainCaption: '主智能体设置',
    mainAgentName: '主智能体',
    mainChainHelpLabel: '主智能体设置说明',
    mainChainGuide: '主会话对话回合的模型调用失败时按顺序改用；列表为空即保持现状。',
    mainChainEmptyEntry: '未选择',
    mainChainLockedNote: '总开关关闭，链不生效',
    mainChainUnsupportedNote: '当前宿主版本不支持，链保持关闭',
    mainChainConversationHint: '主模型与推理强度跟随主会话，在宿主模型设置中调整。',
    toolsColumn: '外部工具',
    followMain: '跟随主会话',
    follow: '跟随',
    defaultEffort: '默认',
    modelUnavailableTag: '当前不可用',
    modelUnavailableHint: '该模型当前不可用，派任务时会改用备选或主会话模型',
    visionTag: '视觉',
    observerVisionHint: '这个模型不接收图片，看图任务会改用主会话的模型',
    followMainVisionHint: '主会话模型接收图片，看图任务可以直接派给它',
    followMainVisionOffHint: '主会话模型不接收图片，看图任务会改用其它模型',
    catalogLoading: '正在加载模型目录…',
    catalogError: '模型目录暂时不可用。',
    // Issue 23: the two diagnosable failure shapes get their own copy; the
    // generic line above stays the catch-all for upstream rejections.
    catalogErrorTimeout: '模型目录加载超时。',
    catalogErrorFace: '模型目录服务未就绪。',
    catalogRetry: '重试',
    allTools: '全部',
    noneTools: '无',
    selectedCount: '已选 {n} 个',
    notConnected: '未连接',
    notConnectedError: '未连接（连接异常）',
    notConnectedErrorMount: '未连接（连接异常·挂载未就绪）',
    notConnectedErrorRpc: '未连接（连接异常·服务未响应）',
    noUsableTools: '没有可用工具',
    notConnectedGuide: '在 DSH 设置 → MCP 服务里配置并连接至少一个服务，即可在这里勾选。',
    notConnectedHostNote: '注：若连接状态长时间异常，请到「DSH 设置 → MCP 服务」确认服务连接；DSH 重启后部分 MCP 接入可能需要手动重连。',
    readOnlyBadge: '只读',
    unknownBadge: '未判定',
    confirmedBadge: '已确认只读',
    writeBadge: '含写操作',
    confirmPolicy: '视为查询类',
    revokePolicy: '取消确认',
    policyWarning: '确认后，这个服务的全部工具都会提供给只读智能体，包括其中的写操作工具。',
    toolExceptionsExpand: '工具明细',
    toolStateDefault: '默认',
    toolStateAllow: '允许',
    toolStateDeny: '禁止',
    toolReasonPolicy: '服务已确认为只读',
    toolReasonAlways: 'always-query 服务',
    toolReasonPredicate: '查询类名称放行',
    toolReasonBlocked: '默认拒绝',
    toolsMenuTrigger: '选择外部工具',
    reloaded: '设置已更新，已为你重新载入',
    writeFailed: '更改未保存，请重试。',
    loading: '正在加载设置…',
    unavailable: '设置暂时不可用。',
    composerRowLabel: '智能体团队',
    composerRowOff: '已停用',
    composerRowCount: '已启用 {n}/{total} 名专家',
    'agent.explorer.name': '侦察',
    'agent.explorer.duty': '读代码、读文档、查资料，把问题找出来。不改文件。',
    'agent.oracle.name': '顾问',
    'agent.oracle.duty': '拿主意：方案取舍、风险评审、疑难问题分析。不改文件。',
    'agent.designer.name': '设计',
    'agent.designer.duty': '写界面和交互。可以改文件。',
    'agent.fixer.name': '修复',
    'agent.fixer.duty': '修问题、改代码。可以改文件。',
    'agent.observer.name': '观察',
    'agent.observer.duty': '看图：截图、PDF、图表。不改文件。',
    // Ticket 21: one-line duty briefs for the card name row, verbatim from the
    // ticket; plus the short vision gray note for the observer card.
    'agent.explorer.brief': '读代码查资料',
    'agent.oracle.brief': '方案取舍、评风险',
    'agent.designer.brief': '写界面和交互',
    'agent.fixer.brief': '修问题、改代码',
    'agent.observer.brief': '看图：截图与图表',
    agentsSectionHead: '子智能体设置',
    visionShortNote: '当前模型不支持图片输入',
    // Ticket 04 (upstream-parity): the one-shot self-check row.
    doctorLabel: '一键自检',
    doctorDescription: '检查委派通道、主会话备选链与每名专家的模型指派是否可用。',
    doctorRun: '运行自检',
    doctorRerun: '再次自检',
    doctorRunning: '自检中…',
    doctorOk: '可用',
    doctorBad: '不可用',
    doctorFaceSpawn: '子代理通道',
    doctorFaceLlm: '模型服务',
    doctorFaceMcp: '外部服务异常',
    doctorMcpCount: '{n} 个',
    doctorChainName: '主会话备选链',
    doctorChainNone: '已启用，尚未发生接管',
    doctorChainLast: '上次接管 {from} → {provider}/{model}（{code}）',
    doctorChainRecordName: '主会话链记录',
    doctorChainUnset: '未配置',
    doctorChainEmpty: '未配置条目',
    doctorToolStaleTitle: '工具级例外与当前连接不符',
    doctorToolStaleMissingService: '服务未连接',
    doctorToolStaleMissingTool: '工具已不存在',
    doctorToolStaleNoDetail: '服务无法判定工具明细',
    doctorPrimaryLabel: '主指派',
    doctorFallbackLabel: '备选 {n}',
    doctorJoin: '：',
    doctorFollowNote: '跟随主会话（委派时预检）',
    doctorHintSpawn: '子代理通道不可用：重启 DSH 后再试。',
    doctorHintLlm: '模型服务不可用：无法预检模型指派。',
    doctorProbeLabel: '诊断详情',
    doctorHintModel: '到「模型」下拉换一个可用指派。',
    doctorHintChain: '到「备选模型链」移除或更换不可用条目。',
    doctorFaceError: '自检服务未就绪，请稍后再试。',
    doctorRpcError: '自检没有完成：{message}',
  };

  var en = {
    nav: 'Agent team',
    title: 'Agent team',
    intro: 'Pick a model for each agent. Changes apply immediately.',
    schemeLabel: 'Agent team name',
    schemeDescription: 'Saved model assignments. Keep several and switch anytime.',
    schemeNameDefault: 'Default',
    schemeNew: 'New',
    schemeRename: 'Rename',
    schemeDelete: 'Delete',
    schemeCreateTitle: 'New scheme',
    schemeRenameTitle: 'Rename scheme',
    schemeDeleteTitle: 'Delete scheme "{name}"?',
    schemeDeleteMessage: 'Model assignments in this scheme will be cleared. This cannot be undone.',
    schemeNamePlaceholder: 'Enter a scheme name',
    schemeConfirm: 'Confirm',
    schemeDeleteConfirm: 'Delete',
    schemeCancel: 'Cancel',
    schemeNameHintEmpty: 'Name cannot be empty',
    schemeNameHintLong: 'Name cannot exceed 40 characters',
    schemeNameHintDuplicate: 'A scheme with this name already exists',
    schemeMenuTrigger: 'Choose a scheme',
    masterLabel: 'Enable agent team',
    masterDescription: 'Turn it off to disable every agent; settings are kept. Delegation needs at least one enabled agent.',
    specialistsFirstLabel: 'Agent team first',
    specialistsFirstDescription: 'By default only the agent team runs; the subagent, subagent_fork and workflow tools are hidden.',
    specialistsFirstHelp: 'When on, only the agent team runs: `subagent_fork`, `workflow` and the generic `subagent` are all hidden and delegation goes through the five specialists only. Context-inheriting hand-offs and large parallel fan-out have no dedicated carrier; turn this off first if you need them. Turning it off brings the subagent tools back.',
    specialistsFirstHelpLabel: 'About agent team first',
    strategyLabel: 'Delegation strategy',
    strategyDescription: 'How eagerly the main agent hands work to the agent team.',
    strategyConservative: 'Conservative',
    strategyBalanced: 'Balanced',
    strategyAggressive: 'Aggressive',
    strategyMenuTrigger: 'Choose a delegation strategy',
    modelColumn: 'Model',
    effortColumn: 'Effort',
    fallbackChainColumn: 'Fallback chain',
    fallbackAdd: 'Add fallback',
    fallbackRemove: 'Remove',
    fallbackGroupLockNote: 'The chain is locked while the primary model follows the main session',
    fallbackCapNote: 'Up to 3 entries',
    fallbackEmptyGuide: 'Used in order when the primary model is unavailable.',
    fallbackModelColumn: 'Fallback model',
    fallbackEffortColumn: 'Fallback effort',
    mainChainCaption: 'Main agent settings',
    mainAgentName: 'Main agent',
    mainChainHelpLabel: 'Main agent settings help',
    mainChainGuide: 'Used in order when a main-session turn fails; an empty list keeps today\'s behavior.',
    mainChainEmptyEntry: 'Not set',
    mainChainLockedNote: 'Off with the master switch',
    mainChainUnsupportedNote: 'This host version does not support the chain',
    mainChainConversationHint: 'The main model and effort follow the main session; adjust them in the host model settings.',
    toolsColumn: 'External tools',
    followMain: 'Follow main session',
    follow: 'Follow',
    defaultEffort: 'Default',
    modelUnavailableTag: 'Currently unavailable',
    modelUnavailableHint: 'This model is currently unavailable. Tasks will use the fallback or the main session model.',
    visionTag: 'Vision',
    observerVisionHint: "This model does not accept images; image tasks fall back to the main session's model.",
    followMainVisionHint: "The main session's model accepts images; image tasks can go straight to it.",
    followMainVisionOffHint: "The main session's model does not accept images; image tasks pick another model.",
    catalogLoading: 'Loading the model catalog…',
    catalogError: 'The model catalog is unavailable right now.',
    // Issue 23: diagnosable failure shapes, mirroring the zh copy above.
    catalogErrorTimeout: 'The model catalog timed out.',
    catalogErrorFace: 'The model catalog service is not ready.',
    catalogRetry: 'Retry',
    allTools: 'All',
    noneTools: 'None',
    selectedCount: '{n} selected',
    notConnected: 'Not connected',
    notConnectedError: 'Not connected (connection error)',
    notConnectedErrorMount: 'Not connected (connection error · face not mounted)',
    notConnectedErrorRpc: 'Not connected (connection error · service not responding)',
    noUsableTools: 'No usable tools',
    notConnectedGuide: 'Configure and connect at least one service under DSH Settings → MCP Services, then pick it here.',
    notConnectedHostNote: 'Note: if the connection state stays abnormal, check the service connection under DSH Settings → MCP Services; some MCP integrations may need a manual reconnect after a DSH restart.',
    readOnlyBadge: 'Read-only',
    unknownBadge: 'Undecided',
    confirmedBadge: 'Confirmed read-only',
    writeBadge: 'Writes',
    confirmPolicy: 'Treat as read-only',
    revokePolicy: 'Undo',
    policyWarning: 'Confirming gives the read-only agents every tool of this service, including tools that write.',
    toolExceptionsExpand: 'Tool detail',
    toolStateDefault: 'Default',
    toolStateAllow: 'Allow',
    toolStateDeny: 'Deny',
    toolReasonPolicy: 'service confirmed read-only',
    toolReasonAlways: 'always-query service',
    toolReasonPredicate: 'query-name allowlist',
    toolReasonBlocked: 'denied by default',
    toolsMenuTrigger: 'Choose external tools',
    reloaded: 'Settings were updated elsewhere; reloaded for you.',
    writeFailed: 'Change not saved — please retry.',
    loading: 'Loading settings…',
    unavailable: 'Settings are unavailable right now.',
    composerRowLabel: 'Agent team',
    composerRowOff: 'Off',
    composerRowCount: '{n}/{total} specialists on',
    'agent.explorer.name': 'Explorer',
    'agent.explorer.duty': 'Read code, docs and references to locate the problem. Never changes files.',
    'agent.oracle.name': 'Oracle',
    'agent.oracle.duty': 'Make the call: weigh options, review risks, analyze hard problems. Never changes files.',
    'agent.designer.name': 'Designer',
    'agent.designer.duty': 'Build interfaces and interactions. May change files.',
    'agent.fixer.name': 'Fixer',
    'agent.fixer.duty': 'Fix issues and change code. May change files.',
    'agent.observer.name': 'Observer',
    'agent.observer.duty': 'Read images: screenshots, PDFs, diagrams. Never changes files.',
    // Ticket 21: en short duty briefs drafted to match the zh rhythm; plus the
    // short vision gray note.
    'agent.explorer.brief': 'Read code and docs',
    'agent.oracle.brief': 'Decide calls, review risks',
    'agent.designer.brief': 'Build UI and flows',
    'agent.fixer.brief': 'Fix bugs, change code',
    'agent.observer.brief': 'Read images: shots and charts',
    agentsSectionHead: 'Specialist settings',
    visionShortNote: 'The current model does not accept images',
    // Ticket 04 (upstream-parity): the one-shot self-check row.
    doctorLabel: 'Run self-check',
    doctorDescription: 'Check the delegation channel, the main-session fallback chain and every specialist model assignment.',
    doctorRun: 'Run self-check',
    doctorRerun: 'Run again',
    doctorRunning: 'Checking…',
    doctorOk: 'usable',
    doctorBad: 'unusable',
    doctorFaceSpawn: 'Subagent channel',
    doctorFaceLlm: 'Model service',
    doctorFaceMcp: 'External-service failures',
    doctorMcpCount: '{n}',
    doctorChainName: 'Main-session fallback chain',
    doctorChainNone: 'enabled, no reroute yet',
    doctorChainLast: 'last reroute {from} → {provider}/{model} ({code})',
    doctorChainRecordName: 'Main-chain record',
    doctorChainUnset: 'not set',
    doctorChainEmpty: 'no entries',
    doctorToolStaleTitle: 'Tool exceptions no longer match the live connection',
    doctorToolStaleMissingService: 'service not connected',
    doctorToolStaleMissingTool: 'tool no longer exists',
    doctorToolStaleNoDetail: 'service has no tool detail',
    doctorPrimaryLabel: 'Primary',
    doctorFallbackLabel: 'Fallback {n}',
    doctorJoin: ': ',
    doctorFollowNote: 'follows the main session (preflighted at delegation time)',
    doctorHintSpawn: 'The subagent channel is unusable: restart DSH and try again.',
    doctorHintLlm: 'The model service is unusable: assignments cannot be preflighted.',
    doctorProbeLabel: 'Capture probe',
    doctorHintModel: 'Pick a usable assignment in the model dropdown.',
    doctorHintChain: 'Remove or replace unusable entries in the fallback chain.',
    doctorFaceError: 'The self-check service is not ready. Try again later.',
    doctorRpcError: 'The self-check did not complete: {message}',
  };

  /**
   * Derive the section's page state from a (possibly unnormalized) config, a
   * display-copy bundle, the catalog store snapshot, the service store
   * snapshot and (ticket 10) the vision store snapshot. Pure: same inputs →
   * same output. `catalog` is the snapshot { status, value? } of the model
   * catalog store; absent or not ready it degrades to the catalog-less page
   * (dropdowns keep the stored labels, model list empty until one arrives).
   * `services` is the snapshot of the host half's MCP service face; absent or
   * not ready the tools button reads 未连接 (spec H: the label states what is
   * connected right now). `vision` is the snapshot of the capability query;
   * absent or not ready nothing carries a 视觉 tag and no row carries a vision
   * note (a legacy four-argument call keeps its exact old behavior).
   * copy: { agentName(agent), agentDuty(agent), followMain, follow,
   *         defaultEffort, allTools, noneTools, notConnected, noUsableTools,
   *         schemeDefault, selectedCount(n),
   *         modelUnavailableTag, modelUnavailableHint,
   *         visionTag, observerVisionHint, followMainVisionHint,
   *         followMainVisionOffHint }
   */
  function derivePageState(config, copy, catalog, services, vision) {
    var normalized = normalizeConfig(config);
    var scheme = activeSchemeOf(normalized);
    var view = catalog !== undefined && catalog !== null
      && catalog.status === 'ready' && isPlainObject(catalog.value)
      ? catalog.value
      : null;
    var catalogStatus = catalog !== undefined && catalog !== null && typeof catalog.status === 'string'
      ? catalog.status
      : 'idle';
    // Issue 23: the error snapshot carries its diagnosis ('timeout' |
    // 'face' | 'pull'); derive passes it through so the status line can
    // name the shape instead of one generic sentence.
    var catalogErrorReason = catalogStatus === 'error' && catalog !== undefined && catalog !== null
      && typeof catalog.reason === 'string'
      ? catalog.reason
      : null;
    var servicesReady = services !== undefined && services !== null
      && services.status === 'ready' && isPlainObject(services.value);
    // Ticket 13-B wording: three consecutive snapshot/watch failures flip the
    // store to { status: 'error', fatal: true } — labels then say 连接异常
    // instead of the plain 未连接, so a dead face stays distinguishable from
    // an honest "nothing connected". Ticket 12 reuses the flag: the guidance
    // card shows only while the face is healthy but honestly empty.
    var servicesFatal = services !== undefined && services !== null
      && services.status === 'error' && services.fatal === true;
    // Ticket 12: the guidance card is for the honest empty state only — a
    // ready snapshot with zero connected services. Loading shows nothing
    // (the answer is not known yet); failures must not advertise 「去配置
    // 服务」 while configured services may simply be unreachable.
    var externalGuidance = servicesReady
      && Array.isArray(services.value.connected)
      && services.value.connected.length === 0;
    var visionReady = vision !== undefined && vision !== null
      && vision.status === 'ready' && isPlainObject(vision.value);
    // The merged view stamps every catalog model with its vision flag
    // (true / false / undefined); with no ready snapshot every flag stays
    // undefined and the page renders exactly as before ticket 10.
    var mergedView = view !== null
      ? mergeVisionIntoCatalog(view, visionReady ? normalizeVisionView(vision.value) : null)
      : null;

    // Model dropdown entries, shared by every agent row: 「跟随主会话」 first,
    // then models grouped by provider (spec H), each tagged 「当前不可用」
    // when unavailable right now (spec glossary). Built only from a ready
    // view; null keeps the dropdown on its loading / error status line.
    var modelEntries = null;
    if (view !== null) {
      modelEntries = [{ kind: 'option', key: 'inherit', value: 'inherit', label: copy.followMain, tag: null }];
      for (var g = 0; g < mergedView.groups.length; g++) {
        var group = mergedView.groups[g];
        modelEntries.push({ kind: 'header', key: 'header-' + group.id, label: group.name });
        for (var m = 0; m < group.models.length; m++) {
          var entryModel = group.models[m];
          var ref = { provider: group.id, model: entryModel.id };
          var usable = modelAvailability(mergedView, ref).available;
          modelEntries.push({
            kind: 'option',
            key: group.id + '/' + entryModel.id,
            value: ref,
            label: entryModel.name,
            // Unavailability wins over the vision tag; 视觉 shows only on a
            // model the capability query answered true (spec 5: missing
            // boolean = 未知 = no tag).
            tag: usable ? (entryModel.vision === true ? copy.visionTag : null) : copy.modelUnavailableTag,
          });
        }
      }
    }

    var agents = [];
    for (var i = 0; i < AGENT_IDS.length; i++) {
      var agent = AGENT_IDS[i];
      var a = normalizeAssignment(scheme.specialists[agent]);
      // Only designer and fixer are read-write (spec C): they ignore
      // externalTools and always show 全部 (not clickable). The three
      // read-only agents (explorer, oracle, observer) honor the per-agent
      // allow list, derived live against the connected services (spec H):
      // nothing usable right now → 未连接 with the button disabled; else the
      // four-state label counts only services still usable (stale stored
      // names stay saved but do not count).
      // Ticket 31: a stored explicit list equal to the usable set as a set
      // still shows 全部 (display only — storage keeps the list, and a
      // connectivity change flips the label back to the count).
      var readWrite = agent === 'designer' || agent === 'fixer';
      var serviceSnapshot = servicesReady ? services.value : null;
      var toolsState = externalToolsState(a.externalTools, serviceSnapshot, normalized.externalToolPolicies);
      var externalMode;
      var externalLabel;
      var externalDisabled;
      var externalRows;
      if (readWrite) {
        externalMode = 'fixed';
        externalLabel = copy.allTools;
        externalDisabled = true;
        externalRows = [];
      } else {
        externalMode = toolsState.mode;
        // Ticket 13-B: the fatal flag (declared above, derive level) flips the
        // label to 连接异常 instead of the plain 未连接; 13-D adds the failing
        // stage (挂载未就绪 / 服务未响应) when the store recorded one.
        if (toolsState.mode === 'not-connected') {
          externalLabel = servicesFatal ? fatalNotConnectedLabel(services, copy) : copy.notConnected;
        }
        else if (toolsState.mode === 'all') externalLabel = copy.allTools;
        else if (toolsState.mode === 'none') externalLabel = copy.noneTools;
        // Ticket 31: an explicit list equal to the usable set as a set is
        // presented as 全部 (display only — the stored value stays the list).
        else if (explicitListEqualsUsable(toolsState.selected, toolsState.usable)) externalLabel = copy.allTools;
        else externalLabel = copy.selectedCount(toolsState.selected.length);
        externalDisabled = toolsState.mode === 'not-connected';
        externalRows = serviceRows(serviceSnapshot, a.externalTools, normalized.externalToolPolicies);
        // 工具级例外 (spec Q5): per-tool rows ride the service row for the
        // popover's expander. toolRowsForService is the parity mirror — it
        // reads the snapshot entry (tools with readOnlyness), not this row.
        var toolEntries = serviceSnapshot !== null ? normalizeServiceSnapshot(serviceSnapshot).connected : [];
        for (var eri = 0; eri < externalRows.length; eri++) {
          var toolEntry = null;
          for (var tej = 0; tej < toolEntries.length; tej++) {
            if (toolEntries[tej].id === externalRows[eri].id) { toolEntry = toolEntries[tej]; break; }
          }
          externalRows[eri].toolRows = toolRowsForService(toolEntry, normalized.externalToolPolicies, normalized.externalToolExceptions);
        }
      }

      // Model/effort cells (ticket 04). The effort control is locked to
      // 「跟随」 while the model follows the main session (spec H). Its
      // option list is 默认 first, then the selected model's declared tiers.
      var effortLocked = a.model === 'inherit';
      var effortEntries = null;
      if (!effortLocked) {
        effortEntries = [{ kind: 'option', key: 'default', value: 'default', label: copy.defaultEffort, tag: null }];
        var tiers = view !== null ? effortTiers(view, a.model).tiers : [];
        for (var e = 0; e < tiers.length; e++) {
          effortEntries.push({ kind: 'option', key: tiers[e].id, value: tiers[e].id, label: tiers[e].name, tag: null });
        }
      }
      // Unavailability of the CURRENT model (red trigger + hint under the
      // row): only decidable against a ready catalog, and never for inherit.
      var unavailable = !effortLocked && view !== null && modelAvailability(view, a.model).available === false;
      // Vision note (ticket 10): only the observer row, only about a model
      // the ready capability query answered. inherit resolves through the
      // stored default reference; a concrete unavailable model keeps its own
      // unavailability hint and gains no vision note.
      var visionNote = null;
      if (visionReady && agent === 'observer') {
        var observed = effortLocked ? (view !== null ? view.default : null) : a.model;
        var observedFlag;
        if (isModelRef(observed) && mergedView !== null) {
          var observedModel = findCatalogModel(mergedView, observed.provider, observed.model);
          observedFlag = observedModel !== null ? observedModel.vision : undefined;
        } else {
          observedFlag = undefined;
        }
        if (observedFlag === false) {
          visionNote = effortLocked ? copy.followMainVisionOffHint : copy.observerVisionHint;
        } else if (observedFlag === true && effortLocked) {
          visionNote = copy.followMainVisionHint;
        }
      }
      // Trigger label: the model's display name when a ready catalog knows
      // the pair; the raw `provider · model` string otherwise (a stored pair
      // must stay visible even when the catalog dropped it).
      var modelLabel;
      if (a.model === 'inherit') {
        modelLabel = copy.followMain;
      } else {
        var knownModel = view !== null ? findCatalogModel(view, a.model.provider, a.model.model) : null;
        modelLabel = knownModel !== null ? knownModel.name : a.model.provider + ' · ' + a.model.model;
      }
      var effortLabel;
      // The effort trigger label resolves declared tier ids to their display
      // names when the catalog knows them; unknown ids keep their raw string.
      if (effortLocked) {
        effortLabel = copy.follow;
      } else if (a.effort === 'default') {
        effortLabel = copy.defaultEffort;
      } else {
        effortLabel = a.effort;
        if (view !== null) {
          var known = effortTiers(view, a.model).tiers;
          for (var e2 = 0; e2 < known.length; e2++) {
            if (known[e2].id === a.effort) effortLabel = known[e2].name;
          }
        }
      }
      // Fallback chain (ticket 05, ADR 0008). Each entry carries its own
      // model + effort pair; the whole group locks to 「跟随」 while the
      // primary model follows the main session (spec H), and one entry's
      // effort half locks while that entry's own model is unset (the
      // two-stage lock, per entry — the group-level shape mirrors the
      // legacy slot behavior the primary route already has).
      // Model dropdowns share the primary model list (same catalog view,
      // 「跟随主会话」 first, grouped with the 「当前不可用」 tag); effort
      // dropdowns follow the entry's own model's tiers. Entries are only
      // rebuilt when their half unlocks (ticket 18 dedupe, per entry).
      var fallbackLocked = a.model === 'inherit';
      var fallbackModelEntries = fallbackLocked ? null : modelEntries;
      var fallbackChain = [];
      for (var fb = 0; fb < a.fallbacks.length; fb++) {
        var entry = a.fallbacks[fb];
        var entryConcrete = entry.provider !== '' && entry.model !== '';
        var entryModelLabel;
        if (entryConcrete) {
          var knownFallback = view !== null
            ? findCatalogModel(view, entry.provider, entry.model)
            : null;
          entryModelLabel = knownFallback !== null
            ? knownFallback.name
            : entry.provider + ' · ' + entry.model;
        } else {
          entryModelLabel = copy.followMain;
        }
        var entryEffortLocked = fallbackLocked || !entryConcrete;
        var entryEffortTiers = !entryEffortLocked && view !== null
          ? effortTiers(view, { provider: entry.provider, model: entry.model }).tiers
          : [];
        var entryEffortEntries = null;
        if (!entryEffortLocked) {
          entryEffortEntries = [{ kind: 'option', key: 'default', value: 'default', label: copy.defaultEffort, tag: null }];
          for (var fe = 0; fe < entryEffortTiers.length; fe++) {
            entryEffortEntries.push({
              kind: 'option',
              key: entryEffortTiers[fe].id,
              value: entryEffortTiers[fe].id,
              label: entryEffortTiers[fe].name,
              tag: null,
            });
          }
        }
        var entryEffortLabel;
        if (entryEffortLocked) {
          entryEffortLabel = copy.follow;
        } else if (entry.effort === 'default') {
          entryEffortLabel = copy.defaultEffort;
        } else {
          entryEffortLabel = entry.effort;
          for (var fk = 0; fk < entryEffortTiers.length; fk++) {
            if (entryEffortTiers[fk].id === entry.effort) entryEffortLabel = entryEffortTiers[fk].name;
          }
        }
        fallbackChain.push({
          index: fb,
          // An unset entry follows the main session until a model is picked:
          // reuse the 'inherit' key so the shared list marks 「跟随主会话」.
          modelKey: entryConcrete ? entry.provider + '/' + entry.model : 'inherit',
          modelLabel: entryModelLabel,
          modelEntries: fallbackModelEntries,
          effortLocked: entryEffortLocked,
          effortKey: entry.effort,
          effortLabel: entryEffortLabel,
          effortEntries: entryEffortEntries,
        });
      }
      agents.push({
        agent: agent,
        name: copy.agentName(agent),
        duty: copy.agentDuty(agent),
        enabled: a.enabled === true,
        model: a.model,
        modelKey: a.model === 'inherit' ? 'inherit' : a.model.provider + '/' + a.model.model,
        modelLabel: modelLabel,
        modelEntries: modelEntries,
        modelUnavailable: unavailable,
        modelUnavailableHint: unavailable === true && typeof copy.modelUnavailableHint === 'string'
          ? copy.modelUnavailableHint
          : null,
        visionNote: visionNote,
        effortLocked: effortLocked,
        effortKey: a.effort,
        effortLabel: effortLabel,
        effortEntries: effortEntries,
        fallbackLocked: fallbackLocked,
        fallbackChain: fallbackChain,
        fallbackCount: a.fallbacks.length,
        fallbackFull: a.fallbacks.length >= MAX_FALLBACKS,
        externalLabel: externalLabel,
        externalMode: externalMode,
        externalDisabled: externalDisabled,
        externalRows: externalRows,
        // The toggle math (all-mode uncheck seeds usable-minus-one) seeds
        // from the CHECKABLE services only: undetermined no-detail rows
        // (ticket 13-A) keep the button honest but must never enter a stored
        // explicit list their greyed row cannot render checked.
        externalUsable: (function () {
          var ids = [];
          for (var r = 0; r < externalRows.length; r++) {
            if (externalRows[r].usable === true) ids.push(externalRows[r].id);
          }
          return ids;
        })(),
        externalValue: a.externalTools,
      });
    }
    // Main-session fallback chain (ADR 0013, ticket 03): a top-level ordered
    // route list. Entries reuse the model dropdown MINUS the follow-main
    // option — a chain entry is always a concrete route — and the per-entry
    // two-stage effort lock matches the specialist chains. No group lock:
    // the master switch only greys the panel.
    var mainChainRouteEntries = view !== null ? modelEntries.slice(1) : null;
    var mainChainEntries = [];
    for (var mfb = 0; mfb < normalized.mainFallbacks.length; mfb++) {
      var mEntry = normalized.mainFallbacks[mfb];
      var mConcrete = mEntry.provider !== '' && mEntry.model !== '';
      var mModelKey = mConcrete ? mEntry.provider + '/' + mEntry.model : null;
      var mModelLabel;
      if (mConcrete) {
        var mKnown = view !== null ? findCatalogModel(view, mEntry.provider, mEntry.model) : null;
        mModelLabel = mKnown !== null ? mKnown.name : mEntry.provider + ' · ' + mEntry.model;
      } else {
        mModelLabel = copy.mainChainEmptyEntry;
      }
      var mEffortLocked = !mConcrete;
      var mEffortTiers = !mEffortLocked && view !== null
        ? effortTiers(view, { provider: mEntry.provider, model: mEntry.model }).tiers
        : [];
      var mEffortEntries = null;
      if (!mEffortLocked) {
        mEffortEntries = [{ kind: 'option', key: 'default', value: 'default', label: copy.defaultEffort, tag: null }];
        for (var mfe = 0; mfe < mEffortTiers.length; mfe++) {
          mEffortEntries.push({
            kind: 'option',
            key: mEffortTiers[mfe].id,
            value: mEffortTiers[mfe].id,
            label: mEffortTiers[mfe].name,
            tag: null,
          });
        }
      }
      var mEffortLabel;
      if (mEffortLocked) {
        mEffortLabel = copy.defaultEffort;
      } else if (mEntry.effort === 'default') {
        mEffortLabel = copy.defaultEffort;
      } else {
        mEffortLabel = mEntry.effort;
        for (var mfk = 0; mfk < mEffortTiers.length; mfk++) {
          if (mEffortTiers[mfk].id === mEntry.effort) mEffortLabel = mEffortTiers[mfk].name;
        }
      }
      mainChainEntries.push({
        index: mfb,
        modelKey: mModelKey,
        modelLabel: mModelLabel,
        modelEntries: mainChainRouteEntries,
        effortLocked: mEffortLocked,
        effortKey: mEntry.effort,
        effortLabel: mEffortLabel,
        effortEntries: mEffortEntries,
      });
    }
    // Ticket 05: the host's chain-support probe decides whether the panel is
    // usable at all; a not-ready services store keeps true (unknown ≠ broken).
    var chainSupported = servicesReady ? services.value.chainSupported !== false : true;
    var mainChain = {
      enabled: normalized.enabled === true,
      supported: chainSupported,
      full: normalized.mainFallbacks.length >= MAX_FALLBACKS,
      entries: mainChainEntries,
    };
    // Scheme list for the dropdown: factory scheme first (even if the stored
    // order was scrambled), then user schemes in creation order. `name` keeps
    // the raw stored name (rename prefill); `label` is the display string
    // (the factory scheme renders as the localized 默认).
    var schemes = [];
    var factory = null;
    for (var s = 0; s < normalized.schemes.length; s++) {
      var entry = normalized.schemes[s];
      var item = {
        id: entry.id,
        name: entry.name,
        label: entry.id === FACTORY_SCHEME_ID ? copy.schemeDefault : entry.name,
      };
      if (entry.id === FACTORY_SCHEME_ID) factory = item;
      else schemes.push(item);
    }
    if (factory !== null) schemes.unshift(factory);
    return {
      status: 'ready',
      masterEnabled: normalized.enabled === true,
      specialistsFirst: normalized.specialistsFirst === true,
      delegationStrategy: normalized.delegationStrategy,
      catalogStatus: catalogStatus,
      catalogErrorReason: catalogErrorReason,
      schemeId: scheme.id,
      schemeName: scheme.id === FACTORY_SCHEME_ID ? copy.schemeDefault : scheme.name,
      schemeRawName: scheme.name,
      schemeIsFactory: scheme.id === FACTORY_SCHEME_ID,
      schemes: schemes,
      // The shared model dropdown entries, also exposed at the page level so
      // tests (and any future surface) can read the list without walking rows.
      modelEntries: modelEntries,
      mainChain: mainChain,
      agents: agents,
      externalPolicies: normalized.externalToolPolicies,
      // Ticket 12: true while the face is healthy but no service is
      // connected — DelegationSection then renders the guidance card.
      externalGuidance: externalGuidance,
    };
  }

  // ── tiny snapshot store ──────────────────────────────────────────────────
  // The { getSnapshot, subscribe } shape the framework expects of face hooks;
  // getSnapshot returns a stable reference until the next update.

  function createSnapshotStore(initial) {
    var snapshot = initial;
    var listeners = [];
    return {
      getSnapshot: function () {
        return snapshot;
      },
      subscribe: function (listener) {
        listeners.push(listener);
        return function () {
          var index = listeners.indexOf(listener);
          if (index !== -1) listeners.splice(index, 1);
        };
      },
      update: function (next) {
        if (next === snapshot) return;
        snapshot = next;
        for (var i = 0; i < listeners.length; i++) listeners[i]();
      },
    };
  }

  // ── components ───────────────────────────────────────────────────────────
  // Switch / AgentRow / DelegationSection live INSIDE the factory (below):
  // they close over the `jsx` binding the factory takes from require(). The
  // pure layer, dictionaries and stylesheet stay at script scope so the
  // parity test can mirror them verbatim against config.js.

  // ── module ───────────────────────────────────────────────────────────────

  window.__ModuleLoader__.load({
    id: PLUGIN_ID,
    factory: function (require) {
      var react = require('react');
      var jsx = require('react/jsx-runtime');

      // Strict-codec factory for the `opencodeSlim/vision` wire parameter.
      // `zod` is a shared client module (the typert registry itself bundles
      // against it); require lazily so factories on hosts without it stay
      // inert — the page validates that `create` is a function, never calls
      // it (the Host validates arguments against its own typert artifact).
      function visionProvidersCodecCreate() {
        var zod = require('zod');
        return zod.z.array(zod.z.string());
      }

      // ── components ───────────────────────────────────────────────────────
      // jsx() takes a single child; jsxs() takes an array (the Babel split).

      /** A switch as a native button: role="switch", aria-checked, keyboard operable. */
      function Switch(props) {
        var className = CSS_PREFIX + '-switch' + (props.checked ? ' is-on' : '');
        return jsx.jsx('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': props.checked ? 'true' : 'false',
          'aria-label': props.label,
          disabled: props.disabled === true,
          className: className,
          onClick: typeof props.onToggle === 'function'
            ? function () { props.onToggle(!props.checked); }
            : undefined,
        });
      }

      // ── composer menu row (ticket 10) ─────────────────────────────────────
      // A 智能体委派 row inside the composer's model/options menu — the same
      // occupant list as the Team 模式 switch, so the composer finally shows
      // where delegation lives. Label + live state on the left, the master
      // switch on the right. Pure display of the shared pageStore (no
      // optimistic update); the toggle goes through the same actions.
      // toggleMaster the settings section uses, so both views stay in sync.

      /**
       * Face adaptation: the settings shell converts an injected
       * hooks:{page} into a usePage(selector) prop; other slot hosts may pass
       * the bare { getSnapshot, subscribe } store through verbatim. Support
       * both contracts, and render nothing until the page is ready so the
       * menu never flashes a loading row.
       */
      function ComposerDelegationRow(props) {
        if (typeof props.usePage === 'function') {
          return renderComposerRow(props.usePage(function (snapshot) { return snapshot; }), props);
        }
        if (props.hooks && props.hooks.page && typeof props.hooks.page.getSnapshot === 'function') {
          return jsx.jsx(ComposerRowFromStore, Object.assign({}, props, { pageStore: props.hooks.page }));
        }
        return null;
      }

      /** Subscribe to the bare store manually (no useSyncExternalStore dependency). */
      function ComposerRowFromStore(props) {
        var store = props.pageStore;
        var versionState = react.useState(0);
        var version = versionState[0]; // read so each bump re-renders
        var setVersion = versionState[1];
        react.useEffect(function () {
          if (typeof store.subscribe !== 'function') return undefined;
          return store.subscribe(function () {
            setVersion(function (v) { return v + 1; });
          });
        }, [store]);
        return renderComposerRow(store.getSnapshot(), props, version);
      }

      /** Shared row markup; `page` is the derived page snapshot or null. */
      function renderComposerRow(page, props) {
        if (!page || page.status !== 'ready') return null;
        var t = props.t;
        var agents = Array.isArray(page.agents) ? page.agents : [];
        var enabledCount = 0;
        for (var i = 0; i < agents.length; i++) {
          if (agents[i].enabled === true) enabledCount += 1;
        }
        var meta = page.masterEnabled === true
          ? t('composerRowCount', { n: enabledCount, total: agents.length })
          : t('composerRowOff');
        return jsx.jsxs('div', {
          className: CSS_PREFIX + '-composerrow',
          // Keep menu semantics from swallowing the switch press (close-on-click).
          onClick: function (event) { event.stopPropagation(); },
          children: [
            jsx.jsxs('span', { className: CSS_PREFIX + '-composerrowtext', children: [
              jsx.jsx('span', { className: CSS_PREFIX + '-composerrowlabel', children: t('composerRowLabel') }, 'label'),
              jsx.jsx('span', { className: CSS_PREFIX + '-composerrowmeta', children: meta }, 'meta'),
            ] }, 'text'),
            jsx.jsx(Switch, {
              checked: page.masterEnabled === true,
              label: t('masterLabel'),
              onToggle: props.actions && typeof props.actions.toggleMaster === 'function'
                ? props.actions.toggleMaster
                : undefined,
            }),
          ],
        }, 'root');
      }

      function AgentRow(props) {
        var agent = props.agent;
        var t = props.t;
        var muted = props.masterEnabled === false || agent.enabled === false ? ' ' + CSS_PREFIX + '-muted' : '';
        // Ticket 04 + 17: the model, effort and fallback cells are live
        // dropdowns. All are 置灰 while the agent is disabled (ticket
        // checklist); the effort control additionally cannot open while the
        // model follows the main session (spec H), and the fallback pair has
        // the two-stage lock of spec H (group lock under a following model,
        // effort lock under a following fallback model). The catalog status
        // line doubles as the dropdown's empty text so a loading/broken
        // catalog explains itself in place.
        // Issue 23: the error variants name the diagnosis (timeout vs face
        // vs upstream) and the dropdown carries an in-place 重试 button.
        var emptyText = props.catalogStatus === 'error'
          ? (props.catalogErrorReason === 'timeout'
            ? t('catalogErrorTimeout')
            : props.catalogErrorReason === 'face'
              ? t('catalogErrorFace')
              : t('catalogError'))
          : t('catalogLoading');
        var emptyRetry = props.catalogStatus === 'error'
          && typeof props.onRetryCatalog === 'function';
        // Ticket 21: the card stacks in three layers — the name row (中文名 +
        // 代号 + one-line duty brief + 只读 badge on read-only agents + the
        // enable switch), the primary 3-cell grid (模型 / 推理强度 / 外部工具),
        // then the fallback 2-cell sub row (备选模型 / 备选强度).
        var readOnly = READ_ONLY_AGENT_IDS.indexOf(agent.agent) !== -1;
        var modelCell = jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
          jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('modelColumn') }, 'cap'),
          jsx.jsx(Dropdown, {
            entries: agent.modelEntries !== null && agent.modelEntries !== undefined ? agent.modelEntries : [],
            currentKey: agent.modelKey,
            currentLabel: agent.modelLabel,
            label: t('modelColumn'),
            menuLabel: agent.name + ' · ' + t('modelColumn'),
            idPrefix: NS + '-model-option-' + agent.agent + '-',
            emptyText: emptyText,
            emptyRetry: emptyRetry,
            retryLabel: t('catalogRetry'),
            onRetry: emptyRetry ? props.onRetryCatalog : undefined,
            disabled: agent.enabled === false,
            bad: agent.modelUnavailable === true,
            onPick: typeof props.onSelectModel === 'function' ? props.onSelectModel : undefined,
          }, 'dropdown'),
        ] }, 'cell-model');
        var effortCell = jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
          jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('effortColumn') }, 'cap'),
          jsx.jsx(Dropdown, {
            entries: agent.effortEntries !== null && agent.effortEntries !== undefined ? agent.effortEntries : [],
            currentKey: agent.effortKey,
            currentLabel: agent.effortLabel,
            label: t('effortColumn'),
            menuLabel: agent.name + ' · ' + t('effortColumn'),
            idPrefix: NS + '-effort-option-' + agent.agent + '-',
            emptyText: emptyText,
            emptyRetry: emptyRetry,
            retryLabel: t('catalogRetry'),
            onRetry: emptyRetry ? props.onRetryCatalog : undefined,
            disabled: agent.enabled === false || agent.effortLocked === true,
            bad: false,
            onPick: typeof props.onSelectEffort === 'function' ? props.onSelectEffort : undefined,
          }, 'dropdown'),
        ] }, 'cell-effort');
        var toolsCell = jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
          jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('toolsColumn') }, 'cap'),
          // Ticket 05: designer/fixer show the fixed 全部 (not clickable);
          // the read-only rows open the checkbox list over connected
          // services. Same disable rule as the other live controls: the
          // whole row is 置灰 while the agent is off.
          jsx.jsx(ExternalMenu, {
            currentLabel: agent.externalLabel,
            rows: agent.externalRows !== null && agent.externalRows !== undefined ? agent.externalRows : [],
            allMode: agent.externalMode === 'all',
            label: t('toolsColumn'),
            menuLabel: agent.name + ' · ' + t('toolsColumn'),
            noToolsLabel: t('noUsableTools'),
            readOnlyBadge: t('readOnlyBadge'),
            unknownBadge: t('unknownBadge'),
            confirmedBadge: t('confirmedBadge'),
            writeBadge: t('writeBadge'),
            confirmPolicy: t('confirmPolicy'),
            revokePolicy: t('revokePolicy'),
            policyWarning: t('policyWarning'),
            toolExceptionsExpand: t('toolExceptionsExpand'),
            toolStateDefault: t('toolStateDefault'),
            toolStateAllow: t('toolStateAllow'),
            toolStateDeny: t('toolStateDeny'),
            toolReasons: {
              policy: t('toolReasonPolicy'),
              always: t('toolReasonAlways'),
              predicate: t('toolReasonPredicate'),
              blocked: t('toolReasonBlocked'),
            },
            emptyText: t('notConnected'),
            disabled: agent.enabled === false || agent.externalDisabled === true,
            onToggle: typeof props.onToggleExternalTools === 'function' ? props.onToggleExternalTools : undefined,
            onSetPolicy: typeof props.onSetPolicy === 'function' ? props.onSetPolicy : undefined,
            onSetToolException: typeof props.onSetToolException === 'function' ? props.onSetToolException : undefined,
          }, 'menu'),
        ] }, 'cell-tools');
        // Ticket 05 (ADR 0008): the fallback chain panel replaces the legacy
        // single-slot pair. One row per entry (model + effort dropdowns +
        // remove button), an 添加备选 button under the rows, and the lock/cap
        // notes as muted lines. Controls reuse the same Dropdown behavior as
        // the primary route; a locked group renders every row with 跟随
        // labels and no menus, an entry with an unset model keeps its effort
        // half locked (two-stage lock, per entry). Ticket 26 (spec
        // 2026-12-15): the remove control is a × icon button and the empty
        // chain renders the guide sentence instead of a row area.
        var fbEntries = [];
        for (var fbi = 0; fbi < agent.fallbackChain.length; fbi++) {
          // A fresh scope per row: a bare var capture would point every
          // row's handlers at the last entry of the loop.
          (function (entry) {
            var entryNo = entry.index + 1;
            fbEntries.push(jsx.jsxs('div', { className: CSS_PREFIX + '-fbentry', children: [
              jsx.jsx('span', { className: CSS_PREFIX + '-fbno', children: String(entryNo) }, 'no'),
              jsx.jsx(Dropdown, {
                entries: entry.modelEntries !== null && entry.modelEntries !== undefined ? entry.modelEntries : [],
                currentKey: entry.modelKey,
                currentLabel: entry.modelLabel,
                label: t('fallbackModelColumn'),
                menuLabel: agent.name + ' · ' + t('fallbackModelColumn') + ' ' + entryNo,
                idPrefix: NS + '-fallback-model-option-' + agent.agent + '-' + entryNo + '-',
                emptyText: emptyText,
                emptyRetry: emptyRetry,
                retryLabel: t('catalogRetry'),
                onRetry: emptyRetry ? props.onRetryCatalog : undefined,
                disabled: agent.enabled === false || agent.fallbackLocked === true,
                bad: false,
                onPick: typeof props.onSelectFallbackModel === 'function'
                  ? function (value) { props.onSelectFallbackModel(entry.index, value); }
                  : undefined,
              }, 'model'),
              jsx.jsx(Dropdown, {
                entries: entry.effortEntries !== null && entry.effortEntries !== undefined ? entry.effortEntries : [],
                currentKey: entry.effortKey,
                currentLabel: entry.effortLabel,
                label: t('fallbackEffortColumn'),
                menuLabel: agent.name + ' · ' + t('fallbackEffortColumn') + ' ' + entryNo,
                idPrefix: NS + '-fallback-effort-option-' + agent.agent + '-' + entryNo + '-',
                emptyText: emptyText,
                emptyRetry: emptyRetry,
                retryLabel: t('catalogRetry'),
                onRetry: emptyRetry ? props.onRetryCatalog : undefined,
                disabled: agent.enabled === false || entry.effortLocked === true,
                bad: false,
                onPick: typeof props.onSelectFallbackEffort === 'function'
                  ? function (value) { props.onSelectFallbackEffort(entry.index, value); }
                  : undefined,
              }, 'effort'),
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-fbremove',
                disabled: agent.enabled === false || agent.fallbackLocked === true,
                'aria-label': agent.name + ' · ' + t('fallbackRemove') + ' ' + entryNo,
                onClick: typeof props.onRemoveFallback === 'function'
                  ? function () { props.onRemoveFallback(entry.index); }
                  : undefined,
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true',
                  children: jsx.jsx('path', { d: 'M6 6l12 12M18 6L6 18' }, 'x') }, 'x'),
              }, 'remove'),
            ] }, 'fb-' + entryNo));
          })(agent.fallbackChain[fbi]);
        }
        var fbNotes = [];
        if (agent.fallbackLocked === true) fbNotes.push(t('fallbackGroupLockNote'));
        if (agent.fallbackFull === true) fbNotes.push(t('fallbackCapNote'));
        // Ticket 26: the empty chain renders the guide sentence in the rows
        // slot; a locked group greys the whole panel out (its controls are
        // disabled below regardless).
        var fbPanel = jsx.jsxs('div', { className: CSS_PREFIX + '-fbpanel' + (agent.fallbackLocked === true ? ' is-locked' : ''), children: [
          jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('fallbackChainColumn') }, 'cap'),
          fbEntries.length > 0
            ? jsx.jsx('div', { className: CSS_PREFIX + '-fbrows', children: fbEntries }, 'rows')
            : jsx.jsx('p', { className: CSS_PREFIX + '-fbnote', children: t('fallbackEmptyGuide') }, 'guide'),
          fbNotes.length > 0
            ? jsx.jsx('div', { className: CSS_PREFIX + '-fbnotes', children: fbNotes.map(function (note, ni) {
                return jsx.jsx('p', { className: CSS_PREFIX + '-fbnote', children: note }, 'n' + ni);
              }) }, 'notes')
            : null,
          jsx.jsx('button', {
            type: 'button',
            className: CSS_PREFIX + '-fbadd',
            disabled: agent.enabled === false || agent.fallbackLocked === true || agent.fallbackFull === true,
            'aria-label': t('fallbackAdd'),
            onClick: typeof props.onAddFallback === 'function' ? props.onAddFallback : undefined,
            children: t('fallbackAdd'),
          }, 'add'),
        ] }, 'fbpanel');
        // Ticket 21: the two long soft warnings collapse to the one-line gray
        // note on the card; the positive standing sentence renders verbatim.
        // Matching goes through t() so every face compares against its own
        // wording; faces without the keys simply never match.
        var visionText = agent.visionNote;
        if (visionText !== null && visionText !== undefined
          && (visionText === t('observerVisionHint') || visionText === t('followMainVisionOffHint'))) {
          visionText = t('visionShortNote');
        }
        return jsx.jsxs('div', { className: CSS_PREFIX + '-card' + muted, children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-arow', children: [
            jsx.jsxs('span', { className: CSS_PREFIX + '-aname', children: [
              agent.name,
              ' ',
              // 「中文名 代号」 per ticket 02: the name row shows the localized
              // name plus the fixed agent code.
              jsx.jsx('span', { className: CSS_PREFIX + '-acode', children: agent.agent }, 'code'),
            ] }, 'name'),
            // One-line duty brief (ticket 21): resolved through t() so every
            // face supplies its own wording. Ticket 29: the title attribute
            // carries the full duty text as a native (zero-JS) tooltip.
            jsx.jsx('span', {
              className: CSS_PREFIX + '-aduty',
              title: t('agent.' + agent.agent + '.duty'),
              children: t('agent.' + agent.agent + '.brief'),
            }, 'duty'),
            readOnly ? jsx.jsx('span', { className: CSS_PREFIX + '-chip', children: t('readOnlyBadge') }, 'chip') : null,
            jsx.jsx(Switch, {
              checked: agent.enabled,
              disabled: props.masterEnabled === false,
              label: agent.name,
              onToggle: props.onToggle,
            }, 'switch'),
          ] }, 'arow'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-agrid', children: [modelCell, effortCell, toolsCell] }, 'agrid'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-asub', children: [fbPanel] }, 'asub'),
          // Selected model unavailable (glossary): red trigger above (is-bad)
          // plus an alert line under the card; the stored settings stay put.
          agent.modelUnavailableHint
            ? jsx.jsx('p', {
                className: CSS_PREFIX + '-rowalert',
                role: 'alert',
                children: agent.modelUnavailableHint,
              }, 'alert')
            : null,
          // Vision note (ticket 10): a muted, non-alarming line — the agent
          // row's model cannot take images, or inherit follows a non-vision
          // default. No role=alert: settings still work, only images won't.
          agent.visionNote
            ? jsx.jsx('p', {
                className: CSS_PREFIX + '-rowvisionnote',
                children: visionText,
              }, 'visionnote')
            : null,
        ] }, agent.agent);
      }

      // ── dropdown controls (tickets 03 + 04) ───────────────────────────────
      // All popovers are plugin-written (spec H): theme variables only, prefixed
      // classes, focus management, Esc + outside-mousedown close. The dropdown
      // is generic since ticket 04: `entries` is a flat ordered list where
      // kind 'header' rows render as non-selectable provider group headers and
      // kind 'option' rows are selectable options (a `tag` renders after the
      // label, e.g. the localized 「当前不可用」 marker). Highlight and the
      // keyboard walk options only, jumping over headers.

      // One dropdown row, memoized (ADR 0003): the hover-driven highlight
      // update must not re-render the whole list — on a large catalog every
      // row crossed used to rebuild every option button. All props stay
      // referentially stable across a hover re-render except the two
      // `highlight` booleans, so only the previously and newly highlighted
      // rows reconcile. Hosts whose react shim lacks memo fall back to the
      // plain component (same behavior, old cost).
      var OptionRow = (typeof react.memo === 'function' ? react.memo : function (fn) { return fn; })(
        function OptionRow(props) {
          var entry = props.entry;
          if (entry.kind === 'header') {
            return jsx.jsx('div', {
              className: CSS_PREFIX + '-optgroup',
              children: entry.label,
            }, 'header-' + entry.key);
          }
          var nodes = [
            jsx.jsx('span', {
              className: CSS_PREFIX + '-optionmark',
              'aria-hidden': 'true',
              children: props.current ? '✓' : '',
            }, 'mark'),
            jsx.jsx('span', { className: CSS_PREFIX + '-optionlabel', children: entry.label }, 'label'),
          ];
          if (entry.tag) {
            nodes.push(jsx.jsx('span', { className: CSS_PREFIX + '-optiontag', children: entry.tag }, 'tag'));
          }
          return jsx.jsx('button', {
            type: 'button',
            role: 'option',
            id: props.idPrefix + entry.key,
            'aria-selected': props.current ? 'true' : 'false',
            className: CSS_PREFIX + '-option'
              + (props.current ? ' is-current' : '')
              + (props.highlight ? ' is-highlight' : ''),
            onMouseEnter: function () { props.onHover(props.position); },
            onClick: function () { props.onPick(entry); },
            children: nodes,
          }, 'option-' + entry.key);
        }
      );

      function Dropdown(props) {
        var openState = react.useState(false);
        var open = openState[0];
        var setOpen = openState[1];
        var highlightState = react.useState(0);
        var highlight = highlightState[0];
        var setHighlight = highlightState[1];
        var triggerRef = react.useRef(null);
        var listRef = react.useRef(null);
        // Latest-props ref plus once-created handlers: OptionRow is memoized,
        // so its callbacks must be referentially stable across hover
        // re-renders or the memo would never bail out.
        var latestRef = react.useRef(props);
        latestRef.current = props;
        var handlersRef = react.useRef(null);
        if (handlersRef.current === null) {
          handlersRef.current = {
            onHover: function (position) { setHighlight(position); },
            onPick: function (entry) { pickEntry(latestRef.current, entry); },
          };
        }

        // Positions of the option entries among all entries: the highlight
        // index runs over options only, so navigation skips headers.
        function optionPositions() {
          var positions = [];
          for (var i = 0; i < props.entries.length; i++) {
            if (props.entries[i].kind === 'option') positions.push(i);
          }
          return positions;
        }

        // While open: focus the listbox, start on the current option, and wire
        // Esc + outside-mousedown (capture) so clicks anywhere else dismiss it.
        react.useEffect(function () {
          if (!open) return undefined;
          var positions = optionPositions();
          var current = 0;
          for (var p = 0; p < positions.length; p++) {
            if (props.entries[positions[p]].key === props.currentKey) current = p;
          }
          setHighlight(current);
          if (listRef.current !== null) listRef.current.focus();
          var onKey = function (event) {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              if (triggerRef.current !== null) triggerRef.current.focus();
            }
          };
          var onOutside = function (event) {
            if (listRef.current !== null && listRef.current.contains(event.target)) return;
            if (triggerRef.current !== null && triggerRef.current.contains(event.target)) return;
            setOpen(false);
          };
          document.addEventListener('keydown', onKey, true);
          document.addEventListener('mousedown', onOutside, true);
          return function () {
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('mousedown', onOutside, true);
          };
        }, [open]);

        function pickEntry(props, entry) {
          setOpen(false);
          if (triggerRef.current !== null) triggerRef.current.focus();
          if (entry.key !== props.currentKey && typeof props.onPick === 'function') {
            props.onPick(entry.value);
          }
        }

        // Keyboard path: always picks against the props of the latest render.
        function choose(entry) {
          pickEntry(latestRef.current, entry);
        }

        var options = [];
        var optionPosition = 0;
        for (var i = 0; i < props.entries.length; i++) {
          var entry = props.entries[i];
          if (entry.kind === 'header') {
            options.push(jsx.jsx(OptionRow, {
              entry: entry,
              idPrefix: props.idPrefix,
            }, 'header-' + entry.key));
            continue;
          }
          var position = optionPosition;
          optionPosition += 1;
          options.push(jsx.jsx(OptionRow, {
            entry: entry,
            current: entry.key === props.currentKey,
            highlight: position === highlight,
            position: position,
            idPrefix: props.idPrefix,
            onHover: handlersRef.current.onHover,
            onPick: handlersRef.current.onPick,
          }, 'option-' + entry.key));
        }

        // aria-activedescendant points at the highlighted OPTION (headers are
        // never highlighted). Empty catalogs render the status copy instead.
        var positions = optionPositions();
        var highlighted = positions[highlight] !== undefined ? props.entries[positions[highlight]] : null;
        var activeId = highlighted !== null ? props.idPrefix + highlighted.key : undefined;
        // Issue 23: an error-state empty text can carry an in-place retry
        // button next to the status line.
        var listChildren = options.length > 0
          ? options
          : (function () {
            var children = [jsx.jsx('p', { className: CSS_PREFIX + '-menustatus', children: props.emptyText }, 'status')];
            if (props.emptyRetry === true && typeof props.retryLabel === 'string' && typeof props.onRetry === 'function') {
              children.push(jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-menuretry',
                onClick: function (event) {
                  event.stopPropagation();
                  props.onRetry();
                },
                children: props.retryLabel,
              }, 'retry'));
            }
            return children;
          })();

        return jsx.jsxs('div', { className: CSS_PREFIX + '-menu', children: [
          jsx.jsxs('button', {
            ref: triggerRef,
            type: 'button',
            className: CSS_PREFIX + '-trigger' + (props.bad === true ? ' is-bad' : ''),
            disabled: props.disabled === true,
            'aria-label': props.label,
            'aria-haspopup': 'listbox',
            'aria-expanded': open ? 'true' : 'false',
            onClick: function () { if (props.disabled !== true) setOpen(!open); },
            children: [
              jsx.jsx('span', { className: CSS_PREFIX + '-triggervalue', children: props.currentLabel }, 'value'),
              jsx.jsx('span', {
                className: CSS_PREFIX + '-triggerarrow' + (open ? ' is-open' : ''),
                'aria-hidden': 'true',
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M6 9l6 6 6-6' }, 'path') }, 'chevron'),
              }, 'arrow'),
            ],
          }, 'trigger'),
          open
            ? jsx.jsxs('div', {
                ref: listRef,
                role: 'listbox',
                className: CSS_PREFIX + '-menupop',
                tabIndex: -1,
                'aria-label': props.menuLabel,
                'aria-activedescendant': activeId,
                onKeyDown: function (event) {
                  var count = positions.length;
                  if (count === 0) return;
                  var next = highlight;
                  if (event.key === 'ArrowDown') next = Math.min(highlight + 1, count - 1);
                  else if (event.key === 'ArrowUp') next = Math.max(highlight - 1, 0);
                  else if (event.key === 'Home') next = 0;
                  else if (event.key === 'End') next = count - 1;
                  else if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (highlighted !== null) choose(highlighted);
                    return;
                  } else {
                    return;
                  }
                  event.preventDefault();
                  setHighlight(next);
                },
                children: listChildren,
              }, 'popup')
            : null,
        ] }, 'dropdown');
      }

      /**
       * The 「?」 help popover (ticket 22, spec H row 3): a tiny round trigger
       * button plus an absolutely-positioned dialog that explains the
       * specialists-first preference. Backticked tool names render as <code>.
       * The panel is a <span> blockified by its absolute positioning — the
       * trigger lives inside <p> row titles, where a <div> would be invalid
       * HTML (React's validateDOMNesting warns on every mount).
       * Same focus recipe as the dropdown: the dialog takes focus on open,
       * Esc closes and refocuses the trigger (and swallows the key so host
       * hotkeys never see it), outside mousedown closes, the trigger toggles.
       */
      function HelpPopover(props) {
        var openState = react.useState(false);
        var open = openState[0];
        var setOpen = openState[1];
        var rootRef = react.useRef(null);
        var btnRef = react.useRef(null);
        var popRef = react.useRef(null);

        react.useEffect(function () {
          if (!open) return undefined;
          var onKey = function (event) {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              if (btnRef.current !== null) btnRef.current.focus();
            }
          };
          var onOutside = function (event) {
            if (rootRef.current !== null && rootRef.current.contains(event.target)) return;
            setOpen(false);
          };
          if (popRef.current !== null) popRef.current.focus();
          document.addEventListener('keydown', onKey, true);
          document.addEventListener('mousedown', onOutside, true);
          return function () {
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('mousedown', onOutside, true);
          };
        }, [open]);

        // Split on backticks: odd segments render as inline <code>.
        var segments = String(props.text || '').split('`');
        var parts = [];
        for (var i = 0; i < segments.length; i++) {
          parts.push(i % 2 === 1
            ? jsx.jsx('code', { className: CSS_PREFIX + '-helpcode', children: segments[i] }, 'code-' + i)
            : segments[i]);
        }

        return jsx.jsxs('span', { ref: rootRef, className: CSS_PREFIX + '-help', children: [
          jsx.jsx('button', {
            ref: btnRef,
            type: 'button',
            className: CSS_PREFIX + '-helpbtn',
            'aria-label': props.label,
            'aria-haspopup': 'dialog',
            'aria-expanded': open ? 'true' : 'false',
            onClick: function () { setOpen(!open); },
            children: '?',
          }, 'helpbtn'),
          open
            ? jsx.jsx('span', {
                ref: popRef,
                role: 'dialog',
                className: CSS_PREFIX + '-helppop',
                tabIndex: -1,
                'aria-label': props.label,
                children: parts,
              }, 'helppop')
            : null,
        ] }, 'help');
      }

      /**
       * The external-tools checkbox list (ticket 05): a trigger button showing
       * the current label plus a popover of one checkbox row per connected
       * service (spec H). Rows whose service has no query-class tools render
       * grayed with 「没有可用工具」 and cannot be checked. Toggling calls
       * props.onToggle(serviceId, checked) once per change; the parent owns
       * the toggle→config mapping and the write. Same focus recipe as the
       * dropdown: the panel takes focus on open, Esc closes and refocuses the
       * trigger, outside mousedown closes.
       */
      function ExternalMenu(props) {
        var openState = react.useState(false);
        var open = openState[0];
        var setOpen = openState[1];
        var triggerRef = react.useRef(null);
        var listRef = react.useRef(null);
        // 工具级例外 (spec Q5): which service row has its per-tool region
        // open (service id or null). Re-toggling collapses it again.
        var expandedState = react.useState(null);
        var expandedId = expandedState[0];
        var setExpandedId = expandedState[1];

        react.useEffect(function () {
          if (!open) return undefined;
          if (listRef.current !== null) listRef.current.focus();
          var onKey = function (event) {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              if (triggerRef.current !== null) triggerRef.current.focus();
            }
          };
          var onOutside = function (event) {
            if (listRef.current !== null && listRef.current.contains(event.target)) return;
            if (triggerRef.current !== null && triggerRef.current.contains(event.target)) return;
            setOpen(false);
          };
          document.addEventListener('keydown', onKey, true);
          document.addEventListener('mousedown', onOutside, true);
          return function () {
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('mousedown', onOutside, true);
          };
        }, [open]);

        function toggleRow(row, checked) {
          if (!row.usable || typeof props.onToggle !== 'function') return;
          props.onToggle(row.id, checked);
        }

        var rows = [];
        var entries = Array.isArray(props.rows) ? props.rows : [];
        for (var i = 0; i < entries.length; i++) {
          (function (row) {
            // In 'all' mode the stored value is not an explicit list, so every
            // usable row renders checked (spec H); unchecking one starts the
            // explicit list from the parent's toggle mapping.
            var checked = props.allMode === true ? row.usable === true : row.checked === true;
            var status = row.status === undefined || row.status === null ? null : row.status;
            var badge;
            if (status === 'write') badge = props.writeBadge;
            else if (row.confirmed === true) badge = props.confirmedBadge;
            else if (status === 'read-only') badge = props.readOnlyBadge;
            else badge = props.unknownBadge;
            // Only 'unknown' services can be unlocked by an explicit policy and
            // only policy-confirmed ones can be revoked; 'write' has no path.
            var action = null;
            if (typeof props.onSetPolicy === 'function') {
              if (status === 'unknown') {
                action = jsx.jsx('button', {
                  type: 'button',
                  className: CSS_PREFIX + '-svcaction',
                  title: props.policyWarning,
                  onClick: function () { props.onSetPolicy(row.id, 'read-only'); },
                  children: props.confirmPolicy,
                }, 'action');
              } else if (row.confirmed === true) {
                action = jsx.jsx('button', {
                  type: 'button',
                  className: CSS_PREFIX + '-svcaction',
                  onClick: function () { props.onSetPolicy(row.id, 'auto'); },
                  children: props.revokePolicy,
                }, 'action');
              }
            }
            // 工具级例外 (spec Q5): usable services expand to their per-tool
            // three-state buttons. The cycle is default → allow → deny →
            // clear; the default state carries the reason it is the default.
            var toolRows = row.usable === true && Array.isArray(row.toolRows) ? row.toolRows : [];
            var toolButtons = [];
            for (var ti = 0; ti < toolRows.length; ti++) {
              (function (tool) {
                var verdict = tool.exception;
                var stateWord = verdict === 'allow' ? props.toolStateAllow
                  : verdict === 'deny' ? props.toolStateDeny
                    : props.toolStateDefault;
                var reasonWord = verdict !== 'allow' && verdict !== 'deny'
                  && tool.defaultReason !== null
                  && props.toolReasons
                  && props.toolReasons[tool.defaultReason]
                  ? props.toolReasons[tool.defaultReason]
                  : null;
                var next = verdict === 'allow' ? 'deny' : verdict === 'deny' ? null : 'allow';
                var kids = [jsx.jsx('span', { className: CSS_PREFIX + '-toolname', children: tool.name }, 'name')];
                kids.push(jsx.jsx('span', { className: CSS_PREFIX + '-toolstate', children: stateWord }, 'state'));
                if (reasonWord !== null) {
                  kids.push(jsx.jsx('span', { className: CSS_PREFIX + '-toolreason', children: reasonWord }, 'reason'));
                }
                toolButtons.push(jsx.jsx('button', {
                  type: 'button',
                  className: CSS_PREFIX + '-toolrow',
                  'aria-label': tool.name + ' · ' + stateWord,
                  onClick: typeof props.onSetToolException === 'function'
                    ? function () { props.onSetToolException(tool.name, next); }
                    : undefined,
                  children: kids,
                }, 'tool-' + tool.name));
              })(toolRows[ti]);
            }
            var expandLabel = row.id + ' · ' + props.toolExceptionsExpand;
            var expander = toolRows.length > 0
              ? jsx.jsx('button', {
                  type: 'button',
                  className: CSS_PREFIX + '-svcexpander',
                  'aria-label': expandLabel,
                  'aria-expanded': expandedId === row.id ? 'true' : 'false',
                  onClick: function () { setExpandedId(expandedId === row.id ? null : row.id); },
                  children: props.toolExceptionsExpand,
                }, 'expander')
              : null;
            var toolRegion = expandedId === row.id && toolRows.length > 0
              ? jsx.jsx('div', {
                  role: 'region',
                  'aria-label': expandLabel,
                  className: CSS_PREFIX + '-toolregion',
                  children: toolButtons,
                }, 'region')
              : null;
            rows.push(jsx.jsxs('div', {
              className: CSS_PREFIX + '-svc'
                + (row.usable ? '' : ' is-muted')
                + (status === 'unknown' ? ' is-unknown' : ''),
              children: [
                jsx.jsxs('label', {
                  className: CSS_PREFIX + '-svclabel',
                  children: [
                    jsx.jsx('input', {
                      type: 'checkbox',
                      checked: checked,
                      disabled: row.usable !== true,
                      onChange: row.usable === true
                        ? function (event) { toggleRow(row, event.target.checked); }
                        : undefined,
                    }, 'box'),
                    jsx.jsx('span', { className: CSS_PREFIX + '-svcname', children: row.id }, 'name'),
                  ],
                }, 'label'),
                jsx.jsx('span', { className: CSS_PREFIX + '-svcbadge is-' + (status === null ? 'unknown' : status), children: badge }, 'badge'),
                action,
                expander,
                toolRegion,
              ],
            }, 'svc-' + row.id));
          })(entries[i]);
        }

        return jsx.jsxs('div', { className: CSS_PREFIX + '-menu', children: [
          jsx.jsxs('button', {
            ref: triggerRef,
            type: 'button',
            className: CSS_PREFIX + '-trigger',
            disabled: props.disabled === true,
            'aria-label': props.label,
            'aria-haspopup': 'true',
            'aria-expanded': open ? 'true' : 'false',
            onClick: function () { if (props.disabled !== true) setOpen(!open); },
            children: [
              jsx.jsx('span', { className: CSS_PREFIX + '-triggervalue', children: props.currentLabel }, 'value'),
              jsx.jsx('span', {
                className: CSS_PREFIX + '-triggerarrow' + (open ? ' is-open' : ''),
                'aria-hidden': 'true',
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M6 9l6 6 6-6' }, 'path') }, 'chevron'),
              }, 'arrow'),
            ],
          }, 'trigger'),
          open
            ? jsx.jsx('div', {
                ref: listRef,
                role: 'group',
                className: CSS_PREFIX + '-menupop',
                tabIndex: -1,
                'aria-label': props.menuLabel,
                onKeyDown: function (event) {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setOpen(false);
                    if (triggerRef.current !== null) triggerRef.current.focus();
                  }
                },
                children: rows.length > 0
                  ? rows
                  : [jsx.jsx('p', { className: CSS_PREFIX + '-menustatus', children: props.emptyText }, 'status')],
              }, 'popup')
            : null,
        ] }, 'dropdown');
      }

      /** The scheme dropdown (ticket 03): flat option entries over the scheme list. */
      function SchemeDropdown(props) {
        var entries = [];
        for (var i = 0; i < props.schemes.length; i++) {
          var scheme = props.schemes[i];
          entries.push({ kind: 'option', key: scheme.id, value: scheme.id, label: scheme.label, tag: null });
        }
        return jsx.jsx(Dropdown, {
          entries: entries,
          currentKey: props.currentId,
          currentLabel: props.currentLabel,
          label: props.label,
          menuLabel: props.menuLabel,
          idPrefix: NS + '-scheme-option-',
          onPick: function (id) { props.onSelect(id); },
        }, 'dropdown');
      }

      /**
       * Name input popover (新建 / 重命名 share it). `evaluate(name)` returns
       * { ok: true, name } or { ok: false, hint }; the caller owns validation
       * and hint copy so this component never touches the dictionaries.
       * Invalid input shows the hint inline and performs no write.
       */
      function NamePopover(props) {
        var inputRef = react.useRef(null);
        var panelRef = react.useRef(null);
        var errorState = react.useState('');
        var error = errorState[0];
        var setError = errorState[1];

        react.useEffect(function () {
          if (inputRef.current !== null) inputRef.current.focus();
          var onOutside = function (event) {
            if (panelRef.current !== null && panelRef.current.contains(event.target)) return;
            props.onCancel();
          };
          document.addEventListener('mousedown', onOutside, true);
          return function () { document.removeEventListener('mousedown', onOutside, true); };
        }, []);

        function confirm() {
          var value = inputRef.current === null ? '' : inputRef.current.value;
          var verdict = props.evaluate(value);
          if (verdict.ok) {
            props.onConfirm(verdict.name);
          } else {
            setError(verdict.hint);
            if (inputRef.current !== null) inputRef.current.focus();
          }
        }

        var nodes = [
          jsx.jsx('p', { className: CSS_PREFIX + '-dialogtitle', children: props.title }, 'title'),
          jsx.jsx('input', {
            ref: inputRef,
            type: 'text',
            className: CSS_PREFIX + '-field',
            placeholder: props.placeholder,
            defaultValue: props.initialName || '',
            // onInput (not onChange): for text fields they are equivalent —
            // and the DOM `input` event fires immediately on keystrokes in
            // every environment, including the simulated-DOM test realm.
            onInput: function () { if (error !== '') setError(''); },
            onKeyDown: function (event) {
              // Enter confirms (symmetric with the dropdown's Enter select).
              if (event.key === 'Enter') {
                event.preventDefault();
                confirm();
              }
            },
          }, 'input'),
        ];
        if (error !== '') {
          nodes.push(jsx.jsx('p', { className: CSS_PREFIX + '-hint', role: 'alert', children: error }, 'hint'));
        }
        nodes.push(jsx.jsxs('div', { className: CSS_PREFIX + '-dialogactions', children: [
          jsx.jsx('button', {
            type: 'button',
            className: CSS_PREFIX + '-btn',
            onClick: props.onCancel,
            children: props.cancelLabel,
          }, 'cancel'),
          jsx.jsx('button', {
            type: 'button',
            className: CSS_PREFIX + '-btn ' + CSS_PREFIX + '-btnprimary',
            onClick: confirm,
            children: props.confirmLabel,
          }, 'confirm'),
        ] }, 'actions'));

        return jsx.jsx('div', {
          ref: panelRef,
          role: 'dialog',
          'aria-modal': 'true',
          className: CSS_PREFIX + '-dialog',
          onKeyDown: function (event) {
            if (event.key === 'Escape') props.onCancel();
          },
          children: nodes,
        }, 'dialog');
      }

      /** Delete confirmation popover (spec B: 删除需要先确认). */
      function ConfirmPopover(props) {
        var panelRef = react.useRef(null);
        var confirmRef = react.useRef(null);

        react.useEffect(function () {
          if (confirmRef.current !== null) confirmRef.current.focus();
          var onOutside = function (event) {
            if (panelRef.current !== null && panelRef.current.contains(event.target)) return;
            props.onCancel();
          };
          document.addEventListener('mousedown', onOutside, true);
          return function () { document.removeEventListener('mousedown', onOutside, true); };
        }, []);

        return jsx.jsxs('div', {
          ref: panelRef,
          role: 'dialog',
          'aria-modal': 'true',
          className: CSS_PREFIX + '-dialog',
          onKeyDown: function (event) {
            if (event.key === 'Escape') props.onCancel();
          },
          children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-dialogtitle', children: props.title }, 'title'),
            jsx.jsx('p', { className: CSS_PREFIX + '-dialogmessage', children: props.message }, 'message'),
            jsx.jsxs('div', { className: CSS_PREFIX + '-dialogactions', children: [
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-btn',
                onClick: props.onCancel,
                children: props.cancelLabel,
              }, 'cancel'),
              jsx.jsx('button', {
                ref: confirmRef,
                type: 'button',
                className: CSS_PREFIX + '-btn ' + CSS_PREFIX + '-btndanger',
                onClick: props.onConfirm,
                children: props.confirmLabel,
              }, 'confirm'),
            ] }, 'actions'),
          ],
        }, 'dialog');
      }

      /**
       * The settings section component. Owner props: { close } (unused in ticket
       * 02); face props: { t, usePage, actions: { toggleMaster, toggleSpecialist,
       * selectScheme, createScheme, renameScheme, deleteScheme } }.
       */
      // Paints any render error inside the section as visible text so a blank
      // panel is never silent; diagnostic scaffolding for acceptance (ticket 09).
      class DelegationBoundary extends react.Component {
        constructor(props) {
          super(props);
          this.state = { error: null };
        }
        static getDerivedStateFromError(error) {
          return { error: error };
        }
        componentDidCatch(error, info) {
          try { console.error('[dsh-opencode-slim] section render error', error, info); } catch (_) {}
        }
        render() {
          if (this.state.error !== null) {
            var message = String((this.state.error && this.state.error.message) || this.state.error);
            return jsx.jsxs('div', { className: CSS_PREFIX + '-settings', children: [
              jsx.jsx('h3', { className: CSS_PREFIX + '-title', children: '智能体团队' }, 'title'),
              jsx.jsx('p', { className: CSS_PREFIX + '-intro', children: '渲染出错（诊断信息）：' }, 'diag-lead'),
              jsx.jsx('pre', { className: CSS_PREFIX + '-error', children: message }, 'diag'),
            ] }, 'boundary');
          }
          return this.props.children;
        }
      }

      // Main-session fallback chain (ADR 0013, ticket 03): the top-level
      // ordered route panel under the specialist cards. Same controls as the
      // specialist fallback chains (model + effort dropdown per row, × remove,
      // cap note) but no group lock — the chain has no 跟随主会话 state, so
      // the master switch is the only thing that greys it, and every entry is
      // a concrete route (its dropdown list drops the follow-main option).
      function MainChainPanel(props) {
        var t = props.t;
        var mainChain = props.mainChain;
        if (!mainChain) return null;
        // Ticket 05: a host without the interception contract locks the panel
        // too — the chain would silently never fire, so the honest state is
        // unusable-plus-explained, not editable-plus-dead.
        var locked = props.masterEnabled === false || mainChain.supported === false;
        // Ticket 08: the conversation route rides the same layout as the
        // specialist grid — read-only dropdown triggers (a disabled trigger
        // opens no menu) pinned to the fixed 跟随主会话 label.
        var emptyText = props.catalogStatus === 'error'
          ? (props.catalogErrorReason === 'timeout'
            ? t('catalogErrorTimeout')
            : props.catalogErrorReason === 'face'
              ? t('catalogErrorFace')
              : t('catalogError'))
          : t('catalogLoading');
        var emptyRetry = props.catalogStatus === 'error'
          && typeof props.onRetryCatalog === 'function';
        var rows = [];
        for (var mci = 0; mci < mainChain.entries.length; mci++) {
          // A fresh scope per row: a bare var capture would point every row's
          // handlers at the last entry of the loop.
          (function (entry) {
            var entryNo = entry.index + 1;
            rows.push(jsx.jsxs('div', { className: CSS_PREFIX + '-fbentry', children: [
              jsx.jsx('span', { className: CSS_PREFIX + '-fbno', children: String(entryNo) }, 'no'),
              jsx.jsx(Dropdown, {
                entries: entry.modelEntries !== null && entry.modelEntries !== undefined ? entry.modelEntries : [],
                currentKey: entry.modelKey,
                currentLabel: entry.modelLabel,
                label: t('fallbackModelColumn'),
                menuLabel: t('mainChainCaption') + ' · ' + t('fallbackModelColumn') + ' ' + entryNo,
                idPrefix: NS + '-mainfb-model-option-' + entryNo + '-',
                emptyText: emptyText,
                emptyRetry: emptyRetry,
                retryLabel: t('catalogRetry'),
                onRetry: emptyRetry ? props.onRetryCatalog : undefined,
                disabled: locked,
                bad: false,
                onPick: typeof props.onSelectModel === 'function'
                  ? function (value) { props.onSelectModel(entry.index, value); }
                  : undefined,
              }, 'model'),
              jsx.jsx(Dropdown, {
                entries: entry.effortEntries !== null && entry.effortEntries !== undefined ? entry.effortEntries : [],
                currentKey: entry.effortKey,
                currentLabel: entry.effortLabel,
                label: t('fallbackEffortColumn'),
                menuLabel: t('mainChainCaption') + ' · ' + t('fallbackEffortColumn') + ' ' + entryNo,
                idPrefix: NS + '-mainfb-effort-option-' + entryNo + '-',
                emptyText: emptyText,
                emptyRetry: emptyRetry,
                retryLabel: t('catalogRetry'),
                onRetry: emptyRetry ? props.onRetryCatalog : undefined,
                disabled: locked || entry.effortLocked === true,
                bad: false,
                onPick: typeof props.onSelectEffort === 'function'
                  ? function (value) { props.onSelectEffort(entry.index, value); }
                  : undefined,
              }, 'effort'),
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-fbremove',
                disabled: locked,
                'aria-label': t('mainChainCaption') + ' · ' + t('fallbackRemove') + ' ' + entryNo,
                onClick: typeof props.onRemove === 'function'
                  ? function () { props.onRemove(entry.index); }
                  : undefined,
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true',
                  children: jsx.jsx('path', { d: 'M6 6l12 12M18 6L6 18' }, 'x') }, 'x'),
              }, 'remove'),
            ] }, 'mainfb-' + entryNo));
          })(mainChain.entries[mci]);
        }
        var notes = [];
        if (mainChain.full === true) notes.push(t('fallbackCapNote'));
        if (mainChain.supported === false) notes.push(t('mainChainUnsupportedNote'));
        if (locked === true) notes.push(t('mainChainLockedNote'));
        // The guide sentence doubles as the empty state: an empty list IS the
        // plain current behavior, so the same line explains both. 2026-12-27
        // (ticket 07): the panel renders as a full -card like the specialist
        // rows — header row (name + guide-as-duty, native tooltip) over the
        // route rows; the -mainchain class keeps test queries unambiguous.
        return jsx.jsxs('div', {
          className: CSS_PREFIX + '-card ' + CSS_PREFIX + '-mainchain' + (locked ? ' is-locked' : ''),
          children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-arow', children: [
            // Live request 2026-12-27: the main agent carries its code like
            // the specialist rows do (侦察 explorer → 主智能体 orchestrator).
            jsx.jsxs('span', { className: CSS_PREFIX + '-aname', children: [
              t('mainAgentName'),
              ' ',
              jsx.jsx('span', { className: CSS_PREFIX + '-acode', children: 'orchestrator' }, 'code'),
            ] }, 'name'),
            // Live request 2026-12-27: the long guide rides a ? popover like
            // the specialists-first row instead of crowding the title.
            jsx.jsx(HelpPopover, { label: t('mainChainHelpLabel'), text: t('mainChainGuide') }, 'duty'),
          ] }, 'arow'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-agrid is-two', children: [
            jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
              jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('modelColumn') }, 'cap'),
              jsx.jsx(Dropdown, {
                entries: [],
                currentKey: null,
                currentLabel: t('followMain'),
                label: t('mainChainCaption') + ' · ' + t('modelColumn'),
                menuLabel: t('mainChainCaption') + ' · ' + t('modelColumn'),
                idPrefix: NS + '-mainconv-model-',
                disabled: true,
                bad: false,
              }, 'dropdown'),
            ] }, 'conv-model'),
            jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
              jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('effortColumn') }, 'cap'),
              jsx.jsx(Dropdown, {
                entries: [],
                currentKey: null,
                currentLabel: t('followMain'),
                label: t('mainChainCaption') + ' · ' + t('effortColumn'),
                menuLabel: t('mainChainCaption') + ' · ' + t('effortColumn'),
                idPrefix: NS + '-mainconv-effort-',
                disabled: true,
                bad: false,
              }, 'dropdown'),
            ] }, 'conv-effort'),
          ] }, 'conv-grid'),
          jsx.jsx('div', { className: CSS_PREFIX + '-fbnotes', children:
            jsx.jsx('p', { className: CSS_PREFIX + '-fbnote', children: t('mainChainConversationHint') }, 'conv-hint'),
          }, 'conv-notes'),
          // Live request 2026-12-27: the chain block sits in the same grey
          // -fbpanel shell the specialist cards use — the conversation cells
          // above it stay on the bare card, the grey frame starts at the
          // 备选模型链 caption.
          jsx.jsxs('div', { className: CSS_PREFIX + '-fbpanel' + (locked ? ' is-locked' : ''), children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('fallbackChainColumn') }, 'chain-cap'),
            rows.length > 0
              ? jsx.jsx('div', { className: CSS_PREFIX + '-fbrows', children: rows }, 'rows')
              : null,
            notes.length > 0
              ? jsx.jsx('div', { className: CSS_PREFIX + '-fbnotes', children: notes.map(function (note, ni) {
                  return jsx.jsx('p', { className: CSS_PREFIX + '-fbnote', children: note }, 'n' + ni);
                }) }, 'notes')
              : null,
            jsx.jsx('button', {
              type: 'button',
              className: CSS_PREFIX + '-fbadd',
              disabled: locked || mainChain.full === true,
              'aria-label': t('fallbackAdd'),
              onClick: typeof props.onAdd === 'function' ? props.onAdd : undefined,
              children: t('fallbackAdd'),
            }, 'add'),
          ] }, 'fbpanel'),
        ] }, 'mainfb');
      }

      function DelegationSection(props) {
        var t = props.t;
        var usePageMissing = typeof props.usePage !== 'function';
        // The renderer's converted hook is usePage(selector): it applies the
        // selector to the snapshot, so pass an identity projection of the whole
        // page object (snapshots are stable references between updates).
        var page = usePageMissing
          ? { status: 'unavailable' }
          : props.usePage(function (snapshot) { return snapshot; });
        // Open scheme popover, if any: { kind: null | 'create' | 'rename' |
        // 'delete', nonce, schemeId?, initialName? }. The nonce keys the popover
        // component so every open remounts it fresh (focus reset included).
        var popoverState = react.useState({ kind: null, nonce: 0 });
        var popover = popoverState[0];
        var setPopover = popoverState[1];
        var popoverNonce = react.useRef(0);
        var children = [];

        function openSchemePopover(kind, extra) {
          popoverNonce.current += 1;
          var next = { kind: kind, nonce: popoverNonce.current };
          if (extra) {
            if (extra.schemeId !== undefined) next.schemeId = extra.schemeId;
            if (extra.initialName !== undefined) next.initialName = extra.initialName;
          }
          setPopover(next);
        }

        function closeSchemePopover() {
          setPopover({ kind: null, nonce: 0 });
        }

        if (page.status !== 'ready') {
          children.push(jsx.jsx('h3', { className: CSS_PREFIX + '-title', children: t('title') }, 'title'));
          if (usePageMissing) {
            children.push(jsx.jsx('p', {
              className: CSS_PREFIX + '-error',
              children: 'usePage 缺失：hooks face 未被渲染器转换（诊断）',
            }, 'diag-usepage'));
          }
          children.push(jsx.jsx('p', {
            className: CSS_PREFIX + '-intro',
            children: page.status === 'unavailable' ? t('unavailable') : t('loading'),
          }, 'status'));
          return jsx.jsxs('div', { className: CSS_PREFIX + '-settings', children: children }, 'root');
        }

        if (page.reloadNotice === true) {
          children.push(jsx.jsx('p', {
            className: CSS_PREFIX + '-notice',
            role: 'status',
            'aria-live': 'polite',
            children: t('reloaded'),
          }, 'notice'));
        }

        // Failed own write (ADR 0003): the row rolled back; say so instead
        // of the old silent swallow. Cleared by the next own write.
        if (page.writeFailedNotice === true) {
          children.push(jsx.jsx('p', {
            className: CSS_PREFIX + '-notice',
            role: 'alert',
            'aria-live': 'assertive',
            children: t('writeFailed'),
          }, 'notice-failed'));
        }

        children.push(jsx.jsx('h3', { className: CSS_PREFIX + '-title', children: t('title') }, 'title'));
        children.push(jsx.jsx('p', { className: CSS_PREFIX + '-intro', children: t('intro') }, 'intro'));

        // Scheme row (ticket 03): dropdown on the left, 新建/重命名/删除 on the
        // right. 重命名/删除 are disabled on the protected factory scheme
        // (spec B); 新建 stays enabled.
        function evaluateSchemeName(value) {
          var verdict = validateSchemeName(value, page.schemes, popover.kind === 'rename' ? popover.schemeId : undefined);
          if (verdict.ok) return verdict;
          if (verdict.reason === 'long') return { ok: false, hint: t('schemeNameHintLong') };
          if (verdict.reason === 'duplicate') return { ok: false, hint: t('schemeNameHintDuplicate') };
          return { ok: false, hint: t('schemeNameHintEmpty') };
        }

        var popoverNode = null;
        if (popover.kind === 'create') {
          popoverNode = jsx.jsx(NamePopover, {
            title: t('schemeCreateTitle'),
            placeholder: t('schemeNamePlaceholder'),
            confirmLabel: t('schemeConfirm'),
            cancelLabel: t('schemeCancel'),
            evaluate: evaluateSchemeName,
            onConfirm: function (name) {
              closeSchemePopover();
              props.actions.createScheme(name);
            },
            onCancel: closeSchemePopover,
          }, 'popover-create-' + popover.nonce);
        } else if (popover.kind === 'rename') {
          popoverNode = jsx.jsx(NamePopover, {
            initialName: popover.initialName,
            title: t('schemeRenameTitle'),
            placeholder: t('schemeNamePlaceholder'),
            confirmLabel: t('schemeConfirm'),
            cancelLabel: t('schemeCancel'),
            evaluate: evaluateSchemeName,
            onConfirm: function (name) {
              var schemeId = popover.schemeId;
              closeSchemePopover();
              props.actions.renameScheme(schemeId, name);
            },
            onCancel: closeSchemePopover,
          }, 'popover-rename-' + popover.nonce);
        } else if (popover.kind === 'delete') {
          popoverNode = jsx.jsx(ConfirmPopover, {
            title: t('schemeDeleteTitle', { name: page.schemeName }),
            message: t('schemeDeleteMessage', { name: page.schemeName }),
            confirmLabel: t('schemeDeleteConfirm'),
            cancelLabel: t('schemeCancel'),
            onConfirm: function () {
              var schemeId = popover.schemeId;
              closeSchemePopover();
              props.actions.deleteScheme(schemeId);
            },
            onCancel: closeSchemePopover,
          }, 'popover-delete-' + popover.nonce);
        }

        // Ticket 21: the page-level settings (scheme / master / specialists-
        // first) share one page card with divider rows; the scheme popover
        // anchors to its own row's action cluster. 重命名/删除 stay disabled
        // on the protected factory scheme (spec B); 新建 stays enabled.
        children.push(jsx.jsxs('div', { className: CSS_PREFIX + '-pagecard', children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-prow', children: [
            jsx.jsxs('div', { className: CSS_PREFIX + '-pinfo', children: [
              jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('schemeLabel') }, 'label'),
              jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('schemeDescription') }, 'desc'),
            ] }, 'info'),
            jsx.jsxs('div', { className: CSS_PREFIX + '-pacts', children: [
              jsx.jsx(SchemeDropdown, {
                schemes: page.schemes,
                currentId: page.schemeId,
                currentLabel: page.schemeName,
                label: t('schemeLabel'),
                menuLabel: t('schemeMenuTrigger'),
                onSelect: function (id) { props.actions.selectScheme(id); },
              }, 'dropdown'),
              // Ticket 27: the protected factory scheme explains why 重命名/
              // 删除 are greyed with a 默认 chip right after the dropdown —
              // the same readonly-chip class and the same schemeNameDefault
              // key the dropdown's factory label renders. No new dictionary
              // keys; non-factory schemes render no badge.
              page.schemeIsFactory
                ? jsx.jsx('span', { className: CSS_PREFIX + '-chip', children: t('schemeNameDefault') }, 'factory-badge')
                : null,
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-ib',
                'aria-label': t('schemeNew'),
                title: t('schemeNew'),
                onClick: function () { openSchemePopover('create'); },
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M12 5v14M5 12h14' }, 'path') }, 'icon'),
              }, 'new'),
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-ib',
                disabled: page.schemeIsFactory,
                'aria-label': t('schemeRename'),
                title: t('schemeRename'),
                onClick: function () { openSchemePopover('rename', { schemeId: page.schemeId, initialName: page.schemeRawName }); },
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4' }, 'path') }, 'icon'),
              }, 'rename'),
              jsx.jsx('button', {
                type: 'button',
                className: CSS_PREFIX + '-ib',
                disabled: page.schemeIsFactory,
                'aria-label': t('schemeDelete'),
                title: t('schemeDelete'),
                onClick: function () { openSchemePopover('delete', { schemeId: page.schemeId }); },
                children: jsx.jsx('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13' }, 'path') }, 'icon'),
              }, 'delete'),
              popoverNode,
            ] }, 'acts'),
          ] }, 'scheme'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-prow', children: [
            jsx.jsxs('div', { className: CSS_PREFIX + '-pinfo', children: [
              jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('masterLabel') }, 'label'),
              jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('masterDescription') }, 'desc'),
            ] }, 'info'),
            jsx.jsx('div', { className: CSS_PREFIX + '-pacts', children: [
              jsx.jsx(Switch, {
                checked: page.masterEnabled,
                label: t('masterLabel'),
                onToggle: props.actions.toggleMaster,
              }, 'switch'),
            ] }, 'acts'),
          ] }, 'master'),
          // 专家委派优先: the second switch sits right under the master. It is
          // ignored (and greyed) while delegation is off — the effective state
          // is `masterEnabled && specialistsFirst`.
          jsx.jsxs('div', { className: CSS_PREFIX + '-prow' + (page.masterEnabled === false ? ' ' + CSS_PREFIX + '-muted' : ''), children: [
            jsx.jsxs('div', { className: CSS_PREFIX + '-pinfo', children: [
              jsx.jsxs('p', { className: CSS_PREFIX + '-rowtitle', children: [
                t('specialistsFirstLabel'),
                // The help trigger rides the title row (design: 「…优先 ?」).
                jsx.jsx(HelpPopover, { label: t('specialistsFirstHelpLabel'), text: t('specialistsFirstHelp') }, 'help'),
              ] }, 'label'),
              jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('specialistsFirstDescription') }, 'desc'),
            ] }, 'info'),
            jsx.jsx('div', { className: CSS_PREFIX + '-pacts', children: [
              jsx.jsx(Switch, {
                checked: page.specialistsFirst,
                label: t('specialistsFirstLabel'),
                disabled: page.masterEnabled === false,
                onToggle: props.actions.toggleSpecialistsFirst,
              }, 'switch'),
            ] }, 'acts'),
          ] }, 'specialistsfirst'),
          // 子智能体调用策略 (ADR 0005, spec H row 4): three-tier dropdown that
          // picks the routing section's propensity paragraph. Greyed out while
          // delegation is off — the tier only matters when the team runs.
          (function () {
            // Labels derive from the tier id via the dict-key convention
            // ('strategy' + Capitalized id) inside the DELEGATION_STRATEGIES
            // loop itself, so a tier added to the mirror list cannot be
            // missed by a separately hardcoded label map.
            var labels = {};
            var entries = [];
            for (var si = 0; si < DELEGATION_STRATEGIES.length; si++) {
              var sid = DELEGATION_STRATEGIES[si];
              var label = t('strategy' + sid.charAt(0).toUpperCase() + sid.slice(1));
              labels[sid] = label;
              entries.push({ kind: 'option', key: sid, value: sid, label: label, tag: null });
            }
            return jsx.jsxs('div', { className: CSS_PREFIX + '-prow' + (page.masterEnabled === false ? ' ' + CSS_PREFIX + '-muted' : ''), children: [
              jsx.jsxs('div', { className: CSS_PREFIX + '-pinfo', children: [
                jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('strategyLabel') }, 'label'),
                jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('strategyDescription') }, 'desc'),
              ] }, 'info'),
              jsx.jsx('div', { className: CSS_PREFIX + '-pacts', children: [
                jsx.jsx(Dropdown, {
                  entries: entries,
                  currentKey: page.delegationStrategy,
                  currentLabel: labels[page.delegationStrategy] || page.delegationStrategy,
                  label: t('strategyLabel'),
                  menuLabel: t('strategyMenuTrigger'),
                  idPrefix: NS + '-strategy-option-',
                  disabled: page.masterEnabled === false,
                  onPick: function (id) { if (id !== page.delegationStrategy) props.actions.selectDelegationStrategy(id); },
                }, 'dropdown'),
              ] }, 'acts'),
            ] }, 'strategy');
          })(),
          // Ticket 04 (upstream-parity): the one-shot self-check. A plain row
          // (no toggle) whose result block prints the two faces and one line
          // per specialist; the latest result stays on screen until the next
          // run. Read-only — it never writes configuration.
          jsx.jsxs('div', { className: CSS_PREFIX + '-prow', children: [
            jsx.jsxs('div', { className: CSS_PREFIX + '-pinfo', children: [
              jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('doctorLabel') }, 'label'),
              jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('doctorDescription') }, 'desc'),
            ] }, 'info'),
            jsx.jsx('div', { className: CSS_PREFIX + '-pacts', children: [
              (function () {
                var d = page.doctor || { phase: 'idle' };
                var btnLabel = d.phase === 'running' ? t('doctorRunning')
                  : (d.phase === 'idle' ? t('doctorRun') : t('doctorRerun'));
                var btnChildren = [btnLabel];
                if (d.phase === 'running') {
                  // Ticket 28: the 运行中… label gains a decorative three-dot
                  // pulse (aria-hidden — the accessible name stays the label).
                  btnChildren.push(jsx.jsxs('span', { className: CSS_PREFIX + '-dotrun', 'aria-hidden': 'true', children: [
                    jsx.jsx('i', {}, 'd1'),
                    jsx.jsx('i', {}, 'd2'),
                    jsx.jsx('i', {}, 'd3'),
                  ] }, 'dots'));
                }
                return jsx.jsxs('button', {
                  type: 'button',
                  className: CSS_PREFIX + '-btn',
                  'aria-label': btnLabel,
                  disabled: d.phase === 'running',
                  onClick: function () { props.actions.runDoctor(); },
                  children: btnChildren,
                }, 'doctorbtn');
              })(),
            ] }, 'acts'),
          ] }, 'doctor'),
          (function () {
            // The result block. Idle → an empty (hidden) container so the
            // live region exists before the first run; the verdicts join the
            // host result with the stored chains, so an unconfigured slot
            // reads as 跟随主会话 rather than a bare ok.
            var lines = [];
            var d = page.doctor;
            if (d && d.phase === 'error') {
              lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                jsx.jsx('span', { className: CSS_PREFIX + '-dot is-bad', 'aria-hidden': 'true' }, 'dot'),
                jsx.jsx('span', { children: d.reason === 'face' ? t('doctorFaceError') : t('doctorRpcError', { message: d.message || '' }) }, 'text'),
              ] }, 'err'));
            } else if (d && d.phase === 'done') {
              var result = d.result || {};
              var agents = page.agents || [];
              // Faces first — a broken channel explains everything below it.
              lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                jsx.jsx('span', { className: CSS_PREFIX + '-dot' + (result.spawnProvider === true ? '' : ' is-bad'), 'aria-hidden': 'true' }, 'dot'),
                jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorFaceSpawn') }, 'name'),
                jsx.jsx('span', { className: CSS_PREFIX + '-docstate' + (result.spawnProvider === true ? ' is-ok' : ' is-bad'), children: result.spawnProvider === true ? t('doctorOk') : t('doctorBad') }, 'state'),
              ] }, 'face-spawn'));
              if (result.spawnProvider !== true) {
                lines.push(jsx.jsx('p', { className: CSS_PREFIX + '-doctorhint', children: t('doctorHintSpawn') }, 'hint-spawn'));
              }
              lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                jsx.jsx('span', { className: CSS_PREFIX + '-dot' + (result.llmService === true ? '' : ' is-bad'), 'aria-hidden': 'true' }, 'dot'),
                jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorFaceLlm') }, 'name'),
                jsx.jsx('span', { className: CSS_PREFIX + '-docstate' + (result.llmService === true ? ' is-ok' : ' is-bad'), children: result.llmService === true ? t('doctorOk') : t('doctorBad') }, 'state'),
              ] }, 'face-llm'));
              if (result.llmService !== true) {
                lines.push(jsx.jsx('p', { className: CSS_PREFIX + '-doctorhint', children: t('doctorHintLlm') }, 'hint-llm'));
              }
              // Issue-25 capture probes: show which layer lost the services
              // when a face reports 不可用. One muted line, plain reads only.
              if (result.capture || result.wire || result.rootLive || result.fiber) {
                var probeBits = [];
                if (result.capture) {
                  probeBits.push('face@' + (result.capture.at || '?') + ' subagents=' + (result.capture.subagents || '?') + ' llm=' + (result.capture.llm || '?'));
                }
                if (result.wire) {
                  probeBits.push('wire@' + (result.wire.at || '?') + ' live=' + (result.wire.liveAtCapture || '?') + '→' + (result.wire.liveNow || '?') + ' surfaces=' + (result.wire.parentSurfaces || 0));
                }
                if (result.rootLive) {
                  probeBits.push('root: subagents=' + (result.rootLive.subagents || '?') + ' llm=' + (result.rootLive.llm || '?'));
                }
                if (result.fiber) {
                  probeBits.push('fiber: child=' + (result.fiber.childState || '?') + ' plugin=' + (result.fiber.pluginState || '?') + ' inject=[' + (result.fiber.pluginInject || '') + ']');
                }
                if (probeBits.length > 0) {
                  // Issue-25 follow-up: the raw probe string is debugging
                  // plumbing, not a verdict — collapse it under a native
                  // <details> so the panel defaults to the dots-only read
                  // and expands on demand without any component state.
                  lines.push(jsx.jsxs('details', { className: CSS_PREFIX + '-doctorprobe', children: [
                    jsx.jsxs('summary', { className: CSS_PREFIX + '-doctorprobesummary', children: [
                      jsx.jsx('span', { children: t('doctorProbeLabel') }, 'label'),
                      jsx.jsx('span', { className: CSS_PREFIX + '-probechevron', 'aria-hidden': 'true', children: jsx.jsx('svg', { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'none', 'aria-hidden': 'true', children: jsx.jsx('path', { d: 'M6 9l6 6 6-6' }, 'path') }, 'chevron') }, 'arrow'),
                    ] }, 'summary'),
                    jsx.jsx('p', { className: CSS_PREFIX + '-doctorhint', children: probeBits.join(' · ') }, 'probe'),
                  ] }, 'probe'));
                }
              }
              var mcpFailures = typeof result.mcpFailures === 'number' ? result.mcpFailures : 0;
              lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                jsx.jsx('span', { className: CSS_PREFIX + '-dot' + (mcpFailures === 0 ? ' is-muted' : ' is-bad'), 'aria-hidden': 'true' }, 'dot'),
                jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorFaceMcp') }, 'name'),
                jsx.jsx('span', { children: t('doctorMcpCount', { n: mcpFailures }) }, 'state'),
              ] }, 'face-mcp'));
              // Ticket 02/04: the main-session fallback chain. Two lines —
              // the availability line grades every configured entry with the
              // same doctorRouteVerdict the specialist chains use (an unset
              // entry is muted, not bad), and the record line stays
              // informational: a reroute records a past failure, not a
              // present one, so its dot never turns red.
              if (result.mainChain) {
                var mcEntries = Array.isArray(result.mainChain.entries) ? result.mainChain.entries : [];
                var mcParts = [];
                var mcOverall = 'ok';
                for (var mci = 0; mci < mcEntries.length; mci++) {
                  var mcEntry = mcEntries[mci];
                  if (mcEntry && mcEntry.unset === true) {
                    mcParts.push({ state: 'muted', text: t('doctorChainUnset') });
                  } else if (mcEntry && mcEntry.ok === true) {
                    mcParts.push({ state: 'ok', text: t('doctorOk') });
                  } else {
                    mcParts.push({ state: 'bad', text: t('doctorBad') + '（' + ((mcEntry && mcEntry.reason) || '') + '）' });
                  }
                }
                for (var mcp = 0; mcp < mcParts.length; mcp++) {
                  if (mcParts[mcp].state === 'bad') mcOverall = 'bad';
                  else if (mcParts[mcp].state === 'muted' && mcOverall === 'ok') mcOverall = 'muted';
                }
                var mcState = '';
                for (var mcs = 0; mcs < mcParts.length; mcs++) {
                  mcState += (mcs > 0 ? ' · ' : '') + mcParts[mcs].text;
                }
                if (mcParts.length === 0) {
                  mcOverall = 'muted';
                  mcState = t('doctorChainEmpty');
                }
                lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                  jsx.jsx('span', { className: CSS_PREFIX + '-dot' + (mcOverall === 'ok' ? '' : mcOverall === 'bad' ? ' is-bad' : ' is-muted'), 'aria-hidden': 'true' }, 'dot'),
                  jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorChainName') }, 'name'),
                  jsx.jsx('span', { children: mcState }, 'state'),
                ] }, 'main-chain'));
                var mcLast = result.mainChain.last;
                var mcRecord;
                if (mcLast && mcLast.to && typeof mcLast.to.provider === 'string' && mcLast.to.provider !== '') {
                  var mcFrom = mcLast.from && mcLast.from.provider ? mcLast.from.provider + '/' + mcLast.from.model : '?';
                  mcRecord = t('doctorChainLast', { from: mcFrom, provider: mcLast.to.provider, model: mcLast.to.model, code: mcLast.code || '' });
                } else {
                  mcRecord = t('doctorChainNone');
                }
                lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                  jsx.jsx('span', { className: CSS_PREFIX + '-dot is-muted', 'aria-hidden': 'true' }, 'dot'),
                  jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorChainRecordName') }, 'name'),
                  jsx.jsx('span', { children: mcRecord }, 'state'),
                ] }, 'main-chain-record'));
              }
              // 工具级例外 staleness (spec Q6): informational line over the
              // stale entries. One muted dot regardless of severity — a stale
              // deny is noise, a stale allow a hint; nothing is auto-cleared.
              var staleTools = Array.isArray(result.toolExceptions) ? result.toolExceptions : [];
              if (staleTools.length > 0) {
                var staleReasons = {
                  'missing-service': t('doctorToolStaleMissingService'),
                  'missing-tool': t('doctorToolStaleMissingTool'),
                  'no-detail': t('doctorToolStaleNoDetail'),
                };
                var staleParts = [];
                for (var sti = 0; sti < staleTools.length; sti++) {
                  var staleItem = staleTools[sti];
                  if (!staleItem || typeof staleItem.name !== 'string') continue;
                  staleParts.push(staleItem.name + ' · ' + (staleReasons[staleItem.kind] || staleItem.kind));
                }
                if (staleParts.length > 0) {
                  lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                    jsx.jsx('span', { className: CSS_PREFIX + '-dot is-muted', 'aria-hidden': 'true' }, 'dot'),
                    jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: t('doctorToolStaleTitle') }, 'name'),
                    jsx.jsx('span', { children: staleParts.join(' · ') }, 'state'),
                  ] }, 'tool-exceptions'));
                }
              }
              var specs = Array.isArray(result.specialists) ? result.specialists : [];
              var byCode = {};
              for (var sp = 0; sp < specs.length; sp++) {
                var se = specs[sp];
                if (se && typeof se.code === 'string') byCode[se.code] = se;
              }
              for (var ai = 0; ai < agents.length; ai++) {
                (function (row) {
                  var entry = byCode[row.agent];
                  if (!entry) return;
                  if (entry.enabled !== true) {
                    lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                      jsx.jsx('span', { className: CSS_PREFIX + '-dot is-muted', 'aria-hidden': 'true' }, 'dot'),
                      jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: row.name }, 'name'),
                      jsx.jsx('span', { children: t('composerRowOff') }, 'state'),
                    ] }, 'spec-' + row.agent));
                    return;
                  }
                  var chain = Array.isArray(row.fallbackChain) ? row.fallbackChain : [];
                  var parts = [];
                  var hints = [];
                  if (entry.primary === null || entry.primary === undefined) {
                    parts.push({ state: 'muted', text: t('doctorPrimaryLabel') + t('doctorJoin') + t('doctorFollowNote') });
                  } else if (entry.primary.ok === true) {
                    parts.push({ state: 'ok', text: t('doctorPrimaryLabel') + t('doctorJoin') + t('doctorOk') });
                  } else {
                    parts.push({ state: 'bad', text: t('doctorPrimaryLabel') + t('doctorJoin') + t('doctorBad') + '（' + (entry.primary.reason || '') + '）' });
                    hints.push('doctorHintModel');
                  }
                  var fbs = Array.isArray(entry.fallbacks) ? entry.fallbacks : [];
                  for (var fi = 0; fi < fbs.length; fi++) {
                    var fb = fbs[fi];
                    var stored = chain[fi];
                    var follow = !stored || stored.modelKey === 'inherit';
                    var no = fi + 1;
                    if (follow) {
                      parts.push({ state: 'muted', text: t('doctorFallbackLabel', { n: no }) + t('doctorJoin') + t('doctorFollowNote') });
                    } else if (fb && fb.ok === true) {
                      parts.push({ state: 'ok', text: t('doctorFallbackLabel', { n: no }) + t('doctorJoin') + t('doctorOk') });
                    } else {
                      parts.push({ state: 'bad', text: t('doctorFallbackLabel', { n: no }) + t('doctorJoin') + t('doctorBad') + '（' + (fb && fb.reason ? fb.reason : '') + '）' });
                      hints.push('doctorHintChain');
                    }
                  }
                  var text = '';
                  var overall = 'ok';
                  for (var pi = 0; pi < parts.length; pi++) {
                    if (parts[pi].state === 'bad') overall = 'bad';
                    else if (parts[pi].state === 'muted' && overall === 'ok') overall = 'muted';
                    text += (pi > 0 ? ' · ' : '') + parts[pi].text;
                  }
                  if (parts.length === 0) {
                    overall = 'muted';
                    text = t('doctorFollowNote');
                  }
                  lines.push(jsx.jsxs('p', { className: CSS_PREFIX + '-doctorline', children: [
                    jsx.jsx('span', { className: CSS_PREFIX + '-dot' + (overall === 'ok' ? '' : overall === 'bad' ? ' is-bad' : ' is-muted'), 'aria-hidden': 'true' }, 'dot'),
                    jsx.jsx('span', { className: CSS_PREFIX + '-doctorname', children: row.name }, 'name'),
                    jsx.jsx('span', { children: text }, 'state'),
                  ] }, 'spec-' + row.agent));
                  for (var hi = 0; hi < hints.length; hi++) {
                    lines.push(jsx.jsx('p', { className: CSS_PREFIX + '-doctorhint', children: t(hints[hi]) }, 'hint-' + row.agent + '-' + hints[hi]));
                  }
                })(agents[ai]);
              }
            }
            return jsx.jsx('div', {
              className: CSS_PREFIX + '-doctor' + (lines.length === 0 ? ' is-empty' : ''),
              role: 'status',
              'aria-live': 'polite',
              'aria-label': t('doctorLabel'),
              children: lines,
            }, 'doctorres');
          })(),
        ] }, 'pagecard'));

        // 2026-12-27 (ticket 07): the main-session chain card leads the card
        // area at the user's request — the main session's own control comes
        // first, ahead of the specialist section (ticket 03 had it last).
        children.push(jsx.jsx(MainChainPanel, {
          mainChain: page.mainChain,
          masterEnabled: page.masterEnabled,
          catalogStatus: page.catalogStatus,
          catalogErrorReason: page.catalogErrorReason,
          onRetryCatalog: typeof props.actions.retryCatalog === 'function' ? props.actions.retryCatalog : undefined,
          t: t,
          onSelectModel: props.actions.selectMainFallbackModel,
          onSelectEffort: props.actions.selectMainFallbackEffort,
          onAdd: props.actions.addMainFallback,
          onRemove: props.actions.removeMainFallback,
        }, 'main-chain'));

        // Ticket 12: generic "how to connect" guidance while nothing is
        // connected. Section-level (above the rows) because it explains the
        // shared 服务下拉 state, and never mentions a specific integrator.
        if (page.externalGuidance === true) {
          children.push(jsx.jsxs('div', { className: CSS_PREFIX + '-svchint', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-svchintguide', children: t('notConnectedGuide') }, 'guide'),
            jsx.jsx('p', { className: CSS_PREFIX + '-svchintnote', children: t('notConnectedHostNote') }, 'note'),
          ] }, 'svchint'));
        }

        // Ticket 21: the specialist cards follow under their own heading.
        children.push(jsx.jsx('p', { className: CSS_PREFIX + '-sechead', children: t('agentsSectionHead') }, 'sechead'));

        for (var i = 0; i < page.agents.length; i++) {
          // A fresh scope per row: a bare var capture would point every row's
          // onToggle at the last agent of the loop.
          (function (agent) {
            children.push(jsx.jsx(AgentRow, {
              agent: agent,
              masterEnabled: page.masterEnabled,
              catalogStatus: page.catalogStatus,
              catalogErrorReason: page.catalogErrorReason,
              onRetryCatalog: typeof props.actions.retryCatalog === 'function' ? props.actions.retryCatalog : undefined,
              t: t,
              onToggle: function (next) { props.actions.toggleSpecialist(agent.agent, next); },
              onSelectModel: function (value) { props.actions.selectModel(agent.agent, value); },
              onSelectEffort: function (value) { props.actions.selectEffort(agent.agent, value); },
              onSelectFallbackModel: function (index, value) { props.actions.selectFallbackModel(agent.agent, index, value); },
              onSelectFallbackEffort: function (index, value) { props.actions.selectFallbackEffort(agent.agent, index, value); },
              onAddFallback: function () { props.actions.addFallback(agent.agent); },
              onRemoveFallback: function (index) { props.actions.removeFallback(agent.agent, index); },
              onToggleExternalTools: function (serviceId, checked) {
                // The toggle→config mapping is a pure derivation (parity
                // mirror): compute the next explicit list from the row's
                // stored value + the live usable list, then write it.
                var value = toggleExternalService(agent.externalValue, serviceId, checked, agent.externalUsable);
                if (value !== null) props.actions.selectExternalTools(agent.agent, value);
              },
              onSetPolicy: function (serviceId, mode) {
                props.actions.setExternalPolicy(serviceId, mode);
              },
              onSetToolException: typeof props.actions.setToolException === 'function'
                ? function (name, verdict) { props.actions.setToolException(name, verdict); }
                : undefined,
            }, 'agent-' + agent.agent));
          })(page.agents[i]);
        }

        // spec H 2026-12-12: the footnote is gone — 跟随主会话 is
        // self-explained by the locked state, the fallback by the red alert,
        // external tools by the button states.

        return jsx.jsxs('div', { className: CSS_PREFIX + '-settings', children: children }, 'root');
      }

      // Pure probe for the harness self-check (mount, query by role + name,
      // click, assert visible text). Not rendered by the plugin itself.
      function Probe() {
        var clickedState = react.useState(false);
        var clicked = clickedState[0];
        var setClicked = clickedState[1];
        return jsx.jsx(
          'button',
          {
            type: 'button',
            onClick: function () {
              setClicked(true);
            },
            children: clicked ? 'probe:clicked' : 'probe:idle',
          },
        );
      }

      // Hand-inlined createTypertRemoteInfo (the typert-protocol package ships
      // no './client' export, so the browser-safe lazy assembly from
      // lib/types/remote-info.js is inlined): $mount reads only `package` and
      // the lazy descriptor list. Module scope so the wire declaration stays
      // test-visible without running apply().
      function createTypertRemoteInfo(spec) {
        var index;
        return {
          get package() { return spec.package; },
          get descriptors() { return resolve().descriptors; },
          get methods() { return resolve().methods; },
        };
        function resolve() {
          if (index !== undefined) return index;
          var descriptors = [];
          for (var endpoint in spec.methods) {
            var definition = spec.methods[endpoint];
            var slash = endpoint.indexOf('/');
            descriptors.push(Object.assign({}, definition, {
              id: spec.package + '#' + endpoint,
              namespace: endpoint.slice(0, slash),
              method: endpoint.slice(slash + 1),
              parameters: definition.parameters.map(function (parameter) {
                return Object.assign({}, parameter, { wire: parameter.wire ?? parameter.name });
              }),
              result: definition.result,
            }));
          }
          return (index = { descriptors: descriptors, methods: Object.create(null) });
        }
      }

      // The client-side wire declaration for the host face (index.js/typert.js):
      // two zero-argument endpoints plus the vision query (ticket 10). The
      // gateway's $mount validates every business parameter against a STRICT
      // codec (requireStrictInputs) — a src-json pass-through is rejected and
      // the whole contribution never mounts. Results may stay src-json (the
      // client only decodes results whose codec carries a `decode`).
      var externalToolsInfo = createTypertRemoteInfo({
        package: 'dsh-opencode-slim',
        methods: {
          'opencodeSlim/snapshot': {
            service: 'opencodeSlim',
            implementation: 'snapshot',
            invocation: { kind: 'direct' },
            parameters: [],
            result: { mode: 'src-json' },
          },
          'opencodeSlim/doctor': {
            service: 'opencodeSlim',
            implementation: 'doctor',
            invocation: { kind: 'direct' },
            parameters: [],
            result: { mode: 'src-json' },
          },
          'opencodeSlim/watch': {
            service: 'opencodeSlim',
            implementation: 'watch',
            mode: 'stream',
            invocation: { kind: 'direct' },
            parameters: [],
            cancellation: { parameter: 'signal' },
            result: { mode: 'src-json' },
          },
          'opencodeSlim/vision': {
            service: 'opencodeSlim',
            implementation: 'vision',
            invocation: { kind: 'direct' },
            parameters: [
              {
                name: 'providers',
                source: 'json',
                wire: 'providers',
                // The gateway client validates inputs through `strictCodec`
                // (zod schema for the page side) and hands `codec` to the host
                // registry for boundary decode — the canonical descriptor
                // carries both, each with its own create() factory.
                codec: {
                  mode: 'strict',
                  typeSymbol: 'dsh-opencode-slim#opencodeSlim/vision:providers',
                  create: visionProvidersCodecCreate,
                  jsonSchema: { type: 'array', items: { type: 'string' } },
                },
                strictCodec: {
                  mode: 'strict',
                  typeSymbol: 'dsh-opencode-slim#opencodeSlim/vision:providers',
                  create: visionProvidersCodecCreate,
                  jsonSchema: { type: 'array', items: { type: 'string' } },
                },
              },
            ],
            result: { mode: 'src-json' },
          },
        },
      });

      ensureStylesheet(document);

      return {
        // 'remote' + 'remote.session' (ticket 04): the deployment model
        // catalog that feeds the per-specialist model/effort dropdowns.
        // Dual-host (ADR 0006): 0.3.0 serves it on the models face, 0.2.2
        // on the session face — both stay injected and loadCatalog
        // feature-detects the newer one.
        inject: ['slots', 'locale', 'configForms', 'remote', 'remote.session'],
        apply: function apply(ctx) {
          // Locale dictionaries (zh + en) under the plugin namespace; a
          // duplicate (ns, locale) would throw, so this effect is idempotent
          // per module instance and torn down with it.
          ctx.effect(function () {
            return ctx.locale.register(NS, { zh: zh, en: en });
          }, 'opencode-slim: dictionaries');

          var t = ctx.locale.bind(NS);
          var pageStore = createSnapshotStore({ status: 'loading' });
          // The catalog arrives out of band (refresh events), so it lives in
          // its own store and recompute folds both stores into one page.
          var catalogStore = createSnapshotStore({ status: 'idle' });
          // Ticket 05: the connected MCP services live in a third store with
          // the same lifecycle (idle → ready → error, cleared on reset).
          var serviceStore = createSnapshotStore({ status: 'idle' });
          // Ticket 04 (upstream-parity): the one-shot self-check result. Idle
          // until the first run; the latest result stays on screen until the
          // next run or a page teardown. Not part of derivePageState — this
          // is transient UI state folded in by recompute, so the mirrored
          // derivation stays untouched.
          var doctorStore = createSnapshotStore({ phase: 'idle' });
          // Catalog surfaces by host line (ADR 0006): 0.3.0 exposes the
          // deployment catalog on remote.models; 0.2.2 only on
          // remote.session. Only 'remote' + 'remote.session' are declared
          // in the inject list — 0.2.2 has no remote.models service, and
          // statically injecting an id that host cannot resolve risks
          // failing its whole module load (ADR 0007: 0.2.2 must keep
          // working). On 0.3.0 the cordis context resolves chained reads
          // on injected services as dotted SERVICE paths and throws an
          // AccessError ("cannot get property \"remote.models\" without
          // inject") for any path outside the inject list — so the probe
          // below runs inside try/catch: caught means the face is not
          // statically available on this host; the runtime fork right below
          // then picks it up on 0.3.0, and loadCatalog falls back to the
          // session face where the fork never fires. The fake-host tests
          // inject no remote at all, so every touch stays guarded.
          var remoteSession = ctx.remote && ctx.remote.session ? ctx.remote.session : null;
          var remoteModels = null;
          // Issue 23: true once the models-face fork is armed (a real host
          // with a remote context); fake hosts leave it false so the face
          // watchdog never arms and tests inherit no pending timer.
          var catalogForkArmed = false;
          try {
            remoteModels = ctx.remote && ctx.remote.models ? ctx.remote.models : null;
          } catch (modelsProbeError) {
            // 0.3.0 cordis AccessError — face not statically injected.
            remoteModels = null;
          }
          // 0.3.0-only pickup (ADR 0006): the deployment catalog lives on the
          // models face, which this module deliberately does NOT statically
          // inject — 0.2.2 has no such service, and a static inject id that
          // host cannot resolve risks failing its whole module load. Runtime
          // fork instead (official client packages use the same shape,
          // e.g. remote-connection's ctx.inject(['remote.deviceHub'])): on
          // 0.3.0 the service exists and the callback fires, handing us the
          // face; on 0.2.2 the service never appears and the fork simply
          // stays pending — no error, disposed with this module's context.
          if (remoteModels === null && typeof ctx.inject === 'function') {
            // Only a host with a remote context can ever deliver the models
            // face; fake hosts must not arm the issue-23 watchdog, whose
            // pending timer would keep the node test process alive.
            catalogForkArmed = ctx.remote !== undefined && ctx.remote !== null;
            ctx.inject(['remote.models'], function (modelsScope) {
              var face = modelsScope.remote && modelsScope.remote.models ? modelsScope.remote.models : null;
              if (face === null || remoteModels !== null) return;
              remoteModels = face;
              loadCatalog();
            });
          }

          // Display-copy bundle for derivePageState, rebuilt per derivation so
          // a locale switch (locale/change below) re-derives fresh strings.
          function makeCopy() {
            return {
              followMain: t('followMain'),
              follow: t('follow'),
              defaultEffort: t('defaultEffort'),
              allTools: t('allTools'),
              noneTools: t('noneTools'),
              notConnected: t('notConnected'),
              // Ticket 13-B: the fatal variant distinguishes a dead face from
              // an honest "nothing connected".
              notConnectedError: t('notConnectedError'),
              notConnectedErrorMount: t('notConnectedErrorMount'),
              notConnectedErrorRpc: t('notConnectedErrorRpc'),
              noUsableTools: t('noUsableTools'),
              // Ticket 12: generic guidance card copy.
              notConnectedGuide: t('notConnectedGuide'),
              notConnectedHostNote: t('notConnectedHostNote'),
              schemeDefault: t('schemeNameDefault'),
              selectedCount: function (n) { return t('selectedCount', { n: n }); },
              agentName: function (agent) { return t('agent.' + agent + '.name'); },
              agentDuty: function (agent) { return t('agent.' + agent + '.duty'); },
              modelUnavailableTag: t('modelUnavailableTag'),
              modelUnavailableHint: t('modelUnavailableHint'),
              // Ticket 10 vision copy.
              visionTag: t('visionTag'),
              observerVisionHint: t('observerVisionHint'),
              followMainVisionHint: t('followMainVisionHint'),
              followMainVisionOffHint: t('followMainVisionOffHint'),
              // Ticket 03: the main-chain entry placeholder label.
              mainChainEmptyEntry: t('mainChainEmptyEntry'),
            };
          }

          // ConfigFormController over the plugin's settings namespace; get()
          // ensures the client mirror for the entry and caches the controller.
          var form = ctx.configForms.get(NS);
          var lastSeenRevision; // undefined until the first ready snapshot
          var pendingOwnWrites = 0;

          function recompute() {
            var snap = form.getSnapshot();
            if (snap.status === 'ready') {
              // The notices are UI state layered on the derived page; a plain
              // re-derive (form folded back, locale switch, catalog refresh)
              // must not wipe them.
              pageStore.update(Object.assign({}, derivePageState(snap.value, makeCopy(), catalogStore.getSnapshot(), serviceStore.getSnapshot(), visionStore.getSnapshot()), {
                reloadNotice: pageStore.getSnapshot().reloadNotice === true,
                writeFailedNotice: pageStore.getSnapshot().writeFailedNotice === true,
                // Ticket 04 (upstream-parity): the self-check is transient UI
                // state, not config-derived — folded after derivation so the
                // mirrored derivePageState contract stays untouched.
                doctor: doctorStore.getSnapshot(),
              }));
            } else {
              pageStore.update({ status: snap.status });
            }
          }

          // ── model catalog (ticket 04) ─────────────────────────────────────
          // Load shape: a generation guard supersedes stale responses (a
          // slower earlier load must never overwrite a newer one). Refresh
          // policy is stale-while-revalidate (ADR 0002): a refresh that
          // starts from a ready snapshot keeps the old lists on screen and
          // swaps the fresh pull in place when it lands — no loading wipe,
          // no `provider · model` label downgrade flicker. Only a pull that
          // starts from a non-ready store (first load, post-error retry)
          // shows the loading state, and a genuine failure still degrades to
          // the error state (spec-accepted). Trigger sources: provider
          // adapter updates, plus (0.3.0 hosts) model-list updates; a
          // connection reset clears the store and re-pulls immediately
          // (issue 23) — the catalog follows the connection.
          var catalogGeneration = 0;
          // Issue 23: an upstream hang must not park the settings page on
          // 「正在加载模型目录…」 forever. Two self-diagnosing timers — the
          // pull gets 30s (a cold remote may legitimately take a while); a
          // still-idle store 10s after an expected trigger means the pull
          // never even started (the runtime fork never delivered a face).
          // Both land in the error state with a distinct reason, and every
          // error state shows an in-place 重试 button.
          var CATALOG_PULL_TIMEOUT_MS = 30000;
          var CATALOG_FACE_WATCHDOG_MS = 10000;
          var catalogPullTimer = null;
          var catalogFaceWatchdog = null;
          // Issue 23: the classic-script realm under test may withhold the
          // timer globals (the harness withholds document the same way). A
          // realm without timers simply never diagnoses — the pre-issue-23
          // behavior — while every real host realm has both globals.
          function catalogSchedule(ms, fn) {
            if (typeof setTimeout !== 'function') return null;
            return setTimeout(fn, ms);
          }
          function catalogCancel(handle) {
            if (typeof clearTimeout === 'function') clearTimeout(handle);
          }
          function catalogErrorSnapshot(reason) {
            return { status: 'error', reason: reason };
          }
          function clearCatalogFaceWatchdog() {
            if (catalogFaceWatchdog !== null) {
              catalogCancel(catalogFaceWatchdog);
              catalogFaceWatchdog = null;
            }
          }
          function armCatalogFaceWatchdog() {
            clearCatalogFaceWatchdog();
            catalogFaceWatchdog = catalogSchedule(CATALOG_FACE_WATCHDOG_MS, function () {
              catalogFaceWatchdog = null;
              // Only the never-started case: a pending or settled pull has
              // already moved the store off idle.
              if (catalogStore.getSnapshot().status !== 'idle') return;
              catalogStore.update(catalogErrorSnapshot('face'));
              recompute();
            }, CATALOG_FACE_WATCHDOG_MS);
          }
          function loadCatalog() {
            // Dual-host pull (ADR 0006): prefer the 0.3.0 models face and
            // fall back to the 0.2.2 session face; both resolve the same
            // { ok, value } envelope into the same catalog view.
            var pull = null;
            if (remoteModels !== null && typeof remoteModels.catalog === 'function') {
              pull = function () { return remoteModels.catalog(); };
            } else if (remoteSession !== null && typeof remoteSession.modelCatalog === 'function') {
              pull = function () { return remoteSession.modelCatalog(); };
            }
            if (pull === null) return;
            var generation = ++catalogGeneration;
            if (catalogStore.getSnapshot().status !== 'ready') {
              catalogStore.update({ status: 'loading' });
              recompute();
            }
            // Issue 23: one timer per pull. A newer pull (or a reset) makes
            // this one stale via the generation guard; the timer identity
            // check keeps a stale settle from clearing the newer timer.
            if (catalogPullTimer !== null) {
              catalogCancel(catalogPullTimer);
              catalogPullTimer = null;
            }
            var pullTimer = catalogSchedule(CATALOG_PULL_TIMEOUT_MS, function () {
              if (generation !== catalogGeneration) return;
              if (catalogPullTimer === pullTimer) catalogPullTimer = null;
              catalogGeneration += 1; // ignore the late settle entirely
              catalogStore.update(catalogErrorSnapshot('timeout'));
              recompute();
            }, CATALOG_PULL_TIMEOUT_MS);
            catalogPullTimer = pullTimer;
            function settle(response, failed) {
              if (pullTimer !== null && catalogPullTimer === pullTimer) {
                catalogCancel(pullTimer);
                catalogPullTimer = null;
              }
              if (generation !== catalogGeneration) return;
              var catalogPayload = unwrapRpc(response);
              if (catalogPayload !== null) {
                var freshView = normalizeCatalogView(catalogPayload);
                catalogStore.update({ status: 'ready', value: freshView });
                // Ticket 10: the vision query follows the catalog — one call
                // covering every provider the session exposes.
                var providerIds = [];
                for (var g = 0; g < freshView.groups.length; g++) providerIds.push(freshView.groups[g].id);
                loadVision(providerIds);
              } else {
                catalogStore.update(catalogErrorSnapshot('pull'));
              }
              recompute();
            }
            Promise.resolve().then(pull).then(function (response) {
              settle(response, false);
            }, function () {
              settle(null, true);
            });
          }
          function resetCatalog() {
            if (remoteSession === null && remoteModels === null) return;
            catalogGeneration += 1; // retire any in-flight load
            catalogStore.update({ status: 'idle' });
            recompute();
            // Issue 23: a connection reset previously left an idle store
            // that nothing re-filled (the next pull waited for an adapter
            // event that may never come on a half-open connection) —
            // re-pull immediately and re-arm the face watchdog so the
            // never-started case still degrades to a diagnosable error.
            armCatalogFaceWatchdog();
            loadCatalog();
          }

          // ── vision capability (ticket 10) ─────────────────────────────────
          // Which provider models accept images: one Remote call listing the
          // catalog's provider ids, fired whenever the catalog lands and on
          // the same refresh events (adapters-updated rides along through
          // loadCatalog). Derive treats a missing or immature snapshot as
          // 「未知」 everywhere — no 视觉 tag, no vision note — so idle is the
          // resting state and failures degrade silently.
          var visionStore = createSnapshotStore({ status: 'idle' });
          var visionGeneration = 0;
          function loadVision(providers) {
            if (remoteFace === null || !Array.isArray(providers) || providers.length === 0) return;
            var generation = ++visionGeneration;
            Promise.resolve().then(function () { return remoteFace.vision(providers); }).then(function (response) {
              if (generation !== visionGeneration) return;
              var visionPayload = unwrapRpc(response);
              if (visionPayload !== null) {
                // Stored raw: derivePageState normalizes defensively, so the
                // store mirrors the wire shape like the catalog store does.
                visionStore.update({ status: 'ready', value: visionPayload });
              } else {
                visionStore.update({ status: 'error' });
              }
              recompute();
            }, function () {
              if (generation !== visionGeneration) return;
              visionStore.update({ status: 'error' });
              recompute();
            });
          }
          function resetVision() {
            visionGeneration += 1; // retire any in-flight query
            visionStore.update({ status: 'idle' });
            recompute();
          }

          // ── connected MCP services (ticket 05) ────────────────────────────
          // The host half exposes two zero-argument Remote endpoints
          // (index.js): opencodeSlim/snapshot and opencodeSlim/watch. The
          // client half mounts its own gateway contribution — the same shape
          // the shipped api-remotes aggregate feeds ctx.remote.$mount —
          // using a hand-inlined createTypertRemoteInfo: the typert-protocol
          // package ships no './client' export, so the browser-safe lazy
          // assembly (lib/types/remote-info.js) is inlined here, reduced to
          // what $mount reads (package + lazy descriptors index). Zero
          // business parameters on both endpoints keeps the client-side
          // strict-input check trivially satisfied. Everything is guarded: an
          // environment without the face (fake-host tests, older hosts, mount
          // failure) simply keeps the 未连接 button.
          var remoteFace = null; // set once the injected namespace is available
          var serviceGeneration = 0;
          var disposeExternalToolsRemote = null;
          var externalToolsFace = null; // ctx.inject fiber that waits for remote.opencodeSlim
          // Ticket 13-B (c1) recovery state: a dead watch stream or a failed
          // snapshot round schedules a 30s retry; three consecutive failures
          // flip the store fatal (未连接（连接异常）) and any success — or the
          // page regaining visibility — resets the count.
          var serviceReconnectTimer = null;
          var serviceFailures = 0;
          var lastFaceError = null; // ticket: latest $mount rejection text, kept for diagnosis
          var serviceStreamAlive = false;
          var serviceFocusListener = null;
          // Ticket 13-C: a healthy boot settles well inside these bounds.
          var serviceBootTimer = null;
          var SERVICE_BOOT_TIMEOUT = 15000;
          var SERVICE_RPC_TIMEOUT = 20000;

          function applyServiceSnapshot(value) {
            serviceStore.update({ status: 'ready', value: normalizeServiceSnapshot(value) });
            recompute();
          }

          /** One failed round. Transient failures keep the last good snapshot
           * on screen; the third consecutive one flips the store fatal.
           * Ticket 13-D: the reason rides along so the fatal label can name
           * the failing stage — 'mount' (face never mounted) vs 'rpc'. */
          function noteServiceFailure(reason) {
            serviceFailures += 1;
            if (serviceFailures >= 3) {
              serviceStore.update({ status: 'error', fatal: true, reason: reason || null });
            } else if (serviceStore.getSnapshot().status !== 'ready') {
              serviceStore.update({ status: 'error' });
            }
            recompute();
          }

          function noteServiceSnapshot(value) {
            serviceFailures = 0;
            applyServiceSnapshot(value);
          }

          /** Retry the whole face after a stream end or a failed round. One
           * timer at a time; a newer generation supersedes retried work.
           * Ticket 13-C: when the remote face itself never became available
           * (mount rejected / inject pending), the retry re-runs the whole
           * mount chain instead of no-oping behind the null guard. */
          function scheduleServiceRetry() {
            if (serviceReconnectTimer !== null) return;
            serviceReconnectTimer = setTimeout(function () {
              serviceReconnectTimer = null;
              if (remoteFace === null) { mountExternalToolsRemote(); return; }
              loadServices();
              if (!serviceStreamAlive) startServicesWatch();
            }, 30000);
          }

          /** Ticket 13-C: the boot chain has three silent gaps — a rejected
           * $mount, an inject that never resolves, and a snapshot/watch
           * promise that hangs. None of them reached noteServiceFailure, so
           * the page could sit on plain 未连接 forever with no retry and a
           * dead manual refresh. The watchdog turns "boot did not settle in
           * time" into a counted failure and lets the retry loop re-mount. */
          function armServiceBootWatchdog() {
            if (serviceBootTimer !== null) clearTimeout(serviceBootTimer);
            serviceBootTimer = setTimeout(function () {
              serviceBootTimer = null;
              if (remoteFace !== null && serviceStore.getSnapshot().status === 'ready') return;
              // Face still null ⇒ the mount/inject half never settled; an
              // armed face that is not ready ⇒ the RPC half is stuck.
              noteServiceFailure(remoteFace === null ? 'mount' : 'rpc');
              scheduleServiceRetry();
            }, SERVICE_BOOT_TIMEOUT);
          }

          /** Ticket 13-C: an RPC that never settles must still count as a
           * failure — race it against a timeout so the strike path fires.
           * A late resolution is dropped by the caller's generation guard. */
          function withRpcTimeout(promise) {
            return Promise.race([
              promise,
              new Promise(function (_, reject) {
                setTimeout(function () { reject(new Error('service rpc timeout')); }, SERVICE_RPC_TIMEOUT);
              }),
            ]);
          }

          /** Immediate recovery pass (page became visible again): the focus
           * event resets the failure count, a pull proves health and a dead
           * stream reopens without waiting out the 30s timer. */
          function recoverServices() {
            serviceFailures = 0;
            if (remoteFace === null) { mountExternalToolsRemote(); return; } // ticket 13-C
            loadServices();
            if (!serviceStreamAlive) startServicesWatch();
          }

          function loadServices() {
            if (remoteFace === null) return;
            var generation = ++serviceGeneration;
            Promise.resolve().then(function () { return withRpcTimeout(remoteFace.snapshot()); }).then(function (response) {
              if (generation !== serviceGeneration) return;
              var servicesPayload = unwrapRpc(response);
              if (servicesPayload !== null) {
                noteServiceSnapshot(servicesPayload);
              } else {
                noteServiceFailure('rpc');
                scheduleServiceRetry();
              }
            }, function () {
              if (generation !== serviceGeneration) return;
              noteServiceFailure('rpc');
              scheduleServiceRetry();
            });
          }

          function startServicesWatch() {
            if (remoteFace === null) return;
            var generation = ++serviceGeneration;
            Promise.resolve().then(function () { return withRpcTimeout(remoteFace.watch()); }).then(function (handle) {
              if (generation !== serviceGeneration) return;
              var iterate = typeof handle[Symbol.asyncIterator] === 'function'
                ? handle[Symbol.asyncIterator]()
                : handle;
              if (iterate === null || typeof iterate.next !== 'function') return;
              serviceStreamAlive = true;
              (function pump() {
                Promise.resolve().then(function () { return iterate.next(); }).then(function (step) {
                  if (generation !== serviceGeneration || !step || step.done) {
                    serviceStreamAlive = false;
                    if (generation === serviceGeneration && step && step.done) {
                      noteServiceFailure('rpc'); // a healthy stream never ends
                      scheduleServiceRetry();
                    }
                    return;
                  }
                  if (isPlainObject(step.value)) noteServiceSnapshot(step.value);
                  pump();
                }, function () {
                  // Stream ended (connection reset / host gone): count the
                  // failure and let the 30s retry (or a focus event) reopen.
                  serviceStreamAlive = false;
                  if (generation !== serviceGeneration) return;
                  noteServiceFailure('rpc');
                  scheduleServiceRetry();
                });
              })();
            }, function () {
              // Mount or open failed — stay 未连接, retry on the timer.
              noteServiceFailure('rpc');
              scheduleServiceRetry();
            });
          }

          function resetServices() {
            serviceGeneration += 1; // retire any in-flight snapshot / stream
            if (serviceReconnectTimer !== null) {
              clearTimeout(serviceReconnectTimer);
              serviceReconnectTimer = null;
            }
            serviceFailures = 0;
            serviceStreamAlive = false;
            serviceStore.update({ status: 'idle' });
            recompute();
            // Ticket 13-C: a refresh with no remote face re-runs the whole
            // mount chain — the null guard used to swallow it silently.
            if (remoteFace === null) { mountExternalToolsRemote(); return; }
            loadServices();
            startServicesWatch();
          }

          function mountExternalToolsRemote() {
            // Reading ctx.remote from a disposed context (page teardown / HMR)
            // throws "cannot get required service ... in inactive context".
            var remote;
            try { remote = ctx.remote; } catch (error) { return; }
            if (remote == null || typeof remote.$mount !== 'function') return;
            armServiceBootWatchdog();
            Promise.resolve().then(function () { return remote.$mount(externalToolsInfo); }).then(function (dispose) {
              disposeExternalToolsRemote = typeof dispose === 'function' ? dispose : null;
              // The mounted namespace is a dynamic `remote.<namespace>` service:
              // reading it straight off `ctx.remote` trips the Cordis inject
              // guard ("cannot get property \"remote.opencodeSlim\" without
              // inject"). The shipped api-remote-access mount waits through
              // ctx.inject instead, which is the supported way to observe a
              // namespace that only exists after its contribution mounts.
              if (typeof ctx.inject !== 'function') return; // older host: no dynamic service wait
              if (externalToolsFace !== null) externalToolsFace.dispose();
              externalToolsFace = ctx.inject(['remote.opencodeSlim'], function (remoteCtx) {
                remoteFace = remoteCtx.remote.opencodeSlim;
                loadServices();
                startServicesWatch();
                return function () { remoteFace = null; };
              });
            }, function (error) {
              // Gateway remote unavailable — no longer silent (ticket 13-C):
              // count the failure and let the retry loop re-mount. The literal
              // rejection text (e.g. "generated Remote ... has no strict
              // codec") is kept on the page global plus the console so a
              // failing wire declaration is diagnosable without CDP tooling.
              lastFaceError = error && error.message ? error.message : String(error);
              try { window.__slimLastFaceError = lastFaceError; } catch (ignored) { /* non-browser */ }
              console.warn('[dsh-opencode-slim] external-tools mount rejected:', error);
              noteServiceFailure('mount');
              scheduleServiceRetry();
            });
          }

          // Own writes are serialized on a promise chain (ADR 0003): each
          // queued write re-plans against the freshest mirror snapshot when
          // its turn comes, so two quick picks never fight over a stale
          // version fence (the old code sent both with the stale revision
          // and silently dropped the second). The UI updates optimistically
          // at click time, reconciles with the authoritative fold-back, and
          // a rejected write rolls the row back with a visible notice — no
          // automatic retry (ADR 0003).
          var writeChain = Promise.resolve();
          function perform(action) {
            var snap = form.getSnapshot();
            if (snap.status !== 'ready') return;
            var planned = planWrite(snap.value, action);
            if (planned === null) return;
            var next = applyAction(snap.value, action);
            pendingOwnWrites += 1;
            // Optimistic render: derive straight from the planned outcome.
            // Starting one of our own writes also retires stale notices
            // (reloadNotice behavior kept from the previous revision).
            pageStore.update(Object.assign({}, derivePageState(next, makeCopy(), catalogStore.getSnapshot(), serviceStore.getSnapshot(), visionStore.getSnapshot()), {
              reloadNotice: false,
              writeFailedNotice: false,
            }));
            var run = writeChain.then(function () {
              var fresh = form.getSnapshot();
              if (fresh.status !== 'ready') throw new Error('form unavailable');
              var ops = planWrite(fresh.value, action);
              if (ops === null) return fresh.value; // nothing left to write
              return form.mutate(ops, fresh.revision);
            });
            writeChain = run.then(function () {}, function () {});
            run.then(function () {
              pendingOwnWrites -= 1;
            }, function () {
              pendingOwnWrites -= 1;
              // Roll back to the mirrored config and surface the failure
              // instead of the old silent swallow. While another own write
              // is still queued its fold-back reconciles the page, so skip
              // the intermediate rollback render (its own failure path
              // would show the notice if it also fails).
              if (pendingOwnWrites > 0) return;
              var mirror = form.getSnapshot();
              if (mirror.status !== 'ready') return;
              pageStore.update(Object.assign({}, derivePageState(mirror.value, makeCopy(), catalogStore.getSnapshot(), serviceStore.getSnapshot(), visionStore.getSnapshot()), {
                reloadNotice: pageStore.getSnapshot().reloadNotice === true,
                writeFailedNotice: true,
              }));
            });
          }

          var actions = {
            toggleMaster: function (next) {
              perform({ type: 'toggleMaster', value: !!next });
            },
            toggleSpecialistsFirst: function (next) {
              perform({ type: 'toggleSpecialistsFirst', value: !!next });
            },
            selectDelegationStrategy: function (value) {
              perform({ type: 'setDelegationStrategy', value: value });
            },
            toggleSpecialist: function (agent, next) {
              perform({ type: 'toggleSpecialist', agent: agent, value: !!next });
            },
            selectScheme: function (id) {
              perform({ type: 'selectScheme', id: id });
            },
            createScheme: function (name) {
              perform({ type: 'createScheme', name: name });
            },
            renameScheme: function (id, name) {
              perform({ type: 'renameScheme', id: id, name: name });
            },
            deleteScheme: function (id) {
              perform({ type: 'deleteScheme', id: id });
            },
            selectModel: function (agent, model) {
              perform({ type: 'selectModel', agent: agent, model: model });
            },
            selectEffort: function (agent, effort) {
              perform({ type: 'selectEffort', agent: agent, effort: effort });
            },
            selectFallbackModel: function (agent, index, model) {
              perform({ type: 'selectFallbackModel', agent: agent, index: index, model: model });
            },
            selectFallbackEffort: function (agent, index, effort) {
              perform({ type: 'selectFallbackEffort', agent: agent, index: index, effort: effort });
            },
            addFallback: function (agent) {
              perform({ type: 'addFallback', agent: agent });
            },
            removeFallback: function (agent, index) {
              perform({ type: 'removeFallback', agent: agent, index: index });
            },
            addMainFallback: function () {
              perform({ type: 'addMainFallback' });
            },
            removeMainFallback: function (index) {
              perform({ type: 'removeMainFallback', index: index });
            },
            selectMainFallbackModel: function (index, model) {
              perform({ type: 'selectMainFallbackModel', index: index, model: model });
            },
            selectMainFallbackEffort: function (index, effort) {
              perform({ type: 'selectMainFallbackEffort', index: index, effort: effort });
            },
            selectExternalTools: function (agent, value) {
              perform({ type: 'selectExternalTools', agent: agent, value: value });
            },
            setExternalPolicy: function (id, mode) {
              perform({ type: 'setExternalPolicy', id: id, mode: mode });
            },
            // Issue 23: the catalog error state's 重试 button. With no pull
            // source yet the honest answer is still 「服务未就绪」, not a
            // silent no-op.
            retryCatalog: function () {
              var pullAvailable = (remoteModels !== null && typeof remoteModels.catalog === 'function')
                || (remoteSession !== null && typeof remoteSession.modelCatalog === 'function');
              if (!pullAvailable) {
                catalogStore.update(catalogErrorSnapshot('face'));
                recompute();
                return;
              }
              loadCatalog();
            },
            // Ticket 04 (upstream-parity): the self-check button. One-shot and
            // read-only — it never writes configuration and never re-pulls
            // the catalog. Without the face the honest answer is 「未就绪」,
            // same convention as the catalog retry above; the mount chain is
            // armed so a later click can succeed once the inject lands.
            runDoctor: function () {
              if (doctorStore.getSnapshot().phase === 'running') return;
              if (remoteFace === null) {
                mountExternalToolsRemote();
                doctorStore.update({ phase: 'error', reason: 'face' });
                recompute();
                return;
              }
              doctorStore.update({ phase: 'running' });
              recompute();
              Promise.resolve().then(function () { return withRpcTimeout(remoteFace.doctor()); }).then(function (response) {
                // Unwrap via the shared helper (issue 25: this path once read
                // the {ok, value} envelope shell, hence the permanent 不可用).
                var view = unwrapRpc(response);
                if (view !== null) {
                  doctorStore.update({ phase: 'done', result: view });
                  recompute();
                  return;
                }
                var rpcMessage = unwrapRpcError(response);
                if (rpcMessage !== null) {
                  doctorStore.update({ phase: 'error', reason: 'rpc', message: rpcMessage });
                } else {
                  doctorStore.update({ phase: 'error', reason: 'face' });
                }
                recompute();
              }, function (error) {
                doctorStore.update({
                  phase: 'error',
                  reason: 'rpc',
                  message: error && error.message ? error.message : String(error),
                });
                recompute();
              });
            },
          };

          // Baseline: a revision that already exists before we subscribed
          // counts as seen, so initial load never flashes the notice.
          var initial = form.getSnapshot();
          if (initial.status === 'ready') lastSeenRevision = initial.revision;
          recompute();

          var disposeForm = form.subscribe(function () {
            var snap = form.getSnapshot();
            if (snap.status !== 'ready') {
              // The mirror went away (unavailable): show the status copy and
              // reset revision tracking so the next ready load is a fresh,
              // silent load rather than a bogus "external change" notice.
              lastSeenRevision = undefined;
              recompute();
              return;
            }
            if (lastSeenRevision === undefined) {
              // First ready arrival (load landed after we subscribed): silent.
              lastSeenRevision = snap.revision;
              recompute();
              return;
            }
            if (snap.revision === lastSeenRevision) {
              recompute();
              return;
            }
            lastSeenRevision = snap.revision;
            recompute();
            if (pendingOwnWrites > 0) return; // our own write folding back in
            pageStore.update(Object.assign({}, pageStore.getSnapshot(), { reloadNotice: true }));
          });

          // Locale switch: the framework re-renders the section, but strings
          // baked into the derived page state must be re-derived too.
          var disposeLocale = ctx.on('locale/change', function () {
            recompute();
          });

          // Catalog refresh (ADR 0002): provider adapter updates re-pull the
          // catalog without reopening settings; 0.3.0 hosts additionally
          // emit a model-list event when the catalog content itself changes
          // (the models face adopted at ADR 0006 — on 0.2.2 the event never
          // fires, so the listener is inert). A connection reset clears the
          // store. Settings-document changes are
          // NOT a trigger (ADR 0002): a settings write cannot change the
          // catalog, and mirroring that event made every write re-pull the
          // whole list (the select-a-model lag this effort removes). Every
          // handle is guarded so the fake-host tests (no remote) still
          // apply cleanly.
          var disposeCatalogEvents = [];
          if (ctx.remote && typeof ctx.remote.$on === 'function') {
            disposeCatalogEvents.push(ctx.remote.$on('llm/adapters-updated', function () { loadCatalog(); }));
            disposeCatalogEvents.push(ctx.remote.$on('llm/models-updated', function () { loadCatalog(); }));
          }
          var disposeConnectionReset = ctx.on('connection/reset', function () {
            resetCatalog();
            resetServices();
            resetVision();
          });
          if (remoteSession !== null || remoteModels !== null) loadCatalog();
          // Issue 23: with a face expected on this host, a still-idle store
          // 10s after apply means the pull never started (the runtime fork
          // never delivered) — degrade to the diagnosable error state
          // instead of an eternal loading line. Fake hosts (no remote at
          // all) never arm it, so tests inherit no pending timer.
          if (remoteSession !== null || remoteModels !== null || catalogForkArmed) armCatalogFaceWatchdog();
          var disposeCatalog = catalogStore.subscribe(function () {
            recompute();
          });
          var disposeServices = serviceStore.subscribe(function () {
            recompute();
          });
          // Ticket 13-B (c1): when the page becomes visible again, prove the
          // face's health immediately instead of waiting out the 30s retry —
          // this is the path that heals a DSH restart without a manual
          // refresh. Guarded so the fake-host tests (no document) still work.
          if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            serviceFocusListener = function () {
              if (document.visibilityState !== 'visible') return;
              recoverServices();
              // Issue 23: a tab that sat hidden while the catalog was not
              // ready (first load, error, post-reset idle) re-pulls the
              // moment it comes back; a ready catalog rides
              // stale-while-revalidate and must not flicker.
              if (catalogStore.getSnapshot().status !== 'ready') loadCatalog();
            };
            document.addEventListener('visibilitychange', serviceFocusListener);
          }
          mountExternalToolsRemote();

          var disposeSlot = ctx.slots.inject('settings.section', function () {
            return ctx.slots.register({
              name: 'settings.section',
              id: NS,
              order: 12, // between 模型 (models, 10) and 内置插件 (plugins, 15)
              label: function () { return t('nav'); },
              locale: NS,
              inject: function () {
                return {
                  t: t,
                  // Bare { getSnapshot, subscribe } per the slots contract — the
                  // writer (update) stays on pageStore, unbound methods close over
                  // closure state so the extracted pair remains functional.
                  hooks: { page: { getSnapshot: pageStore.getSnapshot, subscribe: pageStore.subscribe } },
                  actions: actions,
                };
              },
            }, function SectionBoundary(props) {
              return jsx.jsx(DelegationBoundary, { children: jsx.jsx(DelegationSection, props) });
            });
          });

          // Composer menu row (ticket 10): the same occupant list as the Team
          // 模式 switch (conversation.input.model.options); order 20 places it
          // after that entry, which registers no order. The injected face is
          // the same one the settings section gets, so the row mirrors live
          // settings state. An older host without this slot throws on inject —
          // keep the settings section alive and skip the row.
          var disposeComposerSlot = null;
          try {
            disposeComposerSlot = ctx.slots.inject('conversation.input.model.options', function () {
              return ctx.slots.register({
                name: 'conversation.input.model.options',
                id: NS,
                order: 20,
                label: function () { return t('composerRowLabel'); },
                locale: NS,
                inject: function () {
                  return {
                    t: t,
                    hooks: { page: { getSnapshot: pageStore.getSnapshot, subscribe: pageStore.subscribe } },
                    actions: actions,
                  };
                },
              }, ComposerDelegationRow);
            });
          } catch (error) {
            try { console.warn('[dsh-opencode-slim] composer menu row unavailable in this host', error); } catch (_) {}
          }

          return function () {
            if (disposeComposerSlot !== null) disposeComposerSlot();
            disposeSlot();
            disposeForm();
            disposeLocale();
            disposeCatalog();
            disposeServices();
            disposeConnectionReset();
            for (var i = 0; i < disposeCatalogEvents.length; i++) disposeCatalogEvents[i]();
            catalogGeneration += 1; // retire any in-flight catalog load
            clearCatalogFaceWatchdog();
            if (catalogPullTimer !== null) {
              catalogCancel(catalogPullTimer);
              catalogPullTimer = null;
            }
            serviceGeneration += 1; // retire any in-flight service load / stream
            visionGeneration += 1; // retire any in-flight vision query
            if (serviceReconnectTimer !== null) {
              clearTimeout(serviceReconnectTimer);
              serviceReconnectTimer = null;
            }
            if (serviceBootTimer !== null) {
              clearTimeout(serviceBootTimer);
              serviceBootTimer = null;
            }
            if (serviceFocusListener !== null && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
              document.removeEventListener('visibilitychange', serviceFocusListener);
              serviceFocusListener = null;
            }
            if (externalToolsFace !== null) {
              var face = externalToolsFace;
              externalToolsFace = null;
              remoteFace = null;
              face.dispose();
            }
            if (disposeExternalToolsRemote !== null) {
              var dispose = disposeExternalToolsRemote;
              disposeExternalToolsRemote = null;
              remoteFace = null;
              dispose();
            }
          };
        },
        __test: {
          pluginId: PLUGIN_ID,
          ns: NS,
          clientCss: clientCssText(),
          ensureStylesheet: ensureStylesheet,
          unwrapRpc: unwrapRpc,
          unwrapRpcError: unwrapRpcError,
          Probe: Probe,
          DelegationSection: DelegationSection,
          ComposerDelegationRow: ComposerDelegationRow,
          Switch: Switch,
          AgentRow: AgentRow,
          SchemeDropdown: SchemeDropdown,
          Dropdown: Dropdown,
          NamePopover: NamePopover,
          ConfirmPopover: ConfirmPopover,
          createSnapshotStore: createSnapshotStore,
          dictionaries: { zh: zh, en: en },
          // Pure layer mirror (parity-tested against config.js):
          AGENT_IDS: AGENT_IDS,
          FACTORY_SCHEME_ID: FACTORY_SCHEME_ID,
          DELEGATION_STRATEGIES: DELEGATION_STRATEGIES,
          SCHEME_NAME_MAX: SCHEME_NAME_MAX,
          isPlainObject: isPlainObject,
          cloneJson: cloneJson,
          defaultAssignment: defaultAssignment,
          isModelRef: isModelRef,
          normalizeAssignment: normalizeAssignment,
          factoryScheme: factoryScheme,
          defaultConfig: defaultConfig,
          normalizeConfig: normalizeConfig,
          normalizeMainFallbacks: normalizeMainFallbacks,
          activeSchemeOf: activeSchemeOf,
          validateSchemeName: validateSchemeName,
          nextSchemeId: nextSchemeId,
          createSchemeFrom: createSchemeFrom,
          applyAction: applyAction,
          planWrite: planWrite,
          // Catalog helpers (ticket 04, parity-tested against config.js):
          normalizeCatalogView: normalizeCatalogView,
          // Vision capability helpers (ticket 10, parity-tested against config.js):
          normalizeVisionView: normalizeVisionView,
          mergeVisionIntoCatalog: mergeVisionIntoCatalog,
          findCatalogModel: findCatalogModel,
          modelAvailability: modelAvailability,
          effortTiers: effortTiers,
          derivePageState: derivePageState,
          // External tools (ticket 05, parity-tested against config.js):
          MCP_TOOL_PREFIX: MCP_TOOL_PREFIX,
          QUERY_TOOL_PREFIXES: QUERY_TOOL_PREFIXES,
          READ_ONLY_AGENT_IDS: READ_ONLY_AGENT_IDS,
          isQueryToolName: isQueryToolName,
          hasQueryTools: hasQueryTools,
          normalizeServiceSnapshot: normalizeServiceSnapshot,
          usableServiceNames: usableServiceNames,
          externalToolsState: externalToolsState,
          explicitListEqualsUsable: explicitListEqualsUsable,
          normalizeToolEntry: normalizeToolEntry,
          toolNamesOf: toolNamesOf,
          normalizeExternalToolPolicies: normalizeExternalToolPolicies,
          normalizeExternalToolExceptions: normalizeExternalToolExceptions,
          toggleToolException: toggleToolException,
          toolDefaultReason: toolDefaultReason,
          staleToolExceptions: staleToolExceptions,
          toolRowsForService: toolRowsForService,
          serviceReadOnlyness: serviceReadOnlyness,
          isAlwaysQueryService: isAlwaysQueryService,
          // Wire declaration the client hands to ctx.remote.$mount (registration-
          // validated against the host's typert registry; keep it test-visible).
          externalToolsInfo: externalToolsInfo,
          serviceRows: serviceRows,
          toggleExternalService: toggleExternalService,
          ExternalMenu: ExternalMenu,
        },
      };
    },
  });
})();
