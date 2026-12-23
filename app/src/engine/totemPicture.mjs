// totemPicture.mjs — a picture as TOTEM's shape (#3022). Pure.
//
// Only a small net of how much each place counts is kept, four bits a place. The file and its colours are not, but the net can be
// drawn as a small grey picture that a face or large letters can be read from, and it goes wherever the layout goes: say so where
// a picture is loaded.
// It is the `fillShape` param itself, `px:<cols>x<rows>:<base64>`, so a take, an undo and a project carry it like a seed.
import { TOTEM_PICTURE } from '../data/layout-modes.js';

/** The longer side of the net. TOTEM reads a shape on a net of 72 over the stage's height, so finer would not show. */
export const PICTURE_MAX = 56;
/** The picture is looked at this large, twice the net, and handed over twice as large again. */
const LOOK_MAX = 112;
/** Less difference than this between a picture and its own edge, and there is nothing in it to see. */
const FLAT = 0.06;

export const isPicture = (v) => typeof v === 'string' && v.startsWith('px:');

/** The pixels to hand to pictureNet for a picture of `w` by `h`: its own proportions, but never a sliver. */
export function pictureSize(w, h) {
  const side = (v) => 2 * Math.max(16, Math.round((v * LOOK_MAX) / Math.max(w, h)));
  return { w: side(w), h: side(h) };
}

const share = (list, q) => {
  const sorted = Float64Array.from(list).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

/** How much each place counts: `{ w, h, at }` at half the size of `rgba`, or null when there is nothing to see. */
function weigh(rgba, pw, ph) {
  const [w, h] = [pw >> 1, ph >> 1];
  const n = w * h;
  const light = new Float64Array(n);
  const solid = new Float64Array(n);
  for (let y = 0; y < h * 2; y++)
    for (let x = 0; x < w * 2; x++) {
      const p = (y * pw + x) * 4;
      const k = (y >> 1) * w + (x >> 1);
      const a = rgba[p + 3] / 255;
      solid[k] += a / 4;
      light[k] += (a * (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2])) / 1020;
    }
  if (solid.filter((a) => a < 0.5).length > 0.02 * n) return solid.some((a) => a >= 0.5) ? { w, h, at: solid } : null;

  const paper = share(
    light.filter((_, k) => k < w || k >= n - w || k % w === 0 || k % w === w - 1),
    0.5,
  );
  const inside = (i, size) => Math.min(1, (Math.min(i, size - 1 - i) + 0.5) / (0.1 * size));
  const fade = (k) => {
    const t = inside(k % w, w) * inside(Math.floor(k / w), h);
    return t * t * (3 - 2 * t);
  };
  let [up, down] = [0, 0];
  light.forEach((v, k) => {
    if (v > paper) up += (v - paper) * fade(k);
    else down += (paper - v) * fade(k);
  });
  const far = light.map((v) => Math.max(0, (up > down ? 1 : -1) * (v - paper)));
  const full = share(far, 0.95);
  const top = full > FLAT ? full : share(far, 0.999); // a small thing on a wide ground
  return top > FLAT ? { w, h, at: far.map((v, k) => Math.min(1, v / top) * fade(k)) } : null;
}

/** The first and last place that count along one side, with a little air; stray specks do not. */
function reach(size, sum) {
  const each = Array.from({ length: size }, (_, i) => sum(i));
  const all = each.reduce((a, b) => a + b, 0);
  let [run, lo, hi] = [0, 0, size];
  each.forEach((v, i) => {
    run += v;
    if (run < 0.01 * all) lo = i + 1;
    if (run <= 0.99 * all) hi = Math.min(size, i + 2);
  });
  const air = 0.03 * (hi - lo) + 1;
  return [Math.max(0, lo - air), Math.min(size, hi + air)];
}
const total = (n, f) => {
  let s = 0;
  for (let i = 0; i < n; i++) s += f(i);
  return s;
};

/**
 * The figure in a picture as a net, `{ cols, rows, at }`, `at` 0..1 row by row, or null for a picture with nothing to see.
 * `rgba` is `w` by `h` pixels (pictureSize). A picture with see-through parts (a logo) is where it is solid. Any other is where
 * it differs from its own edge, darker or lighter, whichever there is more of, and it fades out towards its frame so that the
 * frame never shows. The net is cut to the figure, since a photo has room round its subject and the shape should take the stage.
 */
export function pictureNet(rgba, w, h) {
  const seen = weigh(rgba, w, h);
  if (!seen) return null;
  const { at } = seen;
  const [x0, x1] = reach(seen.w, (x) => total(seen.h, (y) => at[y * seen.w + x]));
  const [y0, y1] = reach(seen.h, (y) => total(seen.w, (x) => at[y * seen.w + x]));
  const k = PICTURE_MAX / Math.max(x1 - x0, y1 - y0);
  const side = (v) => Math.min(PICTURE_MAX, Math.max(8, Math.round(v * k)));
  const [cols, rows] = [side(x1 - x0), side(y1 - y0)];
  // four looks a place, across and down
  const net = new Float32Array(cols * rows);
  for (let r = 0; r < rows * 4; r++)
    for (let c = 0; c < cols * 4; c++) {
      const x = Math.min(seen.w - 1, Math.floor(x0 + ((c + 0.5) / (cols * 4)) * (x1 - x0)));
      const y = Math.min(seen.h - 1, Math.floor(y0 + ((r + 0.5) / (rows * 4)) * (y1 - y0)));
      net[(r >> 2) * cols + (c >> 2)] += at[y * seen.w + x] / 16;
    }
  return { cols, rows, at: net };
}

/** The net as the param that travels. */
export function packPicture({ cols, rows, at }) {
  const q = (k) => Math.round(Math.min(1, Math.max(0, at[k] ?? 0)) * 15);
  let s = '';
  for (let k = 0; k < cols * rows; k += 2) s += String.fromCharCode((q(k) << 4) | q(k + 1));
  return `px:${cols}x${rows}:${btoa(s)}`;
}

const read = new Map();
/** The param as a shape TOTEM can lay over the stage (engine/totem.mjs totemMap), or null for anything else. */
export function pictureShape(value) {
  if (!isPicture(value)) return null;
  if (read.has(value)) return read.get(value);
  let out = null;
  const m = TOTEM_PICTURE.exec(value);
  const [cols, rows] = [Number(m?.[1]), Number(m?.[2])];
  if (m && cols >= 1 && rows >= 1 && cols <= PICTURE_MAX && rows <= PICTURE_MAX) {
    let s = '';
    try {
      s = atob(m[3]);
    } catch {
      s = '';
    }
    if (s.length === Math.ceil((cols * rows) / 2)) {
      const at = new Float32Array(cols * rows);
      for (let k = 0; k < at.length; k++) at[k] = ((s.charCodeAt(k >> 1) >> (k & 1 ? 0 : 4)) & 15) / 15;
      out = Object.freeze({ key: value, x: 0, y: 0, w: cols, h: rows, net: Object.freeze({ at, cols, rows }) });
    }
  }
  if (read.size >= 32) read.delete(read.keys().next().value);
  read.set(value, out);
  return out;
}
