// Delegation trunk tests (ticket 06, layer A: fake-host objects).
//
// Covers the full delegation seam with plain-object hosts: the specialist
// catalog and prompts (specialists.js), the pure selectors over the live
// config (enabledSpecialists / delegationLive / isParentless), the wiring
// (wireDelegation: inject + agent/created branches), and the `orchestrator`
// tool (schema shape, spawn spec, name-collision retry, graceful degradation).
//
// NOTE: the host-module hook MUST be imported first, and every module with
// bare-specifier host dependencies (index.js → @deepseek-ai/schemastery,
// delegation.js → @deepseek-ai/dsh-tools, config.js → schemastery) must be
// imported DYNAMICALLY afterwards (same pattern as host-half.test.js):
// static-import resolution of the whole graph happens at link time, before
// the hook module is evaluated, so a static import would bypass the hooks.

import './helpers/host-module-hook.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import { makePluginCtx } from './helpers/plugin-ctx.js';

const { Config } = await import('../index.js');
const { AGENT_IDS } = await import('../config.js');
const { SPECIALISTS, buildRoutingText, buildSpecialistPrompt } = await import('../specialists.js');
const {
  DELEGATE_TOOL_NAME,
  createDelegateTool,
  delegationLive,
  enabledSpecialists,
  isParentless,
  wireDelegation,
} = await import('../delegation.js');

// ---------------------------------------------------------------------------
// Fake hosts

/** Live-config stub with the same `.get()` accessors the volatile Config has. */
function configStub({ master = true, enabledIds = [...AGENT_IDS], schemeExists = true } = {}) {
  return {
    enabled: { get: () => master },
    activeScheme: { get: () => (schemeExists ? 'default' : 'missing-scheme') },
    schemes: {
      get: () => [
        {
          id: 'default',
          name: '',
          specialists: Object.fromEntries(
            AGENT_IDS.map((id) => [
              id,
              { enabled: enabledIds.includes(id), model: 'inherit', effort: 'default', externalTools: 'all' },
            ]),
          ),
        },
      ],
    },
  };
}

// makePluginCtx lives in test/helpers/plugin-ctx.js: declaration-driven fake
// plugin context — it provides ONLY the services index.js declares in
// `inject`, mirroring the real host's inject guard (retro 2026-12-10).

/** Agent fake: records tool + section registrations on its own scope. */
function makeAgent({ id = 'agent-main', parentless = true, providers = new Set(['spawn']) } = {}) {
  const attached = { tools: [], sections: [], unregistered: false, specs: [] };
  const agent = {
    id,
    session: { header: parentless ? {} : { parentSession: 'parent-1', origin: 'subagent' } },
    ctx: {
      // Agent-scope services the surface attach itself reads. `subagents`
      // stays present because REAL agents carry scope services, but the
      // wiring never consults it: the live gate reads the plugin-level
      // capture (declared inject; agent-scoped reads are inject-guarded).
      subagents: {
        getProvider: (name) => (providers.has(name) ? { name } : undefined),
        async startActivation(spec) {
          attached.specs.push(spec);
          return { childId: spec.childId, name: spec.name };
        },
      },
      tools: {
        register: (tool) => {
          attached.tools.push(tool);
          attached.unregistered = false;
          return () => {
            attached.unregistered = true;
          };
        },
      },
      systemPrompt: {
        getSectionOrder: (name) => ({ TOOL_SUBAGENT: 2800, DEPLOYMENT_PERSONA_PREFIX: 0 })[name],
        section: (section) => (attached.sections.push(section), () => {}),
      },
      effect: (fn) => fn(),
    },
    attached,
  };
  return agent;
}

/**
 * Parent-agent fake emulating the real host's execute realm: cordis rejects
 * service property access from realms that hold no inject grant, so reading
 * `parent.ctx.subagents` inside a tool execute throws `cannot get property
 * "subagents" without inject` (observed live, 2026-12-10 — the first host run
 * attached the tool fine but every delegation died at spawn). The registry the
 * wiring captured at attach time comes back separately as `registry`; any code
 * path that re-reads parent.ctx fails right here instead of only on the host.
 * `startActivation` emulates the host's sibling-name reservation: a name
 * already used by this parent rejects with DUPLICATE_AGENT_NAME. Each spawn
 * also returns a `SubagentActivation.result` promise (ticket 16 seam,
 * dsh-subagent types.ts:49-66) that the test settles via the parallel
 * `results` array — `results[i].resolve({ stopReason: 'error' })` emulates a
 * runtime-failed child (the host resolves it only after the settlement
 * notice, which these tests need not emulate: the plugin never reads the
 * notice, only the result).
 */
function makeParent() {
  const used = new Set();
  const specs = [];
  const results = [];
  const registry = {
    async startActivation(spec) {
      specs.push(spec);
      if (used.has(spec.name)) {
        throw Object.assign(new Error(`agent name "${spec.name}" is already used`), {
          code: 'DUPLICATE_AGENT_NAME',
        });
      }
      used.add(spec.name);
      const settle = Promise.withResolvers();
      results.push(settle);
      return { childId: spec.childId, name: spec.name, result: settle.promise };
    },
  };
  const agent = {
    id: 'main-1',
    session: { header: {} },
    ctx: {
      get subagents() {
        throw new Error('cannot get property "subagents" without inject');
      },
    },
  };
  return { agent, specs, results, registry };
}

/** Standalone delegation bookkeeping for tool-level tests. */
function stubDelegation() {
  const pending = new Map();
  const names = new Map();
  return {
    pending,
    reserveChild: (id, code) => pending.set(id, code),
    releaseChild: (id) => pending.delete(id),
    takenNames: (parentId) => names.get(parentId),
    rememberName: (parentId, name) => {
      let set = names.get(parentId);
      if (set === undefined) names.set(parentId, (set = new Set()));
      set.add(name);
    },
  };
}

// ---------------------------------------------------------------------------
// Catalog and prompts (specialists.js)

test('catalog: the five specialists with codes, zh names and read-only flags', () => {
  assert.deepEqual(Object.keys(SPECIALISTS), AGENT_IDS);
  assert.deepEqual(
    AGENT_IDS.map((id) => SPECIALISTS[id].name),
    ['侦察', '顾问', '设计', '修复', '观察'],
  );
  assert.deepEqual(
    AGENT_IDS.filter((id) => SPECIALISTS[id].readOnly),
    ['explorer', 'oracle', 'observer'],
    'explorer/oracle/observer are read-only; designer/fixer may change files',
  );
  for (const specialist of Object.values(SPECIALISTS)) {
    assert.match(specialist.duty, /\.$/, 'each duty sentence is self-contained English');
  }
});

test('prompts: role text, file rules by read-only flag, return convention, no leftover placeholders', () => {
  for (const code of AGENT_IDS) {
    const prompt = buildSpecialistPrompt(code);
    assert.ok(prompt.startsWith(`You are ${SPECIALISTS[code].name === '设计' ? 'a Designer' : code.charAt(0).toUpperCase() + code.slice(1)}`), `${code} prompt opens with its role`);
    if (SPECIALISTS[code].readOnly) {
      assert.ok(prompt.includes('READ-ONLY: inspect and report; do not modify files.'));
      assert.ok(!prompt.includes('dry-run first'), `${code} must not carry the writable rule`);
    } else {
      assert.ok(prompt.includes('verify the target set and quote paths; dry-run first when practical.'));
    }
    assert.ok(prompt.includes('## Returning Results'));
    assert.ok(prompt.includes('主智能体'));
    assert.ok(!prompt.includes('${'), `${code} prompt must have every placeholder substituted`);
  }
});

test('fixer prompt: @designer handoff replaced by a caller-decides note', () => {
  const prompt = buildSpecialistPrompt('fixer');
  assert.ok(!prompt.includes('@designer'), 'DSH subagents cannot address each other');
  assert.ok(prompt.includes('should go to design (designer)'));
  assert.ok(prompt.includes('decides any follow-up'));
});

test('buildSpecialistPrompt throws on an unknown specialist code', () => {
  assert.throws(() => buildSpecialistPrompt('nosuch'), /unknown specialist/);
});

