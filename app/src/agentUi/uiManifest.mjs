// agentUi/uiManifest.mjs — #2444 migration step 1 (§1.1 of the contract surface inventory): the
// agent UI surface stated in the ONE contract format, kc-surface-contract/1 — the format #2461
// slice 4 defined in personas/personaManifest.mjs, whose constant this module imports rather
// than re-typing (one format, defined once; the migration converges surfaces onto it, it does
// not fork per-surface dialects).
//
//   GENERATED FROM THE ONE REGISTRY — this generator reads ONLY agentUi/uiRegistry.mjs (plus
//       the format constant). The committed manifest file (agentUi/agentUi.manifest.json,
//       written by app/scripts/writeUiManifest.mjs) is a restatement of the registry's entries
//       in the format's names; there is no second hand-maintained list (the inventory's lesson,
//       and the reason the bridge manifest and the stress script already share this registry).
//       uiManifest.selfcheck.mjs pins the committed file byte-identical to a fresh generation:
//       a registry change without regeneration fails the build (#2444 ruling 4 — pinned in CI).
//   THE WRAPPER ONLY (the inventory's migration note for §1.1): the format version and the
//       surface's own version (AGENT_UI_SCHEMA, kc-agent-ui/1) are stamped here; the entry
//       fields are restated as Discover / Query / Act / Verify (§0's contract minimum). NO
//       channel changes, no behaviour changes: uiRegistry.mjs, uiBridge.mjs and the bridge's
//       own shipped manifest (buildManifest) are untouched — this contract DESCRIBES the same
//       surface the bridge serves, generated from the same registry, so the two cannot drift
//       apart in content.
//   #2444 ruling 3: DESCRIPTION ONLY. The manifest states what the surface CAN do and grants
//       nothing — the channels named under Act are the controls' own channels, restated; no
//       acting is wired here, and this module is imported by nothing in the live instrument
//       (tooling + its selfcheck only).
//
// The mapping, registry field → contract name:
//   panels (PANELS)            → discover.subSurfaces (with per-panel control counts)
//   every entry                → discover.controls (existence + plain-words description)
//   entry.reads                → discover.capabilities (the read surface, unioned) + one query
//                                entry per control that registers reads (the bridge read())
//   entry.channel              → act: one entry per control WITH a lawful channel, the channel
//                                restated verbatim; controls without a channel state no act
//                                entry — their registry note (the reason) rides on discover
//   entry.options/stops/range  → the act input's value schema (the registry's own values,
//                                never re-typed numbers — the selfcheck pins the equality)
//   entry.family               → the act input's required `param` (the instance key)
//   entry.walk / entry.stress  → carried on the act entry, as registered
//   readback around act        → verify: the bridge's act() before/after snapshots, the state()
//                                allowlist (exactly the registered read surface), stage(), and
//                                the shipped manifest itself — all named as data below, the
//                                same way slice 4 names its verify sources.

import { SURFACE_CONTRACT_FORMAT } from '../personas/personaManifest.mjs';
import { AGENT_UI_SCHEMA, PANELS, UI_CONTROLS } from './uiRegistry.mjs';

/** This surface's id in the contract; its version is the registry schema it is generated from. */
export const UI_MANIFEST_SURFACE_ID = 'agent-ui';
/** The committed manifest file, relative to app/src (written by app/scripts/writeUiManifest.mjs). */
export const UI_MANIFEST_FILE = 'agentUi/agentUi.manifest.json';

const json = (v) => JSON.parse(JSON.stringify(v));

// ── Act input/output schemas (JSON-Schema-shaped, descriptive) ──────────────────────────────────

// The value schema states the registry entry's OWN value domain: the exact option list, the
// segment stops (or an exact value inside the range, via the panel's exact editor), the slider
// range, a toggle's target state — never a bound re-typed here.
function valueSchema(c) {
  const desc = "the actuation value, in the units the control's channel emits";
  if (c.stops && c.range)
    return {
      description: `${desc}: a segment stop, or an exact value inside the range (the exact editor)`,
      anyOf: [{ enum: json(c.stops) }, { type: 'number', minimum: c.range.min, maximum: c.range.max }],
    };
  if (c.options) return { enum: json(c.options), description: desc };
  if (c.range) return { type: 'number', minimum: c.range.min, maximum: c.range.max, description: desc };
  if (c.kind === 'toggle')
    return {
      type: 'boolean',
      description:
        'an explicit target state; omitted, the actuation toggles — the negation of the first registered read',
    };
  return { description: desc };
}

function actInput(c) {
  const properties = { value: valueSchema(c) };
  if (c.family)
    properties.param = {
      description: "the family instance key — which instance of the repeated control (see the entry's note)",
    };
  return { type: 'object', properties, required: c.family ? ['param'] : [] };
}

// The bridge act() answer, identical for every command on this surface.
const ACT_OUTPUT = {
  type: 'object',
  description:
    "the bridge act() answer: the control's registered reads snapshotted before and after the actuation, so the caller verifies the change landed instead of trusting the report",
  properties: {
    ok: { type: 'boolean' },
    id: { type: 'string' },
    before: {
      type: ['object', 'null'],
      description: "the control's registered reads before the actuation (null when it registers no reads)",
    },
    after: {
      type: ['object', 'null'],
      description: "the control's registered reads after the actuation",
    },
    error: { type: 'string', description: 'present when ok is false: why the channel could not be performed' },
    noop: {
      type: 'boolean',
      description: 'present on a toggle actuated with the state it already holds: a no-op success',
    },
  },
  required: ['ok', 'id'],
};

