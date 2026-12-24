// gardenBreeze.mjs — GARDEN as a gentle breeze (garden law 12). Pure.
//
// Matt, 2026-12-23: "I think we need to slow it down and make it more organic. If anything it needs to be like a gentle
// breeze." Up to law 11 each style pool ran its own wave (some a square one, a beat or two long), a wandering leader, or
// slid half the stage into another arrangement. Law 12 puts one wind over the whole stage instead:
//   - ONE WIND: it blows across the stage and turns slowly. Its waves travel, so neighbours lean one after another.
//   - GUSTS: the strength swells and lulls over several bars, never on the beat and never to nothing.
//   - A LEAN, MOSTLY: a mark tips and drifts a few pixels downwind, and comes back. No layout is left.
//   - SIZE IS WEIGHT: a small mark answers first, a big one later and less.
//   - THE STYLE colours it: a loud style sways a little more than a quiet one. It never sets the pace.
// Law 13 (#3060) makes it the ONE idle motion. Three dials that each ran a wave of their own are now its dials:
//   - DRIFT is how far the wind carries a mark; BREATH is how much a mark swells as it comes back from a lean;
//     LIFE is how much each mark goes its own way (at 0 they all lean together).
//   - LOUDNESS LIFTS THE WIND: louder is further, never faster.
// Every wave is a sine and every one of them is slow, so nothing here can snap. The anchor law holds (the wind rises
// over the first bars, so the first frame is the placed picture). Time is motion beats. No clock, no random.
import { gardenDraw, PHRASE_BEATS } from './garden.js';
import { POSE_IDENTITY, composePose, registerMotionSource } from './motionCore/index.js';
import { registerCostTier } from '../gl/costTiers.mjs';

/** One sway, in beats (four bars, 8 s at 120), and the slower one under it, which keeps the two from ever repeating. */
export const SWAY_BEATS = 16;
export const UNDER_BEATS = 26;
/** How long a gust takes to come and go, in beats. */
export const GUST_BEATS = 54;
/** The wind's two slow turns, in beats and radians. It stays mostly sideways, which is what a lean can show. */
const TURN_BEATS = [236, 402];
const TURN_REACH = [0.42, 0.3];
/** How far a mark goes at full amplitude: a share of the stage's short side, and degrees. */
export const BREEZE_SHIFT = 0.022;
export const BREEZE_LEAN = 12;
/** The wind leans on a mark more than it lets go: the middle of the sway sits this far downwind. */
const BIAS = 0.22;
/** One sway's length across the stage, in short sides: under two crests are ever on stage. */
const SWAY_SPAN = 1.7;
const GUST_SPAN = 2.6;
/** How late the heaviest mark answers, in beats, and how much of the lean it keeps. */
export const WEIGHT_LAG = 3;
export const WEIGHT_KEEPS = 0.55;
/** The wind rises over this many beats from motion time 0, and a new phrase's shape eases in over this many. */
export const BREEZE_RISE_BEATS = 8;
export const PHRASE_EASE_BEATS = 6;
/** A tap or a passing wave is a small gust on top: this much more. A wave's comes up and dies down over these beats. */
export const TAP_LIFT = 0.35;
export const WAVE_LIFT = 0.8;
const WAVE_UP_BEATS = 2;
const WAVE_DOWN_BEATS = 8;

/**
 * Law 13: where the dials stood in the clip Matt approved, so there the breeze is that breeze. A fresh stage has DRIFT at
 * 0.5: the wind carries twice as far, in place of the wander it used to run on top.
 */
export const DRIFT_HOME = 0.25;
export const LIFE_HOME = 0.35;
/** The most a mark swells with BREATH all the way up, a share of its size. */
export const BREATH_SWELL = 0.2;
/** How much further the loudest music carries everything. */
export const LOUD_LIFT = 0.8;