test('routing text: lists enabled specialists with duties and read-only markers; stays compact', () => {
  assert.equal(buildRoutingText([]), '');
  const enabled = enabledSpecialists(configStub({ enabledIds: ['explorer', 'designer', 'observer'] }));
  const text = buildRoutingText(enabled);
  assert.ok(text.includes('`explorer` (read-only)'));
  assert.ok(text.includes('`designer` (may change files)'));
  assert.ok(text.includes('`observer` (read-only)'));
  assert.ok(!text.includes('`oracle`'), 'disabled specialists stay out of the routing section');
  assert.ok(text.includes('self-contained'));
  assert.ok(text.includes('full file path'));
  assert.ok(text.includes('completion notice'));
  assert.ok(text.includes('Precedence:'), 'shared precedence clause is present (ticket 32)');
  assert.ok(text.includes('inheritContext'), 'issue 03: the fork continuation note names the schema field');
  assert.ok(text.includes('pipeline'), 'issue 03: the pipeline note is present');
  // Issue 03 recalibrated: the gate was set at 2000 (~420 tokens) before the
  // two capability notes joined the shared section; the 3-specialist fixture
  // now lands just above 2.2K chars (~470 tokens). Kept as a hard trip-wire
  // against prompt creep, not as a soft budget.
  assert.ok(text.length < 2300, `routing section must stay compact after the discipline lines (got ${text.length} chars)`);
});

test('routing text: delegation strategy tiers swap only the propensity paragraph (ADR 0005)', () => {
  const enabled = enabledSpecialists(configStub({ enabledIds: ['explorer', 'designer'] }));
  const byTier = {
    conservative: buildRoutingText(enabled, false, 'conservative'),
    balanced: buildRoutingText(enabled, false, 'balanced'),
    aggressive: buildRoutingText(enabled, false, 'aggressive'),
  };
  assert.ok(byTier.conservative.includes('Delegate when the work matches'), 'conservative keeps its original sentence');
  assert.ok(byTier.balanced.includes('Delegation is the default action'), 'balanced makes delegation the default');
  assert.ok(byTier.aggressive.includes('Delegate first'), 'aggressive delegates first');
  assert.ok(byTier.aggressive.includes('stay with you'), 'aggressive keeps its confirmation-request guardrail');
  assert.ok(!byTier.conservative.includes('Triggers:'), 'conservative carries no trigger map');
  for (const tier of ['balanced', 'aggressive']) {
    assert.ok(byTier[tier].includes('Triggers:'), `${tier} carries the trigger map`);
  }
  for (const tier of ['conservative', 'balanced', 'aggressive']) {
    assert.ok(byTier[tier].includes('read-only)'), `${tier} keeps the specialist roster`);
  }
  for (const tier of ['conservative', 'balanced', 'aggressive']) {
    assert.ok(byTier[tier].includes('who runs which checks'), `${tier} carries the validation-owner clause`);
    assert.ok(byTier[tier].includes('Treat completion notices as claims'), `${tier} carries the acceptance discipline`);
    assert.ok(byTier[tier].includes('Consensus review'), `${tier} carries the consensus recipe`);
    assert.ok(byTier[tier].includes('Precedence:'), `${tier} carries the routing precedence clause`);
  }
  assert.equal(buildRoutingText(enabled, false, 'loud'), byTier.balanced, 'unknown tiers normalize to balanced');
  assert.equal(buildRoutingText(enabled, false, undefined), byTier.balanced, 'missing tier falls back to balanced');
});

test('routing text: the escape-hatch note flips with 专家委派优先 (ticket 01 G4, widened 2026-12-20)', () => {
  const enabled = enabledSpecialists(configStub({ enabledIds: ['explorer'] }));
  const on = buildRoutingText(enabled, true, 'balanced');
  const off = buildRoutingText(enabled, false, 'balanced');
  assert.ok(on.includes('Precedence:') && off.includes('Precedence:'), 'precedence clause is shared by both branches (ticket 32)');
  assert.ok(on.includes('turned off here by design'), 'mask on: names the three masked spawn tools');
  assert.ok(on.includes('subagent_fork') && on.includes('workflow'), 'mask on: names all three hidden tools');
  assert.ok(!on.includes('open-ended delegation'), 'mask on: no generic-tool note');
  assert.ok(off.includes('open-ended delegation'), 'mask off: notes that the generic tools remain');
  assert.ok(!off.includes('turned off here by design'), 'mask off: no masking claim');
});

// ---------------------------------------------------------------------------
// Pure selectors over the live config

test('enabledSpecialists: defaults enable all five, in AGENT_IDS order', () => {
  const resolved = Config(undefined);
  assert.deepEqual(
    enabledSpecialists(resolved).map((s) => s.code),
    AGENT_IDS,
  );
});

test('enabledSpecialists: honors per-specialist enabled flags and ignores unknown ids', () => {
  const resolved = Config({
    schemes: [
      {
        id: 'default',
        specialists: { explorer: { enabled: false }, bogus: { enabled: true } },
      },
    ],
  });
  assert.deepEqual(
    enabledSpecialists(resolved).map((s) => s.code),
    ['oracle', 'designer', 'fixer', 'observer'],
  );
});

test('enabledSpecialists: a dangling active scheme falls back to the factory defaults', () => {
  // normalizeConfig repairs an unknown activeScheme to the factory scheme, so
  // a dangling id means "factory defaults apply", not "nothing is delegated".
  assert.deepEqual(
    enabledSpecialists(configStub({ schemeExists: false })).map((s) => s.code),
    AGENT_IDS,
  );
  assert.deepEqual(enabledSpecialists(undefined), []);
});

test('delegationLive: master, at least one specialist, and the spawn provider are all required', () => {
  const subagents = { getProvider: (name) => (name === 'spawn' ? { name } : undefined) };
  assert.equal(delegationLive(configStub(), subagents), true);
  assert.equal(delegationLive(configStub({ master: false }), subagents), false);
  assert.equal(delegationLive(configStub({ enabledIds: [] }), subagents), false);
  assert.equal(delegationLive(configStub(), undefined), false);
  assert.equal(delegationLive(configStub(), { getProvider: () => undefined }), false);
  assert.equal(delegationLive(configStub(), {}), false);
});

test('isParentless: the session header decides', () => {
  assert.equal(isParentless(makeAgent({ parentless: true })), true);
  assert.equal(isParentless(makeAgent({ parentless: false })), false);
  assert.equal(isParentless(undefined), true);
});

// ---------------------------------------------------------------------------
// Wiring (wireDelegation)

test('wireDelegation: returns null when the context cannot support wiring', () => {
  assert.equal(wireDelegation({}, configStub()), null, 'no inject');
  assert.equal(wireDelegation(undefined, configStub()), null);
  const { ctx } = makePluginCtx();
  assert.equal(wireDelegation(ctx, undefined), null, 'no config');
});

test('wireDelegation: without on/effect it returns null', () => {
  const injects = [];
  const ctx = {
    inject(names, callback) {
      injects.push([...names]);
      return callback({ effect: (fn) => fn() });
    },
  };
  assert.equal(wireDelegation(ctx, configStub()), null, 'no event API, no wiring');
  assert.deepEqual(injects, [], 'nothing is injected from the profile root');
});

test('wireDelegation: the subagents service comes from the plugin context (declared inject)', () => {
  // index.js declares `inject = ['subagents', 'llm']`, so cordis resolves
  // both onto the module context before apply runs (the dsh-tool-subagent
  // pattern). Reading the service off agent.ctx instead is rejected by the
  // inject guard on the real host — probed live 2026-12-10: every
  // agent/created hit the not-live early return and no session ever received
  // the tool. The listener is still up as soon as the plugin loads.
  const { ctx, state } = makePluginCtx();
  wireDelegation(ctx, configStub());
  assert.deepEqual(state.injects, [], 'wireDelegation itself injects nothing');
  assert.equal(state.handlers.has('agent/created'), true);
});

test('wireDelegation: a session without the spawn provider attaches nothing', () => {
  const { ctx } = makePluginCtx({ providers: new Set() });
  wireDelegation(ctx, configStub());
  const agent = makeAgent({ providers: new Set() });
  ctx.emit('agent/created', { agent });
  assert.equal(agent.attached.tools.length, 0, 'delegationLive is false without spawn');
  assert.equal(agent.attached.sections.length, 0);
});

