// living.mjs — LIVING as a layout: marks strung along winding lines that drift and reconnect. Pure.
//
// The lines are where a smooth field is zero. The field is a sum of plane waves of nearly one length, each sliding slowly its
// own way, so the lines keep an even distance and wander like cords in a cell. A mark has a home on an even scatter
// (kernel/sample/totem.js) and stands at the nearest point of the nearest line, turned along it. Where two lines are as near as
// each other, or a line is about to break and join its neighbour, the nearest point can change at once: there a mark has
// already shrunk to nothing, so it never jumps in sight.
//
// A pure function of the seconds and the seed: a still, a take and a scrub all find the same frame.
import { rngForChannel } from './kernel/rng.js';
import { TOTEM_MARGIN } from './kernel/sample/totem.js';

const WAVES = 11;
/** Marks sit this far apart along a line, in stage heights. More marks do not crowd a line, they make the lines finer. */
const STEP = 0.019;
/** Marks nearer than this along a line push apart: wider than STEP, for the marks that are out of sight leave room. */
const ROOM = 0.03;
/** The distance between waves, in stage heights, for any COUNT. */
const FINEST = 0.15;
const WIDEST = 0.75;
/** How fast a wave slides, radians a second: the slowest and the spread. */
const SLIDE = [0.05, 0.07];
/** A mark whose line is further from home than this share of a wave is on its way to another line, and is not seen. */
const REACH = 0.21;
const REACH_FADE = 0.09;
/** How much of home's height the field must keep on the far side of home for a mark to stand at full size. */
const ALONE = 0.5;
/** Where that is asked: behind home and to both sides, as turns of the way to the line. */
const AWAY = [
  [-1.4, 0],
  [-0.1, 1.25],
  [-0.1, -1.25],
];
const SPREAD_ROUNDS = 3;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (v) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

const fields = new Map();
/** The waves for a seed, in units of the wave number: direction x, y, start, speed. */
function wavesOf(seed, seedOffsets) {
  const key = `${seed >>> 0}|${seedOffsets?.spatial || 0}`;
  let at = fields.get(key);
  if (!at) {
    const rng = rngForChannel(seed, 'fill', seedOffsets);
    at = new Float64Array(WAVES * 4);
    for (let j = 0; j < WAVES; j++) {
      const a = (2 * Math.PI * (j + rng() * 0.9)) / WAVES;
      const k = 0.88 + 0.24 * rng();
      at[j * 4] = k * Math.cos(a);
      at[j * 4 + 1] = k * Math.sin(a);
      at[j * 4 + 2] = 2 * Math.PI * rng();
      at[j * 4 + 3] = (rng() < 0.5 ? -1 : 1) * (SLIDE[0] + SLIDE[1] * rng());
    }
    if (fields.size > 16) fields.clear();
    fields.set(key, at);
  }
  return at;
}

/** The wave length, px, that lets `count` marks fill the lines of a w × h stage. */
export function livingWave(count, w, h) {
  const area = (1 + 2 * TOTEM_MARGIN) ** 2 * w * h;
  // the zero lines of such a field measure k / (2√2) for each px² of stage
  const k = (2 * Math.SQRT2 * Math.max(1, count) * STEP * h) / area;
  return clamp((2 * Math.PI) / k, FINEST * h, WIDEST * h);
}

/**
 * Stand every mark on its line. Writes x, y, rotation and scale for this frame; `undo` puts the cached places back.
 * A mark in `still` keeps its home.
 */
