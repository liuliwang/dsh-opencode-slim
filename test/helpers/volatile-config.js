// The host hands the plugin face a volatile Config: every declared field is a
// ref with .get(), and a bare property read sees the ref, not the value
// (issue 25: schemes silently emptied, every assignment degraded to the
// factory scheme). Face-level tests must feed THIS shape — a plain-object
// fixture hides the degradation, which is exactly the rule-2 lesson repeated
// (253/253 green tests coexisting with a live-host silent failure).
//
// Usage: wrap the plain literal at the last moment, e.g.
//   new OpencodeSlimToolsService(ctx, 'opencodeSlim', mcp, tools, llm, volatileConfig({ schemes: [...] }), providers)
export function volatileConfig(plain) {
  if (plain === undefined || plain === null) return plain;
  const ref = (value) => ({ get: () => value });
  const out = {};
  if ('enabled' in plain) out.enabled = ref(plain.enabled);
  if ('activeScheme' in plain) out.activeScheme = ref(plain.activeScheme);
  if ('schemes' in plain) out.schemes = ref(plain.schemes);
  if ('mainFallbacks' in plain) out.mainFallbacks = ref(plain.mainFallbacks);
  if ('externalToolExceptions' in plain) out.externalToolExceptions = ref(plain.externalToolExceptions);
  return out;
}
