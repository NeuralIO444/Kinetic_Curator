// kinemes.js — KINEME, the motion library (#781 Build A).
//
// A kineme is the smallest unit of motion (as a phoneme is of speech). Assets
// stay plain static SVG sources: motion never lives on an asset definition. A
// kineme is a named, reusable preset; `assetKineme` (store + project document)
// maps asset ids to kineme ids. The GPU evaluates the motion per instance in
// QUAD_VS, which every render path shares (in-thread loop, worker, stills).
//
// Build A kinds move the WHOLE mark. Motion inside a mark (a needle over a
// still dial face) is Build C: cell kinemes, not this module's kinds.
//
// Browser-safe, pure.
import { MOTION_SEC_PER_BEAT, usesNotePeriods } from '../engine/clockLaw.mjs'; // Beat clock BC3 (#2815)

/** Shader kind ids (QUAD_VS switches on these). 0 is reserved for "none". */
export const KINEME_KINDS = Object.freeze({
  spin: 1,
  osc: 2,
  pulse: 3,
  blink: 4,
  bob: 5,
  scatter: 6,
  orbit: 7,
  assemble: 8,
  rotateSpin: 9, // #2821: a layer's ROTATE spin — one slot per rate; each mark's signed period rides its phase float
});

/**
 * The library. `period` in seconds; `amp` per kind: osc = ± degrees,
 * pulse = ± scale fraction, blink = duty (fraction of the period visible),
 * bob = ± scene units along the screen's y, scatter = the peak distance a REGION leaves home, as a fraction of its mark's
 * box side (#2116 break-up; docs/design/kineme-breakup-spec.md), orbit = the radius of the circle, as a fraction of the
 * mark's box side (a negative amp circles the other way), assemble = how far a REGION starts from home on a trigger, as a
 * fraction of its mark's box side (period = the settle time; #2116). spin ignores amp (one turn/period).
 */
export const KINEMES = Object.freeze(
  [
    { id: 'spin', kind: 'spin', period: 4.0, amp: 0 },
    { id: 'rock', kind: 'osc', period: 2.4, amp: 18 },
    { id: 'pulse', kind: 'pulse', period: 1.6, amp: 0.12 },
    { id: 'blink', kind: 'blink', period: 1.0, amp: 0.5 },
    { id: 'bob', kind: 'bob', period: 3.0, amp: 6 },
    // #1435 R4 — the line bend: an osc with a small amp, but the id itself is
    // the signal. On a stroke-shaped REGION (data/regionKinemes.js
    // isStrokeRegion) the pack subdivides the region into slices along its
    // length and steps this kineme's phase slice to slice, so the stroke
    // articulates and the wave travels along it — stroke-aware by
    // construction (only the stroke's own region instances subdivide; the
    // quad-wide shader warp stays parked). Anywhere else — a compact region,
    // a whole mark — it is simply the gentle osc it declares.
    { id: 'bend', kind: 'osc', period: 3.6, amp: 6 },
    // #2116 — scatter: a region slides out from its mark's centre along its own centroid direction and back, in a ripple
    // across regions. Region-only: a whole mark has no centroid direction, so it would sit still (sanitizeAssetKineme drops it).
    { id: 'scatter', kind: 'scatter', period: 3.2, amp: 0.18, regionOnly: true },
    // #2116 — orbit: a piece circles on a small ring that passes THROUGH its home, so it leaves and comes back once a period.
    // The ring leans at the piece's own seed-hash phase, so neighbours circle off in different directions. Works on a region
    // and on a whole mark (it needs no centroid direction).
    { id: 'orbit', kind: 'orbit', period: 4.0, amp: 0.06 },
    // #2116 — assemble: a TRIGGERED one-shot, not a loop. A new Look, a Book chapter landing or a strong audio hit throws the
    // pieces out along their own centroid directions; they settle home on a cubic ease-out, in a ripple. Idle (no trigger
    // fired) it is exactly rest. Region-only, like scatter. `period` is the settle time.
    { id: 'assemble', kind: 'assemble', period: 1.6, amp: 0.3, regionOnly: true },
  ].map(Object.freeze),
);

/**
 * Beat clock BC3 (#2815, spec C2) — each library period as a NOTE VALUE in beats (¼ ½ 1 2 4 8), the nearest to the
 * old period at 120 BPM by RATIO (log space). Clock law 2 plays these; KINEMES above keeps the law 0 / 1 periods, so
 * their takes replay as recorded (C6).
 */
