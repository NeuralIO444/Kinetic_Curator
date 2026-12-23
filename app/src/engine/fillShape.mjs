// fillShape.mjs — which mark the FILL layout fills, and its outline (#2980; HYPE's HShapeLayout). Pure.
//
// Matt's ruling (2026-12-22): uploaded marks first, letters second and only the poem system's own. So with nothing chosen it
// is the newest mark the player uploaded; with none uploaded, a mark of the pool that has a clear inside, dealt by the seed.
import { svgOutlines } from './rebuildDecompose.js';

/** An outline must hold at least this share of the box round it, or it is a line and not a shape. */
export const FILL_MIN_SHARE = 0.18;
/** Marks are drawn on a 100-unit box; an outline smaller than this across is a speck. */
const MIN_SPAN = 12;
const CACHE_MAX = 64;
const cache = new Map();

const hashStr = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const ringArea = (r) => {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return s / 2;
};

/**
 * A mark's outline ready to fill, or null when it has no inside to fill:
 * `{ key, x, y, w, h, parts: [{ evenOdd, rings }] }`, the box in the mark's own units. Same object for the same markup.
 */
export function outlineOf(asset) {
  const svg = asset?.svg;
  if (typeof svg !== 'string' || !svg) return null;
  if (cache.has(svg)) return cache.get(svg);
  const all = svgOutlines(svg);
  const filled = all.filter((p) => p.filled);
  // a line drawing of a closed shape is filled inside its line, and so is a ring round smaller dots (an orbit)
  const sizeOf = (list) => list.reduce((s, p) => Math.max(s, ...p.rings.map((r) => Math.abs(ringArea(r)))), 0);
  const parts = filled.length && sizeOf(filled) >= sizeOf(all) ? filled : all;
  let out = null;
  const pts = parts.flatMap((p) => p.rings.flat());
  if (pts.length) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = xs.reduce((a, b) => Math.min(a, b));
    const y = ys.reduce((a, b) => Math.min(a, b));
    const w = xs.reduce((a, b) => Math.max(a, b)) - x;
    const h = ys.reduce((a, b) => Math.max(a, b)) - y;
    if (Math.min(w, h) >= MIN_SPAN && sizeOf(parts) >= FILL_MIN_SHARE * w * h)
      out = Object.freeze({ key: `${asset.id}:${hashStr(svg)}`, x, y, w, h, parts });
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(svg, out);
  return out;
}

/** The outline as SVG path data, one entry per part, for a picture of it (the SHAPE picker). */
export const outlinePaths = (o) =>
  (o?.parts || []).map((p) => ({
    d: p.rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`).join(''),
    rule: p.evenOdd ? 'evenodd' : 'nonzero',
  }));

/** A mark the player brought in themselves (not one the WET LAB made). */
export const isUploaded = (a) => typeof a?.id === 'string' && a.id.startsWith('user:') && a.source !== 'wetlab';

/** The marks the FILL layout can fill, the player's own first (newest first), then the pool's. */
export function fillChoices(uploaded, pool) {
  const own = (uploaded || []).filter((a) => isUploaded(a) && outlineOf(a)).reverse();
  const seen = new Set(own.map((a) => a.id));
  return [...own, ...(pool || []).filter((a) => !seen.has(a.id) && outlineOf(a))];
}

/** The outline to fill: the chosen mark's (from the whole `library`, so switching it off keeps the shape), else the newest uploaded one's, else one of the pool's, by the seed. */
export function pickFillOutline({ chosen = null, uploaded = null, library = null, pool = null, seed = 0 }) {
  if (chosen) {
    const a = [uploaded, library, pool].map((l) => l?.find((m) => m.id === chosen)).find(Boolean);
    const o = a && outlineOf(a);
    if (o) return o;
  }
  const own = (uploaded || []).filter((a) => isUploaded(a) && outlineOf(a));
  if (own.length) return outlineOf(own[own.length - 1]);
  const rest = (pool || []).filter((a) => outlineOf(a));
  return rest.length ? outlineOf(rest[((hashStr('fill') ^ seed) >>> 0) % rest.length]) : null;
}