test('agent/created: a parent-less session gets orchestrator plus the routing section', () => {
  const { ctx } = makePluginCtx();
  const config = configStub({ enabledIds: ['explorer', 'fixer'] });
  wireDelegation(ctx, config);
  const agent = makeAgent();
  ctx.emit('agent/created', { agent });

  assert.equal(agent.attached.tools.length, 1);
  assert.equal(agent.attached.tools[0].name, DELEGATE_TOOL_NAME);

  assert.equal(agent.attached.sections.length, 1);
  const section = agent.attached.sections[0];
  assert.equal(section.name, 'slim:delegation');
  assert.equal(section.order, 2801, 'immediately after the built-in subagent tool section');
  assert.equal(section.interpolate, false);
  assert.equal(typeof section.text, 'function', 'routing text re-reads the live config');
  const text = section.text();
  assert.ok(text.includes('`explorer`'));
  assert.ok(text.includes('`fixer`'));
  assert.ok(!text.includes('`oracle`'));
});

test('agent/created: master off or no specialists enabled attaches nothing', () => {
  for (const config of [configStub({ master: false }), configStub({ enabledIds: [] })]) {
    const { ctx } = makePluginCtx();
    wireDelegation(ctx, config);
    const agent = makeAgent();
    ctx.emit('agent/created', { agent });
    assert.equal(agent.attached.tools.length, 0, 'no tool while delegation is off');
    assert.equal(agent.attached.sections.length, 0, 'no routing section while delegation is off');
  }
});

test('agent/created: a delegated child spawned by someone else gets nothing', () => {
  const { ctx } = makePluginCtx();
  wireDelegation(ctx, configStub());
  const agent = makeAgent({ parentless: false });
  ctx.emit('agent/created', { agent });
  assert.equal(agent.attached.tools.length, 0);
  assert.equal(agent.attached.sections.length, 0);
});

test('agent/created: a plugin-spawned child gets exactly the specialist role section', () => {
  const { ctx } = makePluginCtx();
  const delegation = wireDelegation(ctx, configStub());
  delegation.reserveChild('slim-abc', 'oracle');
  const agent = makeAgent({ id: 'slim-abc', parentless: false });
  ctx.emit('agent/created', { agent });

  assert.equal(agent.attached.tools.length, 0, 'children get no delegation tool');
  assert.equal(agent.attached.sections.length, 1);
  const section = agent.attached.sections[0];
  assert.equal(section.name, 'slim:specialist');
  assert.equal(section.order, 1, 'right after the deployment persona prefix');
  assert.equal(section.interpolate, false);
  assert.equal(typeof section.text, 'string');
  assert.ok(section.text.includes('You are Oracle'));
  assert.ok(section.text.includes('READ-ONLY: inspect and report; do not modify files.'));
  assert.ok(!section.text.includes('${'));
});

test('agent/created: the pending child id is consumed after matching', () => {
  const { ctx } = makePluginCtx();
  const delegation = wireDelegation(ctx, configStub());
  delegation.reserveChild('slim-abc', 'oracle');
  ctx.emit('agent/created', { agent: makeAgent({ id: 'slim-abc', parentless: false }) });
  // A second creation reusing the id is treated as an unrelated agent: with a
  // parent it would get nothing — here it is parent-less, so it gets the main
  // surface, proving the pending entry no longer matches it.
  const second = makeAgent({ id: 'slim-abc', parentless: true });
  ctx.emit('agent/created', { agent: second });
  assert.equal(second.attached.tools.length, 1);
  assert.equal(second.attached.sections[0].name, 'slim:delegation');
});

test('agent/created: mid-session master-off removes the tool, master-on restores it', () => {
  let master = true;
  const config = {
    enabled: { get: () => master },
    activeScheme: { get: () => 'default' },
    schemes: {
      get: () => [
        {
          id: 'default',
          name: '',
          specialists: Object.fromEntries(
            AGENT_IDS.map((id) => [
              id,
              { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' },
            ]),
          ),
        },
      ],
    },
  };
  const { ctx, state } = makePluginCtx();
  wireDelegation(ctx, config);
  const agent = makeAgent();
  ctx.emit('agent/created', { agent });
  assert.equal(agent.attached.tools.length, 1, 'surface attached while delegation is live');

  // Master off → the volatile-update sync unregisters the tool from the live
  // scope (the host DSL supports it; see delegation.js attachParentSurface).
  master = false;
  ctx.emit('loader/volatile-update', {});
  assert.equal(agent.attached.tools.length, 1, 'the tool object is not re-created');
  assert.equal(agent.attached.unregistered, true, 'the registration disposer ran');

  // Unrelated volatile writes (master still off) do not re-fire the disposer.
  ctx.emit('loader/volatile-update', {});
  assert.equal(agent.attached.unregistered, true);
  // The section never detaches; its text just goes quiet while off.
  assert.equal(agent.attached.sections.length, 1);
  assert.equal(agent.attached.sections[0].text(), '');

  // Master on again → the same session gets the tool back.
  master = true;
  ctx.emit('loader/volatile-update', {});
  assert.equal(agent.attached.unregistered, false, 'the tool re-registers on the same scope');
  assert.equal(agent.attached.tools[agent.attached.tools.length - 1].name, DELEGATE_TOOL_NAME);

  // While off the section stayed registered with a quiet text; live again it
  // contributes the routing text.
  assert.equal(agent.attached.sections.length, 1);
  assert.ok(agent.attached.sections[0].text().includes('`explorer`'));
});

test('agent/created: volatile-update without a live-surface flip is a no-op', () => {
  const { ctx } = makePluginCtx();
  wireDelegation(ctx, configStub());
  const agent = makeAgent();
  ctx.emit('agent/created', { agent });
  assert.equal(agent.attached.tools.length, 1);
  // A schemes edit while delegation stays live must not touch the tool.
  ctx.emit('loader/volatile-update', {});
  assert.equal(agent.attached.unregistered, false);
});

// ---------------------------------------------------------------------------
// The orchestrator tool

test('tool schema: agent required, task optional for pipelines, fork/pipeline params compile, per-value duty descriptions survive compilation', () => {
  const tool = createDelegateTool({
    config: configStub(),
    delegation: stubDelegation(),
    liveNow: () => true,
  });
  assert.equal(tool.name, DELEGATE_TOOL_NAME);
  assert.match(tool.description, /specialist/);

  const parameters = tool.parameters;
  assert.equal(parameters.type, 'object', 'defineTool compiles the implicit parameter map to an object schema');
  assert.deepEqual(parameters.required, ['agent'], 'task is optional so pipeline-only calls validate');
  const { agent, task, cwd, inheritContext, pipeline } = parameters.properties;
  assert.ok(Array.isArray(agent.oneOf));
  assert.deepEqual(
    agent.oneOf.map((branch) => branch.const),
    AGENT_IDS,
  );
  for (const branch of agent.oneOf) {
    assert.equal(branch.type, 'string');
    assert.equal(branch.description, SPECIALISTS[branch.const].duty, 'each enum value carries its duty sentence');
  }
  assert.match(task.description, /self-contained/i);
  assert.match(task.description, /pipeline/i, 'task description states when it may be omitted');
  assert.equal(inheritContext.type, 'boolean');
  assert.ok(inheritContext.description, 'inheritContext carries a description');
  assert.equal(pipeline.type, 'object');
  assert.equal(pipeline.additionalProperties, false, 'nested pipeline object must be closed');
  assert.deepEqual(pipeline.required, ['stages']);
  const stageSchema = pipeline.properties.stages.items;
  assert.equal(stageSchema.type, 'object');
  assert.equal(stageSchema.additionalProperties, false);
  assert.deepEqual(stageSchema.required, ['agent', 'task']);
  assert.ok(!parameters.required.includes('cwd'), 'cwd is optional');
  assert.equal(cwd.required, undefined);

  assert.ok(tool.output?.schema, 'the tool definition carries an output schema');
  const out = tool.output.schema;
  assert.equal(out.type, 'object');
  assert.equal(out.additionalProperties, false);
  // Compilation lifts per-property required flags onto the object's required
  // array (scalars keep only type + annotations).
  assert.deepEqual(out.required, ['agent', 'subagent', 'model', 'note', 'pipeline']);
  for (const key of ['agent', 'subagent', 'model', 'note']) {
    assert.equal(out.properties[key].type, 'string', `output.${key} is a string`);
    assert.ok(out.properties[key].description, `output.${key} carries a description`);
  }
  assert.equal(out.properties.pipeline.type, 'boolean');
  assert.equal(out.properties.pipelineId.type, 'string');
  assert.equal(out.properties.stages.type, 'array');
  assert.equal(typeof tool.output.render, 'function');
  // The compiled wrapper validates args before delegating to the predicate.
  assert.equal(tool.isConcurrencySafe({ agent: 'explorer', task: 't' }), true);
  assert.equal(tool.isConcurrencySafe({}), false, 'invalid args are never concurrency-safe');
});

// ---------------------------------------------------------------------------
// Tickets 03/05: fork hand-offs and staged pipelines (issues 03/04)

test('execute: inheritContext forks through the fork provider and returns the fork receipt', async () => {
  const { agent, specs } = makeParent();
  const delegation = stubDelegation();
  // The real fork provider auto-names its cataloged children; emulate that.
  const forkRegistry = {
    async startActivation(spec) {
      specs.push(spec);
      return { childId: spec.childId, name: spec.name ?? `fork-${specs.length}`, result: Promise.withResolvers().promise };
    },
  };
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: forkRegistry });

  const result = await tool.execute(
    { agent: 'explorer', task: 'continue the auth investigation', inheritContext: true },
    { agent },
  );

  assert.equal(result.model, '跟随主会话（fork 继承父级路由）');
  assert.match(result.note, /一次性继承/);
  assert.equal(result.pipeline, false);
  assert.equal(result.subagent, 'fork-1');
  const spec = specs[0];
  assert.equal(spec.provider, 'fork', 'the spawn rides the host fork provider');
  assert.equal(spec.name, undefined, 'fork children take no ledger name');
  assert.equal(spec.delivery, 'parent');
  assert.equal(spec.agentOptions, undefined, 'fork = parent routing (ADR 0011): no agentOptions');
  assert.equal(spec.agentPreset, undefined);
  assert.equal(delegation.pending.size, 0, 'the reservation is released on the success path');
});

