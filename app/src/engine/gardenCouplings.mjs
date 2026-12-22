// gardenCouplings.mjs — GARDEN GD5 (#2841, spec docs/design/garden-spec.md §3, G5, G16, G17): the world bends the
// moves. Pure. Wired in gl/liveResolve.mjs (the couplings) and gl/liveLoop.mjs (the water, #2986).
//
// applyGarden (engine/gardenOscillate.mjs) takes gardenCouplingFrame's result as `couplings`. Each coupling is a no-op
// until its input is present; with none present (and nothing left settling) the frame is null = GD1, byte for byte.
//   · WAVES (G5, TL5): the centre front is engine/wave.mjs — the one the WASH ripple and the STATE choreography rank
//     by. A wave that reaches a mark adds its arrival time to the pool's phase spread, crossfaded over a beat. A mark's
//     rank is taken once per wave and held (a rank re-read from moving positions would jump).
//   · WATER (G16, G17): position = oscillator delta + the vortex field's carry at the mark, the pool's own wake masked
//     out. The caller passes the field as it stands when the frame resolves: last frame's step (one frame behind). The
//     QUEEN owns `strength`.
//   · LIFECYCLE (TL3): the citizen's phase scales the amplitude; `amp` holds the later multipliers in spec order.
//   · SPEED (G3): while a coupling is in, the summed offset moves at most the motion law's speed.garden per frame.
// State is plain JSON (it rides the resolver snapshot). Deterministic: no clock, no random.
import { gardenOscillatePose } from './gardenOscillate.mjs';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { POSE_IDENTITY } from './motionCore/index.js';
import { waveRanks, euclidRank } from './wave.mjs';
import { sampleCarry } from '../gl/vortex.mjs';

/** Spec §3's multiplier order. GD5 fills `lifecycle`; season / damp (GD7), swell (GD4) and relax (GD8) slot in. */
/** The garden law the couplings run under (landing order, 2026-12-21: GD4 = 4, so GD5 = 5). */
export const COUPLE_GARDEN_LAW = 5;
export const AMP_ORDER = Object.freeze(['lifecycle', 'season', 'damp', 'swell', 'relax']);
/** A wave re-phases a mark over this many beats from its arrival (Choice for Matt). */
export const WAVE_BLEND_BEATS = 1;
/** The waves a list keeps (pushGardenWave): the older ones have long finished. */
export const MAX_WAVES = 8;
/** The carry: this many field steps of flow (Choice for Matt: half a second). */
export const CARRY_STEPS = 30;
/** The most the water may hold a mark off its place, as a share of the stage's short side (Choice for Matt). */
export const CARRY_MAX_UNIT = 0.06;
/** The carry's ease toward the water, and home again, in beats (Choice for Matt). */
export const CARRY_EASE_BEATS = 1;
/** The fastest the lifecycle factor travels 0 → 1, in beats: a phase handover never steps the amplitude. */
export const AMP_SLEW_BEATS = 1;
/** A frame further than this from a mark's last one (beats), or behind it, is a seek: the mark's state restarts. */
export const SEEK_BEATS = 4;
const REST_PX = 0.01;
/** #2986 — the loop reads the water at the marks this often. The carry eases over a beat, so a tenth of a second is smooth. */
export const WATER_SAMPLE_MS = 100;
/** #2986 — the pools whose own wake is masked out: the largest ones (Matt's ruling). One extra solve each. */
export const MAX_WAKE_POOLS = 4;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
function clampVec(x, y, max) {
  const d = Math.hypot(x, y);
  return d > max ? [(x * max) / d, (y * max) / d] : [x, y];
}

/** A pool's wake tag (1-based; 0 = no pool): what the loop writes on a mark's instance as `wakeTag`. */
export const gardenWakeTag = (style) => CANON_STYLE_IDS.indexOf(style) + 1;

