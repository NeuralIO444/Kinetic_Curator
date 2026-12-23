// gardenOscillate.mjs — GARDEN GD1 (#2837, spec docs/design/garden-spec.md §2–3): oscillators on stage. Pure.
//
// Each Canon style's pool runs its Canon oscillator (data/canon/garden.js), dealt by DAVIS on phrase boundaries; the
// whole wearer moves (G25: a construct's gait animates its parts inside the move). Matt's rulings (2026-12-21):
//   - the mark's STYLE pool deals; its CAST ROLE scales the amplitude (lead 1, supporting 0.75, ground 0.5);
//   - the deal: every 16-beat phrase a seeded note value (½×, 1×, 2× the Canon period, never under a beat) and a
//     seeded amplitude (0.6–1.0); the record itself stays Canon;
//   - type (poem) marks move gently: half amplitude (2026-12-21);
//   - GD1 is oscillators only. The amplitude multipliers stack in the spec's order (§3): lifecycle → season → LOIS
//     damp → QUEEN tap swell → governor relax. GD4 (engine/gardenTap.mjs) adds the swell; the rest, and the couplings
//     (centre waves, vortex carry), land in GD5 / GD7.
//
// Laws it keeps:
//   - SLOW IN TIME (G3): periods ≥ 1 beat; and the motion law's GARDEN class caps the speed (speed.garden,
//     turn.gardenDegPerSec): the amplitude drops until the peak speed fits.
//   - ROUNDED EDGES (G13): square and saw edges ease over ≥ the record's edgeBeats (≥ ⅛ beat). No one-frame jump.
//   - NO JUMP AT A DEAL: the new phrase's deal crossfades in over its first beat from the last phrase's.
//   - ANCHOR LAW: the oscillation fades in over the first bar from motion time 0, so the first frame is the placed
//     picture (every node, any phase) — a still is byte-identical to no garden.
//   - DETERMINISM: every draw on the registered `garden` channel (engine/garden.js gardenDraw). No clock, no random.
// Time is the frame clock's motionBeats (clock law v1, BC2): the beat is master (C1).
import {
  gardenDraw,
  castRoleOf,
  PHRASE_BEATS,
  MIN_PERIOD_BEATS,
  STACK_GARDEN_LAW,
  BREEZE_GARDEN_LAW,
} from './garden.js';
import { followDelta, wanderPhases } from './gardenFollow.mjs'; // GARDEN GD2 (#2838)
import { applyMorph } from './gardenMorph.mjs'; // GARDEN GD3 (#2839)
import { stackDeal, stackFor, stackSlope, stackWave } from './gardenStack.mjs'; // #2980: one wave shapes another
import { gardenBreezePose, meanSize, tapGust, weightOf, windOf } from './gardenBreeze.mjs'; // law 12: one gentle wind
import { canonBehavesFor, CANON_STACKS, CANON_BREEZE } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { tapEnvelope, swellGain, RIPPLE_BEATS } from './gardenTap.mjs';
import { POSE_IDENTITY, composePose, registerMotionSource } from './motionCore/index.js';
import { registerCostTier } from '../gl/costTiers.mjs';

/** The role amplitude (Matt, 2026-12-21). */
export const ROLE_AMP = Object.freeze({ lead: 1, supporting: 0.75, ground: 0.5 });
/** Type (poem) marks move at this share of their pool's amplitude (Matt, 2026-12-21). */
export const TYPE_AMP = 0.5;
/** DAVIS's note values: multiples of the Canon period (Matt, 2026-12-21). */
export const DEAL_NOTES = Object.freeze([0.5, 1, 2]);
/** DAVIS's amplitude range (Matt, 2026-12-21). */
export const DEAL_AMP = Object.freeze([0.6, 1.0]);
/** The fade-in from motion time 0 (the anchor law), in beats: one bar. */
export const FADE_IN_BEATS = 4;
/** The deal crossfade at a phrase boundary, in beats. */
export const DEAL_BLEND_BEATS = 1;

const TAU = Math.PI * 2;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const fract = (x) => x - Math.floor(x);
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

