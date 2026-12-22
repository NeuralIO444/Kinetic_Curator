// tempoAuthority.mjs — Beat clock BC4 (#2816, spec docs/design/beat-clock-spec.md §3.3): who may move the tempo,
// and how the beat follows. Matt's rulings (2026-12-11): a tap sets tempo outright and brings the beat into phase over
// one beat (C4, C5); the QUEEN may follow the music by a glide of at most ±3% of the current BPM per bar (C4); no other
// persona sets tempo. Pure: loop time only, no clock of its own.
//
// The recorded input (clock law 3): `tempo = { by: 'hand' | 'queen', tap: { n, atMs } | null }`
//   by    who set the BPM in force: a hand (tap, preset, typed, MIDI) jumps, the QUEEN glides. While a take plays the loop
//         feeds its own tick 'take' (never recorded): the BPM stands at once, and so does the live one when the take stops
//   tap   n counts taps (a new n is a new tap, seen once); atMs is a loop time at which the tapper's beat fell
import { sanitizeBeatBpm } from './beatClock.mjs';
import { createMusicalClock, BEATS_PER_BAR } from './musicalClock.mjs';

/** C4: the most the QUEEN moves the tempo in one bar, as a fraction of the current BPM. */
export const NUDGE_CAP_PER_BAR = 0.03;
/** C5: the beats a tap's phase correction is spread over. */
export const PHASE_ALIGN_BEATS = 1;
/** A loop time that steps back by no more than this (a frame is at most 50 ms) is a resume, not a fresh take. */
const RESUME_MS = 100;
/** The cause the QUEEN's nudge path carries on the bus (curator/paceLive.js). */
export const QUEEN_NUDGE_CAUSE = 'lean';
/** The causes that are the artist's own hand. An emit with no cause is the artist too. */
const HAND_CAUSES = Object.freeze(['performer', 'midi']);

/** One QUEEN nudge, held within ±3% of the current BPM. */
export function queenNudge(current, requested) {
  const cur = sanitizeBeatBpm(current);
  const lo = cur * (1 - NUDGE_CAP_PER_BAR);
  const hi = cur * (1 + NUDGE_CAP_PER_BAR);
  return sanitizeBeatBpm(Math.min(hi, Math.max(lo, sanitizeBeatBpm(requested))));
}

/**
 * The door for SET_BEAT_BPM: what the store is told, or null (refused). Fail-closed: a cause that is neither the
 * artist's hand nor the QUEEN's nudge path is a persona, and personas do not set tempo.
 * @returns {{ bpm: number, by: 'hand'|'queen', tapAgeMs?: number } | null}
 */
export function beatBpmOrder({ bpm, cause = null, tapAgeMs } = {}, currentBpm) {
  if (cause === QUEEN_NUDGE_CAUSE) {
    if (!Number.isFinite(bpm)) return null;
    return { bpm: queenNudge(currentBpm, bpm), by: 'queen' };
  }
  if (cause !== null && !HAND_CAUSES.includes(cause)) return null;
  return { bpm, by: 'hand', ...(Number.isFinite(tapAgeMs) && tapAgeMs >= 0 ? { tapAgeMs } : {}) };
}

const frac = (x) => x - Math.floor(x);

/** Beats from `pos` to the nearest point of the tapped grid at loop time `atLoopMs`, in [-0.5, 0.5). */
export function phaseError(pos, atLoopMs, tapAtMs, bpm) {
  const want = frac(((atLoopMs - tapAtMs) * bpm) / 60000);
  return frac(want - frac(pos) + 0.5) - 0.5;
}

/**
 * One step of the QUEEN's glide from `from` toward `target`. The budget is counted in the beats the clock will really
 * advance (the slower of the two tempos on the way down), so no window of one bar ever moves more than the cap.
 */
function glide(from, target, dtMs) {
  const toward = (atBpm) => {
    const bars = (dtMs * atBpm) / 60000 / BEATS_PER_BAR;
    const lo = from * Math.pow(1 - NUDGE_CAP_PER_BAR, bars);
    const hi = from * Math.pow(1 + NUDGE_CAP_PER_BAR, bars);
    return Math.min(hi, Math.max(lo, target));
  };
  return toward(Math.min(from, toward(from)));
}

/**
 * The law-3 musical clock: createMusicalClock, with the tempo authority in the integrator. With no `tempo` input it is
 * that clock exactly. advance(loopMs, targetBpm, tempo) returns its view; `bpm` is the tempo in force (mid-glide, it
 * trails the target).
 */
export function createTempoClock() {
  const music = createMusicalClock();
  let eff = null; // the tempo in force
  let fromTake = false; // eff is a playing take's tempo, not the stage's
  let lastMs = null;
  let tapSeen = null;
  let err = 0; // the correction a tap asked for, in beats
  let left = 0; // nominal beats still to spread it over
  return {
    advance(loopMs, rawBpm, tempo) {
      const tap = tempo && tempo.tap;
      const tapN = tap && Number.isFinite(tap.atMs) ? tap.n : null;
      let shaped = false;
      const r = music.advance(loopMs, rawBpm, ({ dtMs, nowMs, bpm: target, pos }) => {
        shaped = true;
        const tapped = tapN !== null && tapN !== tapSeen;
        if (tapped) tapSeen = tapN;
        if (tapped || fromTake || !tempo || tempo.by !== 'queen') eff = target;
        else eff = glide(eff, target, dtMs);
        const nominal = (dtMs * eff) / 60000;
        if (tapped) {
          err = phaseError(pos, nowMs - dtMs, tap.atMs, eff);
          left = PHASE_ALIGN_BEATS;
        }
        const use = Math.min(left, nominal);
        left -= use;
        // |err| <= half a beat over one beat: the clock runs between 0.5× and 1.5×, never backwards, never a jump
        return { bpm: eff, beats: nominal + (err * use) / PHASE_ALIGN_BEATS };
      });
      const back = lastMs !== null && lastMs - loopMs <= RESUME_MS;
      if (r.restarted && back && eff !== null) {
        // a resume: a paused tick rolls the loop time back by a frame, which the musical clock reads as a restart. A glide goes on from
        // where it was, and a tap made in the pause is still to come (the next frame aligns to it).
        if (tempo && tempo.by === 'queen' && !fromTake) r.bpm = eff;
        else eff = r.bpm;
        left = 0;
      } else if (r.restarted || eff === null) {
        // the first frame, or the loop started over: the tempo stands where it is asked, and no old tap replays
        eff = r.bpm;
        left = 0;
        tapSeen = tapN;
      } else if (!shaped) r.bpm = eff; // an unreadable frame holds
      if (Number.isFinite(loopMs)) lastMs = loopMs;
      fromTake = !!tempo && tempo.by === 'take';
      return r;
    },
  };
}