/** The water input from a vortex field state (wet-frame service `field()`), or null when there is none. */
export function gardenWaterFrom(field, { gain = 1, strength = 1 } = {}) {
  if (!field || !(gain > 0) || !(strength > 0)) return null;
  return { at: (x, y, tag) => sampleCarry(field, x, y, tag), gain: gain * strength };
}

/**
 * The tag per pool style this frame: the MAX_WAKE_POOLS styles with the most marks, as a Map style → tag. The rest shed
 * untagged wakes: they still move the water, and it may carry them.
 */
export function gardenWakePools(marks) {
  const count = new Map();
  for (const m of marks || []) if (gardenWakeTag(m.style)) count.set(m.style, (count.get(m.style) || 0) + 1);
  const order = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || gardenWakeTag(a) - gardenWakeTag(b));
  return new Map(order.slice(0, MAX_WAKE_POOLS).map((style) => [style, gardenWakeTag(style)]));
}

/**
 * #2986 — the water as a take carries it: what the carry would read at each mark, not the field. `marks` = where the
 * last resolve stood them ({ id, x, y, style }). Returns { gain, at: { id: [u, v] } } (thousandths; a still place is
 * left out), or null when there is no live water. This rides the resolver input, so a take replays its own water.
 * The field lives on the canvas and the marks on the stage: `view` ({ toCanvas(x, y) → [x, y], scale, cos, sin }) is the
 * zoom, pan and breath between them. The place goes out through it, the push comes back. A mark's `turn` (degrees) is its
 * layer's ROTATE: `x`, `y` hold it already, the push is turned back by it.
 */
export function gardenWaterStamp(field, marks, gain, view = null) {
  const water = gardenWaterFrom(field, { gain });
  if (!water || !marks?.length) return null;
  const r3 = (v) => Math.round(v * 1000) / 1000 || 0;
  const at = {};
  for (const m of marks) {
    const [x, y] = view ? view.toCanvas(m.x, m.y) : [m.x, m.y];
    const [cu, cv] = water.at(x, y, gardenWakeTag(m.style));
    const [su, sv] = view
      ? [(cu * view.cos + cv * view.sin) / view.scale, (cv * view.cos - cu * view.sin) / view.scale]
      : [cu, cv];
    const back = ((m.turn || 0) * Math.PI) / -180; // a turned layer: its marks drift in the layer's own frame
    const [u, v] = m.turn
      ? [su * Math.cos(back) - sv * Math.sin(back), su * Math.sin(back) + sv * Math.cos(back)].map(r3)
      : [su, sv].map(r3);
    if (u || v) at[m.id] = [u, v];
  }
  return { gain: r3(water.gain), at };
}

/** The water input from a stamp (live or a take's): null when the frame carries none. */
export function gardenWaterFromStamp(stamp) {
  if (!stamp || !(stamp.gain > 0) || !stamp.at) return null;
  return { at: (x, y, tag, id) => stamp.at[id] || [0, 0], gain: stamp.gain };
}

/** The amplitude a lifecycle record allows: growing small, bloomed full, leaving settles to still. */
export function lifecycleAmp(rec) {
  if (!rec || rec.phase === 'live') return 1;
  const p = clamp01(fin(rec.progress) ? rec.progress : 0);
  if (rec.phase === 'grow' || rec.phase === 'regrow') return p;
  if (rec.phase === 'wither' || rec.phase === 'scatter') return 1 - p;
  return 0; // rest
}

/** The multipliers in spec §3 order; an absent one is 1. */
export function gardenAmpScale(m) {
  let s = 1;
  for (const k of AMP_ORDER) if (m && fin(m[k])) s *= Math.max(0, m[k]);
  return s;
}

/**
 * Add a centre wave: { at (motion beats it leaves the centre), spanBeats (centre → last mark) }. Returns a new list,
 * oldest first, at most MAX_WAVES; junk returns the same list.
 */
