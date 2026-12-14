// bloomMath.mjs — #2736 TL2.1: the CPU reference for the `bloom` FX kind.
//
// The GL pass (gl/effects/fxShaders.mjs, FX_BLOOM_GLOW_FS / FX_BLOOM_FS) and this file are two statements of
// one law, and the selfcheck holds them together. Pure maths, no DOM, no GL.
//
// THE LAW (#2414's three rulings, spec §3 / §11):
//   1. Own pass. Halo is untouched; the two stack when a Look wants both.
//   2. Full chroma, never white, BY CONSTRUCTION. The glow carries its source's own chromaticity. It is added
//      in LINEAR LIGHT (light adds), and when the sum would leave the gamut it is scaled back along the ray
//      from black through the colour — the hue and the chroma ratios do not move. There is no per-channel
//      clip (halo's `min(lit, src.a)` is the real cause of the pastel wash) and no limiter after the fact.
//   3. Chroma-gated sources. Saturation decides which marks bloom: a mark whose OKLCH chroma is under `gate`
//      emits nothing, so grey and white marks do not bloom — but they RECEIVE bloom from coloured neighbours,
//      because the add lands on every pixel.
//
// All colour here is LINEAR sRGB, premultiplied by alpha, like the FX chain (gl/bridge/bridge.mjs, RGBA16F).

/** The OKLCH chroma span over which the gate opens, so a mark's edge fades in rather than switching. */
export const GATE_SOFT = 0.04;
/** Mip levels the composite reads (the glow base is 1/GLOW_DIV of the canvas). */
export const GLOW_DIV = 4;
export const GLOW_LEVELS = 7;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Linear sRGB -> Oklab (Ottosson). The same matrices as chunks.mjs kc_lin2oklab. */
export function linToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Oklab -> linear sRGB, the exact inverse. */
export function oklabToLin([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Linear sRGB (straight, not premultiplied) -> { L, C, h } with h in radians. */
export function linToOklch(rgb) {
  const [L, a, b] = linToOklab(rgb);
  return { L, C: Math.hypot(a, b), h: Math.atan2(b, a) };
}

/** The chroma gate weight, 0..1, of one straight linear colour. */
export function gateWeight(rgb, gate) {
  const g = Math.max(0, gate);
  return smoothstep(g, g + GATE_SOFT, linToOklch(rgb).C);
}

/**
 * The gated source of one premultiplied pixel: the pixel's own colour times the gate weight, so a coloured
 * mark emits itself, at its own chroma, and a grey or white one emits nothing.
 * @param {number[]} px premultiplied linear [r, g, b, a]
 * @returns {number[]} premultiplied linear [r, g, b, a]
 */
export function gateSource(px, gate) {
  const a = px[3];
  if (!(a > 1e-5)) return [0, 0, 0, 0];
  const w = gateWeight([px[0] / a, px[1] / a, px[2] / a], gate);
  return [px[0] * w, px[1] * w, px[2] * w, a * w];
}

/**
 * The per-level weights of the glow composite: one soft bump that reaches out to `radius` pixels. Level k of
 * the mip chain is 2^k * GLOW_DIV pixels per texel, so the radius picks the widest level and the weights
 * fall off toward it from the core. They sum to 1 (the glow is energy-conserving: intensity is the only gain).
 * @returns {number[]} GLOW_LEVELS weights
 */
export function levelWeights(radius) {
  const reach = clamp(Math.log2(Math.max(radius, 1) / GLOW_DIV), 0, GLOW_LEVELS - 1);
  const w = [];
  let sum = 0;
  for (let k = 0; k < GLOW_LEVELS; k++) {
    // Full weight up to the reach, then a one-level shoulder. The 0.5^(k/2) tilt keeps a bright core: the
    // fine levels carry more of the light than the far ones, so it reads as a core with a falloff.
    const reachW = clamp(reach + 1 - k, 0, 1);
    const wk = reachW * Math.pow(0.5, k * 0.5);
    w.push(wk);
    sum += wk;
  }
  return w.map((v) => v / Math.max(sum, 1e-9));
}

/**
 * Add the glow to the source and fit the sum into the gamut along the ray from black.
 * `ceiling` is the output alpha: a premultiplied pixel must keep rgb <= a (the chain's invariant).
 * @param {number[]} src premultiplied linear [r, g, b, a]
 * @param {number[]} glow premultiplied linear [r, g, b, a], already weighted by the level weights
 * @param {number} intensity gain on the glow, >= 0
 * @returns {number[]} premultiplied linear [r, g, b, a]
 */
export function bloomAdd(src, glow, intensity) {
  const k = Math.max(0, intensity);
  const a = clamp(src[3] + k * glow[3] * (1 - src[3]), 0, 1);
  const rgb = [src[0] + k * glow[0], src[1] + k * glow[1], src[2] + k * glow[2]];
  // The ray fit: one scalar for all three channels, so chromaticity cannot change. Never a per-channel clip.
  const peak = Math.max(rgb[0], rgb[1], rgb[2]);
  const s = peak > a ? a / peak : 1;
  return [rgb[0] * s, rgb[1] * s, rgb[2] * s, a];
}

/**
 * The reference composite for ONE pixel, given the glow samples already read from the mip chain.
 * @param {number[]} src premultiplied linear [r, g, b, a]
 * @param {number[][]} levels GLOW_LEVELS premultiplied linear samples, level 0 first
 * @param {{ gate:number, intensity:number, radius:number, soften:number }} p
 */
export function bloomPixel(src, levels, p) {
  if (!(p.intensity > 0)) return src.slice(); // off is an early return, never a weight-0 lerp
  const w = levelWeights(p.radius);
  const glow = [0, 0, 0, 0];
  for (let k = 0; k < GLOW_LEVELS; k++) for (let c = 0; c < 4; c++) glow[c] += levels[k][c] * w[k];
  // soften: the gated mark's own crisp light is partly handed to its softened (level 1) self, so its edge
  // dissolves into the glow. Marks under the gate (grey, white) stay crisp.
  let base = src;
  const soft = clamp(p.soften, 0, 1);
  if (soft > 0) {
    const own = gateSource(src, p.gate);
    base = src.map((v, c) => Math.max(0, v - soft * own[c] + soft * levels[1][c]));
    base[3] = src[3];
  }
  return bloomAdd(base, glow, p.intensity);
}

/**
 * The chroma readout the issue asks for: mean OKLCH C of the top 5% luminance pixels (by Oklab L), over
 * a straight-alpha linear image. Pixels with alpha under 0.5 are ground, not marks, and are skipped.
 * @param {Float32Array|number[]} rgba premultiplied linear, 4 per pixel
 */
export function topLuminanceChroma(rgba, fraction = 0.05) {
  const rows = [];
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (!(a > 0.5)) continue;
    const lch = linToOklch([rgba[i] / a, rgba[i + 1] / a, rgba[i + 2] / a]);
    rows.push(lch);
  }
  if (!rows.length) return 0;
  rows.sort((p, q) => q.L - p.L);
  const n = Math.max(1, Math.ceil(rows.length * fraction));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += rows[i].C;
  return sum / n;
}

// ---- the whole-image reference -------------------------------------------------------------------------
// The GL pass in plain JS, so the selfcheck can hold the shader to it: gate + 4x4 mean into a 1/4 base, the
// hardware's 2x2 mip chain, a bilinear read at each level, then bloomPixel per pixel.

/** The 1/GLOW_DIV base: each texel is the mean of its gated 4x4 source block. rgba is premultiplied linear. */
export function glowBase(rgba, w, h, gate) {
  const bw = Math.max(1, Math.round(w / GLOW_DIV));
  const bh = Math.max(1, Math.round(h / GLOW_DIV));
  const rx = w / bw;
  const ry = h / bh;
  const out = new Float32Array(bw * bh * 4);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const acc = [0, 0, 0, 0];
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const sx = Math.min(w - 1, Math.floor(x * rx + (i + 0.5) * rx * 0.25));
          const sy = Math.min(h - 1, Math.floor(y * ry + (j + 0.5) * ry * 0.25));
          const o = (sy * w + sx) * 4;
          const g = gateSource([rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]], gate);
          for (let c = 0; c < 4; c++) acc[c] += g[c];
        }
      }
      const d = (y * bw + x) * 4;
      for (let c = 0; c < 4; c++) out[d + c] = acc[c] / 16;
    }
  }
  return { w: bw, h: bh, data: out };
}