const ACT_FAILURE =
  'the bridge reports the failure, never throws across the hook: a channel that cannot be performed answers { ok: false, error } and nothing changes';
const TOGGLE_NOOP = 'a toggle actuated with the state it already holds is a no-op success (noop: true), not a failure';

// ── Query output schemas ────────────────────────────────────────────────────────────────────────

const readsOutput = (reads) => ({
  type: 'object',
  description: "the bridge read() answer values: the control's registered read paths resolved live, keyed by path",
  properties: Object.fromEntries(reads.map((p) => [p, { description: `the live value at ${p}` }])),
});

const STAGE_OUTPUT = {
  type: 'object',
  description: 'the stage readback: fps / node count / tape / watchdog / build, read live from the store',
  properties: {
    build: { type: 'string' },
    fps: { type: ['number', 'null'] },
    nodeCount: { type: ['number', 'null'] },
    tapePct: { type: 'number' },
    running: { type: 'boolean' },
    slowRender: { type: 'boolean' },
    slowRenderSource: { type: ['string', 'null'] },
    watchdog: { type: 'boolean' },
    lastWatchdogReason: { description: 'the last watchdog stop reason, when one is recorded' },
    quality: { type: ['string', 'null'] },
  },
};

// ── generation ──────────────────────────────────────────────────────────────────────────────────

const readSurface = () => [...new Set(UI_CONTROLS.flatMap((c) => c.reads ?? []))].sort();
const channelled = () => UI_CONTROLS.filter((c) => c.channel);

/** The agent-UI contract manifest as data, generated from the registry only. Pure and deterministic. */
export function buildUiManifest() {
  const byPanel = {};
  for (const p of PANELS) byPanel[p.id] = 0;
  for (const c of UI_CONTROLS) byPanel[c.panel] += 1;
  const capabilities = readSurface();
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: UI_MANIFEST_SURFACE_ID,
      version: AGENT_UI_SCHEMA,
      registry: AGENT_UI_SCHEMA,
      bridge: { hook: 'window.__KC_UI__', module: 'agentUi/uiBridge.mjs', export: 'installAgentUi' },
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities,
      commands: channelled().map((c) => c.id),
      subSurfaces: PANELS.map((p) => ({ id: p.id, label: p.label, where: p.where, controls: byPanel[p.id] })),
      controls: UI_CONTROLS.map((c) => ({
        id: c.id,
        panel: c.panel,
        label: c.label,
        kind: c.kind,
        does: c.does,
        stress: c.stress,
        channelKind: c.channel ? c.channel.kind : null,
        ...(c.family ? { family: true } : {}),
        ...(c.reads ? { reads: [...c.reads] } : {}),
        ...(c.note ? { note: c.note } : {}),
        source: c.source,
      })),
    },
    query: [
      ...UI_CONTROLS.filter((c) => c.reads && c.reads.length > 0).map((c) => ({
        id: c.id,
        source: c.source,
        output: readsOutput(c.reads),
      })),
      {
        id: 'bridge.state',
        source: 'agentUi/uiBridge.mjs',
        note: 'the whole registered read surface in one read (the bridge state()): every read path any control registers, plus the bridge module reads; unregistered keys are refused by name',
        output: {
          type: 'object',
          description: 'the registered read paths resolved live, keyed by path',
          properties: Object.fromEntries(capabilities.map((p) => [p, { description: `the live value at ${p}` }])),
        },
      },
      {
        id: 'bridge.stage',
        source: 'agentUi/uiBridge.mjs',
        note: 'the bridge stage(): the live stage readback an agent checks around a run of actuations',
        output: STAGE_OUTPUT,
      },
    ],
    act: channelled().map((c) => ({
      id: c.id,
      panel: c.panel,
      kind: c.kind,
      description: c.does,
      source: c.source,
      channel: json(c.channel),
      input: actInput(c),
      output: ACT_OUTPUT,
      failureModes: [ACT_FAILURE, ...(c.kind === 'toggle' ? [TOGGLE_NOOP] : [])],
      stress: c.stress,
      ...(c.family ? { family: true } : {}),
      ...(c.walk ? { walk: json(c.walk) } : {}),
      ...(c.note ? { note: c.note } : {}),
    })),
    verify: [
      {
        id: 'act-readback',
        source: { module: 'agentUi/uiBridge.mjs', export: 'act' },
        note: "every actuation answers { ok, id, before, after } — the control's registered reads snapshotted around the channel call, so the caller verifies the change landed (readback around act is this surface's design)",
      },
      {
        id: 'state-readback',
        source: { module: 'agentUi/uiBridge.mjs', export: 'stateSnapshot' },
        note: 'state() answers exactly the registered read surface stated under discover.capabilities and refuses unregistered keys by name — the whole store is not a read surface',
      },
      {
        id: 'stage-readback',
        source: { module: 'agentUi/uiBridge.mjs', export: 'stage' },
        note: 'fps / node count / tape / watchdog / build, read live from the store — the run-level readback around a sequence of actuations',
      },
      {
        id: 'manifest-readback',
        source: { module: 'agentUi/uiBridge.mjs', export: 'installAgentUi' },
        note: "the live hook's manifest() serves the registry's own JSON form (buildManifest) — generated from the same registry this contract is generated from, so the served manifest and this contract state the same controls",
      },
    ],
  };
}

/** The canonical bytes of the manifest file: regeneration is byte-identical or it is drift. */
export const serializeUiManifest = () => `${JSON.stringify(buildUiManifest(), null, 2)}\n`;
