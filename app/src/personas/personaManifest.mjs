// personas/personaManifest.mjs — #2461 slice 4: the persona-surface manifest, generated from the
// surface registry. This module also DEFINES the one contract format (kc-surface-contract/1) that
// the Astryx contract law (#2444, spec 2026-11-29) puts every KC-1 surface under; the persona
// surface is that law's first full citizen.
//
//   Q1 (program ruling): ONE REGISTRY, BOTH SURFACES — this generator reads ONLY the registries
//       (personas/surfaceRegistry.mjs + personas/registry.mjs). The committed manifest file
//       (personas/personaSurface.manifest.json, written by app/scripts/writePersonaManifest.mjs)
//       and what the slice-5 bridge will serve both come from this one generation, so they
//       cannot drift apart. personaManifest.selfcheck.mjs pins the committed file byte-identical
//       to a fresh generation: a registry change without regeneration fails the build (#2444
//       ruling 4 — pinned in CI).
//   Contract minimum (the Astryx shape): every covered surface states Discover (capabilities,
//       commands, sub-surfaces), Query (typed reads with schemas), Act (typed command schemas —
//       inputs, outputs, failure modes), Verify (state readback sufficient to confirm a result),
//       plus the format version and the surface's own version.
//   #2444 ruling 3: DESCRIPTION ONLY. The manifest states what the surface CAN do and grants
//       nothing — no acting is wired here, no behaviour changes anywhere, and this module is
//       imported by nothing in the live instrument (tooling + its selfcheck only).
//   Q3: every persona appears from day one, tier-marked. Tier 1 is served with the full contract;
//       Tiers 2 and 3 are documented with empty query/act lists — nothing is invented for a
//       surface that does not exist yet.
//   Q6: the head-consumption registry is stated per persona (registry only — no head is created,
//       loaded, or changed here).
//
// The Act schemas for the reply verbs are the shapes curator/mindContract.js's validateReply and
// curator/mindConduct.js's validateRouteOp actually enforce, with every enum and bound taken from
// the registry's limits (which import the enforcing modules' own constants) — never re-typed here.
// Where a verb is a standing rule rather than an invoked reply (the brake, sway), the schema says
// so (`invocation: 'standing'`) instead of inventing a call shape. Persona copy law: the manifest
// carries ids, schemas and source pointers only — no persona lines.

import {
  PERSONA_SURFACE,
  PERSONA_SURFACE_SCHEMA,
  HEAD_CONSUMPTION_SCHEMA,
  HEAD_EARN_IN,
  SURFACE_TIERS,
  SURFACE_ROSTER,
  headConsumptionFor,
} from './surfaceRegistry.mjs';
import { getPersona, PERSONA_SCHEMA } from './registry.mjs';

/** The ONE contract format (#2444): every covered surface's manifest is stated in this shape. */
export const SURFACE_CONTRACT_FORMAT = 'kc-surface-contract/1';
/** This surface's id in the contract; its version is the registry schema it is generated from. */
export const PERSONA_MANIFEST_SURFACE_ID = 'persona-surface';
/** The committed manifest file, relative to app/src (written by app/scripts/writePersonaManifest.mjs). */
export const PERSONA_MANIFEST_FILE = 'personas/personaSurface.manifest.json';

const srcPtr = (s) => ({ module: s.module, export: s.export });

// ── schema fragments (JSON-Schema-shaped, descriptive) ──────────────────────────────────────────

const faceStateSchema = (limits) => ({
  description:
    'a face state: a canonical code as a bare string, or an invented state object (shape-validated, never membership-validated)',
  oneOf: [
    { type: 'string', enum: [...limits.canonicalStates] },
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'canonical code (upper-cased) or an invented id, kept as spelled' },
        intensity: { type: 'number', minimum: 0, maximum: 1 },
        decay: { type: 'integer', minimum: 0, maximum: limits.maxDecayBars, description: 'decay in bars; 0 = hold' },
      },
      required: ['id', 'intensity'],
    },
  ],
});

const lineSchema = (limits) => ({ type: 'string', minLength: 1, maxLength: limits.maxLine });

const replyShell = (limits, own) => ({
  type: 'object',
  properties: { ...own, state: faceStateSchema(limits), line: lineSchema(limits) },
});

const validatedReplyOutput = (what) => ({
  description: `${what} — the validated reply as a clean object (unknown keys dropped), or null: a null reply is dropped by the thinker and never reaches the stage`,
  oneOf: [{ type: 'object' }, { type: 'null' }],
});

