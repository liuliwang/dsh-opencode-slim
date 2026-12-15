// Scheme UI flows (ticket 03, B layer): the dropdown, the three popovers, and
// the apply()-level wiring of the scheme actions. Same harness approach as
// client-interface.test.js — client.js is materialized exactly the way the DSH
// module system runs it, React is driven through act, and the actions are
// recorded instead of written.

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click, press, mouseDown, type } from './helpers/dom.js';

// Materialization IS production: the factory runs with the page realm active
// (it injects the claimed stylesheet there), so the realm is exposed first.
const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

const zhDict = T.dictionaries.zh;

const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

// ── harness mirrors (same shapes as client-interface.test.js) ───────────────

function makeT(dict) {
  return (key, params) => {
    let text = dict[key];
    if (typeof text !== 'string') throw new Error(`missing dictionary key: ${key}`);
    if (params !== undefined) {
      for (const [name, value] of Object.entries(params)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  };
}

function makeCopy(dict) {
  return {
    followMain: dict.followMain,
    follow: dict.follow,
    defaultEffort: dict.defaultEffort,
    allTools: dict.allTools,
    noneTools: dict.noneTools,
    schemeDefault: dict.schemeNameDefault,
    selectedCount: (n) => dict.selectedCount.split('{n}').join(String(n)),
    agentName: (agent) => dict[`agent.${agent}.name`],
    agentDuty: (agent) => dict[`agent.${agent}.duty`],
  };
}

function pageOf(config, dict) {
  return T.derivePageState(config, makeCopy(dict));
}

/** Mount DelegationSection with recording actions for every scheme action. */
async function mountSection(page, dict) {
  const calls = [];
  const recording = {
    toggleMaster: (value) => calls.push(['toggleMaster', value]),
    toggleSpecialist: (agent, value) => calls.push(['toggleSpecialist', agent, value]),
    selectScheme: (id) => calls.push(['selectScheme', id]),
    createScheme: (name) => calls.push(['createScheme', name]),
    renameScheme: (id, name) => calls.push(['renameScheme', id, name]),
    deleteScheme: (id) => calls.push(['deleteScheme', id]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// ── fixtures ────────────────────────────────────────────────────────────────

/** factory + 写代码 + Alpha schemes; 写代码 active. */
function multiSchemeConfig() {
  const config = T.normalizeConfig({
    schemes: [
      { id: 'a', name: '写代码' },
      { id: 'b', name: 'Alpha' },
    ],
    activeScheme: 'a',
  });
  return config;
}

const factoryPage = pageOf(T.defaultConfig(), zhDict);
const multiPage = pageOf(multiSchemeConfig(), zhDict);

function openDropdown(view) {
  const trigger = getByRole(view.container, 'button', { name: zhDict.schemeLabel });
  return click(trigger).then(() => trigger);
}

async function openPopover(view, name) {
  await click(getByRole(view.container, 'button', { name }));
  return getByRole(view.container, 'dialog');
}

// ── dropdown ────────────────────────────────────────────────────────────────

test('dropdown lists every scheme with 默认 first and marks the current one', async () => {
  const { view } = await mountSection(multiPage, zhDict);
  const trigger = await openDropdown(view);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');

  const listbox = getByRole(view.container, 'listbox');
  assert.equal(listbox.getAttribute('aria-label'), zhDict.schemeMenuTrigger);
  assert.equal(document.activeElement, listbox, 'the open listbox takes focus');
  assert.equal(listbox.getAttribute('aria-activedescendant').endsWith('-a'), true, 'starts on the current scheme');

  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(options.map((el) => el.textContent), ['默认', '✓写代码', 'Alpha'], '默认 first even though the stored order starts elsewhere');
  assert.deepEqual(
    options.map((el) => el.getAttribute('aria-selected')),
    ['false', 'true', 'false'],
    'only the current scheme is selected',
  );
  assert.equal(options[1].className.includes('is-current'), true);
  assert.equal(options[0].className.includes('is-current'), false);
  await view.unmount();
});

test('clicking an option writes the selection back and closes the dropdown', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  await openDropdown(view);
  const options = getAllByRole(view.container, 'option');
  await click(options[0]); // 默认
  assert.deepEqual(calls, [['selectScheme', 'default']]);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'the popup closes after choosing');
  await view.unmount();
});

test('clicking the current option closes without a write', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  await openDropdown(view);
  const options = getAllByRole(view.container, 'option');
  await click(options[1]); // 写代码 = current
  assert.deepEqual(calls, [], 'no action for re-selecting the current scheme');
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  await view.unmount();
});

test('Escape closes the dropdown without a write and restores focus to the trigger', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const trigger = await openDropdown(view);
  await press(getByRole(view.container, 'listbox'), 'Escape');
  assert.deepEqual(calls, []);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  assert.equal(document.activeElement, trigger, 'focus returns to the trigger');
  await view.unmount();
});

test('a mousedown outside the dropdown closes it without a write', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const trigger = await openDropdown(view);
  await mouseDown(dom.document.body);
  assert.deepEqual(calls, []);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  // The trigger itself is "inside": its own mousedown does not close-before-toggle.
  await click(trigger);
  assert.equal(getAllByRole(view.container, 'listbox').length, 1, 'the trigger reopens after outside close');
  await view.unmount();
});

