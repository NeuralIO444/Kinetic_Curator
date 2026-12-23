// stageBreath.mjs — four ways the picture follows the sound's weight (Matt, 2026-12-22, on cards):
//
//   settleHit   "Yes, louder means bigger": after a hit the marks swing back past their size and come home. A soft hit
//               hardly does; the hardest go about 9% of the way they came. Superposes: hits may follow each other closely.
//   beatStep    One beat response (CHOREO #3060): the marks' swell and the whole picture's breath are one hit. They land
//               together, settle together, and share: the bigger plays in full, the other adds half.
//
//   coastStep   "Coast down to a slow breath": when the music stops, the movers ease to a slow drift over about two
//               seconds and wake when sound returns. A short rest in the music is not a stop, and with no audio on at all
//               nothing changes.
//
//   calmStep    "Only calm the rest on big moments": while a persona makes a move you can see, or the music drops, the other
//               layers' own motion falls to half, and comes back after. The layer in hand keeps its own.
//
//   windStep    "Loudness lifts the wind" (2026-12-23): how loud the music has been lately. The breeze goes further with it,
//               never faster, and never on a beat.
//
// They keep their numbers in the loop's ballistics state, so a held frame takes its step back with the followers' and a new
// session starts from zero. Pure otherwise. A take records what was drawn (scaleMul, coast, calm, choreo.loud), so none of them runs over a played one.

// ── the settle ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** The swell a hard hit gives the marks on the default routes: what "loud" is measured against. */
export const FULL_HIT = 0.15;
const TAIL_MS = 400; // how long the swing back lasts
const PEAK_MS = 600;
const GAIN = 2.5;
const DEEPEST = 0.24; // however loud, however long it was held, the swing stays under this share of the hit
const EPS = 1e-5;

/** A played take has the stage: the live session's own swing, coast and calm are over when it comes back. */
export function clearHitAndCoast(state) {
  for (const k of [
    'hitTail',
    'hitPeak',
    'liftTail',
    'liftPeak',
    'metroIn',
    'coastDepth',
    'coastQuietMs',
    'calm',
    'dropMs',
    'dropHeardMs',
    'dropRef',
    'dropBeat',
    'dropUpMs',
    'windLoud',
    'windLift',
  ])
    if (state[k]) state[k] = 0;
}

/** The breath the same hard hit gives the whole picture on the default routes. */
export const FULL_LIFT = 0.02;

/**
 * The swell to draw for this frame's swell (a scale multiplier, 1 = rest). Silence is exactly 1. `key` names whose swing
 * it is in the state, `full` what a hard hit is there.
 */
export function settleHit(state, scaleMul, dtMs, key = 'hit', full = FULL_HIT) {
  const [TAIL, PEAK] = [`${key}Tail`, `${key}Peak`];
  if (!Number.isFinite(scaleMul)) return 1;
  const up = scaleMul - 1;
  const dt = Math.max(0, dtMs || 0);
  const was = state[TAIL] || 0;
  const tail = was + (Math.max(0, up) - was) * (1 - Math.exp(-dt / TAIL_MS));
  state[TAIL] = tail < EPS ? 0 : tail;
  state[PEAK] = state[TAIL] > 0 ? Math.max(up, (state[PEAK] || 0) * Math.exp(-dt / PEAK_MS)) : 0;
  const back = state[TAIL] - Math.max(0, up); // above 0 only on the way down
  if (!(back > 0)) return scaleMul;
  const to = up - GAIN * back * Math.min(1, state[TAIL] / (full * 0.4));
  if (to >= 0 || up < 0) return up < 0 ? scaleMul : 1 + to;
  return 1 + to / (1 - to / (DEEPEST * state[PEAK]));
}

const METRO_IN_MS = 50;
const METRO_OUT_MS = 125;
/**
 * The metro's pulse starts from one frame to the next: the picture takes it in, and lets it go, without a step. dtMs
 * Infinity = the pulse as it is, and nothing is kept.
 */
