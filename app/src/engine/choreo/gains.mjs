// choreo/gains.mjs — CHOREO's word for motion that is not in its sum (#3060, step 3). Pure.
//
// Some motion cannot be summed in JavaScript: a gait is drawn by the graphics card, a pulse sits on the layout's own size,
// a hit swells every mark at once. They keep their place, and take their SIZE from here: the same levels, the same master
// and the same rules of who gives way as the marks in the sum. One tuning, wherever a motion is drawn.
import { layerGain } from './index.mjs';
import { movesPresence } from './moves.mjs';
import { KINEME_KINDS } from '../../data/kinemes.js';

const AS_MADE = Object.freeze({ beat: 1, breeze: 1 });

/**
 * How much of the beat and of the breeze plays now.
 * @param choreo  the frame's score (choreo/score.mjs): what was asked for, or nothing
 * @param t       motion beats (null = no v1 clock: as made)
 */
export function choreoGains(choreo, t) {
  if (!choreo || !Number.isFinite(t) || (!choreo.levels && !choreo.moves)) return AS_MADE;
  const presence = { move: movesPresence(choreo.moves, t) };
  return { beat: layerGain('beat', choreo.levels, presence), breeze: layerGain('breeze', choreo.levels, presence) };
}

/** A size around 1 (a swell, a pulse), with this much of it left. */
export const shareOfSize = (mul, gain) => (gain === 1 ? mul : 1 + (mul - 1) * gain);

/** The gaits whose amount is a size. A full turn and a blink have none: less of a turn would unwind it. */
const SIZED = new Set([
  KINEME_KINDS.osc,
  KINEME_KINDS.pulse,
  KINEME_KINDS.bob,
  KINEME_KINDS.scatter,
  KINEME_KINDS.orbit,
]);
/** The limit on the sum does not reach a gait, so it goes at most this much further, however wild the wind. */
const GAIT_REACH = 2;
/** A mark that blinks is there while MOTION holds it still: the slower it goes, the more of the time it shows. */
const sized = (k, gain, pace) => {
  if (SIZED.has(k.kind)) return gain === 1 ? k : { ...k, amp: k.amp * Math.min(gain, GAIT_REACH) };
  return k.kind === KINEME_KINDS.blink && pace < 1 ? { ...k, amp: k.amp + (1 - k.amp) * (1 - pace) } : k;
};

/** The frame's gait table as the graphics card gets it. The same table when nothing gives way. `pace`: MOTION's. */
export function gaitsAt(table, gain, pace = 1) {
  if ((gain === 1 && pace === 1) || !Array.isArray(table)) return table;
  return table.map((k) => (k.b ? { ...sized(k, gain, pace), b: sized(k.b, gain, pace) } : sized(k, gain, pace)));
}
