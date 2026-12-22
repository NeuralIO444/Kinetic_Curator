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
import { gardenDraw, castRoleOf, PHRASE_BEATS, MIN_PERIOD_BEATS } from './garden.js';
import { canonBehavesFor } from '../data/canon/garden.js';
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
export function speedHeadroom(rec, periodBeats, unitPx, secPerBeat, law) {
  if (!law || !law.speed || !(secPerBeat > 0)) return Infinity;
  const perSec = waveSlope(rec.wave, rec.edgeBeats / periodBeats) / (periodBeats * secPerBeat);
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
function dealPose(rec, deal, t, phaseBeats, amp, unitPx) {
  const u = (t - phaseBeats) / deal.periodBeats;
  const w = waveAt(rec.wave, u, rec.edgeBeats / deal.periodBeats);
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
 * The oscillator pose for one mark at motion beat t: its pool's dealt Canon oscillator, the role / type amplitude, the
 * centre-distance (or index) phase spread, the deal crossfade over a phrase's first beat, the fade-in from 0 and the
 * motion-law speed cap. POSE_IDENTITY at t ≤ 0.
 * @param o { rec, poolId, seed, amp, spread01, unitPx, secPerBeat, law, swell?, swellSecPerBeat? }
 *   swell           the QUEEN's tap envelope at this mark, 0..1 (absent or 0 = no tap)
 *   swellSecPerBeat the beat the envelope counts (the music's, whatever the motion rate step)
 */
export function gardenOscillatePose(t, o) {
  if (!(t > 0) || !o || !o.rec || !o.rec.targets) return POSE_IDENTITY;
  const { rec } = o;
  const phrase = Math.floor(t / PHRASE_BEATS);
  const phaseBeats = (o.spread01 || 0) * (rec.spread ? rec.spread.beats : 0);
  const poseOf = (ph) => {
    const deal = dealFor(o.seed, o.poolId, ph, rec);
    const head = speedHeadroom(rec, deal.periodBeats, o.unitPx, o.secPerBeat, o.law);
    let amp = o.amp * Math.min(1, head); // lifecycle → season → LOIS damp multiply in here (GD5 / GD7)
    if (o.swell > 0) {
      // the QUEEN's tap takes only the speed headroom left, counting the speed the swell itself adds
      const slope = waveSlope(rec.wave, rec.edgeBeats / deal.periodBeats);
      const sb = o.swellSecPerBeat > 0 ? o.swellSecPerBeat : o.secPerBeat;
      const q = sb > 0 ? (deal.periodBeats * o.secPerBeat) / (slope * sb) : 0;
      amp *= 1 + swellGain(head, amp * deal.amp, q) * o.swell;
    }
    return dealPose(rec, deal, t, phaseBeats, amp, o.unitPx); // governor relax multiplies after the swell (GD8)
  };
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

/**
 * Apply the garden to a frame's items (the whole wearer: x, y, rotation, scale, alpha), or return the SAME array when
 * nothing moves (garden off, t ≤ 0, no item in a Canon style pool). Pure: copies only the items it moves.
 * @param items  the layer's placed items (before constructs expand into pieces: G25)
 * @param o      { t (motionBeats), seed, W, H, styleOf(item) → Canon style id | null, secPerBeat, law (motion-law table),
 *                 taps? (createGardenTapper().frame(): the QUEEN's taps; absent = none), layerKey? }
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
  const oscillatorOf = (it) => {
    if (!it || !fin(it.x) || !fin(it.y)) return null;
    const style = typeof o.styleOf === 'function' ? o.styleOf(it) : null;
    if (!CANON_STYLE_IDS.includes(style)) return null;
    if (!recFor.has(style)) recFor.set(style, canonBehavesFor(style).find((r) => r.family === 'oscillate') || null);
    const rec = recFor.get(style);
    return rec ? { style, rec } : null;
  };
  const swellAt = tapSwell(items, o, oscillatorOf, Math.hypot(W, H));
  let moved = false;
  const out = items.map((it, i) => {
    const osc = oscillatorOf(it);
    if (!osc) return it;
    const { style, rec } = osc;
    const spread01 =
      rec.spread && rec.spread.by === 'index' ? (i % 16) / 16 : Math.min(1, Math.hypot(it.x - cx, it.y - cy) / maxD);
    const amp = (ROLE_AMP[castRoleOf(it)] ?? ROLE_AMP.ground) * (isTypeMark(it) ? TYPE_AMP : 1);
    const p = gardenOscillatePose(o.t, {
      rec,
      poolId: `pool:style:${style}`,
      seed: o.seed,
      amp,
      spread01,
      unitPx,
      secPerBeat: o.secPerBeat,
      law: o.law,
      swell: swellAt ? swellAt(it, style) : 0,
      swellSecPerBeat: o.taps ? o.taps.secPerBeat : 0,
    });
    if (p === POSE_IDENTITY) return it;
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
    if (p.dAlpha !== 0) next.alpha = Math.max(0, (fin(it.alpha) ? it.alpha : 1) + p.dAlpha);
    return next;
  });
  return moved ? out : items;
}

/** The QUEEN's taps on one layer: (item, style) → the envelope at that mark, or null when no tap is ringing. */
function tapSwell(items, o, oscillatorOf, diagonal) {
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
      env = Math.max(env, tapEnvelope(taps.now - a.beat - delay)); // two taps on one pool: the stronger, never a sum
    }
    return env;
  };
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
  timeBase: 'bars',
  costTier: 'engine/garden-oscillate',
  evaluate: (node, t, ctx = {}) =>
    composePose(POSE_IDENTITY, gardenOscillatePose(t, { amp: 1, unitPx: 1, spread01: node.phase01, ...ctx })),
});
