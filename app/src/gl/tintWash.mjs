/**
 * tintWash.mjs — WASH color mode: per-instance tint adoption (#624).
 *
 * FADE melts the whole picture (two-deck dissolve). WASH soaks color through
 * the marks instead: on a palette change each item adopts the new ink/accent
 * on its own schedule — a center-out wavefront ordered by distance from the
 * canvas middle, with per-node seeded jitter on the adoption time. The eye
 * chases the dye front while the bulk of items adopt underneath it, which is
 * what defeats change detection (change smeared across time and space).
 *
 * Carrier: the live GPU tint shader (shaders.mjs QUAD_FS, u_liveTint) lerps
 * the per-instance v_ink/v_accent we rewrite here every frame. The live
 * atlas is keyed by asset only (liveAtlas.mjs comboKey), so a palette change
 * needs no rebake — per-frame tint rewrites are just instance-attribute
 * uploads. No extra fullscreen pass.
 *
 * Schedule (fractions of the MIX duration, which the existing slider owns):
 *   delay_i = waveRank_i * WAVE_SPAN + jitter_i * JITTER_SPAN
 *   p_i     = smootherstep(clamp01((t - delay_i) / ADOPT_SPAN))
 * The wavefront sweeps center-out over WAVE_SPAN of the wash; each item takes
 * ADOPT_SPAN to fully adopt. WAVE_SPAN + JITTER_SPAN + ADOPT_SPAN === 1, so
 * every adoption completes by t=1 and the handoff to the plain new palette
 * holds no frame.
 *
 * Same (item index, seed) replays the same soak — deterministic, rehearsable.
 * A second palette change mid-wash re-bases from the currently displayed
 * colors (the DJ re-base, same as paletteMix), so rapid 1-4 taps converge
 * instead of stacking.
 *
 * teamLab TL5.2 (#2747) — WAVE is WASH. Under motion law v1 the wavefront is ranked by HOP COUNT along a
 * nearest-neighbour chain from the item nearest the stage centre (engine/wave.mjs, TL5.1) instead of by
 * Euclidean distance, so the change travels hop by hop; the three spans read the law's `wash` row. The ranks
 * are computed ONCE when a wash starts (positions as last shown) and held for its whole length. Law v0
 * (an explicit `law: 0`) is today's wash, bit for bit; FADE never ranks, so it is byte-identical under any law.
 *
 * Pure logic, no GL: the live loop (liveLoop.mjs) owns the clock and calls
 * update() once per frame, then applyWash() while a wash runs. Unit-tested
 * in tintWash.selfcheck.mjs.
 */

/** Per-node jitter salt — a second seeded hash, like itemMorph's move pick. */
export const WASH_SALT = 0x9a5eed;
/** Fraction of the wash the center-out wavefront takes to sweep. */
export const WASH_WAVE_SPAN = 0.55;
/** Fraction of the wash given to per-node jitter. */
export const WASH_JITTER_SPAN = 0.25;
/** Fraction of the wash each item's own adoption takes. */
export const WASH_ADOPT_SPAN = 0.2;

/**
 * #632 FADE — the default color mode. The same carrier as WASH (per-instance
 * v_ink/v_accent, no rebake, no size change) on a flatter schedule: no
 * center-out wavefront, just each node's own seeded moment, and a long
 * adoption so colors ease across the whole MIX time instead of racing it.
 * Spans sum to 1 like WASH, so every node is on the new palette at t=1.
 */
export const FADE_JITTER_SPAN = 0.3;
export const FADE_ADOPT_SPAN = 0.7;
const SCHEDULES = {
  WASH: { wave: WASH_WAVE_SPAN, jitter: WASH_JITTER_SPAN, adopt: WASH_ADOPT_SPAN },
  FADE: { wave: 0, jitter: FADE_JITTER_SPAN, adopt: FADE_ADOPT_SPAN },
};

/**
 * The schedule for a mode under a motion law version (TL5.2). WASH reads the law's `wash` spans (v0 = the constants
 * above, pinned equal in the selfcheck); FADE is not a law row and never moves. An unknown law reads as v0.
 */
export function scheduleFor(mode, lawVersion = 0) {
  if (mode !== 'WASH') return SCHEDULES[mode] || SCHEDULES.WASH;
  const w = lawFor(isMotionLawVersion(lawVersion) ? lawVersion : 0).wash;
  return { wave: w.wave, jitter: w.jitter, adopt: w.adopt };
}

/** Whether a motion law orders the wash by hop count (law v1) rather than by Euclidean distance (v0). */
export const washRanksByHop = (lawVersion = 0) =>
  isMotionLawVersion(lawVersion) && lawFor(lawVersion).wash.rank === 'hop';

// Canvas geometry for the center-out wavefront (scene units, 1000x700).
const CX = 500;
const CY = 350;
const MAXD = Math.hypot(CX, CY);