test('execute: a missing fork backend rejects with the host start error, reservation released', async () => {
  const { agent, specs } = makeParent();
  const delegation = stubDelegation();
  const brokenRegistry = {
    async startActivation(spec) {
      specs.push(spec);
      throw new Error('spawn provider "fork" is not registered');
    },
  };
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: brokenRegistry });

  await assert.rejects(
    tool.execute({ agent: 'oracle', task: 't', inheritContext: true }, { agent }),
    /fork/,
  );
  assert.equal(delegation.pending.size, 0, 'releaseChild ran on the failure path too');
});

test('execute: pipeline receipt returns at once; stages chain serially with the previous output injected', async () => {
  const { agent, specs, results, registry } = makeParent();
  const delegation = stubDelegation();
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: registry });

  const result = await tool.execute(
    { agent: 'explorer', pipeline: { stages: [{ agent: 'explorer', task: 'find' }, { agent: 'oracle', task: 'review' }] } },
    { agent },
  );

  assert.equal(result.pipeline, true);
  assert.match(result.pipelineId, /^pipe-/);
  assert.deepEqual(result.stages, ['explorer', 'oracle']);
  assert.match(result.note, /串行/);
  assert.equal(result.subagent, `(pipeline ${result.pipelineId})`);

  await waitFor(() => specs.length >= 1, 'the first stage spawned');
  assert.equal(specs[0].delivery, 'caller', 'intermediate stages stay caller-delivered');
  assert.equal(specs[0].name, undefined, 'intermediate stages take no catalog name');
  results[0].resolve({
    stopReason: 'completed',
    output: [{ type: 'reasoning', thinking: 'internal' }, { type: 'text', text: 'STAGE1-OUT' }],
  });

  await waitFor(() => specs.length >= 2, 'the second stage spawned');
  const second = specs[1];
  assert.equal(second.delivery, 'parent', 'the final stage delivers through the parent');
  assert.equal(second.name, 'oracle');
  assert.ok(second.prompt[0].text.startsWith('前一阶段的产出如下'), 'the stage prefix is present');
  assert.ok(second.prompt[0].text.includes('STAGE1-OUT'), 'the previous stage text rides into the next task');
  assert.ok(second.prompt[0].text.endsWith('review'), 'the stage task itself comes last');
  results[1].resolve({ stopReason: 'completed', output: [] });

  await waitFor(() => delegation.pending.size === 0, 'every reservation released');
  assert.equal(specs.length, 2, 'a fully completed pipeline sends no courier');
});

test('execute: pipeline validates stages semantically and guards task/pipeline exclusivity', async () => {
  const { agent, registry } = makeParent();
  const tool = createDelegateTool({
    config: configStub({ enabledIds: ['explorer'] }),
    delegation: stubDelegation(),
    liveNow: () => true,
    subagents: registry,
  });

  await assert.rejects(
    tool.execute({ agent: 'explorer', pipeline: { stages: [] } }, { agent }),
    /non-empty/,
  );
  await assert.rejects(
    tool.execute({ agent: 'explorer', pipeline: { stages: [{ agent: 'oracle', task: 't' }] } }, { agent }),
    /is not an enabled specialist/,
    'a disabled specialist cannot hide inside a stage list',
  );
  await assert.rejects(
    tool.execute({ agent: 'explorer', task: 't', pipeline: { stages: [{ agent: 'explorer', task: 'u' }] } }, { agent }),
    /mutually exclusive/,
  );
  await assert.rejects(
    tool.execute({ agent: 'explorer' }, { agent }),
    /needs "task"/,
    'no task and no pipeline is an honest error',
  );
});

test('execute: a failed stage stops the chain, logs the rollup and sends one courier child', async () => {
  const { agent, specs, results, registry } = makeParent();
  const delegation = stubDelegation();
  const logs = [];
  const logger = { warn: (message) => logs.push(message) };
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: registry, logger });

  await tool.execute(
    { agent: 'explorer', pipeline: { stages: [{ agent: 'explorer', task: 'find' }, { agent: 'oracle', task: 'review' }] } },
    { agent },
  );
  await waitFor(() => specs.length >= 1, 'the first stage spawned');
  results[0].resolve({ stopReason: 'error', output: [] });

  await waitFor(() => specs.length >= 2, 'the courier spawned');
  const courier = specs[1];
  assert.equal(courier.name, undefined, 'the courier takes no ledger name');
  assert.equal(courier.delivery, 'parent', 'parent delivery makes the courier notice reach the session');
  assert.ok(courier.prompt[0].text.includes('部分完成状态汇总'));
  assert.ok(courier.prompt[0].text.includes('已失败 阶段1/2（explorer，stopReason=error）'), 'the rollup states the failure honestly');
  assert.ok(courier.prompt[0].text.includes('未启动 oracle'), 'the never-started stage is named');
  assert.equal(specs.length, 2, 'later stages never spawn past a failure');
  assert.equal(delegation.pending.size, 0, 'courier reservation released');
  assert.ok(logs.some((line) => line.startsWith('pipeline pipe-')), 'the rollup is logged before the courier');
});

test('output render: pipeline receipts print the dispatch line, single receipts stay unchanged', () => {
  const tool = createDelegateTool({ config: configStub(), delegation: stubDelegation(), liveNow: () => true });
  const pipelineText = tool.output.render({}, {
    agent: 'explorer',
    subagent: '(pipeline pipe-abc)',
    model: 'm',
    note: '注意',
    pipeline: true,
    pipelineId: 'pipe-abc',
    stages: ['explorer', 'oracle'],
  })[0].text;
  assert.match(pipelineText, /流水线 pipe-abc 已派发：explorer → oracle。注意/);
  const singleText = tool.output.render({}, {
    agent: 'explorer',
    subagent: 'explorer',
    model: '跟随主会话',
    note: 'note',
    pipeline: false,
  })[0].text;
  assert.match(singleText, /Delegated to explorer/);
});

