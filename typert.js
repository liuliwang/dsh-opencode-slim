// Strict Typert host face for the external-tools service (ticket 05).
//
// The typert-loader discovers this artifact through package.json's
// exports["./typert"] entry, validates the TYPERT manifest, and registers its
// invocation descriptors in the app-wide registry (`ctx.typert.local`). The
// gateway then claims `opencodeSlim/snapshot` and `opencodeSlim/watch` through
// the registry's own descriptor table — the same first-class path every
// shipped plugin (mcp-manager, plugin-manager) uses — instead of relying on
// live-service SRC discovery, whose claim cache the gateway only refreshes on
// its own fiber's service events.
//
// This file mirrors what @deepseek-ai/dsh-typert-generator emits for a
// `@Remote`-decorated service: no build step, but the same shape and the same
// validation contract. The wire facts must stay in lockstep with client.js's
// inlined remote face (`opencodeSlim/snapshot`, `opencodeSlim/watch`,
// `opencodeSlim/vision`) and with the service class in index.js (`snapshot()`,
// `async *watch(signal)`, `vision(providers)`).

import { z } from 'zod';
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol';

let _snapshotResult$schema$value;
/** Connected MCP services plus terminal/blocked failures, recomputed per call. */
const _snapshotResult$schema = () =>
  (_snapshotResult$schema$value ??= z.object({
    connected: z
      .array(z.object({ id: z.string(), tools: z.array(z.object({ name: z.string(), readOnly: z.boolean().nullable() })) }))
      .describe('Servers with registered `mcp__<server>__*` tools, in registry order; ticket 13-A also lists manager-connected servers whose tool detail is unreadable right now, as `tools: []` entries the client renders 可用但无法判定.'),
    failures: z
      .array(z.object({ id: z.string(), message: z.string() }))
      .describe('Servers in a terminal or blocked state, for diagnostics.'),
    chainSupported: z
      .boolean()
      .describe('Ticket 05: whether the host exposed the interception contract; false locks the settings chain panel with an honest unsupported note.'),
    conversation: z
      .object({ provider: z.string(), model: z.string(), effort: z.string(), at: z.string() })
      .nullable()
      .describe('Ticket 08: the main session\'s last observed conversation route — the model and effort a completed main-session turn actually used; null until the first completed turn and after every restart.'),
  }));

let _visionProviders$schema$value;
/** Provider ids to query; duplicates and non-string entries are dropped by the service. */
const _visionProviders$schema = () => (_visionProviders$schema$value ??= z.array(z.string()));

let _visionResult$schema$value;
/** Per-provider model vision flags plus per-provider listing failures. */
const _visionResult$schema = () =>
  (_visionResult$schema$value ??= z.object({
    providers: z
      .array(
        z.object({
          id: z.string(),
          models: z
            .array(z.object({ id: z.string(), vision: z.boolean() }))
            .describe('Models that list successfully; `vision` is whether `inputModalities` contains "image".'),
        }),
      )
      .describe('Providers that listed successfully, one entry per requested id, request order.'),
    failures: z
      .array(z.object({ id: z.string(), message: z.string() }))
      .describe('Providers whose listing failed, with the reason; the call itself still succeeds.'),
  }));

