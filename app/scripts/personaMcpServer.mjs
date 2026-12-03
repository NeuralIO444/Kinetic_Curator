// scripts/personaMcpServer.mjs — #2461 slice 5: the standalone MCP server for the persona surface.
//
//   node scripts/personaMcpServer.mjs        (stdio, newline-delimited JSON-RPC 2.0)
//
// Spec: the persona-interface program rulings (Matt, 2026-11-23, on the parent issue 2461):
//   Q4  bridge shape: STANDALONE MCP SERVER — a separate server stands next to KC-1 and speaks
//       the manifest; the app itself grows no server and no new endpoint. This file is that
//       server. It is tooling: nothing in the live instrument imports it, and it changes no
//       behaviour anywhere.
//   Q1  one registry, both surfaces — the bridge serves the SAME generation the committed
//       manifest file carries: it imports the generator (personas/personaManifest.mjs) and
//       builds the manifest from the registries at startup. It never reads the committed JSON
//       and never forks the manifest logic, so the file and the live surface cannot drift.
//   Q2/Q3  v1 coverage is the Tier 1 trio only (davis, lois, queen). Tier 2/3 personas are
//       documented in what the bridge serves (their manifest entries, served: false) and every
//       act against them is refused — documented is not served.
//   Q5  bridge authority: READ + ACT. Read = the surface itself (roster, manifest, per-persona
//       entries, verb schemas). Act = invoking a persona's lawful verbs, ONLY through the
//       persona's existing channel and its existing fail-closed validation: a candidate reply
//       is checked against the manifest's Act schema for that verb and then run through the
//       channel's own validator (curator/mindContract.js validateReply — the exact gate every
//       persona reply passes before it may reach the stage). What comes back is the validated
//       decision, the clean object the channel itself would carry. The bridge invents no new
//       powers: standing verbs (invocation: 'standing' — the brake, judge-deal, the poem
//       revision request, sway) are rules, not calls, and invoking one is refused; unregistered
//       personas, verbs and shapes are refused; a reply either validator drops is refused.
//       Delivery into a live performance remains the instrument's own channels (mind:decision
//       and its readbacks, as the manifest's Verify section states) — per Q4 this bridge grows
//       no endpoint into the app to deliver through.
//   Q6  heads stay registry-only in v1: the bridge serves head consumption as registered data
//       (inside each persona's manifest entry) and wires no head.
//   Queen-deniability (Matt, 2026-11-25): his own local agent/MCP surface is EXEMPT — the Queen
//       is named honestly here, as she is in the manifest this bridge serves. Nothing public or
//       performed changes; this server is never rendered and never saved by the instrument.
//
// Persona copy law: the bridge carries ids, schemas and source pointers only — no persona lines.
// Fail-closed throughout: any doubt at any gate is a refusal, never a partial decision.

import { createInterface } from 'node:readline';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildPersonaManifest, SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { validateReply, isInvented } from '../src/curator/mindContract.js';

export const MCP_SERVER_NAME = 'kc-persona-bridge';
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

/** The one generation both surfaces serve (Q1) — built once from the registries at startup. */
const MANIFEST = buildPersonaManifest();
const SURFACES = new Map(MANIFEST.surfaces.map((s) => [s.id, s]));
const ROSTER_IDS = MANIFEST.surfaces.map((s) => s.id);
const SERVED_IDS = MANIFEST.surfaces.filter((s) => s.served).map((s) => s.id);
const surfaceOf = (id) => SURFACES.get(id) ?? null;

// ── the manifest Act-schema check (a JSON-Schema subset, fail-closed) ───────────────────────────
//
// The manifest's Act inputs are JSON-Schema-shaped (type / properties / required / enum /
// minimum / maximum / minLength / maxLength / oneOf / items). This check understands exactly
// that subset; an unknown type name fails closed. Extra keys are NOT refused — the channel
// itself drops unknown keys (validateReply returns a clean copy), so the bridge matches the
// channel: shape is gated here, authority is the persona's own validator below.
const typeMatches = (v, t) => {
  switch (t) {
    case 'object':
      return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'array':
      return Array.isArray(v);
    case 'string':
      return typeof v === 'string';
    case 'number':
      return typeof v === 'number' && Number.isFinite(v);
    case 'integer':
      return Number.isInteger(v);
    case 'boolean':
      return typeof v === 'boolean';
    case 'null':
      return v === null;
    default:
      return false;
  }
};