/** xorshift-ish avalanche on (index, seed). Index-stable: same seed, same soak. */
export function hash01(i, seed) {
  let h = (Math.imul((i | 0) + 0x9e3779b9, 0x85ebca6b) ^ (seed | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Smootherstep — the dissolve's easing, so the soak never reads mechanical. */
export function smootherstep(t) {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

import { hexToRgb255Strict, rgb255ToHex } from '../engine/colorHex.mjs';
import { LIVE_MOTION_LAW, lawFor, isMotionLawVersion } from '../engine/motionLaw.mjs'; // teamLab TL5.2 (#2747): the wash spans + rank law
import { waveRanks } from '../engine/wave.mjs'; // teamLab TL5.1 (#2746): the hop rank

/** Parse '#rgb' / '#rrggbb' (with or without '#') to [r,g,b] 0..255, else null — canonical: engine/colorHex.mjs (#1682). */
export const hexToRgb = hexToRgb255Strict;

/** [r,g,b] 0..255 to '#rrggbb' — canonical: engine/colorHex.mjs (#1682). */
export const rgbToHex = rgb255ToHex;

/**
 * Lerp two hex colors. Garbage on either side degrades to the other side —
 * a bad swatch must never blank an item mid-wash.
 */
export function lerpHex(a, b, t) {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra) return typeof b === 'string' ? b : '#000000';
  if (!rb) return typeof a === 'string' ? a : '#000000';
  const e = smootherstep(t);
  return rgbToHex([ra[0] + (rb[0] - ra[0]) * e, ra[1] + (rb[1] - ra[1]) * e, ra[2] + (rb[2] - ra[2]) * e]);
}

/**
 * Center-out wavefront rank in [0,1]: 0 at the canvas middle (adopts first),
 * 1 at the corners (adopts last). Non-finite positions rank mid-field.
 */
export function waveRank(x, y) {
  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return 0.5;
  return clamp01(Math.hypot(nx - CX, ny - CY) / MAXD);
}

/**
 * When (fraction of the wash) item `gi` starts adopting, from its wavefront
 * rank and its seeded jitter. Same (gi, seed) → same delay, every time.
 */
export function adoptionDelay(gi, seed, rank, mode = 'WASH', lawVersion = 0) {
  const sch = scheduleFor(mode, lawVersion);
  return rank * sch.wave + hash01(gi, (seed ^ WASH_SALT) | 0) * sch.jitter;
}

/**
 * The per-item key for the color maps. Index-stable across the wash: a
 * palette change never reorders the resolved item arrays.
 */
export const washKey = (layerId, index) => `${layerId}:${index}`;

/**
 * Snapshot item colors from a resolveLayers() result: Map<key, {color, accent}>.
 * FX layers carry no items.
 */
export function colorMap(resolved) {
  const out = new Map();
  if (!Array.isArray(resolved)) return out;
  for (const layer of resolved) {
    if (!layer || layer.isFx || !Array.isArray(layer.items)) continue;
    const items = layer.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      out.set(washKey(layer.id, i), { color: it.color, accent: it.accent });
    }
  }
  return out;
}

/**
 * The hop rank of every item in a resolveLayers() result: Map<key, rank 0..1> over the same items, in the same
 * order, that applyWash walks (FX layers carry no items). One nearest-neighbour chain across ALL layers' items, from
 * the item nearest the stage centre; the chain itself is never kept (engine/wave.mjs hands back ranks only).
 * Empty when there is nothing to rank; items not in the map fall back to the Euclidean rank in applyWash.
 */
export function hopRankMap(resolved, options = {}) {
  const keys = [];
  const pts = [];
  if (Array.isArray(resolved)) {
    for (const layer of resolved) {
      if (!layer || layer.isFx || !Array.isArray(layer.items)) continue;
      for (let i = 0; i < layer.items.length; i++) {
        keys.push(washKey(layer.id, i));
        pts.push({ x: layer.items[i].x, y: layer.items[i].y });
      }
    }
  }
  const out = new Map();
  if (!pts.length) return out;
  const { rank } = waveRanks(pts, options);
  for (let k = 0; k < keys.length; k++) out.set(keys[k], rank[k]);
  return out;
}

/**
 * Create the wash state machine.
 *
 * update() detects palette identity changes (same identity paletteMix uses:
 * Watches the palette identity (a content-based string: palette id, overrides,
 * userPalettes — content-based because the worker's postMessage structured
 * clone hands us fresh array references every UPDATE_STATE) and runs the
 * adoption clock on the loop's own time (loopTimeMs, so pause/hold freezes
 * the soak with everything else).
 *
 * Returns:
 * - { washing: false, bg }                        — idle; render normally.
 * - { washing: true, t, seed, fromColors, bg }    — wash running; the caller
 *   must run applyWash(resolved, ev) this frame and use ev.bg for the field.
 */

/**
 * A stable string for the palette identity. Reference equality breaks
 * across the worker's postMessage structured clone (fresh arrays every
 * UPDATE_STATE), so the identity must be content-based.
 */
export function paletteIdentity(id, overrides, userPalettes) {
  try {
    return JSON.stringify([id, overrides || null, userPalettes || []]);
  } catch {
    return String(id);
  }
}

export function createTintWash() {
  let seen = null; // palette identity string of the last update
  let active = null; // null | { startMs, durMs, seed }
  let fromColors = null; // Map<key,{color,accent}> — displayed colors at (re)start
  let fromBg = '#000000';
  let lastBg = '#000000'; // displayed bg last frame — the re-base source

  // `law` (TL5.2): the motion law version the wash runs under. Default: the live law — v1 orders WASH by hop count, v0
  // (an explicit 0, a replay of an old take) is today's Euclidean wash. FADE reads no law row, so it ignores it.
  function update({ identity, mode, mixSeconds, now, seed, bg, lastResolved, law = LIVE_MOTION_LAW }) {
    const bgNow = typeof bg === 'string' ? bg : '#000000';
    if (!seen) {
      // First sighting: baseline, never wash. (Otherwise the very first
      // frame would soak the bg up from the lastBg default.)
      seen = identity;
      lastBg = bgNow;
      return { washing: false, bg: bgNow };
    }
    const identityChanged = identity !== seen;

    if (mode !== 'WASH' && mode !== 'FADE') {
      // Leaving WASH/FADE mid-soak: drop it. The resolver already hands the new
      // palette's colors to every item, so the next frame is the new picture.
      active = null;
      fromColors = null;
      seen = identity;
      lastBg = bgNow;
      return { washing: false, bg: bgNow };
    }

    if (identityChanged) {
      // (Re)start from whatever was actually on screen last frame — the old
      // palette's colors, or mid-soak colors when taps come fast.
      fromColors = colorMap(lastResolved);
      fromBg = lastBg;
      seen = identity;
      const durMs = Math.max(0, Number(mixSeconds) || 0) * 1000;
      if (durMs <= 0) {
        // MIX 0 means instant, same as everywhere else: hard cut, no soak.
        active = null;
        lastBg = bgNow;
        return { washing: false, bg: bgNow };
      }
      active = { startMs: now, durMs, seed: seed >>> 0 || 0, mode };
      if (mode === 'WASH') {
        // teamLab TL5.2 (#2747): the law this wash runs under, and — under a hop-rank law — every item's rank, taken once now
        // from the positions just shown and held for the whole wash (a moving item never re-ranks mid-front).
        active.law = isMotionLawVersion(law) ? law : 0;
        if (washRanksByHop(active.law)) active.rankByKey = hopRankMap(lastResolved);
      }
    }

    if (!active) {
      lastBg = bgNow;
      return { washing: false, bg: bgNow };
    }

    const t = (now - active.startMs) / active.durMs;
    if (t >= 1) {
      active = null;
      lastBg = bgNow;
      return { washing: false, bg: bgNow };
    }
    const out = {
      washing: true,
      t: Math.max(0, t),
      seed: active.seed,
      mode: active.mode,
      ...(active.mode === 'WASH'
        ? { law: active.law, ...(active.rankByKey ? { rankByKey: active.rankByKey } : {}) }
        : {}),
      fromColors,
      bg: lerpHex(fromBg, bgNow, t),
    };
    lastBg = out.bg;
    return out;
  }

  /** #2950/#2957 — the test still rewinds the caller's clock: `at` maps the moment a wash under way began (liveLoop.mjs). */
  function restamp(at) {
    if (active) active.startMs = at(active.startMs);
  }

  return { update, colorMap, restamp };
}

/**
 * Rewrite per-instance tints for one wash frame. Mutates the resolved items
 * in place — they are per-frame temporaries from the resolver, safe to touch.
 * Items with no captured "from" color (joined mid-wash) already carry the new
 * palette and are left alone.
 */
export function applyWash(resolved, ev) {
  const { t, seed, fromColors } = ev;
  const sch = scheduleFor(ev.mode, ev.law);
  if (!fromColors || !Array.isArray(resolved)) return;
  let gi = 0;
  for (const layer of resolved) {
    if (!layer || layer.isFx || !Array.isArray(layer.items)) continue;
    const items = layer.items;
    for (let i = 0; i < items.length; i++, gi++) {
      const it = items[i];
      const from = fromColors.get(washKey(layer.id, i));
      if (!from) continue;
      const held = ev.rankByKey ? ev.rankByKey.get(washKey(layer.id, i)) : undefined;
      const delay = adoptionDelay(gi, seed, held !== undefined ? held : waveRank(it.x, it.y), ev.mode, ev.law);
      const p = (t - delay) / sch.adopt;
      if (p <= 0) {
        it.color = from.color;
        it.accent = from.accent;
      } else if (p < 1) {
        it.color = lerpHex(from.color, it.color, p);
        it.accent = lerpHex(from.accent, it.accent, p);
      }
      // p >= 1: fully adopted — the resolver's new-palette colors stand.
    }
  }
}