const TAU = Math.PI * 2;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The seed's wind: which way it blows first and where its slow waves start. */
export function windOf(seed) {
  const base = ((seed >>> 0) ^ 0x62726565) >>> 0;
  const d = (k) => gardenDraw(base, k);
  return Object.freeze({
    from: d(0) < 0.5 ? 0 : Math.PI,
    turn: Object.freeze([d(1), d(2)]),
    sway: d(3),
    under: d(4),
    gust: d(5),
  });
}

/** The wind's heading at beat t, radians. */
export function windHeading(wind, t) {
  let a = wind.from;
  for (let k = 0; k < 2; k++) a += TURN_REACH[k] * Math.sin(TAU * (t / TURN_BEATS[k] + wind.turn[k]));
  return a;
}

/**
 * How heavy a mark reads, 0..1, beside the marks it stands with: `size` is its scale over their mean. A share, so a sound
 * that swells the whole stage changes no mark's weight, and with it no mark's timing.
 */
export const weightOf = (size) => smooth(((fin(size) ? size : 1) - 0.4) / 1.6);
/** The mean scale of the marks on a layer (1 with none). */
export function meanSize(items) {
  let sum = 0;
  let n = 0;
  for (const it of items)
    if (it && fin(it.scale) && it.scale !== 0) {
      sum += Math.abs(it.scale);
      n++;
    }
  return n ? sum / n : 1;
}

/**
 * The wind itself at one place and beat, for what has no place to lean from (choreo/flockWind.mjs): its heading as a unit
 * vector, and how hard it blows there, about -1..1, as much one way as the other. `own` 0..1 is the body's own draw.
 */
export function windAt(wind, t, px, py, weight = 0, own = 0.5, ways = 1) {
  const late = t - WEIGHT_LAG * weight;
  const heading = windHeading(wind, late);
  const wx = Math.cos(heading);
  const wy = Math.sin(heading);
  const along = px * wx + py * wy;
  const phase = wind.sway - along / SWAY_SPAN + (py * wx - px * wy) * 0.16 + (own - 0.5) * 0.16 * ways;
  const sway =
    0.68 * Math.sin(TAU * (late / SWAY_BEATS + phase)) +
    0.32 * Math.sin(TAU * (late / UNDER_BEATS + wind.under + phase * 0.7 + own * 0.2 * ways));
  const gust = 0.66 + 0.34 * Math.sin(TAU * (late / GUST_BEATS + wind.gust - along / GUST_SPAN));
  return { wx, wy, sway: sway * gust * smooth(t / BREEZE_RISE_BEATS) };
}

/** A tap in the breeze, `age` beats after its ripple reached the mark: as long as any tap (gardenTap.mjs), with no snap. */
export const tapGust = (age) => (age > 0 && age < 3 ? Math.sin((Math.PI * age) / 3) ** 2 : 0);

/** The small gust a passing centre wave leaves `age` beats after it reached the mark. */
export const waveGust = (age) =>
  !(age > 0)
    ? 0
    : age < WAVE_UP_BEATS
      ? smooth(age / WAVE_UP_BEATS)
      : smooth(1 - (age - WAVE_UP_BEATS) / WAVE_DOWN_BEATS);

/**
 * One mark's pose in the breeze at motion beat t. POSE_IDENTITY at t ≤ 0.
 * @param o { wind (windOf), px, py (the mark's place from the stage centre, in short sides), weight 0..1, key, amp,
 *            unitPx, gain? (the style's), swell? (a tap at this mark, 0..1), shiftBeats? (when a centre wave reached it),
 *            shape? (phrase → { amp }, engine/gardenJudge.mjs),
 *            idle? (law 13: { drift, breath, life, share, loud }, each 0..1) }
 */
