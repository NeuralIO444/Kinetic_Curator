// cultureBeastTrail.mjs — CULTURE Phase 5 remainder (#2473): the Strandbeest's trail in the dish —
// the epic's S5 line (trails and family signature curves) as a citizen's life, split out of epic
// 1863 by Matt's ruling (2026-11-24) after Phase 5C (PR 2472) landed everything else.
//
// THE STAGE BEAST'S TRACE AND THIS ONE ARE ONE MECHANISM, TWO FRAMES. The roaming stage beast
// already signs its path (engine/beastTrace.js, #1868 S5b): each crank turn the stance foot sets
// down one signature ovoid where the beast stands, and the mark fades as the animal walks on. The
// teamLab slice "trails that draw" (2720) is the same law's stage-side kin — the pointer on #2473
// (2026-12-09) says the trail systems should be one mechanism, not two, and they are: the same
// signature (engine/beastTrails.js footSignature — the foot's closed curve over one crank turn,
// a pure function of the linkage genes, so a family — same genes — shares the identical curve),
// the same stamp law (one stamp per completed crank turn, at the stance foot, ink fading), the
// same tuning numbers (count, fade, ramp, alpha read off BEAST_TRACE). What differs is the frame:
// the stage trace is a pure function of t in a tile; the dish's beast is a citizen in a stepped
// world, so its trail is WORLD STATE — stamps set down as the banks' cranks complete turns,
// aged on the citizen's own clock, bounded, and folded into the citizens hash (deterministic and
// hashed, the issue's words). Nothing here draws: the dish has no render path yet, and the trail
// is the data a renderer would draw, read through cultureBeastTrailStamps and the citizens'
// layout (the debug SVG draws it for QA's eyes). Life is never drawn and this is not Life — it
// is a citizen's own writing, like its bones.
//
// WHOSE TURN, WHOSE FOOT. A dish beast has two cranks (the banks, cultureBeast.mjs): each bank
// stamps for its own completed turns, at its own stance foot — the mean of that bank's planted
// feet at the new phase; with no foot of the bank planted, the mean of its living feet (the turn
// still completes and the foot still comes down somewhere); with no living foot, no stamp, though
// the turn is still counted, so a beast that regrows a leg never bursts a backlog of stamps.
// A beast whose desire dies never turns a crank, and a crank that never turns leaves no trail:
// standing beasts sign nothing.
import { cultureBeastFrame, cultureBeastFeet } from './cultureBeast.mjs';
import { footSignature } from './beastTrails.js';
import { BEAST_TRACE } from './beastTrace.js';

/** Stamps alive at once per beast — BEAST_TRACE's count, the stage trace's own bound. */
export const CULTURE_BEAST_TRAIL_MAX = BEAST_TRACE.count;
/** A stamp's ink falls by 1/e every this many citizen steps (480 steps = 8 s at the citizens' 60 steps a second — BEAST_TRACE's fade, in the dish's clock). */
export const CULTURE_BEAST_TRAIL_FADE_STEPS = Math.round(BEAST_TRACE.fade * 60);
/** A stamp takes this many citizen steps to ink in, so a new one never pops (24 steps = 0.4 s — BEAST_TRACE's ramp). */
export const CULTURE_BEAST_TRAIL_RAMP_STEPS = Math.round(BEAST_TRACE.ramp * 60);
/** A fresh stamp's ink, against the beast's own — BEAST_TRACE's alpha. */
export const CULTURE_BEAST_TRAIL_ALPHA = BEAST_TRACE.alpha;
/** A stamp is gone once its ink falls under this — beastTrace's own cutoff for a living mark. */
export const CULTURE_BEAST_TRAIL_MIN_INK = 0.004;

/**
 * A beast's trail at birth: no stamps, and each bank's turn counter standing at the crank's
 * birth turn (the banks are born at DAVIS's birth phase, cultureCitizens enrols them at
 * phase0) — only turns completed in life stamp.
 */
export function createCultureBeastTrail(phase0) {
  const turn = Math.floor(phase0);
  return { turnA: turn, turnB: turn, stamps: [] };
}

/** A stamp's ink at citizen age `age`: 0 before it is set, ramping in, then the 1/e fade. Pure. */
export function cultureBeastTrailInk(stamp, age) {
  const a = age - stamp.age;
  if (!(a > 0)) return 0;
  return (
    CULTURE_BEAST_TRAIL_ALPHA *
    Math.exp(-a / CULTURE_BEAST_TRAIL_FADE_STEPS) *
    Math.min(1, a / CULTURE_BEAST_TRAIL_RAMP_STEPS)
  );
}

/** The citizen-step age past which a stamp's ink is under the cutoff and the stamp is gone. */
export const CULTURE_BEAST_TRAIL_LIFE_STEPS = Math.ceil(
  CULTURE_BEAST_TRAIL_FADE_STEPS * Math.log(CULTURE_BEAST_TRAIL_ALPHA / CULTURE_BEAST_TRAIL_MIN_INK),
);

