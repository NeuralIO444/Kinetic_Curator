// disturbVerbs.mjs — PATTERN × dish, slice 2b (#1796): how each mode answers a dent.
//
// Spec: docs/design/pattern-dish-spec-2026-11-29.md, ruling 1 — per-mode reactions under one law. The ledger
// (disturbance.mjs) is shared accounting; this module is the answer each mode gives, drawn as a post-pass over the
// mode's own frame, tile by tile, only where the ground is dented:
//
//   SINK   (QUILT, BLOCKS, REWRITE) — the tile sinks into the ground: its colours lean toward the pattern's ground
//          swatch (the palette's darkest), deeper the harder it was pressed. Laid tiles and blocks are surfaces.
//   SHRINK (GLYPH, TIDES, PICTURE)  — the mark in the cell shrinks toward the cell's centre, the ground opening
//          around it. These modes are marks on a grid; a pressed mark gets small, a readout cell reads lower.
//   YIELD  (FIELD)                  — the field gives underfoot: the tile's content slides down inside the tile,
//          ground opening above it. A continuous field has no mark to shrink; it moves out of the way.
//
// The descriptor is the resolver's quantized ledger: { cols, rows, q } where q[i] is the tile's level in 1/QUANT
// steps (an integer 0..QUANT). Integer levels keep the frame cache key short and the pixels a pure function of it.
// Pure: no DOM, no clock. Level 0 everywhere = no descriptor = the mode's own frame, byte for byte.
import { parseHex } from './engine.js';
import { tileLayout } from './disturbanceStage.mjs';

/** Ledger levels are quantized to this many steps for drawing and caching (resolver side: quantizeDisturbance). */
export const DISTURB_QUANT = 32;
/** SINK: share of the way to the ground colour at full dent. */
export const SINK_DEPTH = 0.6;
/** SHRINK: share of the mark's size lost at full dent. */
export const SHRINK_DEPTH = 0.5;
/** YIELD: share of the tile's height the content slides down at full dent. */
export const YIELD_DEPTH = 0.3;

/** The verb each PATTERN mode answers with. */
export const DISTURB_VERB = Object.freeze({
  QUILT: 'sink',
  BLOCKS: 'sink',
  REWRITE: 'sink',
  GLYPH: 'shrink',
  TIDES: 'shrink',
  PICTURE: 'shrink',
  FIELD: 'yield',
  LIVING: 'yield', // the plain drawing only; the GPU's tissue takes no dents yet
});

/** A ledger's levels as the drawing descriptor; null when nothing is dented (the hard gate). */
export function quantizeDisturbance(ledger) {
  if (!ledger || !ledger.level) return null;
  let any = false;
  const q = new Array(ledger.level.length);
  for (let i = 0; i < q.length; i++) {
    const v = Math.round(ledger.level[i] * DISTURB_QUANT);
    q[i] = v > DISTURB_QUANT ? DISTURB_QUANT : v < 0 ? 0 : v;
    if (q[i] > 0) any = true;
  }
  return any ? { cols: ledger.cols, rows: ledger.rows, q } : null;
}

/** Well-formed descriptor with at least one dented tile, or null. */
export function sanitizeDisturb(d) {
  if (!d || !Number.isInteger(d.cols) || !Number.isInteger(d.rows) || d.cols < 1 || d.rows < 1) return null;
  if (!Array.isArray(d.q) || d.q.length !== d.cols * d.rows) return null;
  let any = false;
  for (const v of d.q) {
    if (!Number.isInteger(v) || v < 0 || v > DISTURB_QUANT) return null;
    if (v > 0) any = true;
  }
  return any ? d : null;
}

/** The frame cache key component: absent (empty array) for no descriptor. */
export function disturbKeyPart(d) {
  return d ? ['D', d.cols, d.rows, d.q.join('.')] : [];
}

/** The pattern's ground, packed RGBA (little-endian, alpha 255): the palette's darkest swatch, else its bg, else black. */
export function groundRgba(pal) {
  const sw = pal && Array.isArray(pal.swatches) ? pal.swatches : [];
  let best = null;
  let bestLum = Infinity;
  for (const hex of sw) {
    const [r, g, b] = parseHex(hex);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (l < bestLum) {
      bestLum = l;
      best = [r, g, b];
    }
  }
  if (!best) best = pal && typeof pal.bg === 'string' ? parseHex(pal.bg) : [0, 0, 0];
  return ((255 << 24) | (best[2] << 16) | (best[1] << 8) | best[0]) >>> 0;
}