/**
 * The wave at phase u (cycles), in [-1, 1], 0 at u = 0 for every wave. `edge` is the eased edge as a share of the
 * cycle (square and saw only; sine and triangle have no jump to ease).
 */
export function waveAt(wave, u, edge = 0.05) {
  const p = fract(u);
  const e = Math.min(0.25, Math.max(1e-6, edge));
  switch (wave) {
    case 'triangle':
      return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
    case 'square': {
      // +1 on the first half, −1 on the second, each switch eased over e (centred on 0 and ½): 0 at u = 0
      const up = (x) => smooth((x + e / 2) / e) * 2 - 1;
      if (p < 0.25) return up(p);
      if (p < 0.75) return -up(p - 0.5);
      return up(p - 1);
    }
    case 'saw': {
      // a ramp −1 → +1 shifted so u = 0 is 0; its drop (at u = ½) eases over e
      const q = fract(p + 0.5); // 0.5 at u = 0
      const ramp = q * 2 - 1;
      if (q <= 1 - e) return ramp;
      const top = 1 - 2 * e; // the ramp's value where the edge starts: ease from it down to −1, continuous both ends
      return top - smooth((q - (1 - e)) / e) * (top + 1);
    }
    default:
      return Math.sin(p * TAU);
  }
}

/**
 * A wave's peak slope, |dw/du| per cycle: what the speed cap must hold (the steep part of a wave, not its average).
 * An eased edge over e of the cycle moves its full swing at smoothstep's 1.5× peak.
 */
export function waveSlope(wave, edge = 0.05) {
  const e = Math.min(0.25, Math.max(1e-6, edge));
  switch (wave) {
    case 'triangle':
      return 4;
    case 'square':
      return (1.5 * 2) / e;
    case 'saw':
      return Math.max(2, (1.5 * (2 - 2 * e)) / e);
    default:
      return TAU;
  }
}

/** DAVIS's deal for one style pool in one phrase: a seeded note value and amplitude. Pure. */
export function dealFor(seed, poolId, phrase, rec) {
  if (!rec || !(phrase >= 0)) return null;
  const base = (seed >>> 0) ^ hashStr(poolId);
  const note =
    DEAL_NOTES[Math.min(DEAL_NOTES.length - 1, Math.floor(gardenDraw(base, phrase * 2) * DEAL_NOTES.length))];
  const amp = DEAL_AMP[0] + (DEAL_AMP[1] - DEAL_AMP[0]) * gardenDraw(base, phrase * 2 + 1);
  return { periodBeats: Math.max(MIN_PERIOD_BEATS, rec.periodBeats * note), amp };
}

/**
 * The speed-capped amplitude scale for one deal: the oscillator's peak speed (A × the wave's peak slope per cycle, in
 * px/s and deg/s at the frame's beat length) stays under the motion law's ceilings. 1 when it already fits.
 */
export function speedScale(rec, periodBeats, unitPx, secPerBeat, law) {
  return Math.min(1, speedHeadroom(rec, periodBeats, unitPx, secPerBeat, law));
}

/** How far the record's full amplitude could grow before its peak speed meets the ceiling (under 1: it is over). */
export function speedHeadroom(rec, periodBeats, unitPx, secPerBeat, law, stack = null) {
  if (!law || !law.speed || !(secPerBeat > 0)) return Infinity;
  const slope = stackSlope(waveSlope(rec.wave, rec.edgeBeats / periodBeats), periodBeats, stack);
  const perSec = slope / (periodBeats * secPerBeat);
  // GARDEN's own class in the motion law (Matt, 2026-12-21): px per 60 fps frame → px/s, and its own turn ceiling
  const capPx = law.speed.garden * 60;
  const capDeg = law.turn.gardenDegPerSec;
  const t = rec.targets || {};
  let s = Infinity;
  const px = Math.max(Math.abs(t.x || 0), Math.abs(t.y || 0)) * unitPx * perSec;
  if (px > 0) s = Math.min(s, capPx / px);
  const deg = Math.abs(t.rot || 0) * perSec;
  if (deg > 0) s = Math.min(s, capDeg / deg);
  return s;
}

