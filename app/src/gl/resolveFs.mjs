/** Final resolve: 16F premultiplied -> RGBA8 premultiplied bytes.
 *  Flips v so readPixels returns top-first rows (resvg's convention).
 *  #532 PR1: ACES + exposure + Bayer compiled in, bypassed when
 *  u_aces=0 and u_dither=0 so goldens stay pixel-identical. PR2 flips the flags.
 *
 *  #2794 FILM: with u_film on, the 16F buffer holds LINEAR light (the
 *  whole pipeline decoded on read), exposure applies in stops before
 *  the curve, the ACES fit is replaced by the filmic sigmoid on OKLCH
 *  lightness (gl/filmCurve.mjs — hue and chroma held, gamut scale-back
 *  along the hue ray), and the single sRGB encode happens here, after
 *  the curve, before FXAA/shape/dither. The u_fake shoulder retires
 *  under FILM (the curve's shoulder is the real one); contact and wrap
 *  keep working, in linear. With u_film off every stage below is the
 *  pre-FILM resolve byte for byte — the bypass condition included.
 *
 *  #2795: with u_stbnMode on, the dither (still last, still u_dither of
 *  amplitude) reads the spatiotemporal blue-noise mask (gl/stbn.mjs)
 *  instead of the 4×4 Bayer: two decorrelated slices (frame mod 32 and
 *  +16) form a TPDF of ±1 LSB, so slow dark gradients stop showing the
 *  Bayer cross-hatch and the pattern moves with the take frame instead
 *  of sitting on the screen. Mode off is the Bayer line exactly as
 *  before — every golden byte-identical.
 */
import { injectCommon } from './effects/chunks.mjs';
import { filmCurveGlsl } from './filmCurve.mjs';
import { filmFold } from './filmFold.mjs';

const RESOLVE_FS_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_aces;      // 0 = clamp-only bypass (PR1)
uniform float u_exposure;  // default 1.0
uniform float u_dither;    // 0 = off; PR2 ~0.5/255
uniform float u_present;   // 1 = writing the VISIBLE canvas (its row 0 is the bottom); 0 = a readback target (row 0 read first)
uniform float u_shape;     // #706 cell size in px. 0 = off
uniform float u_fxaa;      // #740 PR1 probe: 0 = bypass (pixel-identical), >=0.5 = FXAA
uniform vec2 u_weave;      // #741 gate weave: sample-position offset in output px; (0,0) = byte-identical
uniform vec4 u_fake;       // x contact, y wrap, z shoulder. 0 = off
uniform vec2 u_light;      // sun direction in UV
uniform float u_film;      // #2794: 1 = buffer is linear; filmic curve + the one sRGB encode. 0 = pre-FILM resolve
uniform sampler2D u_stbn;  // #2795: the STBN atlas (512x256 R8; slice s in the 64x64 cell ((s mod 8)*64, (s/8)*64))
uniform float u_stbnMode;  // #2795: 0 = 4x4 Bayer (default), 1 = STBN TPDF
uniform float u_stbnFrame; // #2795: the take/performance frame; the mask slice is frame mod 32
in vec2 v_cuv;
out vec4 o;
${filmCurveGlsl()}
vec3 unpre(vec3 c, float a) { return a > 1e-6 ? c / a : vec3(0.0); }