test('keyboard: arrows move the highlight, Enter selects, Home/End jump to the ends', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  await openDropdown(view);
  const listbox = getByRole(view.container, 'listbox');
  const options = getAllByRole(view.container, 'option');

  await press(listbox, 'ArrowDown');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[2].id, 'highlight moves to Alpha');
  assert.equal(options[2].className.includes('is-highlight'), true);

  await press(listbox, 'ArrowUp');
  await press(listbox, 'ArrowUp');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[0].id, 'clamped at the first option');

  await press(listbox, 'End');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[2].id);
  await press(listbox, 'Home');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[0].id);

  await press(listbox, 'End');
  await press(listbox, 'Enter');
  assert.deepEqual(calls, [['selectScheme', 'b']], 'Enter selects the highlighted option');
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  await view.unmount();
});

// ── create popover ──────────────────────────────────────────────────────────

test('新建 opens the name popover focused on the input', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '新建');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.ok(dialog.textContent.includes(zhDict.schemeCreateTitle));
  const input = dialog.querySelector('input');
  assert.equal(document.activeElement, input, 'the input takes focus');
  assert.equal(input.placeholder, zhDict.schemeNamePlaceholder);
  assert.deepEqual(calls, [], 'opening writes nothing');
  await view.unmount();
});

test('create happy path: confirm writes createScheme with the trimmed name', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '新建');
  await type(dialog.querySelector('input'), '  新方案  ');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.deepEqual(calls, [['createScheme', '新方案']], 'the name is trimmed once, by the pure layer');
  assert.equal(getAllByRole(view.container, 'dialog').length, 0, 'the popover closes after the write');
  await view.unmount();
});

test('create with Enter key confirms', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '新建');
  const input = dialog.querySelector('input');
  await type(input, '回车方案');
  await press(input, 'Enter');
  assert.deepEqual(calls, [['createScheme', '回车方案']]);
  await view.unmount();
});

test('duplicate name: inline hint, no write, popover stays open', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '新建');
  await type(dialog.querySelector('input'), 'alpha'); // Alpha exists (case-insensitive)
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  const hint = getByRole(view.container, 'alert');
  assert.equal(hint.textContent, zhDict.schemeNameHintDuplicate);
  assert.deepEqual(calls, [], 'an invalid name must not write');
  assert.equal(getAllByRole(view.container, 'dialog').length, 1, 'the popover stays open');
  // Fixing the input clears the hint; confirming then writes.
  await type(dialog.querySelector('input'), 'Beta');
  assert.equal(getAllByRole(view.container, 'alert').length, 0, 'the hint disappears once the name becomes valid');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.deepEqual(calls, [['createScheme', 'Beta']]);
  await view.unmount();
});