const DROPPED = 'a malformed reply fails validation (validateReply returns null) and is dropped — it never reaches the stage';

// ── Act schemas per verb, keyed by the registry's verb ids ──────────────────────────────────────

const ACT_SCHEMAS = {
  davis: (e) => ({
    'propose-asset': {
      invocation: 'reply',
      input: replyShell(e.limits, {
        propose: {
          description: 'add one cast asset, or nothing',
          oneOf: [
            { type: 'null' },
            {
              type: 'object',
              properties: { assetId: { type: 'string', minLength: 1, maxLength: 64 } },
              required: ['assetId'],
            },
          ],
        },
      }),
      output: validatedReplyOutput('propose one asset or nothing, with an optional face state and line'),
      failureModes: [DROPPED, 'a proposal names an asset the cast cannot take: nothing is added'],
    },
    'route-edit': {
      invocation: 'reply',
      input: {
        type: 'object',
        properties: {
          route: {
            description: 'one route-table edit, carried on the same reply as the proposal',
            type: 'object',
            properties: {
              op: { enum: [...e.limits.routeOps] },
              input: { type: 'string', description: 'the route input the edit touches' },
              target: { type: 'string', description: 'the route target (add / remove / depth)' },
              from: { type: 'string', description: 'retarget: the target moved away from' },
              to: { type: 'string', description: 'retarget: the target moved to (must differ from `from`)' },
              depth: { type: 'number', description: 'add / depth: the route depth, bounded per target tier' },
              key: { enum: [...e.limits.spectrumParams], description: 'spectrum: which mark parameter moves' },
              value: { type: 'number', description: 'spectrum: the parameter value, bounded per key' },
            },
            required: ['op'],
          },
        },
      },
      output: {
        description:
          'the validated edit (a clean op object), or no edit: an explicit null route is "no edit", never malformed',
        oneOf: [{ type: 'object' }, { type: 'null' }],
      },
      failureModes: [
        'a malformed route op fails the WHOLE reply (validateRouteOp returns false) — the reply is dropped',
        'the edit lands only on a phrase boundary, and only while audio is live',
        'an edit that cannot apply (missing or duplicate pair, table at maxRoutes) changes nothing',
      ],
    },
  }),
  lois: (e) => ({
    critique: {
      invocation: 'reply',
      input: replyShell(e.limits, {
        critique: {
          description: 'one target with a small signed nudge, or none',
          oneOf: [
            { type: 'null' },
            {
              type: 'object',
              properties: {
                target: { type: 'string', minLength: 1, maxLength: 40 },
                delta: {
                  type: 'number',
                  minimum: -e.limits.critiqueDeltaMax,
                  maximum: e.limits.critiqueDeltaMax,
                  description: 'the signed nudge; |delta| above the cap is malformed, never clamped',
                },
              },
              required: ['target', 'delta'],
            },
          ],
        },
      }),
      output: validatedReplyOutput('one critique or none, with an optional face state and line'),
      failureModes: [DROPPED],
    },
    brake: {
      invocation: 'standing',
      input: {
        type: 'object',
        description:
          "not an invoked command: the standing brake the conductor applies to Davis's replies under LOIS's flat call — this schema states what it acts on, and the bounds live in limits (brakeAt / brakeMax)",
        properties: { reply: { type: 'object', description: "a Davis reply whose boldness is read against brakeAt" } },
      },
      output: {
        type: 'object',
        description:
          'the reply held to bold at most brakeMax — plus the one bolder reply the brake allows (#2159, reach fix 2)',
      },
      failureModes: ['the brake never widens a reply; beyond the one allowed bolder reply, boldness is held'],
    },
    'judge-deal': {
      invocation: 'standing',
      input: {
        type: 'object',
        description: 'the dealt round under review in the review loop (the standing deal and its layout)',
      },
      output: {
        type: 'object',
        description: 'a keep / pass judgment; a pass cuts the deal in the review loop',
      },
      failureModes: ['the judgment ranks and cuts deals; it never deals one itself'],
    },
    'poem-revision-request': {
      invocation: 'standing',
      input: {
        type: 'object',
        description: 'a standing poem and the render read against it (empty-vs-crowded registers)',
      },
      output: {
        type: 'object',
        description: 'a revision REQUEST on the standing poem — LOIS requests, never writes',
      },
      failureModes: [
        'a request is advisory only: the poem stands until its owner revises it — on type the personas only ever request (#2150/#2151 law)',
      ],
    },
  }),
  queen: (e) => ({
    'mood-reply': {
      invocation: 'reply',
      input: {
        type: 'object',
        properties: {
          mood: { enum: [...e.limits.moods], description: 'the mood heard in the room' },
          lean: {
            type: 'object',
            description: 'optional gentle leans; only the listed keys are accepted',
            properties: Object.fromEntries(
              e.limits.leanKeys.map((k) => [k, { type: 'number', minimum: 0, maximum: 1 }]),
            ),
          },
        },
        required: ['mood'],
      },
      output: validatedReplyOutput('one mood, plus the accepted leans'),
      failureModes: [
        DROPPED,
        'she never speaks, never sets a face, never asks the stage — a reply shape that tries is malformed by construction',
      ],
    },
    sway: {
      invocation: 'standing',
      input: {
        type: 'object',
        description: 'not an invoked command: the keep standings her leans are tallied from',
        properties: { keeps: { type: 'object', description: 'keep counts — no sway below limits.minKeeps keeps' } },
      },
      output: {
        type: 'object',
        description: 'bounded sways delivered as hidden bias only, never surfaced',
      },
      failureModes: ['below minKeeps keeps there is no sway: the bias stays neutral'],
    },
  }),
};

