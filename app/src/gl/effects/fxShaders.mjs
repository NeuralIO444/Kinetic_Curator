/**
 * Phase-2 FX shader library — order:08 (#188). Browser-safe (no Node imports).
 *
 * The five effects the Phase-1 dispatch shader did not cover, each as one
 * fragment shader + one param descriptor on the #195 template contract,
 * registered with registerTemplateEffect:
 *
 *   displace, tear, scanlines, solarize, edge
 *
 * The other five (rgbSplit, grain, blur, posterize, invert) already exist
 * as GLSL in the bridge's builtin dispatch program (builtinEffects.mjs)
 * and stay there — they pass the parity harness today, and the harness
 * pins their pixels. Rewriting them would risk the corpus for zero visual
 * gain; Phase 2 adds the missing five.
 *
 * Noise: the issue text asked for a generated noise texture for
 * displace/tear. The #196 chunk library supersedes that — kc_fbm /
 * kc_vnoise are driver-stable procedural noise with no texture plumbing,
 * which also honors the template's one-texture (u_tex) contract. Grain
 * keeps its baked LUT (it must match the SVG reference bit-for-bit for
 * the fx-chain-2 parity scene; procedural noise would break it).
 *
 * SVG semantics ported per effect (see fxFilters.js builders):
 * - displace: feTurbulence fractalNoise baseFrequency 0.012, seed param;
 *   feDisplacementMap scale, R->X, G->Y. Noise coords are in canvas units
 *   (v_cuv * 1000/700 * 0.012) so the warp is resolution-independent,
 *   exactly like the SVG user-space frequencies.
 * - tear: stretched noise (X slow, Y at bands/700), Y displacement
 *   flattened to 0, X-only shear of amount*4 user px.
 * - scanlines: stretched noise masked by source alpha, black lines
 *   composited over — same alpha math as the SVG feComposite chain.
 * - solarize: feComponentTransfer type=table '0 0.5 1 0.5 0' is a
 *   piecewise-linear triangle: rises 0->1 on [0, 0.5], falls 1->0 on
 *   [0.5, 1] (5 table values span 4 segments).
 * - edge: 3x3 kernel [-1 -1 -1; -1 8 -1; -1 -1 -1], preserveAlpha.
 *   Convolved in straight (un-premultiplied) space so semi-transparent
 *   AA edge pixels contribute their true color — matches resvg.
 *
 * Filter output is outside the determinism contract (fxFilters.js):
 * turbulence-based effects rasterize differently on every backend by
 * design, so these five carry no parity scenes — they are verified to
 * render sane output, not to match resvg pixel-for-pixel.
 */

import { sanitizeParams, getTemplateEffect, registerTemplateEffect } from './template.mjs';
import { RISO_GLSL } from '../../engine/risoFinish.mjs'; // #2008 — the riso finish's GPU mirror (law + CPU reference beside it)
import { gradientStopParams } from '../../fx/gradientMap.mjs'; // #2443 — the gradient map's law + default stops (fx/gradientMap.mjs)
import { SLICE_AXIS, SLICE_PEAK, SLICE_SPREAD } from '../../fx/slicer.mjs'; // #2466 — the slicer's law
import { chunksUsedBy } from './chunks.mjs';
import { registerCostTier } from '../costTiers.mjs';

export const FX_DISPLACE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_scale;
uniform int u_seed;
uniform float u_warp;
in vec2 v_cuv;
out vec4 o;
void main() {
  // SVG: feTurbulence fractalNoise baseFrequency 0.012 (user units) +
  // feDisplacementMap scale, xChannelSelector R, yChannelSelector G.
  // v_cuv spans the 1000x700 canvas, so v_cuv*vec2(12, 8.4) reproduces the
  // user-space noise lattice at any output resolution.
  vec2 np = v_cuv * vec2(12.0, 8.4) + vec2(float(u_seed) * 17.31, float(u_seed) * 9.17);
  // #590 — domain warp: offset the noise LOOKUP by a second, slower fbm before
  // sampling it. The displacement then varies with its own field instead of a
  // fixed lattice, so edges boil rather than wobble.
  //
  // Guarded, not multiplied: at u_warp == 0 the branch is skipped entirely and
  // np is the identical expression it was before this existed, so warp 0 is
  // bit-identical legacy rather than close enough. Multiplying an unused
  // lookup by 0 would still pay for it AND risk a 0*NaN.
  if (u_warp > 0.0) {
    vec2 wp = np * 0.45 + vec2(31.7, 12.9);
    vec2 w = vec2(kc_fbm(wp, 2) - 0.5, kc_fbm(wp + vec2(7.9, 3.1), 2) - 0.5);
    np += w * u_warp * 0.12;
  }
  float nx = kc_fbm(np, 3) - 0.5;
  float ny = kc_fbm(np + vec2(5.2, 1.3), 3) - 0.5;
  vec2 duv = vec2(nx, ny) * u_scale / vec2(1000.0, 700.0);
  o = texture(u_tex, v_cuv + duv);
}
`;

export const FX_DISPLACE_DESCRIPTOR = {
  label: 'Displace',
  hint: 'Warped, melted edges via fractal-noise displacement. Seed keeps the look stable per preset.',
  pad: 0,
  animated: false,
  params: {
    scale: {
      type: 'float',
      label: 'Scale',
      min: 0,
      max: 120,
      step: 1,
      def: 24,
      ui: 'slider',
      hint: 'Maximum warp displacement in pixels',
    },
    seed: {
      type: 'int',
      label: 'Seed',
      min: 0,
      max: 99,
      step: 1,
      def: 7,
      ui: 'slider',
      hint: 'Noise seed — same seed, same warp',
    },
    // #590 — additive: default 0 is the legacy effect, bit-identical.
    warp: {
      type: 'float',
      label: 'Warp',
      min: 0,
      max: 60,
      step: 1,
      def: 0,
      ui: 'slider',
      hint: 'Domain warp — bends the noise field itself, so edges boil instead of wobble. 0 is the legacy displace.',
    },
  },
};

export const FX_TEAR_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform int u_bands;
uniform float u_amount;
in vec2 v_cuv;
out vec4 o;
void main() {
  // SVG: stretched fractalNoise (0.008 in X, bands/700 in Y, 1 octave),
  // G flattened to 0.5 so the shear is strictly horizontal, scale amount*4.
  vec2 np = vec2(v_cuv.x * 8.0, v_cuv.y * float(u_bands)) + vec2(95.9, 49.7);
  float n = kc_vnoise(np);
  float dx = (n - 0.5) * u_amount * 4.0;
  o = texture(u_tex, v_cuv + vec2(dx / 1000.0, 0.0));
}
`;

