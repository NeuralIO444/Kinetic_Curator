// castTaste.mjs — Casting C10 (#2605): TASTE judges the frame's hierarchy from the cast, and on a fail hands ONE small
// capped step per phrase to its owner (spec rule 12). Pure.
//
//   LOIS  — count −1 or room +1 step (negative space and balance): a crowded or overlapping cast gets room first, fewer
//           heroes when there is no room left to give. Never past the chapter's range; a locked dial is never touched.
//   DAVIS — contrast: the supporting heroes step smaller against the lead when the lead does not dominate.
//
// The judge reads the cast's own zones (heroes[i] ↔ zones[i], the footprint plus its room). Its steps are counts of steps
// (`{ count, room, contrast }`), stamped on the resolver input so a take records them and a replay re-applies them.
import { CAST_CONTRAST_MAX } from '../engine/cast.js';
import { PHRASE_BARS } from './castRecast.mjs';

/** The lead must stand at least this much larger (footprint + room) than the biggest other hero. Choice for Matt. */
export const TASTE_DOMINANCE_MIN = 1.25;
/** Two hero keep-outs may not overlap: the gap between them (px) must reach this. */
export const TASTE_CLEARANCE_MIN = 0;
/** One LOIS room step. Choice for Matt. */
export const TASTE_ROOM_STEP = 0.05;

/**
 * Score the frame's hierarchy. → { pass, score, fails, parts }. `fails` ⊆ ['dominance', 'clearance', 'typeRoom'].
 * A cast with no heroes (or CAST off → null) has nothing to judge: pass.
 */
export function scoreHierarchy(cast) {
  const parts = { dominance: 1, clearance: 1, typeRoom: 1 };
  const fails = [];
  const heroes = cast && Array.isArray(cast.heroes) ? cast.heroes : [];
  const zones = cast && Array.isArray(cast.zones) ? cast.zones : [];
  if (heroes.length < 1) return { pass: true, score: 1, fails, parts };
  // Dominance — the lead's footprint against the biggest other hero's.
  const li = heroes.findIndex((h) => h.slot === cast.lead);
  if (li >= 0 && heroes.length > 1 && zones[li]) {
    const other = Math.max(...zones.filter((_, i) => i !== li).map((z) => (z && z.r) || 0));
    if (other > 0) {
      parts.dominance = zones[li].r / other;
      if (parts.dominance < TASTE_DOMINANCE_MIN) fails.push('dominance');
    }
  }
  // Clearance — keep-outs of two heroes stay apart; a pair with the type is the type's room.
  let minGap = Infinity;
  let minTypeGap = Infinity;
  for (let i = 0; i < heroes.length; i++) {
    for (let j = i + 1; j < heroes.length; j++) {
      const a = zones[i];
      const b = zones[j];
      if (!a || !b) continue;
      const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
      if (heroes[i].kind === 'type' || heroes[j].kind === 'type') minTypeGap = Math.min(minTypeGap, gap);
      else minGap = Math.min(minGap, gap);
    }
  }
  if (Number.isFinite(minGap)) {
    parts.clearance = minGap;
    if (minGap < TASTE_CLEARANCE_MIN) fails.push('clearance');
  }
  if (Number.isFinite(minTypeGap)) {
    parts.typeRoom = minTypeGap;
    if (minTypeGap < TASTE_CLEARANCE_MIN) fails.push('typeRoom');
  }
  return { pass: fails.length === 0, score: 1 - fails.length / 3, fails, parts };
}

const rangeOf = (r, lo, hi) =>
  Array.isArray(r) && r.length === 2 ? [Math.max(lo, r[0]), Math.min(hi, r[1])] : [lo, hi];

/**
 * The one step a failing frame earns, or null. `ctx`:
 *   cast        the standing (base) cast
 *   count, room the EFFECTIVE count / room the cast was dealt with (dial + steps so far)
 *   steps       { count, room, contrast } so far
 *   range       the chapter's { countRange, roomRange } (castForChapter) — none → [0, CAST_MAX] / [0, 1]
 *   locked      { castCount?, castRoom? } — a locked dial is never stepped
 * → { owner: 'lois' | 'davis', key: 'count' | 'room' | 'contrast', delta, reason }
 */
export function tasteStep({ cast, count, room, steps = null, range = null, locked = null }) {
  const verdict = scoreHierarchy(cast);
  if (verdict.pass) return null;
  const lock = locked || {};
  const crowded = verdict.fails.includes('clearance') || verdict.fails.includes('typeRoom');
  if (crowded) {
    const [rlo, rhi] = rangeOf(range && range.roomRange, 0, 1);
    if (!lock.castRoom && Number.isFinite(room) && room + TASTE_ROOM_STEP <= rhi + 1e-9) {
      return { owner: 'lois', key: 'room', delta: TASTE_ROOM_STEP, reason: verdict.fails.join('+') };
    }
    const [clo] = rangeOf(range && range.countRange, 0, 12);
    if (!lock.castCount && Number.isFinite(count) && count - 1 >= clo) {
      return { owner: 'lois', key: 'count', delta: -1, reason: verdict.fails.join('+') };
    }
  }
  if (verdict.fails.includes('dominance') && ((steps && steps.contrast) || 0) < CAST_CONTRAST_MAX) {
    return { owner: 'davis', key: 'contrast', delta: 1, reason: 'dominance' };
  }
  return null;
}

/**
 * The per-phrase judge. `onBar(bar, ctx)` runs only on a phrase boundary, once per phrase (a phrase already judged is
 * never judged twice), and hands at most one step. `steps()` is what the loop stamps; a press (a new deal) clears it.
 */
export function createCastTaste() {
  let steps = { count: 0, room: 0, contrast: 0 };
  let lastPhrase = -1;
  return {
    onBar(bar, ctx) {
      if (!Number.isFinite(bar) || bar % PHRASE_BARS !== 0) return null;
      const phrase = bar / PHRASE_BARS;
      if (phrase === lastPhrase) return null;
      lastPhrase = phrase;
      const step = tasteStep({ ...ctx, steps });
      if (step) steps = { ...steps, [step.key]: steps[step.key] + step.delta };
      return step;
    },
    steps: () => ({ ...steps }),
    /** The input stamp: null while nothing has stepped (a frame without it is the older input shape). */
    stamp: () => (steps.count || steps.room || steps.contrast ? { ...steps } : null),
    press() {
      steps = { count: 0, room: 0, contrast: 0 };
    },
    reset() {
      steps = { count: 0, room: 0, contrast: 0 };
      lastPhrase = -1;
    },
  };
}
