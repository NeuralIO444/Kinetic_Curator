// gardenShed.mjs — GARDEN GD8 (#2844, spec docs/design/garden-spec.md G18, §3): the governor's shed rungs for GARDEN. Pure.
//
// The governor sheds GARDEN in the ruled order (G18): water first, moves last.
//
//   bloom → weave (WV4 #2902) → trails → wakes → water carry → amplitudes relax
//
// A level is cumulative: level n sheds the first n rungs, so level 0 is GARDEN exactly as GD6 has it. Every rung that is
// shed is named in the report, never silent. A shed weave slides home over two beats, it never snaps (engine/weave.mjs).
//
//   - gardenShedFor(level)     → { level, bloom, weave, trails, wakes, water, relax, report }; a boolean is TRUE when that feature is off.
//   - gardenShedInput(level)   → the `input.gardenShed` the resolver reads (null at level 0, so an unshed frame carries nothing).
//   - gardenRelaxStep(…)       → the relax rung's progress, 0..1, slewed by motion beats (never a jump).
//   - gardenRelax(amp, …)      → the amplitude eased from full toward the motion law's drift floor over relaxBeats.
//
// No clock, no random: every answer is a function of its arguments. The wiring lines are in
// docs/staging/agent2-2844-gd8-shed.md ("Hook (granted per slice; to wire at its turn)").
import { easeTransition } from './motionLaw.mjs';
import { lawRelaxes } from './governorRelax.mjs';

/**
 * The rungs in the ruled order. `flag` is the input.gardenShed key a feature reads; `report`
 * is the name the DEV readout shows. The GD6 names ('garden-bloom', 'garden-trails') match gardenTrails' gardenShedReport.
 */
export const GARDEN_SHED_RUNGS = Object.freeze([
  Object.freeze({ id: 'bloom', flag: 'bloom', report: 'garden-bloom', inert: false }),
  Object.freeze({ id: 'weave', flag: 'weave', report: 'garden-weave', inert: false }),
  Object.freeze({ id: 'trails', flag: 'trails', report: 'garden-trails', inert: false }),
  Object.freeze({ id: 'wakes', flag: 'wakes', report: 'garden-wakes', inert: false }),
  Object.freeze({ id: 'water', flag: 'water', report: 'garden-water', inert: false }),
  Object.freeze({ id: 'relax', flag: 'relax', report: 'garden-relax', inert: false }),
]);

/** The deepest level: every rung shed. */
export const GARDEN_SHED_MAX = GARDEN_SHED_RUNGS.length;

/**
 * The rungs whose feature draws today (wired 2026-12-21). The governor steps over the rest, so it never spends a
 * sustain-and-cooldown cycle on a rung that buys nothing back. The level → rung map does not move: a step over lands on
 * the next fed rung's level, so the rungs before it are shed (and reported) with it. Each one joins this list when its
 * feature draws: bloom joined with the per-mark glow pass (gl/glowPass.mjs), weave with WV4 (#2902). Wakes and water
 * draw only while the stage is wet (#2986), so a dry stage steps over them: gardenShedFedFor.
 */
export const GARDEN_SHED_FED = Object.freeze(['bloom', 'weave', 'trails', 'relax']);
const GARDEN_SHED_FED_WET = Object.freeze(['bloom', 'weave', 'trails', 'wakes', 'water', 'relax']);

/** The rungs that buy frames back on this stage. `wet` = GARDEN's marks ride live water (ACCUM on, WETNESS up). */
export const gardenShedFedFor = ({ wet = false } = {}) => (wet ? GARDEN_SHED_FED_WET : GARDEN_SHED_FED);

/** The governor's next GARDEN level after `level`: the level of the next fed rung, or null when none is left. */
export function gardenShedNextLevel(level, fed = GARDEN_SHED_FED) {
  for (let n = gardenShedLevelOf(level) + 1; n <= GARDEN_SHED_MAX; n++)
    if (fed.includes(GARDEN_SHED_RUNGS[n - 1].id)) return n;
  return null;
}

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/** A level as an integer 0..GARDEN_SHED_MAX. Anything that is not a finite number is 0 (nothing shed). */
export function gardenShedLevelOf(level) {
  const n = Number(level);
  if (!Number.isFinite(n) || n < 1) return 0;
  return Math.min(GARDEN_SHED_MAX, Math.floor(n));
}

/**
 * What is off at a governor level. Cumulative: the first `level` rungs of GARDEN_SHED_RUNGS are shed.
 * @returns {{ level: number, bloom: boolean, weave: boolean, trails: boolean, wakes: boolean, water: boolean, relax: boolean, report: string[] }}
 *   a boolean is true when that feature is OFF; `report` names every rung shed, in order.
 */
export function gardenShedFor(level) {
  const n = gardenShedLevelOf(level);
  const off = { bloom: false, weave: false, trails: false, wakes: false, water: false, relax: false };
  const report = [];
  for (const r of GARDEN_SHED_RUNGS.slice(0, n)) {
    if (r.flag) off[r.flag] = true;
    report.push(r.report);
  }
  return { level: n, ...off, report };
}

/**
 * The `input.gardenShed` the resolver reads: the six switches, true = off. Null at level 0, so an unshed frame carries
 * exactly the input it carried before GD8 (the way trailsShed is stamped only when set).
 */
export function gardenShedInput(level) {
  const s = gardenShedFor(level);
  if (s.level === 0) return null;
  return { bloom: s.bloom, weave: s.weave, trails: s.trails, wakes: s.wakes, water: s.water, relax: s.relax };
}

/**
 * The relax rung's progress after one step. `progress` is 0 (full amplitude) → 1 (at the drift floor); it climbs while
 * `relaxing` and falls back when not, each by dBeats / relaxBeats, so a relax takes the law's relaxBeats in motion beats
 * and the recovery takes the same. Under a law that does not relax (v0) it stays 0.
 * @param progress   the previous progress (absent = 0)
 * @param relaxing   gardenShedFor(level).relax
 * @param dBeats     motion beats since the last step (≥ 0; anything else = 0)
 * @param law        the motion law table
 */
export function gardenRelaxStep(progress, relaxing, dBeats, law) {
  if (!lawRelaxes(law)) return 0;
  const p = clamp01(fin(progress) ? progress : 0);
  const d = fin(dBeats) && dBeats > 0 ? dBeats : 0;
  const step = d / law.relaxBeats;
  return relaxing ? Math.min(1, p + step) : Math.max(0, p - step);
}

/**
 * The amplitude after the relax rung: `amp` times a multiplier that eases from 1 (progress 0) to the law's driftFloor
 * (progress 1) on the law's transition ease. Pass amp = 1 to get the multiplier alone (the amp object's `relax` key).
 * Under a law that does not relax (v0) the amplitude comes back unchanged.
 * @param amp        the amplitude (or 1)
 * @param levelInfo  { progress } from gardenRelaxStep; absent progress = 0
 * @param law        the motion law table
 */
export function gardenRelax(amp, levelInfo, law) {
  if (!fin(amp) || !lawRelaxes(law)) return amp;
  const p = clamp01(levelInfo && fin(levelInfo.progress) ? levelInfo.progress : 0);
  const k = easeTransition(p, law);
  return amp * (1 + (law.driftFloor - 1) * k);
}
