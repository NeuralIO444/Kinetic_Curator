// engine/rebuildPieces.js — Rebuild B4 (#2633; docs/design/rebuild-spec.md): a library mark with a committed rebuild
// record, as LIVE PIECES. Pure: no store, no clock, no GL, no data import (the records come in as arguments; the one
// reader of the committed data is engine/rebuildSource.js).
//
// The idea is the construct's own: a record of parts, each part a pool tile at a placement in the tile's 0..100 box,
// that engine/constructPieces.js, constructStage.js and gaitBreakup.js already expand, cap, pose and break up. A
// rebuild record becomes that same shape — `{ rebuild: true, parts: [{ asset, x, y, r: 0, s: 1 }] }` — so nothing
// downstream is re-derived: the join tree (nearest earlier piece), the release order, the shared piece budget and the
// rest/rejoin contract are the construct's.
//
//   · Each piece is a synthetic pool tile `rb:<id>#<k>`: the piece's kit markup, translated so its own PIVOT sits at the
//     centre of a 100-unit box. A part at (pivot − 50) with turn 0 and scale 1 then puts that centre exactly on the
//     pivot, so the piece's mark — and its burst scatter — start from where the piece stands in the mark.
//   · At rest the mark draws as its tile, untouched (constructPieceItems deals pieces only for a `moving` mark). The
//     pieces stand in the same places, so the swap to pieces and back never pops.
//   · The break-up is Matt's Option A (#2633, 2026-12-07): ONE fixed default gait, worn by any rebuilt mark, applied only
//     while the field signal is up. No new take field: the fold is the existing break-up fold (it rides the snapshot),
//     and the pieces are derived from the committed record plus the field, so a take replays.
import { renderRebuild, REBUILD_MAX_PIECES } from './rebuild.js';
import { markDriftDelta } from './dishFluidDrift.mjs';

/** Pool ids of a mark's pieces: `rb:<assetId>#<k>`. Nothing else in the pool starts `rb:`. */
export const RB_PREFIX = 'rb:';
export const rbPieceId = (assetId, k) => `${RB_PREFIX}${assetId}#${k}`;
export const isRbPieceId = (id) => typeof id === 'string' && id.startsWith(RB_PREFIX) && id.includes('#');

/**
 * The gait every rebuilt mark wears while the field is up. Only `release` and `rejoin` are read (gaitBreakup's
 * breakStructure): leaf-first, a quarter-beat stagger, burst out from the mark's centre, a one-and-a-half-beat
 * retraced rejoin. Taste values — listed as Choices for Matt.
 */
export const REBUILD_BREAK_GAIT = Object.freeze({
  release: Object.freeze({ order: 'leaf-first', stagger: 0.25, scatter: 'burst' }),
  rejoin: Object.freeze({ ease: 'outCubic', beats: 1.5, path: 'retrace' }),
});

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const r3 = (v) => Math.round(v * 1000) / 1000;
const rad = (d) => (d * Math.PI) / 180;

/** Where a piece pivots, in the mark's 0..100 box: its own centre (an arc: the middle of its sweep; a bar / petal: the
 *  middle of its tips; a triangle: its centroid). Null when the piece carries no usable numbers. */
export function piecePivot(p) {
  if (!p || typeof p !== 'object') return null;
  let x;
  let y;
  if (p.k === 'bar' || p.k === 'petal') {
    x = (p.x1 + p.x2) / 2;
    y = (p.y1 + p.y2) / 2;
  } else if (p.k === 'tri') {
    if (!Array.isArray(p.p) || p.p.length < 6) return null;
    x = (p.p[0] + p.p[2] + p.p[4]) / 3;
    y = (p.p[1] + p.p[3] + p.p[5]) / 3;
  } else if (p.k === 'arc') {
    const mid = rad((p.a0 + p.a1) / 2);
    x = p.x + p.r * Math.cos(mid);
    y = p.y + p.r * Math.sin(mid);
  } else {
    x = p.x;
    y = p.y;
  }
  return finite(x) && finite(y) ? { x: r3(x), y: r3(y) } : null;
}

/**
 * The synthetic pool tiles of one rebuild record, in piece order: `[{ id, category, weight, svg }]`. The svg is the
 * piece's kit markup (renderRebuild — the same sanitiser every record went through) translated onto the box centre.
 * A piece that cannot be placed or drawn leaves no tile, and the record then yields none at all (a mark is never
 * half-rebuilt): null.
 */
export function rebuildPieceTiles(assetId, record) {
  const pieces = record && Array.isArray(record.pieces) ? record.pieces : null;
  if (typeof assetId !== 'string' || !assetId || !pieces || !pieces.length || pieces.length > REBUILD_MAX_PIECES)
    return null;
  const tiles = [];
  for (let k = 0; k < pieces.length; k++) {
    const pv = piecePivot(pieces[k]);
    const body = renderRebuild([pieces[k]]);
    if (!pv || !body) return null;
    tiles.push({
      id: rbPieceId(assetId, k),
      category: 'rebuild',
      weight: 'medium',
      svg: `<g transform="translate(${r3(50 - pv.x)} ${r3(50 - pv.y)})">${body}</g>`,
      pivot: pv,
    });
  }
  return tiles;
}

/**
 * A rebuild record as the construct-shaped record the stage already deals: `{ rebuild: true, parts }`, one part per
 * piece. A part's box origin is the piece's pivot less half the box, so the part's centre is the pivot (turn 0, scale 1).
 * Null when the record yields no tiles. (`rebuild: true` is what lets constructPieces take up to REBUILD_MAX_PIECES.)
 */
export function rebuildAsParts(assetId, record) {
  const tiles = rebuildPieceTiles(assetId, record);
  if (!tiles) return null;
  return {
    rebuild: true,
    parts: tiles.map((t) => ({ asset: t.id, x: r3(t.pivot.x - 50), y: r3(t.pivot.y - 50), r: 0, s: 1 })),
  };
}

/**
 * The source the stage reads: built once from `records` (asset id → committed record), memoised per mark.
 *   has(assetId)       a rebuilt mark?
 *   recordOf(assetId)  its construct-shaped record, or null
 *   svgEntries()       [[rb id, svg]] for every piece of every record — what the atlas baker is handed
 */
export function createRebuildSource(records) {
  const map = records instanceof Map ? records : new Map();
  const parts = new Map();
  const partsFor = (id) => {
    if (!parts.has(id)) parts.set(id, map.has(id) ? rebuildAsParts(id, map.get(id)) : null);
    return parts.get(id);
  };
  let entries = null;
  return {
    has: (id) => map.has(id) && partsFor(id) !== null,
    recordOf: (id) => (map.has(id) ? partsFor(id) : null),
    svgEntries() {
      if (!entries) {
        entries = [];
        for (const [id, rec] of map) for (const t of rebuildPieceTiles(id, rec) || []) entries.push([t.id, t.svg]);
      }
      return entries;
    },
    get size() {
      return map.size;
    },
  };
}

/**
 * Is this stage mark a rebuilt library mark the field is breaking up right now? The signal is the construct's own: the
 * recorded fluid's lean at the mark's centre (markDriftDelta — over the matter floor, a magnet standing, PULL up).
 * No field, no record, or no signal → false, and the mark stays its tile.
 */
export const rebuildSignalAt = (source, field, item) =>
  !!field && !!item && source.has(item.assetId) && !!markDriftDelta(field, item.x, item.y);

/** The gait a rebuilt mark wears: the one fixed default, or null for any mark that is not rebuilt. */
export const rebuildGaitFor = (source, assetId) => (source.has(assetId) ? REBUILD_BREAK_GAIT : null);