export function gardenBreezePose(t, o) {
  if (!(t > 0) || !o || !o.wind) return POSE_IDENTITY;
  const { wind, idle } = o;
  let amp = o.amp * (o.gain ?? 1);
  if (o.shape) {
    const phrase = Math.floor(t / PHRASE_BEATS);
    const now = o.shape(phrase).amp;
    const k = phrase > 0 ? smooth((t - phrase * PHRASE_BEATS) / PHRASE_EASE_BEATS) : 1;
    amp *= k < 1 ? o.shape(phrase - 1).amp * (1 - k) + now * k : now;
  }
  if (!(amp > 0)) return POSE_IDENTITY;
  const own = hashStr(String(o.key ?? '')) / 4294967296; // no two marks answer quite alike
  const late = t - WEIGHT_LAG * (o.weight || 0);
  const heading = windHeading(wind, late);
  const wx = Math.cos(heading);
  const wy = Math.sin(heading);
  const along = (o.px || 0) * wx + (o.py || 0) * wy;
  const across = (o.py || 0) * wx - (o.px || 0) * wy;
  const ways = idle ? idle.life / LIFE_HOME : 1; // how much of its own way a mark goes
  const phase = wind.sway - along / SWAY_SPAN + across * 0.16 + (own - 0.5) * 0.16 * ways;
  const sway =
    0.68 * Math.sin(TAU * (late / SWAY_BEATS + phase)) +
    0.32 * Math.sin(TAU * (late / UNDER_BEATS + wind.under + phase * 0.7 + own * 0.2 * ways));
  const gust = 0.66 + 0.34 * Math.sin(TAU * (late / GUST_BEATS + wind.gust - along / GUST_SPAN));
  const wave = fin(o.shiftBeats) ? waveGust(t - o.shiftBeats) : 0;
  const lift = 1 + Math.max(TAP_LIFT * (o.swell || 0), WAVE_LIFT * wave);
  const keeps = 1 - (1 - WEIGHT_KEEPS) * (o.weight || 0);
  const lean = BIAS + (1 - BIAS) * sway;
  const rise = smooth(t / BREEZE_RISE_BEATS);
  if (idle) {
    const strength = gust * lift * keeps * amp * rise * (1 + LOUD_LIFT * idle.loud) * idle.share;
    const s = lean * strength;
    // the swell runs a quarter behind the lean: a mark fills as it comes back up
    const swell = 1 + idle.breath * BREATH_SWELL * strength * Math.sin(TAU * (late / SWAY_BEATS + phase - 0.25));
    const far = (idle.drift / DRIFT_HOME) * BREEZE_SHIFT * o.unitPx;
    return { ...POSE_IDENTITY, dx: s * wx * far, dy: s * wy * far, dRot: s * wx * BREEZE_LEAN, sx: swell, sy: swell };
  }
  const s = lean * gust * lift * keeps * amp * rise; // in this order: a law 12 take is verified to the last bit
  return {
    ...POSE_IDENTITY,
    dx: s * wx * BREEZE_SHIFT * o.unitPx,
    dy: s * wy * BREEZE_SHIFT * o.unitPx,
    dRot: s * wx * BREEZE_LEAN,
  };
}

/** The most a mark travels in the breeze, a share of the stage's short side (the judge's reading). */
export const breezeTravel = (amp, turnWeight) => amp * (BREEZE_SHIFT + (turnWeight * BREEZE_LEAN) / 180);

registerCostTier('engine/garden-breeze', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.05,
  notes:
    'GARDEN law 12: six sines per placed mark per frame on the CPU, in place of the oscillators. No pass, no texture.',
});
/** The Motion Core source: t is motion beats (the `bars` base). */
export const GARDEN_BREEZE_SOURCE_ID = 'garden:breeze';
registerMotionSource({
  id: GARDEN_BREEZE_SOURCE_ID,
  family: 'driver',
  layer: 'breeze',
  kind: 'free',
  timeBase: 'bars',
  costTier: 'engine/garden-breeze',
  evaluate: (node, t, ctx = {}) =>
    composePose(
      POSE_IDENTITY,
      gardenBreezePose(t, { amp: 1, unitPx: 1, wind: windOf(ctx.seed || 0), key: String(node?.phase01 ?? ''), ...ctx }),
    ),
});