test('tool schema: the agent enum reflects the enabled set at attach time', () => {
  const tool = createDelegateTool({
    config: configStub({ enabledIds: ['explorer', 'observer'] }),
    delegation: stubDelegation(),
    liveNow: () => true,
  });
  assert.deepEqual(
    tool.parameters.properties.agent.oneOf.map((branch) => branch.const),
    ['explorer', 'observer'],
  );
});

test('tool schema: a single enabled specialist compiles to a flat one-entry enum', () => {
  const tool = createDelegateTool({
    config: configStub({ enabledIds: ['observer'] }),
    delegation: stubDelegation(),
    liveNow: () => true,
  });
  const agent = tool.parameters.properties.agent;
  assert.equal(agent.oneOf, undefined, 'oneOf needs at least two branches');
  assert.deepEqual(agent.enum, ['observer']);
  assert.equal(agent.description, SPECIALISTS.observer.duty);
});

test('execute: spawns a fresh-context child and returns the delegation receipt', async () => {
  const { agent, specs, registry } = makeParent();
  const delegation = stubDelegation();
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: registry });
  const signal = Symbol('signal');

  const result = await tool.execute(
    { agent: 'explorer', task: 'Find the auth flow\nsecond line', cwd: 'C:\\tmp' },
    { agent, signal },
  );

  assert.deepEqual(result, {
    agent: 'explorer',
    subagent: 'explorer',
    model: '跟随主会话',
    note: 'Results arrive later as a completion notice from the child.',
    pipeline: false,
  });
  assert.equal(specs.length, 1);
  const spec = specs[0];
  assert.equal(spec.provider, 'spawn');
  assert.equal(spec.name, 'explorer');
  assert.match(spec.childId, /^slim-/);
  assert.equal(spec.label, '侦察 · Find the auth flow');
  assert.deepEqual(spec.prompt, [{ type: 'text', text: 'Find the auth flow\nsecond line' }]);
  assert.equal(spec.cwd, 'C:\\tmp');
  assert.equal(spec.parent, agent);
  assert.equal(spec.signal, signal);
  assert.equal(spec.delivery, 'parent', 'the result reports back to this session');
  assert.equal('agentOptions' in spec, false, 'ticket 06: model always inherits the parent route');
  assert.equal(delegation.pending.size, 0, 'the pending child id is released');
  assert.equal(delegation.takenNames(agent.id)?.has('explorer'), true, 'spawned names are remembered');
});

test('execute: an empty cwd stays undefined', async () => {
  const { agent, specs, registry } = makeParent();
  const tool = createDelegateTool({ config: configStub(), delegation: stubDelegation(), liveNow: () => true, subagents: registry });
  await tool.execute({ agent: 'oracle', task: 't' }, { agent });
  assert.equal(specs[0].cwd, undefined);
});

test('execute: retries with -2 on the host duplicate-name error and on ledger hits', async () => {
  const { agent, specs, registry } = makeParent();
  const delegation = stubDelegation();
  delegation.rememberName(agent.id, 'explorer'); // ledger says the base name is taken
  const tool = createDelegateTool({ config: configStub(), delegation, liveNow: () => true, subagents: registry });

  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(result.subagent, 'explorer-2');
  assert.equal(specs[0].name, 'explorer-2');

  // And the live host path: a fresh ledger, the fake parent rejects the first
  // name with DUPLICATE_AGENT_NAME.
  const fresh = makeParent();
  const freshTool = createDelegateTool({ config: configStub(), delegation: stubDelegation(), liveNow: () => true, subagents: fresh.registry });
  const retry = await freshTool.execute({ agent: 'fixer', task: 't' }, { agent: fresh.agent });
  assert.equal(retry.subagent, 'fixer');
  const taken = fresh.registry;
  await taken.startActivation({ name: 'fixer' }).catch(() => {}); // pre-occupy 'fixer' at the host
  const second = await freshTool.execute({ agent: 'fixer', task: 't' }, { agent: fresh.agent });
  assert.equal(second.subagent, 'fixer-2');
});

test('execute: parallel delegations do not block each other and never share a name', async () => {
  const { agent, registry } = makeParent();
  const tool = createDelegateTool({ config: configStub(), delegation: stubDelegation(), liveNow: () => true, subagents: registry });
  const [first, second] = await Promise.all([
    tool.execute({ agent: 'explorer', task: 'a' }, { agent }),
    tool.execute({ agent: 'explorer', task: 'b' }, { agent }),
  ]);
  assert.notEqual(first.subagent, second.subagent);
  assert.deepEqual([first.subagent, second.subagent].sort(), ['explorer', 'explorer-2']);
});

test('execute: the wiring capture survives the guarded execute realm (cordis inject guard)', async () => {
  // Regression (2026-12-10, two findings): the first real-host run attached
  // the tool but every delegation died with `cannot get property "subagents"
  // without inject` — the tool re-read parent.ctx.subagents inside its
  // execute realm, where cordis grants no service property access. The fix
  // (capture at wiring time) was then probed further: agent-scoped reads in
  // the LISTENER realm are guarded too, so the capture must come from the
  // plugin context (declared inject), not agent.ctx. This drives the full
  // path: wiring → agent/created → attached tool → spawn, with the
  // execute-realm agent facade refusing property access exactly like the
  // real host.
  const { ctx, state } = makePluginCtx();
  wireDelegation(ctx, configStub());
  const agent = makeAgent();
  ctx.emit('agent/created', { agent });
  const tool = agent.attached.tools[0];
  assert.equal(tool.name, DELEGATE_TOOL_NAME);

  const guarded = {
    id: agent.id,
    session: agent.session,
    ctx: {
      get subagents() {
        throw new Error('cannot get property "subagents" without inject');
      },
    },
  };
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent: guarded });
  assert.equal(result.agent, 'explorer');
  assert.equal(result.subagent, 'explorer');
  assert.equal(state.specs.length, 1, 'the plugin-level registry took the spawn');
  assert.equal(state.specs[0].name, 'explorer');
});

test('execute: degrades gracefully when delegation is disabled or the specialist is not enabled', async () => {
  const { agent } = makeParent();
  const disabled = createDelegateTool({ config: configStub({ master: false }), delegation: stubDelegation(), liveNow: () => false });
  await assert.rejects(disabled.execute({ agent: 'explorer', task: 't' }, { agent }), /unavailable/);

  // An agent outside the attach-time enum never reaches execute: the compiled
  // schema (dsh-tools argument validation) rejects it first.
  const narrowed = createDelegateTool({
    config: configStub({ enabledIds: ['observer'] }),
    delegation: stubDelegation(),
    liveNow: () => true,
  });
  await assert.rejects(
    narrowed.execute({ agent: 'explorer', task: 't' }, { agent }),
    /must be one of \["observer"\]/,
    'the compiled enum rejects agents outside the attach-time set',
  );

  // A specialist enabled at attach time but disabled mid-session passes the
  // schema and gets the actionable runtime error instead.
  const explorer = { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' };
  const live = {
    enabled: { get: () => true },
    activeScheme: { get: () => 'default' },
    schemes: {
      get: () => [
        {
          id: 'default',
          name: '',
          specialists: { observer: { enabled: false, model: 'inherit', effort: 'default', externalTools: 'all' }, explorer },
        },
      ],
    },
  };
  const liveTool = createDelegateTool({ config: live, delegation: stubDelegation(), liveNow: () => true });
  // normalizeConfig fills omitted specialists with enabled defaults, so the
  // attach-time enum is explorer + the factory defaults; the point is that
  // explorer IS in it (so the runtime check below is the one that fires).
  assert.ok(
    liveTool.parameters.properties.agent.oneOf.some((branch) => branch.const === 'explorer'),
    'explorer is in the attach-time enum',
  );
  explorer.enabled = false;
  await assert.rejects(liveTool.execute({ agent: 'explorer', task: 't' }, { agent }), /not enabled/);
});

test('output render: one text block describing the delegation', () => {
  const tool = createDelegateTool({ config: configStub(), delegation: stubDelegation(), liveNow: () => true });
  const blocks = tool.output.render({}, { agent: 'explorer', subagent: 'explorer-2', model: '跟随主会话', note: 'n' });
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'text');
  assert.ok(blocks[0].text.includes('explorer-2'));
});

// ---------------------------------------------------------------------------
// Ticket 07: model assignment (specialist model/effort → spawn agentOptions)

