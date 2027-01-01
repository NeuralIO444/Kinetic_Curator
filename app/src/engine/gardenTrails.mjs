// gardenTrails.mjs — GARDEN GD6 (#2842, spec docs/design/garden-spec.md G6, G18, G21): trails and motion bloom. Pure.
//
// "Davis marks, teamLab light" (G21): a mark stays a crisp flat vector shape; a MOVING garden mark gains a slow-fading
// `kc-trail/1` line (engine/trail.mjs, through the TL4.2 stage, engine/trailStage.mjs) and a bloom tag. A still mark is
// left exactly as it was: the same object.
//
//   - MOVING is read off the garden's own pose, which is analytic in motion beats: the mark is re-posed a few times over
//     the last beat (moveStage, same options) and the fastest quarter-beat chord is its speed. The one-beat hold keeps
//     a sine from blinking out at every turnaround. No frame dt, no clock, no random: any frame rate, same answer.
//   - TRAILS sit in the FLOOR band (WEAVE W4): each line carries `band: 'floor'`, and the renderer's line pass already
//     draws a layer's lines under its marks. The TRAILS dial is separate and untouched; where both hold a line for one
//     mark, the dial's wins.
//   - BLOOM is a per-item weight, `gardenBloom` in (0, 1]. The contract carries it as the instance's `glow` key and the
//     renderer's per-mark glow pass draws it (gl/glowPass.mjs).
//   - SHED (G18, GD8): `bloom: false` and `trails: false` are the two rungs; `gardenShedReport` names what is off.
//   - REPLAY: the trails only run under the garden law the wiring names (`law`, TRAILS_GARDEN_LAW). No law named, or a
//     frame under an older one, is GD2 byte for byte. This file does not bump GARDEN_LAW_VERSION.
import { moveStage } from './choreo/stage.mjs';
import { createTrailStage } from './trailStage.mjs';
import { BREEZE_GARDEN_LAW } from './garden.js';

/** PROVISIONAL taste values (Choices for Matt). A mark is moving above ANY of these. */
export const GARDEN_MOVING = Object.freeze({
  pxPerSec: 6, // translation: this one also earns a trail
  degPerSec: 4, // turn
  scalePerSec: 0.02, // size change, as a share of the mark per second
});
/** In the breeze (garden law 12) every mark drifts, so only one the water or a gust carries off counts as moving. */
export const BREEZE_MOVING = Object.freeze({ pxPerSec: 30, degPerSec: 16, scalePerSec: 0.02 });
/** The speed window: `SAMPLES` chords of `STEP` beats back from now (one beat in all). */
export const SPEED_STEP_BEATS = 0.25;
export const SPEED_SAMPLES = 4;
/** The garden's line: two bars, a gentler dissolve than the TRAILS default, finer samples (garden moves are small). */
export const GARDEN_TRAIL_PARAMS = Object.freeze({ lingerBeats: 8, dissolveK: 2.5, spacing: 6 });