export function metroStep(state, breath, dtMs) {
  const was = state.metroIn || 0;
  if (dtMs === Infinity) return breath;
  const v =
    was + (breath - was) * (1 - Math.exp(-Math.max(0, dtMs || 0) / (breath > was ? METRO_IN_MS : METRO_OUT_MS)));
  state.metroIn = v < EPS ? 0 : v;
  return state.metroIn;
}

/** How much the smaller of two answers to the same hit adds to the bigger one. */
export const SECOND_SHARE = 0.5;

/**
 * One hit, as the marks and the whole picture draw it. `size` is the marks' swell (a multiplier, 1 = rest), `breath` the
 * picture's (0 = rest); returns the same two. One that is alone is not shared.
 */
export function beatStep(state, { size, breath, dtMs }) {
  const s = settleHit(state, size, dtMs);
  const b = settleHit(state, 1 + breath, dtMs, 'lift', FULL_LIFT) - 1;
  const up = s - 1;
  if (!(up > 0 && b > 0)) return { size: s, breath: b };
  const share = (Math.max(up, b) + SECOND_SHARE * Math.min(up, b)) / (up + b);
  return { size: 1 + up * share, breath: b * share };
}

// ── the coast ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** How fast the movers go once the stage has coasted down: a quarter, the motion law's own drift floor. */
export const COAST_FLOOR = 0.25;
/** A rest shorter than this is music. */
export const QUIET_AFTER_MS = 1500;
export const COAST_MS = 2000;
export const WAKE_MS = 600;
/** Quiet = below the floor, or this small a share of how loud it has lately been (a microphone never reads zero). */
const QUIET_FLOOR = 0.03;
const QUIET_SHARE = 0.12;
const LOUD_MS = 30000;
/** Coming back, the movers find the bar again: at most this much faster or slower, over a few bars. */
const REGAIN = 1 / 8;
const BAR = 4;
const smooth = (x) => x * x * (3 - 2 * x);

/**
 * This frame's rate for the movers: 1 awake, COAST_FLOOR asleep. `level` = the loudest band now, `lost` = the motion beats
 * the coast has cost so far (gl/frameClock.mjs coastLost), so that a woken stage lands on the bar it would have been on.
 */
export function coastStep(state, { audioOn, level, lost = 0, dtMs }) {
  const dt = Math.max(0, dtMs || 0);
  if (!audioOn) {
    state.coastLoud = 0;
    state.coastQuietMs = 0;
  } else {
    const l = Number.isFinite(level) ? Math.max(0, level) : 0;
    state.coastLoud = Math.max(l, (state.coastLoud || 0) * Math.exp(-dt / LOUD_MS));
    const quiet = l < Math.max(QUIET_FLOOR, state.coastLoud * QUIET_SHARE);
    state.coastQuietMs = quiet ? Math.min(QUIET_AFTER_MS, (state.coastQuietMs || 0) + dt) : 0;
  }
  const down = state.coastQuietMs >= QUIET_AFTER_MS;
  const was = state.coastDepth || 0;
  state.coastDepth = down ? Math.min(1, was + dt / COAST_MS) : Math.max(0, was - dt / WAKE_MS);
  const rate = 1 - (1 - COAST_FLOOR) * smooth(state.coastDepth);
  if (state.coastDepth > 0) return rate;
  return homeward(lost);
}

/** The rate of a clock on its way back to the bar: it gives back what it has `lost`, the short way round. */
export function homeward(lost) {
  const off = lost - BAR * Math.round(lost / BAR);
  return Math.abs(off) < 0.002 ? 1 : 1 + off * REGAIN;
}

/** The wind's own rate. It slows with the movers in a silence, and finds its own way home: MOTION may have held them back alone. */
export const windCoast = (state, coast, windLost) => (state.coastDepth > 0 ? coast : homeward(windLost));