let _doctorResult$schema$value;
/** One read-only self-check view: host faces plus per-specialist route preflights. */
const _doctorResult$schema = () =>
  (_doctorResult$schema$value ??= z.object({
    spawnProvider: z.boolean().describe('The host subagents service exposes the spawn provider (delegation can start children at all).'),
    llmService: z.boolean().describe('The llm service is reachable (route preflights can run).'),
    mcpFailures: z.number().describe('Count of MCP services in a terminal or blocked state (from the snapshot face).'),
    generatedAt: z.string().describe('ISO timestamp of when this view was computed.'),
    specialists: z
      .array(
        z.object({
          code: z.string(),
          enabled: z.boolean(),
          primary: z
            .object({ ok: z.boolean(), reason: z.string().optional() })
            .nullable()
            .describe('null = the primary model is 跟随主会话: nothing to preflight; the delegation preflights against the parent route at spawn time.'),
          fallbacks: z
            .array(z.object({ ok: z.boolean(), reason: z.string().optional() }))
            .describe('One verdict per configured fallback entry, in list order; an empty (unconfigured) entry reports ok without a reason.'),
        }),
      )
      .describe('One entry per specialist in the fixed directory order, enabled or not.'),
    capture: z
      .object({ at: z.string(), subagents: z.string(), llm: z.string() })
      .nullable()
      .describe('Issue-25 probe: what the face constructor captured at wire time (constructor names or null).'),
    wire: z
      .object({
        at: z.string(),
        subagents: z.string(),
        liveAtCapture: z.string(),
        liveNow: z.string(),
        parentSurfaces: z.number(),
        pendingParents: z.number(),
      })
      .nullable()
      .describe(
        'Issue-25 probe: what wireDelegation captured at apply time (spawn provider included) and what the same capture answers now; null when the trunk did not wire.',
      ),
    rootLive: z
      .object({ subagents: z.string(), llm: z.string() })
      .nullable()
      .describe('Issue-25 probe: what the root context still resolves for the same service names, read without inject.'),
    fiber: z
      .object({
        childState: z.string(),
        pluginState: z.string(),
        pluginInject: z.string(),
        pluginCommitted: z.string(),
        childInject: z.string(),
        childCommitted: z.string(),
      })
      .nullable()
      .describe('Issue-25 probe: plugin/face-child fiber states plus inject/committed key lists at doctor time.'),
    mainChain: z
      .object({
        persistent: z.boolean().describe('Whether the fallback record store has a live storage-domain handle.'),
        entries: z
          .array(
            z.object({
              ok: z.boolean().describe('Whether the entry route preflighted successfully.'),
              reason: z.string().optional().describe('Why the verdict failed, when ok is false.'),
              unset: z.boolean().optional().describe('True for an entry with no model configured; the walker skips it.'),
            }),
          )
          .describe('Ticket 04: per-entry availability verdicts, the same doctorRouteVerdict as the specialist chains.'),
        last: z
          .object({
            at: z.string(),
            from: z.object({ provider: z.string(), model: z.string(), effort: z.string() }),
            to: z.object({ provider: z.string(), model: z.string(), effort: z.string() }),
            code: z.string(),
            message: z.string(),
          })
          .nullable()
          .describe('The most recent successful reroute, or null before the first one.'),
      })
      .nullable()
      .describe('Main-session fallback chain records (ticket 02): null when the chain feature itself is off.'),
  }));

