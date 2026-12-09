// Delegation wiring for dsh-opencode-slim (ticket 06, delegation trunk).
//
// Two host behaviors, driven by the live volatile config (index.js Config):
//
//   1. Parent-less agents (main sessions) get the `slim_delegate` tool plus a
//      routing prompt section — but only while the plugin master is on, at
//      least one specialist is enabled, and the host's `spawn` subagent
//      provider is registered. The section's text function re-reads the live
//      config on every assembly, so toggling specialists or the master
//      degrades gracefully within the same session (the tool then rejects
//      disabled specialists; the section contributes nothing).
//
//   2. Children the plugin itself spawned (matched by pre-reserved child ids)
//      get exactly one thing: a specialist role prompt section, attached at
//      agent creation and before their first request. Children with a parent
//      that we did not spawn get neither the tool nor a section.
//
// Design notes (decided in the ticket):
//
//   * Registration topology happens at agent creation — the `agent/created`
//     listener is the only seam. A main session that already existed before
//     the plugin loads (or before the master is switched on) picks the tool up
//     on its NEXT session creation, not retroactively; within an existing
//     session only the graceful-degradation behavior above applies.
//   * Child ids are globally unique (`slim-<uuid>`) because the host rejects
//     a child id that matches any resident agent, session, or persisted
//     history entry (SubagentError DUPLICATE_CHILD).
//   * Names follow the spec (specialist code, `-2`/`-3` on collision). The
//     plugin keeps its own per-parent in-memory name ledger to skip known
//     names, and retries on the host's DUPLICATE_AGENT_NAME error code, which
//     is thrown before any state is reserved — retrying with the next suffix
//     is safe.
//   * Model selection is out of scope for ticket 06: the spawn spec omits
//     `agentOptions`, so the child inherits the parent's route; ticket 07 adds
//     per-specialist model/effort assignment.

import { randomUUID } from 'node:crypto';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { AGENT_IDS, activeSchemeOf, normalizeConfig } from './config.js';
import { SPECIALISTS, buildSpecialistPrompt, buildRoutingText } from './specialists.js';

/** The host spawn backend this plugin delegates through (ships with DSH). */
const SPAWN_PROVIDER = 'spawn';

/** Model-facing tool name; also the tool section's tool name in the schema. */
export const DELEGATE_TOOL_NAME = 'slim_delegate';

/**
 * Long-running host errors carry a `.code`; DUPLICATE_AGENT_NAME means the
 * requested child name is taken by a previous delegation of this parent
 * (persisted catalog). The throw happens before any state reservation, so
 * bumping the numeric suffix and retrying is safe.
 */
const DUPLICATE_AGENT_NAME = 'DUPLICATE_AGENT_NAME';
const NAME_ATTEMPT_LIMIT = 99;

/**
 * Read the live config as the plain snapshot the pure layer expects, then
 * return the enabled specialists of the active scheme, in AGENT_IDS order.
 * Unknown specialist ids in a scheme are ignored.
 *
 * @param {{ enabled: {get(): boolean}, activeScheme: {get(): string}, schemes: {get(): unknown} } | undefined} config
 * @returns {Array<{code: string, name: string, readOnly: boolean, duty: string}>}
 */
export function enabledSpecialists(config) {
  if (config === undefined) return [];
  const snapshot = {
    enabled: config.enabled.get(),
    activeScheme: config.activeScheme.get(),
    schemes: config.schemes.get(),
  };
  // Normalize first: a user-written scheme may omit specialist entries, and
  // the pure layer's contract is that missing entries mean factory defaults.
  const scheme = activeSchemeOf(normalizeConfig(snapshot));
  return AGENT_IDS.filter((id) => scheme?.specialists?.[id]?.enabled === true).map(
    (id) => SPECIALISTS[id],
  );
}

/**
 * True when the delegation surface should exist: master on, at least one
 * specialist enabled, and the spawn provider registered.
 */
export function delegationLive(config, subagents) {
  if (config?.enabled?.get() !== true) return false;
  if (enabledSpecialists(config).length === 0) return false;
  if (subagents === undefined || typeof subagents.getProvider !== 'function') return false;
  return subagents.getProvider(SPAWN_PROVIDER) !== undefined;
}

/**
 * Parent-less detection: main sessions have no `parentSession` in their
 * session header. Delegated children carry `parentSession` (and `origin:
 * 'subagent'`), so they fail this check and receive no delegation surface.
 */
export function isParentless(agent) {
  return agent?.session?.header?.parentSession === undefined;
}

/** First line of the task, truncated for the human-facing activation label. */
function firstLine(text, cap = 60) {
  const line = String(text).split('\n', 1)[0].trim();
  return line.length > cap ? `${line.slice(0, cap)}…` : line;
}

