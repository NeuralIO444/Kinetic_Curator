// Shared by scripts/scoreRebuilds.mjs (the B1 audit scorer) and scripts/bakeRebuilds.mjs (the B3 bake): which library
// marks count as complex, and the alpha IoU score of a rebuild against its original (#2630, #2632).
// DEV-ONLY: the rasteriser is @resvg/resvg-js (a devDependency), loaded on first use and imported by nothing under src/.
// If it is missing: `npm i --no-save @resvg/resvg-js`.
import { createRequire } from 'node:module';
import { renderRebuild, REBUILD_MAX_PIECES } from '../src/engine/rebuild.js';

/** Raster size of the scorer, px (spec docs/design/rebuild-spec.md §2: alpha IoU at 128 px). */
export const SCORE_SIZE = 128;
/** The bake's gate: a mark gets a rebuild only at or above this IoU (spec §3, a Choice for Matt). */
export const REBUILD_GATE = 0.9;

let resvg = null;
// No system fonts: the marks scored here draw no text, so the score must not depend on which fonts a machine has
// (it also makes a bake run in about a second instead of thirty; the scores are identical to the byte).
const Resvg = function (...a) {
  resvg ??= createRequire(import.meta.url)('@resvg/resvg-js').Resvg;
  return new resvg(a[0], { font: { loadSystemFonts: false } });
};

// renderRebuild caps at REBUILD_MAX_PIECES, as a record does. The audit scored uncapped pieces, so the scorer scores both.
export const renderAll = (pieces) => {
  let svg = '';
  for (let i = 0; i < pieces.length; i += REBUILD_MAX_PIECES)
    svg += renderRebuild(pieces.slice(i, i + REBUILD_MAX_PIECES));
  return svg;
};

// Drawn shapes = elements, or path subpaths, whichever is more: the library-cut measure (1 | 2-3 | 4+).
const SHAPE = /<(path|circle|rect|ellipse|polygon|polyline|line)\b/g;
export const shapeCount = (svg) =>
  Math.max(
    (svg.match(SHAPE) || []).length,
    (svg.match(/\sd="([^"]*)"/g) || []).reduce((s, d) => s + (d.match(/[Mm]/g) || []).length, 0),
  );
export const isComplex = (svg) => shapeCount(svg) >= 4;

/** A fragment in the 100-unit box → its alpha mask at SCORE_SIZE px. */
export const mask = (frag) => {
  const S = SCORE_SIZE;
  const s = frag.replace(/var\(--[a-z]+\)/g, '#000').replace(/url\(#[^)]*\)/g, '#000');
  const px = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${S}" height="${S}">${s}</svg>`,
  ).render().pixels;
  const m = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) m[i] = px[i * 4 + 3] > 96 ? 1 : 0;
  return m;
};

export const iou = (a, b) => {
  let i = 0;
  let u = 0;
  for (let k = 0; k < a.length; k++) {
    if (a[k] & b[k]) i++;
    if (a[k] | b[k]) u++;
  }
  return u ? i / u : 1;
};

/** The marks the audit and the bake look at: library marks that are not type, creatures or constructs. */
export const isMark = (a) => !a.id.startsWith('typ') && a.category !== 'creature' && a.category !== 'construct';
