// gl/takeManifest.mjs — #2444 migration step 3 (§3.1 of the contract surface inventory): the
// take contract (.kcperf) stated in the ONE contract format, kc-surface-contract/1 — the format
// #2461 slice 4 defined in personas/personaManifest.mjs, whose constant this module imports
// rather than re-typing (one format, defined once; the migration converges surfaces onto it,
// it does not fork per-surface dialects).
//
//   A FILE CONTRACT, NOT A LIVE REGISTRY (the inventory's §3.1 migration note: "formalize what
//       exists"). This surface's sources of truth are the format modules' own structures:
//         · the header — PERFORMANCE_FORMAT / PERFORMANCE_VERSION / KERNEL_VERSION /
//           CHECKPOINT_EVERY / MAX_FRAMES / MACHINE_KEYS imported from gl/performanceFile.mjs
//           and its siblings, and the core field set DERIVED by running the recorder itself
//           (a plain finish and a world-stamped finish — the file's own code states its keys);
//         · the sections — the section registry lives only in components/PerformanceButton.jsx
//           (an inline `sections: {…}` literal a node script cannot import), so the section
//           names, factories and order are PARSED from that literal's source text — the same
//           source-text treatment the take selfchecks already give the registry
//           (formation.selfcheck pins its shape by regex) — and each section's record version
//           is IMPORTED from the record module that owns it (stressRecord, bandRecord, …).
//           The name → record-module join below is the one hand-kept table; the drift
//           selfcheck pins it both ways (every parsed registry name joined, every join entry
//           parsed, every version equal to the named module's named export), so a registry
//           change without a join update fails the build instead of rotting silently.
//         · the one optional the recorder runs here cannot reach — `initialState` (it needs a
//           live resolver snapshot) — is stated, and the drift selfcheck derives the full core
//           key universe from three recorder runs (plain / world / initialState) and pins this
//           contract's field set equal to it, fixtures included.
//       takeManifest.selfcheck.mjs pins the committed file (gl/take.manifest.json, written by
//       scripts/writeTakeManifest.mjs) byte-identical to a fresh generation: a format change
//       without regeneration fails the build (#2444 ruling 4).
//   NOTHING ABOUT THE FILE FORMAT CHANGES: performanceFile.mjs, performanceCapture.mjs,
//       playback.mjs, the record modules, the verifier and the fixtures are untouched — this
//       contract describes the take from outside and names verify:take as its Verify.
//   THE VERSIONS, AS THEY ARE: this surface carries several versions, not one — the format
//       version (4), the kernel version (kernel.v2), the input-log version (1) and a record
//       version per section. surface.version stamps the format's own stamp
//       (kc-performance/4, from PERFORMANCE_FORMAT / PERFORMANCE_VERSION); every other
//       version is stated where it rides, never collapsed into the stamp.
//   #2444 ruling 3: DESCRIPTION ONLY. The manifest states what the surface CAN do and grants
//       nothing — the Act entries restate the capture/play APIs' own verbs; no acting is
//       wired here, and this module is imported by nothing in the live instrument (tooling
//       + its selfcheck only).
//
// The mapping, take part → contract name:
//   the recorder's finish() keys → discover.header.fields (always vs optional, derived)
//   format / version / kernel / sim stamp / machine keys / checkpointing
//                                → discover.header (the K0 semantics header, restated —
//                                  docs/K0_TAKE_SEMANTICS.md §0–§3 as built; where the K0 doc
//                                  proposes what the code has not built — the `device` probe,
//                                  a stored simCheckpoints chain — the contract states the
//                                  code as it is, and the staging report flags the difference)
//   the sections registry        → discover.subSurfaces (each section, its record version)
//   the recap record             → discover.subSurfaces as an attached record (rides retro
//                                  saves only; it is not a registry section)
//   the fixtures on disk         → discover.fixtures (the replay gate's standing proof)
//   unpack / check / state reads → query
//   record / retro / play / seek / pack → act
//   verifyPerformance + verify:take + the checkpoint chain + the replay gate → verify

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../personas/personaManifest.mjs';
import {
  CHECKPOINT_EVERY,
  MACHINE_KEYS,
  MAX_FRAMES,
  PERFORMANCE_FORMAT,
  PERFORMANCE_VERSION,
  createPerformanceRecorder,
} from './performanceFile.mjs';
import { INPUT_LOG_VERSION } from '../engine/kernel/replay/inputLog.js';
import { KERNEL_VERSION } from '../engine/kernel/version.js';
import {
  DEFAULT_SIM_BACKENDS,
  KNOWN_SIM_BACKENDS,
  OPTIONAL_SIM_KERNELS,
  RUNNABLE_SIM_BACKENDS,
  SIM_KERNELS,
} from '../engine/kernel/simBackends.js';
import { HOUSE_WORLD } from '../data/world.js';
import { MOTION_LAW_VERSION } from '../engine/motionLaw.mjs';
import { LIVE_CLOCK_LAW } from '../engine/clockLaw.mjs'; // Beat clock BC2c (#2814)
import { GARDEN_LAW_VERSION } from '../engine/garden.js'; // GARDEN GD1 (#2837)
import { DRAW_LAW_VERSION } from '../engine/drawBands.mjs'; // WEAVE DO0 (#2894)
import { STRESS_RECORD_VERSION } from '../curator/stressRecord.js';
import { FORMATION_RECORD_VERSION } from '../curator/formation.js';
import { SHIFT_RECORD_VERSION } from '../curator/davisShift.js';
import { CLOCK_RECORD_VERSION } from '../curator/clockRecord.js';
import { MIND_RECORD_VERSION } from '../curator/mindRecord.js';
import { SPECTRUM_RECORD_VERSION } from '../curator/spectrumRecord.js';
import { ROUTE_RECORD_VERSION } from './routeRecord.mjs';
import { GESTURE_RECORD_VERSION } from './gestureRecord.mjs';
import { BIRTH_RECORD_VERSION } from '../curator/birthRecord.mjs';
import { TREATMENT_RECORD_VERSION } from '../curator/treatmentRecord.mjs';
import { GAIT_RECORD_VERSION } from '../curator/gaitRecord.mjs';
import { BAND_RECORD_VERSION } from '../personas/bandRecord.mjs';
import { WIRE_RECORD_VERSION } from '../personas/wireRecord.mjs';
import { PERSONA_ACTION_RECORD_VERSION } from '../personas/personaActionRecord.mjs';
import { RECAP_VERSION } from '../curator/megamindRecap.mjs';