export function pushGardenWave(waves, at, spanBeats) {
  const cur = Array.isArray(waves) ? waves : [];
  if (!fin(at) || !fin(spanBeats) || spanBeats < 0) return cur;
  return [...cur.filter((w) => w.at < at), { at, spanBeats }].slice(-MAX_WAVES);
}

/** The front's rank per item: the same choice the STATE choreography makes (hop under motion law v1). */
export function gardenFrontRanks(items, law) {
  const pts = items.map((it) => ({ x: it?.x, y: it?.y }));
  return law?.wash?.rank === 'hop' ? waveRanks(pts).rank : pts.map((p) => euclidRank(p.x, p.y));
}

export const createGardenCouplingState = () => ({ t: null, marks: {}, ranks: {} });
/** The resolver-snapshot value: null when nothing is held, else a JSON copy. */
export function snapshotGardenCouplings(state) {
  if (!state || (!Object.keys(state.marks).length && !Object.keys(state.ranks).length)) return null;
  return JSON.parse(JSON.stringify(state));
}
export function restoreGardenCouplings(snap) {
  const s = createGardenCouplingState();
  if (!snap || typeof snap !== 'object') return s;
  return { ...s, ...JSON.parse(JSON.stringify(snap)) };
}

/** Each wave's ranks for this layer's marks, taken on first sight and held. */
function holdRanks(state, waves, layerId, items, law) {
  const live = new Set(waves.map((w) => String(w.at)));
  for (const id of Object.keys(state.ranks)) if (!live.has(id)) delete state.ranks[id];
  for (const w of waves) {
    const held = (state.ranks[String(w.at)] ||= {});
    if (items.every((it) => !it || it.key === undefined || `${layerId}|${it.key}` in held)) continue;
    const rank = gardenFrontRanks(items, law);
    items.forEach((it, i) => {
      if (it && it.key !== undefined) held[`${layerId}|${it.key}`] ??= rank[i];
    });
  }
}

/** The oscillator pose re-phased by every wave that has reached the mark (the newest last). */
function wavePose(t, args, waves, state, id, poseFn = gardenOscillatePose) {
  const hits = [];
  for (const w of waves) {
    const rank = state.ranks[String(w.at)]?.[id];
    if (!fin(rank)) continue;
    const arrival = w.at + rank * w.spanBeats;
    if (t > arrival) hits.push(arrival);
  }
  hits.sort((a, b) => a - b);
  let from = hits.length - 1;
  while (from >= 0 && t - hits[from] < WAVE_BLEND_BEATS) from--;
  let pose = poseFn(t, from >= 0 ? { ...args, shiftBeats: hits[from] } : args);
  for (let k = from + 1; k < hits.length; k++) {
    const next = poseFn(t, { ...args, shiftBeats: hits[k] });
    const w = smooth((t - hits[k]) / WAVE_BLEND_BEATS);
    const mix = {};
    for (const c of Object.keys(POSE_IDENTITY)) mix[c] = pose[c] + (next[c] - pose[c]) * w;
    pose = mix;
  }
  return pose;
}

/**
 * One layer's couplings for one frame, or null when there are none (GD1). Mutates `state`.
 * @param state  createGardenCouplingState()
 * @param o      { t (motionBeats), layerId, items (the layer's placed items), W, H, law, secPerBeat,
 *                 waves? [{ at, spanBeats }], water? gardenWaterFrom(…) or gardenWaterFromStamp(…), lifecycle? (layerId|key) → record | null,
 *                 amp? { season, damp, swell, relax }, lookBack? }
 *
 * `lookBack` (garden law 10, #2986): a pose asked for at another time than `t` only reads. The trails ask where a mark
 * was over the last beat (engine/gardenTrails.mjs) every frame, and before law 10 each of those questions became the
 * mark's state, so the carry never built up and the amplitude ease and the speed ceiling saw a beat-long frame.
 */