/** One deal's pose for one mark at motion beat t (phase spread already in `phaseBeats`). */
function dealPose(rec, deal, t, phaseBeats, amp, unitPx, stack) {
  const u = (t - phaseBeats) / deal.periodBeats;
  const w = stackWave(waveAt(rec.wave, u, rec.edgeBeats / deal.periodBeats), t - phaseBeats, stack);
  const a = amp * deal.amp;
  const tg = rec.targets;
  return {
    dx: (tg.x || 0) * unitPx * a * w,
    dy: (tg.y || 0) * unitPx * a * w,
    dRot: (tg.rot || 0) * a * w,
    sx: 1 + (tg.scale || 0) * a * w,
    sy: 1 + (tg.scale || 0) * a * w,
    dAlpha: -(tg.alpha || 0) * a * Math.abs(w), // alpha only ever dims (never past the placed opacity)
  };
}
const lerpPose = (p, q, k) => ({
  dx: p.dx + (q.dx - p.dx) * k,
  dy: p.dy + (q.dy - p.dy) * k,
  dRot: p.dRot + (q.dRot - p.dRot) * k,
  sx: p.sx + (q.sx - p.sx) * k,
  sy: p.sy + (q.sy - p.sy) * k,
  dAlpha: p.dAlpha + (q.dAlpha - p.dAlpha) * k,
});

/**
 * One deal's oscillator amplitude for a mark: role / type amp under the speed cap, then the QUEEN's tap swell (GD4),
 * which takes only the speed headroom left. The spec's order (§3): lifecycle → season → LOIS damp (GD5 / GD7, before
 * the swell) → QUEEN swell → governor relax (GD8, after).
 */
function oscillatorAmp(rec, deal, o, own, stack) {
  const head = speedHeadroom(rec, deal.periodBeats, o.unitPx, o.secPerBeat, o.law, stack);
  let amp = own * Math.min(1, head);
  if (o.swell > 0) {
    const slope = stackSlope(waveSlope(rec.wave, rec.edgeBeats / deal.periodBeats), deal.periodBeats, stack);
    const sb = o.swellSecPerBeat > 0 ? o.swellSecPerBeat : o.secPerBeat;
    const q = sb > 0 ? (deal.periodBeats * o.secPerBeat) / (slope * sb) : 0;
    amp *= 1 + swellGain(head, amp * deal.amp, q) * o.swell;
  }
  return amp;
}

/**
 * The oscillator pose for one mark at motion beat t: its pool's dealt Canon oscillator, the role / type amplitude, the
 * centre-distance (or index) phase spread, the deal crossfade over a phrase's first beat, the fade-in from 0 and the
 * motion-law speed cap. POSE_IDENTITY at t ≤ 0.
 * @param o { rec, poolId, seed, amp, spread01, unitPx, secPerBeat, law, swell?, swellSecPerBeat? }
 *   swell           the QUEEN's tap envelope at this mark, 0..1 (absent or 0 = no tap)
 *   swellSecPerBeat the beat the envelope counts (the music's, whatever the motion rate step)
 *   stack           #2980: what the style's wave may wear, { swell, peak } or { flat, slow } (data/canon/garden.js); absent = plain
 *   shape           GD7: (phrase) → { amp, families } — the phrase's season × LOIS damp factor (0 stands it down)
 *                   and the families it may run (engine/gardenJudge.mjs). Absent = no judge.
 */
export function gardenOscillatePose(t, o) {
  if (!(t > 0) || !o || !o.rec || !o.rec.targets) return POSE_IDENTITY;
  const { rec } = o;
  const phrase = Math.floor(t / PHRASE_BEATS);
  // GD5: a passed centre wave adds its arrival time to the pool's spread (engine/gardenCouplings.mjs)
  const phaseBeats = (o.spread01 || 0) * (rec.spread ? rec.spread.beats : 0) + (o.shiftBeats || 0);
  const poseOf = (ph) => {
    const stack = stackOf(o, ph);
    const deal = stackDeal(dealFor(o.seed, o.poolId, ph, rec), stack);
    return dealPose(rec, deal, t, phaseBeats, oscillatorAmp(rec, deal, o, shapedAmp(o, ph), stack), o.unitPx, stack);
  };
  let pose = poseOf(phrase);
  const into = t - phrase * PHRASE_BEATS;
  if (phrase > 0 && into < DEAL_BLEND_BEATS) pose = lerpPose(poseOf(phrase - 1), pose, smooth(into / DEAL_BLEND_BEATS));
  const fade = smooth(t / FADE_IN_BEATS);
  return fade >= 1 ? pose : lerpPose(POSE_IDENTITY, pose, fade);
}