/**
 * Spawn one specialist child and return the activation. The prompt carries
 * only the task — the role prompt arrives through the child's prompt section,
 * attached by the `agent/created` listener before the first request.
 */
async function spawnSpecialist({ delegation, parent, signal, specialist, task, cwd, childId }) {
  const label = `${specialist.name} · ${firstLine(task)}`;
  const taken = delegation.takenNames(parent.id);
  let attempt = 1;
  for (;;) {
    const name = attempt === 1 ? specialist.code : `${specialist.code}-${attempt}`;
    if (attempt >= NAME_ATTEMPT_LIMIT) {
      throw new Error(`could not find a free subagent name for "${specialist.code}"`);
    }
    if (taken?.has(name)) {
      attempt += 1;
      continue;
    }
    try {
      const started = await parent.ctx.subagents.startActivation({
        provider: SPAWN_PROVIDER,
        label,
        name,
        childId,
        cwd: cwd || undefined,
        prompt: [{ type: 'text', text: task }],
        parent,
        signal,
        delivery: 'parent',
      });
      delegation.rememberName(parent.id, name);
      return started;
    } catch (error) {
      if (error?.code === DUPLICATE_AGENT_NAME) {
        attempt += 1;
        continue;
      }
      throw error;
    }
  }
}

/**
 * Build the `slim_delegate` tool definition. The `agent` enum reflects the
 * enabled specialists at attach time; `execute` re-reads the live config so a
 * specialist disabled mid-session is rejected with an actionable message.
 *
 * With two or more specialists the `agent` parameter is a `oneOf` of const
 * branches (the tool-schema DSL allows descriptions beside `oneOf` but not
 * beside a flat `enum`), the JSON-Schema-idiomatic way to give every enum
 * value its own description. A single enabled specialist compiles to a flat
 * one-entry `enum` carrying the duty in the property description.
 */
export function createDelegateTool({ config, delegation, liveNow }) {
  const enabled = enabledSpecialists(config);
  const agentProperty =
    enabled.length === 1
      ? {
          type: 'string',
          required: true,
          enum: [enabled[0].code],
          description: enabled[0].duty,
        }
      : {
          description: 'Which specialist to hand the task to.',
          required: true,
          oneOf: enabled.map((specialist) => ({
            type: 'string',
            const: specialist.code,
            description: specialist.duty,
          })),
        };
  return defineTool({
    name: DELEGATE_TOOL_NAME,
    description:
      'Delegate a self-contained task to a specialist subagent ' +
      '(explorer/oracle/designer/fixer/observer). The specialist runs in a ' +
      'fresh context and reports back to you as a completion notice.',
    parameters: {
      agent: agentProperty,
      task: {
        type: 'string',
        required: true,
        description:
          'Self-contained task: goal, scope, relevant paths, and what to ' +
          'return. It must make sense without this conversation\'s context; ' +
          'for image/PDF analysis pass the full file path.',
      },
      cwd: {
        type: 'string',
        description:
          'Working directory for the child agent; defaults to this session\'s working directory.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          agent: { type: 'string', required: true, description: 'Specialist code.' },
          subagent: { type: 'string', required: true, description: 'Child agent name.' },
          model: { type: 'string', required: true, description: 'Model the child runs on.' },
          note: { type: 'string', required: true, description: 'How the result arrives.' },
        },
      },
      render(_args, value) {
        return [
          {
            type: 'text',
            text: `Delegated to ${value.agent} as "${value.subagent}" (${value.model}). ${value.note}`,
          },
        ];
      },
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      if (liveNow() !== true) {
        throw new Error(
          'opencode-slim delegation is unavailable (master off, no specialist enabled, or spawn backend missing)',
        );
      }
      if (enabledSpecialists(config).some((specialist) => specialist.code === args.agent) !== true) {
        const codes = enabledSpecialists(config).map((s) => s.code).join(', ');
        throw new Error(`specialist "${args.agent}" is not enabled; available: ${codes || '(none)'}`);
      }
      const specialist = SPECIALISTS[args.agent];
      const childId = `slim-${randomUUID()}`;
      delegation.reserveChild(childId, specialist.code);
      try {
        const started = await spawnSpecialist({
          delegation,
          parent: exec.agent,
          signal: exec.signal,
          specialist,
          task: args.task,
          cwd: args.cwd,
          childId,
        });
        return {
          agent: specialist.code,
          subagent: started.name,
          model: '跟随主会话',
          note: 'Results arrive later as a completion notice from the child.',
        };
      } finally {
        delegation.releaseChild(childId);
      }
    },
  });
}

/**
 * Attach the delegation surface to one parent-less agent's own scope: the
 * `slim_delegate` tool plus the routing prompt section. Both registrations
 * die with the agent's scope. The section text re-reads the live config on
 * every assembly, so mid-session toggles degrade gracefully.
 */