export function gardenCouplingFrame(state, o) {
  if (!state || !o || !(o.t > 0) || !Array.isArray(o.items)) return null;
  const waves = Array.isArray(o.waves) ? o.waves : [];
  const { water, lifecycle, amp, t, layerId, law } = o;
  // marks the last frame did not show are forgotten
  if (state.t !== t) {
    for (const [id, m] of Object.entries(state.marks)) if (m.t !== state.t) delete state.marks[id];
    state.t = t;
  }
  if (!waves.length) state.ranks = {};
  const present = waves.length || water || typeof lifecycle === 'function' || amp;
  if (!present && !Object.keys(state.marks).some((id) => id.startsWith(`${layerId}|`))) return null;
  if (waves.length) holdRanks(state, waves, layerId, o.items, law);
  const unitPx = Math.min(o.W, o.H) || 0;
  const capPxPerSec = law?.speed ? law.speed.garden * 60 : Infinity;

  return {
    // poseFn: the pose the mark runs (GD1's oscillator by default; the law-2+ family pose on the full stack)
    pose(it, style, tNow, args, poseFn = gardenOscillatePose) {
      if (it.key === undefined || it.key === null) return poseFn(tNow, args);
      const id = `${layerId}|${it.key}`;
      const prev = state.marks[id];
      if (o.lookBack && tNow !== t) {
        const was = wavePose(tNow, { ...args, amp: args.amp * (prev ? prev.a : 1) }, waves, state, id, poseFn);
        return prev && (prev.cx || prev.cy) ? { ...was, dx: was.dx + prev.cx, dy: was.dy + prev.cy } : was;
      }
      const dt = prev ? tNow - prev.t : null;
      const m = prev && dt >= 0 && dt <= SEEK_BEATS ? prev : null;

      let a = gardenAmpScale({
        ...amp,
        lifecycle: typeof lifecycle === 'function' ? lifecycleAmp(lifecycle(id)) : 1,
      });
      if (m) a = m.a + Math.max(-dt / AMP_SLEW_BEATS, Math.min(dt / AMP_SLEW_BEATS, a - m.a));
      const base = wavePose(tNow, { ...args, amp: args.amp * a }, waves, state, id, poseFn);

      // the carry eases toward the water at where the mark stood, and home when there is none
      let cx = m ? m.cx : 0;
      let cy = m ? m.cy : 0;
      if (m) {
        let wx = 0;
        let wy = 0;
        if (water) {
          const [u, v] = water.at(it.x + m.ox, it.y + m.oy, gardenWakeTag(style), id);
          const k = water.gain * CARRY_STEPS;
          [wx, wy] = clampVec(u * k, v * k, CARRY_MAX_UNIT * unitPx);
        }
        const ease = 1 - Math.exp(-dt / CARRY_EASE_BEATS);
        cx += (wx - cx) * ease;
        cy += (wy - cy) * ease;
        if (!water && Math.hypot(cx, cy) < REST_PX) cx = cy = 0;
      }

      // G3: the summed offset moves no faster than the law's GARDEN ceiling (same object back when it already fits)
      let ox = base.dx + cx;
      let oy = base.dy + cy;
      let held = false;
      if (m && o.secPerBeat > 0) {
        const max = capPxPerSec * dt * o.secPerBeat;
        if (Math.hypot(ox - m.ox, oy - m.oy) > max + 1e-9) {
          const [sx, sy] = clampVec(ox - m.ox, oy - m.oy, max);
          ox = m.ox + sx;
          oy = m.oy + sy;
          held = true;
        }
      }
      // nothing coupled and nothing left to settle: the mark drops out of the state
      if (!present && !held && cx === 0 && cy === 0 && a === 1) delete state.marks[id];
      else state.marks[id] = { t: tNow, a, cx, cy, ox, oy };
      if (!held && cx === 0 && cy === 0) return base;
      return { ...base, dx: ox, dy: oy };
    },
  };
}