export const NOTE_VALUES = Object.freeze([0.25, 0.5, 1, 2, 4, 8]);
export const KINEME_NOTE_BEATS = Object.freeze({
  spin: 8,
  rock: 4,
  pulse: 4,
  blink: 2,
  bob: 8,
  bend: 8,
  scatter: 8,
  orbit: 8,
  assemble: 4,
});
/** The library under clock law 2: the same records, periods in kineme seconds = beats × MOTION_SEC_PER_BEAT. */
export const NOTE_KINEMES = Object.freeze(
  KINEMES.map((k) => Object.freeze({ ...k, period: KINEME_NOTE_BEATS[k.id] * MOTION_SEC_PER_BEAT })),
);
const NOTE_BY_ID = new Map(NOTE_KINEMES.map((k) => [k.id, k]));
/** The library a clock law plays (absent = the live law). */
export function kinemesForLaw(law) {
  return usesNotePeriods(law) ? NOTE_KINEMES : KINEMES;
}
/** A library record as a clock law plays it; a record that is not the library's (a ROTATE spin) comes back untouched. */
export function kinemeForLaw(kineme, law) {
  if (!kineme || !usesNotePeriods(law)) return kineme;
  const note = NOTE_BY_ID.get(kineme.id);
  return note && note.kind === kineme.kind ? note : kineme;
}

/**
 * #2116 — the scatter cycle, shared by the shader (QUAD_VS, literal copies), the CPU reference and the selfchecks.
 * u = fract(t / per - phase * RIPPLE); the piece is out and back for the first WINDOW of the cycle and holds at home for the
 * rest. WINDOW + RIPPLE <= 1, so at t = 0 every phase sits in its hold: rest, exactly (the anchor law).
 */
export const SCATTER_WINDOW = 0.6;
export const SCATTER_RIPPLE = 0.4;

/**
 * #2116 — the assemble one-shot, shared by the shader (QUAD_VS, literal copies), the CPU reference, the trigger fold and the
 * selfchecks. A settle runs `e = 1 - ease((t - tIn - phase * RIPPLE * per) / per)`, ease(x) = 1 - (1 - clamp(x, 0, 1))^3, so
 * it is exactly 0 once `t - tIn >= (1 + RIPPLE) * per`. An audio scatter flies out in KICK seconds. A scatter nobody settles
 * (no downbeat) settles itself after HOLD_PERIODS settle times, so a piece is never stranded.
 */
export const ASSEMBLE_RIPPLE = 0.5;
export const ASSEMBLE_KICK = 0.12;
export const ASSEMBLE_HOLD_PERIODS = 2;
/** The one onset strength an audio hit needs to scatter the pieces (audio:onset strength is clamp01((flux - thr) / 0.2 + 0.25)). Tune by ear. */
export const BREAK_ONSET_STRENGTH = 0.8;

/** #1435 R4 — the kineme id whose region playback subdivides stroke regions. */
export const BEND_KINEME_ID = 'bend';

/**
 * #1127 — ROTATE spin gives every mark its OWN speed and direction, so a field of marks does not turn as one wheel.
 * Eight variants (four speeds, each both ways) around the layer's rev/s; a mark picks one from a hash of its own
 * identity, so the choice is stable per seed and the mix is about half clockwise, half counter. The average speed
 * is the dial's rev/s. A negative `amp` on a spin kineme means "turn the other way" (library spins have amp 0).
 */
export const SPIN_SPEEDS = Object.freeze([0.4, 0.7, 1.0, 1.5]);
export const SPIN_VARIANTS = SPIN_SPEEDS.length * 2;
/** The variant [0, SPIN_VARIANTS) a mark spins with. */
export function spinVariant(seedOffset, key) {
  return Math.min(SPIN_VARIANTS - 1, Math.floor(kinemePhase(seedOffset, key) * SPIN_VARIANTS));
}
/** The spin kineme for one variant of a layer's rev/s: { id, kind, period, amp }. */
export function spinKineme(rev, variant) {
  const speed = SPIN_SPEEDS[variant % SPIN_SPEEDS.length];
  const reverse = variant >= SPIN_SPEEDS.length;
  return { id: `rotate-spin@${rev}@${variant}`, kind: 'spin', period: 1 / (rev * speed), amp: reverse ? -1 : 0 };
}

/**
 * #2821 — a layer's ROTATE spin as ONE table entry per rate (it was SPIN_VARIANTS entries, one per speed and
 * direction). The entry says only "spin at your own period"; each mark's own speed and direction ride its phase float
 * as a signed period (spinSignedPeriod), which the shader's kind-9 branch reads, so a spinning layer takes one slot.
 * The period is spinKineme's own value, so the frame is the pre-#2821 frame bit for bit.
 */