/**
 * The colour the eye reads as the frame's background: the most frequent pixel, sampled on a fixed stride (ties go to
 * the first seen). SHRINK and YIELD open the ground to it — a GLYPH board on a coloured field opens to that field, not
 * to the palette's darkest swatch. Pure function of the pixels.
 */
export function dominantRgba(px, stride = 31) {
  const counts = new Map();
  let best = px.length ? px[0] : 0xff000000;
  let bestN = 0;
  for (let i = 0; i < px.length; i += stride) {
    const c = px[i];
    const k = (counts.get(c) || 0) + 1;
    counts.set(c, k);
    if (k > bestN) {
      bestN = k;
      best = c;
    }
  }
  return best >>> 0;
}

function mix(c, g, k) {
  // k in 0..1: share of the way from c to g, per channel; alpha kept from c
  const ik = 1 - k;
  const r = ((c & 0xff) * ik + (g & 0xff) * k + 0.5) | 0;
  const gg = (((c >>> 8) & 0xff) * ik + ((g >>> 8) & 0xff) * k + 0.5) | 0;
  const b = (((c >>> 16) & 0xff) * ik + ((g >>> 16) & 0xff) * k + 0.5) | 0;
  return ((c & 0xff000000) | (b << 16) | (gg << 8) | r) >>> 0;
}

/** Does this mode's verb open ground (SHRINK, YIELD) — i.e. does it need the frame's open colour? */
export function verbOpensGround(mode) {
  const v = DISTURB_VERB[mode] || 'sink';
  return v === 'shrink' || v === 'yield';
}

/**
 * Draw the mode's answer into `dst` (a copy of `src`, same w × h): every dented tile is redrawn from `src` by the
 * mode's verb. `ground` is what SINK leans toward (the pattern's ground swatch); SHRINK and YIELD open to `open`
 * (the frame's visible background, dominantRgba) — defaulting to `ground`.
 * Tiles sit where the mode draws them (disturbanceStage.tileLayout — the same geometry the ledger presses through):
 * GLYPH's centred board, square tiles from the top left elsewhere, the last row and column clipped.
 */
export function applyDisturbVerb(dst, src, w, h, mode, d, ground, open = ground) {
  const verb = DISTURB_VERB[mode] || 'sink';
  const lay = tileLayout(mode, d.cols, d.rows, w, h);
  for (let r = 0; r < d.rows; r++) {
    const y0 = Math.max(0, Math.round(lay.y0 + r * lay.th));
    const y1 = Math.min(h, Math.round(lay.y0 + (r + 1) * lay.th));
    if (y0 >= h) break;
    if (y1 <= y0) continue;
    for (let c = 0; c < d.cols; c++) {
      const qv = d.q[r * d.cols + c];
      if (!qv) continue;
      const level = qv / DISTURB_QUANT;
      const x0 = Math.max(0, Math.round(lay.x0 + c * lay.tw));
      const x1 = Math.min(w, Math.round(lay.x0 + (c + 1) * lay.tw));
      if (x1 <= x0) continue;
      if (verb === 'sink') {
        const k = SINK_DEPTH * level;
        for (let y = y0; y < y1; y++) {
          const row = y * w;
          for (let x = x0; x < x1; x++) dst[row + x] = mix(src[row + x], ground, k);
        }
      } else if (verb === 'shrink') {
        const s = 1 - SHRINK_DEPTH * level;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        for (let y = y0; y < y1; y++) {
          const sy = Math.floor(cy + (y + 0.5 - cy) / s);
          const row = y * w;
          for (let x = x0; x < x1; x++) {
            const sx = Math.floor(cx + (x + 0.5 - cx) / s);
            dst[row + x] = sx < x0 || sx >= x1 || sy < y0 || sy >= y1 ? open : src[sy * w + sx];
          }
        }
      } else {
        // yield: content slides down by `shift` pixels inside the tile; ground opens above it
        const shift = Math.round(YIELD_DEPTH * level * (y1 - y0));
        for (let y = y0; y < y1; y++) {
          const sy = y - shift;
          const row = y * w;
          for (let x = x0; x < x1; x++) dst[row + x] = sy < y0 ? open : src[sy * w + x];
        }
      }
    }
  }
  return dst;
}
