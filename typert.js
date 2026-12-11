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
// inlined remote face (`opencodeSlim/snapshot`, `opencodeSlim/watch`) and with
// the service class in index.js (`snapshot()`, `async *watch(signal)`).

import { z } from 'zod';
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol';

let _snapshotResult$schema$value;
/** Connected MCP services plus terminal/blocked failures, recomputed per call. */
const _snapshotResult$schema = () =>
  (_snapshotResult$schema$value ??= z.object({
    connected: z
      .array(z.object({ id: z.string(), tools: z.array(z.object({ name: z.string(), readOnly: z.boolean().nullable() })) }))
      .describe('Servers with registered `mcp__<server>__*` tools, in registry order.'),
    failures: z
      .array(z.object({ id: z.string(), message: z.string() }))
      .describe('Servers in a terminal or blocked state, for diagnostics.'),
  }));

const $remote = createTypertRemoteInfo(
  {
    package: 'dsh-opencode-slim',
    methods: {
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
            },
            required: ['connected', 'failures'],
            additionalProperties: true,
          },
        },
        sourceLocation: { file: 'index.js', line: 168, column: 3 },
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
              },
              required: ['connected', 'failures'],
              additionalProperties: true,
            },
          },
        },
        sourceLocation: { file: 'index.js', line: 172, column: 3 },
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
          '/**\n * One hardened view of the connected MCP services. `connected` lists servers\n * with registered tools; `failures` lists terminal or blocked statuses.\n * Both recomputed per call, never cached.\n */',
        key: 'opencodeSlim',
        exportName: 'default',
        members: [
          {
            kind: 'method',
            name: 'snapshot',
            signature: '@Remote async snapshot(): Promise<OpencodeSlimServiceSnapshot>',
            summary: 'Return the current connected/failures view of the MCP services.',
            jsDoc:
              '/**\n * Recompute the view per call. Connected servers are those with registered\n * `mcp__<server>__*` tools (the registry is the ground truth for\n * "currently connected"); failures come from the manager\'s terminal and\n * blocked statuses.\n */',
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


