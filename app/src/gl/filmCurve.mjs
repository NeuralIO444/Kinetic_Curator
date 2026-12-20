/** #2794 FILM Part B — the filmic curve with chroma held (L2).
 *
 *  The resolve's FILM-on curve replaces the Narkowicz ACES fit (which
 *  stays, untouched, for FILM off). ACES per channel desaturates bright
 *  colour toward white and skews hue near the top; the #2414 ruling is
 *  full chroma, never white. So the curve here is an AgX-style sigmoid
 *  applied to OKLCH LIGHTNESS ONLY: hue and chroma are kept, and when
 *  the mapped colour leaves the sRGB gamut, chroma scales back along
 *  the hue ray until it fits — never a per-channel clip, never a
 *  desaturation toward white.
 *
 *  The sigmoid works in stops of L around a middle-grey anchor:
 *    x  = log2(L / L_MID)            (stops above/below middle grey)
 *    g  = a * tanh(CONTRAST * x / a) (soft clip, slope CONTRAST at x=0)
 *    L' = L_MID * 2^g
 *  with a = A_HI above the anchor and A_LO below it. A_HI is set so
 *  the shoulder asymptotes at L_MAX = 0.98 — film never quite reaches
 *  paper white, so even unbounded exposure keeps a gamut slice of
 *  chroma. A_LO is the longer toe. At the shipped defaults
 *  (CONTRAST = 1) the curve is the identity at the anchor with unit
 *  slope, so a Look's mid swatches land within ~2 ΔE (OKLab) of their
 *  authored hex at exposure 0, sun off (pinned in
 *  filmCurve.selfcheck.mjs). CONTRAST is the one contrast amount:
 *  1 = the AgX-base end of the range, higher moves toward AgX punchy
 *  (steeper mids, earlier saturation of the soft clip). The anchor,
 *  the contrast default and whether FILM ships on for new projects
 *  are Matt's choices (#2794); these are the modest defaults.
 *
 *  This module is the single source of truth: the GLSL the resolve
 *  runs is generated from these constants (filmCurveGlsl, the #1801
 *  accum precedent of baking recipe constants at module load), and
 *  the JS mirror below is what the selfcheck measures. The colour
 *  conversions mirror the kc_ chunks in effects/chunks.mjs exactly.
 */

import { snapExposureStops, stopsToGain } from './exposureModel.mjs';

/** Middle-grey anchor: OKLCH L of 18% linear grey (neutral L = cbrt(v)). */
export const FILM_L_MID = Math.cbrt(0.18);
/** Shoulder asymptote in L — film white sits just under paper white. */
export const FILM_L_MAX = 0.98;
/** Shoulder length in stops of L, derived from the asymptote. */
export const FILM_A_HI = Math.log2(FILM_L_MAX / FILM_L_MID);
/** Toe length in stops of L — longer and gentler than the shoulder. */
export const FILM_A_LO = 2.6;
/** The one contrast amount. 1 = AgX-base end; higher = punchier. */
export const FILM_CONTRAST = 1.0;

/** sRGB -> linear, one channel. Mirror of kc_srgb2lin (chunks.mjs). */
export function srgb2lin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Linear -> sRGB, one channel. Mirror of kc_lin2srgb (chunks.mjs). */
export function lin2srgb(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export const srgb2lin3 = ([r, g, b]) => [srgb2lin(r), srgb2lin(g), srgb2lin(b)];
export const lin2srgb3 = ([r, g, b]) => [lin2srgb(r), lin2srgb(g), lin2srgb(b)];

/** Linear sRGB -> Oklab. Mirror of kc_lin2oklab (chunks.mjs). */
export function lin2oklab([r, g, b]) {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const cr = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1 / 3);
  const lr = cr(l);
  const mr = cr(m);
  const sr = cr(s);
  return [
    0.2104542553 * lr + 0.793617785 * mr - 0.0040720468 * sr,
    1.9779984951 * lr - 2.428592205 * mr + 0.4505937099 * sr,
    0.0259040371 * lr + 0.7827717662 * mr - 0.808675766 * sr,
  ];
}