/** This surface's id in the contract. */
export const TAKE_MANIFEST_SURFACE_ID = 'take';
/** The committed contract file, relative to app/src (written by scripts/writeTakeManifest.mjs). */
export const TAKE_CONTRACT_FILE = 'gl/take.manifest.json';
/** The component whose inline sections registry this contract parses (see the header note). */
export const TAKE_REGISTRY_SOURCE = 'components/PerformanceButton.jsx';
/** The fixtures directory, relative to this module — the replay gate's standing proof files. */
const FIXTURES_DIR = 'fixtures';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');

/**
 * The section registry, parsed from PerformanceButton.jsx's source text: the
 * `sections: { name: factory, … }` literal inside the startPerformance call, whitespace
 * flattened (the take selfchecks' own treatment of this file). Returns [{ name, factory }]
 * in registry order. Throws when the literal is not found in its expected shape — a
 * reshaped registry is drift the build must hear about, never a silent empty list.
 */
export function parseSectionRegistry(sourceText) {
  const flat = sourceText.replace(/\s+/g, ' ');
  const m = flat.match(/sections: \{([^}]*)\}/);
  if (!m) throw new Error('takeManifest: the sections registry literal was not found in PerformanceButton.jsx');
  return m[1]
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [name, factory] = pair.split(':').map((s) => s.trim());
      if (!name || !factory) throw new Error(`takeManifest: malformed registry entry "${pair}"`);
      return { name, factory };
    });
}

/**
 * The join: section name → the record module that owns its record, the version constant's
 * export name there, and the version itself, IMPORTED from that module above (never
 * re-typed — the value below is the imported binding). The drift selfcheck pins this table
 * both ways against the parsed registry and against each module's named export.
 */