test('empty and too-long names: inline hints, no write', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '新建');

  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.equal(getByRole(view.container, 'alert').textContent, zhDict.schemeNameHintEmpty, 'empty immediately hints');
  assert.deepEqual(calls, []);

  await type(dialog.querySelector('input'), 'x'.repeat(41));
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.equal(getByRole(view.container, 'alert').textContent, zhDict.schemeNameHintLong);
  assert.deepEqual(calls, []);
  assert.equal(getAllByRole(view.container, 'dialog').length, 1);
  await view.unmount();
});

test('create popover: 取消, Escape and outside mousedown close without writing', async () => {
  for (const close of ['cancel', 'escape', 'outside']) {
    const { view, calls } = await mountSection(multiPage, zhDict);
    const dialog = await openPopover(view, '新建');
    await type(dialog.querySelector('input'), '不会被创建');
    if (close === 'cancel') await click(getByRole(dialog, 'button', { name: zhDict.schemeCancel }));
    if (close === 'escape') await press(dialog.querySelector('input'), 'Escape');
    if (close === 'outside') await mouseDown(dom.document.body);
    assert.deepEqual(calls, [], `${close} must not write`);
    assert.equal(getAllByRole(view.container, 'dialog').length, 0, `${close} closes the popover`);
    await view.unmount();
  }
});

test('新建 works on the factory scheme page too', async () => {
  const { view, calls } = await mountSection(factoryPage, zhDict);
  const dialog = await openPopover(view, '新建');
  await type(dialog.querySelector('input'), '第一个方案');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.deepEqual(calls, [['createScheme', '第一个方案']]);
  await view.unmount();
});

// ── rename popover ──────────────────────────────────────────────────────────

test('重命名 prefills the current name and writes renameScheme with the new name', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '重命名');
  const input = dialog.querySelector('input');
  assert.equal(input.value, '写代码', 'the stored name is prefilled');
  assert.equal(document.activeElement, input);
  await type(input, '写代码2.0');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.deepEqual(calls, [['renameScheme', 'a', '写代码2.0']], 'targets the current scheme id');
  assert.equal(getAllByRole(view.container, 'dialog').length, 0);
  await view.unmount();
});

test('rename to a duplicate shows the hint and writes nothing; cancel discards', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '重命名');
  const input = dialog.querySelector('input');
  await type(input, 'ALPHA');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeConfirm }));
  assert.equal(getByRole(view.container, 'alert').textContent, zhDict.schemeNameHintDuplicate);
  assert.deepEqual(calls, []);
  await click(getByRole(dialog, 'button', { name: zhDict.schemeCancel }));
  assert.deepEqual(calls, [], 'cancel discards without writing');
  await view.unmount();
});

// ── delete popover ──────────────────────────────────────────────────────────

test('删除 asks for confirmation with the scheme name, then writes deleteScheme', async () => {
  const { view, calls } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '删除');
  assert.ok(dialog.textContent.includes('「写代码」'), 'the confirmation names the scheme');
  assert.equal(document.activeElement.getAttribute('name') ?? '', '', 'no name collision');
  assert.equal(document.activeElement.tagName, 'BUTTON');
  assert.equal(document.activeElement.textContent, zhDict.schemeDeleteConfirm, 'focus lands on the confirm button');
  await click(getByRole(dialog, 'button', { name: zhDict.schemeDeleteConfirm }));
  assert.deepEqual(calls, [['deleteScheme', 'a']]);
  assert.equal(getAllByRole(view.container, 'dialog').length, 0);
  await view.unmount();
});