// #2466 — SLICER. The law and its CPU reference live in fx/slicer.mjs
// (sliceSample); the constants below are interpolated from it. Count and range
// are the performer's params; axis/reorder are the Look's constants and
// level/phase/hit the frame's drive, both attached by the scene contract.
export const FX_SLICE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform int u_slices;
uniform float u_range;
uniform int u_axis;
uniform bool u_reorder;
uniform float u_level;
uniform float u_phase;
uniform int u_hit;
in vec2 v_cuv;
out vec4 o;
float slice_wave(float i) {
  return sin(6.28318530718 * (u_phase + fract(i * ${SLICE_SPREAD})));
}
void main() {
  if (u_level <= 0.0) { o = texture(u_tex, v_cuv); return; } // rest: the source, untouched
  int n = max(u_slices, 2);
  float fn = float(n);
  float amp = u_range / 1000.0 * clamp(u_level, 0.0, 1.0);
  bool swap = u_reorder && u_level >= ${SLICE_PEAK};
  if (u_axis == ${SLICE_AXIS.grid}) {
    int col = min(n - 1, int(floor(v_cuv.x * fn)));
    int row = min(n - 1, int(floor(v_cuv.y * fn)));
    int cell = row * n + col;
    int count = n * n;
    int src = swap ? (((u_hit * 3 + 1) % count) - cell + count) % count : cell;
    float lx = fract(v_cuv.x * fn - float(col) + amp * slice_wave(float(src)) * fn);
    float ly = fract(v_cuv.y * fn - float(row) + amp * slice_wave(float(src) + 0.5) * fn);
    o = texture(u_tex, vec2((float(src % n) + lx) / fn, (float(src / n) + ly) / fn));
    return;
  }
  bool vertical = u_axis == ${SLICE_AXIS.vertical};
  float along = vertical ? v_cuv.y : v_cuv.x;
  float across = vertical ? v_cuv.x : v_cuv.y;
  int band = min(n - 1, int(floor(across * fn)));
  int src = swap ? (((u_hit * 3 + 1) % n) - band + n) % n : band;
  float a = fract(along + amp * slice_wave(float(src)));
  float c = (float(src) + (across * fn - float(band))) / fn;
  o = texture(u_tex, vertical ? vec2(c, a) : vec2(a, c));
}
`;

const sliceInternal = (type, label, def, hint) => ({
  type,
  label,
  def,
  ...(type === 'bool'
    ? { ui: 'toggle' }
    : { min: 0, max: type === 'int' ? 100000 : 2, step: type === 'int' ? 1 : 0.001, ui: 'slider' }),
  hint,
});

export const FX_SLICE_DESCRIPTOR = {
  label: 'Slicer',
  hint: 'Cuts the stage into strips that move with the beat and settle back to rest when it drops.',
  pad: 0,
  animated: false,
  params: {
    slices: {
      type: 'int',
      label: 'Slices',
      min: 2,
      max: 48,
      step: 1,
      def: 12,
      ui: 'slider',
      hint: 'Strips across the canvas',
    },
    range: {
      type: 'float',
      label: 'Range',
      min: 0,
      max: 200,
      step: 1,
      def: 60,
      ui: 'slider',
      hint: 'Farthest a strip moves at full drive',
    },
    axis: sliceInternal('int', 'Orientation', 0, '0 horizontal, 1 vertical, 2 grid (the Look’s constant).'),
    reorder: sliceInternal('bool', 'Reorder', false, 'Strips swap bands at peak drive (the Look’s constant).'),
    level: sliceInternal('float', 'Level', 0, 'This frame’s drive (set by the resolver).'),
    phase: sliceInternal('float', 'Phase', 0, 'This frame’s strip phase (set by the resolver).'),
    hit: sliceInternal('int', 'Hit', 0, 'Peak count, picks the swap (set by the resolver).'),
  },
};

export const FX_TEAR_DESCRIPTOR = {
  label: 'Tear',
  hint: 'Horizontal scanline slice-tears: banded rows shear left/right. X-only displacement (Y is flattened).',
  pad: 0,
  animated: false,
  params: {
    bands: {
      type: 'int',
      label: 'Bands',
      min: 2,
      max: 60,
      step: 1,
      def: 18,
      ui: 'slider',
      hint: 'Tear bands across the canvas height',
    },
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 40,
      step: 1,
      def: 12,
      ui: 'slider',
      hint: 'Maximum horizontal shear in pixels',
    },
  },
};

export const FX_SCANLINES_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_density;
uniform float u_amount;
in vec2 v_cuv;
out vec4 o;
void main() {
  // SVG: stretched noise (0.01 in X, density in Y) -> black with noise
  // alpha, masked by the source alpha (feComposite in), over the source.
  vec4 s = texture(u_tex, v_cuv);
  float fy = max(u_density, 0.01);
  vec2 np = vec2(v_cuv.x * 10.0, v_cuv.y * 700.0 * fy) + vec2(150.7, 78.1);
  float n = kc_fbm(np, 3);
  float lA = u_amount * n * s.a;
  o = vec4(s.rgb * (1.0 - lA), lA + s.a * (1.0 - lA));
}
`;

export const FX_SCANLINES_DESCRIPTOR = {
  label: 'Scanlines',
  hint: 'CRT scanline banding: fine horizontal dark lines over the artwork. Turbulence-based, so the Showrunner clamps its detail under load.',
  pad: 0,
  animated: false,
  params: {
    density: {
      type: 'float',
      label: 'Density',
      min: 0.05,
      max: 1,
      step: 0.05,
      def: 0.35,
      ui: 'slider',
      hint: 'Line frequency — higher = finer lines',
    },
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.5,
      ui: 'slider',
      hint: 'Line darkness',
    },
  },
};