/** LLM fake: records every resolveCallConfig preflight. */
function makeLlm() {
  const calls = [];
  return {
    calls,
    resolveCallConfig: async (config) => (calls.push(config), config),
  };
}

/** Live-config stub over one mutable specialists map, for assignment tests. */
function assignmentStub() {
  const specialists = Object.fromEntries(
    AGENT_IDS.map((id) => [id, { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' }]),
  );
  const config = {
    enabled: { get: () => true },
    activeScheme: { get: () => 'default' },
    schemes: { get: () => [{ id: 'default', name: '', specialists }] },
  };
  return { config, specialists };
}

const assign = (model, effort = 'default') => ({ enabled: true, model, effort, externalTools: 'all' });

test('ticket 07: inherit spawns with no agentOptions and never preflights', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeLlm();
  const { config } = assignmentStub();
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'oracle', task: 't' }, { agent });
  assert.equal('agentOptions' in specs[0], false, 'inherit sends no model option at all');
  assert.equal(result.model, '跟随主会话');
  assert.equal(result.note, 'Results arrive later as a completion notice from the child.', 'no fallback note on inherit');
  assert.equal(llm.calls.length, 0, 'the parent route needs no preflight');
});

test('ticket 07: a concrete model preflights and spawns assigned; 默认 effort sends model only', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assign({ provider: 'pi-ai', model: 'assigned-model' });
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.deepEqual(specs[0].agentOptions, { provider: 'pi-ai', model: 'assigned-model' }, 'model without effort field');
  assert.equal('reasoningEffort' in specs[0].agentOptions, false);
  assert.equal(result.model, 'pi-ai/assigned-model');
  assert.deepEqual(llm.calls, [{ provider: 'pi-ai', model: 'assigned-model' }], 'the exact preflight payload');
});

test('ticket 07: a non-default effort rides along and is described in the result', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.designer = assign({ provider: 'acme', model: 'm-1' }, 'minimal');
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'designer', task: 't' }, { agent });
  assert.deepEqual(specs[0].agentOptions, { provider: 'acme', model: 'm-1', reasoningEffort: 'minimal' });
  assert.equal(result.model, 'acme/m-1 (effort minimal)');
  assert.deepEqual(llm.calls, [{ provider: 'acme', model: 'm-1', reasoningEffort: 'minimal' }]);
});

test('ticket 07: the assignment is re-read per call, so a settings change applies to the next delegation', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.observer = assign({ provider: 'pi-ai', model: 'first-model' });
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'observer', task: 'a' }, { agent });
  assert.equal(specs[0].agentOptions.model, 'first-model');
  // Mutate the live scheme exactly like a settings-page write would (the
  // volatile config hands out the same mutated object on the next read).
  specialists.observer = assign({ provider: 'other', model: 'second-model' }, 'high');
  await tool.execute({ agent: 'fixer', task: 'b' }, { agent }); // still inherit
  assert.equal('agentOptions' in specs[1], false);
  await tool.execute({ agent: 'observer', task: 'c' }, { agent });
  assert.deepEqual(specs[2].agentOptions, { provider: 'other', model: 'second-model', reasoningEffort: 'high' });
});

test('ticket 07: a failed preflight still spawns on the parent route and carries the reason', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = {
    resolveCallConfig: async () => {
      throw Object.assign(new Error('no adapter registered for provider "gone"'), { code: 'NO_ADAPTER' });
    },
  };
  const { config, specialists } = assignmentStub();
  specialists.explorer = assign({ provider: 'gone', model: 'x' }, 'high');
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(specs.length, 1, 'the child still spawns');
  assert.equal('agentOptions' in specs[0], false, 'on the parent route, not the unusable one');
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('NO_ADAPTER'), 'the stable error code leads the reason');
  assert.ok(result.note.includes('已改用主会话的模型'));
  assert.ok(result.note.includes('Results arrive later'), 'the arrival convention stays in the note');
});

test('ticket 07: a missing llm service is a preflight failure, not a crash', async () => {
  const { agent, specs, registry } = makeParent();
  const { config, specialists } = assignmentStub();
  specialists.observer = assign({ provider: 'pi-ai', model: 'm' });
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => undefined, subagents: registry });
  const result = await tool.execute({ agent: 'observer', task: 't' }, { agent });
  assert.equal('agentOptions' in specs[0], false);
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('llm'), 'the reason names the missing service');
});

test('ticket 07: configured assignments never consult the Session model whitelist', async () => {
  // The built-in tool runs configured selections through requestedAgentOptions
  // + the Session policy gate (model-selection.ts:100-128); per spec B this
  // tool must not: the assignment flows straight to preflight + spawn. These
  // probes throw if any whitelist surface is ever touched.
  const { agent, specs, registry } = makeParent();
  // The whitelist probes hang off the captured registry: the execute realm's
  // parent.ctx is guarded (see makeParent), and the Session policy surfaces —
  // if ever consulted — would live on the subagents service.
  registry.assertAllowedModelSelection = () => {
    throw new Error('whitelist consulted');
  };
  registry.getModelSelectionPolicy = () => {
    throw new Error('whitelist consulted');
  };
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.observer = assign({ provider: 'p', model: 'm' });
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'observer', task: 't' }, { agent });
  assert.equal(result.model, 'p/m');
  assert.equal(specs[0].agentOptions.model, 'm');
});

test('ticket 07: no retry surface — runtime model failures stay on the host settlement path', () => {
  // When a child settles with stopReason 'error' (model failed at runtime,
  // after a passing preflight) the host injects a settlement notice into the
  // parent's inbox (@deepseek-ai/dsh-subagent manager.ts:1104-1141 →
  // continuation-messages.ts:106-176). This plugin registers no settlement
  // EVENT listener — ticket 16's one-shot respawn keys off the activation's
  // own `result` promise instead, so the wiring adds no handler for it.
  const { ctx, state } = makePluginCtx();
  wireDelegation(ctx, configStub());
  assert.deepEqual(
    [...state.handlers.keys()].sort(),
    // `loader/volatile-update` is the mid-session master-off sync (tool
    // removal/restore), not a settlement listener.
    ['agent/created', 'loader/volatile-update', 'subagent/provider-added'],
    'the only handlers are wiring listeners; none reacts to settlements',
  );
});

// ---------------------------------------------------------------------------
// Ticket 10: observer vision warnings

test('ticket 10: an observer fallback note names the vision caveat; other specialists do not', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = {
    resolveCallConfig: async () => {
      throw Object.assign(new Error('no adapter registered for provider "gone"'), { code: 'NO_ADAPTER' });
    },
  };
  const { config, specialists } = assignmentStub();
  specialists.observer = assign({ provider: 'gone', model: 'v1' });
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });

  const result = await tool.execute({ agent: 'observer', task: 'look at the diagram' }, { agent });
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('NO_ADAPTER'), 'the preflight reason still leads');
  assert.ok(result.note.includes('视觉'), 'the observer fallback names the vision caveat');
  assert.ok(result.note.includes('read_image'), 'the caveat names the affected tool');
  assert.ok(result.note.includes('Results arrive later'), 'the arrival convention stays');

  // The missing-llm branch warns the same way.
  const bare = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => undefined, subagents: registry });
  const bareResult = await bare.execute({ agent: 'observer', task: 'look' }, { agent });
  assert.ok(bareResult.note.includes('视觉'), 'the llm-missing fallback carries the caveat too');

  // Regression: a non-observer fallback carries NO vision caveat.
  specialists.explorer = assign({ provider: 'gone', model: 'x' });
  const explorerResult = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.ok(explorerResult.note.includes('已改用主会话的模型'));
  assert.equal(explorerResult.note.includes('视觉'), false, 'no vision caveat outside observer');
});

test('ticket 10: the routing text tells the parent to hand observer concrete image files', () => {
  const text = buildRoutingText([{ code: 'observer', readOnly: true, duty: '看图' }]);
  assert.ok(text.includes('PNG'), 'names a concrete image format for charts');
  assert.ok(text.includes('read_image'), 'names the image-reading tool');
  assert.ok(text.includes('vision-capable'), 'states the model requirement');
  // Non-image duty lines stay untouched.
  const plain = buildRoutingText([{ code: 'explorer', readOnly: true, duty: '找问题' }]);
  assert.equal(plain.includes('read_image'), false);
});

