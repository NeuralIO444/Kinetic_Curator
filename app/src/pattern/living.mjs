// living.mjs — LIVING: a pattern that is a tissue, not a grid. Two dyes react and spread (Gray-Scott), slow currents carry
// them, and the raised cords are lit from the side. Matt, 2026-12-23, on the rough clip: 👍.
//
// This file is the pure half: when each tissue is born and dies, its colours, its large slow noise, and a plain drawing of
// it for code that has no GPU (the ground colour under a mark). gl/livingGround.mjs is the half that grows it.
//
// A tissue has a history, and a still or a take must not depend on how the stage got there. So no tissue lives long: one
// starts every LIVING_EVERY seconds, from the seed and its own number, and grows over the last one behind a soft front.
// The picture at a time is the work of at most two short lives, always the same two.
import { lin2oklab, srgb2lin3 } from '../gl/filmCurve.mjs';

export const LIVING_DEFAULT_DENSITY = 10;
/** MIX: how thick the cords are. DRIFT: how hard the current pulls. HERO: how high they stand. */
export const LIVING_DEFAULT_MIX = 0.55;
export const LIVING_DEFAULT_DRIFT = 0.55;
export const LIVING_DEFAULT_HERO = 0.25;

/**
 * How fast its own clock runs against the stage's. Matt, 2026-12-23, on the first clip in the app: "Slower and calmer", so
 * growth, currents, colours and the front all run at half. Every time below this line is on the tissue's clock.
 */
export const LIVING_PACE = 0.5;
/** The tissue's clock for a track's: drift at 0 holds it still. */
export const livingTime = (drift, t) => (drift > 0 ? (Number(t) || 0) * LIVING_PACE : 0);

/** Reaction steps a second. */
export const LIVING_RATE = 300;
/** A tissue is born this long before it shows, starts to show every so often, and takes this long to cover the last one. */
export const LIVING_LEAD = 3;
export const LIVING_EVERY = 12;
export const LIVING_COVER = 9;

const mul = Math.imul;
/** One uint from three: the same bits in GLSL (LIVING_NOISE_GLSL). */
export function livingHash(x, y, s) {
  let h = (mul(x | 0, 0x27d4eb2d) ^ mul(y | 0, 0x165667b1) ^ mul(s | 0, 0x9e3779b1)) >>> 0;
  h = mul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = mul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
const fade = (f) => f * f * f * (f * (f * 6 - 15) + 10);
export function livingNoise(x, y, s) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [fade(x - ix), fade(y - iy)];
  const at = (a, b) => livingHash(ix + a, iy + b, s) / 4294967296;
  const top = at(0, 0) * (1 - u) + at(1, 0) * u;
  return top * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}
export function livingFbm(x, y, s) {
  let [amp, sum] = [0.5, 0];
  for (let i = 0; i < 4; i++) {
    sum += amp * livingNoise(x, y, s);
    [x, y] = [1.6 * x - 1.2 * y, 1.2 * x + 1.6 * y];
    amp *= 0.5;
  }
  return sum;
}
export const LIVING_NOISE_GLSL = `
uint kcHash(ivec2 p, int s) {
  uint h = (uint(p.x) * 0x27d4eb2du) ^ (uint(p.y) * 0x165667b1u) ^ (uint(s) * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}
float kcRand(ivec2 p, int s) { return float(kcHash(p, s) >> 8) / 16777216.0; }
float kcNoise(vec2 p, int s) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(kcRand(i, s), kcRand(i + ivec2(1, 0), s), f.x),
             mix(kcRand(i + ivec2(0, 1), s), kcRand(i + ivec2(1, 1), s), f.x), f.y);
}
float kcFbm(vec2 p, int s) {
  float a = 0.5, sum = 0.0;
  for (int i = 0; i < 4; i++) {
    sum += a * kcNoise(p, s);
    p = vec2(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y);
    a *= 0.5;
  }
  return sum;
}`;

/**
 * The tissues alive at a time: `{ under, over, cover }`. A tissue is `{ n, seed, steps }`. `cover` runs 0..1 as `over`
 * grows across `under`; with one alive, `under` is it and `over` is null.
 */
export function livingAt(seed, t) {
  const time = Math.max(0, Number(t) || 0);
  const run = (n) => ({
    n,
    seed: livingHash(n, 77, seed),
    steps: Math.floor((time - n * LIVING_EVERY + LIVING_LEAD) * LIVING_RATE),
  });
  const k = Math.floor(time / LIVING_EVERY);
  const age = time - k * LIVING_EVERY;
  if (k > 0 && age < LIVING_COVER) return { under: run(k - 1), over: run(k), cover: age / LIVING_COVER };
  // the next one is already growing, unseen
  const next = age >= LIVING_EVERY - LIVING_LEAD ? run(k + 1) : null;
  return { under: run(k), over: next, cover: 0 };
}

const hexRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex));
  const v = m ? parseInt(m[1], 16) : 0;
  return [v >> 16, (v >> 8) & 255, v & 255].map((c) => c / 255);
};
/** The palette's parts in the tissue: two valleys, two cords, one crest. sRGB, 0..1. */
export function livingColors(palette) {
  const all = [palette?.bg, ...(palette?.swatches ?? [])].filter((c) => typeof c === 'string');
  const seen = [...new Set(all.map((c) => c.toLowerCase()))].map((hex) => {
    const rgb = hexRgb(hex);
    const [L, a, b] = lin2oklab(srgb2lin3(rgb));
    return { rgb, L, C: Math.hypot(a, b) };
  });
  if (!seen.length) seen.push({ rgb: [0, 0, 0], L: 0, C: 0 }, { rgb: [1, 1, 1], L: 1, C: 0 });
  const byL = [...seen].sort((p, q) => p.L - q.L);
  const [low, high] = [byL[0], byL[byL.length - 1]];
  const rest = byL.filter((c) => c !== low && c !== high);
  const vivid = [...rest].sort((p, q) => q.C - p.C);
  const midA = vivid[0] ?? high;
  const midB = vivid[1] ?? midA;
  const low2 = rest.find((c) => c !== midA && c !== midB) ?? low;
  // the second valley stays near the first, or it would read as a cord
  const lowB = low.rgb.map((v, i) => v + (low2.rgb[i] - v) * 0.4);
  return { low: low.rgb, lowB, midA: midA.rgb, midB: midB.rgb, high: high.rgb };
}

/** The slow noise that decides which cord colour a place has, 0..1. The one the GPU draws. `x` is in stage heights. */
export const livingRegionSeed = (seed) => livingHash(1, 2, seed) & 0xffff;
export function livingRegion(seed, x, y, t) {
  const w = livingFbm(x * 1.1 + t * 0.05, y * 1.1 + t * 0.05, livingRegionSeed(seed));
  const s = Math.min(1, Math.max(0, (w - 0.35) / 0.3));
  return s * s * (3 - 2 * s);
}
const toHex = (rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** The drawing's plan, in the shape the other kinds' grids have. */
export function assignLiving(seed, density, mix, palette) {
  return { kind: 'living', seed, density, mix, colors: livingColors(palette), ground: palette?.bg };
}
/** What lies under a scene point: the cord colour there. `size` is about one cord's spacing. */
export function livingCellAt(grid, w, h, x, y, drift, t) {
  const time = livingTime(drift, t);
  const { midA, midB } = grid.colors;
  const near = livingRegion(grid.seed, x / h, y / h, time) > 0.5;
  const main = toHex(near ? midB : midA);
  const size = (w / 32) * (LIVING_DEFAULT_DENSITY / grid.density);
  return { main, colors: [main, toHex(grid.colors.high)], u: (x / size) % 1, v: (y / size) % 1, size };
}
/** The tissue without a GPU: its colours over the same slow noise, no cords. Uint32 RGBA pixels, top row first. */
export function rasterLiving(out, bw, bh, grid, drift, t) {
  const time = livingTime(drift, t);
  const { low, midA, midB, high } = grid.colors;
  const CELL = 4;
  for (let cy = 0; cy < bh; cy += CELL) {
    for (let cx = 0; cx < bw; cx += CELL) {
      const [x, y] = [(cx + CELL / 2) / bh, (cy + CELL / 2) / bh];
      const m = livingRegion(grid.seed, x, y, time);
      const k = (30 * grid.density) / LIVING_DEFAULT_DENSITY;
      const f = livingNoise(x * k, y * k, grid.seed & 0xffff);
      const v = Math.min(1, Math.max(0, (f - 0.35) / 0.3));
      const top = Math.max(0, f - 0.7) * 2;
      const rgb = [0, 1, 2].map((i) => {
        const mid = midA[i] + (midB[i] - midA[i]) * m;
        const c = low[i] + (mid - low[i]) * v;
        return Math.round((c + (high[i] - c) * top) * 255);
      });
      const px = ((255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]) >>> 0;
      for (let j = cy; j < Math.min(bh, cy + CELL); j++) out.fill(px, j * bw + cx, j * bw + Math.min(bw, cx + CELL));
    }
  }
  return out;
}
