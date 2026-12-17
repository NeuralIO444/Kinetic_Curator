// lifecycle.mjs — teamLab TL3.1 (#2739, epic #2717, slice #2720; spec docs/design/teamlab-spec.md §4 + §11).
//
// THE PURE LIFECYCLE RECORD. teamLab runs growth, bloom, scatter and regrowth, with decay as prominent as bloom. This
// module is the model of that and nothing else: per citizen (the cast/citizen id, engine/castStage.js — NEVER an item
// index, which moves when the deal does) it holds a PHASE and the phase's PROGRESS IN BEATS.
//
//   grow     a deal's arrival: scale and alpha rise from 0 (the wiring is TL3.2)         → live after `grow` beats
//   live     standing; waits for a recorded input
//   wither   a slow, non-touch cut: decay is visible, as long as growth is prominent     → rest after `wither` beats
//   scatter  a fast, touch-sent transform (the performer's contact, R4)                  → rest after `scatter` beats
//   rest     the slot is freed and empty                                                  → regrow after `rest` beats
//   regrow   the freed slot re-deals (a new generation of the citizen)                    → live after `regrow` beats
//
// Fold modelled on motionCore/breakTrigger.js: event handlers never touch time. They name a citizen and what happened to
// it (deal / cut / touch); time arrives only as the LOOP clock's beat position (gl/musicalClock.mjs `pos`, which runs on
// loop time and never on AudioContext or wall time), so a take replays it. Given the same seed and the same recorded
// sequence of (advance, event) calls it gives the same record — `seedFor` is the only source of "randomness" and it is a
// pure hash of (seed, citizen id, generation).
//
// Progress is carried exactly: a long advance that crosses several phases walks each boundary with the remainder, so the
// record does not depend on how coarsely the loop stepped (a 4-beat jump equals four 1-beat steps).
//
// Not wired (TL3.2). Pure, browser-safe: no clock of its own, no store, no DOM, no GL. State rides the resolver snapshot
// like `gaitBreak`: `snapshotState()` is null when the record is empty, and `active()` is false when every citizen is
// merely live, which is the early-return the wiring takes so LIFECYCLE off / idle is the legacy path byte for byte.
import { hash32 } from '../deal/dealKey.mjs';
import { lawFor, LIVE_MOTION_LAW, easeTransition } from './motionLaw.mjs';
import { regrowRate } from './stillness.mjs'; // TL8.1 (#2755)

/** The phases, in life order. */
export const PHASES = Object.freeze(['grow', 'live', 'wither', 'scatter', 'rest', 'regrow']);

/**
 * Phase lengths in BEATS (the motion law's unit). `live` has none: it waits for an input. PROVISIONAL taste values,
 * Choices for Matt: grow 2, scatter 2, rest 4, regrow 2 are the spec's; wither 8 is the research update's ("slow,
 * non-touch cut"). A nonzero length is what keeps "no citizen appears or vanishes in one frame".
 */
export const LIFECYCLE_BEATS = Object.freeze({ grow: 2, wither: 8, scatter: 2, rest: 4, regrow: 2 });

/** The shortest a phase may be (beats): a phase is never a one-frame pop, whatever a caller passes. */
export const MIN_PHASE_BEATS = 0.25;

/** The phase a timed phase hands on to. */
const NEXT = Object.freeze({ grow: 'live', wither: 'rest', scatter: 'rest', rest: 'regrow', regrow: 'live' });

/** Which phases each input may act on. A citizen already leaving (scatter / rest) ignores a second cut or touch. */
const CUT_FROM = Object.freeze(['grow', 'live', 'regrow']);
const TOUCH_FROM = Object.freeze(['grow', 'live', 'regrow', 'wither']);

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/** A phase-length table with every entry a finite number >= MIN_PHASE_BEATS (defaults fill the rest). */
export function sanitizeBeats(beats) {
  const out = { ...LIFECYCLE_BEATS };
  if (beats && typeof beats === 'object') {
    for (const k of Object.keys(LIFECYCLE_BEATS)) {
      if (finite(beats[k])) out[k] = Math.max(MIN_PHASE_BEATS, beats[k]);
    }
  }
  return Object.freeze(out);
}

/** The uint32 a citizen's `generation`-th life draws from: a pure hash of (seed, id, generation). */
export function lifecycleSeedFor(seed, id, generation = 0) {
  return hash32(`lifecycle|${Number(seed) >>> 0 || 0}|${String(id)}|${generation | 0}`);
}

/**
 * @param {{ seed?: number, beats?: Partial<typeof LIFECYCLE_BEATS>, law?: object }} [opts]
 *   seed   the scene seed (replay contract)
 *   beats  phase lengths in beats (sanitized; defaults LIFECYCLE_BEATS)
 *   law    a motion-law table (lawFor); only its ease shapes `progress` (default: the live law)
 */