// ── Query output schemas per read, keyed by the registry's read ids ─────────────────────────────

const showBlockOutput = {
  type: 'object',
  description: 'the standing show as the personas hear it',
  properties: {
    energy: { type: ['string', 'null'] },
    bpm: { type: ['integer', 'null'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    onsets: { type: 'integer', minimum: 0 },
    silent: { type: 'boolean' },
    sinceBars: { type: 'integer', minimum: 0 },
    flatBars: { type: 'integer', minimum: 0 },
    brake: { type: 'boolean', description: "present only while LOIS's brake stands on Davis" },
    routes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { input: { type: 'string' }, target: { type: 'string' }, depth: { type: 'number' } },
        required: ['input', 'target', 'depth'],
      },
    },
    owned: { type: 'array', items: { type: 'string' }, description: 'artist-owned targets' },
    spectrum: { type: 'object', description: 'the spectrum summary, when the trail holds a reading' },
    marks: { type: 'object', description: 'how the stage marks listen, when present' },
  },
};

const QUERY_OUTPUTS = {
  'room-context': {
    type: 'object',
    description: 'the compact room summary every trio persona is asked against (per-persona blocks, incl. the show block)',
  },
  'show-block': showBlockOutput,
  'spectrum-marks': (e) => ({
    type: 'object',
    description: 'how the stage marks listen to the spectrum, per parameter',
    properties: Object.fromEntries(
      e.limits.spectrumParams.map((k) => [
        k,
        { type: 'object', description: 'the mark mapping for this parameter (map / scale / displace / colour)' },
      ]),
    ),
  }),
  'render-features': {
    type: 'object',
    description: 'render features / stats for the render judge (the judge id is stated in limits)',
  },
  'vision-readings': {
    type: 'object',
    description: 'vision readings for the vision judge (a judge id, not a decision head — stated in limits)',
  },
  grudges: {
    type: 'object',
    description: 'the standings / grudges tallied from cuts',
  },
  'queen-head': {
    type: 'object',
    description: "the taste file's queen head, read through the deniable channel — hidden bias only, never surfaced",
  },
  'queen-timing-features': {
    type: 'object',
    description: 'timing features for her timing-inclination head (features version stated in the earn-in law)',
  },
  keeps: {
    type: 'object',
    description: 'keep counts — the standings her sway is tallied from (no sway below limits.minKeeps)',
  },
};

// ── Verify: state readback sufficient to confirm an action's result ─────────────────────────────

const decisionPublication = (e) => {
  const ch = e.channels.find((c) => c.name === 'mind:decision');
  return {
    id: 'decision-publication',
    source: srcPtr(ch.source),
    note: 'every decision is published on mind:decision — the readback that an ask was answered and what was decided',
  };
};