export const SECTION_SOURCES = {
  stress: {
    module: 'curator/stressRecord.js',
    versionExport: 'STRESS_RECORD_VERSION',
    version: STRESS_RECORD_VERSION,
    note: "the stress signals and band changes, from the live tracker's state (#1354)",
  },
  formation: {
    module: 'curator/formation.js',
    versionExport: 'FORMATION_RECORD_VERSION',
    version: FORMATION_RECORD_VERSION,
    note: "the formation rule's signals and every hierarchy-form event (#1355)",
  },
  davis: {
    module: 'curator/davisShift.js',
    versionExport: 'SHIFT_RECORD_VERSION',
    version: SHIFT_RECORD_VERSION,
    note: "every davis-shift — a moth's traits, made once at birth (#1356)",
  },
  clock: {
    module: 'curator/clockRecord.js',
    versionExport: 'CLOCK_RECORD_VERSION',
    version: CLOCK_RECORD_VERSION,
    note: 'the BEAT BPM sequence — the start value and every change, by frame; with the loop time of each frame that rebuilds every bar on playback (#1461)',
  },
  mind: {
    module: 'curator/mindRecord.js',
    versionExport: 'MIND_RECORD_VERSION',
    version: MIND_RECORD_VERSION,
    note: 'every persona decision verbatim (backend, seed, invented, the reply, whether it asked the stage) — playback re-publishes these and never asks a backend (#1462)',
  },
  spectrum: {
    module: 'curator/spectrumRecord.js',
    versionExport: 'SPECTRUM_RECORD_VERSION',
    version: SPECTRUM_RECORD_VERSION,
    note: "the live spectrum steps' smoothed bins by frame — recorded only when the marks were up for at least one frame; dials at 0 for the whole take, no section (#1534)",
  },
  routes: {
    module: 'gl/routeRecord.mjs',
    versionExport: 'ROUTE_RECORD_VERSION',
    version: ROUTE_RECORD_VERSION,
    note: "the audio route table — the start table and every change by frame; playback hears through the take's routes (#1483)",
  },
  gestures: {
    module: 'gl/gestureRecord.mjs',
    versionExport: 'GESTURE_RECORD_VERSION',
    version: GESTURE_RECORD_VERSION,
    note: 'the ACCUM gestures (FREEZE / CLEAR / SWELL off the bus) by frame — playback re-fires them through the same bus (#1802)',
  },
  births: {
    module: 'curator/birthRecord.mjs',
    versionExport: 'BIRTH_RECORD_VERSION',
    version: BIRTH_RECORD_VERSION,
    note: 'every resolved KINETIC birth roll — the attempt, and the child whole when one was born; keeping the take banks its children through this section (#2037)',
  },
  treatments: {
    module: 'curator/treatmentRecord.mjs',
    versionExport: 'TREATMENT_RECORD_VERSION',
    version: TREATMENT_RECORD_VERSION,
    note: 'the treatment acts (RAY GUN arm / disarm / verdict off the bus) by frame, with their cause — accountability only; playback never consults it (#2010)',
  },
  gaits: {
    module: 'curator/gaitRecord.mjs',
    versionExport: 'GAIT_RECORD_VERSION',
    version: GAIT_RECORD_VERSION,
    note: 'every GAIT_ASSIGN that landed — the per-phrase picks, the user’s picks and locks (#2329)',
  },
  band: {
    module: 'personas/bandRecord.mjs',
    versionExport: 'BAND_RECORD_VERSION',
    version: BAND_RECORD_VERSION,
    note: "the band's conversation — who played, who answered, the verdict — plus the heads that steered and the rhythm leans, riding inside it; the factory declines while the band is off (#2387, #2389, #2394)",
  },
  wire: {
    module: 'personas/wireRecord.mjs',
    versionExport: 'WIRE_RECORD_VERSION',
    version: WIRE_RECORD_VERSION,
    note: 'the Wire shelf as it stood when the take began; the factory declines while the Wire is off (#2390)',
  },
  actions: {
    module: 'personas/personaActionRecord.mjs',
    versionExport: 'PERSONA_ACTION_RECORD_VERSION',
    version: PERSONA_ACTION_RECORD_VERSION,
    note: 'the attributed action record — every persona stage adjustment that actually executed (persona, parameter, before → after); accountability only, playback never consults it (#2362 slice 1)',
  },
};

/** The recap record, attached to a retro save after the fact — not a registry section. */
export const ATTACHED_SOURCES = {
  summary: {
    module: 'curator/megamindRecap.mjs',
    versionExport: 'RECAP_VERSION',
    version: RECAP_VERSION,
    note: "the capture's own “what just happened” summary, built from the take's log alone and attached to a retro save before packing (#1529); its door is the module's checkRecapRecord, fail-closed",
  },
};