const $remote = createTypertRemoteInfo(
  {
    package: 'dsh-opencode-slim',
    methods: {
      'opencodeSlim/doctor': {
        service: 'opencodeSlim',
        description:
          'One read-only self-check view: whether the host faces delegation needs exist, and a route preflight verdict for every assigned primary model and fallback entry. Nothing here writes configuration; directory probing stays on the client side.',
        invocation: { kind: 'direct' },
        parameters: [],
        result: {
          mode: 'strict',
          typeSymbol: 'dsh-opencode-slim#opencodeSlim/doctor:result',
          create: _doctorResult$schema,
          description: 'faces booleans plus per-specialist preflight verdicts; never throws for a broken piece.',
          jsonSchema: {
            type: 'object',
            properties: {
              spawnProvider: { type: 'boolean' },
              llmService: { type: 'boolean' },
              mcpFailures: { type: 'number' },
              generatedAt: { type: 'string' },
              specialists: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    code: { type: 'string' },
                    enabled: { type: 'boolean' },
                    primary: {
                      type: ['object', 'null'],
                      properties: { ok: { type: 'boolean' }, reason: { type: 'string' } },
                      required: ['ok'],
                      additionalProperties: true,
                    },
                    fallbacks: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: { ok: { type: 'boolean' }, reason: { type: 'string' } },
                        required: ['ok'],
                        additionalProperties: true,
                      },
                    },
                  },
                  required: ['code', 'enabled', 'primary', 'fallbacks'],
                  additionalProperties: true,
                },
              },
              capture: {
                type: ['object', 'null'],
                properties: { at: { type: 'string' }, subagents: { type: 'string' }, llm: { type: 'string' } },
                required: ['at', 'subagents', 'llm'],
                additionalProperties: true,
              },
              wire: {
                type: ['object', 'null'],
                properties: {
                  at: { type: 'string' },
                  subagents: { type: 'string' },
                  liveAtCapture: { type: 'string' },
                  liveNow: { type: 'string' },
                  parentSurfaces: { type: 'number' },
                  pendingParents: { type: 'number' },
                },
                required: ['at', 'subagents', 'liveAtCapture', 'liveNow', 'parentSurfaces', 'pendingParents'],
                additionalProperties: true,
              },
              rootLive: {
                type: ['object', 'null'],
                properties: { subagents: { type: 'string' }, llm: { type: 'string' } },
                required: ['subagents', 'llm'],
                additionalProperties: true,
              },
              fiber: {
                type: ['object', 'null'],
                properties: {
                  childState: { type: 'string' },
                  pluginState: { type: 'string' },
                  pluginInject: { type: 'string' },
                  pluginCommitted: { type: 'string' },
                  childInject: { type: 'string' },
                  childCommitted: { type: 'string' },
                },
                required: ['childState', 'pluginState', 'pluginInject', 'pluginCommitted', 'childInject', 'childCommitted'],
                additionalProperties: true,
              },
              mainChain: {
                type: ['object', 'null'],
                properties: {
                  persistent: { type: 'boolean' },
                  entries: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        ok: { type: 'boolean' },
                        reason: { type: 'string' },
                        unset: { type: 'boolean' },
                      },
                      required: ['ok'],
                      additionalProperties: true,
                    },
                  },
                  last: {
                    type: ['object', 'null'],
                    properties: {
                      at: { type: 'string' },
                      from: {
                        type: 'object',
                        properties: { provider: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string' } },
                        required: ['provider', 'model', 'effort'],
                        additionalProperties: true,
                      },
                      to: {
                        type: 'object',
                        properties: { provider: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string' } },
                        required: ['provider', 'model', 'effort'],
                        additionalProperties: true,
                      },
                      code: { type: 'string' },
                      message: { type: 'string' },
                    },
                    required: ['at', 'from', 'to', 'code', 'message'],
                    additionalProperties: true,
                  },
                },
                required: ['persistent', 'entries', 'last'],
                additionalProperties: true,
              },
            },
            required: ['spawnProvider', 'llmService', 'mcpFailures', 'generatedAt', 'specialists', 'mainChain'],
            additionalProperties: true,
          },
        },
        sourceLocation: { file: 'index.js', line: 334, column: 3 },
      },
      'opencodeSlim/snapshot': {
        service: 'opencodeSlim',
        description:
          'One hardened view of the connected MCP services: which servers have registered tools and which sit in a terminal or blocked state.',
        invocation: { kind: 'direct' },
        parameters: [],
        result: {
          mode: 'strict',
          typeSymbol: 'dsh-opencode-slim#opencodeSlim/snapshot:result',
          create: _snapshotResult$schema,
          description: 'the current connected/failures view, recomputed per call, never cached.',
          jsonSchema: {
            type: 'object',
            properties: {
              connected: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, tools: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, readOnly: { type: ['boolean', 'null'] } }, required: ['name'], additionalProperties: true } } },
                  required: ['id', 'tools'],
                  additionalProperties: true,
                },
              },
              failures: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, message: { type: 'string' } },
                  required: ['id', 'message'],
                  additionalProperties: true,
                },
              },
              chainSupported: { type: 'boolean' },
              conversation: {
                type: ['object', 'null'],
                properties: {
                  provider: { type: 'string' },
                  model: { type: 'string' },
                  effort: { type: 'string' },
                  at: { type: 'string' },
                },
                required: ['provider', 'model', 'effort', 'at'],
                additionalProperties: false,
              },
            },
            required: ['connected', 'failures', 'chainSupported', 'conversation'],
            additionalProperties: true,
          },
        },
        sourceLocation: { file: 'index.js', line: 302, column: 3 },
      },
      'opencodeSlim/vision': {
        service: 'opencodeSlim',
        description:
          'Resolve which models of the requested providers accept image input. One llm.listModels round trip per provider, resolved in parallel; a provider whose listing fails lands in `failures` and the call still succeeds.',
        invocation: { kind: 'direct' },
        parameters: [
          {
            name: 'providers',
            source: 'json',
            description: 'Provider ids to query; duplicates and non-string entries are dropped.',
            codec: {
              mode: 'strict',
              typeSymbol: 'dsh-opencode-slim#opencodeSlim/vision:providers',
              create: _visionProviders$schema,
              jsonSchema: { type: 'array', items: { type: 'string' } },
            },
          },
        ],
        result: {
          mode: 'strict',
          typeSymbol: 'dsh-opencode-slim#opencodeSlim/vision:result',
          create: _visionResult$schema,
          description: 'per-provider model vision flags; models without modality facts report false.',
          jsonSchema: {
            type: 'object',
            properties: {
              providers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    models: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: { id: { type: 'string' }, vision: { type: 'boolean' } },
                        required: ['id', 'vision'],
                        additionalProperties: true,
                      },
                    },
                  },
                  required: ['id', 'models'],
                  additionalProperties: true,
                },
              },
              failures: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, message: { type: 'string' } },
                  required: ['id', 'message'],
                  additionalProperties: true,
                },
              },
            },
            required: ['providers', 'failures'],
            additionalProperties: true,
          },
        },
        sourceLocation: { file: 'index.js', line: 524, column: 3 },
      },
      'opencodeSlim/watch': {
        service: 'opencodeSlim',
        description:
          'Stream the same view: the current snapshot on subscription, then a fresh one after every MCP status change or tool-registry mutation. The client keeps its button and popover current from this stream without reopening settings.',
        mode: 'stream',
        invocation: { kind: 'direct' },
        parameters: [],
        cancellation: { parameter: 'signal' },
        result: {
          mode: 'strict',
          typeSymbol: 'dsh-opencode-slim#opencodeSlim/watch:result',
          create: _snapshotResult$schema,
          description: 'coalesced snapshots until the subscriber or the plugin stops.',
          jsonSchema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                connected: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { id: { type: 'string' }, tools: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, readOnly: { type: ['boolean', 'null'] } }, required: ['name'], additionalProperties: true } } },
                    required: ['id', 'tools'],
                    additionalProperties: true,
                  },
                },
                failures: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { id: { type: 'string' }, message: { type: 'string' } },
                    required: ['id', 'message'],
                    additionalProperties: true,
                  },
                },
                chainSupported: { type: 'boolean' },
                conversation: {
                  type: ['object', 'null'],
                  properties: {
                    provider: { type: 'string' },
                    model: { type: 'string' },
                    effort: { type: 'string' },
                    at: { type: 'string' },
                  },
                  required: ['provider', 'model', 'effort', 'at'],
                  additionalProperties: false,
                },
              },
              required: ['connected', 'failures', 'chainSupported', 'conversation'],
              additionalProperties: true,
            },
          },
        },
        sourceLocation: { file: 'index.js', line: 557, column: 3 },
      },
    },
  },
  z,
);