/** Oklab -> linear sRGB. Mirror of kc_oklab2lin (chunks.mjs). */
export function oklab2lin([L, a, b]) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Linear sRGB -> OKLCH (L, C, H radians). */
export function lin2oklch(rgb) {
  const [L, a, b] = lin2oklab(rgb);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

/** OKLCH (L, C, H radians) -> linear sRGB. */
export function oklch2lin([L, C, H]) {
  return oklab2lin([L, C * Math.cos(H), C * Math.sin(H)]);
}

/**
 * The sigmoid on OKLCH lightness. Monotonic, identity at the anchor
 * (unit slope at the shipped contrast), toe below, shoulder above
 * asymptoting at FILM_L_MAX. L <= 0 maps to 0 (black stays black).
 */
export function filmCurveL(L, contrast = FILM_CONTRAST) {
  if (!(L > 1e-6)) return 0;
  const x = Math.log2(L / FILM_L_MID);
  const a = x >= 0 ? FILM_A_HI : FILM_A_LO;
  const g = a * Math.tanh((contrast * x) / a);
  return FILM_L_MID * Math.pow(2, g);
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-9 && v <= 1 + 1e-9);

/**
 * One exposed linear colour through the FILM curve: sigmoid on L,
 * hue and chroma kept, chroma scaled back along the hue ray only as
 * far as the sRGB gamut requires. Returns display-referred LINEAR
 * rgb in [0,1]^3 (the resolve encodes to sRGB after this, once).
 * Negative input channels (a blend can produce them) clamp to 0
 * before the curve — light below black has no hue to hold.
 */
export function filmMapLinear(rgb, contrast = FILM_CONTRAST) {
  const [L, C, H] = lin2oklch(rgb.map((v) => Math.max(v, 0)));
  const Lp = filmCurveL(L, contrast);
  if (Lp <= 0 || C <= 0) return oklch2lin([Lp, 0, H]);
  let scale = 1;
  if (!inGamut(oklch2lin([Lp, C, H]))) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklch2lin([Lp, C * mid, H]))) lo = mid;
      else hi = mid;
    }
    scale = lo;
  }
  return oklch2lin([Lp, C * scale, H]);
}

/**
 * One pixel through the FILM resolve stages: exposure in stops, the
 * curve, then the single sRGB encode (dither is presentation grain
 * and stays out of the mirror — the exposureModel precedent).
 * Input is straight linear scene colour; output is sRGB-encoded.
 */
export function filmResolveMirror(rgb, stops, contrast = FILM_CONTRAST) {
  const gain = stopsToGain(snapExposureStops(stops));
  return lin2srgb3(
    filmMapLinear(
      rgb.map((v) => v * gain),
      contrast,
    ),
  );
}

// GLSL float literal for a recipe constant (the accum.mjs precedent).
const glslFloat = (v) => {
  const s = Number(v).toPrecision(10);
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};

/**
 * The curve as GLSL, constants baked from this module. Requires the
 * kc_ chunk library in scope (kc_lin2oklab, kc_oklab2lin,
 * kc_oklab2oklch, kc_oklch2oklab) — resolveFs.mjs injects it.
 * filmMap mirrors filmMapLinear: sigmoid on L, gamut scale-back by
 * bisection on chroma (10 steps resolve the scale to ~1/1024, below
 * one 8-bit step of chroma anywhere in the gamut).
 */
export function filmCurveGlsl() {
  return `
// #2794 FILM curve — generated by gl/filmCurve.mjs; edit constants there.
float filmCurveL(float L) {
  if (L <= 1e-6) return 0.0;
  float x = log2(L / ${glslFloat(FILM_L_MID)});
  float a = x >= 0.0 ? ${glslFloat(FILM_A_HI)} : ${glslFloat(FILM_A_LO)};
  float g = a * tanh(${glslFloat(FILM_CONTRAST)} * x / a);
  return ${glslFloat(FILM_L_MID)} * exp2(g);
}
bool filmInGamut(vec3 c) {
  return all(greaterThanEqual(c, vec3(-1e-5))) && all(lessThanEqual(c, vec3(1.0 + 1e-5)));
}
vec3 filmMap(vec3 lin) {
  vec3 lch = kc_oklab2oklch(kc_lin2oklab(max(lin, vec3(0.0))));
  float Lp = filmCurveL(lch.x);
  if (Lp <= 0.0 || lch.y <= 0.0) return kc_oklab2lin(kc_oklch2oklab(vec3(Lp, 0.0, lch.z)));
  float scale = 1.0;
  if (!filmInGamut(kc_oklab2lin(kc_oklch2oklab(vec3(Lp, lch.y, lch.z))))) {
    float lo = 0.0;
    float hi = 1.0;
    for (int i = 0; i < 10; i++) {
      float mid = (lo + hi) * 0.5;
      if (filmInGamut(kc_oklab2lin(kc_oklch2oklab(vec3(Lp, lch.y * mid, lch.z))))) lo = mid;
      else hi = mid;
    }
    scale = lo;
  }
  return kc_oklab2lin(kc_oklch2oklab(vec3(Lp, lch.y * scale, lch.z)));
}
`;
}