const PART_KEY = /:(halo|rig):/; // as trailStage: a creature's parts are not citizens
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d) => (fin(v) ? v : d);
const smooth = (x) => {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

/** Is the GD6 behaviour on for a frame under `gardenLaw`, when it was introduced at law `law`? */
export const gardenTrailsOn = (gardenLaw, law) => Number.isInteger(law) && law >= 1 && gardenLaw >= law;

/**
 * Each item's garden speed over the last beat: [{ px (px/s), deg (deg/s), scale (share/s) }], index-aligned with `placed`.
 * @param placed  the layer's items BEFORE the garden
 * @param moved   moveStage(placed, o): the same frame, after it
 * @param o       moveStage's options
 */
export function gardenSpeeds(placed, moved, o) {
  const out = moved.map(() => ({ px: 0, deg: 0, scale: 0 }));
  const sec = SPEED_STEP_BEATS * (o.secPerBeat > 0 ? o.secPerBeat : 0.5);
  // Strip CHOREO per-mark beatLift when measuring breeze speeds so beat pulses never saturate gardenBloom/gardenTrail.
  const trailOpts = o.choreo?.beatLift ? { ...o, choreo: { ...o.choreo, beatLift: 0 } } : o;
  let later = o.choreo?.beatLift ? moveStage(placed, trailOpts) : moved;
  for (let k = 1; k <= SPEED_SAMPLES; k++) {
    const earlier = moveStage(placed, { ...trailOpts, t: o.t - k * SPEED_STEP_BEATS });
    if (earlier !== later) {
      for (let i = 0; i < out.length; i++) {
        const a = earlier[i];
        const b = later[i];
        if (a === b) continue;
        const s = out[i];
        s.px = Math.max(s.px, Math.hypot(b.x - a.x, b.y - a.y) / sec || 0);
        s.deg = Math.max(s.deg, Math.abs(num(b.rotation, 0) - num(a.rotation, 0)) / sec);
        const size = Math.abs(num(placed[i].scale, 1)) || 1;
        s.scale = Math.max(s.scale, Math.abs(num(b.scale, 1) - num(a.scale, 1)) / size / sec);
      }
    }
    later = earlier;
  }
  return out;
}

/** The bloom weight of one speed: 0 at or under the threshold, 1 from twice it. */
export function bloomWeight(speed, moving = GARDEN_MOVING) {
  const over = Math.max(speed.px / moving.pxPerSec, speed.deg / moving.degPerSec, speed.scale / moving.scalePerSec);
  return smooth(over - 1);
}

/**
 * Tag the moving marks of one layer: `gardenTrail: true` (translating) and `gardenBloom: 0..1`. Still marks keep their
 * object; with nothing to tag, or outside the law, `moved` itself comes back (GD2).
 * @param placed, moved  as gardenSpeeds
 * @param o  moveStage's options plus { trailsLaw, bloom = true, trails = true }
 */
export function tagGardenMotion(placed, moved, o) {
  if (!o || !gardenTrailsOn(o.gardenLaw, o.trailsLaw) || moved === placed) return moved;
  const bloom = o.bloom !== false;
  const trails = o.trails !== false;
  if (!bloom && !trails) return moved;
  const breezy = (o.gardenLaw | 0) >= BREEZE_GARDEN_LAW;
  if (breezy && !o.couplings) return moved; // the wind alone never draws a line
  const moving = breezy ? BREEZE_MOVING : GARDEN_MOVING;
  const speeds = gardenSpeeds(placed, moved, o);
  let tagged = false;
  const out = moved.map((it, i) => {
    if (it === placed[i]) return it; // not a pool member, or at rest
    const w = bloom ? bloomWeight(speeds[i], moving) : 0;
    const line = trails && speeds[i].px > moving.pxPerSec;
    if (!(w > 0) && !line) return it;
    tagged = true;
    return { ...it, ...(line ? { gardenTrail: true } : {}), ...(w > 0 ? { gardenBloom: w } : {}) };
  });
  return tagged ? out : moved;
}

/** What GD6 is shedding, for the governor's report (G18: bloom goes first, then trails). Never silent. */
export function gardenShedReport({ bloom = true, trails = true } = {}) {
  return [...(bloom === false ? ['garden-bloom'] : []), ...(trails === false ? ['garden-trails'] : [])];
}

/**
 * The resolver's garden-trail stage: the TL4.2 stage, fed only the garden's moving marks, on motion beats.
 * @param law  the garden law that introduced GD6 (TRAILS_GARDEN_LAW); absent = never on
 */
export function createGardenTrailStage({ law, params = GARDEN_TRAIL_PARAMS } = {}) {
  const stage = createTrailStage({ params });
  let on = false;
  return {
    get size() {
      return stage.size;
    },
    /** Once per frame, before `apply`. `t` = motionBeats. Off (law, shed, no v1 clock) empties the record. */
    begin({ t, gardenLaw, trails = true } = {}) {
      on = trails !== false && fin(t) && gardenTrailsOn(gardenLaw, law);
      // the beat is the stage's clock: loopMs = beats, one "ms" to the beat. A rewind empties it.
      if (on) stage.begin({ loopMs: t, beatMs: 1, amount: 1 });
      else stage.reset();
    },
    /** After the layer loop: fold each layer's finished items and add its lines to the entry's `trails`, floor band. */
    apply(entries) {
      if (!on) return;
      const layers = entries.filter((e) => e && !e.isFx && !e.isPattern && Array.isArray(e.items));
      for (const e of layers) {
        const count = new Map();
        for (const it of e.items) if (it && typeof it.key === 'string') count.set(it.key, (count.get(it.key) || 0) + 1);
        stage.observe(
          e.id,
          e.items.filter(
            (it) =>
              it &&
              count.get(it.key) === 1 && // a shared key is not an identity (a construct's pieces)
              !PART_KEY.test(it.key) &&
              (it.gardenTrail === true || stage.record.has(`${e.id}|${it.key}`)),
          ),
        );
      }
      stage.end();
      for (const e of layers) {
        const have = new Set((e.trails || []).map((l) => l.key));
        const lines = stage.lines(e.id).filter((l) => !have.has(l.key));
        if (lines.length) e.trails = [...(e.trails || []), ...lines.map((l) => ({ ...l, band: 'floor' }))];
      }
    },
    reset() {
      on = false;
      stage.reset();
    },
    snapshotState: () => stage.snapshotState(),
    restoreState: (s) => stage.restoreState(s),
  };
}