// #1610 — DITHER (EF-4 Finish, grain family): ordered Bayer, one-bit.
// The threshold stage is the SHARED one: curator/roomDither.js's BAYER4 /
// orderedLevel, the stage the ROOM codec faces quantize through (#1560,
// §09) — one pipeline, two tenants. The rank is rebuilt from bits rather
// than read from a table: over the cell's mod-4 coordinates,
//   r = ((x0^y0)<<3) | (y0<<2) | ((x1^y1)<<1) | y1,  t = (r + 0.5) / 16
// reproduces BAYER4 exactly (fx/dither.selfcheck.mjs pins all sixteen
// cells against it). Levels are fixed at 2 — this kind IS the one-bit
// finish; posterize owns multi-level cuts. Premultiplied plate
// discipline (grain, #748): the straight colour is quantized and
// re-premultiplied, so the weave never paints outside the plate's
// alpha and a silhouette never grows.
export const FX_DITHER_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform int u_cell;
uniform float u_amount;
uniform float u_film;   // #2794: threshold is defined on encoded tone
in vec2 v_cuv;
out vec4 o;
float bayerThreshold(vec2 cellPx) {
  ivec2 c = ivec2(mod(cellPx, 4.0));
  int x0 = c.x & 1;
  int x1 = (c.x >> 1) & 1;
  int y0 = c.y & 1;
  int y1 = (c.y >> 1) & 1;
  int r = ((x0 ^ y0) << 3) | (y0 << 2) | ((x1 ^ y1) << 1) | y1;
  return (float(r) + 0.5) / 16.0;
}
void main() {
  vec4 s = texture(u_tex, v_cuv);
  float amt = clamp(u_amount, 0.0, 1.0);
  if (amt <= 0.0) {
    o = s;
    return;
  }
  vec2 cellPx = floor(v_cuv * u_res / max(1.0, float(u_cell)));
  float t = bayerThreshold(cellPx);
  vec3 straight = s.a > 0.0 ? clamp(s.rgb / s.a, 0.0, 1.0) : vec3(0.0);
  // #2794 FILM: the screen thresholds authored (encoded) tone; the
  // one-bit output is black/white in both spaces, so only the
  // threshold input encodes. Off: untouched.
  if (u_film > 0.5) straight = kc_lin2srgb(straight);
  vec3 base = floor(straight);
  vec3 q = clamp(base + vec3(greaterThan(straight - base, vec3(t))), 0.0, 1.0);
  o = vec4(mix(s.rgb, q * s.a, amt), s.a);
}
`;

export const FX_DITHER_DESCRIPTOR = {
  label: 'Dither',
  film: true,
  hint: 'Ordered Bayer dithering: tones re-cut into a one-bit dot weave — the print finish. Amount 0 is the layer untouched.',
  pad: 0,
  animated: false,
  params: {
    cell: {
      type: 'int',
      label: 'Cell',
      min: 1,
      max: 8,
      step: 1,
      def: 2,
      ui: 'slider',
      hint: 'Pixels per Bayer step — the 4×4 pattern repeats every 4×cell px. Small is fine print, large is chunky.',
    },
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.5,
      ui: 'slider',
      hint: 'How far the one-bit cut takes over. 0 is the layer untouched; 1 is the full one-bit weave.',
    },
  },
};

// #2038 — STIPPLE (EF-4 Finish, grain family): the dot screen, the rack's
// last "planned" stub made real. Where DITHER thresholds against a Bayer
// rank (a weave at fixed pitch), STIPPLE thresholds against the pixel's
// squared distance from its cell centre: t = 2·|u|² over the cell-local
// u ∈ [-0.5, 0.5)², so t runs 0 at the centre to 1 at the corners and a
// channel cuts on wherever its tone beats t — round dots whose radius
// grows with the tone, merging into a field (with paper holes) as the
// tone saturates, exactly as a halftone screen behaves. Same
// premultiplied plate discipline as dither (grain, #748): the straight
// colour is quantized and re-premultiplied, alpha untouched, amount 0
// returns the source untouched. The JS transcription is pinned by
// fx/stipple.selfcheck.mjs. NOT the Materials stipple (#1549): that is
// a placement-level dot body; this is the finish-family screen.
export const FX_STIPPLE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform int u_cell;
uniform float u_amount;
uniform float u_film;   // #2794: threshold is defined on encoded tone
in vec2 v_cuv;
out vec4 o;
float dotThreshold(vec2 cellPx) {
  vec2 u = fract(cellPx) - 0.5;
  return clamp(2.0 * dot(u, u), 0.0, 1.0);
}
void main() {
  vec4 s = texture(u_tex, v_cuv);
  float amt = clamp(u_amount, 0.0, 1.0);
  if (amt <= 0.0) {
    o = s;
    return;
  }
  vec2 cellPx = floor(v_cuv * u_res) / max(1.0, float(u_cell));
  float t = dotThreshold(cellPx);
  vec3 straight = s.a > 0.0 ? clamp(s.rgb / s.a, 0.0, 1.0) : vec3(0.0);
  // #2794 FILM: the screen thresholds authored (encoded) tone; the
  // one-bit output is black/white in both spaces, so only the
  // threshold input encodes. Off: untouched.
  if (u_film > 0.5) straight = kc_lin2srgb(straight);
  vec3 base = floor(straight);
  vec3 q = clamp(base + vec3(greaterThan(straight - base, vec3(t))), 0.0, 1.0);
  o = vec4(mix(s.rgb, q * s.a, amt), s.a);
}
`;

export const FX_STIPPLE_DESCRIPTOR = {
  label: 'Stipple',
  film: true,
  hint: 'Dot-screen finish: tones re-cut into round stipple dots — dot size follows the tone. Amount 0 is the layer untouched.',
  pad: 0,
  animated: false,
  params: {
    cell: {
      type: 'int',
      label: 'Cell',
      min: 1,
      max: 8,
      step: 1,
      def: 3,
      ui: 'slider',
      hint: 'Pixels per dot cell — the screen pitch. Small is fine stipple, large is bold dots.',
    },
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.5,
      ui: 'slider',
      hint: 'How far the dot screen takes over. 0 is the layer untouched; 1 is the full screen.',
    },
  },
};