/** The hardware mip chain (generateMipmap): each level is the 2x2 mean of the one above, sizes floor-halved. */
export function mipChain(base) {
  const levels = [base];
  let cur = base;
  while (cur.w > 1 || cur.h > 1) {
    const nw = Math.max(1, cur.w >> 1);
    const nh = Math.max(1, cur.h >> 1);
    const data = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        for (let c = 0; c < 4; c++) {
          let s = 0;
          let n = 0;
          for (let j = 0; j < 2; j++) {
            for (let i = 0; i < 2; i++) {
              const sx = Math.min(cur.w - 1, x * 2 + i);
              const sy = Math.min(cur.h - 1, y * 2 + j);
              s += cur.data[(sy * cur.w + sx) * 4 + c];
              n++;
            }
          }
          data[(y * nw + x) * 4 + c] = s / n;
        }
      }
    }
    cur = { w: nw, h: nh, data };
    levels.push(cur);
  }
  return levels;
}

/** Bilinear read at a normalised uv, clamp-to-edge — the hardware LINEAR filter at one level. */
export function sampleLevel(level, u, v) {
  const fx = u * level.w - 0.5;
  const fy = v * level.h - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (x, y, c) =>
    level.data[(Math.min(level.h - 1, Math.max(0, y)) * level.w + Math.min(level.w - 1, Math.max(0, x))) * 4 + c];
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    out[c] =
      at(x0, y0, c) * (1 - tx) * (1 - ty) +
      at(x0 + 1, y0, c) * tx * (1 - ty) +
      at(x0, y0 + 1, c) * (1 - tx) * ty +
      at(x0 + 1, y0 + 1, c) * tx * ty;
  }
  return out;
}

/**
 * The whole-image reference. @param {Float32Array} rgba premultiplied linear, w*h*4
 * @returns {Float32Array} the bloomed image, premultiplied linear
 */
export function bloomImage(rgba, w, h, p) {
  const out = new Float32Array(rgba.length);
  if (!(p.intensity > 0)) {
    out.set(rgba); // off: the layer, untouched
    return out;
  }
  const chain = mipChain(glowBase(rgba, w, h, p.gate));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      // Levels past the chain's last clamp to it, like textureLod.
      const levels = [];
      for (let k = 0; k < GLOW_LEVELS; k++) levels.push(sampleLevel(chain[Math.min(k, chain.length - 1)], u, v));
      const o = (y * w + x) * 4;
      const px = bloomPixel([rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]], levels, p);
      for (let c = 0; c < 4; c++) out[o + c] = px[c];
    }
  }
  return out;
}
