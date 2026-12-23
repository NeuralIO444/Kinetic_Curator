// choreo/places.mjs — moves that take the whole stage into another layout and home again (#3060, step 5). Pure.
//
// Matt, 2026-12-23: the slide into another layout is "only as a persona move". So it is a move like any other: asked for
// through CHOREO, on its time path, big marks last. What differs is the reach: a mark leaves its place and stands
// somewhere else for a while, so the trip is the mark's PLACE, and the limit on its motion holds around it.
//
// Where a mark goes depends on where it stands and on how the others are spread, never on its rank in a list: two marks
// that pass each other on a layout that moves do not trade targets, and nothing jumps.
import { registerMove } from './moves.mjs';

const TAU = Math.PI * 2;
const BINS = 48;
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/**
 * How the values are spread: a function 0..1 → 0..1 that spaces them evenly. Each value is shared between the two bins it
 * stands between, so the function moves smoothly when a value does.
 */
export function evenOut(values) {
  const bins = new Float64Array(BINS);
  for (const v of values) {
    const x = clamp01(v) * (BINS - 1);
    const i = Math.min(BINS - 2, Math.floor(x));
    bins[i] += 1 - (x - i);
    bins[i + 1] += x - i;
  }
  const sum = new Float64Array(BINS + 1);
  for (let i = 0; i < BINS; i++) sum[i + 1] = sum[i] + bins[i];
  const all = sum[BINS] || 1;
  return (v) => {
    const x = clamp01(v) * BINS;
    const i = Math.min(BINS - 1, Math.floor(x));
    return (sum[i] + (sum[i + 1] - sum[i]) * (x - i)) / all;
  };
}

/** How much of a mark's own place stays in the new one: a line with some life in it, not a string of beads. */
const LOOSE = 0.16;

/**
 * The same for bearings, 0..1 round a circle: how far to turn each one so that they stand evenly. A bearing has no first
 * and no last, so the turn is counted from their own middle, and a mark that crosses the seam moves nobody else.
 * `weights` (0..1): how much each one counts.
 */
export function evenTurn(bearings, weights) {
  const bins = new Float64Array(BINS);
  let all = 0;
  bearings.forEach((b, k) => {
    const w = weights[k];
    const x = (((b % 1) + 1) % 1) * BINS;
    const i = Math.floor(x) % BINS;
    bins[i] += w * (1 - (x - Math.floor(x)));
    bins[(i + 1) % BINS] += w * (x - Math.floor(x));
    all += w;
  });
  if (!(all > 0)) return () => 0;
  const turn = new Float64Array(BINS); // at the start of each bin: the share of marks before it, less its own bearing
  for (let i = 1; i < BINS; i++) turn[i] = turn[i - 1] + (bins[i - 1] + bins[i]) / 2 / all - 1 / BINS;
  const mean = turn.reduce((a, v) => a + v, 0) / BINS;
  return (b) => {
    const x = (((b % 1) + 1) % 1) * BINS;
    const i = Math.floor(x) % BINS;
    return turn[i] + (turn[(i + 1) % BINS] - turn[i]) * (x - Math.floor(x)) - mean;
  };
}

/** A few marks are not a crowd to be spaced out: with fewer than this they mostly keep the spacing they have. */
const CROWD = 12;

/** Every mark at its own bearing, on one ring. */
function ring(marks, { unitPx }) {
  const bearing = (m) => Math.atan2(m.y, m.x) / TAU;
  // the very middle has no bearing: a mark there stays, and does not count in the spread
  const off = (m) => Math.min(1, Math.hypot(m.x, m.y) / (0.06 * unitPx));
  const even = evenTurn(marks.map(bearing), marks.map(off));
  const count = marks.reduce((n, m) => n + off(m), 0);
  const share = count / (count + CROWD);
  return (m) => {
    const b = bearing(m);
    const a = (b + share * even(b)) * TAU;
    const out = 0.36 * unitPx * off(m);
    return { x: out * Math.cos(a), y: out * Math.sin(a) };
  };
}
/** One long wave from side to side. */
function wave(marks, { W, unitPx }) {
  const along = (m) => m.x / W + 0.5;
  const even = evenOut(marks.map(along));
  const share = marks.length / (marks.length + CROWD);
  return (m) => {
    const at = clamp01(along(m));
    const u = at + share * (even(at) - at);
    return { x: (u - 0.5) * 0.84 * W, y: 0.24 * unitPx * Math.sin(u * 1.5 * TAU) };
  };
}

const loosely = (shape) => (marks, stage) => {
  const to = shape(marks, stage);
  return (m) => {
    const p = to(m);
    return { x: p.x + LOOSE * m.x, y: p.y + LOOSE * m.y };
  };
};

registerMove({ id: 'ring', says: 'The marks gather on one ring, stand there, and go home.', place: loosely(ring) });
registerMove({ id: 'wave', says: 'The marks line up along one wave, stand there, and go home.', place: loosely(wave) });
