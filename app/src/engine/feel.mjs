// feel.mjs — #2827: the 12 principles as one shared feel layer. Pure: no clock, no random, no store.
//
// The pieces every mover may use live here: the stroke's wind-up and push (CULTURE's citizens, engine/cultureMotion.mjs)
// and the accent a gait wears (engine/gaitStage.js).
//
// THE GAIT'S ACCENT. A construct that wears a moving gait gets one gesture a bar, on the beat the QUEEN's clock counts:
//   ANTICIPATION      a small wind-up in the last half beat of the bar
//   SQUASH & STRETCH  the push on the downbeat stretches each piece and thins it, so its area holds
//   OVERSHOOT         quick in, then a slow settle that swings past its place by OVERSHOOT of the push and comes home
//   ARCS              a piece swings about its parent's centre, so it travels an arc and its joint holds
//   FOLLOW-THROUGH    a tip answers later than the trunk: the gait's own cascade, the accent's too
// Canon says how much of each a style wears (FEEL_STYLES). The FEEL dial scales it: absent = 1 = the style as it is, 0 = the
// gait exactly as it was before this layer. DAVIS may push the dial up, a locked dial is not his, and LOIS's cut halves it.
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => x * x * (3 - 2 * x);

/**
 * One stroke at phase p (0..1): the first `window` is the wind-up (a recoil, negative, `anticipation` deep), the rest the
 * push, a sine bump raised to `slowInOut` (an eased start and an eased stop).
 */
export function strokeEnvelope(p, { anticipation, slowInOut, window }) {
  if (p < window) return -anticipation * Math.sin((Math.PI * p) / window);
  return Math.pow(Math.sin((Math.PI * (p - window)) / (1 - window)), slowInOut);
}

/** The bar the accent counts, in beats. */
export const FEEL_BAR_BEATS = 4;
/** ANTICIPATION: the wind-up takes the bar's last half beat and goes this share of the push the other way. */
export const WIND_UP_BEATS = 0.5;
export const WIND_UP = 0.3;
/** Quick in: the push arrives this many beats after the downbeat. */
export const PUSH_BEATS = 0.25;
/** Slow settle: home and past it over this many beats, by this share of the push (Matt: "Clearly, about 9%"). */
export const SETTLE_BEATS = 2.75;
export const OVERSHOOT = 0.09;
/** The dial: 1 = the style as Canon sets it. */
export const FEEL_MAX = 2;
/** How much of the feel LOIS's cut leaves while it stands. */
export const FEEL_UNDER_CUT = 0.5;
/** The swing's arc at 1, in degrees. */
export const SWING_DEG = 7;

/** The accent `beat` beats into the show: 0 at rest, 1 at the push, below 0 in the wind-up and the overshoot. */
export function accentAt(beat) {
  if (!fin(beat) || beat <= 0) return 0; // the anchor: time 0 is rest
  if (beat < PUSH_BEATS) return smooth(beat / PUSH_BEATS); // the first push has no wind-up behind it
  const b = beat - FEEL_BAR_BEATS * Math.floor(beat / FEEL_BAR_BEATS);
  // the push leaves from the wind-up's own depth, so the two are one move
  if (b < PUSH_BEATS) return -WIND_UP + (1 + WIND_UP) * smooth(b / PUSH_BEATS);
  const u = (b - PUSH_BEATS) / SETTLE_BEATS;
  if (u < 1) {
    // down to the overshoot over the first half, then home
    return u < 0.5 ? 1 - (1 + OVERSHOOT) * smooth(u * 2) : -OVERSHOOT * (1 - smooth(u * 2 - 1));
  }
  const w = b - (FEEL_BAR_BEATS - WIND_UP_BEATS);
  return w > 0 ? -WIND_UP * smooth(clamp01(w / WIND_UP_BEATS)) : 0;
}

/**
 * How each Canon style wears it: `stretch` (how far a piece stretches at the push) and `swing` (a share of SWING_DEG).
 * Subtle on purpose (Matt: subtle defaults for every style): the tight styles barely swing, the loose ones barely stretch.
 */
export const FEEL_STYLES = Object.freeze(
  Object.fromEntries(
    Object.entries({
      swiss: [0.05, 0.25],
      bauhaus: [0.07, 0.35],
      japanese: [0.04, 0.6],
      grunge: [0.08, 0.8],
      engraved: [0.03, 0.4],
      techno: [0.07, 0.2],
      pixel: [0.06, 0.2],
      organic: [0.08, 0.9],
      op: [0.07, 0.3],
      memphis: [0.1, 0.8],
      marks: [0.05, 0.7],
    }).map(([id, [stretch, swing]]) => [id, Object.freeze({ stretch, swing })]),
  ),
);

/** The FEEL a frame runs at: the dial (absent = 1), under LOIS's cut (0..1). 0 = no feel at all. */
export function feelNow(dial, cut = 0) {
  const d = fin(dial) ? Math.min(FEEL_MAX, Math.max(0, dial)) : 1;
  return d * (1 - (1 - FEEL_UNDER_CUT) * clamp01(fin(cut) ? cut : 0));
}

/** The amounts of a style, or of a mix of them: `styles` = an id, or [[id, weight], …] while one gait eases into another. */
export function styleFeel(styles) {
  if (typeof styles === 'string') return FEEL_STYLES[styles] ?? null;
  let some = null;
  for (const [id, w] of Array.isArray(styles) ? styles : []) {
    const s = FEEL_STYLES[id];
    if (!s) continue;
    some ??= { stretch: 0, swing: 0 };
    some.stretch += s.stretch * w;
    some.swing += s.swing * w;
  }
  return some;
}

/**
 * One piece's share of the accent, or null for none. `beat` = the show's beat less the piece's own lag; `level` = how loud
 * the gait is (0..1); `side` = 1 or -1, which way it swings; `depth01` = 0 at the trunk, 1 at the tips.
 * Returns { sx, sy, rot }: scale across and along the piece, area held, and degrees about its parent's centre.
 */
export function gaitFeel(beat, { style, feel, level = 1, side = 1, depth01 = 0 }) {
  const s = styleFeel(style);
  const k = feel * level;
  if (!s || !(k > 0)) return null;
  const a = accentAt(beat);
  if (a === 0) return null;
  const sy = 1 + s.stretch * k * a * (0.5 + 0.5 * depth01);
  return { sx: 1 / sy, sy, rot: side * SWING_DEG * s.swing * k * a * (0.35 + 0.65 * depth01) };
}
