// depthKey.mjs — WEAVE WV0 (#2898, epic #2903, spec docs/design/weave-spec.md §4): sleight's depth machinery, shared.
//
// Extracted byte-identical from engine/kernel/itemMorph.mjs (blendItems, #444/#626) so the live WEAVE (WV1/WV2) and
// sleight's play-timeline morph (#2868) use the same pieces instead of two copies:
//   · the SLIDING DEPTH KEY — draw order is array order (packInstanceData never re-sorts), so a list whose order
//     changes must change it continuously or overlapping items flip stacking in one frame (a z-fight). Each item
//     carries a key that slides from its from-rank to its to-rank and the list is STABLY sorted by it; the key reaches
//     pure to-rank by t = ORDER_SETTLE, so there is no flip at either end;
//   · the CENTRE-OUT WAVEFRONT — each item's distance from the list's centroid, normalized by the farthest.
// The beat-quantized 16th-note slots already live in engine/kernel/beatChoreo.mjs (choreoPlan / waveWindow), shared.
// Pure arithmetic, no draws, no clock: the expressions are exactly the ones blendItems used, so every morph is
// bit-for-bit what it was (pinned by depthKey.selfcheck.mjs and the existing itemMorph suites).

/** The eased t at which every depth key has reached its to-rank. */
export const ORDER_SETTLE = 0.9;

/** The depth-key weight at eased t: 0 = from order, 1 = to order (reached at ORDER_SETTLE). */
export function depthWeight(t) {
  return Math.min(1, t / ORDER_SETTLE);
}

/** The key sliding from `fromRank` to `toRank` at weight `w` (depthWeight). */
export function depthKey(fromRank, toRank, w) {
  return (1 - w) * fromRank + w * toRank;
}

/** Stable sort of `{ k, o }` entries by key, in place (ties keep emission order); returns the items `o`. */
export function sortByDepthKey(entries) {
  // Array.prototype.sort is stable: ties keep emission order.
  entries.sort((x, y) => x.k - y.k);
  return entries.map((e) => e.o);
}

/** The centre-out wavefront over a list: `ds[i]` = item i's distance from the list's centroid; `maxD` its maximum (≥ 1). */
export function wavefront(list) {
  const n = list.length;
  let cx = 0,
    cy = 0;
  for (const it of list) {
    const x = Number(it.x),
      y = Number(it.y);
    cx += Number.isFinite(x) ? x : 0;
    cy += Number.isFinite(y) ? y : 0;
  }
  cx /= n || 1;
  cy /= n || 1;
  const ds = new Array(n);
  let maxD = 0;
  for (let k = 0; k < n; k++) {
    const x = Number(list[k].x),
      y = Number(list[k].y);
    const d = Math.hypot(Number.isFinite(x) ? x - cx : 0, Number.isFinite(y) ? y - cy : 0);
    ds[k] = d;
    if (d > maxD) maxD = d;
  }
  return { ds, maxD: maxD || 1 };
}
