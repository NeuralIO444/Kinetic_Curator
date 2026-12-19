// app/src/engine/beastBuilder.js — #1866 BEAST S3: the beast's shared
// measure + pose leaf.
//
// What lives here: the BEAST constants (bar/node tables, ranges), the
// measure sanitizer every beast reader shares, the genome→host seam, and
// the pure pose math (legPoints / buildBeastPose / stepCrank) that the
// live families — beastRig, cultureBeast and their kin — pose the beast
// with analytically.
//
// The pin-hosted append builder that originally shipped in this file
// (createBeastBuilder, #1866) had no production caller — the resolver
// never called it; the live beast is posed analytically through
// beastRig — and was deleted with its exclusive helpers and its suite
// (beastDraw) under the 2026-12-11 motion audit item. The constants and
// sanitizeMeasures stay: they have many live readers.
//
// Geometry (measured against the shipped solver, wild type): the leg
// hangs toward negative y; as θ rises the stance foot travels +x.
// Joint positions come only from the S2 leaf (pure), so a recorded take
// replays the same pose at the same frame.

import { solvePose } from './jansenSolver.js';
import { MEASURE_IDS, MEASURE_RANGES, JANSEN_RELATIVE } from './jansenMeasures.js';
import { expressGenome } from './creatureGenome.js';

export const BEAST = Object.freeze({
  barAsset: 'line_solid_01', // a solid line, x∈[6,94] at y=50, stroke 4 (asset units)
  nodeAsset: 'dot_single_01', // a filled circle, r=14 at the centre (asset units)
  barSpanUnits: 88, // the bar asset's drawn span (94 − 6)
  barStrokeUnits: 4, // the bar asset's stroke width
  nodeSpanUnits: 28, // the node asset's drawn diameter (2 × r=14)
  barThickUnits: 0.075, // bar thickness, in solver units
  beamThickUnits: 0.11, // the body beam is the stoutest bar
  jointDiamUnits: 0.15, // node diameter at a linkage joint, solver units
  hubDiamUnits: 0.21, // node diameter at the crank hub (O)
  footDiamUnits: 0.23, // node diameter at the foot (F)
  pxPerUnit: 46, // canvas px per absolute solver unit (before grow-in)
  legSpacingUnits: 0.85, // crank-centre spacing along the beam, solver units (× genome scale)
  crankHz: 0.18, // crank revolutions per driver second at drive 1
  growFrames: 45, // resolver frames from spore to full size (the moth's number)
  driveRange: Object.freeze({ min: 0.25, max: 2 }), // the genome's drive-gene range
});

const TAU = Math.PI * 2;

/** The 12 bars of one leg, as [name, from, to] over the leg-frame points
 *  O (crank centre), G (frame pivot), J1..J5, F (foot) — the solver's own
 *  construction order: crank m · frame (a, l) · the ten moving bars b..k. */
export const BEAST_BARS = Object.freeze([
  ['crank', 'O', 'J1'],
  ['frame', 'O', 'G'],
  ['b', 'G', 'J2'],
  ['j', 'J1', 'J2'],
  ['e', 'J2', 'J3'],
  ['d', 'G', 'J3'],
  ['k', 'J1', 'J4'],
  ['c', 'G', 'J4'],
  ['f', 'J3', 'J5'],
  ['g', 'J4', 'J5'],
  ['i', 'J4', 'F'],
  ['h', 'J5', 'F'],
]);

export const BEAST_NODES = Object.freeze(['O', 'G', 'J1', 'J2', 'J3', 'J4', 'J5', 'F']);

const clamp = (v, r) => Math.min(r.max, Math.max(r.min, v));

/**
 * Clamp anything to a valid relative measure set. Every bar id is filled
 * from the wild type when missing or non-finite, then clamped to its
 * legal range (MEASURE_RANGES — k's ±2% tripwire included); legCount is a
 * whole number in range; per-leg phaseN keys are clamped to 0..1. Returns
 * null when `raw` is not an object at all.
 */
export function sanitizeMeasures(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const id of MEASURE_IDS) {
    const v = Number.isFinite(raw[id]) ? raw[id] : JANSEN_RELATIVE[id];
    out[id] = clamp(v, MEASURE_RANGES[id]);
  }
  const lc = Number.isFinite(raw.legCount) ? Math.round(raw.legCount) : 12;
  out.legCount = clamp(lc, MEASURE_RANGES.legCount);
  out.scale = clamp(Number.isFinite(raw.scale) ? raw.scale : 1, MEASURE_RANGES.scale);
  for (let i = 0; i < out.legCount; i++) {
    const key = `phase${i}`;
    if (Number.isFinite(raw[key])) out[key] = clamp(raw[key], MEASURE_RANGES.phase);
  }
  return out;
}

/** A genome's beast host record, or null when it carries no full measure
 *  set. The seam the creature-record slices (#1849/#1852) build on: the
 *  genome expresses its measures (S1), and a complete set is a host. */
export function beastHostFromGenome(genome, ageFrames = 0) {
  const expressed = expressGenome(genome, ageFrames);
  const measures = sanitizeMeasures(expressed && expressed.measures);
  if (!measures) return null;
  if (!MEASURE_IDS.every((id) => Number.isFinite(expressed.measures[id]))) return null;
  return { measures, drive: 1, phase: 0 };
}

/** One leg's points in its own frame (absolute solver units): the solver's
 *  joints plus the frame points it keeps internal — O at the origin, G at
 *  (−a, −l) — recomputed from the same lengths. Null when the pose fails. */
export function legPoints(measures, theta, scale = 1) {
  const pose = solvePose(measures, theta, scale);
  if (!pose || !pose.ok) return null;
  const a = (measures.a ?? 1) * scale;
  const l = (measures.l ?? JANSEN_RELATIVE.l) * scale;
  return { O: { x: 0, y: 0 }, G: { x: -a, y: -l }, ...pose.joints };
}

/**
 * The pose-level drawing of ONE leg (the S3 stub's shape, completed):
 * all 12 bars as endpoint pairs and all 8 nodes, in leg-frame solver
 * units, rotated by `heading` (radians, leg frame). The live rig
 * families are built on this; trails (S5) and suites read it directly.
 */
export function buildBeastPose(measures, theta, scale = 1, heading = 0) {
  const pts = legPoints(measures, theta, scale);
  if (!pts) return null;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const rot = (p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  const out = {};
  for (const name of BEAST_NODES) out[name] = rot(pts[name]);
  return {
    bars: BEAST_BARS.map(([name, from, to]) => ({ name, from: out[from], to: out[to] })),
    joints: out,
    foot: out.F,
  };
}

/** Advance crank. Rate from drive; returns new theta. (Kept from the stub;
 *  callers read the anchored driver clock, never wall time.) */
export function stepCrank(theta, rate, dt) {
  return (theta + rate * dt) % TAU;
}