function schemaProblems(v, s, path, problems) {
  if (!s || typeof s !== 'object') return;
  if (Array.isArray(s.oneOf)) {
    const fits = s.oneOf.some((branch) => {
      const inner = [];
      schemaProblems(v, branch, path, inner);
      return inner.length === 0;
    });
    if (!fits) problems.push(`${path}: matches none of the allowed shapes`);
    return;
  }
  if (s.type !== undefined) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.some((t) => typeMatches(v, t))) {
      problems.push(`${path}: expected ${types.join(' | ')}`);
      return;
    }
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => e === v)) problems.push(`${path}: not an allowed value`);
  if (typeof v === 'number') {
    if (s.minimum !== undefined && v < s.minimum) problems.push(`${path}: below the minimum ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) problems.push(`${path}: above the maximum ${s.maximum}`);
  }
  if (typeof v === 'string') {
    if (s.minLength !== undefined && v.length < s.minLength) problems.push(`${path}: shorter than ${s.minLength}`);
    if (s.maxLength !== undefined && v.length > s.maxLength) problems.push(`${path}: longer than ${s.maxLength}`);
  }
  if (typeMatches(v, 'object')) {
    if (Array.isArray(s.required)) for (const k of s.required) if (!(k in v)) problems.push(`${path}.${k}: required`);
    if (s.properties && typeof s.properties === 'object')
      for (const [k, sub] of Object.entries(s.properties))
        if (k in v) schemaProblems(v[k], sub, `${path}.${k}`, problems);
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => schemaProblems(x, s.items, `${path}[${i}]`, problems));
}

// ── tool results ────────────────────────────────────────────────────────────────────────────────

const toolOk = (payload) => ({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] });
const toolRefusal = (reason, extra = {}) => ({
  content: [{ type: 'text', text: JSON.stringify({ refused: true, reason, ...extra }, null, 2) }],
  isError: true,
});

// ── the tools (Discover / Query of the surface, plus the one Act) ───────────────────────────────

export const TOOLS = Object.freeze([
  Object.freeze({
    name: 'list_personas',
    description:
      'Discover: the persona roster as the manifest states it — every persona tier-marked, served flags as ruled (Tier 1 trio served in v1; Tiers 2 and 3 documented, not served).',
    inputSchema: { type: 'object', properties: {} },
  }),
  Object.freeze({
    name: 'get_manifest',
    description: `Query: the full persona-surface manifest in the one contract format (${SURFACE_CONTRACT_FORMAT}), generated live from the same registry the committed manifest file is generated from — the two cannot drift.`,
    inputSchema: { type: 'object', properties: {} },
  }),
  Object.freeze({
    name: 'get_persona_surface',
    description:
      "Query: one persona's manifest entry — Discover / Query / Act / Verify, limits, and head consumption as registered. Unserved tiers return their documented entry (served: false, empty surface).",
    inputSchema: {
      type: 'object',
      properties: { persona: { type: 'string', enum: [...ROSTER_IDS] } },
      required: ['persona'],
    },
  }),
  Object.freeze({
    name: 'get_verb',
    description:
      "Query: one registered verb's Act entry for a served persona — invocation kind, typed input and output schemas, and failure modes.",
    inputSchema: {
      type: 'object',
      properties: { persona: { type: 'string', enum: [...SERVED_IDS] }, verb: { type: 'string', minLength: 1 } },
      required: ['persona', 'verb'],
    },
  }),
  Object.freeze({
    name: 'invoke_verb',
    description:
      "Act: invoke one of a served persona's reply verbs with a candidate reply. The reply is checked against the manifest's Act schema and then the persona's own channel validation (mindContract.validateReply); the validated decision is returned, or the act is refused — fail-closed, no partial decisions. Standing verbs are rules, not calls, and are refused.",
    inputSchema: {
      type: 'object',
      properties: {
        persona: { type: 'string', enum: [...SERVED_IDS] },
        verb: { type: 'string', minLength: 1 },
        reply: { type: 'object' },
      },
      required: ['persona', 'verb', 'reply'],
    },
  }),
]);

const personaArg = (args) => (typeof args?.persona === 'string' && args.persona ? args.persona : null);
const verbArg = (args) => (typeof args?.verb === 'string' && args.verb ? args.verb : null);

/** The served-persona gate shared by get_verb / invoke_verb. Returns { entry } or { refusal }. */
function servedGate(args) {
  const persona = personaArg(args);
  if (!persona) return { refusal: toolRefusal('persona is required (a persona id string)') };
  const entry = surfaceOf(persona);
  if (!entry)
    return { refusal: toolRefusal(`unknown persona '${persona}' — not on the roster (${ROSTER_IDS.join(', ')})`) };
  if (!entry.served)
    return {
      refusal: toolRefusal(
        `${persona} is Tier ${entry.tier} — documented in the manifest, not served in v1 (Q2/Q3: the trio only)`,
      ),
    };
  return { entry };
}

/** The registered-verb gate. Returns { act } or { refusal }. */
function verbGate(entry, args) {
  const verb = verbArg(args);
  if (!verb) return { refusal: toolRefusal('verb is required (a registered verb id string)') };
  const act = entry.act.find((a) => a.id === verb);
  if (!act)
    return {
      refusal: toolRefusal(
        `${entry.id} has no registered verb '${verb}' — its verbs are ${entry.act.map((a) => a.id).join(', ')}`,
      ),
    };
  return { act };
}

const HANDLERS = {
  list_personas: () =>
    toolOk({
      format: MANIFEST.format,
      surface: { id: MANIFEST.surface.id, version: MANIFEST.surface.version },
      tiers: MANIFEST.tiers,
      personas: MANIFEST.surfaces.map((s) => ({
        id: s.id,
        tier: s.tier,
        served: s.served,
        kind: s.kind,
        callsign: s.callsign,
        reads: s.discover.capabilities,
        verbs: s.discover.commands,
      })),
    }),

  get_manifest: () => toolOk(MANIFEST),

  get_persona_surface: (args) => {
    const persona = personaArg(args);
    if (!persona) return toolRefusal('persona is required (a persona id string)');
    const entry = surfaceOf(persona);
    if (!entry) return toolRefusal(`unknown persona '${persona}' — not on the roster (${ROSTER_IDS.join(', ')})`);
    return toolOk(entry);
  },

  get_verb: (args) => {
    const gate = servedGate(args);
    if (gate.refusal) return gate.refusal;
    const v = verbGate(gate.entry, args);
    if (v.refusal) return v.refusal;
    return toolOk({ persona: gate.entry.id, verb: v.act });
  },

  invoke_verb: (args) => {
    const gate = servedGate(args);
    if (gate.refusal) return gate.refusal;
    const v = verbGate(gate.entry, args);
    if (v.refusal) return v.refusal;
    const { act } = v;
    // Standing verbs are rules the instrument applies, not calls anyone makes (the manifest
    // states their invocation honestly as 'standing') — invoking one invents a power (Q5).
    if (act.invocation !== 'reply')
      return toolRefusal(
        `${gate.entry.id}/${act.id} is a standing rule (invocation: standing), not an invoked command — it cannot be called`,
        { failureModes: act.failureModes },
      );
    const reply = args?.reply;
    if (!reply || typeof reply !== 'object' || Array.isArray(reply))
      return toolRefusal('reply must be an object — the candidate reply the persona would give', {
        failureModes: act.failureModes,
      });
    // Gate 1: the manifest's own Act schema for this verb (the contract's typed input).
    const problems = [];
    schemaProblems(reply, act.input, 'reply', problems);
    if (problems.length)
      return toolRefusal(
        `the reply fails the manifest's Act schema for ${gate.entry.id}/${act.id}: ${problems.join('; ')}`,
        {
          failureModes: act.failureModes,
        },
      );
    // Gate 2: the persona's existing channel validation — the exact fail-closed gate every
    // persona reply passes in the instrument. A reply it drops never reaches the stage there,
    // and it does not pass here either.
    const decision = validateReply(gate.entry.id, reply);
    if (decision === null)
      return toolRefusal(
        `the persona's own channel validation (curator/mindContract.js validateReply) dropped this reply for ${gate.entry.id}/${act.id} — it never reaches the stage`,
        { failureModes: act.failureModes },
      );
    return toolOk({ persona: gate.entry.id, verb: act.id, decision, invented: isInvented(gate.entry.id, decision) });
  },
};

