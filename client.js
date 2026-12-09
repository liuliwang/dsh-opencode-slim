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
      '.' + CSS_PREFIX + '-title{margin:0;font-size:16px;line-height:24px;font-weight:500}',
      '.' + CSS_PREFIX + '-intro{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-notice{margin:0;background:var(--dsw-alias-bg-module-platform);border-radius:16px;padding:10px 14px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-card{display:flex;align-items:center;gap:12px;background:var(--dsw-alias-bg-module-platform);border-radius:16px;padding:14px 16px}',
      '.' + CSS_PREFIX + '-rowmain{flex:1;min-width:0}',
      '.' + CSS_PREFIX + '-rowtitle{margin:0}',
      '.' + CSS_PREFIX + '-rowcode{margin-left:8px;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px;font-weight:400}',
      '.' + CSS_PREFIX + '-rowdesc{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-cells{display:flex;gap:16px}',
      '.' + CSS_PREFIX + '-cell{min-width:96px;max-width:160px}',
      '.' + CSS_PREFIX + '-cellcaption{margin:0;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-cellvalue{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.' + CSS_PREFIX + '-muted .' + CSS_PREFIX + '-cells{opacity:.4}',
      '.' + CSS_PREFIX + '-footnote{margin:0;color:var(--dsw-alias-label-caption);font-size:12px;line-height:18px}',
      '.' + CSS_PREFIX + '-switch{position:relative;width:36px;height:20px;border-radius:999px;border:none;padding:0;background:var(--dsw-alias-bg-module-platform);cursor:pointer;transition:background .15s;flex:none}',
      '.' + CSS_PREFIX + '-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:999px;background:var(--dsw-alias-switch-thumb,#fff);transition:transform .15s}',
      '.' + CSS_PREFIX + '-switch.is-on{background:var(--dsw-alias-brand-primary)}',
      '.' + CSS_PREFIX + '-switch.is-on::after{transform:translateX(16px);background:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.' + CSS_PREFIX + '-switch:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-switch:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      '.' + CSS_PREFIX + '-select{height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3);background:transparent;color:inherit;padding:0 8px;font-size:12px;line-height:18px;cursor:pointer}',
      '.' + CSS_PREFIX + '-select:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-btn{height:28px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:0 10px;font-size:12px;line-height:18px;cursor:pointer}',
      '.' + CSS_PREFIX + '-btn:disabled{opacity:.4;cursor:default}',
      '.' + CSS_PREFIX + '-btn:focus-visible,' + CSS_PREFIX + '-select:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
    ].join('\n');
  }

  function ensureStylesheet(document) {
    var head = document.head;
    if (head === null) {
      throw new Error('dsh-opencode-slim: document.head missing at materialization');
    }
    var existing = head.querySelector('style[data-plugin="' + PLUGIN_ID + '"]');
    if (existing !== null) {
      return existing;
    }
    var tag = document.createElement('style');
    tag.setAttribute('data-plugin', PLUGIN_ID);
    tag.setAttribute('data-plugin-css', PLUGIN_ID + '/client.css');
    tag.textContent = clientCssText();
    head.appendChild(tag);
    return tag;
  }

  // ── pure configuration layer ─────────────────────────────────────────────
  // Mirrors config.js verbatim (zero-import JSON in / JSON out); a parity test
  // asserts both copies agree. Keep the two in lockstep.

  var AGENT_IDS = ['explorer', 'oracle', 'designer', 'fixer', 'observer'];

  var FACTORY_SCHEME_ID = 'default';

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function defaultAssignment() {
    return { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' };
  }

  function factoryScheme() {
    var specialists = {};
    for (var i = 0; i < AGENT_IDS.length; i++) specialists[AGENT_IDS[i]] = defaultAssignment();
    return { id: FACTORY_SCHEME_ID, name: '', specialists: specialists };
  }

  function defaultConfig() {
    return { enabled: true, activeScheme: FACTORY_SCHEME_ID, schemes: [factoryScheme()] };
  }

  function isModelRef(value) {
    return isPlainObject(value) && typeof value.provider === 'string' && typeof value.model === 'string';
  }

  /** Repair one assignment object into schema-valid shape (never mutating input). */
  function normalizeAssignment(value) {
    var out = isPlainObject(value) ? cloneJson(value) : {};
    out.enabled = typeof out.enabled === 'boolean' ? out.enabled : true;
    out.model = isModelRef(out.model) ? out.model : 'inherit';
    out.effort = typeof out.effort === 'string' ? out.effort : 'default';
    var tools = out.externalTools;
    var validList = Array.isArray(tools) && tools.every(function (item) { return typeof item === 'string'; });
    out.externalTools = tools === 'all' || validList ? (tools === 'all' ? 'all' : tools.slice()) : 'all';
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

    return { enabled: enabled, activeScheme: activeScheme, schemes: schemes };
  }

  /** The active scheme object of a normalized config (always exists post-normalization). */
  function activeSchemeOf(config) {
    for (var i = 0; i < config.schemes.length; i++) {
      if (config.schemes[i].id === config.activeScheme) return config.schemes[i];
    }
    return null;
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
    if (action.type === 'toggleSpecialist') {
      if (AGENT_IDS.indexOf(action.agent) === -1 || typeof action.value !== 'boolean') return null;
      var scheme = activeSchemeOf(next);
      if (scheme === null) return null;
      var schemeIndex = -1;
      for (var i = 0; i < next.schemes.length; i++) {
        if (next.schemes[i] === scheme) schemeIndex = i;
      }
      var assignment = normalizeAssignment(scheme.specialists[action.agent]);
      var specialists = cloneJson(scheme.specialists);
      specialists[action.agent] = cloneJson(assignment);
      specialists[action.agent].enabled = action.value;
      var nextScheme = cloneJson(scheme);
      nextScheme.specialists = specialists;
      next.schemes[schemeIndex] = nextScheme;
      return next;
    }
    return null;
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
    return [{ op: 'set', path: ['schemes'], value: next.schemes }];
  }

  // ── locale dictionaries ──────────────────────────────────────────────────

  var zh = {
    nav: '智能体委派',
    title: '智能体委派',
    intro: '给每个智能体指定用什么模型。改完自动保存，马上生效。',
    schemeLabel: '多智能体方案',
    schemeDescription: '一套保存好的模型分配。可以准备多套，随时切换。',
    schemeNameDefault: '默认',
    schemeNew: '新建',
    schemeRename: '重命名',
    schemeDelete: '删除',
    masterLabel: '启用智能体委派',
    masterDescription: '打开后，主会话可以把任务派给这些智能体。关掉后全部停用，设置会保留。',
    modelColumn: '模型',
    effortColumn: '推理强度',
    toolsColumn: '外部工具',
    followMain: '跟随主会话',
    follow: '跟随',
    defaultEffort: '默认',
    allTools: '全部',
    noneTools: '无',
    selectedCount: '已选 {n} 个',
    footnote: '「跟随主会话」：主会话用哪个模型，它就用哪个。外部工具指在 DSH 里连接的 MCP 服务。',
    reloaded: '设置已更新，已为你重新载入',
    loading: '正在加载设置…',
    unavailable: '设置暂时不可用。',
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
  };

  var en = {
    nav: 'Agent delegation',
    title: 'Agent delegation',
    intro: 'Choose a model for each specialist. Changes save automatically and take effect immediately.',
    schemeLabel: 'Agent schemes',
    schemeDescription: 'A saved set of model assignments. Prepare several and switch anytime.',
    schemeNameDefault: 'Default',
    schemeNew: 'New',
    schemeRename: 'Rename',
    schemeDelete: 'Delete',
    masterLabel: 'Enable agent delegation',
    masterDescription: 'When on, the main session can hand tasks to these specialists. Turning it off disables all of them; settings are kept.',
    modelColumn: 'Model',
    effortColumn: 'Effort',
    toolsColumn: 'External tools',
    followMain: 'Follow main session',
    follow: 'Follow',
    defaultEffort: 'Default',
    allTools: 'All',
    noneTools: 'None',
    selectedCount: '{n} selected',
    footnote: '"Follow main session": it uses whatever model the main session uses. External tools are MCP services connected in DSH.',
    reloaded: 'Settings were updated elsewhere; reloaded for you.',
    loading: 'Loading settings…',
    unavailable: 'Settings are unavailable right now.',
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
  };

  /**
   * Derive the section's page state from a (possibly unnormalized) config and
   * a display-copy bundle. Pure: same inputs → same output.
   * copy: { agentName(agent), agentDuty(agent), followMain, follow,
   *         defaultEffort, allTools, noneTools, schemeDefault, selectedCount(n) }
   */
  function derivePageState(config, copy) {
    var normalized = normalizeConfig(config);
    var scheme = activeSchemeOf(normalized);
    var agents = [];
    for (var i = 0; i < AGENT_IDS.length; i++) {
      var agent = AGENT_IDS[i];
      var a = normalizeAssignment(scheme.specialists[agent]);
      // Only designer and fixer are read-write (spec C): they ignore
      // externalTools and always show 全部. The three read-only agents
      // (explorer, oracle, observer) honor the per-agent allow list.
      var readWrite = agent === 'designer' || agent === 'fixer';
      var toolsLabel;
      if (readWrite) {
        toolsLabel = copy.allTools;
      } else if (a.externalTools === 'all') {
        toolsLabel = copy.allTools;
      } else if (Array.isArray(a.externalTools)) {
        toolsLabel = a.externalTools.length === 0 ? copy.noneTools : copy.selectedCount(a.externalTools.length);
      } else {
        toolsLabel = copy.noneTools;
      }
      agents.push({
        agent: agent,
        name: copy.agentName(agent),
        duty: copy.agentDuty(agent),
        enabled: a.enabled === true,
        modelLabel: a.model === 'inherit' ? copy.followMain : a.model.provider + ' · ' + a.model.model,
        effortLabel: a.model === 'inherit' ? copy.follow : (a.effort === 'default' ? copy.defaultEffort : a.effort),
        externalLabel: toolsLabel,
      });
    }
    return {
      status: 'ready',
      masterEnabled: normalized.enabled === true,
      schemeName: scheme.id === FACTORY_SCHEME_ID ? copy.schemeDefault : scheme.name,
      schemeIsFactory: scheme.id === FACTORY_SCHEME_ID,
      agents: agents,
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

      function AgentRow(props) {
        var agent = props.agent;
        var t = props.t;
        var muted = props.masterEnabled === false || agent.enabled === false ? ' ' + CSS_PREFIX + '-muted' : '';
        var cells = [
          jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('modelColumn') }, 'cap'),
            jsx.jsx('p', { className: CSS_PREFIX + '-cellvalue', children: agent.modelLabel }, 'val'),
          ] }, 'cell-model'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('effortColumn') }, 'cap'),
            jsx.jsx('p', { className: CSS_PREFIX + '-cellvalue', children: agent.effortLabel }, 'val'),
          ] }, 'cell-effort'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-cell', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-cellcaption', children: t('toolsColumn') }, 'cap'),
            jsx.jsx('p', { className: CSS_PREFIX + '-cellvalue', children: agent.externalLabel }, 'val'),
          ] }, 'cell-tools'),
        ];
        return jsx.jsxs('div', { className: CSS_PREFIX + '-card' + muted, children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-rowmain', children: [
            jsx.jsxs('p', { className: CSS_PREFIX + '-rowtitle', children: [
              agent.name,
              ' ',
              // 「中文名 代号」 per ticket 02: the row title shows the localized
              // name plus the fixed agent code.
              jsx.jsx('span', { className: CSS_PREFIX + '-rowcode', children: agent.agent }, 'code'),
            ] }, 'name'),
            jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: agent.duty }, 'duty'),
          ] }, 'main'),
          jsx.jsxs('div', { className: CSS_PREFIX + '-cells', children: cells }, 'cells'),
          jsx.jsx(Switch, {
            checked: agent.enabled,
            disabled: props.masterEnabled === false,
            label: agent.name,
            onToggle: props.onToggle,
          }, 'switch'),
        ] }, agent.agent);
      }

      /**
       * The settings section component. Owner props: { close } (unused in ticket
       * 02); face props: { t, usePage, actions: { toggleMaster, toggleSpecialist } }.
       */
      function DelegationSection(props) {
        var t = props.t;
        var page = props.usePage();
        var children = [];

        if (page.status !== 'ready') {
          children.push(jsx.jsx('h3', { className: CSS_PREFIX + '-title', children: t('title') }, 'title'));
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

        children.push(jsx.jsx('h3', { className: CSS_PREFIX + '-title', children: t('title') }, 'title'));
        children.push(jsx.jsx('p', { className: CSS_PREFIX + '-intro', children: t('intro') }, 'intro'));

        // Scheme row: display-only in ticket 02; only the factory scheme exists,
        // so 新建/重命名/删除 stay disabled (ticket 03 makes them work).
        children.push(jsx.jsxs('div', { className: CSS_PREFIX + '-card', children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-rowmain', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('schemeLabel') }, 'label'),
            jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('schemeDescription') }, 'desc'),
          ] }, 'main'),
          jsx.jsxs('select', {
            className: CSS_PREFIX + '-select',
            'aria-label': t('schemeLabel'),
            disabled: true,
            children: [jsx.jsx('option', { children: page.schemeName }, 'option')],
          }, 'select'),
          jsx.jsx('button', { type: 'button', className: CSS_PREFIX + '-btn', disabled: true, children: t('schemeNew') }, 'new'),
          jsx.jsx('button', { type: 'button', className: CSS_PREFIX + '-btn', disabled: true, children: t('schemeRename') }, 'rename'),
          jsx.jsx('button', { type: 'button', className: CSS_PREFIX + '-btn', disabled: true, children: t('schemeDelete') }, 'delete'),
        ] }, 'scheme'));

        children.push(jsx.jsxs('div', { className: CSS_PREFIX + '-card', children: [
          jsx.jsxs('div', { className: CSS_PREFIX + '-rowmain', children: [
            jsx.jsx('p', { className: CSS_PREFIX + '-rowtitle', children: t('masterLabel') }, 'label'),
            jsx.jsx('p', { className: CSS_PREFIX + '-rowdesc', children: t('masterDescription') }, 'desc'),
          ] }, 'main'),
          jsx.jsx(Switch, {
            checked: page.masterEnabled,
            label: t('masterLabel'),
            onToggle: props.actions.toggleMaster,
          }, 'switch'),
        ] }, 'master'));

        for (var i = 0; i < page.agents.length; i++) {
          // A fresh scope per row: a bare var capture would point every row's
          // onToggle at the last agent of the loop.
          (function (agent) {
            children.push(jsx.jsx(AgentRow, {
              agent: agent,
              masterEnabled: page.masterEnabled,
              t: t,
              onToggle: function (next) { props.actions.toggleSpecialist(agent.agent, next); },
            }, 'agent-' + agent.agent));
          })(page.agents[i]);
        }

        children.push(jsx.jsx('p', { className: CSS_PREFIX + '-footnote', children: t('footnote') }, 'footnote'));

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

      ensureStylesheet(document);

      return {
        inject: ['slots', 'locale', 'configForms'],
        apply: function apply(ctx) {
          // Locale dictionaries (zh + en) under the plugin namespace; a
          // duplicate (ns, locale) would throw, so this effect is idempotent
          // per module instance and torn down with it.
          ctx.effect(function () {
            return ctx.locale.register(NS, { zh: zh, en: en });
          }, 'opencode-slim: dictionaries');

          var t = ctx.locale.bind(NS);
          var pageStore = createSnapshotStore({ status: 'loading' });

          // Display-copy bundle for derivePageState, rebuilt per derivation so
          // a locale switch (locale/change below) re-derives fresh strings.
          function makeCopy() {
            return {
              followMain: t('followMain'),
              follow: t('follow'),
              defaultEffort: t('defaultEffort'),
              allTools: t('allTools'),
              noneTools: t('noneTools'),
              schemeDefault: t('schemeNameDefault'),
              selectedCount: function (n) { return t('selectedCount', { n: n }); },
              agentName: function (agent) { return t('agent.' + agent + '.name'); },
              agentDuty: function (agent) { return t('agent.' + agent + '.duty'); },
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
              pageStore.update(derivePageState(snap.value, makeCopy()));
            } else {
              pageStore.update({ status: snap.status });
            }
          }

          function perform(action) {
            var snap = form.getSnapshot();
            if (snap.status !== 'ready') return;
            var ops = planWrite(snap.value, action);
            if (ops === null) return;
            pendingOwnWrites += 1;
            // Starting one of our own writes retires a stale notice.
            var page = pageStore.getSnapshot();
            if (page.reloadNotice === true) {
              pageStore.update(Object.assign({}, page, { reloadNotice: false }));
            }
            form.mutate(ops, snap.revision).catch(function () {}).then(function () {
              pendingOwnWrites -= 1;
            }, function () {
              pendingOwnWrites -= 1;
            });
          }

          var actions = {
            toggleMaster: function (next) {
              perform({ type: 'toggleMaster', value: !!next });
            },
            toggleSpecialist: function (agent, next) {
              perform({ type: 'toggleSpecialist', agent: agent, value: !!next });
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
                  hooks: { page: pageStore },
                  actions: actions,
                };
              },
            }, DelegationSection);
          });

          return function () {
            disposeSlot();
            disposeForm();
            disposeLocale();
          };
        },
        __test: {
          pluginId: PLUGIN_ID,
          ns: NS,
          clientCss: clientCssText(),
          Probe: Probe,
          DelegationSection: DelegationSection,
          Switch: Switch,
          AgentRow: AgentRow,
          createSnapshotStore: createSnapshotStore,
          dictionaries: { zh: zh, en: en },
          // Pure layer mirror (parity-tested against config.js):
          AGENT_IDS: AGENT_IDS,
          FACTORY_SCHEME_ID: FACTORY_SCHEME_ID,
          isPlainObject: isPlainObject,
          cloneJson: cloneJson,
          defaultAssignment: defaultAssignment,
          isModelRef: isModelRef,
          normalizeAssignment: normalizeAssignment,
          factoryScheme: factoryScheme,
          defaultConfig: defaultConfig,
          normalizeConfig: normalizeConfig,
          activeSchemeOf: activeSchemeOf,
          applyAction: applyAction,
          planWrite: planWrite,
          derivePageState: derivePageState,
        },
      };
    },
  });
})();