const VERIFY_EXTRA = {
  davis: (e) => [
    {
      id: 'show-block-reread',
      source: srcPtr(e.reads.find((r) => r.id === 'show-block').source),
      note: "a landed route edit is visible in the show block's routes on the next read",
    },
    {
      id: 'persona-action-record',
      source: { module: 'personas/personaActionRecord.mjs', export: 'checkPersonaActionRecord' },
      note: 'landed adjustments are written into the take record with persona, parameter, before → after (#2362 slice 1)',
    },
  ],
  lois: (e) => [
    {
      id: 'grudges-reread',
      source: srcPtr(e.reads.find((r) => r.id === 'grudges').source),
      note: 'a landed cut moves the standings the grudges are tallied from',
    },
    {
      id: 'persona-action-record',
      source: { module: 'personas/personaActionRecord.mjs', export: 'checkPersonaActionRecord' },
      note: 'landed adjustments are written into the take record with persona, parameter, before → after (#2362 slice 1)',
    },
  ],
  queen: (e) => [
    {
      id: 'queen-head-reread',
      source: srcPtr(e.reads.find((r) => r.id === 'queen-head').source),
      note: 'the only readback she has: her head re-read through the deniable channel — she is never surfaced, so no surface-facing readback exists',
    },
  ],
};

// ── generation ──────────────────────────────────────────────────────────────────────────────────

const tierNote = (tier) =>
  ({
    1: 'served in v1 — the trio (Q2)',
    2: 'side quest, only when ordered (Q3) — documented here, not served',
    3: 'side quest, later, verbs-as-tools not chat (Q3) — documented here, not served',
  })[tier];

function servedSurface(e) {
  const actSchemas = ACT_SCHEMAS[e.id](e);
  return {
    id: e.id,
    tier: e.tier,
    served: true,
    kind: e.kind,
    callsign: e.callsign,
    record: PERSONA_SCHEMA,
    discover: {
      capabilities: e.reads.map((r) => r.id),
      commands: e.verbs.map((v) => v.id),
      subSurfaces: [{ id: 'heads', schema: HEAD_CONSUMPTION_SCHEMA, note: 'the head-consumption registry (Q6)' }],
      channels: e.channels.map((c) => ({ name: c.name, kind: c.kind, source: srcPtr(c.source) })),
    },
    query: e.reads.map((r) => ({
      id: r.id,
      source: srcPtr(r.source),
      note: r.note,
      output: typeof QUERY_OUTPUTS[r.id] === 'function' ? QUERY_OUTPUTS[r.id](e) : QUERY_OUTPUTS[r.id],
    })),
    act: e.verbs.map((v) => ({
      id: v.id,
      source: srcPtr(v.source),
      note: v.note,
      ...actSchemas[v.id],
    })),
    verify: [decisionPublication(e), ...VERIFY_EXTRA[e.id](e)],
    limits: e.limits,
    heads: headConsumptionFor(e.id).map((h) => ({
      head: h.head,
      kind: h.kind,
      consumer: srcPtr(h.consumer),
      via: srcPtr(h.consumer.via),
      note: h.consumer.note,
    })),
  };
}

function documentedSurface(r) {
  const record = getPersona(r.id);
  return {
    id: r.id,
    tier: r.tier,
    served: false,
    documented: true,
    kind: record?.kind ?? null,
    callsign: record?.identity?.callsign ?? null,
    record: record ? PERSONA_SCHEMA : null,
    discover: { capabilities: [], commands: [], subSurfaces: [], channels: [] },
    query: [],
    act: [],
    verify: [],
    heads: [],
    note: tierNote(r.tier),
  };
}

/** The persona-surface manifest as data, generated from the registries only. Pure and deterministic. */
export function buildPersonaManifest() {
  const byId = new Map(PERSONA_SURFACE.map((e) => [e.id, e]));
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: PERSONA_MANIFEST_SURFACE_ID,
      version: PERSONA_SURFACE_SCHEMA,
      registry: PERSONA_SURFACE_SCHEMA,
      headRegistry: HEAD_CONSUMPTION_SCHEMA,
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    tiers: SURFACE_TIERS.map((t) => ({
      tier: t.tier,
      served: t.served,
      note: t.note,
      personas: SURFACE_ROSTER.filter((r) => r.tier === t.tier).map((r) => r.id),
    })),
    earnIn: HEAD_EARN_IN,
    surfaces: SURFACE_ROSTER.map((r) => (r.served ? servedSurface(byId.get(r.id)) : documentedSurface(r))),
  };
}

/** The canonical bytes of the manifest file: regeneration is byte-identical or it is drift. */
export const serializePersonaManifest = () => `${JSON.stringify(buildPersonaManifest(), null, 2)}\n`;