// The core fields a finish() always carries, in the recorder's emission order, DERIVED by
// running the recorder on one synthetic frame (below) — plus the two optionals. `world` is
// derived the same way (a world-stamped finish); `initialState` is stated here (its run
// needs a live resolver snapshot) in performanceFile's own emission position — after
// `inputs`, before `world` — and the drift selfcheck pins the full set against three runs.
const FIELD_NOTES = {
  format: 'the format stamp; checkPerformance refuses any other value, fail-closed',
  version:
    'the take format version; parse is fail-closed on a mismatch — a version retires with no legacy replay path (the clean-break discipline recorded where the version lives)',
  kernelVersion: 'the resolver kernel that recorded the take; verification reports a mismatch, never fails on it',
  simLaw:
    "which law the take's sims ran under (K0 R1, as built): 'js-exact' — every sim kernel ran in JS; 'decisions-exact' — at least one ran on the GPU. Absent on takes recorded before the stamp existed, and read as all-JS",
  simBackends:
    'the versioned backend id per sim kernel (see discover.header.simStamp); absent together with simLaw, and malformed stamps are refused fail-closed',
  frames:
    'the frame count — the take ends on its last checkpoint, so this is that checkpoint’s frame + 1; frames after it were never hashed and are not in the file',
  truncated: 'true when recording stopped at MAX_FRAMES (20 minutes at 60 fps); a longer take is a new file',
  machineKeys:
    'the names of the input keys that describe the recording MACHINE, not the performance (MACHINE_KEYS) — a note, never an instruction: verification replays them as recorded, because that is the only way to prove the replay exact; playback takes them from the machine doing the playing',
  checkpointEvery: 'a checkpoint is stored every this many frames',
  checkpoints:
    '[{ frame, hash }] — the running hash chain’s value at each checkpoint frame; every frame’s output is folded into the chain, so one differing frame anywhere before a checkpoint changes it',
  inputs:
    'the input log — the resolver’s input sequence, diffed per frame; replaying it through a fresh resolver and landing on every checkpoint is the verification',
  initialState:
    'the mid-session start (#1367): the resolver snapshot, the chain seed and the session frame at the boundary the input log begins, so the take verifies from the snapshot instead of from launch; validated fail-closed, shared by the recorder and the checker',
  world:
    'the world the take was dealt under (#2104), stamped at its start in its door’s own shape — a stored world must be a fixed point of sanitizeWorld; a note, like the machine keys: verification does not consume it and the frame hash never sees it',
  film: 'the render law the take was recorded under (#2794 FILM: linear light + filmic curve) — true when FILM stood at the take’s start; absent means off, and every take before the stamp carries no key. Playback stands the take’s own law up over the live toggle; verification does not consume it and the frame hash never sees it. Never a PERFORMANCE_VERSION bump',
  dither:
    "the dither the take was recorded under (#2795: the resolve's STBN blue-noise TPDF vs the 4×4 Bayer) — 'stbn' when the STBN mask stood at the take's start; absent means 'bayer', and every take before the stamp carries no key. Playback stands the take's own dither up over the live setting, so a replay resolves with the same mask family (the slice follows the played frame); verification does not consume it and the frame hash never sees it. Never a PERFORMANCE_VERSION bump",
  colorMode:
    "the colour mode the take was played in (teamLab TL5.2 #2747; WAVE is WASH) — 'WASH' or 'INJECT', stamped at the take's start; absent means FADE, the default, and a FADE take carries no key. A note, like the world: verification does not consume it and the frame hash never sees it. Replay applying the stamp is the one-writer liveLoop slice (see docs/staging/agent2-2747-wash-ripple.md).",
  drawLaw:
    'the draw law the take was painted under (WEAVE DO0 #2894, spec docs/design/weave-spec.md §3, C-A) — an integer from engine/drawBands.mjs; absent means law 0, today\u2019s paint order, and a law-0 take carries no key. Law 1 is the authored bands (FLOOR → MARKS → TYPE → HEROES → LEAD: the lead paints last, mirror copies sit beside their originals). Since DO1 (#2895) the stage paints in bands and the live law is 1, so every take recorded live carries drawLaw: 1, and verifyPerformance / playback replay each take under its own stamped law. Checked fail-closed; the frame hash never sees the stamp itself. Never a PERFORMANCE_VERSION bump',
  garden:
    'the GARDEN law the take played under (GD0 #2836 / GD1 #2837, spec docs/design/garden-spec.md \u00a73) \u2014 an integer from engine/garden.js; absent means off (every take before GD1), and an off take carries no key. Law 1 is the oscillators (GD1); GD2 / GD3 add follow and layout morphs as laws 2 / 3, each keeping the earlier paths. Since GD1 the live law is 1, so every take recorded live carries garden: 1, and verifyPerformance / playback replay each take under its own stamped law. Checked fail-closed; the frame hash never sees the stamp itself. Never a PERFORMANCE_VERSION bump',
  clockLaw:
    'the clock law the take ran under (Beat clock BC1 #2813 / BC2c #2814, spec docs/design/beat-clock-spec.md C6: old takes replay as recorded) — an integer from engine/clockLaw.mjs; absent means law v0, today\u2019s clocks (the anchored kinemeRate clock and the resolver\u2019s driver clock), and a v0 take carries no key. Since BC2c every mover counts the frame clock\u2019s motionBeats (v1); BC3 (#2815) is v2, v1 with the kineme library periods snapped to note values; BC4 (#2816) is v3, v2 with tempo authority (a tap bends the beat into phase, the QUEEN\u2019s tempo glides), BC6 (#2818) is v4, v3 with the CULTURE dish fed from the loop clock through the recorded input, BC7 (#2819) is v5, v4 with the GPU kineme phases worked out in double (a stage that runs for days does not stutter), BC5 (#2817) is v6, v5 with the live swarm on a fixed step (the same motion at every frame rate), so every take recorded live carries clockLaw: 6 (a v1 take keeps the old periods); each recorded frame carries its own frame-clock record, and playback lays the stamp over the loop\u2019s view so the contract side counts the take\u2019s clocks too. Checked fail-closed; the frame hash never sees the stamp itself. Never a PERFORMANCE_VERSION bump',
  motionLaw:
    'the motion law the take ran under (teamLab TL1.1 #2732, R9: old takes replay as recorded) — an integer law version from engine/motionLaw.mjs; absent means law v0, and a v0 take carries no key. Since TL1.2 (#2733) the live law is v1, so every take recorded live carries motionLaw: 1, and verifyPerformance / playback replay each take under its own stamped law. Checked fail-closed (a law this build does not know is refused); the frame hash never sees the stamp itself. Never a PERFORMANCE_VERSION bump',
};
const FIELD_SOURCES = {
  inputs: 'gl/performanceFile.mjs + engine/kernel/replay/inputLog.js',
  simLaw: 'gl/performanceFile.mjs + engine/kernel/simBackends.js',
  simBackends: 'gl/performanceFile.mjs + engine/kernel/simBackends.js',
  motionLaw: 'gl/performanceFile.mjs + engine/motionLaw.mjs',
  clockLaw: 'gl/performanceFile.mjs + engine/clockLaw.mjs',
  garden: 'gl/performanceFile.mjs + engine/garden.js',
  drawLaw: 'gl/performanceFile.mjs + engine/drawBands.mjs',
  colorMode: 'gl/performanceFile.mjs + engine/colorMode.mjs',
};