// Narkowicz ACES fit. Not identity at exposure 1 — that is why PR1 bypasses.
vec3 acesNarkowicz(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float bayer4(vec2 frag) {
  ivec2 i = ivec2(mod(floor(frag), 4.0));
  int idx = i.x + i.y * 4;
  const int[16] m = int[16](
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  );
  return (float(m[idx]) + 0.5) / 16.0;
}

// #2795: one mask texel. The mask tiles every 64 px in x and y (the
// fragment coordinate mod 64), and slice s lives in its atlas cell.
float stbnTap(vec2 frag, int slice) {
  ivec2 cell = ivec2(slice % 8, slice / 8) * 64;
  ivec2 px = cell + (ivec2(floor(frag)) & 63);
  return texelFetch(u_stbn, px, 0).r;
}

// #2795: TPDF from two decorrelated mask reads — slices s and s+16
// (measured correlation ~0.00; gl/stbn.selfcheck.mjs pins it). a + b − 1
// is triangular on [−1, 1], so at u_dither = 1/255 the dither spans
// ±1 LSB and its shape does not vary with tone.
float stbnTpdf(vec2 frag, float frame) {
  int s = int(mod(frame, 32.0));
  return stbnTap(frag, s) + stbnTap(frag, (s + 16) % 32) - 1.0;
}

// Display-referred (exposure + curve), premultiplied tap: FXAA must see the
// luma the viewer sees, so it runs after tonemap, not on linear 16F.
vec4 dispTap(vec2 uv) {
  vec4 t = texture(u_src, uv);
  vec3 c = unpre(t.rgb, t.a) * max(u_exposure, 0.0);
  if (u_film >= 0.5) c = kc_lin2srgb(filmMap(c));
  else if (u_aces >= 0.5) c = acesNarkowicz(c);
  return vec4(clamp(c, 0.0, 1.0) * t.a, t.a);
}

// Luma plus a slice of alpha: node silhouettes are texture alpha, so an edge
// against transparent must register even when the shape is dark.
float fxaaLuma(vec4 p) { return dot(p.rgb, vec3(0.299, 0.587, 0.114)) + p.a * 0.25; }

// FXAA 3.11 console path (4 corner taps + 2/4-tap blend). Returns premultiplied.
vec4 fxaa(vec2 uv, vec2 px) {
  const float REDUCE_MIN = 1.0 / 128.0;
  const float REDUCE_MUL = 1.0 / 8.0;
  const float SPAN_MAX = 8.0;
  vec4 mM = dispTap(uv);
  vec4 nw = dispTap(uv + vec2(-1.0, -1.0) * px);
  vec4 ne = dispTap(uv + vec2( 1.0, -1.0) * px);
  vec4 sw = dispTap(uv + vec2(-1.0,  1.0) * px);
  vec4 se = dispTap(uv + vec2( 1.0,  1.0) * px);
  float lM = fxaaLuma(mM), lNW = fxaaLuma(nw), lNE = fxaaLuma(ne), lSW = fxaaLuma(sw), lSE = fxaaLuma(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * (0.25 * REDUCE_MUL), REDUCE_MIN);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = min(vec2(SPAN_MAX), max(vec2(-SPAN_MAX), dir * rcpDirMin)) * px;
  vec4 rgbA = 0.5 * (dispTap(uv + dir * (1.0 / 3.0 - 0.5)) + dispTap(uv + dir * (2.0 / 3.0 - 0.5)));
  vec4 rgbB = rgbA * 0.5 + 0.25 * (dispTap(uv + dir * -0.5) + dispTap(uv + dir * 0.5));
  float lB = fxaaLuma(rgbB);
  return (lB < lMin || lB > lMax) ? rgbA : rgbB;
}

void main() {
  // #741: whole-frame sub-pixel drift. x + 0.0 == x, so (0,0) changes nothing.
  // A readback target is read row 0 first, so it wants the frame's top row there: flip. The visible canvas shows row 0
  // at the BOTTOM, so it must not flip, or the live view is upside-down against the scene, the exports and the pointer.
  vec2 suv = vec2(v_cuv.x, u_present > 0.5 ? v_cuv.y : 1.0 - v_cuv.y) + u_weave / vec2(textureSize(u_src, 0));
  vec4 s = texture(u_src, suv);
  if (u_film < 0.5 && u_aces < 0.5 && u_dither < 1e-8 && u_fxaa < 0.5 && u_shape < 0.5) {
    o = clamp(s, 0.0, 1.0);
    return;
  }
  vec3 c = unpre(s.rgb, s.a) * max(u_exposure, 0.0);
  if (u_fake.x > 0.0 || u_fake.y > 0.0 || u_fake.z > 0.0) {
    vec2 px = 1.0 / vec2(textureSize(u_src, 0));
    vec2 dir = length(u_light) > 1e-4 ? normalize(u_light) : vec2(0.4, 0.7);
    if (u_fake.x > 0.0) {
      float occ = texture(u_src, suv - dir * 6.0 * px).a;
      c *= 1.0 - u_fake.x * occ * 0.45;
    }
    if (u_fake.y > 0.0) {
      // Wrap mixes toward a warm shadow colour authored in sRGB; under
      // FILM c is linear, so the constant decodes and luma is luminance.
      vec3 lw = u_film >= 0.5 ? vec3(0.2126, 0.7152, 0.0722) : vec3(0.299, 0.587, 0.114);
      vec3 wrapCol = u_film >= 0.5 ? kc_srgb2lin(vec3(0.16, 0.08, 0.05)) : vec3(0.16, 0.08, 0.05);
      float luma = dot(c, lw);
      c = mix(c, mix(wrapCol, c, clamp(luma, 0.0, 1.0)), u_fake.y);
    }
    // #2794: the fake shoulder retires under FILM — the filmic curve's
    // shoulder does this job for real, and stacking both double-rolls.
    if (u_fake.z > 0.0 && u_film < 0.5) {
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      c += u_fake.z * pow(clamp(luma, 0.0, 1.0), 8.0) * vec3(1.0, 0.92, 0.8);
    }
  }
  // #2794: FILM replaces ACES — sigmoid on OKLCH lightness, then the
  // pipeline's single sRGB encode. FILM off is the pre-FILM line below.
  if (u_film >= 0.5) c = kc_lin2srgb(filmMap(c));
  else if (u_aces >= 0.5) c = acesNarkowicz(c);
  float a = s.a;
  // #740: between tonemap and dither — dither stays the last thing to touch pixels.
  if (u_fxaa >= 0.5) {
    vec4 f = fxaa(suv, 1.0 / vec2(textureSize(u_src, 0)));
    c = unpre(f.rgb, f.a);
    a = f.a;
  }
  if (u_shape >= 0.5) {
    vec2 px = vec2(textureSize(u_src, 0));
    vec2 cell = floor(gl_FragCoord.xy / u_shape);
    vec2 center = (cell + 0.5) * u_shape;
    vec2 sampleUv = vec2(center.x / px.x, 1.0 - center.y / px.y);
    vec4 tap = texture(u_src, sampleUv);
    // Shape dots are sized by display luma; under FILM the tap is linear
    // premultiplied, so encode (clamped) before the luma weights.
    vec3 tapRgb = u_film >= 0.5 ? kc_lin2srgb(clamp(tap.rgb, vec3(0.0), vec3(1.0))) : tap.rgb;
    float luma = dot(tapRgb, vec3(0.299, 0.587, 0.114));
    float radius = (1.0 - clamp(luma, 0.0, 1.0)) * u_shape * 0.5;
    float d = length(gl_FragCoord.xy - center);
    if (d < radius) c = mix(c, vec3(0.08, 0.05, 0.03), 0.85);
  }
  if (u_dither > 1e-8) {
    float b = bayer4(gl_FragCoord.xy) - 0.5;
    // #2795: STBN replaces the Bayer value wholesale when armed — the
    // Bayer line above stays first and untouched so mode 0 is the
    // pre-#2795 resolve byte for byte.
    if (u_stbnMode >= 0.5) b = stbnTpdf(gl_FragCoord.xy, u_stbnFrame);
    c += vec3(b * u_dither);
  }
  c = clamp(c, 0.0, 1.0);
  o = vec4(c * a, clamp(a, 0.0, 1.0));
}`;

// The kc_ chunk library (sRGB decode/encode, Oklab) rides along the
// same way QUAD_FS carries it; FILM off never calls into it.
export const RESOLVE_FS = injectCommon(RESOLVE_FS_SRC);

// #2794 FILM — the lean (FILM-off) resolve: every u_film test read as its constant at u_film = 0 (shaders.mjs
// filmFold, which explains why). FILM-on frames keep RESOLVE_FS.
export const RESOLVE_FILM_TESTS = Object.freeze([
  ['u_film >= 0.5', 'false', 5], // filmic curve (tap + main), wrap luma weights, wrap colour, shape-dot encode
  ['u_film < 0.5', 'true', 2], // the bypass condition, the fake shoulder's retirement
]);
export const RESOLVE_FS_LEAN = filmFold(RESOLVE_FS, RESOLVE_FILM_TESTS, 'RESOLVE_FS');

// FILM with FXAA on (the live stage). Inside RESOLVE_FS every one of FXAA's 9 taps works out the film curve again, ten
// curves a pixel. This pass works it out once for each pixel, and the lean resolve smooths the result. It is dispTap at
// u_film = 1 on the texels the taps read, so the picture is the one RESOLVE_FS draws, to half-float rounding.
export const FILM_DISPLAY_FS = injectCommon(`#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_exposure;
out vec4 o;
${filmCurveGlsl()}
void main() {
  vec4 t = texelFetch(u_src, ivec2(gl_FragCoord.xy), 0);
  vec3 c = (t.a > 1e-6 ? t.rgb / t.a : vec3(0.0)) * max(u_exposure, 0.0);
  o = vec4(clamp(kc_lin2srgb(filmMap(c)), 0.0, 1.0) * t.a, t.a);
}`);