export function applyLiving(soa, { seed, seedOffsets, sec, count, w, h, still = null }) {
  const n = soa.n;
  const x0 = soa.x.slice(0, n);
  const y0 = soa.y.slice(0, n);
  const wave = livingWave(count, w, h);
  const k = (2 * Math.PI) / wave;
  const waves = wavesOf(seed, seedOffsets);
  const t = Number.isFinite(sec) ? sec : 0;
  const norm = 1 / Math.sqrt(WAVES / 2);
  const at = [0, 0, 0]; // the field and its slope, the slope in units of k
  const read = (x, y) => {
    let [f, gx, gy] = [0, 0, 0];
    for (let j = 0; j < waves.length; j += 4) {
      const u = k * (waves[j] * x + waves[j + 1] * y) + waves[j + 2] + waves[j + 3] * t;
      const s = Math.sin(u);
      f += Math.cos(u);
      gx -= waves[j] * s;
      gy -= waves[j + 1] * s;
    }
    at[0] = f * norm;
    at[1] = gx * norm;
    at[2] = gy * norm;
  };
  const X = Float64Array.from(x0);
  const Y = Float64Array.from(y0);
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  const size = new Float64Array(n);
  const slope = new Float64Array(n);
  /** One step down to the line, no longer than `most`. */
  const step = (i, most) => {
    const g2 = at[1] * at[1] + at[2] * at[2] + 0.05;
    let sx = (-at[0] * at[1]) / g2 / k;
    let sy = (-at[0] * at[2]) / g2 / k;
    const m = Math.hypot(sx, sy);
    if (m > most) {
      sx *= most / m;
      sy *= most / m;
    }
    X[i] += sx;
    Y[i] += sy;
    read(X[i], Y[i]);
  };
  const aim = (i) => {
    const g = Math.hypot(at[1], at[2]) || 1e-6;
    tx[i] = -at[2] / g;
    ty[i] = at[1] / g;
    return g;
  };
  for (let i = 0; i < n; i++) {
    read(X[i], Y[i]);
    const sure = ease((Math.hypot(at[1], at[2]) - 0.18) / 0.35); // flat ground: which line is nearest is anyone's guess
    const f0 = at[0];
    for (let s = 0; s < 4; s++) step(i, wave * 0.12);
    const g = aim(i);
    const on = 1 - Math.min(1, Math.abs(at[0]) / g / 0.25);
    const far = Math.hypot(X[i] - x0[i], Y[i] - y0[i]) / wave;
    // the other ways from home, a little further: were a line as near there, the mark could change its mind
    const dx = X[i] - x0[i];
    const dy = Y[i] - y0[i];
    let left = 1; // how much of home's height the field keeps, at the least
    for (const [a, b] of AWAY) {
      read(x0[i] + a * dx - b * dy, y0[i] + a * dy + b * dx);
      left = Math.min(left, at[0] / (f0 || 1e-9));
    }
    const alone = ease(left / ALONE);
    size[i] = sure * on * alone * ease((REACH - far) / REACH_FADE);
  }
  spread({ n, X, Y, tx, ty, size, near: ROOM * h, w, h }, (i) => {
    read(X[i], Y[i]);
    step(i, wave * 0.05);
    slope[i] = aim(i);
  });
  for (let i = 0; i < n; i++) {
    if (still?.[i]) continue;
    size[i] *= ease((slope[i] - 0.2) / 0.35); // a line about to break here
    soa.x[i] = X[i];
    soa.y[i] = Y[i];
    soa.rotation[i] = (Math.atan2(ty[i], tx[i]) * 180) / Math.PI;
    soa.scale[i] *= size[i];
    soa.scaleY[i] *= size[i];
  }
  return {
    undo: () => {
      soa.x.set(x0);
      soa.y.set(y0);
    },
  };
}

/** Marks that crowd each other push apart along their line, softly, so a push never turns round at once. */
function spread({ n, X, Y, tx, ty, size, near, w, h }, settle) {
  const across = near * 0.5;
  const cols = Math.ceil((w * 1.6) / near) + 2;
  const rows = Math.ceil((h * 1.6) / near) + 2;
  const cellOf = (i) =>
    clamp(Math.floor((X[i] + 0.3 * w) / near) + 1, 1, cols - 2) +
    cols * clamp(Math.floor((Y[i] + 0.3 * h) / near) + 1, 1, rows - 2);
  const first = new Int32Array(cols * rows);
  const next = new Int32Array(n);
  const push = new Float64Array(n);
  for (let round = 0; round < SPREAD_ROUNDS; round++) {
    first.fill(-1);
    for (let i = n - 1; i >= 0; i--) {
      const c = cellOf(i);
      next[i] = first[c];
      first[c] = i;
    }
    for (let i = 0; i < n; i++) {
      push[i] = 0;
      const c = cellOf(i);
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++)
          for (let j = first[c + a + b * cols]; j >= 0; j = next[j]) {
            if (j === i) continue;
            const dx = X[i] - X[j];
            const dy = Y[i] - Y[j];
            const off = Math.abs(dy * tx[i] - dx * ty[i]);
            const along = dx * tx[i] + dy * ty[i];
            const d = Math.abs(along);
            if (off >= across || d >= near) continue;
            push[i] += (along / (d + 0.65 * near)) * (1 - d / near) * near * 0.4 * size[j] * (1 - off / across) ** 2;
          }
    }
    for (let i = 0; i < n; i++) {
      const m = clamp(push[i], -near * 0.2, near * 0.2);
      X[i] += tx[i] * m;
      Y[i] += ty[i] * m;
      settle(i);
    }
  }
}