export function rotateSpinKineme(rev) {
  return { id: `rotate-spin@${rev}`, kind: 'rotateSpin', period: 1 / rev, amp: 0 };
}
/** #2821 — a mark's ROTATE spin as a signed period in seconds: spinKineme's period, negative = turning the other way. */
export function spinSignedPeriod(rev, variant) {
  const k = spinKineme(rev, variant);
  return k.amp < 0 ? -k.period : k.period;
}

/** Most kinemes one frame may reference — the QUAD_VS table texture's width (#2821: 256; it was a 16-slot uniform). */
export const KINEME_TABLE_MAX = 256;

const BY_ID = new Map(KINEMES.map((k) => [k.id, k]));

/**
 * #2117 — kineme STACKING: a mark plays exactly two kinemes at once (docs/design/kineme-stacking-spec.md). A stack is a
 * library entry with its own id in the same namespace as the singles, so `assetKineme: { mic_arrow: 'rock+bob' }` is still a
 * map of string ids and an old document (single ids only) loads unchanged. A stack of one is just the single id. The two
 * members combine by commutative operations (rotations and offsets add, scales and visibility multiply), so their order is
 * not significant. Members: two distinct, non-regionOnly singles, and not `bend` (its id is a region signal) — a selfcheck
 * holds this, so a bad record cannot ship.
 */
export const KINEME_STACKS = Object.freeze(
  [
    { id: 'rock+bob', stack: ['rock', 'bob'] }, // a buoy: sways while it rides up and down
    { id: 'pulse+spin', stack: ['pulse', 'spin'] }, // a beacon: breathes while it turns
    { id: 'pulse+blink', stack: ['pulse', 'blink'] }, // an indicator: swells and flickers
    { id: 'spin+bob', stack: ['spin', 'bob'] }, // a slow orbiter: turns while it floats
  ].map((s) => Object.freeze({ id: s.id, stack: Object.freeze(s.stack) })),
);
const STACK_BY_ID = new Map(KINEME_STACKS.map((s) => [s.id, s]));

/**
 * #2118 — kineme PHRASES: motion sequenced on the bar (docs/design/kineme-phrases-spec.md). A phrase is an ordered list of
 * steps `{ kineme, bars }` a mark or a region walks, looping; each step names ONE single kineme (no stack, no nesting) and a
 * whole number of bars of the musical clock. A phrase is a library entry with its own id in the same namespace as the
 * singles and the stacks, so `assetKineme: { mic_arrow: 'lookout' }` and `regionKinemes: { a: { r3: 'tide' } }` are still
 * maps of string ids and an old document loads unchanged. Which step is active is never stored: it is a pure function of
 * (phrase, bar, the mark's seed phase), resolved at contract time (data/kinemePhrases.js). A selfcheck holds the record
 * rules below, so a bad record cannot ship.
 */
export const PHRASE_MAX_STEPS = 8;
export const PHRASE_MAX_STEP_BARS = 16;
export const PHRASE_MAX_BARS = 64;
export const KINEME_PHRASES = Object.freeze(
  [
    {
      id: 'lookout', // a sentry: it flickers, then sweeps
      steps: [
        { kineme: 'blink', bars: 2 },
        { kineme: 'spin', bars: 2 },
      ],
    },
    {
      id: 'tide', // it floats for a while, then starts to sway
      steps: [
        { kineme: 'bob', bars: 4 },
        { kineme: 'rock', bars: 4 },
      ],
    },
    {
      id: 'signal', // an indicator: breathes, flickers, turns
      steps: [
        { kineme: 'pulse', bars: 2 },
        { kineme: 'blink', bars: 2 },
        { kineme: 'spin', bars: 4 },
      ],
    },
  ].map((p) => Object.freeze({ id: p.id, steps: Object.freeze(p.steps.map(Object.freeze)) })),
);
// A phrase resolved once to its members' records: { id, kind: 'phrase', steps: [{ kineme: record, bars }], totalBars }.
const PHRASE_BY_ID = new Map(
  KINEME_PHRASES.map((p) => [
    p.id,
    Object.freeze({
      id: p.id,
      kind: 'phrase',
      steps: Object.freeze(p.steps.map((s) => Object.freeze({ kineme: BY_ID.get(s.kineme), bars: s.bars }))),
      totalBars: p.steps.reduce((n, s) => n + s.bars, 0),
    }),
  ]),
);
/** The resolved phrase for an id (`{ id, kind: 'phrase', steps: [{ kineme: record, bars }], totalBars }`), or undefined. */
export function getKinemePhrase(id) {
  return PHRASE_BY_ID.get(id);
}