/** One synthetic frame through the recorder — the file's own code stating its key set. */
function finishKeys(opts) {
  const r = createPerformanceRecorder(opts);
  r.onInput({ seed: 1 });
  r.onOutput({});
  return Object.keys(r.finish());
}

function coreFields() {
  // teamLab TL1.2 (#2733) — the baseline run is a law-v0 take: the live law is v1 now, so a default run carries the
  // stamp, but the key is still optional (every v0 take lacks it). The law-stamped run below derives it as optional.
  // WEAVE DO1 (#2895) — and a law-0 draw take, for the same reason: the live draw law is 1, the key still optional.
  // Beat clock BC2c (#2814) — and a v0 clock take, for the same reason: the live clock law is 1, the key still optional.
  const always = finishKeys({ motionLaw: 0, drawLaw: 0, clockLaw: 0, garden: 0 }); // GD1 (#2837): and an off garden
  const worldKeys = finishKeys({ world: HOUSE_WORLD });
  // teamLab TL1.1 (#2732) — the motion-law stamp, derived the same way (a law-stamped finish; it lands after world).
  const lawKeys = finishKeys({ world: HOUSE_WORLD, motionLaw: MOTION_LAW_VERSION });
  // #2794 — the FILM stamp, derived the same way (a film-stamped finish; it lands after motionLaw).
  const filmKeys = finishKeys({ world: HOUSE_WORLD, motionLaw: MOTION_LAW_VERSION, film: true });
  // #2795 — the dither stamp, derived the same way (an stbn-stamped finish; it lands after film).
  const ditherKeys = finishKeys({ world: HOUSE_WORLD, motionLaw: MOTION_LAW_VERSION, film: true, dither: 'stbn' });
  // teamLab TL5.2 (#2747) — the colour-mode stamp, derived the same way (a WASH-stamped finish).
  const washKeys = finishKeys({ world: HOUSE_WORLD, motionLaw: MOTION_LAW_VERSION, colorMode: 'WASH' });
  // Every stamp at once, so the optional keys come out in finish()'s own emission order (#2795 + #2747 merged).
  const allKeys = finishKeys({
    world: HOUSE_WORLD,
    motionLaw: MOTION_LAW_VERSION,
    drawLaw: DRAW_LAW_VERSION, // WEAVE DO0 (#2894)
    clockLaw: LIVE_CLOCK_LAW, // Beat clock BC2c (#2814); BC4 (#2816): the newest law is known before it is stampable
    garden: GARDEN_LAW_VERSION, // GARDEN GD1 (#2837)
    film: true,
    dither: 'stbn',
    colorMode: 'WASH',
  });
  if (![...ditherKeys, ...washKeys].every((k) => allKeys.includes(k)))
    throw new Error('takeManifest: the all-stamps run lost a key');
  const derivedOptional = allKeys.filter((k) => !always.includes(k));
  if (!worldKeys.every((k) => lawKeys.includes(k))) throw new Error('takeManifest: the law-stamped run lost a key');
  if (!lawKeys.every((k) => washKeys.includes(k)))
    throw new Error('takeManifest: the colour-mode-stamped run lost a key');
  if (!lawKeys.every((k) => filmKeys.includes(k))) throw new Error('takeManifest: the film-stamped run lost a key');
  // Emission order in finish(): the always keys (inputs last), then initialState, then
  // world. `world` is derived from the world-stamped run; `initialState` is stated in its
  // emission position (see the header note) and pinned by the drift selfcheck's third run.
  const optional = ['initialState', ...derivedOptional].filter((k, i, a) => a.indexOf(k) === i && !always.includes(k));
  const order = [...always, ...optional];
  return order.map((key) => ({
    key,
    presence: always.includes(key) ? 'always' : 'optional',
    source: FIELD_SOURCES[key] ?? 'gl/performanceFile.mjs',
    note: FIELD_NOTES[key],
  }));
}

