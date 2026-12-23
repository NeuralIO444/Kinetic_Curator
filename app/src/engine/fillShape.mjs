// fillShape.mjs — which mark the FILL layout fills, and its outline (#2980; HYPE's HShapeLayout). Pure.
//
// Matt's ruling (2026-12-22): uploaded marks first, letters second and only the poem system's own. So with nothing chosen it
// is the newest mark the player uploaded; with none uploaded, a mark of the pool that has a clear inside, dealt by the seed.
import { insideShape } from './kernel/sample/fill.js';
import { svgOutlines } from './rebuildDecompose.js';
import { pictureShape } from './totemPicture.mjs';

/** An outline must hold at least this share of the box round it, or it is a line and not a shape. */
export const FILL_MIN_SHARE = 0.18;
/** And with its holes taken out, this share: a hairline ring has no room for marks. */
export const FILL_MIN_INSIDE = 0.12;
const INSIDE_NET = 24;
/** The most points an outline keeps; a finer upload is thinned, since the layout's cost grows with their square. */
export const FILL_MAX_POINTS = 900;
/** Marks are drawn on a 100-unit box; an outline smaller than this across is a speck. */
const MIN_SPAN = 12;
const CACHE_MAX = 4096; // more than the whole library: a smaller one is emptied and refilled on every frame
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

const pointsIn = (parts) => parts.reduce((s, p) => s + p.rings.reduce((q, r) => q + r.length, 0), 0);
/** Points closer than `step` to the last one kept are dropped. */
const thinRing = (ring, step) => {
  const out = [];
  for (const p of ring) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) out.push(p);
  }
  return out;
};
/** An outline within FILL_MAX_POINTS: unchanged when it fits, else thinned, then its largest parts only. */
function thinned(parts) {
  let out = parts;
  for (let step = 0.25; pointsIn(out) > FILL_MAX_POINTS && step <= 4; step *= 2)
    out = parts
      .map((p) => ({ ...p, rings: p.rings.map((r) => thinRing(r, step)).filter((r) => r.length >= 3) }))
      .filter((p) => p.rings.length);
  if (pointsIn(out) <= FILL_MAX_POINTS) return out;
  const size = (p) => Math.max(...p.rings.map((r) => Math.abs(ringArea(r))));
  let left = FILL_MAX_POINTS;
  return [...out].sort((a, b) => size(b) - size(a)).filter((p) => (left -= pointsIn([p])) >= 0);
}

/** The share of the outline's box that is really inside it, counted on a fixed net. */
const insideShare = (parts, x, y, w, h) => {
  let c = 0;
  for (let a = 0; a < INSIDE_NET; a++)
    for (let b = 0; b < INSIDE_NET; b++)
      if (insideShape(parts, x + ((a + 0.5) / INSIDE_NET) * w, y + ((b + 0.5) / INSIDE_NET) * h)) c++;
  return c / INSIDE_NET ** 2;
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
  const parts = thinned(filled.length && sizeOf(filled) >= sizeOf(all) ? filled : all);
  let out = null;
  const pts = parts.flatMap((p) => p.rings.flat());
  if (pts.length) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = xs.reduce((a, b) => Math.min(a, b));
    const y = ys.reduce((a, b) => Math.min(a, b));
    const w = xs.reduce((a, b) => Math.max(a, b)) - x;
    const h = ys.reduce((a, b) => Math.max(a, b)) - y;
    const wide = Math.min(w, h) >= MIN_SPAN && sizeOf(parts) >= FILL_MIN_SHARE * w * h;
    if (wide && insideShare(parts, x, y, w, h) >= FILL_MIN_INSIDE)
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

/** A mark the player brought in themselves: not one the WET LAB made, nor one DAVIS assembled (a construct). */
const MADE_HERE = new Set(['wetlab', 'construct']);
export const isUploaded = (a) => typeof a?.id === 'string' && a.id.startsWith('user:') && !MADE_HERE.has(a.source);

/** The first `max` marks the FILL layout can fill, the player's own first (newest first), then the pool's. Reads no more marks than it needs. */
export function fillChoices(uploaded, pool, max = Infinity) {
  const own = (uploaded || []).filter(isUploaded).reverse();
  const seen = new Set(own.map((a) => a.id));
  const out = [];
  for (const a of [...own, ...(pool || []).filter((m) => !seen.has(m.id))]) {
    if (out.length >= max) break;
    if (outlineOf(a)) out.push(a);
  }
  return out;
}

/** TOTEM's shape when the player has brought in none: a plain standing column. */
export const COLUMN = Object.freeze({
  key: 'column',
  x: 0,
  y: 0,
  w: 34,
  h: 100,
  parts: [
    {
      evenOdd: false,
      rings: [
        Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          return [17 + 17 * Math.cos(a), (Math.sin(a) < 0 ? 17 : 83) + 17 * Math.sin(a)];
        }),
      ],
    },
  ],
});

/** The shape a layout reads, or null for one that reads none. TOTEM never takes a mark off the pool: with no upload it is the column. */
export function layoutShape(params, { uploaded = null, library = null, pool = null, seed = 0 }) {
  if (params.mode !== 'fill' && params.mode !== 'totem') return null;
  const own = params.mode === 'totem';
  const picture = own ? pictureShape(params.fillShape) : null; // #3022: a mark's outline is an outline, a picture a net
  if (picture) return picture;
  const picked = pickFillOutline({ chosen: params.fillShape, uploaded, library, pool: own ? null : pool, seed });
  return picked ?? (own ? COLUMN : null);
}

/**
 * The outline to fill: the chosen mark's (from the whole `library`, so switching it off keeps the shape), else the newest
 * uploaded one's, else one of the pool's: the seed's place in it, or the next one along that has an inside. Called every
 * frame, so it stops at the first mark that will do.
 */
export function pickFillOutline({ chosen = null, uploaded = null, library = null, pool = null, seed = 0 }) {
  if (chosen) {
    const a = [uploaded, library, pool].map((l) => l?.find((m) => m.id === chosen)).find(Boolean);
    const o = a && outlineOf(a);
    if (o) return o;
  }
  for (let i = (uploaded?.length || 0) - 1; i >= 0; i--) {
    const o = isUploaded(uploaded[i]) && outlineOf(uploaded[i]);
    if (o) return o;
  }
  const size = pool?.length || 0;
  const from = size ? ((hashStr('fill') ^ seed) >>> 0) % size : 0;
  for (let i = 0; i < size; i++) {
    const o = outlineOf(pool[(from + i) % size]);
    if (o) return o;
  }
  return null;
}
