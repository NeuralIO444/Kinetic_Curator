// slicerDiag.mjs — #2778 (Loot SL2): live slicer drive diagnostic bulletin board.
//
// The resolver steps each FX slicer layer's beat drive (`level`, `driver`,
// `hit`) every frame (`liveResolve.mjs:sliceStepFor`). Without a readout on
// the tile, a starved audio source (quiet or compressed audio firing no
// beats) looks identical to a broken effect or an un-armed audio input.
//
// Modeled directly on `engine/kernel/tracks/patchDiag.mjs` (#507 / #1246):
//   · Pure + browser-safe (node-testable, zero store imports).
//   · Zero store traffic: per-frame drive values never enter Zustand.
//   · Diagnostics only: nothing reads this back into simulation, contract,
//     or render output, so every golden and take replay stays byte-identical.
//   · Bounded Map (`SLICE_DIAG_MAX_SAMPLES = 32`) with LRU eviction plus
//     explicit `removeSliceSample` on layer/effect removal.

import { SLICE_PEAK, SLICE_REST_EPS } from './slicer.mjs';

const samples = new Map(); // layerId -> sample

/** Hard backstop on live slicer sample entries (matches PATCH_DIAG_MAX_SAMPLES). */
export const SLICE_DIAG_MAX_SAMPLES = 32;
/** Past this age a sample reads as held (pause/slowRender/freeze/hidden). */
export const SLICE_DIAG_STALE_MS = 2000;
/** UI polling interval for the Slicer tile readout (ms). */
export const SLICE_READOUT_POLL_MS = 150;

const clamp01 = (v) => (Number.isFinite(Number(v)) ? (Number(v) > 0 ? (Number(v) < 1 ? Number(v) : 1) : 0) : 0);

/** Record one frame's live slicer drive sample for an FX layer. */
export function recordSliceSample(layerId, sample) {
  if (layerId == null) return;
  const key = String(layerId);
  if (samples.has(key)) samples.delete(key);
  else if (samples.size >= SLICE_DIAG_MAX_SAMPLES) {
    samples.delete(samples.keys().next().value);
  }
  const s = sample && typeof sample === 'object' ? sample : {};
  const level = clamp01(s.level);
  const driver = clamp01(s.driver);
  const hit = Number.isFinite(Number(s.hit)) ? Math.max(0, Math.floor(Number(s.hit))) : 0;
  samples.set(key, {
    at: Number.isFinite(Number(s.at)) ? Number(s.at) : Date.now(),
    level,
    driver,
    hasSource: Boolean(s.hasSource),
    reducedMotion: Boolean(s.reducedMotion),
    paused: Boolean(s.paused),
    hit,
  });
}

/** Drop the sample when its layer or slice effect is removed. */
export function removeSliceSample(layerId) {
  if (layerId == null) return;
  samples.delete(String(layerId));
}

/** Clear all stored samples (test helper). */
export function clearSliceSamples() {
  samples.clear();
}

/** Live entry count (for boundedness tests). */
export function sliceDiagSampleCount() {
  return samples.size;
}

/** Read the latest drive sample for `layerId`, or null if none recorded. */
export function getSliceSample(layerId) {
  if (layerId == null) return null;
  return samples.get(String(layerId)) || null;
}

/** Milliseconds since the last sample for `layerId`, or Infinity if absent. */
export function sliceSampleAgeMs(layerId, now = Date.now()) {
  const s = getSliceSample(layerId);
  return s ? now - s.at : Infinity;
}

/**
 * Classify and format one slicer tile's live drive readout.
 *
 * States:
 *   · `hidden`   — FX layer is toggled off
 *   · `waiting`  — no frame rendered for this slicer layer yet
 *   · `reduced`  — OS prefers-reduced-motion holds drive at rest
 *   · `peak`     — live drive >= SLICE_PEAK (reorders when Look arms reorder)
 *   · `driving`  — live drive active (SLICE_REST_EPS <= level < SLICE_PEAK)
 *   · `starved`  — audio source is listening, but firing no beats (distinguishable from broken)
 *   · `nosource` — no live audio/beat source (audio off)
 */
export function formatSliceDrive(sample, { now = Date.now(), visible = true } = {}) {
  if (!visible) {
    return {
      state: 'hidden',
      level: 0,
      pct: 0,
      text: 'drive — · layer off',
      title: 'FX layer is hidden — turn visibility on to run the slicer',
    };
  }
  if (!sample || typeof sample !== 'object') {
    return {
      state: 'waiting',
      level: 0,
      pct: 0,
      text: 'drive — · waiting',
      title: 'Slicer drive readout — waiting for first rendered frame',
    };
  }
  const level = clamp01(sample.level);
  const pct = Math.round(level * 100);
  const at = Number.isFinite(Number(sample.at)) ? Number(sample.at) : now;
  const stale = Boolean(sample.paused) || now - at > SLICE_DIAG_STALE_MS;
  const held = stale ? ' · held' : '';

  if (sample.reducedMotion) {
    return {
      state: 'reduced',
      level: 0,
      pct: 0,
      text: `drive 0% · reduced motion${held}`,
      title: 'OS reduced-motion preference holds slicer drive at rest',
    };
  }
  if (level >= SLICE_PEAK) {
    return {
      state: 'peak',
      level,
      pct,
      text: `drive ${pct}% · peak${held}`,
      title: 'Live slicer drive at peak (swaps strips when the Look arms reorder)',
    };
  }
  if (level >= SLICE_REST_EPS) {
    return {
      state: 'driving',
      level,
      pct,
      text: `drive ${pct}%${held}`,
      title: 'Live slicer drive level (0–100%)',
    };
  }
  if (sample.hasSource) {
    return {
      state: 'starved',
      level: 0,
      pct: 0,
      text: `drive 0% · starved${held}`,
      title: 'Audio source is listening, but quiet or compressed audio is firing no beats (effect is alive)',
    };
  }
  return {
    state: 'nosource',
    level: 0,
    pct: 0,
    text: `drive 0% · no audio${held}`,
    title: 'No live audio beat source — enable audio in STIMULI to drive the slicer',
  };
}