// ── the calm ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** What is left of the other layers' motion while a big moment lasts. */
export const CALM_LEFT = 0.5;
/** The share of its motion a thing keeps at `calm` (0..1). */
export const calmKeeps = (calm) => (calm > 0 ? 1 - (1 - CALM_LEFT) * calm : 1);
/** The pattern modes whose DRIFT is a size of motion, not a speed: turning a speed down mid-way would jump. */
const CALM_PATTERNS = ['QUILT', 'GLYPH', 'PICTURE'];
/** The ground behind the marks quiets with the rest. The stored pattern is never written; at rest it is the same object. */
export function calmPattern(pattern, calm) {
  if (!(calm > 0) || !pattern || !CALM_PATTERNS.includes(pattern.mode) || !(pattern.drift > 0)) return pattern;
  return { ...pattern, drift: pattern.drift * calmKeeps(calm) };
}
const CALM_IN_MS = 400;
const CALM_OUT_MS = 2000;
/** A drop: about a beat's worth of sound rises this far, and this many times, above where it has been; the calm holds on after. */
const DROP_RISE = 0.2;
const DROP_TIMES = 1.6;
const DROP_BEAT_MS = 500;
const DROP_REF_MS = 4000;
/** And it stays up this long: a drop is a new level, a hit is gone again. */
const DROP_HELD_MS = 700;
/** Room hiss under this is not the music starting. */
const DROP_FLOOR = 0.06;
/** The music's first seconds are a start, not a drop. */
const DROP_START_MS = 2000;
const DROP_HOLD_MS = 2000;

/** How far the other layers are calmed now, 0..1. `level` = the loudness as heard, unshaped; `move` = a persona's move is running. */
export function calmStep(state, { move, audioOn, level, dtMs }) {
  const dt = Math.max(0, dtMs || 0);
  const heard = audioOn && Number.isFinite(level) ? Math.max(0, level) : 0;
  if (!audioOn) state.dropHeardMs = state.dropRef = state.dropBeat = state.dropUpMs = 0;
  else if (heard > DROP_FLOOR || state.dropHeardMs > 0)
    state.dropHeardMs = Math.min(DROP_START_MS, (state.dropHeardMs || 0) + dt);
  const l = (state.dropBeat || 0) + (heard - (state.dropBeat || 0)) * (1 - Math.exp(-dt / DROP_BEAT_MS));
  state.dropBeat = l;
  const starting = (state.dropHeardMs || 0) < DROP_START_MS;
  const ref = starting ? Math.max(l, state.dropRef || 0) : state.dropRef;
  state.dropRef = ref + (l - ref) * (1 - Math.exp(-dt / DROP_REF_MS));
  const up = !starting && l - ref > DROP_RISE && l > ref * DROP_TIMES;
  state.dropUpMs = up ? (state.dropUpMs || 0) + dt : 0;
  const drop = state.dropUpMs >= DROP_HELD_MS;
  state.dropMs = drop ? DROP_HOLD_MS : Math.max(0, (state.dropMs || 0) - dt);
  const on = move || state.dropMs > 0;
  const was = state.calm || 0;
  state.calm = on ? Math.min(1, was + dt / CALM_IN_MS) : Math.max(0, was - dt / CALM_OUT_MS);
  return smooth(state.calm);
}

// ── the wind ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A level this loud is as loud as the wind reads. */
const WIND_FULL = 0.6;
/** The loudness is followed slowly, twice over, so the lift itself starts and stops gently: about a bar up, two bars down. */
const WIND_UP_MS = 1000;
const WIND_DOWN_MS = 2000;

/** How far the music lifts the breeze now, 0..1. `level` = the loudness as heard, unshaped. */
export function windStep(state, { audioOn, level, dtMs }) {
  const dt = Math.max(0, dtMs || 0);
  const to = audioOn && Number.isFinite(level) ? Math.min(1, Math.max(0, level) / WIND_FULL) : 0;
  const follow = (v, goal) => v + (goal - v) * (1 - Math.exp(-dt / (goal > v ? WIND_UP_MS : WIND_DOWN_MS)));
  state.windLoud = follow(state.windLoud || 0, to);
  const lift = follow(state.windLift || 0, state.windLoud);
  state.windLift = lift < 0.001 && to === 0 ? 0 : lift;
  return state.windLift;
}
