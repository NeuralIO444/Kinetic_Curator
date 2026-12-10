// riftShear.mjs — #1183 rift slice 1: the TEAR as a place the marks react to.
//
// "The tear is a place marks react to (they shift or split near it), not only a look over the top"
// (Matt, 2026-10-08). The FX layer's tear effect shears the finished picture row by row: band noise
// along Y, X-only displacement. This module is the marks' half of that: a mark standing in a tear
// band is moved sideways by the SAME amount the shader moves the picture there, so the marks tear
// with the image instead of sliding under it.
//
// Slice 2 (#2474, Matt's ruling 2 of 3, 2026-12-09) is the sentence's other half — the SPLIT: a
// mark crossing a band boundary divides in two at the band (riftSplitPieces / riftSplitMap /
// expandRiftSplits, below). The shear above is unchanged; a split mark simply never takes the
// centre shear, because each of its pieces takes its own band's.
//
// The maths mirrors gl/effects/fxShaders.mjs FX_TEAR_FS exactly:
//   np = (u * 8 + 95.9, v * bands + 49.7);  n = vnoise(np);  dx = (n - 0.5) * amount * 4 / 1000  (in uv)
// The shader samples the source at uv + dx, so the picture's content appears moved by -dx; a mark
// is moved by -dx * W. v is the GL row coordinate (y up): v = 1 - y / H for a scene y (y down).
// The noise is the chunk library's reference vnoise (the same function the chunk selfchecks pin
// against the GLSL), so the CPU and GPU agree up to float precision.
//
// Per frame, never accumulating (the kineme rule): the applier writes the presented x into the SoA
// and returns an undo that puts the placed values back. strength 0 is a hard gate — nothing runs.
// Pure: no clock, no randomness, no store, no GL.
import { refVnoise } from '../gl/effects/chunkReference.mjs';

const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** The shader's own offsets (FX_TEAR_FS): the noise-coordinate origin and the X frequency. */
export const TEAR_U_FREQ = 8;
export const TEAR_NP_X = 95.9;
export const TEAR_NP_Y = 49.7;

/**
 * The horizontal shear, in scene units, the tear applies to a mark at scene (x, y) — the amount the
 * MARK moves (opposite in sign to the shader's sample offset, since the picture moves by -dx).
 * `tear` = { bands, amount } (sanitized tear params). Pure function of position: same x, y → same shear.
 */
