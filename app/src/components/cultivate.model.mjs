// cultivate.model.mjs — Simulate / Cultivate's pure model (#1872, creatures, of #1848).
//
// CULTIVATE is the dry-run between assembling a record (#1849) and injecting it (#1850): an invoked step
// that shows what the record says, computed by the machinery that already exists — no second physics, no
// preview-only approximation, no new cost or feasibility notion. This model derives the three reads; it
// holds no truth of its own. Every write goes through engine/creatureAssembler.js's withCultivation and
// the one door — the derivation is advisory, exactly as the Strand Bank's catalogue is.
//
//   - the SKETCH is the stage's own play, read back small: for a creature record, the scene contract's
//     expansion (engine/creatureRig.js's expandCreatureInstances — Davis deals the parts, Lois's gait
//     poses the bones) at time t; for a linkage body, the #1865 solver's gait sweep (poseLinkage), the
//     formula itself as the preview. Both are pure functions of the subject and t, so the play is seeded
//     and reproducible: same record, same stage pile, same seed, same t → the same frame.
//   - the COST read is the cost registry's own accounting for the record's body (assets/cost.js's
//     getAssetCost against ingest's COST_WARNING_THRESHOLD) — the same numbers the Strand Bank's warnings
//     carry, so an over-budget creature is known before it reaches the governor. The registry prices
//     assets, not records: a linkage has no asset drawing to price (its bars wear parts the stage deals),
//     so a beast's cost read is honestly absent, never estimated.
//   - the INTEGRITY read is feasibility where a feasibility notion exists, plus the bank's gene
//     conflicts. For a linkage body the notion is the linkage gate itself (engine/jansenSolver.js's
//     evaluateGenome: assembles across the full crank cycle, or a stillbirth). For a record the notion is
//     the one the bank already applies: its tile can be built (creatureTile) — a body that cannot be
//     drawn is a stillbirth, bankCreature's 'nobody' read as a verdict. Gene conflicts are the Strand
//     Bank's warnings (#1871), re-derived from the record's own combination.
//
// A cultivation is recorded on the record (the door's `cultivated` note): that it was cultivated, the seed
// it was cultivated under, the outcome, and what the reads said. CULTIVATE never blocks injection of a
// valid record and never injects anything itself — the stage stays the real gate.
//
// KC-1 DS: the reads are discrete fact — a score against a named line, a verdict, named warnings — so they
// render TE; the sketch is continuous motion, so it renders Davis (it simply plays).

import { assemblyWarnings, keptFromWarnings } from './strandBank.model.mjs';
import { creatureTile } from '../engine/creatureAssembler.js';
import { getAssetCost } from '../assets/cost.js';
import { COST_WARNING_THRESHOLD } from '../assets/ingest.js';
import { expandCreatureInstances, davisFitOf } from '../engine/creatureRig.js';
import { poseLinkage } from '../engine/beastRig.js';
import { evaluateGenome } from '../engine/jansenSolver.js';
import { sanitizeMeasures } from '../engine/beastBuilder.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { creatureGaitStyle } from '../engine/creatureGait.mjs';
import { canonGaits, CANON_GAIT_KINDS } from '../data/canon/gaits.js';
import { GAIT_DEFAULT_BPM } from '../engine/gait.js';
import {
  CULTURE_MOOD_DRIVES,
  cultureMoodMultipliers,
  cultureMoodPresets,
  moodGait,
} from '../engine/cultureTestDrive.mjs';
import { breedCreature, sourceRecord, BREED_PARENTS } from '../engine/creatureBreed.js';

/**
 * A record's skeleton as the ATTACH points it was assembled from (head → H, limbs → L, joints plain) —
 * the combination the bank's warning derivation reads, so a cultivation re-derives exactly the warnings
 * the assembly combination carries.
 */
export const pointsOfRecord = (record) => [
  ...(record && record.head ? [{ x: record.head.x, y: record.head.y, role: 'H' }] : []),
  ...((record && record.limbs) || []).map((p) => ({ x: p.x, y: p.y, role: 'L' })),
  ...((record && record.joints) || []).map((p) => ({ x: p.x, y: p.y })),
];

/**
 * The three reads of one creature record, against its body asset (the pool's record for record.body, or
 * null when the pool no longer holds it).
 * @returns {null | { drawable: boolean, outcome: 'viable'|'stillborn',
 *   cost: null | { score: number, threshold: number, over: boolean },
 *   warnings: Array, kept: Array }}
 *   warnings are the bank's inspectable form; kept is their record-bound form (keptFromWarnings).
 *   cost is null exactly when the body cannot be drawn: no tile, no price, a stillbirth.
 */
