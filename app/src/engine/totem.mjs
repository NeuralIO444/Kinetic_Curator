// totem.mjs — TOTEM (#3022): a field of marks that drifts like cloud cover, and a shape that almost shows in it. Pure.
//
// The field is an even scatter (kernel/sample/totem.js) in three sheets, each crossing the stage its own way. The shape is a
// soft map laid over the stage. It never moves a wall in: where the map is high a mark is a little larger, stands a little
// closer to its neighbours, leans along the contour and warms towards one colour. Each sheet reads the map a little off from
// the others, so the shape is what the three of them add up to and has no edge of its own.
//
// LITERAL (0..1) turns all of it up together. At 0 there is only the field; at 1 the marks outside are gone and the shape
// reads as a poster. A pure function of the seconds and the dials: a mark fades or grows only as it travels, never at once.
import { insideShape } from './kernel/sample/fill.js';
import { totemSheet, TOTEM_MARGIN, TOTEM_SHEETS } from './kernel/sample/totem.js';

/** The share of the stage's height (and at most its width) the shape takes. */
const SPAN = 0.88;
/** Each sheet's way across the stage, px a second, on a 700 px high stage. */
const DRIFT = [
  [7, 2.2],
  [-4.5, 3.4],
  [2.6, -5],
];
/** How far each sheet reads the map off its place, in stage heights. */
const OFF = [
  [0, 0],
  [0.016, -0.011],
  [-0.014, 0.013],
];
/** The shape surfaces and sinks this slowly, by this share of LITERAL. */
const BREATH_SEC = 23;
const BREATH = 0.22;

/** The shape's colour: the warmest swatch there is. */
export function totemInk(swatches) {
  let best = null;
  for (const hex of swatches ?? []) {
    const n = parseInt(String(hex).slice(1, 7), 16);
    if (!Number.isFinite(n)) continue;
    const warmth = (n >> 16) - (n & 255) + 0.4 * ((n >> 8) & 255);
    if (!best || warmth > best.warmth) best = { hex, warmth };
  }
  return best?.hex ?? '#ffffff';
}

const NET_H = 72;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function blur(src, nw, nh, r) {
  let from = src;
  for (let pass = 0; pass < 2; pass++)
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const to = new Float32Array(nw * nh);
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++) {
          let s = 0;
          for (let k = -r; k <= r; k++) {
            const [a, b] = [x + k * dx, y + k * dy];
            if (a >= 0 && b >= 0 && a < nw && b < nh) s += from[b * nw + a];
          }
          to[y * nw + x] = s / (2 * r + 1);
        }
      from = to;
    }
  return from;
}

const maps = new Map();
/**
 * The shape as two nets over the stage, 0..1: `near` keeps its form, `wide` is where its pull is felt. Built once per shape and stage.
 * `shape` is an outline (engine/fillShape.mjs) or a brightness net of a picture (`{ key, w, h, net }`, net 0..1, row by row).
 */
export function totemMap(shape, w, h) {
  const key = `${shape.key}|${w}x${h}`;
  const hit = maps.get(key);
  if (hit) return hit;
  const nh = NET_H;
  const nw = Math.max(8, Math.round((NET_H * w) / h));
  const k = Math.min((SPAN * h) / shape.h, (SPAN * w) / shape.w);
  const [ox, oy] = [(w - shape.w * k) / 2, (h - shape.h * k) / 2];
  const raw = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const sx = (((x + 0.5) / nw) * w - ox) / k;
      const sy = (((y + 0.5) / nh) * h - oy) / k;
      if (sx < 0 || sy < 0 || sx >= shape.w || sy >= shape.h) continue;
      raw[y * nw + x] = shape.net
        ? shape.net.at[
            Math.floor((sy / shape.h) * shape.net.rows) * shape.net.cols + Math.floor((sx / shape.w) * shape.net.cols)
          ]
        : insideShape(shape.parts, sx + shape.x, sy + shape.y)
          ? 1
          : 0;
    }
  const box = [ox - 0.03 * h, oy - 0.03 * h, w - 2 * ox + 0.06 * h, h - 2 * oy + 0.06 * h];
  const out = { box, nw, nh, near: blur(raw, nw, nh, 1), wide: blur(raw, nw, nh, 5) };
  if (maps.size >= 8) maps.delete(maps.keys().next().value);
  maps.set(key, out);
  return out;
}

/** The net at a stage place given in 0..1, bilinear; 0 off the stage. */
function read(net, { nw, nh }, u, v) {
  const x = u * nw - 0.5;
  const y = v * nh - 0.5;
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const at = (a, b) => (a < 0 || b < 0 || a >= nw || b >= nh ? 0 : net[b * nw + a]);
  const [fx, fy] = [x - i, y - j];
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}