// #2008 — RISO OVERPRINT (EF-4 Finish, grain family): the shader body is
// engine/risoFinish.mjs's RISO_GLSL (the finish's law lives with its CPU
// reference; the selfcheck pins the two mirrors' constants equal). Two taps:
// the frame and itself misregistered by u_shift px down-right, multiplied in
// straight space, alpha untouched. Amount 0 returns the source byte-for-byte.
export const FX_RISO_DESCRIPTOR = {
  label: 'Riso Overprint',
  film: true,
  hint: 'Risograph finish over the whole frame: a second ink pass, misregistered by the shift detent, multiplying where the passes overlap. Amount 0 is the frame untouched.',
  pad: 0,
  animated: false,
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0,
      ui: 'slider',
      hint: 'How hard the second pass prints. 0 is off — the frame byte-identical.',
    },
    shift: {
      type: 'int',
      label: 'Shift',
      min: 0,
      max: 4,
      step: 1,
      def: 2,
      ui: 'slider',
      hint: 'Misregistration in pixels (detents 0–4), down-right — the press drift.',
    },
  },
};

export const FX_SOLARIZE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_film;   // #2794: the table is sRGB-defined; convert around
in vec2 v_cuv;
out vec4 o;
void main() {
  // SVG: feComponentTransfer type=table '0 0.5 1 0.5 0' — piecewise-linear
  // over 4 segments: rises 0->1 on [0, 0.5], falls 1->0 on [0.5, 1].
  // Applied in straight space like the SVG (posterize precedent).
  vec4 s = texture(u_tex, v_cuv);
  vec3 cs = s.a > 1e-6 ? s.rgb / s.a : vec3(0.0);
  if (u_film > 0.5) cs = clamp(kc_lin2srgb(cs), 0.0, 1.0);
  vec3 q = clamp(1.0 - abs(cs * 2.0 - 1.0), 0.0, 1.0);
  if (u_film > 0.5) q = kc_srgb2lin(q);
  o = vec4(q * s.a, s.a);
}
`;

export const FX_SOLARIZE_DESCRIPTOR = {
  label: 'Solarize',
  film: true,
  hint: 'Fold the tonal curve: mid-tones push bright, shadows and highlights stay dark. Psych-poster look.',
  pad: 0,
  animated: false,
  params: {},
};

export const FX_EDGE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
in vec2 v_cuv;
out vec4 o;
vec3 unpre(vec4 p) { return p.a > 1e-6 ? p.rgb / p.a : vec3(0.0); }
void main() {
  // SVG: feConvolveMatrix order 3, kernel -1 -1 -1 / -1 8 -1 / -1 -1 -1,
  // preserveAlpha — alpha is copied, never convolved.
  // Straight-space convolve: neighbors are un-premultiplied first so
  // semi-transparent AA edge pixels contribute their true color.
  vec2 tx = 1.0 / u_res;
  vec4 c = texture(u_tex, v_cuv);
  vec3 acc = unpre(c) * 8.0;
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2(-1.0, -1.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2( 0.0, -1.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2( 1.0, -1.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2(-1.0,  0.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2( 1.0,  0.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2(-1.0,  1.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2( 0.0,  1.0)));
  acc -= unpre(texture(u_tex, v_cuv + tx * vec2( 1.0,  1.0)));
  o = vec4(clamp(acc, 0.0, 1.0) * c.a, c.a);
}
`;

export const FX_EDGE_DESCRIPTOR = {
  label: 'Edge Detect',
  hint: '3×3 convolution edge detection. Alpha channel is preserved, so transparent areas stay clean.',
  pad: 0,
  animated: false,
  params: {},
};

/**
 * [kind, { fs, descriptor, file, cost }] — registration order is irrelevant.
 *
 * Cost-tier declarations (hardening 3/6) live IN each effect definition,
 * not in a separate list. One 1080p RGBA16F write target = 1920*1080*8
 * bytes of transient working set; timeMs is the author's per-frame
 * estimate at 1080p (the harness measures the truth; the build gate
 * cross-checks).
 */
export const FX_HALO_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_amount;
uniform float u_radius;
uniform float u_threshold;
uniform float u_vignette;
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 src = texture(u_tex, v_cuv);
  vec3 lit = src.rgb;
  // #704 — a SOFT, WIDE bloom falloff for dark grounds.
  //
  // Ring taps, not a gaussian blur pass: #308 removed blur from the
  // instrument, and re-introducing one to get a halo would undo that decision
  // by the back door. Two rings of six, the outer at twice the radius and at
  // half the weight, give a falloff that is wider and softer than a same-cost
  // box blur — the outer ring is what makes it read as light in a room rather
  // than a bright edge.
  //
  // Only the BRIGHT parts bloom. On a dark ground an unthresholded bloom
  // lifts the whole plate into fog; the threshold is what keeps the dark dark.
  if (u_amount > 0.0) {
    vec2 px = u_radius / u_res;
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    for (int ring = 0; ring < 2; ring++) {
      float scale = ring == 0 ? 1.0 : 2.0;
      float w = ring == 0 ? 1.0 : 0.5;
      for (int i = 0; i < 6; i++) {
        float a = (float(i) + (ring == 0 ? 0.0 : 0.5)) * 1.0471975512; // 60 deg
        vec2 off = vec2(cos(a), sin(a)) * px * scale;
        vec3 t = texture(u_tex, v_cuv + off).rgb;
        // Bright-pass, smooth so the bloom has no visible onset edge.
        float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
        sum += t * smoothstep(u_threshold, u_threshold + 0.25, l) * w;
        wsum += w;
      }
    }
    lit += (sum / max(wsum, 1e-5)) * u_amount;
  }
  // Vignette: a soft radial falloff that pulls the FRAME edge down. Aspect
  // corrected, so it is a circle on any canvas rather than an ellipse, and
  // applied after the bloom so a halo near the edge falls off with everything
  // else instead of floating on top of a darkened corner.
  if (u_vignette > 0.0) {
    vec2 c = (v_cuv - 0.5) * vec2(max(u_res.x / max(u_res.y, 1.0), 1.0), 1.0);
    float d = length(c) * 1.41421356;
    lit *= mix(1.0, smoothstep(1.0, 0.25, d), u_vignette);
  }
  // The chain carries PREMULTIPLIED alpha: the taps, the base and the vignette
  // are all already scaled by their own alpha, so additive light composites
  // correctly without un-premultiplying. Do NOT multiply by src.a again here —
  // that darkens every partial-alpha pixel (the sweep's byte-exact no-op case
  // caught exactly that, max byte diff 64). Clamp to alpha, not to 1.0, or the
  // premultiplied invariant (rgb <= a) breaks and mipmaps bloom.
  o = vec4(min(lit, vec3(src.a)), src.a);
}
`;

/**
 * #2736 TL2.1 — BLOOM: colour as light. Two passes, both GL; fx/bloomMath.mjs is the CPU statement of the same
 * law and the selfcheck holds them together.
 *
 * Halo (above) is untouched and the two stack. Bloom exists because halo's per-channel `min(lit, src.a)` clip
 * is the real cause of the pastel wash over dark grounds (#2414): when summed light leaves the gamut, a
 * per-channel clip drags the colour toward white. Bloom never clips per channel. It adds light in linear
 * light and, when the sum would leave the gamut, scales ALL channels by one factor along the ray from black,
 * so the hue and the chroma ratios do not move. "Never white" is a property of the construction, not of a
 * limiter after the fact (the #1801 shoulder is a limiter, so it is not used here).
 *
 * No blur pass (#308 removed blur from the instrument): the glow is the sanctioned ACCUM path (gl/accum.mjs):
 * a gated bright-pass rendered at 1/4 size into a mip-capable scratch target, the hardware builds the chain,
 * and a smaller mip level IS the blur. No pyramid of passes is built.
 *
 * PASS 1 (glow): each scratch texel is the mean of its 4x4 source block, and every source pixel is first
 * gated by its OKLCH chroma. Saturation decides which marks are sources: a grey or white mark emits nothing.
 * PASS 2 (composite): read the mip levels (weights from RADIUS), add, fit along the ray. The add lands on
 * every pixel, so a grey mark still RECEIVES bloom from a coloured neighbour.
 */
export const FX_BLOOM_GLOW_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_gate;
in vec2 v_cuv;
out vec4 o;
void main() {
  ivec2 sz = textureSize(u_tex, 0);
  vec2 ratio = vec2(sz) / u_res;
  vec2 start = floor(gl_FragCoord.xy) * ratio;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      ivec2 p = clamp(ivec2(start + (vec2(float(i), float(j)) + 0.5) * ratio * 0.25), ivec2(0), sz - 1);
      vec4 px = texelFetch(u_tex, p, 0);
      if (px.a > 1e-5) {
        vec3 lab = kc_lin2oklab(px.rgb / px.a);
        float w = smoothstep(u_gate, u_gate + 0.04, length(lab.yz));
        acc += px * w;
      }
    }
  }
  o = acc / 16.0;
}
`;