// ---------------------------------------------------------------------------
// Ticket 15: fallback model slot — the chain 指派模型 → 备选模型 → 跟随主会话

/** LLM fake that rejects preflights for the listed providers with a stable code. */
function makeSelectiveLlm(rejectProviders) {
  const calls = [];
  return {
    calls,
    resolveCallConfig: async (config) => {
      calls.push(config);
      if (rejectProviders.includes(config.provider)) {
        throw Object.assign(new Error(`no adapter registered for provider "${config.provider}"`), { code: 'NO_ADAPTER' });
      }
      return config;
    },
  };
}

/** An assignment with the fallback chain filled explicitly (default: none). */
const assignFb = (model, effort = 'default', fallbacks = []) =>
  ({ enabled: true, model, effort, fallbacks, externalTools: 'all' });

test('ticket 05: a failed assigned route spawns on the first concrete fallback, effort included', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']);
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'gone', model: 'x' }, 'high', [{ provider: 'pi-ai', model: 'fb-model', effort: 'mid' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  // Two preflights: the assigned route, then the fallback — same helper both times.
  assert.deepEqual(llm.calls, [
    { provider: 'gone', model: 'x', reasoningEffort: 'high' },
    { provider: 'pi-ai', model: 'fb-model', reasoningEffort: 'mid' },
  ], 'the fallback preflight carries the entry effort');
  assert.deepEqual(specs[0].agentOptions, { provider: 'pi-ai', model: 'fb-model', reasoningEffort: 'mid' });
  assert.equal(result.model, 'pi-ai/fb-model (effort mid)', 'the result names the fallback actually used');
  assert.ok(result.note.includes('分配的模型 gone/x (effort high) 现在用不了'), 'the note leads with the assigned route and its failure');
  assert.ok(result.note.includes('NO_ADAPTER'), 'the stable error code carries the reason');
  assert.ok(result.note.includes('已改用备选模型 pi-ai/fb-model (effort mid)'), 'the note names the fallback route');
  assert.equal(result.note.includes('已改用主会话的模型'), false, 'the parent route was not used');
  assert.ok(result.note.includes('Results arrive later'), 'the arrival convention stays in the note');
});

test('ticket 05: a 默认 effort entry sends the fallback model only', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']);
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'gone', model: 'x' }, 'default', [{ provider: 'pi-ai', model: 'fb-model', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.deepEqual(specs[0].agentOptions, { provider: 'pi-ai', model: 'fb-model' });
  assert.equal('reasoningEffort' in specs[0].agentOptions, false);
  assert.equal(result.model, 'pi-ai/fb-model');
});

test('ticket 05: an unusable fallback follows the parent route and carries the full chain reason', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone', 'also-gone']);
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'gone', model: 'x' }, 'default', [{ provider: 'also-gone', model: 'y', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(llm.calls.length, 2, 'both tiers preflighted, nothing more');
  assert.equal(specs.length, 1, 'the child still spawns');
  assert.equal('agentOptions' in specs[0], false, 'no route survived: the parent route');
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('分配的模型 gone/x 现在用不了'), 'the assigned route and reason lead');
  assert.ok(result.note.includes('NO_ADAPTER'), 'the assigned route reason leads');
  assert.ok(result.note.includes('备选模型 also-gone/y 也不可用'), 'the fallback route and its own failure follow');
  assert.ok(result.note.includes('已改用主会话的模型'));
  assert.equal(result.note.includes('视觉'), false, 'no vision caveat outside observer');
});

test('ticket 05: an unconfigured chain keeps the ticket-07 behavior', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']);
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'gone', model: 'x' }, 'default');
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(llm.calls.length, 1, 'only the assigned route preflights');
  assert.equal('agentOptions' in specs[0], false);
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('已改用主会话的模型'));
});

test('ticket 05: an inherit primary assignment never reads the fallback chain', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']);
  const { config, specialists } = assignmentStub();
  // A hand-edited scheme could carry a fallback behind an inherit model; the
  // chain ignores it entirely — no preflight, the plain default receipt.
  specialists.fixer = assignFb('inherit', 'default', [{ provider: 'gone', model: 'x', effort: 'mid' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'fixer', task: 't' }, { agent });
  assert.equal('agentOptions' in specs[0], false);
  assert.equal(result.model, '跟随主会话');
  assert.equal(result.note, 'Results arrive later as a completion notice from the child.');
  assert.equal(llm.calls.length, 0, 'nothing preflights on an inherit primary');
});

test('ticket 05: the observer fallback-spawn note keeps the vision caveat', async () => {
  const { agent, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']);
  const { config, specialists } = assignmentStub();
  specialists.observer = assignFb({ provider: 'gone', model: 'v1' }, 'default', [{ provider: 'pi-ai', model: 'v2', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'observer', task: 'look' }, { agent });
  assert.equal(result.model, 'pi-ai/v2');
  assert.ok(result.note.includes('视觉'), 'the observer caveat rides on the fallback route too');
  assert.ok(result.note.includes('read_image'), 'the caveat names the affected tool');
});

test('ticket 05: the preflight walk continues past an unusable entry onto the next', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['gone']); // the primary and the first entry share the dead provider
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb(
    { provider: 'gone', model: 'x' },
    'default',
    [{ provider: 'gone', model: 'y', effort: 'default' }, { provider: 'acme', model: 'z', effort: 'mid' }],
  );
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  // Three preflights: primary, first entry (dead), second entry (alive).
  assert.equal(llm.calls.length, 3);
  assert.deepEqual(specs[0].agentOptions, { provider: 'acme', model: 'z', reasoningEffort: 'mid' });
  assert.equal(result.model, 'acme/z (effort mid)');
  assert.ok(result.note.includes('已改用备选模型 acme/z (effort mid)'), 'the note names the entry that took the spawn');
  assert.ok(result.note.includes('此前备选也不可用'), 'the earlier dead entry is compacted beside it');
  assert.ok(result.note.includes('gone/y'), '…with its route');
  assert.equal(result.note.includes('已改用主会话的模型'), false, 'the parent route was not used');
});

test('ticket 05: every chain entry unusable follows the parent route with all reasons listed', async () => {
  const { agent, specs, registry } = makeParent();
  const llm = makeSelectiveLlm(['pi-ai', 'gone', 'acme']);
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb(
    { provider: 'pi-ai', model: 'x' },
    'default',
    [{ provider: 'gone', model: 'y', effort: 'default' }, { provider: 'acme', model: 'z', effort: 'mid' }],
  );
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const result = await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(llm.calls.length, 3, 'the walk preflighted the whole chain');
  assert.equal(specs[0].agentOptions, undefined, 'the child follows the parent route');
  assert.equal(result.model, '跟随主会话');
  assert.ok(result.note.includes('已改用主会话的模型'));
  assert.ok(result.note.includes('gone/y'), 'both dead entries are listed');
  assert.ok(result.note.includes('acme/z'), '…with their routes');
  assert.ok(result.note.includes('也不可用'));
});

test('ticket 05: the runtime watcher continues down the chain past a respawned failure', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm(); // every route passes preflight; failures happen at runtime
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb(
    { provider: 'pi-ai', model: 'm1' },
    'default',
    [{ provider: 'acme', model: 'm2', effort: 'default' }, { provider: 'acme', model: 'm3', effort: 'high' }],
  );
  const delegation = stubDelegation();
  const tool = createDelegateTool({ config, delegation, liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'explorer', task: 'chain' }, { agent });
  assert.equal(specs.length, 1, 'the original spawn runs the primary');
  assert.deepEqual(specs[0].agentOptions, { provider: 'pi-ai', model: 'm1' });

  // First runtime failure → respawn on the first chain entry.
  results[0].resolve({ stopReason: 'error' });
  await waitFor(() => specs.length === 2, 'the first respawn');
  assert.deepEqual(specs[1].agentOptions, { provider: 'acme', model: 'm2' });

  // The respawned child is armed too: its failure continues onto the
  // second entry (the old one-shot watcher stayed terminal here).
  results[1].resolve({ stopReason: 'error' });
  await waitFor(() => specs.length === 3, 'the second respawn');
  assert.deepEqual(specs[2].agentOptions, { provider: 'acme', model: 'm3', reasoningEffort: 'high' });
  assert.equal(specs[2].name, 'explorer-3');
  assert.equal(
    specs[2].prompt[0].text,
    'chain\n上次尝试运行中失败，可能有半成品改动，先检查现状再继续。',
    'each respawn carries the original task, not a note-of-a-note',
  );
  assert.equal(llm.calls.length, 3, 'one preflight per route actually tried');

  // The chain is exhausted: the third runtime failure stays terminal.
  results[2].resolve({ stopReason: 'error' });
  await pause();
  assert.equal(specs.length, 3, 'no spawn past the end of the chain');
  assert.equal(delegation.pending.size, 0, 'no reservation leaks');
});