/** The kineme for an id, or undefined. */
export function getKineme(id) {
  return BY_ID.get(id);
}

/**
 * #2117 — what an ASSET (a whole mark) may carry: a single kineme record, or a stack resolved to
 * `{ id, kind: 'stack', stack: [recordA, recordB] }`, or (#2118) a phrase resolved to `{ id, kind: 'phrase', steps, totalBars }`.
 * `getKineme` stays single-only so the region paths, which refuse stacks in v1, are untouched.
 */
export function getAssetKineme(id) {
  const one = BY_ID.get(id);
  if (one) return one;
  const st = STACK_BY_ID.get(id);
  if (st) return { id: st.id, kind: 'stack', stack: [BY_ID.get(st.stack[0]), BY_ID.get(st.stack[1])] };
  return PHRASE_BY_ID.get(id); // #2118: single -> stack -> phrase
}

/**
 * #705 — micro-HUD ornaments that move out of the box. Per-project; the user
 * can clear any entry (setAssetKineme(id, null)) to return it to the static
 * path. Motion through KINEME, never the asset system (#699 stays reverted).
 */
export const DEFAULT_ASSET_KINEME = Object.freeze({
  mic_dotgrid_5: 'pulse',
  mic_dotgrid_3: 'pulse',
  mic_plus: 'pulse',
  mic_crosshair: 'blink',
  mic_target: 'blink',
  mic_arrow: 'rock',
});

/**
 * Sanitize an asset → kineme map (project document / import trust boundary).
 * Unknown kineme ids and non-string keys are dropped. Returns null when
 * nothing valid remains, so callers can omit the field entirely.
 */
export function sanitizeAssetKineme(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [assetId, kid] of Object.entries(raw)) {
    // #2116: a region-only kineme (scatter) has no meaning on a whole mark — refuse it here, not silently inert
    if (
      typeof assetId === 'string' &&
      assetId &&
      typeof kid === 'string' &&
      ((BY_ID.has(kid) && !BY_ID.get(kid).regionOnly) ||
        STACK_BY_ID.has(kid) || // #2117: a stack id is an asset kineme too
        // #2118: so is a phrase id — unless a step is region-only (a whole mark cannot play scatter, so not a phrase with one)
        (PHRASE_BY_ID.has(kid) && !PHRASE_BY_ID.get(kid).steps.some((s) => s.kineme.regionOnly)))
    )
      out[assetId] = kid;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * #1128 — assets the artist pinned still: the living-motion floor (breath, drift) leaves their marks where they were
 * placed. { assetId: true }; anything else is dropped. Null when nothing is pinned (a doc without it is unchanged).
 */
export function sanitizeAssetStill(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let n = 0;
  for (const [assetId, v] of Object.entries(raw)) {
    if (v === true && typeof assetId === 'string' && assetId && assetId.length <= 120 && n < 400) {
      out[assetId] = true;
      n++;
    }
  }
  return n ? out : null;
}

/**
 * Per-instance phase in [0, 1) from instance identity, so copies of one asset
 * never move in lockstep. Deterministic: same (seedOffset, key) → same phase.
 */
export function kinemePhase(seedOffset, key) {
  const s = `${seedOffset ?? ''}:${key ?? ''}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * The motion clock with a performer RATE (0 = frozen, 1 = real time, 4 = 4x).
 * Anchored, not `t * rate`: a rate change re-anchors at the current motion
 * time, so moving the rate never jumps. Rate never changed from 1 → the clock
 * IS the loop time, exactly. Loop time already stops on pause/hold/freeze.
 */
export function createKinemeClock() {
  let anchorLoop = 0;
  let anchorMotion = 0;
  let rate = 1;
  return {
    at(loopSec, nextRate = 1) {
      const t = Number(loopSec) || 0;
      const n = Number(nextRate);
      const r = Number.isFinite(n) ? Math.max(0, n) : 1;
      if (r !== rate) {
        anchorMotion += (t - anchorLoop) * rate;
        anchorLoop = t;
        rate = r;
      }
      return anchorMotion + (t - anchorLoop) * rate;
    },
    // #1367 — the anchors ARE the clock's whole state (the census: a deterministic fold of
    // recorded loop times, carried rather than re-derived). Plain numbers, JSON-safe.
    snapshotState() {
      return { anchorLoop, anchorMotion, rate };
    },
    restoreState(s) {
      if (!s || !Number.isFinite(s.anchorLoop) || !Number.isFinite(s.anchorMotion) || !Number.isFinite(s.rate))
        return false;
      anchorLoop = s.anchorLoop;
      anchorMotion = s.anchorMotion;
      rate = s.rate;
      return true;
    },
  };
}