export function cultivateReads(record, bodyAsset) {
  if (!record || typeof record !== 'object') return null;
  const drawable = !!creatureTile(record, bodyAsset || null);
  // the bank's derivation over the record's own combination; with no drawable body there is no cost to
  // read, so the derivation runs without the asset and the skeleton speaks alone
  const warnings = assemblyWarnings({ asset: drawable ? bodyAsset : null, points: pointsOfRecord(record) });
  const cost = drawable ? { score: getAssetCost(bodyAsset), threshold: COST_WARNING_THRESHOLD, over: false } : null;
  if (cost) cost.over = cost.score > cost.threshold;
  return { drawable, outcome: drawable ? 'viable' : 'stillborn', cost, warnings, kept: keptFromWarnings(warnings) };
}

/**
 * The record-bound note of one cultivation: the seed it was performed under (the document's seed — the
 * take's terms; provenance in this codebase is seeds, never clocks) and the reads, in the door's shape.
 */
export function cultivationNote(record, bodyAsset, seed = 0) {
  const reads = cultivateReads(record, bodyAsset);
  if (!reads) return null;
  return {
    seed: Number.isFinite(seed) ? seed >>> 0 : 0,
    outcome: reads.outcome,
    cost: reads.cost ? { score: reads.cost.score, threshold: reads.cost.threshold } : null,
    warnings: reads.kept,
  };
}

/** The bank's words for one warning id — the note carries ids; the words are the catalogue's own. */
const WARNING_TEXT = {
  'skeleton:no-head': {
    what: 'no head — the role set marks no H point',
    why: 'the creature is born without a head: no head bone, and no part rides where a head would be',
  },
  'skeleton:no-limbs': {
    what: 'no limbs — the role set marks no L point',
    why: 'the creature is born without limbs: no limb chains, so the gait has nothing to move',
  },
};

/**
 * A standing note read back as inspectable reads (what the panel shows for a record already cultivated):
 * the note's own numbers, with the bank's words for its warning ids.
 */
export function noteReads(note, record) {
  if (!note || typeof note !== 'object') return null;
  const bodyId = record && typeof record.body === 'string' ? record.body : '';
  return {
    seed: note.seed,
    outcome: note.outcome,
    cost: note.cost
      ? { score: note.cost.score, threshold: note.cost.threshold, over: note.cost.score > note.cost.threshold }
      : null,
    warnings: (note.warnings || []).map((e) => ({
      id: e.id,
      kind: e.kind,
      cost: e.cost || null,
      ...(e.kind === 'cost'
        ? {
            what: `${bodyId} is an expensive body`,
            why: 'its drawing scores over the cost warning line — it may cost frames',
          }
        : WARNING_TEXT[e.id] || { what: e.id, why: '' }),
    })),
  };
}

/**
 * The integrity read of a linkage body: the gate's own verdict over the measure set, exactly as the stage
 * reads it (the measures sanitized to their legal ranges first — sanitizeLinkage's path), plus the
 * solver's gait metrics when the animal assembles. No cost read: the registry prices asset drawings, and
 * a beast's drawing is dealt by the stage, so there is no registry number to report.
 * @returns {null | { feasible: boolean, stillborn: boolean,
 *   metrics: null | { flatness: number, ripple: number, step: number, clearance: number, duty: number } }}
 */
export function linkageReads(measures) {
  const m = sanitizeMeasures(measures);
  if (!m) return null;
  const ev = evaluateGenome(m, m.scale);
  return {
    feasible: !!ev.feasible,
    stillborn: !ev.feasible,
    metrics: ev.feasible
      ? { flatness: ev.flatness, ripple: ev.ripple, step: ev.step, clearance: ev.clearance, duty: ev.duty }
      : null,
  };
}

/**
 * The sketch of a creature record at time t: the scene contract's own expansion of the creature's tile
 * over the stage's pile, filtered to the creature's instances (its body and its dealt parts) — the very
 * function the stage renders through, so the miniature cannot disagree with the stage. Deterministic:
 * same record, pile, seed and t → the same instances. A body that cannot be drawn sketches nothing.
 * @returns {Array} contract instances (the tile's frame: centred on 0,0, the 100-unit box)
 */
