/**
 * waypoints.mjs — marks that travel through a list of points (#2980; HYPE's HTween waypoints), on the play timeline.
 *
 * A glide on the timeline may have STOPS. At 0 a mark goes straight to its new place, as ever. With stops the whole
 * picture gathers and passes through that many points of the stage on its way, slowing at each one, and opens out into
 * the new picture. The points are dealt from the glide's own seed, so the same take plays the same way every time.
 *
 * Pure: numbers in, numbers out.
 */

/** The most stops a glide can make. */
export const STOPS_MAX = 3;
/** How large the picture is while it passes a point, against its real size. Choice for Matt. */
export const STOP_GATHER = 0.42;
/** Each stop lengthens the glide by this share of the MIX, or the marks would have to rush. Choice for Matt. */
export const STOP_TIME = 0.5;
/** How far a mark slows at a stop: 0 = passes at full speed, 1 = stands still for a moment. */
const STOP_REST = 0.7;

export const sanitizeStops = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(STOPS_MAX, n)) : 0;
};

// The points a stop may use, as shares of the stage: the four crossings of its thirds, in order round the stage.
const THIRDS = [
  [1 / 3, 1 / 3],
  [2 / 3, 1 / 3],
  [2 / 3, 2 / 3],
  [1 / 3, 2 / 3],
];

/** A glide's own seed: the layer's, and which picture it leaves for which, so one change after another takes another route. */
export const glideSeed = (seed, from, to) => {
  let h = (seed >>> 0) ^ 2166136261;
  for (const c of `${from}>${to}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};
/** The marks a glide that interrupts a tour starts from: one still waiting to appear, or already gone, is not among them. */
export const onStage = (items) => (items || []).filter((it) => Number(it.scale) !== 0 && Number(it.alpha) !== 0);

/**
 * The stops of one glide: `[[x, y], ...]` in stage px. They go round the stage from a corner and in a direction the seed
 * picks, so the marks sweep and never double back. A mirrored picture (`mirrored`) keeps to its middle axis, so it stays
 * a mirror image all the way.
 */
export function dealStops(n, seed, w, h, mirrored = false) {
  const count = sanitizeStops(n);
  const s = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) ^ 0x2545f491;
  const from = (s >>> 7) & 3;
  const step = (s >>> 13) & 1 ? 1 : 3;
  const out = [];
  for (let k = 0; k < count; k++) {
    const [px, py] = THIRDS[(from + k * step) & 3];
    out.push(mirrored ? [w / 2, h / 2] : [px * w, py * h]);
  }
  return out;
}

const smooth = (x) => x * x * (3 - 2 * x);

/** A mark on a tour is under way for this share of the glide; the rest is how far apart they set off. */
const TOUR_SHARE = 0.76;
/** The latest a mark sets off on a straight glide (0.55, on a WASH wave) still leaves in its turn on a tour. */
const TOUR_LAG = (1 - TOUR_SHARE) / 0.55;
/**
 * A mark's own progress on a tour: `raw` is the glide's plain clock (0..1) and `delay` when the mark would set off on a
 * straight glide (0 to 0.55). A tour needs most of the glide to travel in, so the marks leave closer together.
 */
export function tourProgress(raw, delay) {
  const from = Math.min(1 - TOUR_SHARE, Math.max(0, delay) * TOUR_LAG);
  return Math.max(0, Math.min(1, (raw - from) / TOUR_SHARE));
}
/** On a tour new marks open up as the travellers come home, and marks that leave go while the rest set off. */
export const tourArrival = (raw, delay) =>
  Math.max(0, Math.min(1, (raw - 0.66 - Math.min(0.1, Math.max(0, delay) * 0.18)) / 0.24));
export const tourDeparture = (raw, delay) => Math.max(0, Math.min(1, (raw - Math.min(0.1, Math.max(0, delay))) / 0.4));
/** How far along its path a mark is at its own progress u: leaves softly, arrives softly. */
export const tourEase = smooth;

/**
 * Where a mark is at progress g (0..1, already eased) between (ax, ay) and (bx, by), through `stops`: `{ x, y, hx, hy }`,
 * the place and the way it is heading. The path is one smooth curve; g = 0 and g = 1 are the two ends exactly.
 */
export function throughStops(ax, ay, bx, by, g, stops, w, h) {
  const n = stops.length;
  if (g <= 0) return { x: ax, y: ay, hx: bx - ax, hy: by - ay };
  if (g >= 1) return { x: bx, y: by, hx: bx - ax, hy: by - ay };
  // the mark keeps its place in the picture at each stop, drawn in toward the point
  const at = (k) => {
    if (k <= 0) return [ax, ay];
    if (k > n) return [bx, by];
    const t = k / (n + 1);
    const [cx, cy] = stops[k - 1];
    return [cx + STOP_GATHER * (ax + (bx - ax) * t - w / 2), cy + STOP_GATHER * (ay + (by - ay) * t - h / 2)];
  };
  const pos = g * (n + 1);
  const seg = Math.min(n, Math.floor(pos));
  const raw = pos - seg;
  const v = raw + (smooth(raw) - raw) * STOP_REST; // slows into each stop and out of it
  const [p0, p1, p2, p3] = [at(seg - 1), at(seg), at(seg + 1), at(seg + 2)];
  // Catmull-Rom: passes every point, no corner at any of them
  const axis = (i) => {
    const m1 = (p2[i] - p0[i]) / 2;
    const m2 = (p3[i] - p1[i]) / 2;
    const v2 = v * v;
    const v3 = v2 * v;
    return [
      (2 * v3 - 3 * v2 + 1) * p1[i] + (v3 - 2 * v2 + v) * m1 + (3 * v2 - 2 * v3) * p2[i] + (v3 - v2) * m2,
      (6 * v2 - 6 * v) * p1[i] + (3 * v2 - 4 * v + 1) * m1 + (6 * v - 6 * v2) * p2[i] + (3 * v2 - 2 * v) * m2,
    ];
  };
  const [x, hx] = axis(0);
  const [y, hy] = axis(1);
  return { x, y, hx, hy };
}