// ── JSON-RPC 2.0 dispatch (pure: a parsed message in, a response object or null out) ───────────

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

function initialize(params) {
  const requested = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : null;
  return {
    protocolVersion: requested || DEFAULT_PROTOCOL_VERSION,
    capabilities: { tools: {} },
    serverInfo: { name: MCP_SERVER_NAME, version: MANIFEST.surface.version },
    instructions:
      "The Kinetic Curator persona surface (kc-surface-contract/1). Read tools serve the manifest the registry generates; invoke_verb acts only through a persona's existing channel validation, fail-closed. Tier 1 trio only in v1.",
  };
}

function callTool(params) {
  const name = params && typeof params.name === 'string' ? params.name : null;
  if (!name || !HANDLERS[name]) return { error: { code: -32602, message: `unknown tool: ${name ?? '(missing)'}` } };
  const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
  try {
    return { result: HANDLERS[name](args) };
  } catch (err) {
    // A handler fault is a refusal, never a crash and never a partial decision.
    return { result: toolRefusal(`the bridge refused the call: ${err instanceof Error ? err.message : String(err)}`) };
  }
}

export function handleJsonRpc(msg) {
  if (Array.isArray(msg)) {
    const out = msg.map((m) => handleJsonRpc(m)).filter((r) => r !== null);
    return out.length ? out : null;
  }
  if (!msg || typeof msg !== 'object') return null;
  const { id, method, params } = msg;
  const hasId = id !== undefined && id !== null;
  if (typeof method !== 'string')
    return hasId ? rpcError(id, -32600, 'invalid request: method must be a string') : null;
  if (!hasId) return null; // a notification is never answered
  switch (method) {
    case 'initialize':
      return rpcResult(id, initialize(params));
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS });
    case 'tools/call': {
      const r = callTool(params);
      return r.error ? rpcError(id, r.error.code, r.error.message) : rpcResult(id, r.result);
    }
    default:
      return rpcError(id, -32601, `method not found: ${method}`);
  }
}

// ── the stdio loop (only when run as the server) ────────────────────────────────────────────────

function serveStdio() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let response;
    try {
      response = handleJsonRpc(JSON.parse(trimmed));
    } catch {
      response = rpcError(null, -32700, 'parse error');
    }
    if (response !== null) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
  rl.on('close', () => process.exit(0));
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) serveStdio();