test('delete confirmation can be cancelled (取消 / Escape / outside) without writing', async () => {
  for (const close of ['cancel', 'escape', 'outside']) {
    const { view, calls } = await mountSection(multiPage, zhDict);
    const dialog = await openPopover(view, '删除');
    if (close === 'cancel') await click(getByRole(dialog, 'button', { name: zhDict.schemeCancel }));
    if (close === 'escape') await press(getByRole(dialog, 'button', { name: zhDict.schemeDeleteConfirm }), 'Escape');
    if (close === 'outside') await mouseDown(dom.document.body);
    assert.deepEqual(calls, [], `${close} must not delete`);
    assert.equal(getAllByRole(view.container, 'dialog').length, 0);
    await view.unmount();
  }
});

test('ticket 29: the delete confirm button carries the danger-solid variant; cancel stays ghost', async () => {
  const { view } = await mountSection(multiPage, zhDict);
  const dialog = await openPopover(view, '删除');
  assert.ok(dialog.classList.contains(`${T.pluginId}-dialog`), 'the popover keeps the anchored -dialog form');
  const confirmBtn = getByRole(dialog, 'button', { name: zhDict.schemeDeleteConfirm });
  const cancelBtn = getByRole(dialog, 'button', { name: zhDict.schemeCancel });
  assert.ok(confirmBtn.classList.contains(`${T.pluginId}-btndanger`), 'confirm button: -btndanger variant');
  assert.ok(cancelBtn.classList.contains(`${T.pluginId}-btn`), 'cancel stays the ghost -btn');
  assert.equal(cancelBtn.classList.contains(`${T.pluginId}-btndanger`), false, 'cancel is not danger');
  await view.unmount();
});

// ── disabled buttons on the factory scheme ──────────────────────────────────

test('on 默认 the rename and delete buttons are disabled; on a custom scheme they are live', async () => {
  const factoryView = await mountSection(factoryPage, zhDict);
  assert.equal(getByRole(factoryView.view.container, 'button', { name: '重命名' }).disabled, true);
  assert.equal(getByRole(factoryView.view.container, 'button', { name: '删除' }).disabled, true);
  assert.equal(getByRole(factoryView.view.container, 'button', { name: '新建' }).disabled, false);
  await factoryView.view.unmount();

  const { view, calls } = await mountSection(multiPage, zhDict);
  assert.equal(getByRole(view.container, 'button', { name: '重命名' }).disabled, false);
  assert.equal(getByRole(view.container, 'button', { name: '删除' }).disabled, false);
  // And the dropdown trigger is enabled in both cases (covered above) —
  // here just re-assert the switch target row.
  assert.deepEqual(calls, []);
  await view.unmount();
});

// ── factory badge (ticket 27) ───────────────────────────────────────────────

test('factory scheme: 默认 badge rides the action cluster right after the dropdown', async () => {
  const { view } = await mountSection(factoryPage, zhDict);
  const container = view.container;
  const trigger = getByRole(container, 'button', { name: zhDict.schemeLabel });
  const acts = trigger.closest('[class*="-pacts"]');
  const badge = acts.querySelector('[class*="-chip"]');
  assert.ok(badge, 'the factory scheme shows the 默认 badge');
  assert.equal(badge.textContent, zhDict.schemeNameDefault, 'badge copy shares the dropdown factory-label key (schemeNameDefault)');
  assert.equal(badge.previousElementSibling, trigger.closest('[class*="-menu"]'), 'the badge follows the dropdown');
  await view.unmount();
});

test('custom scheme: no 默认 badge in the action cluster', async () => {
  const { view } = await mountSection(multiPage, zhDict);
  const trigger = getByRole(view.container, 'button', { name: zhDict.schemeLabel });
  const acts = trigger.closest('[class*="-pacts"]');
  assert.equal(acts.querySelector('[class*="-chip"]'), null, 'non-factory schemes carry no badge');
  await view.unmount();
});

// ── apply()-level wiring: actions plan and perform real writes ──────────────