export function sketchInstancesAt(
  { record, bodyAsset, stageIds = [], overlay = [], seed = 0, palette = null, testDrive = null } = {},
  t = 0,
) {
  const [tile] = sanitizeOverlay([creatureTile(record, bodyAsset || null)]);
  if (!tile) return [];
  const drive = testDriveOf(tile, bodyAsset, testDrive, record); // #2342 — null: the sketch is exactly what it was
  const inst = (asset, key) => ({
    asset,
    key,
    x: 0,
    y: 0,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    seedOffset: 0,
  });
  const instances = [inst(tile.id, 'cultivate'), ...(stageIds || []).map((id, i) => inst(id, `s${i}`))];
  const overlayById = new Map([...(overlay || []), tile].map((a) => [a.id, a]));
  return expandCreatureInstances(instances, overlayById, {
    seed,
    t,
    fitOf: davisFitOf(overlayById),
    // #2568 slice 1 — the miniature's stage palette (the room's standing palette, handed in by the
    // component): the tile the model builds here carries the record's LOOK gene through the overlay
    // door above, so with a palette the sketch wears the same outfit the stage would give it; with
    // none, the sketch is exactly what it was.
    figurePalette: palette,
    ...(drive?.wear ? { gaitWorn: drive.wear } : {}),
  }).filter((i) => i.key === 'cultivate' || i.key.startsWith('cultivate#'));
}

// ── TEST DRIVE T1 (#2342) ────────────────────────────────────────────────────────────────────────────────────────
// The WetLab preview plays a creature through its style's Canon default gaits (still, idle, performing) on the beat,
// before it reaches the stage (creature-paint-drive spec ruling §1.2). The gait is worn through the SAME adapter the
// live stage uses (engine/creatureGait.mjs wearCreatureGait, via expandCreatureInstances' gaitWorn), on the gait clock:
// beats = seconds × BPM / 60, the room's tempo when there is one, GAIT_DEFAULT_BPM with no audio (gait-spec ruling 6).
// The style is the stage's own read of the tile (creatureGaitStyle: the body's style, or the creature fallback).
// Nothing here writes a take, the bank or the stage: it only shapes the sketch.

/** The gaits a test drive offers, in the Canon order. */
export const TEST_DRIVE_KINDS = CANON_GAIT_KINDS;
/** The gait a test drive starts on: the one that moves most, so turning it on shows something. */
export const TEST_DRIVE_DEFAULT_KIND = 'idle';
/** The miniature's frame (its viewBox span): the gait's drift is measured against it, as the stage's against its canvas. */
export const TEST_DRIVE_FRAME = 110;

// ── TEST DRIVE T2 (issue 2343): moods from DRIVE genes ──────────────────────────────────────────────────────────
// The gait the drive wears takes a mood: the creature's DRIVE genes (approval, crowding, strain, boredom) through the
// engine's own mapping (engine/cultureTestDrive.mjs cultureMoodMultipliers → moodGait; bounded, documented, and the
// neutral mood returns the gait itself). "as bred" is the record's own drives — a creature born at the norm plays its
// gait unchanged; each drive button is that drive pushed high (cultureMoodPresets), so the artist sees what it does.
// Applied only here, in the test drive; nothing is written.

/** The moods a test drive offers: the record as bred, then each drive pushed high, in the genome's drive order. */
export const TEST_DRIVE_MOODS = Object.freeze(['bred', ...CULTURE_MOOD_DRIVES]);
/** A test drive starts as bred: the creature's own mood. */
export const TEST_DRIVE_DEFAULT_MOOD = 'bred';

/** A record's DRIVE genes as gains, { approval, crowding, strain, boredom }: the first gene of each drive, if finite. */
export function recordDrives(record) {
  const out = {};
  for (const g of Array.isArray(record?.genome) ? record.genome : []) {
    if (g && g.family === 'DRIVE' && CULTURE_MOOD_DRIVES.includes(g.id) && !(g.id in out) && Number.isFinite(g.value))
      out[g.id] = g.value;
  }
  return out;
}

/** The drives a mood reads: the record's own as bred, else that drive's preview (an unknown mood reads as bred). */
export function testDriveMoodDrives(record, mood) {
  if (mood && mood !== 'bred' && TEST_DRIVE_MOODS.includes(mood)) return cultureMoodPresets()[mood];
  return recordDrives(record);
}

/**
 * The test drive a sketch wears, or null for none. `testDrive`: { kind, mood?, bpm?, driverSec, reducedMotion? };
 * `record` supplies the DRIVE genes "as bred" reads (T2). The gait carries the mood (moodGait); `mood` and `mult`
 * report it.
 * Returns { style, kind, gait, bpm, wear }: `wear` is the gaitWorn the expansion reads (the tile wearing the gait at
 * the beat), or null under reduced motion: the gait's rest pose is the identity (as engine/cultureTestDrive.mjs poses it),
 * so the creature wears nothing and the caller holds its own clock still.
 */