/** What the pool's oscillator wears in one phrase (#2980), or null. */
const stackOf = (o, ph) => (o.stack ? stackFor((o.seed >>> 0) ^ hashStr(o.poolId), ph, o.stack) : null);
/** The stack a style may wear under a garden law, or null (#2980). */
const styleStack = (style, gardenLaw) =>
  (gardenLaw | 0) >= STACK_GARDEN_LAW && CANON_STACKS[style] ? CANON_STACKS[style] : null;
/** The stack the stage shows on a style's pool in one phrase, for a reader of the motion (the judge). */
export const stackShown = ({ seed, poolId, style, gardenLaw }, ph) =>
  stackOf({ seed, poolId, stack: styleStack(style, gardenLaw) }, ph);

/** A mark's amplitude in one phrase: its own, times the phrase shape's factor (GD7; no shape = its own). */
function shapedAmp(o, ph) {
  return o.shape ? o.amp * o.shape(ph).amp : o.amp;
}

// ── GD2 (#2838): the family deal — garden law 2 adds follow ─────────────────────────────────────────────────────
/** The families DAVIS deals from, per garden law (law 1: oscillators only; law 2: + follow; GD3 adds morph at law 3). */
export const LAW_FAMILIES = Object.freeze({
  1: Object.freeze(['oscillate']),
  2: Object.freeze(['oscillate', 'follow']),
});
/** The family a style pool runs in one phrase: seeded, per pool and phrase; law 1 is always the oscillator. */
export function familyFor(seed, poolId, phrase, gardenLaw = 1) {
  const fams = LAW_FAMILIES[Math.min(2, Math.max(1, gardenLaw | 0))] || LAW_FAMILIES[1];
  if (fams.length === 1) return fams[0];
  const base = ((seed >>> 0) ^ hashStr(poolId) ^ 0x2838) >>> 0;
  return fams[Math.min(fams.length - 1, Math.floor(gardenDraw(base, phrase) * fams.length))];
}

/**
 * One mark's garden pose at motion beat t under a garden law ≥ 2: each phrase runs the family DAVIS dealt its pool
 * (oscillate or follow), the new phrase crossfading in over its first beat (a family change never jumps), the whole
 * fading in from 0 over the first bar. Under law 1 this is exactly gardenOscillatePose.
 * @param o  gardenOscillatePose's options plus { gardenLaw, followRec, ph, lead, lead01 }
 */
export function gardenMarkPose(t, o) {
  if (!o || !((o.gardenLaw | 0) >= 2) || !o.followRec) return gardenOscillatePose(t, o);
  if (!(t > 0) || !o.rec || !o.rec.targets) return POSE_IDENTITY;
  const { rec } = o;
  // GD5: a passed centre wave adds its arrival time to the pool's spread, as in gardenOscillatePose
  const phaseBeats = (o.spread01 || 0) * (rec.spread ? rec.spread.beats : 0) + (o.shiftBeats || 0);
  const poseOf = (ph) => {
    let fam = familyFor(o.seed, o.poolId, ph, o.gardenLaw);
    if (o.shape && !o.shape(ph).families.includes(fam)) fam = 'oscillate'; // GD7: the season's palette (G22)
    const amp = shapedAmp(o, ph);
    const plain = dealFor(o.seed, o.poolId, ph, rec);
    if (fam === 'follow') {
      const d = followDelta(t, {
        rec: o.followRec,
        ph: o.ph,
        amp: amp * plain.amp,
        lead: !!o.lead,
        lead01: o.lead01,
        unitPx: o.unitPx,
        secPerBeat: o.secPerBeat,
        law: o.law,
      });
      return { ...POSE_IDENTITY, dx: d.dx, dy: d.dy };
    }
    const stack = stackOf(o, ph);
    const deal = stackDeal(plain, stack);
    return dealPose(rec, deal, t, phaseBeats, oscillatorAmp(rec, deal, o, amp, stack), o.unitPx, stack);
  };
  const phrase = Math.floor(t / PHRASE_BEATS);
  let pose = poseOf(phrase);
  const into = t - phrase * PHRASE_BEATS;
  if (phrase > 0 && into < DEAL_BLEND_BEATS) pose = lerpPose(poseOf(phrase - 1), pose, smooth(into / DEAL_BLEND_BEATS));
  const fade = smooth(t / FADE_IN_BEATS);
  return fade >= 1 ? pose : lerpPose(POSE_IDENTITY, pose, fade);
}

