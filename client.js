// Client half — the DSH module system evaluates this file as a CLASSIC script
// (plain browser JS: no import/export, no JSX; ES2015+ syntax is fine) and
// requires it to call window.__ModuleLoader__.load exactly once.
//
// Loader contract honored here:
//   * top-level code touches `window` only — `document` and every other page
//     global is used inside the factory, so script evaluation has no side
//     effects and materialization is the single place work happens;
//   * factory(require) receives the host's synchronous require, which resolves
//     ONLY the frozen seed table (here: react, react/jsx-runtime) and throws
//     for anything else ("missed the module table");
//   * the factory return is the module: named `apply(ctx)` + `inject`
//     (client services the module wants), any extra keys are ignored;
//   * CSS is injected inside the factory as
//     <style data-plugin="<id>" data-plugin-css="<id>/<name>.css"> appended to
//     document.head — that data-plugin attribute is how the module system
//     claims (and evicts on teardown/HMR) our stylesheet; a guard keeps
//     remounts from duplicating the tag.
//
// `__test` convention: the module may expose `__test` with pure,
// host-independent pieces (constants, components) for the test harness. The
// loader ignores unknown keys; see README dev notes.
(function () {
  'use strict';

  var PLUGIN_ID = 'dsh-opencode-slim';

  // Ticket 01 proves the stylesheet-injection pattern with a trivial,
  // discoverable stylesheet; later tickets replace the body with the plugin's
  // real rules and keep the same claim/eviction markers.
  function clientCssText() {
    return ':root{--dsh-opencode-slim-installed:1}\n';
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

  window.__ModuleLoader__.load({
    id: PLUGIN_ID,
    factory: function (require) {
      var react = require('react');
      var jsx = require('react/jsx-runtime');

      // Pure probe for the harness self-check (mount, query by role + name,
      // click, assert visible text). Not rendered by the plugin itself.
      function Probe() {
        var clickedState = react.useState(false);
        var clicked = clickedState[0];
        var setClicked = clickedState[1];
        return jsx.jsxs(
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
        inject: [],
        // Ticket 01 wires no client service: apply stays a deliberate no-op.
        apply: function apply() {},
        __test: {
          pluginId: PLUGIN_ID,
          clientCss: clientCssText(),
          Probe: Probe,
        },
      };
    },
  });
})();