export const FX_BLOOM_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform sampler2D u_glow;
uniform vec2 u_res;
uniform float u_gate;
uniform float u_intensity;
uniform float u_radius;
uniform float u_soften;
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 src = texture(u_tex, v_cuv);
  // Off is an early return (the bridge also draws nothing at intensity 0; this keeps the shader honest alone).
  if (u_intensity <= 0.0) { o = src; return; }
  // Level weights: one soft bump out to RADIUS, tilted toward the fine levels so the core stays bright.
  float reach = clamp(log2(max(u_radius, 1.0) / 4.0), 0.0, 6.0);
  vec4 glow = vec4(0.0);
  float wsum = 0.0;
  vec4 lvl1 = vec4(0.0);
  for (int k = 0; k < 7; k++) {
    float wk = clamp(reach + 1.0 - float(k), 0.0, 1.0) * pow(0.5, float(k) * 0.5);
    vec4 g = textureLod(u_glow, v_cuv, float(k));
    if (k == 1) lvl1 = g;
    glow += g * wk;
    wsum += wk;
  }
  glow /= max(wsum, 1e-9);
  // SOFTEN: a coloured mark hands part of its own crisp light to its softened self, so its edge dissolves
  // into the glow. Marks under the gate stay crisp.
  vec4 base = src;
  if (u_soften > 0.0 && src.a > 1e-5) {
    vec3 lab = kc_lin2oklab(src.rgb / src.a);
    float w = smoothstep(u_gate, u_gate + 0.04, length(lab.yz));
    base.rgb = max(vec3(0.0), src.rgb - u_soften * src.rgb * w + u_soften * lvl1.rgb);
  }
  float a = clamp(src.a + u_intensity * glow.a * (1.0 - src.a), 0.0, 1.0);
  vec3 rgb = base.rgb + u_intensity * glow.rgb;
  // The ray fit. ONE scalar for all three channels, so chromaticity cannot change; never a per-channel clip.
  // The ceiling is the output alpha: the chain carries premultiplied alpha and rgb <= a must hold.
  float peak = max(rgb.r, max(rgb.g, rgb.b));
  float s = peak > a ? a / peak : 1.0;
  o = vec4(rgb * s, a);
}
`;

export const FX_BLOOM_DESCRIPTOR = {
  label: 'Bloom',
  hint: 'Colour as light: coloured marks glow at their own chroma and never wash to white. Grey and white marks do not bloom. Defaults are identity.',
  pad: 0,
  animated: false,
  glow: { div: 4 },
  inert: 'intensity',
  params: {
    gate: {
      type: 'float',
      label: 'Gate',
      min: 0,
      max: 0.4,
      step: 0.01,
      def: 0.08,
      ui: 'slider',
      hint: 'Minimum OKLCH chroma for a mark to be a bloom source. Grey and white sit under it.',
    },
    intensity: {
      type: 'float',
      label: 'Intensity',
      min: 0,
      max: 2,
      step: 0.05,
      def: 0,
      ui: 'slider',
      hint: 'Glow strength. 0 is the layer untouched.',
    },
    radius: {
      type: 'float',
      label: 'Radius',
      min: 4,
      max: 128,
      step: 1,
      def: 24,
      ui: 'slider',
      hint: 'How far the light spreads, in pixels. It reaches out through the mip chain.',
    },
    soften: {
      type: 'float',
      label: 'Soften',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.35,
      ui: 'slider',
      hint: 'Dissolves a coloured mark’s edge into its glow. 0 keeps the mark crisp.',
    },
  },
};

export const FX_HALO_DESCRIPTOR = {
  label: 'Halo',
  hint: 'Soft, wide bloom on the bright parts plus an edge vignette — tuned for dark grounds. Defaults are identity.',
  pad: 0,
  animated: false,
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1.5,
      step: 0.05,
      def: 0,
      ui: 'slider',
      hint: 'Bloom strength. 0 is the layer untouched.',
    },
    radius: {
      type: 'float',
      label: 'Radius',
      min: 1,
      max: 64,
      step: 1,
      def: 18,
      ui: 'slider',
      hint: 'How far the light spreads, in pixels. The outer ring reaches twice this.',
    },
    threshold: {
      type: 'float',
      label: 'Threshold',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.45,
      ui: 'slider',
      hint: 'Only light above this blooms. Low values fog a dark ground.',
    },
    vignette: {
      type: 'float',
      label: 'Vignette',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0,
      ui: 'slider',
      hint: 'Edge falloff. 0 is off.',
    },
  },
};

export const FX_SHARPEN_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_amount;
uniform float u_radius;
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_cuv);
  o = c; // amount 0 returns the source byte-for-byte
  if (u_amount > 0.0 && c.a > 1e-6) {
    // #1022 — unsharp mask: the pixel plus its difference from a 4-tap
    // average. NOT a gaussian: #308 retired blur from the instrument and a
    // sharpen must not bring it back by the back door. Four taps at u_radius.
    vec2 px = u_radius / u_res;
    vec4 a = texture(u_tex, v_cuv + vec2( px.x, 0.0));
    vec4 b = texture(u_tex, v_cuv + vec2(-px.x, 0.0));
    vec4 d = texture(u_tex, v_cuv + vec2(0.0,  px.y));
    vec4 e = texture(u_tex, v_cuv + vec2(0.0, -px.y));
    // The chain is PREMULTIPLIED. Average the taps weighted by their own
    // alpha, so a transparent neighbour does not drag the average to black and
    // paint a bright rim around every silhouette.
    vec3 blur = (a.rgb + b.rgb + d.rgb + e.rgb) / max(a.a + b.a + d.a + e.a, 1e-5);
    vec3 s = c.rgb / c.a;
    o = vec4(clamp(s + (s - blur) * u_amount, 0.0, 1.0) * c.a, c.a);
  }
}
`;