function makeFakeForm(initialState) {
  let state = initialState;
  let revision = initialState.revision ?? 0;
  const listeners = new Set();
  const calls = { mutate: [] };
  let forcedFailure = false;
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    calls,
    getSnapshot: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setReady(value) {
      state = { status: 'ready', value, revision: (revision += 1) };
      notify();
    },
    setUnavailable() {
      state = { status: 'unavailable' };
      notify();
    },
    async mutate(ops, rev) {
      calls.mutate.push({ ops, rev });
      if (forcedFailure) {
        forcedFailure = false;
        throw new Error('simulated write failure');
      }
      if (state.status !== 'ready') throw new Error('form not ready');
      if (rev !== state.revision) {
        throw new Error(`version fence: expected revision ${state.revision}, got ${rev}`);
      }
      const value = structuredClone(state.value);
      for (const operation of ops) {
        assert.equal(operation.op, 'set');
        let target = value;
        for (const key of operation.path.slice(0, -1)) target = target[key];
        target[operation.path[operation.path.length - 1]] = structuredClone(operation.value);
      }
      state = { status: 'ready', value, revision: (revision += 1) };
      notify();
      return value;
    },
    failNextMutate() {
      forcedFailure = true;
    },
  };
}

function makeFakeCtx(form, t) {
  const calls = { localeRegister: [], slotInject: [], slotRegister: [], events: {}, effects: [] };
  const ctx = {
    effect(fn, name) {
      calls.effects.push(name ?? null);
      return fn();
    },
    on(event, fn) {
      (calls.events[event] ??= []).push(fn);
      return () => {
        const arr = calls.events[event];
        const index = arr.indexOf(fn);
        if (index !== -1) arr.splice(index, 1);
      };
    },
    locale: {
      register(ns, dicts) {
        calls.localeRegister.push([ns, dicts]);
        return () => {};
      },
      bind() {
        return t;
      },
    },
    configForms: {
      get: () => form,
    },
    slots: {
      inject(slot, register) {
        calls.slotInject.push(slot);
        return register();
      },
      register(options, component) {
        calls.slotRegister.push({ options, component });
        return () => calls.slotRegister.pop();
      },
    },
  };
  const face = () => calls.slotRegister[0].options.inject();
  return { ctx, calls, face };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function wiredPlugin(initialValue) {
  const form = makeFakeForm({ status: 'ready', value: initialValue ?? multiSchemeConfig(), revision: 1 });
  const { ctx, face } = makeFakeCtx(form, makeT(zhDict));
  mod.apply(ctx);
  await tick();
  const actions = face().actions;
  const page = () => face().hooks.page.getSnapshot();
  return { form, actions, page };
}

test('selectScheme writes only the activeScheme field through the form', async () => {
  const { form, actions } = await wiredPlugin();
  actions.selectScheme('default');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops, [{ op: 'set', path: ['activeScheme'], value: 'default' }]);
  assert.equal(form.getSnapshot().value.activeScheme, 'default', 'the form folded the write in');
});

test('createScheme writes schemes + activeScheme in one revision and switches the page', async () => {
  // Make the active scheme (写代码) actually different from the factory one so
  // the copy proves it copied the ACTIVE scheme, not the factory default.
  const variant = T.applyAction(multiSchemeConfig(), { type: 'toggleSpecialist', agent: 'explorer', value: false });
  const { form, actions, page } = await wiredPlugin(variant);
  actions.createScheme('新方案');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes'], ['activeScheme']]);
  const value = form.getSnapshot().value;
  assert.deepEqual(value.schemes.map((scheme) => scheme.id), ['default', 'a', 'b', 'scheme-1']);
  assert.equal(value.schemes[3].name, '新方案');
  assert.equal(value.schemes[1].specialists.explorer.enabled, false, 'the source (写代码) is untouched');
  assert.equal(value.schemes[0].specialists.explorer.enabled, true, 'the factory default still differs');
  assert.equal(value.schemes[3].specialists.explorer.enabled, false, 'the copy mirrors the scheme that was active');
  assert.equal(value.activeScheme, 'scheme-1');
  assert.equal(page().schemeName, '新方案', 'the derived page follows the new active scheme');
  assert.equal(page().reloadNotice, false, 'our own write never flashes the reload notice');
});

