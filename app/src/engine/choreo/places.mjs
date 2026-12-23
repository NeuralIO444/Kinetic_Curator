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

/** Every mark at its own bearing, on one ring. */
function ring(marks, { unitPx }) {
  const bearing = (m) => Math.atan2(m.y, m.x) / TAU + 0.5;
  const even = evenOut(marks.map(bearing));
  return (m) => {
    const a = (even(bearing(m)) - 0.5) * TAU;
    const out = 0.36 * unitPx * Math.min(1, Math.hypot(m.x, m.y) / (0.06 * unitPx)); // the very middle has no bearing: it stays
    return { x: out * Math.cos(a), y: out * Math.sin(a) };
  };
}
/** One long wave from side to side. */
function wave(marks, { W, unitPx }) {
  const along = (m) => m.x / W + 0.5;
  const even = evenOut(marks.map(along));
  return (m) => {
    const u = even(along(m));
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