function attachParentSurface(agent, config, delegation, liveNow) {
  const tool = createDelegateTool({ config, delegation, liveNow });
  // Sections register through the agent scope's own SystemPrompt service
  // (scoped registration; the service resolves orders centrally).
  const systemPrompt = agent.ctx.systemPrompt;
  agent.ctx.effect(() => {
    const unregisterTool = agent.ctx.tools.register(tool);
    const unregisterSection =
      typeof systemPrompt?.section === 'function'
        ? systemPrompt.section({
            name: 'slim:delegation',
            order: systemPrompt.getSectionOrder('TOOL_SUBAGENT') + 1,
            interpolate: false,
            text: () => {
              try {
                return liveNow() ? buildRoutingText(enabledSpecialists(config)) : '';
              } catch {
                return '';
              }
            },
          })
        : undefined;
    return () => {
      unregisterSection?.();
      unregisterTool?.();
    };
  });
}

/**
 * Attach the specialist role prompt to one plugin-spawned child's own scope,
 * before its first request. Nothing else is attached: the child keeps its own
 * tools and gets no delegation surface of its own.
 */
function attachSpecialistSection(agent, code) {
  const systemPrompt = agent.ctx.systemPrompt;
  if (typeof systemPrompt?.section !== 'function') return;
  const prompt = buildSpecialistPrompt(code);
  agent.ctx.effect(() => {
    const unregisterSection = systemPrompt.section({
      name: 'slim:specialist',
      order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1,
      interpolate: false,
      text: prompt,
    });
    return () => unregisterSection?.();
  });
}

/**
 * Wire delegation onto a plugin context. Returns the delegation bookkeeping
 * object (also useful for tests), or null when the context cannot support
 * the subagents inject (missing services — keeps the minimal fake hosts of
 * the older tests working). Degrades per branch: without `on`/`effect` the
 * inject still happens but no listener is registered (the real host always
 * provides both). Safe to call once from apply(); everything registers under
 * effects and dies with the plugin scope.
 *
 * @param {object} ctx plugin (host extension) context
 * @param {object} config resolved volatile Config (index.js export)
 */
export function wireDelegation(ctx, config) {
  const usable = config !== undefined && typeof ctx?.inject === 'function';
  if (!usable) return null;
  // Listening needs the event API; the inject branch only needs inject.
  const canListen = typeof ctx?.on === 'function' && typeof ctx?.effect === 'function';

  const pendingChildren = new Map(); // childId -> specialist code
  const namesByParent = new Map(); // parent agent id -> Set<child name>
  const delegation = {
    reserveChild(childId, code) {
      pendingChildren.set(childId, code);
    },
    releaseChild(childId) {
      pendingChildren.delete(childId);
    },
    takenNames(parentId) {
      return namesByParent.get(parentId);
    },
    rememberName(parentId, name) {
      let names = namesByParent.get(parentId);
      if (names === undefined) {
        names = new Set();
        namesByParent.set(parentId, names);
      }
      names.add(name);
    },
  };

  let listening = false;
  // The subagents service lives on the inject child (a scoped view); keep the
  // reference so the listener and the live section text can read provider
  // presence without reaching through unrelated contexts.
  let subagents;
  const liveNow = () => delegationLive(config, subagents);

  const startListening = () => {
    if (!canListen || listening) return;
    listening = true;
    ctx.effect(() => {
      const off = ctx.on('agent/created', ({ agent }) => {
        // Plugin-spawned child: attach exactly the specialist role prompt.
        const code = pendingChildren.get(agent.id);
        if (code !== undefined) {
          pendingChildren.delete(agent.id);
          attachSpecialistSection(agent, code);
          return;
        }
        // Delegated child spawned by someone else: leave it untouched.
        if (!isParentless(agent)) return;
        // Main session: surface the tool + routing while delegation is live.
        if (!liveNow()) return;
        attachParentSurface(agent, config, delegation, liveNow);
      });
      return () => {
        listening = false;
        off?.();
      };
    });
  };

  ctx.inject(['subagents'], (child) => {
    child.effect(() => {
      subagents = child.subagents;
      // The spawn backend may activate after this module: wire now when it is
      // present, otherwise on its provider-added event (shipped precedent:
      // dsh-tool-subagent mounts the same way).
      if (typeof subagents?.getProvider === 'function') {
        if (subagents.getProvider(SPAWN_PROVIDER) !== undefined) {
          startListening();
        }
        const offAdded = ctx.on?.('subagent/provider-added', (provider) => {
          if (provider?.name === SPAWN_PROVIDER) startListening();
        });
        return () => offAdded?.();
      }
      return undefined;
    });
  });

  return delegation;
}