const wrap = (v, lo, span) => lo + ((((v - lo) % span) + span) % span);

/**
 * Drift the placed marks and let the shape through. Writes x, y, scale, rotation and alpha for this frame.
 * Returns `{ undo, warm }`: `undo` puts the cached places back; `warm[k]` (0..1) is how far mark k takes the shape's colour.
 */
export function applyTotem(soa, { shape, sec, w, h, literal, sense = 'shape', still = null }) {
  const map = totemMap(shape, w, h);
  const x0 = soa.x.slice(0, soa.n);
  const y0 = soa.y.slice(0, soa.n);
  const warm = new Float32Array(soa.n);
  const t = Number.isFinite(sec) ? sec : 0;
  const lit = clamp01(clamp01(literal) ** 0.8 * (1 - BREATH * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / BREATH_SEC))));
  const px = h / 700;
  // past the middle of the dial the sheets gather round the shape and their marks get finer, or a poster would be drawn with a handful
  const gather = sense === 'hole' ? 0 : 0.92 * smooth(0.3, 1, lit);
  const finer = 1 - 0.38 * smooth(0.3, 1, lit);
  const apart = 1 - 0.75 * smooth(0.3, 1, lit); // a rumor has three sheets that disagree, a poster is one picture
  const [bx, by, bw, bh] = map.box;
  const [mx, my] = [w * TOTEM_MARGIN, h * TOTEM_MARGIN];
  const bias = (net, u, v) => {
    const m = read(net, map, u, v);
    if (sense === 'hole') return 1 - m;
    return sense === 'outline' ? 4 * m * (1 - m) : m;
  };
  for (let k = 0; k < soa.n; k++) {
    const sheet = soa.index[k] % TOTEM_SHEETS;
    const own = totemSheet(soa.index[k]);
    let [x, y] = [x0[k], y0[k]];
    if (!still?.[k]) {
      const [vx, vy] = DRIFT[sheet];
      const sway = t * 0.11 + own * 6.283;
      x = wrap(x + (vx * t + Math.sin(sway) * 9) * px, -mx, w + 2 * mx);
      y = wrap(y + (vy * t + Math.cos(sway * 0.83) * 9) * px, -my, h + 2 * my);
    }
    // a mark is gone by the seam where it comes round, which the gathering can bring into sight
    const seam = Math.min(x + mx, w + mx - x, y + my, h + my - y) / (0.05 * h);
    x += (bx + (x / w) * bw - x) * gather;
    y += (by + (y / h) * bh - y) * gather;
    const u = x / w + (OFF[sheet][0] * apart * h) / w;
    const v = y / h + OFF[sheet][1] * apart;
    const m = bias(map.near, u, v);
    // closer together: a mark near the shape is drawn up its slope
    const e = 0.02;
    const gx = bias(map.wide, u + (e * h) / w, v) - bias(map.wide, u - (e * h) / w, v);
    const gy = bias(map.wide, u, v + e) - bias(map.wide, u, v - e);
    if (!still?.[k]) {
      const draw = lit * h * 0.5 * (1 - m);
      x += gx * draw;
      y += gy * draw;
    }
    soa.x[k] = x;
    soa.y[k] = y;
    // fewer outside: each mark has its own patience, and as LITERAL rises the impatient ones outside go first
    const stays = 1 - lit * (1 - smooth(0.08, 0.68, m)) * 1.12;
    const here = smooth(own - 0.3, own + 0.3, stays * 1.6 - 0.3);
    // and a mark on the shape's edge is smaller, or it would cover what is beside it: an eye, a gap between fingers
    const rim = Math.hypot(
      read(map.near, map, u + (e * h) / w, v) - read(map.near, map, u - (e * h) / w, v),
      read(map.near, map, u, v + e) - read(map.near, map, u, v - e),
    );
    const edge = 1 - 0.55 * smooth(0.3, 1, lit) * smooth(0.1, 0.6, rim);
    const size = finer * edge * (1 + lit * 0.5 * (m - 0.35)) * (0.55 + 0.45 * here);
    soa.scale[k] *= size;
    soa.scaleY[k] *= size;
    soa.alpha[k] *= here * smooth(0, 1, seam);
    // along the contour, most where the slope is
    const slope = Math.hypot(gx, gy);
    if (slope > 1e-4) {
      const along = (Math.atan2(gy, gx) * 180) / Math.PI + 90;
      const turn = ((((along - soa.rotation[k]) % 180) + 270) % 180) - 90;
      soa.rotation[k] += turn * Math.min(1, slope * 3) * lit;
    }
    warm[k] = 0.6 * clamp01(lit * 1.5) * smooth(0.15, 0.8, m);
  }
  return {
    warm,
    undo: () => {
      soa.x.set(x0);
      soa.y.set(y0);
    },
  };
}