export function createLifecycle({ seed = 0, beats, law = lawFor(LIVE_MOTION_LAW) } = {}) {
  const dur = sanitizeBeats(beats);
  let seedU = Number(seed) >>> 0;
  /** @type {Map<string, { phase: string, beats: number, generation: number }>} */
  const cit = new Map();
  let last = null; // the loop clock's beat position at the last advance

  const key = (id) => (id === undefined || id === null ? null : String(id));

  /**
   * Move one citizen forward `d` beats, walking every phase boundary with the remainder. `rate` is how fast a FREED slot (rest,
   * regrow) runs; every other phase runs at 1, and at rate 1 the arithmetic is bit for bit what it was (x / 1, x * 1).
   */
  function step(c, d, rate) {
    let left = d;
    // A bounded walk: at most one full life per call is meaningful; the cap only guards a corrupt table.
    for (let guard = 0; guard < 64 && left > 0; guard++) {
      if (c.phase === 'live') return;
      const r = c.phase === 'rest' || c.phase === 'regrow' ? rate : 1;
      const need = (dur[c.phase] - c.beats) / r;
      if (left < need) {
        c.beats += left * r;
        return;
      }
      left -= need;
      c.phase = NEXT[c.phase];
      c.beats = 0;
      if (c.phase === 'regrow') c.generation += 1; // the freed slot re-deals: a new life of this citizen
    }
  }

  const api = {
    /** Phase lengths this record runs on (frozen). */
    beats: dur,

    /**
     * Advance to the loop clock's beat position `pos` (musicalClock `pos`). The first call only adopts the position;
     * a position that went BACKWARDS (a loop restart / rewind) empties the record, as breakTrigger rests on rewind:
     * nothing is mid-flight in a take that restarted. `regrow` is TL8.1's stillness lean (0 = none): freed slots run up to
     * STILL_CAPS.regrow faster over this step.
     */
    advance(pos, regrow = 0) {
      if (!finite(pos)) return;
      if (last === null) {
        last = pos;
        return;
      }
      if (pos < last) {
        cit.clear();
        last = pos;
        return;
      }
      const d = pos - last;
      last = pos;
      const rate = regrowRate(regrow);
      if (d > 0) for (const c of cit.values()) step(c, d, rate);
    },

    /** A citizen is dealt: it GROWS in. Ignored (false) if the id is already standing in any phase. */
    deal(id) {
      const k = key(id);
      if (k === null || cit.has(k)) return false;
      cit.set(k, { phase: 'grow', beats: 0, generation: 0 });
      return true;
    },

    /** A citizen already standing when the record starts watching (a LIFECYCLE toggled on mid-scene): LIVE, no grow. */
    adopt(id) {
      const k = key(id);
      if (k === null || cit.has(k)) return false;
      cit.set(k, { phase: 'live', beats: 0, generation: 0 });
      return true;
    },

    /** The scene seed the citizens' seeded draws hang from (the stage sets it each frame; it is not part of the record). */
    setSeed(n) {
      seedU = Number(n) >>> 0;
    },

    /** Empty the record and forget the beat position (the loop clock restarted outside this record's own advance). */
    reset() {
      cit.clear();
      last = null;
    },

    /** A non-touch cut (the deal moved on): the citizen WITHERS. False when it cannot (absent, or already leaving). */
    cut(id) {
      const c = cit.get(key(id));
      if (!c || !CUT_FROM.includes(c.phase)) return false;
      c.phase = 'wither';
      c.beats = 0;
      return true;
    },

    /** The performer's touch: the citizen SCATTERS (fast). A touch also hurries a wither. False when it cannot. */
    touch(id) {
      const c = cit.get(key(id));
      if (!c || !TOUCH_FROM.includes(c.phase)) return false;
      c.phase = 'scatter';
      c.beats = 0;
      return true;
    },

    /** Drop a citizen from the record (it left the cast for good). */
    release(id) {
      return cit.delete(key(id));
    },

    /** One citizen: { phase, beats, progress, generation, seed } or null when unknown. `progress` is 0..1 eased. */
    get(id) {
      const k = key(id);
      const c = cit.get(k);
      if (!c) return null;
      const len = dur[c.phase];
      const t = len ? Math.min(1, c.beats / len) : 1;
      return {
        phase: c.phase,
        beats: c.beats,
        progress: easeTransition(t, law),
        generation: c.generation,
        seed: lifecycleSeedFor(seedU, k, c.generation),
      };
    },

    /** The ids the record holds, in the order they were dealt. */
    ids: () => [...cit.keys()],

    /** True while any citizen is not simply live: the early-return test (false = the legacy path, byte for byte). */
    active() {
      for (const c of cit.values()) if (c.phase !== 'live') return true;
      return false;
    },

    /** Resolver-snapshot state: null when empty (nothing recorded), else a plain, JSON-safe object. */
    snapshotState() {
      if (!cit.size) return null;
      return { last, cit: [...cit].map(([id, c]) => [id, c.phase, c.beats, c.generation]) };
    },

    /** Restore a snapshot (null / junk empties the record). The beat position is re-adopted, never invented. */
    restoreState(s) {
      cit.clear();
      last = null;
      if (!s || typeof s !== 'object' || !Array.isArray(s.cit)) return;
      last = finite(s.last) ? s.last : null;
      for (const row of s.cit) {
        if (!Array.isArray(row)) continue;
        const [id, phase, b, g] = row;
        if (typeof id !== 'string' || !PHASES.includes(phase)) continue;
        const beatsIn = phase === 'live' ? 0 : Math.min(finite(b) && b > 0 ? b : 0, dur[phase]);
        cit.set(id, { phase, beats: beatsIn, generation: Number.isInteger(g) && g > 0 ? g : 0 });
      }
    },
  };
  return api;
}
