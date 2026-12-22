// gardenFollow.mjs — GARDEN GD2 (#2838, spec docs/design/garden-spec.md G14, G15): follow. Pure.
//
// A pool's LEADER (its cast lead, else its first mark by key) wanders on a slow path; every other mark in the pool
// follows it a little late and springs back toward its own home (G14). Analytic on the beat (G15): a pure function of
// motion beats and seed, free to replay, scrub and still-render. Matt's ruling (2026-12-21): the leader completes its
// path once per 4 bars (16 motion beats, one phrase); marks lag 0.5–1.5 beats behind (nearer the leader, less), and
// spring home per the Canon follow record (`homeSpring`: the share of the leader's move a mark does NOT copy).
// Translation only (no turn, no scale): a follow carries marks, the oscillator shapes them.
import { gardenDraw, PHRASE_BEATS } from './garden.js';

/** One loop of the leader's path, in motion beats (Matt, 2026-12-21: once per 4 bars). */
export const FOLLOW_LOOP_BEATS = PHRASE_BEATS;
/** The lag range, in beats (Matt, 2026-12-21). */
export const FOLLOW_LAG = Object.freeze([0.5, 1.5]);
/** The leader's reach, as a share of the stage's shorter side (a taste default — Choice for Matt). */
export const FOLLOW_REACH = 0.06;

const TAU = Math.PI * 2;
const WANDER_AMPS = [0.6, 0.3, 0.15];

/** The wander's seeded phases for one pool: three harmonics per axis, so it loops exactly once per FOLLOW_LOOP_BEATS. */
export function wanderPhases(seed, poolKey) {
  const out = [];
  for (let k = 0; k < 6; k++) out.push(gardenDraw((seed ^ poolKey) >>> 0, 1000 + k) * TAU);
  return out;
}

/**
 * The leader's displacement on its path at loop phase u (cycles), relative to where the path starts (so u = 0 is
 * home). Unit-ish: |p| ≤ ~2. `ph` is the wander's phases (wanderPhases).
 */
export function pathAt(path, u, ph) {
  const a = TAU * u;
  switch (path) {
    case 'orbit':
      return { x: Math.cos(a) - 1, y: Math.sin(a) };
    case 'lissajous':
      return { x: Math.sin(a), y: 0.5 * Math.sin(2 * a) };
    default: {
      let x = 0;
      let y = 0;
      for (let k = 0; k < 3; k++) {
        const f = TAU * (k + 1) * u;
        x += WANDER_AMPS[k] * (Math.sin(f + ph[k]) - Math.sin(ph[k]));
        y += WANDER_AMPS[k] * (Math.sin(f + ph[k + 3]) - Math.sin(ph[k + 3]));
      }
      return { x, y };
    }
  }
}

const slopeCache = new Map();
/** A path's peak speed in path units per loop (sampled once and cached; the wander's depends on its phases). */
export function pathPeakSlope(path, ph) {
  const key = path === 'wander' ? `wander:${ph.map((v) => v.toFixed(6)).join(',')}` : path;
  if (slopeCache.has(key)) return slopeCache.get(key);
  let peak = 0;
  const N = 1024;
  let prev = pathAt(path, 0, ph);
  for (let i = 1; i <= N; i++) {
    const p = pathAt(path, i / N, ph);
    peak = Math.max(peak, Math.hypot(p.x - prev.x, p.y - prev.y) * N);
    prev = p;
  }
  const out = peak * 1.01; // a sampled peak, with a sliver of margin for the samples' gaps
  if (slopeCache.size > 256) slopeCache.clear();
  slopeCache.set(key, out);
  return out;
}

/**
 * The follow delta for one mark at motion beat t (no fade, no deal blend: the caller composes those).
 * @param o { rec (a kc-behave/1 follow record), ph (wander phases), amp (role × type × deal), lead (true for the
 *            leader), lead01 (0..1 distance from the leader), unitPx, secPerBeat, law (motion-law table) }
 * @returns {{ dx: number, dy: number }}
 */
export function followDelta(t, o) {
  const f = o.rec.follow;
  const lag = o.lead ? 0 : FOLLOW_LAG[0] + (FOLLOW_LAG[1] - FOLLOW_LAG[0]) * Math.min(1, Math.max(0, o.lead01 || 0));
  const copy = o.lead ? 1 : 1 - (typeof f.homeSpring === 'number' ? f.homeSpring : 0.5);
  let reach = FOLLOW_REACH * o.unitPx * o.amp * copy;
  // the motion law's GARDEN class caps the peak speed (the leader's and every follower's: same path, scaled)
  if (o.law && o.law.speed && o.secPerBeat > 0 && reach > 0) {
    const pxPerSec = (reach * pathPeakSlope(f.leaderPath, o.ph)) / (FOLLOW_LOOP_BEATS * o.secPerBeat);
    const cap = o.law.speed.garden * 60;
    if (pxPerSec > cap) reach *= cap / pxPerSec;
  }
  const tl = t - lag;
  if (!(tl > 0)) return { dx: 0, dy: 0 }; // a follower starts once the leader has moved: from home, never a jump
  const p = pathAt(f.leaderPath, tl / FOLLOW_LOOP_BEATS, o.ph);
  return { dx: p.x * reach, dy: p.y * reach };
}