// ── Act / Query / Verify schemas (JSON-Schema-shaped, descriptive) ─────────────────────────────

const PERF_OUTPUT = {
  type: 'object',
  description:
    'the performance object: the header and sections stated under discover — validated fail-closed by checkPerformance',
};
const TAKE_OUTPUT = {
  type: ['object', 'null'],
  description:
    'the finished take { perf, bytes, filename }, or null when there is nothing to finish (see failure modes)',
  properties: {
    perf: PERF_OUTPUT,
    bytes: { description: 'the packed .kcperf bytes (gzip of the JSON text)' },
    filename: { type: 'string' },
  },
};

// ── generation ──────────────────────────────────────────────────────────────────────────────────

/** The take contract manifest as data, generated from the format modules + the parsed registry. Deterministic. */
export function buildTakeManifest() {
  const registry = parseSectionRegistry(readFileSync(join(SRC, TAKE_REGISTRY_SOURCE), 'utf8'));
  const sections = registry.map(({ name, factory }) => {
    const src = SECTION_SOURCES[name];
    if (!src) throw new Error(`takeManifest: registry section "${name}" has no record source joined (SECTION_SOURCES)`);
    return {
      name,
      kind: 'section',
      factory,
      presence:
        'optional — the section rides only when its maker starts and finishes with data; a maker that declines, or a track that stays empty, leaves the file exactly as it was without it',
      record: { module: src.module, versionExport: src.versionExport, version: src.version },
      note: src.note,
    };
  });
  const attached = Object.entries(ATTACHED_SOURCES).map(([name, src]) => ({
    name,
    kind: 'attached',
    presence: 'optional — attached after capture, never by the recorder',
    record: { module: src.module, versionExport: src.versionExport, version: src.version },
    note: src.note,
  }));
  const fixtures = readdirSync(join(HERE, FIXTURES_DIR))
    .filter((f) => f.endsWith('.kcperf'))
    .sort()
    .map((f) => ({ file: `gl/fixtures/${f}` }));
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: TAKE_MANIFEST_SURFACE_ID,
      version: `${PERFORMANCE_FORMAT}/${PERFORMANCE_VERSION}`,
      file: {
        extension: '.kcperf',
        storedForm: 'gzip of JSON text, through the Web Streams API — the same code in the browser and in Node',
        module: 'gl/performanceFile.mjs',
      },
      versions: {
        format: { name: PERFORMANCE_FORMAT, version: PERFORMANCE_VERSION },
        kernel: KERNEL_VERSION,
        inputs: INPUT_LOG_VERSION,
      },
      registry: {
        module: TAKE_REGISTRY_SOURCE,
        note: 'the sections registry is an inline literal in the take button; this contract parses it from the source text (see the header note)',
      },
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['unpack-take', 'check-take', 'capture-state', 'playback-state'],
      commands: ['record-take', 'save-retro', 'play-take', 'seek-take', 'pack-take'],
      header: {
        format: PERFORMANCE_FORMAT,
        version: PERFORMANCE_VERSION,
        kernelVersion: KERNEL_VERSION,
        checkpointEvery: CHECKPOINT_EVERY,
        maxFrames: MAX_FRAMES,
        machineKeys: [...MACHINE_KEYS],
        simStamp: {
          kernels: [...SIM_KERNELS],
          optionalKernels: [...OPTIONAL_SIM_KERNELS],
          knownBackends: JSON.parse(JSON.stringify(KNOWN_SIM_BACKENDS)),
          runnableBackends: JSON.parse(JSON.stringify(RUNNABLE_SIM_BACKENDS)),
          defaults: { ...DEFAULT_SIM_BACKENDS },
          note: 'a take stamps which implementation ran each sim kernel, versioned like the kernel version, so a changed kernel is detectable; a kernel the stamp names only when it ran on the GPU (contacts) is omitted from an all-JS header, byte for byte',
        },
        fields: coreFields(),
        law: [
          'three tiers (K0 §1, as built): Tier D — decisions (the input log, deals, seeds, performer acts, stamped sim state, persona outputs) are exact on every device and are what the checkpoint chain proves; Tier S — sim outcomes (fluid, culture, swarm fields) are the recording device’s, and a GPU kernel’s field rides the take as recorded inputs, so replay re-derives from the recording itself; Tier P — presentation (FX, ACCUM, display fields) is never verified',
          `the decision chain: every frame's resolver output is folded into a running hash chain; the chain's value is stored every ${CHECKPOINT_EVERY} frames and the take ends on its last checkpoint — a checkpoint is a hash, not a snapshot, so seeking re-simulates from frame 0`,
          'a checkpoint mismatch is a failure; a kernel-version mismatch and a sim kernel this build cannot run are REPORTED (kernelMismatch, simUnrunnable), never failures and never silently re-run on another backend — the player honours the recorded backend',
          'the decision seam (K0 §3): a Tier S field never writes resolver-owned state; a discrete decision derived from one is stamped as a recorded input at the moment it is made; continuous sim-driven visuals act downstream of the contract, on presentation',
          'nothing on the replay path reads a wall clock (K0 §6): anything wall-clock-derived is recorded as a decision at the moment it is made',
          'the machine keys are a note, never an instruction: verification replays them as recorded; playback must take them from the machine doing the playing',
          'the door is fail-closed: an unknown format, an unsupported version, a malformed sim stamp, a malformed initialState or a world that is not its door’s fixed point refuses the file; the side sections are validated by their own record doors at read time, not by the file door',
        ],
      },
      subSurfaces: [...sections, ...attached],
      fixtures,
    },
    query: [
      {
        id: 'unpack-take',
        source: { module: 'gl/performanceFile.mjs', export: 'unpackPerformance' },
        note: 'gzipped .kcperf bytes → the validated performance object (gunzip, JSON parse, then the same fail-closed check as check-take)',
        output: PERF_OUTPUT,
      },
      {
        id: 'check-take',
        source: { module: 'gl/performanceFile.mjs', export: 'checkPerformance' },
        note: 'the door: a parsed object → itself, validated fail-closed (format, version, frame/step agreement, checkpoints inside the take, kernel version a string, the sim stamp well formed, initialState and world in their doors’ shapes)',
        output: PERF_OUTPUT,
      },
      {
        id: 'capture-state',
        source: { module: 'gl/performanceCapture.mjs', export: 'isRecordingPerformance' },
        note: 'the capture state, read live: isRecordingPerformance(), performanceFrames() (frames captured so far, 0 when idle), isRetroCapturing() and retroCaptureStats() (the ring’s frames held and snapshots retained, or null)',
        output: {
          type: 'object',
          properties: {
            recording: { type: 'boolean' },
            frames: { type: 'integer' },
            retro: { description: 'the retro ring’s window state, or null when it is not running' },
          },
          required: ['recording', 'frames'],
        },
      },
      {
        id: 'playback-state',
        source: { module: 'gl/playback.mjs', export: 'getPlayback' },
        note: 'the playback state, read live: isPlaybackActive() and getPlayback() — { frame, total, ended, perf } or null when no take is playing',
        output: {
          type: ['object', 'null'],
          properties: {
            frame: { type: 'integer' },
            total: { type: 'integer' },
            ended: { type: 'boolean' },
            perf: PERF_OUTPUT,
          },
          required: ['frame', 'total', 'ended'],
        },
      },
    ],
    act: [
      {
        id: 'record-take',
        description:
          'record a take of the live instrument: the recorder attaches to the two resolver taps and the scene restarts on a fresh resolver (a take that began mid-session could not replay); stop detaches and finishes the file',
        via: 'the footer ● rec control (components/PerformanceButton.jsx) over gl/performanceCapture.mjs',
        source: { module: 'gl/performanceCapture.mjs', export: 'startPerformance' },
        input: {
          type: 'object',
          properties: {
            sections: {
              type: 'object',
              description:
                'the section makers, name → (getFrame) => ({ stop() => data }): the registry stated under discover.subSurfaces; each is started with the take and its data is stored on the performance under its name at stop',
            },
            world: {
              description: 'the world standing at the take’s start, stamped through its door; null stamps nothing',
            },
          },
          required: [],
        },
        output: TAKE_OUTPUT,
        filename: 'kc-performance-<seed hex>-<frames>f.kcperf',
        failureModes: [
          'startPerformance answers false when a take is already recording — one take at a time',
          'stopPerformance answers null when nothing was recording, or when no frame has resolved yet: an empty take is not a performance',
          'a section that cannot start or cannot finish is simply absent — its failure never fails the take',
          'recording stops at MAX_FRAMES and says so (truncated): a longer take is a new file',
        ],
      },
      {
        id: 'save-retro',
        description:
          'save the last minutes of the always-on retro ring as a take that begins mid-session (its initialState section carries the snapshot and chain seed it verifies from); a deliberate take pre-empts the ring, which restarts fresh on the new scene when the take stops',
        via: 'the footer ↺ last 3m control (components/PerformanceButton.jsx) over gl/performanceCapture.mjs',
        source: { module: 'gl/performanceCapture.mjs', export: 'saveRetroPerformance' },
        input: {
          type: 'object',
          properties: {
            minutes: {
              type: 'number',
              description: 'the window to save, nominal at 60 fps — frames are the ring’s currency. Default 3',
            },
          },
          required: [],
        },
        output: TAKE_OUTPUT,
        filename: 'kc-performance-retro-<frames>f.kcperf',
        failureModes: [
          'answers null when the ring is not running, or holds nothing takeable yet',
          'startRetroCapture answers false when the ring or a take is already running',
        ],
      },
      {
        id: 'play-take',
        description:
          'play a take back through the live instrument: the recorded inputs are handed to the loop’s resolver one per resolved frame, the recorded scene is laid over the store view, the personas are muted and the recorded decisions ride the inputs exactly as they did live; stop returns the live instrument on the next frame',
        via: 'the footer ▶ take control (components/PerformanceButton.jsx) over gl/playback.mjs',
        source: { module: 'gl/playback.mjs', export: 'startPlayback' },
        input: {
          type: 'object',
          properties: { perf: PERF_OUTPUT },
          required: ['perf'],
        },
        output: {
          type: 'boolean',
          description: 'true when the take loaded and plays from frame 0; stopPlayback() ends it',
        },
        failureModes: [
          'answers false for anything that is not a valid performance (the door refuses it), or whose replayed input count disagrees with its header',
          'the loop’s own pause holds the cursor and the picture — a held take does not advance',
        ],
      },
      {
        id: 'seek-take',
        description:
          'jump a playing take to a frame: a fresh resolver replays the frames before the target without presenting (a checkpoint is a hash, not a snapshot — there is no shortcut)',
        via: 'gl/playback.mjs (the scrub strip is its caller)',
        source: { module: 'gl/playback.mjs', export: 'seekPlayback' },
        input: {
          type: 'object',
          properties: { frame: { type: 'number', description: 'the target frame, clamped into the take’s range' } },
          required: ['frame'],
        },
        output: { type: 'boolean', description: 'true when a take is playing and the seek is queued' },
        failureModes: ['answers false when no take is playing'],
      },
      {
        id: 'pack-take',
        description:
          'the performance object → the .kcperf bytes that go in the file (the object is checked by the door first, then JSON, then gzip)',
        via: 'gl/performanceFile.mjs (the save path of every capture verb)',
        source: { module: 'gl/performanceFile.mjs', export: 'packPerformance' },
        input: {
          type: 'object',
          properties: { perf: PERF_OUTPUT },
          required: ['perf'],
        },
        output: { description: 'the gzipped bytes (a Uint8Array)' },
        failureModes: [
          'throws PerformanceFileError when the object is not a performance the door accepts — an invalid take is never packed',
        ],
      },
    ],
    verify: [
      {
        id: 'verify-take',
        source: { module: 'gl/performanceFile.mjs', export: 'verifyPerformance' },
        returns: [
          'ok',
          'frames',
          'checked',
          'firstMismatchFrame',
          'kernelMismatch',
          'simLaw',
          'simBackends',
          'simUnrunnable',
        ],
        cli: {
          via: 'npm run verify:take',
          command: 'node scripts/verifyPerformance.mjs <take.kcperf> [--json]',
          exitCodes: {
            0: 'the take replays exactly — every checkpoint landed',
            1: 'it does not: the first mismatching checkpoint frame is named (firstMismatchFrame)',
            2: 'the file is not a performance (or the usage is wrong)',
          },
          jsonSummary: [
            'ok',
            'file',
            'format',
            'version',
            'kernelVersion',
            'frames',
            'minutes',
            'checkpoints',
            'firstMismatchFrame',
            'kernelMismatch',
          ],
        },
        note: 'the standalone verifier: replay the take’s inputs through a FRESH resolver and compare every checkpoint. The function answers { ok, frames, checked, firstMismatchFrame, kernelMismatch, simLaw, simBackends, simUnrunnable } — ok is every checkpoint landed; a snapshot the resolver refuses makes a mid-session take unverifiable, fail-closed',
      },
      {
        id: 'checkpoint-chain',
        source: { module: 'gl/performanceFile.mjs', export: 'createHashChain' },
        note: `the proof itself: a running chain over EVERY frame's resolver output (a hash of the output's exact bits and key order — it guards against drift, not forgery, and is identical in the browser and in Node), stored every ${CHECKPOINT_EVERY} frames; a chain value is also a chain seed, which is what lets a take begin mid-session`,
      },
      {
        id: 'replay-gate',
        source: { module: 'gl/replayGate.selfcheck.mjs' },
        note: 'the standing CI proof over the fixtures stated under discover.fixtures: the gate take replays exactly in Node, and the creature take re-pipes — the fixtures are re-recorded once per format bump, never edited to fit',
      },
    ],
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export const serializeTakeManifest = () => `${JSON.stringify(buildTakeManifest(), null, 2)}\n`;