export const FX_SHARPEN_DESCRIPTOR = {
  label: 'Sharpen',
  hint: 'Unsharp mask: edges gain contrast, flat areas stay put. Four taps, no blur pass. Amount 0 is the layer untouched.',
  pad: 0,
  animated: false,
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 2,
      step: 0.05,
      def: 0.6,
      ui: 'slider',
      hint: 'Edge contrast. 0 is the layer untouched; past 1 it starts to ring.',
    },
    radius: {
      type: 'float',
      label: 'Radius',
      min: 0.5,
      max: 3,
      step: 0.1,
      def: 1,
      ui: 'slider',
      hint: 'How wide an edge counts, in pixels.',
    },
  },
};

export const FX_HAZE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res; // declared for the template contract; a pure colour op does not need it
uniform float u_amount;
uniform float u_lift;
uniform float u_film;   // #2794: veil + luma are authored in encoded space
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_cuv);
  o = c; // amount 0 returns the source byte-for-byte
  if (u_amount > 0.0 && c.a > 1e-6) {
    // #1022 — atmosphere without a blur: mist drawn over the plate. Shadows
    // go furthest (the veil is weaker on bright pixels), so depth reads as
    // distance. Single tap, pure ALU.
    vec3 s = c.rgb / c.a;
    float l = dot(u_film > 0.5 ? kc_lin2srgb(clamp(s, 0.0, 1.0)) : s, vec3(0.2126, 0.7152, 0.0722));
    float veil = mix(0.35, 0.95, clamp(u_lift, 0.0, 1.0));
    if (u_film > 0.5) veil = kc_srgb2lin(veil);
    float k = clamp(u_amount, 0.0, 1.0) * (1.0 - 0.5 * l);
    o = vec4(mix(s, vec3(veil), k) * c.a, c.a);
  }
}
`;

export const FX_HAZE_DESCRIPTOR = {
  label: 'Haze',
  film: true,
  hint: 'A veil of mist over the plate: shadows lift and colour drains toward the veil. Amount 0 is the layer untouched.',
  pad: 0,
  animated: false,
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.35,
      ui: 'slider',
      hint: 'How much mist. 0 is the layer untouched.',
    },
    lift: {
      type: 'float',
      label: 'Lift',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.5,
      ui: 'slider',
      hint: 'How light the mist is: low is smoke, high is fog.',
    },
  },
};

export const FX_GRADE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_hue;
uniform float u_chroma;
uniform float u_lift;
uniform float u_film;   // #2794: buffer already linear — skip the decode/encode pair
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 src = texture(u_tex, v_cuv);
  // #591 — grade in OKLCH, not RGB/HSL. A hue rotation here keeps L and C
  // exactly, so mids travel between palettes without sinking through gray;
  // the same walk in HSL drags lightness with it.
  //
  // Premultiplied in, premultiplied out: the chain carries premultiplied
  // alpha, so un-premultiply before the colour math and restore after, or a
  // graded edge pixel darkens against its own alpha.
  float a = max(src.a, 1e-5);
  vec3 lin = u_film > 0.5 ? src.rgb / a : kc_srgb2lin(src.rgb / a);
  vec3 lch = kc_oklab2oklch(kc_lin2oklab(lin));
  lch.x = clamp(lch.x * u_lift, 0.0, 1.0);
  lch.y = max(lch.y * u_chroma, 0.0);
  lch.z += radians(u_hue);
  vec3 outLin = kc_oklab2lin(kc_oklch2oklab(lch));
  // Out-of-gamut hues land outside [0,1]; clamp in LINEAR light so the
  // channel that clipped does not drag the others through the sRGB curve.
  // Under FILM the chain stays linear (HDR survives the grade; the
  // resolve curve owns the roll-off). Off: the pre-FILM encode.
  vec3 rgb = u_film > 0.5 ? max(outLin, vec3(0.0)) : kc_lin2srgb(clamp(outLin, 0.0, 1.0));
  o = vec4(rgb * src.a, src.a);
}
`;

export const FX_GRADE_DESCRIPTOR = {
  label: 'Grade',
  film: true,
  hint: 'Colour grade in OKLCH: hue travels without losing brightness. Defaults are identity.',
  pad: 0,
  animated: false,
  params: {
    hue: {
      type: 'float',
      label: 'Hue',
      min: -180,
      max: 180,
      step: 1,
      def: 0,
      ui: 'slider',
      hint: 'Rotate hue in degrees. L and C are untouched, so nothing dims.',
    },
    chroma: {
      type: 'float',
      label: 'Chroma',
      min: 0,
      max: 2,
      step: 0.05,
      def: 1,
      ui: 'slider',
      hint: 'Scale colourfulness. 0 is neutral gray, 1 is unchanged.',
    },
    lift: {
      type: 'float',
      label: 'Lift',
      min: 0.5,
      max: 1.5,
      step: 0.01,
      def: 1,
      ui: 'slider',
      hint: 'Scale perceptual lightness. 1 is unchanged.',
    },
  },
};