export const TYPERT = {
  package: 'dsh-opencode-slim',
  face: 'host',
  schemas: [],
  get invocations() {
    return $remote.descriptors;
  },
  model: {
    services: [
      {
        description:
          'Hardened live view of the MCP manager and tool registry for the settings-page external-tools face.',
        summary: 'Hardened live view of the MCP manager and tool registry.',
        tags: [],
        jsDoc:
          '/**\n * One hardened view of the connected MCP services. `connected` lists servers\n * with registered tools and, since ticket 13-A, manager-connected servers\n * whose tool detail is unreadable right now (`tools: []` entries);\n * `failures` lists terminal or blocked statuses.\n * Both recomputed per call, never cached.\n */',
        key: 'opencodeSlim',
        exportName: 'default',
        members: [
          {
            kind: 'method',
            name: 'doctor',
            signature: '@Remote async doctor(): Promise<OpencodeSlimDoctorView>',
            summary: 'Run the read-only self-check: faces booleans plus per-specialist route preflights.',
            jsDoc:
              '/**\n * One read-only diagnostic view for the settings page. Faces: the spawn\n * provider, the llm service, and the MCP failure count. Routes: every\n * assigned primary model and fallback entry goes through the same\n * llm.resolveCallConfig preflight the delegation walk uses, but without a\n * parent session. A primary on 跟随主会话 reports `primary: null` and an\n * unconfigured fallback entry reports `ok: true` — both preflight at\n * spawn time against the live parent route instead. Every piece degrades\n * in place; the call never throws for a broken component.\n */',
          },
          {
            kind: 'method',
            name: 'snapshot',
            signature: '@Remote async snapshot(): Promise<OpencodeSlimServiceSnapshot>',
            summary: 'Return the current connected/failures view of the MCP services.',
            jsDoc:
              '/**\n * Recompute the view per call. Connected servers are those with registered\n * `mcp__<server>__*` tools (the registry is the ground truth for\n * "currently connected"), plus manager-connected servers whose registry\n * detail is unreadable right now — they arrive as `tools: []` and the\n * client renders them 可用但无法判定; failures come from the manager\'s\n * terminal and blocked statuses.\n */',
          },
          {
            kind: 'method',
            name: 'vision',
            signature: '@Remote vision(providers: string[]): OpencodeSlimServiceVision',
            summary: 'Resolve which models of the given providers accept image input.',
            jsDoc:
              '/**\n * One llm.listModels round trip per requested provider, resolved in\n * parallel. A provider whose listing fails lands in `failures` instead of\n * failing the call. `inputModalities` containing "image" is the only\n * vision signal — models without modality facts report false.\n */',
          },
          {
            kind: 'method',
            name: 'watch',
            signature: "@Remote({ mode: 'stream' }) async* watch(signal: AbortSignal): AsyncIterable<OpencodeSlimServiceSnapshot>",
            summary: 'Stream the view: current snapshot first, then one after each status or tool-registry change.',
            jsDoc:
              '/**\n * Status changes surface on the manager\'s own context events, tool\n * registrations on the registry\'s — both bubble to the root, where\n * listeners survive regardless of which fiber did the emitting.\n * @param signal - subscription lifetime; aborting ends only this stream.\n * @returns coalesced snapshots until the subscriber or the plugin stops.\n */',
          },
        ],
        types: [],
      },
    ],
    events: [],
    objects: [],
  },
};