export function riftShearAt(x, y, tear, W, H) {
  if (!tear || !(W > 0) || !(H > 0)) return 0;
  const bands = Number(tear.bands);
  const amount = Number(tear.amount);
  if (!(bands > 0) || !(amount > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const u = x / W;
  const v = 1 - y / H;
  const n = refVnoise(u * TEAR_U_FREQ + TEAR_NP_X, v * bands + TEAR_NP_Y);
  const dxUv = ((n - 0.5) * amount * 4) / 1000;
  return -dxUv * W;
}

/**
 * The tear's band boundaries as scene rows (y down), ascending: the rows where one band ends and
 * the next begins. The shader's band coordinate is v (y up) with boundaries at v = k / bands for
 * k = 1..bands−1; in scene rows, y = H·(1 − v).
 */
export function tearBandBoundaries(tear, H) {
  if (!tear || !(H > 0)) return [];
  const bands = Number(tear.bands);
  if (!(bands > 1) || !Number.isFinite(bands)) return [];
  const out = [];
  for (let k = bands - 1; k >= 1; k--) out.push(H * (1 - k / bands));
  return out;
}

/**
 * How a mark divides at the tear's band boundaries — #2474 rift slice 2 (Matt's ruling 2 of 3 on
 * #2474, 2026-12-09): a mark CROSSING a band boundary divides in two at the band; two marks live
 * on where there was one (a mark crossing two boundaries divides in three — the same law, once
 * per crossing). "Parting along the band" was considered and not chosen — that is the shear's
 * behaviour, slice 1. Returns null when no boundary crosses the mark's extent, else the pieces
 * in top-to-bottom order: `{ offFrac, share }` — offFrac is the piece centre's offset from the
 * mark's centre in units of the mark's height (so a later scale fold composes), share the
 * piece's fraction of the height. The extent is the mark's ink box: centre ± h/2.
 */
export function riftSplitPieces(y, h, tear, H) {
  if (!tear || !(H > 0) || !(h > 0) || !Number.isFinite(y)) return null;
  const top = y - h / 2;
  const bot = y + h / 2;
  const cuts = tearBandBoundaries(tear, H).filter((b) => b > top && b < bot);
  if (!cuts.length) return null;
  const edges = [top, ...cuts, bot];
  const pieces = [];
  for (let j = 0; j + 1 < edges.length; j++) {
    pieces.push({
      offFrac: ((edges[j] + edges[j + 1]) / 2 - y) / h,
      share: (edges[j + 1] - edges[j]) / h,
    });
  }
  return pieces;
}

/**
 * The per-slot split map for a placed SoA: an array aligned with the SoA holding each mark's
 * pieces (riftSplitPieces) or null — or null overall when no mark splits. A mark's height is
 * its ink box, 100 × scaleY (the scene contract's central cell box — the full quad is ±100
 * units, the ink lives in the middle hundred; the presence audit's measure). Marks pinned
 * still never split: the artist's pin holds the whole mark, as it holds it against the shear.
 */
export function riftSplitMap(soa, tear, H, stillMarks = null) {
  if (!soa || !tear || !(H > 0)) return null;
  let out = null;
  for (let k = 0; k < soa.n; k++) {
    if (stillMarks && stillMarks[k] === 1) continue;
    const h = 100 * (soa.scaleY ? soa.scaleY[k] : soa.scale[k]);
    const pieces = riftSplitPieces(soa.y[k], h, tear, H);
    if (pieces) {
      if (!out) out = new Array(soa.n).fill(null);
      out[k] = pieces;
    }
  }
  return out;
}

/**
 * Expand built items at the marks the split claims: each claimed item is replaced by its
 * pieces. Piece 0 keeps the item's key — the morph pairing and the cast list's marks count
 * keep their one anchor per placed mark — and further pieces carry `rift-<key>-<j>`. Each
 * piece is centred on its part of the mark, scaled to its share of the height, and sheared by
 * ITS OWN band's shear (a split mark never takes the centre shear: the caller skips it in
 * applyRiftShear). Items the split does not claim pass through by reference; the input items
 * are never mutated, and the same array returns when nothing is claimed.
 */
export function expandRiftSplits(items, splitsByItem, tear, W, H, strength) {
  if (!items || !splitsByItem || !splitsByItem.size || !tear) return items;
  const s = clamp01(strength);
  let any = false;
  for (const item of items) {
    if (splitsByItem.has(item)) {
      any = true;
      break;
    }
  }
  if (!any) return items;
  const out = [];
  for (const item of items) {
    const pieces = splitsByItem.get(item);
    if (!pieces) {
      out.push(item);
      continue;
    }
    const scaleY = item.scaleY ?? item.scale;
    const h = 100 * scaleY;
    for (let j = 0; j < pieces.length; j++) {
      const y = item.y + pieces[j].offFrac * h;
      out.push({
        ...item,
        x: item.x + riftShearAt(item.x, y, tear, W, H) * s,
        y,
        scaleY: scaleY * pieces[j].share,
        key: j === 0 ? item.key : `rift-${item.key}-${j}`,
      });
    }
  }
  return out;
}

/**
 * Shear the placed marks with the tear. `strength` (0..1) is the layer's RIFT dial: at 1 a mark moves as far
 * as the picture does, at 0 not at all. Marks pinned still (`stillMarks[k] === 1`) stay where they are.
 * Returns an undo that restores the SoA's x, or null when nothing ran.
 */
export function applyRiftShear(soa, tear, W, H, strength, stillMarks = null) {
  const s = clamp01(strength);
  if (!soa || !tear || !(s > 0)) return null;
  const n = soa.n | 0;
  const idx = [];
  const ox = [];
  for (let k = 0; k < n; k++) {
    if (stillMarks && stillMarks[k] === 1) continue;
    const x = soa.x[k];
    const dx = riftShearAt(x, soa.y[k], tear, W, H) * s;
    if (dx === 0) continue;
    idx.push(k);
    ox.push(x);
    soa.x[k] = x + dx;
  }
  if (!idx.length) return null;
  return () => {
    for (let j = 0; j < idx.length; j++) soa.x[idx[j]] = ox[j];
  };
}