// ── the stage: pools → poses → items ────────────────────────────────────────────────────────────────────────────
/** A mark is type when it is a poem mark (the field's keys) or carries the type band. */
export const isTypeMark = (it) =>
  !!it && ((typeof it.key === 'string' && it.key.startsWith('field-')) || it.band === 'type');

/** A mark's own amplitude: its cast role's, and half of that for type. */
export const markAmp = (it) => (ROLE_AMP[castRoleOf(it)] ?? ROLE_AMP.ground) * (isTypeMark(it) ? TYPE_AMP : 1);

/** Each style pool's leader: its cast lead, else its first mark by key. */
export function poolLeaders(items, styleOf) {
  const leaders = new Map();
  items.forEach((it) => {
    if (!it || !fin(it.x) || !fin(it.y)) return;
    const style = typeof styleOf === 'function' ? styleOf(it) : null;
    if (!CANON_STYLE_IDS.includes(style)) return;
    const cur = leaders.get(style);
    const better =
      !cur ||
      (it.castLead === true && cur.castLead !== true) ||
      (it.castLead === cur.castLead && String(it.key ?? '') < String(cur.key ?? ''));
    if (better) leaders.set(style, it);
  });
  return leaders;
}

/**
 * Apply the garden to a frame's items (the whole wearer: x, y, rotation, scale, alpha), or return the SAME array when
 * nothing moves (garden off, t ≤ 0, no item in a Canon style pool). Pure: copies only the items it moves.
 * @param items  the layer's placed items (before constructs expand into pieces: G25)
 * @param o      { t (motionBeats), seed, W, H, styleOf(item) → Canon style id | null, secPerBeat, law (motion-law table),
 *                 gardenLaw (1 = oscillators, GD1; 2 = + follow, GD2; 3 = + layout morphs, GD3; absent = 1).
 *                 From law 12 the stage is CHOREO's (choreo/stage.mjs), and never comes here,
 *                 taps? (createGardenTapper().frame(): the QUEEN's taps; absent = none), layerKey?,
 *                 couplings? (GD5: gardenCouplingFrame's result: centre waves, lifecycle; absent / null = no couplings),
 *                 judge? (GD7: createGardenJudge().frame().layer(); absent / null = no judge) }
 */
