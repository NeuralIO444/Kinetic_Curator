// gardenTap.mjs — GARDEN GD4 (#2840, spec docs/design/garden-spec.md G19, G20): the QUEEN auto-taps pools. Pure.
//
// One tap per accent (engine/accentClock.mjs), one style pool at a time in rotation. The tap lands on the pool's leader
// (the cast lead, else a supporting hero, else its first mark); the pool's amplitude swells, the swell ripples outward
// from the leader, and it settles over a few beats. Performer touch is not a source yet (G19).
//
// It keeps the garden's laws: the envelope starts and ends at 0 with no slope (no jump), and the swell only takes the
// headroom the motion law's GARDEN speed ceiling leaves (G3), counting the speed the swell itself adds.
import { createAccentClock, SAME_ACCENT_BEATS } from './accentClock.mjs';

/** The garden law that plays taps. A take stamped under an older law replays without them. */
export const TAP_GARDEN_LAW = 4; // landing order (2026-12-21): GD2 = 2, GD3 = 3, GD4 = 4
/** The swell at its peak: the pool's amplitude × (1 + SWELL), where the speed ceiling leaves room. */
export const SWELL = 0.6;
/** The envelope, in beats: the rise, then the settle. */
export const TAP_ATTACK_BEATS = 0.5;
export const TAP_SETTLE_BEATS = 2.5;
/** The ripple's travel time across the stage diagonal, in beats. */
export const RIPPLE_BEATS = 1;
/** The envelope's steepest slope, per beat (smoothstep's 1.5× over the shorter side). */
export const ENV_SLOPE = 1.5 / Math.min(TAP_ATTACK_BEATS, TAP_SETTLE_BEATS);
/** An accent older than this has left every mark. */
export const TAP_LIFE_BEATS = TAP_ATTACK_BEATS + TAP_SETTLE_BEATS + RIPPLE_BEATS;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** The tap envelope at `age` beats after the ripple reaches a mark: 0 → 1 → 0, flat at both ends and at the top. */
export function tapEnvelope(age) {
  if (!(age > 0)) return 0;
  return age < TAP_ATTACK_BEATS
    ? smooth(age / TAP_ATTACK_BEATS)
    : smooth(1 - (age - TAP_ATTACK_BEATS) / TAP_SETTLE_BEATS);
}

/**
 * The swell this oscillator may take. `headroom / share` is how far its amplitude can grow before the speed ceiling;
 * `q` turns the envelope's slope into the same units (the oscillator's period and peak slope against the music's beat).
 */
export function swellGain(headroom, share, q) {
  if (headroom === Infinity || !(share > 0)) return SWELL;
  return Math.min(SWELL, Math.max(0, headroom / share - 1) / (1 + Math.max(0, q) * ENV_SLOPE));
}

/**
 * The taps for one resolver: the accent clock, plus which pool each accent landed on and where its leader stood, held
 * for the accent's life so a change on stage never moves a tap that is already ringing.
 */
export function createGardenTapper() {
  const clock = createAccentClock();
  const landed = new Map(); // `${layerKey}|${n}` → { n, pool, x, y }
  let lastNow = null;

  return {
    /**
     * Tick once per resolve. `rec` is the frame clock's record (input.frameClock), `drive` is input.beatDrive.
     * Returns what applyGarden takes as `taps`, or null with no record.
     */
    frame(rec, drive) {
      if (!rec || !fin(rec.beatPos)) return null;
      const now = rec.beatPos;
      if (lastNow !== null && now < lastNow) landed.clear(); // a restart renumbers the accents: nothing carries over
      lastNow = now;
      const { accents, count } = clock.tick({ beats: now, drive });
      const live = accents.filter((a) => now - a.beat < TAP_LIFE_BEATS);
      const alive = new Set(live.map((a) => a.n));
      for (const [k, v] of landed) if (!alive.has(v.n) || v.n >= count) landed.delete(k);
      return {
        now,
        secPerBeat: rec.bpm > 0 ? 60 / rec.bpm : 0,
        accents: live,
        /**
         * Where accent `a` landed on one layer: the next pool in rotation and its leader's spot, or null when the layer
         * first sees the accent too late to ease into it. `pools` is [{ id, x, y }] in rotation order.
         */
        land(layerKey, a, pools) {
          const key = `${layerKey}|${a.n}`;
          if (!landed.has(key)) {
            if (!pools.length || now - a.beat > SAME_ACCENT_BEATS) return null;
            const p = pools[a.n % pools.length];
            landed.set(key, { n: a.n, pool: p.id, x: p.x, y: p.y });
          }
          return landed.get(key);
        },
      };
    },
    /** Plain data, or null for a tapper that never ticked. */
    snapshotState() {
      const c = clock.snapshotState();
      return c ? { clock: c, landed: [...landed].map(([k, v]) => [k, { ...v }]) } : null;
    },
    restoreState(snap) {
      clock.restoreState(snap ? snap.clock : null);
      lastNow = snap && snap.clock ? snap.clock.beats : null;
      landed.clear();
      for (const [k, v] of (snap && snap.landed) || []) landed.set(k, { ...v });
    },
  };
}