test('renameScheme writes only schemes; the selection is unchanged', async () => {
  const { form, actions, page } = await wiredPlugin();
  actions.renameScheme('a', '改名');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes']]);
  assert.equal(form.getSnapshot().value.schemes.find((scheme) => scheme.id === 'a').name, '改名');
  assert.equal(form.getSnapshot().value.activeScheme, 'a');
  assert.equal(page().schemeName, '改名');
});

test('deleteScheme of the current scheme writes the 默认 fallback in the same revision', async () => {
  const { form, actions, page } = await wiredPlugin();
  actions.deleteScheme('a');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes'], ['activeScheme']]);
  const value = form.getSnapshot().value;
  assert.deepEqual(value.schemes.map((scheme) => scheme.id), ['default', 'b']);
  assert.equal(value.activeScheme, 'default', 'deleting the current scheme falls back to 默认');
  assert.equal(page().schemeName, '默认');
  assert.equal(page().schemeIsFactory, true);
});

test('deleteScheme of a NON-current scheme keeps the selection', async () => {
  const { form, actions } = await wiredPlugin();
  actions.selectScheme('b');
  await tick();
  actions.deleteScheme('a');
  await tick();
  assert.equal(form.calls.mutate.length, 2);
  const value = form.getSnapshot().value;
  assert.equal(value.activeScheme, 'b', 'selection unchanged');
  assert.deepEqual(value.schemes.map((scheme) => scheme.id), ['default', 'b']);
});

test('invalid scheme actions never reach the form', async () => {
  const { form, actions } = await wiredPlugin();
  actions.deleteScheme('default'); // factory protection
  actions.createScheme('ALPHA'); // duplicate case-insensitive
  actions.createScheme('   '); // empty after trim
  actions.renameScheme('default', 'X'); // factory rename
  actions.renameScheme('ghost', 'X'); // unknown id
  actions.selectScheme('ghost'); // unknown id
  await tick();
  assert.deepEqual(form.calls.mutate, [], 'no write for any invalid action');
});

test('a failed scheme write does not wedge the section; later external change shows the notice', async () => {
  const { form, actions, page } = await wiredPlugin();
  form.failNextMutate();
  actions.createScheme('会失败');
  await tick();
  assert.equal(form.getSnapshot().value.schemes.length, 3, 'the failed write was not applied');
  // Our own write counter must have recovered: an external revision bump now
  // shows the reload notice (pendingOwnWrites is back to 0).
  const bumped = T.applyAction(form.getSnapshot().value, { type: 'toggleMaster', value: false });
  form.setReady(bumped);
  await tick();
  assert.equal(page().reloadNotice, true, 'the external change is announced after the failed write');
  // And the section still works: a valid create goes through.
  actions.createScheme('恢复');
  await tick();
  assert.equal(form.getSnapshot().value.schemes.length, 4, 'writes resume after the failure');
});

test('an external schemes change (not our own) re-derives the page with a notice', async () => {
  const { form, actions, page } = await wiredPlugin();
  const renamed = T.applyAction(form.getSnapshot().value, { type: 'renameScheme', id: 'b', name: 'Renamed outside' });
  form.setReady(renamed);
  await tick();
  assert.equal(page().reloadNotice, true);
  assert.equal(page().schemes.find((scheme) => scheme.id === 'b').label, 'Renamed outside', 'the dropdown list reflects the external change');
  // Acting on our own after the notice retires it.
  actions.selectScheme('b');
  await tick();
  assert.equal(page().reloadNotice, false, 'starting one of our own writes retires the notice');
});