export function applyGarden(items, o) {
  if (!Array.isArray(items) || !items.length || !o || !(o.t > 0)) return items;
  const W = fin(o.W) && o.W > 0 ? o.W : 0;
  const H = fin(o.H) && o.H > 0 ? o.H : 0;
  if (!W || !H) return items;
  const unitPx = Math.min(W, H);
  const cx = W / 2;
  const cy = H / 2;
  const maxD = Math.hypot(cx, cy) || 1;
  const recFor = new Map();
  const gardenLaw = (o.gardenLaw | 0) >= 2 ? 2 : 1;
  // GD2 (#2838): each style pool's leader, and the wander's phases
  const leaders = gardenLaw >= 2 ? poolLeaders(items, o.styleOf) : new Map();
  const followFor = new Map();
  // GD7 (#2843): the phrase shape per style pool; the judge asks for the marks only when a new phrase opens
  const shapeAt = o.judge
    ? o.judge({
        seed: o.seed >>> 0,
        unitPx,
        secPerBeat: o.secPerBeat,
        law: o.law,
        gardenLaw,
        stackLaw: o.gardenLaw | 0, // the whole law: `gardenLaw` here only tells oscillators from families
        marks: () => judgeMarks(items, o.styleOf, leaders, gardenLaw),
      })
    : null;
  const oscillatorOf = (it) => {
    if (!it || !fin(it.x) || !fin(it.y)) return null;
    const style = typeof o.styleOf === 'function' ? o.styleOf(it) : null;
    if (breezy) return { style, rec: null }; // the wind has no record of its own, and blows on a mark of no style too
    if (!CANON_STYLE_IDS.includes(style)) return null;
    if (!recFor.has(style)) recFor.set(style, canonBehavesFor(style).find((r) => r.family === 'oscillate') || null);
    const rec = recFor.get(style);
    return rec ? { style, rec } : null;
  };
  const swellAt = tapSwell(items, o, oscillatorOf, Math.hypot(W, H), tapEnvelope);
  let moved = false;
  const out = items.map((it, i) => {
    const osc = oscillatorOf(it);
    if (!osc) return it;
    const { style, rec } = osc;
    const spread01 =
      rec.spread && rec.spread.by === 'index' ? (i % 16) / 16 : Math.min(1, Math.hypot(it.x - cx, it.y - cy) / maxD);
    const amp = markAmp(it);
    let followOpts = null;
    if (gardenLaw >= 2 && !breezy) {
      if (!followFor.has(style)) {
        const followRec = canonBehavesFor(style).find((r) => r.family === 'follow') || null;
        followFor.set(
          style,
          followRec ? { followRec, ph: wanderPhases(o.seed >>> 0, hashStr(`pool:style:${style}`)) } : null,
        );
      }
      const fo = followFor.get(style);
      const leader = leaders.get(style);
      if (fo && leader)
        followOpts = {
          gardenLaw,
          followRec: fo.followRec,
          ph: fo.ph,
          lead: leader === it,
          lead01: Math.min(1, Math.hypot(it.x - leader.x, it.y - leader.y) / maxD),
        };
    }
    const base = {
      rec,
      poolId: `pool:style:${style}`,
      seed: o.seed,
      amp,
      spread01,
      unitPx,
      secPerBeat: o.secPerBeat,
      law: o.law,
      swell: swellAt ? swellAt(it, style) : 0, // GD4 (#2840): the QUEEN's tap envelope at this mark
      swellSecPerBeat: o.taps ? o.taps.secPerBeat : 0,
    };
    if (breezy)
      Object.assign(base, {
        wind,
        px: (it.x - cx) / unitPx,
        py: (it.y - cy) / unitPx,
        weight: weightOf(fin(it.scale) ? Math.abs(it.scale) / mean : 1),
        key: it.key,
        gain: CANON_BREEZE[style],
      });
    const stack = breezy ? null : styleStack(style, o.gardenLaw); // #2980
    if (stack) base.stack = stack;
    if (shapeAt) base.shape = (ph) => shapeAt(style, ph); // GD7 (#2843)
    // GD5 (#2841): the couplings wrap whichever pose the mark runs (oscillate, or the law-2+ family pose)
    const poseFn = breezy
      ? gardenBreezePose
      : followOpts
        ? (tt, a) => gardenMarkPose(tt, { ...a, ...followOpts })
        : gardenOscillatePose;
    const p = o.couplings ? o.couplings.pose(it, style, o.t, base, poseFn) : poseFn(o.t, base);
    if (p === POSE_IDENTITY || (shapeAt && isRest(p))) return it; // GD7: a stood-down mark is the placed mark
    moved = true;
    const scale = fin(it.scale) ? it.scale : 1;
    const next = {
      ...it,
      x: it.x + p.dx,
      y: it.y + p.dy,
      rotation: (fin(it.rotation) ? it.rotation : 0) + p.dRot,
      scale: scale * p.sx,
    };
    if (fin(it.scaleY)) next.scaleY = it.scaleY * p.sy;
    // item alpha is 0..100 (the scene contract reads it / 100); the pose's dAlpha is a share of it (it only dims)
    if (p.dAlpha !== 0) next.alpha = (fin(it.alpha) ? it.alpha : 100) * Math.max(0, 1 + p.dAlpha);
    return next;
  });
  const result = moved ? out : items;
  // GD3 (#2839): garden law 3 adds the stage-wide layout morph, carrying the moving stage (G10–G12)
  // Law 12 leaves it out: the layout keeps its marks
  return (o.gardenLaw | 0) >= 3 && !breezy
    ? applyMorph(result, { t: o.t, seed: o.seed, W, H, styleOf: o.styleOf, secPerBeat: o.secPerBeat, law: o.law })
    : result;
}