// #2443 — GRADIENT MAP (EF-3 Tonal): the frame re-colored by its own
// luminance through a five-stop gradient. Spectral-law declaration
// (#2361): a per-tone RECOLOR — no pigment mixing, no added light; the
// tone decides the colour, in place. The stops are per-Look recipe
// constants: the scene contract resolves them from the standing Look
// and attaches them to the chain step as the five colour params below
// (fx/gradientMap.mjs: withGradientStops); their defaults are the
// default gradient, so a step that arrives without stops still maps
// sensibly. Premultiplied discipline like grade/haze: un-premultiply
// before the tone math, restore after, alpha untouched; strength 0
// returns the source byte-for-byte. The hat-weight sampling below is
// the same formula as the CPU reference (fx/gradientMap.mjs
// sampleGradient) — the selfcheck pins the two together.
const GRADIENT_MAP_DEFAULT_STOPS = gradientStopParams(null);

export const FX_GRADIENT_MAP_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_strength;
uniform vec4 u_black_point;
uniform vec4 u_shadows;
uniform vec4 u_midtones;
uniform vec4 u_highlights;
uniform vec4 u_white_point;
uniform float u_film;   // #2794: tone + stops are authored in encoded space
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 c = texture(u_tex, v_cuv);
  o = c; // strength 0 returns the source byte-for-byte
  if (u_strength > 0.0 && c.a > 1e-6) {
    vec3 s = clamp(c.rgb / c.a, 0.0, 1.0);
    float lum = dot(u_film > 0.5 ? kc_lin2srgb(s) : s, vec3(0.2126, 0.7152, 0.0722));
    vec3 stops[5];
    stops[0] = u_black_point.rgb;
    stops[1] = u_shadows.rgb;
    stops[2] = u_midtones.rgb;
    stops[3] = u_highlights.rgb;
    stops[4] = u_white_point.rgb;
    vec3 mapped = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float w = clamp(1.0 - abs(lum - float(i) * 0.25) * 4.0, 0.0, 1.0);
      mapped += stops[i] * w;
    }
    if (u_film > 0.5) mapped = kc_srgb2lin(mapped);
    o = vec4(mix(s, mapped, clamp(u_strength, 0.0, 1.0)) * c.a, c.a);
  }
}
`;

export const FX_GRADIENT_MAP_DESCRIPTOR = {
  label: 'Gradient Map',
  film: true,
  hint: 'Re-colors the stage by its own luminance through the standing Look’s gradient: shadows, midtones and highlights take the gradient’s colours. Strength is the guard — on flat material a full map goes extreme fast.',
  pad: 0,
  animated: false,
  params: {
    strength: {
      type: 'float',
      label: 'Strength',
      min: 0,
      max: 1,
      step: 0.05,
      def: 0.6,
      ui: 'slider',
      hint: 'How far the gradient takes over. 0 is the stage untouched; 1 is the full map.',
    },
    // The five stops: Look-recipe constants attached by the scene
    // contract, never performer-edited (the #2252 knob home). Defaults
    // are the default gradient (fx/gradientMap.mjs DEFAULT_GRADIENT_STOPS).
    black_point: {
      type: 'color',
      label: 'Black Point',
      def: GRADIENT_MAP_DEFAULT_STOPS.black_point,
      ui: 'color',
      hint: 'The colour shadows take (the Look’s recipe, not a performer control).',
    },
    shadows: {
      type: 'color',
      label: 'Shadows',
      def: GRADIENT_MAP_DEFAULT_STOPS.shadows,
      ui: 'color',
      hint: 'The colour low tones take (the Look’s recipe, not a performer control).',
    },
    midtones: {
      type: 'color',
      label: 'Midtones',
      def: GRADIENT_MAP_DEFAULT_STOPS.midtones,
      ui: 'color',
      hint: 'The colour mid tones take — where the saturated colour lives (the Look’s recipe).',
    },
    highlights: {
      type: 'color',
      label: 'Highlights',
      def: GRADIENT_MAP_DEFAULT_STOPS.highlights,
      ui: 'color',
      hint: 'The colour high tones take — the hue shift against the midtones lives here (the Look’s recipe).',
    },
    white_point: {
      type: 'color',
      label: 'White Point',
      def: GRADIENT_MAP_DEFAULT_STOPS.white_point,
      ui: 'color',
      hint: 'The colour highlights take (the Look’s recipe, not a performer control).',
    },
  },
};

export const FX_SHADER_EFFECTS = [
  // 2x fbm-3 noise lookups: the costliest template FX — a quality scaler.
  [
    'displace',
    {
      fs: FX_DISPLACE_FS,
      descriptor: FX_DISPLACE_DESCRIPTOR,
      file: 'fxShaders.mjs:displace',
      cost: {
        tier: 2,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 1.6,
        notes: '2x fbm-3 noise, plus 2x fbm-2 when warp > 0 (branch skipped at warp 0); warp cost scales with octaves',
      },
    },
  ],
  [
    'tear',
    {
      fs: FX_TEAR_FS,
      descriptor: FX_TEAR_DESCRIPTOR,
      file: 'fxShaders.mjs:tear',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.5, notes: 'single noise lookup + shear' },
    },
  ],
  [
    'slice',
    {
      fs: FX_SLICE_FS,
      descriptor: FX_SLICE_DESCRIPTOR,
      file: 'fxShaders.mjs:slice',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.3, notes: 'one remapped texture read' },
    },
  ],
  [
    'scanlines',
    {
      fs: FX_SCANLINES_FS,
      descriptor: FX_SCANLINES_DESCRIPTOR,
      file: 'fxShaders.mjs:scanlines',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.3, notes: 'cheap mask multiply' },
    },
  ],
  [
    'dither',
    {
      fs: FX_DITHER_FS,
      descriptor: FX_DITHER_DESCRIPTOR,
      file: 'fxShaders.mjs:dither',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.2, notes: 'pure ALU Bayer threshold, no taps' },
    },
  ],
  [
    'stipple',
    {
      fs: FX_STIPPLE_FS,
      descriptor: FX_STIPPLE_DESCRIPTOR,
      file: 'fxShaders.mjs:stipple',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.2, notes: 'pure ALU dot-screen threshold, no taps' },
    },
  ],
  [
    'riso',
    {
      fs: RISO_GLSL,
      descriptor: FX_RISO_DESCRIPTOR,
      file: 'risoFinish.mjs:RISO_GLSL',
      cost: {
        tier: 3,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 0.25,
        notes: '2 taps (frame + misregistered self), multiply in straight space',
      },
    },
  ],
  [
    'solarize',
    {
      fs: FX_SOLARIZE_FS,
      descriptor: FX_SOLARIZE_DESCRIPTOR,
      file: 'fxShaders.mjs:solarize',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.2, notes: 'pure ALU color op' },
    },
  ],
  [
    'edge',
    {
      fs: FX_EDGE_FS,
      descriptor: FX_EDGE_DESCRIPTOR,
      file: 'fxShaders.mjs:edge',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.4, notes: '3x3 kernel, 9 taps' },
    },
  ],
  [
    'sharpen',
    {
      fs: FX_SHARPEN_FS,
      descriptor: FX_SHARPEN_DESCRIPTOR,
      file: 'fxShaders.mjs:sharpen',
      cost: {
        tier: 3,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 0.35,
        notes: '5 taps (centre + 4), cross unsharp mask; no blur pass',
      },
    },
  ],
  [
    'haze',
    {
      fs: FX_HAZE_FS,
      descriptor: FX_HAZE_DESCRIPTOR,
      file: 'fxShaders.mjs:haze',
      cost: { tier: 3, memoryBytes: 1920 * 1080 * 8, timeMs: 0.2, notes: 'single tap, pure ALU veil' },
    },
  ],
  [
    'halo',
    {
      fs: FX_HALO_FS,
      descriptor: FX_HALO_DESCRIPTOR,
      file: 'fxShaders.mjs:halo',
      cost: {
        tier: 2,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 1.1,
        notes: '12 ring taps (two rings of six) + vignette; a quality scaler, not cosmetic — cost is the tap count',
      },
    },
  ],
  [
    'bloom',
    {
      fs: FX_BLOOM_FS,
      fsGlow: FX_BLOOM_GLOW_FS,
      descriptor: FX_BLOOM_DESCRIPTOR,
      file: 'fxShaders.mjs:bloom',
      cost: {
        tier: 2,
        memoryBytes: Math.round(((1920 * 1080 * 8) / 16) * 1.34),
        timeMs: 2.0, // sandbox A/B (software GL, 128px, net of upload): bloom 7.1 ms vs halo 3.2 ms vs grade 1.0 — declared at ~2x halo
        notes:
          'gated 4x4 bright-pass at 1/4 size (16 taps) + hardware generateMipmap + 7 trilinear mip taps; no blur pass, no pyramid of passes',
      },
    },
  ],
  [
    'grade',
    {
      fs: FX_GRADE_FS,
      descriptor: FX_GRADE_DESCRIPTOR,
      file: 'fxShaders.mjs:grade',
      cost: {
        tier: 3,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 0.45,
        notes: 'OKLCH round trip: 2 matrices + cbrt/cube, pure ALU, no taps',
      },
    },
  ],
  [
    'gradientMap',
    {
      fs: FX_GRADIENT_MAP_FS,
      descriptor: FX_GRADIENT_MAP_DESCRIPTOR,
      file: 'fxShaders.mjs:gradientMap',
      cost: {
        tier: 3,
        memoryBytes: 1920 * 1080 * 8,
        timeMs: 0.25,
        notes: 'single tap, luminance + 5-stop hat-weight ramp, pure ALU',
      },
    },
  ],
];

// The registry reads the cost declarations straight out of the definitions
// above — there is no parallel cost-only map to drift out of sync.
for (const [kind, def] of FX_SHADER_EFFECTS) {
  registerCostTier(`fx/${kind}`, def.cost);
}

export const FX_SHADER_KINDS = FX_SHADER_EFFECTS.map(([kind]) => kind);

/**
 * Register all five Phase-2 effects on a bridge. Call once per bridge
 * (the template registry throws on duplicate kinds — fail closed).
 */
export function registerFxShaders(bridge, gl) {
  for (const [kind, def] of FX_SHADER_EFFECTS) {
    registerTemplateEffect(bridge, gl, kind, def);
  }
}

/**
 * compileFxPrimitives (SVG) -> compileFxShaders (GL): the GL-side effect
 * compiler. Sanitizes the layer's effects array and maps it to bridge
 * chain steps { kind, params }. Unknown kinds are dropped and
 * params are clamped/defaulted — fail closed, never throws.
 * Grain is procedural (#1079): no aux texture exists for any kind.
 *
 * Template effects sanitize against their own descriptors (single source
 * of truth, mirroring the SVG catalog ranges). The five Phase-1 builtin
 * kinds pass params through untouched — they apply their own defaults at
 * upload, exactly as before.
 */
const BUILTIN_FX_KINDS = new Set(['rgbSplit', 'grain', 'blur', 'posterize', 'invert']);

function sanitizeOne(fx) {
  if (!fx || typeof fx !== 'object' || typeof fx.kind !== 'string') return null;
  const { kind } = fx;
  const src = fx.params && typeof fx.params === 'object' ? fx.params : {};
  if (BUILTIN_FX_KINDS.has(kind)) return { kind, params: { ...src } };
  let descriptor;
  try {
    descriptor = getTemplateEffect(kind).descriptor;
  } catch {
    return null; // unknown kind: fail closed (dropped)
  }
  return { kind, params: sanitizeParams(descriptor, src) };
}

export function compileFxShaders(effects) {
  if (!Array.isArray(effects)) return [];
  return effects
    .map((fx) => {
      const step = sanitizeOne(fx);
      return step && fx.wet >= 0 && fx.wet < 1 ? { ...step, wet: fx.wet } : step; // fading (gl/layerEase.mjs)
    })
    .filter(Boolean);
}

/** Test helper: which shared chunks does each effect actually call? */
export function fxChunksUsed() {
  const out = {};
  for (const [kind, def] of FX_SHADER_EFFECTS) out[kind] = chunksUsedBy(def.fs);
  return out;
}