export function testDriveOf(tile, bodyAsset, testDrive, record = null) {
  if (!testDrive || !tile || !TEST_DRIVE_KINDS.includes(testDrive.kind)) return null;
  const mood = TEST_DRIVE_MOODS.includes(testDrive.mood) ? testDrive.mood : TEST_DRIVE_DEFAULT_MOOD;
  // T3 (issue 2344): a baby wears its parent's gait as given ({ style, gait, mult } from testDriveGaitFor), never its own
  const given = testDrive.wearing && typeof testDrive.wearing.gait === 'object' ? testDrive.wearing : null;
  const style = given
    ? given.style
    : creatureGaitStyle(tile, (id) => (bodyAsset && bodyAsset.id === id ? bodyAsset : null));
  const canon = given ? given.gait : style ? canonGaits(style)?.[testDrive.kind] : null;
  if (!canon) return null;
  const mult = given ? given.mult : cultureMoodMultipliers(testDriveMoodDrives(record, mood));
  const gait = given ? given.gait : moodGait(canon, mult); // the neutral mood returns the Canon gait itself
  const bpm = Number.isFinite(testDrive.bpm) && testDrive.bpm > 0 ? testDrive.bpm : GAIT_DEFAULT_BPM;
  const sec = Number.isFinite(testDrive.driverSec) && testDrive.driverSec > 0 ? testDrive.driverSec : 0;
  return {
    style,
    kind: testDrive.kind,
    mood,
    mult,
    gait,
    bpm,
    wear: testDrive.reducedMotion
      ? null
      : {
          worn: new Map([[tile.id, { gait, bpm }]]),
          driverSec: sec,
          canvasW: TEST_DRIVE_FRAME,
          canvasH: TEST_DRIVE_FRAME,
        },
  };
}

// ── TEST DRIVE T3 (issue 2344): the baby preview ───────────────────────────────────────────────────────────────────
// Ruling §1.2 as amended (Matt, 2026-12-11, option A): the performer picks TWO bank creatures to make a trio with the
// creature on the card; the child is bred through engine/creatureBreed.js breedCreature — the parents made legal by
// sourceRecord and bred under the project seed, exactly as the BREED button does, so the preview IS the baby that
// trio would bank. It is never banked: nothing here writes the bank, a take or the stage. The child is drawn small
// beside its parent and wears the parent's gait as the drive plays it (style, kind and mood — testDriveGaitFor), not a
// gait of its own; reduced motion holds both still (the miniature's rest pose).

/** How many bank creatures the performer picks: the trio breedCreature needs, less the creature on the card. */
export const TEST_DRIVE_BABY_PICKS = BREED_PARENTS - 1;
/** The baby's size beside its parent, as a fraction of the parent's miniature. */
export const TEST_DRIVE_BABY_SCALE = 0.5;

/** The bank creatures a baby can be bred with: every banked record but the one on the card, in bank order. */
export function testDriveBabyChoices(records, selfId) {
  return (Array.isArray(records) ? records : []).filter((r) => r && typeof r.id === 'string' && r.id !== selfId);
}

/**
 * The baby preview: the child `record` and the two picked bank creatures would have. `picks`: ids ('' = empty).
 * Returns { status, child, parents }: 'pick' (fewer than two distinct bank creatures picked, besides the card's own),
 * 'refused' (breedCreature declined the trio), or 'ok' with the child record. Pure: the bank is only read.
 */
export function testDriveBaby(record, picks, records, seed = 0) {
  const bank = Array.isArray(records) ? records : [];
  const ids = [...new Set((Array.isArray(picks) ? picks : []).filter((id) => id && record && id !== record.id))];
  const others = ids.map((id) => bank.find((r) => r && r.id === id)).filter(Boolean);
  if (!record || others.length !== TEST_DRIVE_BABY_PICKS) return { status: 'pick', child: null, parents: [] };
  const parents = [record, ...others].map((r) => sourceRecord({ kind: 'creature', record: r }, seed));
  const child = parents.some((p) => !p) ? null : breedCreature(parents, seed);
  return child
    ? { status: 'ok', child, parents: parents.map((p) => p.id) }
    : { status: 'refused', child: null, parents: [] };
}

/**
 * The gait a record's test drive wears ({ style, gait, mult }), or null — what its baby is handed as `wearing`, so the
 * child moves with the same gait as the parent beside it. Pure.
 */
export function testDriveGaitFor(record, bodyAsset, testDrive) {
  const [tile] = sanitizeOverlay([creatureTile(record, bodyAsset || null)]);
  const d = tile ? testDriveOf(tile, bodyAsset, { ...testDrive, wearing: null }, record) : null;
  return d ? { style: d.style, gait: d.gait, mult: d.mult } : null;
}

/**
 * The sketch of a linkage body at time t: the solver's gait sweep posed in the tile frame (poseLinkage) —
 * the formula is the preview. Null for a stillbirth (the beast that was never alive poses at no angle).
 */
export function linkageSketchAt(measures, t = 0) {
  const m = sanitizeMeasures(measures);
  if (!m) return null;
  return poseLinkage({ measures: m, phase: 0 }, t);
}