/** The QUEEN's taps on one layer: (item, style) → the envelope at that mark, or null when no tap is ringing. */
export function tapSwell(items, o, oscillatorOf, diagonal, envelope) {
  const taps = o.taps;
  if (!taps || !taps.accents.length) return null;
  const leaders = new Map(); // style → its leader: the cast lead, else a supporting hero, else its first mark
  const rank = { lead: 2, supporting: 1, ground: 0 };
  for (const it of items) {
    const osc = oscillatorOf(it);
    if (!osc) continue;
    const r = rank[castRoleOf(it)];
    const cur = leaders.get(osc.style);
    if (!cur || r > cur.r) leaders.set(osc.style, { r, x: it.x, y: it.y });
  }
  const pools = CANON_STYLE_IDS.filter((id) => leaders.has(id)).map((id) => ({ id, ...leaders.get(id) }));
  const ringing = taps.accents.map((a) => ({ a, at: taps.land(o.layerKey ?? '', a, pools) })).filter((r) => r.at);
  if (!ringing.length) return null;
  return (it, style) => {
    let env = 0;
    for (const { a, at } of ringing) {
      if (at.pool !== style) continue;
      const delay = (RIPPLE_BEATS * Math.hypot(it.x - at.x, it.y - at.y)) / diagonal;
      env = Math.max(env, envelope(taps.now - a.beat - delay)); // two taps on one pool: the stronger, never a sum
    }
    return env;
  };
}

const isRest = (p) => p.dx === 0 && p.dy === 0 && p.dRot === 0 && p.sx === 1 && p.sy === 1 && p.dAlpha === 0;

/** The stage's marks as TASTE reads them (GD7): style pool, cast role, amplitude and the records its pool runs. */
export function judgeMarks(items, styleOf, leaders, gardenLaw) {
  const out = [];
  for (const it of items) {
    if (!it || !fin(it.x) || !fin(it.y)) continue;
    const style = typeof styleOf === 'function' ? styleOf(it) : null;
    if (!CANON_STYLE_IDS.includes(style)) continue;
    const recs = canonBehavesFor(style);
    const rec = recs.find((r) => r.family === 'oscillate');
    if (!rec) continue;
    const role = castRoleOf(it);
    out.push({
      style,
      role,
      amp: markAmp(it),
      rec,
      followRec: gardenLaw >= 2 ? recs.find((r) => r.family === 'follow') || null : null,
      lead: leaders.get(style) === it,
    });
  }
  return out;
}

// ── Motion Core (law for new movers) ────────────────────────────────────────────────────────────────────────────
registerCostTier('engine/garden-oscillate', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.05,
  notes:
    'GARDEN GD1 (#2837): one analytic oscillator per placed mark per frame on the CPU (a wave, two deals at a phrase boundary), applied before constructs expand. No pass, no texture.',
});
/** The Motion Core source: t is motion beats (the `bars` base: bar × 4 + beat + phase). */
export const GARDEN_OSCILLATE_SOURCE_ID = 'garden:oscillate';
registerMotionSource({
  id: GARDEN_OSCILLATE_SOURCE_ID,
  family: 'driver',
  layer: 'breeze',
  kind: 'free',
  timeBase: 'bars',
  costTier: 'engine/garden-oscillate',
  evaluate: (node, t, ctx = {}) =>
    composePose(POSE_IDENTITY, gardenOscillatePose(t, { amp: 1, unitPx: 1, spread01: node.phase01, ...ctx })),
});
