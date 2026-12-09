// Pure configuration layer for the 智能体委派 (agent delegation) settings.
//
// Everything here is a pure JSON-in / JSON-out function with zero imports, so
// the exact same logic can run on the host (Node ESM) and inside the client
// half (a plain browser classic script, where this module is duplicated
// verbatim inside client.js — a parity test asserts the two stay identical).
//
// The settings namespace shape (volatile schema in index.js):
//
//   enabled       boolean            master switch, default true
//   activeScheme  string             id of the selected scheme, default 'default'
//   schemes       Array<Scheme>      at least the factory scheme 'default'
//
//   Scheme      { id: string, name: string, specialists: Record<agent, Assignment> }
//   Assignment  { enabled: boolean, model: 'inherit' | { provider, model },
//                 effort: string, externalTools: 'all' | string[] }
//
// Read-time normalization (normalizeConfig) repairs anything a hand edit or an
// older version may have written WITHOUT losing data: unknown fields and
// unknown specialists survive, missing entries are filled with defaults, and
// the factory scheme is re-created at the front when it is gone.

export const AGENT_IDS = ['explorer', 'oracle', 'designer', 'fixer', 'observer'];

export const FACTORY_SCHEME_ID = 'default';

/** Max scheme-name length after trimming (spec B: 1–40 characters). */
export const SCHEME_NAME_MAX = 40;

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Deep clone of a JSON-shaped value. Configs are stored as JSON, so this is total. */
export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function defaultAssignment() {
  return { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' };
}

/** A valid model reference: { provider: string, model: string }. */
export function isModelRef(value) {
  return isPlainObject(value) && typeof value.provider === 'string' && typeof value.model === 'string';
}

/**
 * Repair one assignment object into schema-valid shape (never mutating the
 * input). Written values must always satisfy the volatile schema: an invalid
 * value would make the host's volatile commit silently refuse the write and
 * could throw on the next fiber remount.
 */
export function normalizeAssignment(value) {
  const out = isPlainObject(value) ? cloneJson(value) : {};
  out.enabled = typeof out.enabled === 'boolean' ? out.enabled : true;
  out.model = isModelRef(out.model) ? out.model : 'inherit';
  out.effort = typeof out.effort === 'string' ? out.effort : 'default';
  const tools = out.externalTools;
  const validList = Array.isArray(tools) && tools.every((item) => typeof item === 'string');
  out.externalTools = tools === 'all' || validList ? (tools === 'all' ? 'all' : tools.slice()) : 'all';
  return out;
}

/** The factory scheme: every specialist enabled on inherited settings, unremovable. */
export function factoryScheme() {
  const specialists = {};
  for (const agent of AGENT_IDS) specialists[agent] = defaultAssignment();
  return { id: FACTORY_SCHEME_ID, name: '', specialists };
}

export function defaultConfig() {
  return { enabled: true, activeScheme: FACTORY_SCHEME_ID, schemes: [factoryScheme()] };
}

/** One scheme entry: repaired in place (never mutating the input). */
function normalizeScheme(entry) {
  const out = cloneJson(entry);
  if (typeof out.id !== 'string' || out.id === '') out.id = FACTORY_SCHEME_ID;
  if (typeof out.name !== 'string') out.name = '';
  if (!isPlainObject(out.specialists)) {
    out.specialists = {};
  } else {
    const specialists = {};
    for (const [key, value] of Object.entries(out.specialists)) {
      if (AGENT_IDS.includes(key)) {
        specialists[key] = normalizeAssignment(value);
      } else if (isPlainObject(value)) {
        specialists[key] = cloneJson(value);
      }
      // unknown keys with non-object values are dropped
    }
    for (const agent of AGENT_IDS) {
      if (!(agent in specialists)) specialists[agent] = defaultAssignment();
    }
    out.specialists = specialists;
  }
  return out;
}

/**
 * Repair an arbitrary stored config into the canonical shape. Returns a new
 * object; the input is never mutated.
 */
export function normalizeConfig(raw) {
  const base = isPlainObject(raw) ? raw : {};
  const enabled = typeof base.enabled === 'boolean' ? base.enabled : true;

  const rawSchemes = Array.isArray(base.schemes) ? base.schemes.filter(isPlainObject) : [];
  const schemes = [];
  const seenIds = new Set();
  let hasFactory = false;
  for (const entry of rawSchemes) {
    const scheme = normalizeScheme(entry);
    if (seenIds.has(scheme.id)) continue;
    seenIds.add(scheme.id);
    if (scheme.id === FACTORY_SCHEME_ID) hasFactory = true;
    schemes.push(scheme);
  }
  if (!hasFactory) schemes.unshift(factoryScheme());

  let activeScheme = typeof base.activeScheme === 'string' ? base.activeScheme : FACTORY_SCHEME_ID;
  if (!schemes.some((scheme) => scheme.id === activeScheme)) activeScheme = FACTORY_SCHEME_ID;

  return { enabled, activeScheme, schemes };
}

/** The active scheme object of a normalized config (always exists post-normalization). */
export function activeSchemeOf(config) {
  return config.schemes.find((scheme) => scheme.id === config.activeScheme) ?? null;
}

// ── scheme CRUD (ticket 03) ──────────────────────────────────────────────
// Validation and the create / rename / delete / select rules of spec B as
// pure functions. Reason codes are locale-neutral ('empty' | 'long' |
// 'duplicate'); the client maps them to zh/en hint copy.

/**
 * Validate a user-entered scheme name against the stored schemes.
 * Trimmed length must be 1–SCHEME_NAME_MAX; unique case-insensitively against
 * every other scheme's stored (trimmed) name. `excludeId` leaves one scheme
 * out of the duplicate check so a scheme may keep its own name on rename.
 * Returns { ok: true, name } with the trimmed name, or
 * { ok: false, reason: 'empty' | 'long' | 'duplicate' }.
 */
export function validateSchemeName(name, schemes, excludeId) {
  if (typeof name !== 'string') return { ok: false, reason: 'empty' };
  const trimmed = name.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  if (trimmed.length > SCHEME_NAME_MAX) return { ok: false, reason: 'long' };
  const lower = trimmed.toLowerCase();
  const list = Array.isArray(schemes) ? schemes : [];
  for (const scheme of list) {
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
export function nextSchemeId(schemes) {
  const taken = new Set(
    (Array.isArray(schemes) ? schemes : [])
      .map((scheme) => (isPlainObject(scheme) && typeof scheme.id === 'string' ? scheme.id : ''))
      .filter((id) => id !== ''),
  );
  for (let n = 1; ; n++) {
    const id = 'scheme-' + n;
    if (!taken.has(id)) return id;
  }
}

/** A brand-new scheme object: full deep copy of the source, new id and name. */
export function createSchemeFrom(source, id, name) {
  const scheme = cloneJson(isPlainObject(source) ? source : {});
  scheme.id = id;
  scheme.name = name;
  return scheme;
}

/**
 * Apply one user action to a (possibly unnormalized) config.
 * Returns the full next config, or null when the action is invalid.
 */
export function applyAction(config, action) {
  if (!isPlainObject(action) || typeof action.type !== 'string') return null;
  const next = normalizeConfig(config);
  if (action.type === 'toggleMaster') {
    if (typeof action.value !== 'boolean') return null;
    next.enabled = action.value;
    return next;
  }
  if (action.type === 'toggleSpecialist') {
    if (!AGENT_IDS.includes(action.agent) || typeof action.value !== 'boolean') return null;
    const scheme = activeSchemeOf(next);
    if (scheme === null) return null;
    const assignment = normalizeAssignment(scheme.specialists[action.agent]);
    const schemeIndex = next.schemes.indexOf(scheme);
    next.schemes[schemeIndex] = {
      ...cloneJson(scheme),
      specialists: { ...cloneJson(scheme.specialists), [action.agent]: { ...cloneJson(assignment), enabled: action.value } },
    };
    return next;
  }
  if (action.type === 'selectScheme') {
    if (typeof action.id !== 'string' || !next.schemes.some((scheme) => scheme.id === action.id)) return null;
    next.activeScheme = action.id;
    return next;
  }
  if (action.type === 'createScheme') {
    const verdict = validateSchemeName(action.name, next.schemes);
    if (!verdict.ok) return null;
    const source = activeSchemeOf(next);
    if (source === null) return null;
    // Full independent copy of the current scheme, appended in creation order,
    // and the new scheme becomes active (spec B: 新建方案).
    next.schemes.push(createSchemeFrom(source, nextSchemeId(next.schemes), verdict.name));
    next.activeScheme = next.schemes[next.schemes.length - 1].id;
    return next;
  }
  if (action.type === 'renameScheme') {
    if (typeof action.id !== 'string') return null;
    const scheme = next.schemes.find((entry) => entry.id === action.id);
    if (scheme === undefined || scheme.id === FACTORY_SCHEME_ID) return null; // factory: no rename
    const verdict = validateSchemeName(action.name, next.schemes, scheme.id);
    if (!verdict.ok) return null;
    const index = next.schemes.indexOf(scheme);
    next.schemes[index] = { ...cloneJson(scheme), name: verdict.name };
    return next;
  }
  if (action.type === 'deleteScheme') {
    if (typeof action.id !== 'string' || action.id === FACTORY_SCHEME_ID) return null; // factory: no delete
    const index = next.schemes.findIndex((entry) => entry.id === action.id);
    if (index === -1) return null;
    next.schemes.splice(index, 1);
    // Deleting the current scheme falls back to 默认; deleting any other
    // scheme leaves the selection untouched (spec B).
    if (next.activeScheme === action.id) next.activeScheme = FACTORY_SCHEME_ID;
    return next;
  }
  return null;
}

/**
 * Turn one user action into settings path operations (version-checked writes).
 * Whole-top-level-field writes only: every path targets a volatile field, the
 * write replaces that volatile subtree atomically, and unknown fields inside
 * it survive because the written value is the normalized config itself.
 * Returns the operations array, or null when the action is invalid.
 */
export function planWrite(config, action) {
  const next = applyAction(config, action);
  if (next === null) return null;
  if (action.type === 'toggleMaster') {
    return [{ op: 'set', path: ['enabled'], value: next.enabled }];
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
  // toggleSpecialist and renameScheme only touch the schemes subtree.
  return [{ op: 'set', path: ['schemes'], value: next.schemes }];
}