test('ticket 05: an aborted settle never respawns mid-chain', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb(
    { provider: 'pi-ai', model: 'm1' },
    'default',
    [{ provider: 'acme', model: 'm2', effort: 'default' }, { provider: 'acme', model: 'm3', effort: 'default' }],
  );
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  const controller = new AbortController();
  await tool.execute({ agent: 'explorer', task: 't' }, { agent, signal: controller.signal });
  controller.abort();
  results[0].resolve({ stopReason: 'error' });
  await pause();
  assert.equal(specs.length, 1, 'a cancelled delegation is not resurrected');
});

// ---------------------------------------------------------------------------
// Ticket 16: runtime failure → one respawn on the fallback route

/**
 * Wait for a detached respawn watcher to reach an observable state. The
 * watcher chain is microtask-only against these fakes (the llm stubs settle
 * immediately), so a small poll loop is deterministic enough for layer A;
 * the deadline keeps a broken watcher from hanging the run.
 */
async function waitFor(cond, what, deadlineMs = 250) {
  const deadline = Date.now() + deadlineMs;
  while (cond() !== true) {
    if (Date.now() > deadline) throw new Error(`respawn watcher never reached: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** Brief fixed pause for the negative boundaries (nothing must spawn). */
const pause = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

test('ticket 16: an error settle respawns once on the fallback route, suffixed name and caveat task', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'pi-ai', model: 'main-m' }, 'high', [{ provider: 'acme', model: 'fb-m', effort: 'mid' }]);
  const delegation = stubDelegation();
  const tool = createDelegateTool({ config, delegation, liveNow: () => true, getLlm: () => llm, subagents: registry });
  const task = 'survey the runtime';
  await tool.execute({ agent: 'explorer', task }, { agent });
  assert.equal(specs.length, 1);
  assert.deepEqual(specs[0].agentOptions, { provider: 'pi-ai', model: 'main-m', reasoningEffort: 'high' });

  // The child ends in error at runtime (its route preflight had passed).
  results[0].resolve({ stopReason: 'error' });
  await waitFor(() => specs.length === 2, 'the respawn spawn');

  // The respawn runs on the fallback route with the entry effort.
  assert.deepEqual(specs[1].agentOptions, { provider: 'acme', model: 'fb-m', reasoningEffort: 'mid' });
  // Name: the existing collision rule suffixes against the name ledger.
  assert.equal(specs[1].name, 'explorer-2');
  // Task: the original text plus the pinned「先检查现状」line.
  assert.equal(
    specs[1].prompt[0].text,
    `${task}\n上次尝试运行中失败，可能有半成品改动，先检查现状再继续。`,
  );
  // The respawn preflighted the fallback route before spawning it.
  assert.deepEqual(llm.calls[1], { provider: 'acme', model: 'fb-m', reasoningEffort: 'mid' });
  // Same assembly path as a normal delegation: the respawn child went
  // through reserveChild (role prompt + tool masks seam) and both
  // reservations are released once spawned.
  assert.equal(delegation.pending.size, 0, 'no reservation leaks');
  assert.deepEqual([...delegation.takenNames('main-1')], ['explorer', 'explorer-2']);
});

test('ticket 16: no respawn when the fallback slot is unconfigured', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'pi-ai', model: 'm' }, 'default');
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  results[0].resolve({ stopReason: 'error' });
  await pause();
  assert.equal(specs.length, 1, 'no fallback configured: the error stays terminal');
  assert.equal(llm.calls.length, 1, 'no respawn-time preflight either');
});

test('ticket 16: no respawn when the fallback route preflight fails at respawn time', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeSelectiveLlm(['acme']); // the primary passes, the fallback provider is unregistered
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'pi-ai', model: 'm' }, 'default', [{ provider: 'acme', model: 'fb', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(specs.length, 1);
  results[0].resolve({ stopReason: 'error' });
  // The watcher runs the fallback preflight before giving up — wait for
  // that observable step, then confirm nothing spawned behind it.
  await waitFor(() => llm.calls.length === 2, 'the respawn-time fallback preflight');
  await pause();
  assert.equal(specs.length, 1, 'failed fallback preflight: no respawn');
});

test('ticket 16: a single-entry chain stays terminal after one respawn (chain exhausted)', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.observer = assignFb({ provider: 'pi-ai', model: 'v1' }, 'default', [{ provider: 'acme', model: 'v2', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'observer', task: 't' }, { agent });
  results[0].resolve({ stopReason: 'error' });
  await waitFor(() => specs.length === 2, 'the one respawn');
  // The respawned child re-arms the watcher, but the chain has no entry
  // past the route it runs on: its failure stays terminal.
  results[1].resolve({ stopReason: 'error' });
  await pause();
  assert.equal(specs.length, 2, 'no spawn past the end of the chain');
  assert.equal(llm.calls.length, 2, 'no further preflight: primary + the one respawn fallback');
});

test('ticket 16: a completed settle never respawns', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.fixer = assignFb({ provider: 'pi-ai', model: 'm' }, 'default', [{ provider: 'acme', model: 'fb', effort: 'default' }]);
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry });
  await tool.execute({ agent: 'fixer', task: 't' }, { agent });
  results[0].resolve({ stopReason: 'completed' });
  await pause();
  assert.equal(specs.length, 1, 'a normal completion needs no replacement');
  assert.equal(llm.calls.length, 1);
});

// ---------------------------------------------------------------------------
// Ticket 18: the watcher's degraded paths reach the injected logger

test('ticket 18: a dropped respawn is logged through the injected logger', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'pi-ai', model: 'm' }, 'default', [{ provider: 'acme', model: 'fb', effort: 'default' }]);
  const logs = [];
  const logger = { warn: (line) => logs.push(line) };
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry, logger });
  await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  assert.equal(specs.length, 1);
  // The respawn spawn itself fails: the watcher must surface the drop
  // through the injected logger instead of vanishing silently, and it must
  // never become an unhandled rejection.
  registry.startActivation = async () => {
    throw new Error('spawn exploded at respawn time');
  };
  results[0].resolve({ stopReason: 'error' });
  await waitFor(() => logs.length >= 1, 'the respawn-drop log line');
  assert.equal(specs.length, 1, 'the failed respawn stays failed');
  assert.match(logs[0], /spawn exploded at respawn time/, 'the log carries the underlying error');
  await pause();
  assert.equal(logs.length, 1, 'no duplicate log lines');
});

test('ticket 18: a rejected activation result is logged, still no unhandled rejection', async () => {
  const { agent, specs, results, registry } = makeParent();
  const llm = makeLlm();
  const { config, specialists } = assignmentStub();
  specialists.explorer = assignFb({ provider: 'pi-ai', model: 'm' }, 'default', [{ provider: 'acme', model: 'fb', effort: 'default' }]);
  const logs = [];
  const logger = { warn: (line) => logs.push(line) };
  const tool = createDelegateTool({ config, delegation: stubDelegation(), liveNow: () => true, getLlm: () => llm, subagents: registry, logger });
  await tool.execute({ agent: 'explorer', task: 't' }, { agent });
  results[0].reject(new Error('capture failed before settle'));
  await waitFor(() => logs.length >= 1, 'the result-rejection log line');
  assert.match(logs[0], /capture failed before settle/, 'the log carries the rejection reason');
  await pause();
  assert.equal(specs.length, 1, 'nothing respawned on a rejected result');
  assert.equal(logs.length, 1, 'no duplicate log lines');
});