const _f64 = new DataView(new ArrayBuffer(8));

/**
 * A family's identity: an FNV-1a hash of the signature curve itself (the foot's closed sweep,
 * bit-exact) — same linkage genes, same curve, same hash; a stillbirth (no curve) hashes 0.
 * Two gene sets that draw the same curve are the same family by this hash, which is the
 * issue's law: the curve is what is shared.
 */
export function cultureBeastSignatureHash(measures) {
  const curve = footSignature(measures);
  if (!curve) return 0;
  let h = 0x811c9dc5;
  const mix = (byte) => {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  const mixFloat = (v) => {
    _f64.setFloat64(0, v);
    for (let i = 0; i < 8; i++) mix(_f64.getUint8(i));
  };
  mix(curve.length);
  for (const p of curve) {
    mixFloat(p.x);
    mixFloat(p.y);
  }
  return h >>> 0;
}

/**
 * One citizen step of the trail (the citizens' cadence, right after the beast's muscle has
 * advanced the cranks): each bank sets down one stamp per crank turn it completed since the
 * last step, at its stance foot; stamps older than the ink's life are dropped, and the trail
 * never holds more than CULTURE_BEAST_TRAIL_MAX (the oldest go first). Mutates only c.trail.
 * A citizen without a linkage — or without a trail — is refused loudly: enrol is the only
 * door and it births the trail with the crank.
 */
export function stepCultureBeastTrail(bodies, c) {
  if (!c.linkage || !c.trail) throw new Error('cultureBeastTrail: only a strandbeest citizen carries a trail');
  const trail = c.trail;
  // expiry first, so a long step never carries dead ink into the cap
  if (trail.stamps.length) {
    const floor = c.age - CULTURE_BEAST_TRAIL_LIFE_STEPS;
    trail.stamps = trail.stamps.filter((s) => s.age > floor);
  }
  const whole = [Math.floor(c.pA), Math.floor(c.pB)];
  if (whole[0] <= trail.turnA && whole[1] <= trail.turnB) return;
  const feet = cultureBeastFeet(bodies, c);
  const fr = cultureBeastFrame(c.body);
  for (let bank = 0; bank < 2; bank++) {
    const key = bank === 0 ? 'turnA' : 'turnB';
    while (trail[key] < whole[bank]) {
      trail[key] += 1;
      const mine = feet.filter((f) => f.alive && fr.legs[f.leg].bank === bank);
      if (!mine.length) continue;
      const planted = mine.filter((f) => f.planted);
      const set = planted.length ? planted : mine;
      let x = 0;
      let y = 0;
      for (const f of set) {
        x += f.x;
        y += f.y;
      }
      trail.stamps.push({ x: x / set.length, y: y / set.length, heading: c.heading, bank, age: c.age });
    }
  }
  if (trail.stamps.length > CULTURE_BEAST_TRAIL_MAX)
    trail.stamps.splice(0, trail.stamps.length - CULTURE_BEAST_TRAIL_MAX);
}

/**
 * THE READ — the trail as a renderer would draw it: the living stamps, oldest first, each
 * { x, y, heading, bank, ink, curve } — the stamp's place and axis, its ink at the citizen's
 * current age, and the family's signature curve laid in dish space over the stamp: the solver's
 * +x along the stamp's heading, its DOWN outward on the bank's own side (cultureBeast's lay,
 * bank A left, bank B right), scaled by the frame's pixel scale, the curve's own bounding-box
 * centre on the stamp point (beastTrace draws its ovoid centred the same way). A stillbirth's
 * beast (no signature) leaves stamps with an empty curve. Pure read.
 */
export function cultureBeastTrailStamps(bodies, c) {
  if (!c.linkage || !c.trail) throw new Error('cultureBeastTrail: only a strandbeest citizen carries a trail');
  const sig = footSignature(c.linkage.measures);
  const fr = cultureBeastFrame(c.body);
  return c.trail.stamps.map((s) => {
    let curve = [];
    if (sig) {
      const ux = Math.cos(s.heading);
      const uy = Math.sin(s.heading);
      const side = s.bank === 0 ? 1 : -1;
      const ox = -uy * side;
      const oy = ux * side;
      const raw = sig.map((p) => ({ x: ux * p.x * fr.px - ox * p.y * fr.px, y: uy * p.x * fr.px - oy * p.y * fr.px }));
      let cx = 0;
      let cy = 0;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const p of raw) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      cx = (x0 + x1) / 2;
      cy = (y0 + y1) / 2;
      curve = raw.map((p) => ({ x: s.x + p.x - cx, y: s.y + p.y - cy }));
    }
    return { x: s.x, y: s.y, heading: s.heading, bank: s.bank, ink: cultureBeastTrailInk(s, c.age), curve };
  });
}
