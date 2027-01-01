/**
 * ACCUM on GPU — Phase 4 (#190, absorbs #169's re-planned spec).
 * Browser-safe (pure ESM, no Node imports; only imports inside src/gl/).
 *
 * THE SHARED RECIPE. This module is the single source of truth for the
 * accumulation feedback loop. The future live loop and
 * `studio.py render --accum` both run this exact code — per #169's rule
 * the two paths share the recipe or the export refuses. There is no
 * 2D-canvas implementation (#190 rescinds #169's "no WebGL" rule, which was
 * written for the SVG era; the old useAccumulationBuffer path stays for the
 * SVG live canvas until the live loop migrates, but it is not the recipe).
 *
 * Recipe — per frame, on premultiplied 16F textures, opaque buffer:
 *
 * #309: the feedback pair runs at HALF resolution (logical size on the
 * retina/live path — bridge.layer('__accum__', { div: dprScale })). The
 * incoming frame is resampled down to the pair's size first (manual
 * bilinear, exact for any dprScale), and the returned target is upscaled
 * for presentation by the caller (renderer.presentUpscaled / the live
 * loop). Echo taps, weights, and the mix are untouched.
 *
 *   0. (pre) Resample (#309) — a backing-store-sized frame is resampled
 *      down to the pair's size first (manual bilinear, exact for any
 *      dprScale). Skipped when the frame already matches the pair
 *      (resDiv = 1: stills/export).
 *   1. Echoes (Phase B3): a ring buffer of past frames is mixed into the
 *      incoming frame — tap i holds the frame from i+1 steps ago, additive
 *      ghosts. Skipped at echoes = 0 (no ring, no mix pass).
 *   2. Feed (Phase B2): flow-advected feedback — the buffer is sampled at
 *      uv + flow(uv) * strength through a small in-shader noise field, so
 *      trails curl as they decay. Skipped at flow = 0 (exact old buffer).
 *   3. Fade/decay + feedback: accum.rgb lerps toward the palette background
 *      (keep = fade, 0..0.99) — #287 fade-to-paper: on light grounds
 *      trails fall toward the paper, not black. The background rides in
 *      the recipe params (bg, parsed from the background CSS color);
 *      black (the default) keeps the old `rgb *= keep` exactly.
 *      #1800: the keep is SPECTRAL — a vec3 whose channels decay on
 *      different clocks (half-lives R ×1.35, G ×1, B ×0.72 around the
 *      FADE rate), so a trail's colour becomes its age: fresh light in
 *      the frame's own colours, warming through amber into deep ember
 *      red as it dies — the P7 phosphor's two-layer decay, colour film's
 *      uneven dye fade. Green carries the slider's rate exactly, so
 *      FADE means what it always meant; only the other clocks differ.
 *      Sampled through the Phase A feedback transform — per-frame zoom +
 *      spin (TUNNEL, light-tunnels) and radial RGB channel separation
 *      (PRISM). All amounts 0/off by default: the transform is skipped and
 *      the sample is exactly the old one (the optics no-op precedent).
 *   3. (removed #308) — the instrument has no gaussian blur, so there is no
 *      blur-over-time: the incoming frame lands sharp. Old marks go soft
 *      through the glow system instead.
 *   4. Composite:    accum = frame OVER accum      (premultiplied source-over)
 *   5. Mip-chain bloom (#308): downsample accum to 1/8 (8x8 box) into a
 *      mipmapped glow target — the hardware builds the chain
 *      (generateMipmap), near-free. The glow pass samples a smaller mip
 *      level: accum.rgb += bloomAmount * mipGlow.
 *   6. Stipple diffusion + chromatic offset (#308): the same glow read is
 *      scattered into fading dots (pointillist, not airbrushed — Haeckel's
 *      engraving language, Davis's print logic) and shifted slightly per
 *      RGB channel at the edges. The wider warm pass (halation) reads a
 *      smaller mip with a red/warm bias:
 *      accum.rgb += halationAmount * warm * stippledGlow.
 *      (#1803: `warm` is the active palette's derived tint —
 *      halationTintForPalette; the #169 constant is its fallback.)
 *   7. Highlight soft-ceiling (#1801): each glow tier's add-back is
 *      shaped by softCeil() in GLOW_FS — identity at/below the knee
 *      (1.0), a smooth invertible shoulder above it, asymptoting at
 *      the ceiling (2.5). It replaces the hard min(lit, 1.0) clamp
 *      that pinned hot cores to flat white (the bloom ratchet,
 *      docs/ACCUM.md B1). Sub-knee content is bit-identical to the
 *      pre-#1801 loop, and optics = 0 never reaches the glow pass,
 *      so the optics = 0 path is untouched.
 *
 * One amount drives 5/6: `optics` 0..1 (the GLOW slider next to FADE).
 * optics = 0 reduces the recipe to fade + over — the pass is a no-op, not a
 * second engine. Everything is off by default: the module is only invoked
 * when the scene contract carries accum.enabled (contract.accum null ->
 * plain renderScene, zero new passes).
 *
 * Earn-back rule (#308): there is no blur quality setting and no hidden
 * path back to gaussian blur anywhere in this module. If Matt's eyes miss
 * it, it earns its way back through an issue — not through a flag.
 *
 * Era note: the 2D-canvas era faded ALPHA (destination-in *= keep) over the
 * page background. The GPU recipe fades LIGHT toward black (rgb *= keep) on
 * an opaque buffer — that is what #169 means by "ACCUM fade is already
 * faking" halation, and it is the documented light-feel: trails decay like
 * phosphor, new ink lands over, bloom lifts the bright cores warm.
 *
 * Precision: working buffers are RGBA16F (same as the renderer); the JS
 * mirror below is float64, so cross-checks use an epsilon, not exactness.
 */

import { FULL_VS, COPY_FS } from './shaders.mjs';
import { buildProgramChecked, auditProgramChecked } from './debug/diagnostics.mjs';
import { registerCostTier } from './costTiers.mjs';
import { sampleFlowField } from './flowField.mjs';
import { srgb2lin3 } from './filmCurve.mjs'; // #2794 FILM: ground/tint decode at upload
import { injectCommon } from './effects/chunks.mjs'; // #2794: kc_lin2srgb for the glow gate

export const ACCUM_VERSION = 2;

/** Bridge layer id owning the feedback ping-pong (bridge-owned textures). */
export const ACCUM_LAYER_ID = '__accum__';

/** Glow scratch resolution: 1/8 of the canvas per axis (base of the mip chain). */
export const GLOW_DIV = 8;

/** Stipple dot pitch in device px — the engraving grain of the glow. */
export const STIPPLE_PITCH = 3;

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

/** #169's halation tint: the fixed warm bias every look used to share.
 *  #1803 demotes it to the FALLBACK — it is what the recipe carries when
 *  no palette rides the call, and what a palette with no usable chroma
 *  spread (single-colour / monochrome) falls back to, so monochrome work
 *  keeps the classic warm halation. Frozen: opticsDerived hands out
 *  copies, never this array. */
export const HALATION_TINT_FALLBACK = Object.freeze([1.0, 0.6, 0.35]);

/** All recipe fields derived from the optics amount — one place, so audio
 *  modulation (applyAudioEnvelope) recomputes exactly what the base params
 *  carry. o = 0 is exactly the old path (no glow). There are no blur
 *  sigmas here (#308): the glow is mip-chain bloom + stipple diffusion +
 *  chromatic offset, and nothing in this module can ask for a gaussian.
 *  Exported for #1490: the spectral warp (gl/spectrumWarp.mjs) lifts the
 *  glow's grain from treble through this same recompute, so a warped frame
 *  can never carry optics fields that disagree with each other. */
export function opticsDerived(o) {
  return {
    optics: o,
    // Mip-chain bloom (#308): which mip level of the glow target to read.
    // The target's base level is canvas/8, so lod 1 ≈ canvas/16, lod 2 ≈
    // canvas/32, lod 3 ≈ canvas/64 — sampling a smaller mip *is* the blur,
    // built by the hardware for free.
    bloomAmount: 0.22 * o,
    bloomLod: 1.0 + o, // 1.0 -> 2.0: the tight glow widens with the slider
    halationAmount: 0.16 * o,
    halationLod: 2.0 + o, // 2.0 -> 3.0: wider + warmer than bloom, per #169's role
    halationTint: [...HALATION_TINT_FALLBACK], // #1803: the no-palette fallback; accumRecipeParams derives the tint from the palette when one rides the call
    // Stipple diffusion (#308): how pointillist the glow reads, 0..1. The
    // dot density still tracks local luminance (bright cores stay solid,
    // only the falloff dissolves into dots), so 1 is engraving, not noise.
    stipple: o,
    // Chromatic offset (#308): radial RGB shift at the edges, in texels of
    // the sampled mip level — reads as softness, near-zero cost.
    chromaTexels: 1.5 * o,
  };
}

/** #1800 — the spectral spread: per-channel half-lives as multiples of the
 *  FADE half-life (docs/ACCUM.md: the slider's keep = 0.5^(1/FADE), so FADE
 *  is a half-life in frames). Red decays slowest, green at the FADE rate,
 *  blue fastest — the sim-validated starting point from the ACCUM eval
 *  (2026-10-27). Recipe constant v1: no panel control, no contract field;
 *  a performer-facing amount is a later slice's question, not this one's. */
export const SPECTRAL_HALF_LIFE = Object.freeze([1.35, 1.0, 0.72]);

/** Per-channel keeps for a scalar keep. keep = 2^(−1/H) for the FADE
 *  half-life H, and channel c's half-life is H × ratio_c, so
 *  keep_c = keep^(1/ratio_c). The G channel sits at ratio 1 and is
 *  returned as the input itself — bit-exact, so the rate the performer
 *  dialed is the rate green actually decays at. keep 0 and 1 map to
 *  all-0 and all-1 (the fade floor and the LEAVE hold), non-finite to 0
 *  (the #763 safe direction). Unit ratios [1, 1, 1] return [k, k, k]
 *  bit-exactly: spread 0 IS the legacy scalar recipe, no drift — the
 *  optics no-op precedent, one level down. */
export function spectralKeep(keep, ratios = SPECTRAL_HALF_LIFE) {
  const k = Number.isFinite(Number(keep)) ? Math.min(1, Math.max(0, Number(keep))) : 0;
  if (k <= 0) return [0, 0, 0];
  if (k >= 1) return [1, 1, 1];
  const ch = (r) => (r === 1 ? k : Math.pow(k, 1 / r));
  return [ch(ratios[0]), ch(ratios[1]), ch(ratios[2])];
}

// #1801 highlight soft-ceiling — the in-loop answer to the bloom ratchet
// (docs/ACCUM.md B1). The old GLOW_FS tail hard-clamped every channel at
// 1.0, so each frame's glow add-back pinned hot cores a little flatter
// until hue separation died and cores converged to flat white. The
// ceiling shapes the add-back instead: identity at and below the knee
// (sub-knee content is bit-identical to the pre-#1801 loop), then a
// smooth invertible Reinhard shoulder — with t = x − knee and
// span = ceiling − knee, S(x) = knee + span·t/(span + t) — asymptoting
// at the ceiling. The eval (2026-10-27) rejected accumulating through a
// filmic curve (ACES is non-invertible and compounds — it stays at the
// resolve, #532); an invertible shoulder and a plain ceiling are the two
// sanctioned in-loop shapes, and published WebGL phosphor pipelines pin
// the linear buffer at min(x, 2.5), the ceiling adopted here. The slope
// at the knee is exactly 1, so the join is seamless; the closed-form
// inverse is x = knee + span·s/(span − s) for s = S(x) − knee. Recipe
// constants v1 (no panel control, per the issue), baked into GLOW_FS at
// module load so the GPU pass and the JS mirror share one source of
// truth (the selfcheck pins the baked numbers).
export const HIGHLIGHT_KNEE = 1.0;
export const HIGHLIGHT_CEILING = 2.5;

// The shaping law itself (scalar; the mirror applies it per channel).
// At/below the knee it returns the input untouched — bit-exact — so the
// optics = 0 and sub-knee behaviour of the loop cannot drift.
export function highlightSoftCeiling(x) {
  const v = Number(x);
  const t = v - HIGHLIGHT_KNEE;
  if (!(t > 0)) return v;
  const span = HIGHLIGHT_CEILING - HIGHLIGHT_KNEE;
  return HIGHLIGHT_KNEE + (span * t) / (span + t);
}

// GLSL float literal for a recipe constant (1 -> "1.0", 2.5 -> "2.5").
const glslFloat = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/** #1803 — how much of the palette centroid's chroma the halation tint
 *  keeps. Halation is a bleed, never a saturated neon: the centroid is
 *  pulled halfway toward its own luminance grey before it tints light. */
export const HALATION_SATURATION_KEPT = 0.5;

/** #1803 — the chroma-spread floor. Below this luminance-weighted RMS
 *  chroma spread the palette has no hue direction to give (a single
 *  colour, a monochrome ramp) and the tint falls back to the constant. */
export const HALATION_CHROMA_EPS = 0.02;

// Rec601 luma — the weights GLOW_FS itself uses (dot(glow, vec3(...))),
// so "luminance" in the derivation is the luminance the shader reads.
const lum601 = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

/** #1803 — the halation tint derived from the active palette: the glow
 *  takes the look's colours instead of the stock warm constant. Pure
 *  (the JS mirror runs the same params code, so parity is free), and
 *  costless per frame — computed where recipe params are built, it
 *  changes only when the palette changes.
 *
 *  The derivation (the eval's picked shape): the palette colours'
 *  luminance-weighted centroid — the palette's energy-weighted warm
 *  pole — desaturated toward its own grey (HALATION_SATURATION_KEPT),
 *  then scaled so the channel sum equals the fallback constant's. The
 *  halation add-back is amount × tint × glow, so on a neutral core the
 *  total added light is proportional to that sum: pinning it pins the
 *  halation ENERGY to the constant's (the luminance response stays
 *  within a few percent — the selfcheck measures both). A palette with
 *  no usable chroma spread returns HALATION_TINT_FALLBACK untouched.
 *
 *  Input: the palette's swatch list (CSS hex strings, e.g.
 *  resolvePalette(...).swatches). Anything else — null, empty, garbage
 *  entries, an all-black palette — falls back too; unparseable entries
 *  parse to black (hexToRgb01), carry zero luminance weight, and drop
 *  out of the centroid on their own. The tint is derived, never typed:
 *  it appears in no panel and no project field (the DS honesty rule). */
export function halationTintForPalette(palette) {
  const fallback = () => [...HALATION_TINT_FALLBACK];
  if (!Array.isArray(palette) || palette.length === 0) return fallback();
  const cols = palette.map((c) => hexToRgb01(c));
  const lums = cols.map(lum601);
  const total = lums.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return fallback(); // an all-black palette has no light to average
  const cen = [0, 1, 2].map((c) => cols.reduce((a, col, i) => a + col[c] * lums[i], 0) / total);
  const cenLum = lum601(cen);
  // Chroma spread: the luminance-weighted RMS distance of each colour's
  // chroma vector (colour minus its own grey) from the centroid's. A
  // single colour and a monochrome ramp both sit at ~0 — no direction.
  let varSum = 0;
  for (let i = 0; i < cols.length; i++) {
    let d2 = 0;
    for (let c = 0; c < 3; c++) {
      const d = cols[i][c] - lums[i] - (cen[c] - cenLum);
      d2 += d * d;
    }
    varSum += lums[i] * d2;
  }
  if (Math.sqrt(varSum / total) < HALATION_CHROMA_EPS) return fallback();
  // Desaturate, then pin the total energy to the constant's.
  const desat = cen.map((v) => cenLum + (v - cenLum) * HALATION_SATURATION_KEPT);
  const sum = desat.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return fallback();
  const target = HALATION_TINT_FALLBACK.reduce((a, b) => a + b, 0);
  return desat.map((v) => (v * target) / sum);
}

/** #1805 — the age buffer's void sentinel: an age below 0 is no age at all
 *  (the pixel holds no living light). Ages are seconds of show time. */
export const AGE_VOID = -1;

/** #1805 — the aliveness floor: light has died when the faded buffer sits
 *  within this much difference-luminance of the fade target (the ground).
 *  1/255 — one 8-bit LSB: below it no output this instrument makes can
 *  tell the mark from the ground, on black and paper grounds alike (the
 *  fade-to-paper marks of #287 die by becoming the paper, which the
 *  difference from the ground reads exactly). */
export const AGE_LIGHT_FLOOR = 1 / 255;

/** #1805 — bytes per pixel of ONE age target (R16F, a single channel) and
 *  of the colour pair (RGBA16F × 2 targets). One age target is exactly
 *  1/8 of the pair — the issue's memory bound, asserted in the selfcheck.
 *  The age field ping-pongs (a pass may not sample the target it writes),
 *  so the field as a whole is two targets; each stays within the bound. */
export const AGE_BYTES_PER_PIXEL = 2;
export const ACCUM_PAIR_BYTES_PER_PIXEL = 16;
export const ageTargetBytes = (w, h) => Math.max(1, Math.round(w)) * Math.max(1, Math.round(h)) * AGE_BYTES_PER_PIXEL;

/**
 * #1805 — false-colour view of an age field. The backstage AGE view and
 * the still's --age-out share this ramp: age is a continuous signal, so
 * it renders Davis-continuous — a smooth phosphor-heat ramp (fresh light
 * pale gold, cooling through amber to deep ember), never a stepped scale.
 * Void is ink. data: Float32Array(w*h) of ages in seconds, bottom-first
 * (the buffer's own order); flip: true returns top-first rows (PNG /
 * canvas order). maxAge: the age that reaches the ramp's deep end.
 */
export const AGE_RAMP = Object.freeze([
  [0, [255, 243, 196]],
  [0.25, [255, 179, 64]],
  [0.6, [224, 123, 0]],
  [1, [122, 30, 0]],
]);
export function ageFalseColour(data, w, h, { maxAge = 4, flip = false } = {}) {
  const out = new Uint8ClampedArray(w * h * 4);
  const span = Number.isFinite(Number(maxAge)) && Number(maxAge) > 0 ? Number(maxAge) : 4;
  for (let y = 0; y < h; y++) {
    const sy = flip ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const a = data[sy * w + x];
      const o = (y * w + x) * 4;
      if (!(a >= 0)) {
        out[o] = 10;
        out[o + 1] = 10;
        out[o + 2] = 14;
        out[o + 3] = 255;
        continue;
      }
      const t = Math.min(1, a / span);
      let s = 0;
      while (s < AGE_RAMP.length - 2 && t > AGE_RAMP[s + 1][0]) s++;
      const [t0, c0] = AGE_RAMP[s];
      const [t1, c1] = AGE_RAMP[s + 1];
      const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      out[o] = c0[0] + (c1[0] - c0[0]) * f;
      out[o + 1] = c0[1] + (c1[1] - c0[1]) * f;
      out[o + 2] = c0[2] + (c1[2] - c0[2]) * f;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Map UI params to per-frame recipe numbers. Pure — unit-tested in Node.
 *
 * Safe ranges (#763) — the bounds live here, next to the params, and every
 * out-of-range or non-numeric input is clamped (never passed through):
 *   fade    0..0.99  feedback keep; 1.0 would recirculate forever. NaN → 0
 *                    (no feedback — the safe direction, not the loud one)
 *   optics, tunnel, prism, flow  0..1 (garbage → 0)
 *   echoes  0..4 taps (0..3 at >= 2048px wide, the memory gate)
 *   scan    0..1 (garbage → 0) slit-scan steepness riding echoes (#1804);
 *           scanDirection ±1 (anything not −1 is the unflipped ramp)
 * The per-frame result is re-checked by assertRecipeFinite() at step().
 * @param {object} p { fade: 0..0.99, optics: 0..1, tunnel: 0..1, prism: 0..1,
 *   flow: 0..1, echoes: 0..4 taps, echoWidth: render width in px (resolution gate),
 *   palette: the active palette's swatches (hex strings) or null — #1803 derives
 *   the halation tint from it; absent, the tint is the #169 constant,
 *   ageBuffer: true when a consumer requests the #1805 age buffer (allocated
 *   only then; unrequested the recipe is byte-identical), dt: this step's
 *   show-time seconds (the age field's clock; garbage -> the 1/60 frame),
 *   stats: true when a consumer requests the #1807 buffer statistics
 *   (reduction chain allocated only then; unrequested the recipe is
 *   byte-identical), scan: 0..1 slit-scan amount (#1804),
 *   scanDirection: ±1 }
 */
export function accumRecipeParams({
  fade = 0.88,
  optics = 0,
  tunnel = 0,
  prism = 0,
  flow = 0,
  echoes = 0,
  scan = 0,
  scanDirection = 1,
  echoWidth = 0,
  background = '#000000',
  palette = null,
  leave = false,
  ribbon = false,
  comet = false,
  leaveFade = 0,
  tunnelFade = 0,
  prismFade = 0,
  flowFade = 0,
  wetStep = 0,
  wetGain = 0,
  wetAmount = 0,
  wetVel = null,
  wetMask = null,
  pigStep = 0,
  pigDep = null,
  dripStep = 0,
  dripDep = null,
  ageBuffer = false,
  dt = 1 / 60,
  stats = false,
} = {}) {
  // NaN slips through Math.max/min (they return NaN), which would poison the
  // feedback buffer — non-finite fade collapses to 0 (#763).
  const keep = Number.isFinite(Number(fade)) ? Math.min(0.99, Math.max(0, Number(fade))) : 0;
  const o = clamp01(optics);
  const leaveEarly = !!leave;
  const fadeOf = (v) => (leaveEarly ? 1 - Math.min(1, Math.max(0, Number(v) || 0)) : 1);
  const t = clamp01(tunnel) * fadeOf(tunnelFade);
  const pr = clamp01(prism) * fadeOf(prismFade);
  const fl = clamp01(flow) * fadeOf(flowFade);
  const e = Math.min(4, Math.max(0, Math.round(Number(echoes) || 0)));
  // B3 resolution gate: a full-res 16F ring target is ~8 bytes/px, so at
  // >=2K widths the tap count is capped (see "Echoes" in docs/ACCUM.md).
  const gated = echoWidth >= 2048 ? Math.min(e, 3) : e;
  // #287 fade-to-paper: the fade target, parsed from the background CSS
  // color. Black keeps the legacy `rgb *= keep` exactly (0 * (1 - keep) = 0).
  const bg = hexToRgb01(background);
  const held = !!leave;
  // LEAVE fade law (Matt rulings 2026-10-31, #1894 + #1910): the ACCUM
  // FADE keep (the `keep` above — callers pass
  // halfLifeToKeep(accumulationFade), i.e. 0.5^(1/frames)) always
  // composes in LEAVE; TRAIL FADE decides how:
  //   TRAIL FADE off (leaveFade = 0): OFF hands the fade over — the keep
  //     is the ACCUM FADE keep alone, so ACCUM FADE fully governs LEAVE
  //     (#1910; #1894's max() alone composed max(1 − 0, keep) = 1 here —
  //     an immortal buffer, no fade at any ACCUM FADE setting).
  //   TRAIL FADE on (leaveFade > 0): the longer of the two fades wins —
  //     max(1 − leaveFade, accumKeep) (#1894, PR #1895). That composition
  //     can only lengthen the hold, never shorten it.
  const lf = Number(leaveFade) || 0;
  const keepFinal = held
    ? lf === 0
      ? keep
      : Math.max(Math.min(1, Math.max(0, 1 - lf)), keep)
    : ribbon
      ? Math.max(keep, 0.96)
      : comet
        ? Math.min(keep, 0.72)
        : keep;
  return {
    leave,
    ribbon: !!ribbon,
    comet: !!comet,
    keep: keepFinal,
    // #1800: the fade pass consumes the spectral vec3, derived here — the
    // one place — so the scalar keep and its channels can never disagree.
    // The scalar stays in the params: the LEAVE gate and the audio/warp
    // modulators still speak it, and each modulator re-derives the vec3
    // from its own modulated scalar (see applyAudioEnvelope).
    keepVec: spectralKeep(keepFinal),
    bg,
    ...opticsDerived(o),
    // #1803: the halation tint is the palette's, derived here — the one
    // place — when a palette rides the call; the optics spread above
    // carries the fallback constant for the no-palette path. The tint is
    // palette state, not optics state: the modulators (audio envelope,
    // spectrum warp) recompute the optics fields per frame and re-carry
    // this value, exactly as they re-derive keepVec (#1800).
    halationTint: halationTintForPalette(palette),
    // Phase A — feedback (tunnels + chromatic drift). All 0/off by default;
    // each is derived so that amount 0 is exactly the identity transform.
    // Ranges are tuned for stills (~24 frames): tunnel = 1 is a strong
    // spiral (27% zoom + 14 deg over the sequence); prism = 1 is a bold
    // rainbow at long fades (fringe width ~ p/(1-keep)), tasteful below ~0.4.
    tunnelZoom: 1 + 0.01 * t, // per-frame magnification; >1 recedes content toward center
    tunnelSpin: 0.01 * t, // radians per frame
    prismUv: 0.001 * pr, // radial UV offset per channel at prism = 1 (constant across canvas)
    // Phase B2 — flow-advected feedback. Max UV displacement per frame at
    // flow = 1 (30px on a 1000px canvas); 0 skips the FEED pass entirely.
    flowUv: ribbon ? Math.max(0.03 * fl, 0.012) : 0.03 * fl,
    // #970: integer gate. 0 keeps the dry feed/fade/glow programs. Gain is
    // exactly 0 on that path so a caller cannot leak an offset.
    wetStep: wetStep === 1 ? 1 : 0,
    wetGain: wetStep === 1 && Number.isFinite(Number(wetGain)) ? Number(wetGain) : 0,
    wetAmount: wetStep === 1 && Number.isFinite(Number(wetAmount)) ? Math.min(1, Math.max(0, Number(wetAmount))) : 0,
    wetVel: wetStep === 1 ? wetVel : null,
    wetMask: wetStep === 1 ? wetMask : null,
    // #1811: the deposited-pigment absorption gate — the same integer
    // discipline as wetStep. 0 keeps the wet fade program and drops the
    // pack, so a pigment-free field renders byte-identically.
    pigStep: pigStep === 1 ? 1 : 0,
    pigDep: pigStep === 1 ? pigDep : null,
    // #2765 DR2: drip trail deposit gate — same integer discipline as wetStep/pigStep.
    // 0 skips the deposit upload and over-pass completely (unarmed Looks byte-identical).
    dripStep: dripStep === 1 ? 1 : 0,
    dripDep: dripStep === 1 ? dripDep : null,
    // Phase B3 — echoes. echoTaps K: tap i mixes the frame from i+1 steps
    // ago (delays 1..K), additive ghosts; weights decay with age. 0 = no
    // ring, no mix pass — exactly the old composite.
    echoTaps: gated,
    echoWeights: [0.5, 0.35, 0.25, 0.18].slice(0, gated),
    // #1805 — the age buffer: requested only by a consumer (contract
    // accum.ageBuffer, the still's --age-out, the ?debug=age readout);
    // unrequested, nothing allocates and the recipe is byte-identical.
    // dt is this step's show time in seconds (loop time, so a paused
    // show's ages pause): non-finite falls back to the frame assumption,
    // and one step never ages light by more than a second.
    ageBuffer: sanitizeAccumAgeBuffer(ageBuffer),
    dt: Number.isFinite(Number(dt)) ? Math.min(1, Math.max(0, Number(dt))) : 1 / 60,
    // #1807 — the buffer statistics: requested only by a consumer (the
    // show block's trail sampler, the ?debug=stats readout, the governor's
    // observer); unrequested, nothing allocates and no reduction runs.
    // Session telemetry, not project state — no contract key.
    stats: sanitizeAccumStats(stats),
    // #1804 — slit-scan: the echo mix becomes per-column tap selection.
    // scan is the ramp steepness (0 = the plain additive mix, bit-exact);
    // scanDirection flips the ramp. The delays themselves are derived
    // from these two + echoTaps by scanDelayRamp — one derivation, shared
    // by the GPU upload and the JS mirror.
    scan: clamp01(scan),
    scanDirection: sanitizeAccumScanDirection(scanDirection),
  };
}

/**
 * #763 — the per-frame poison guard. A NaN/Infinity anywhere in the recipe
 * would be multiplied into the feedback buffer and recirculate forever, a
 * failure that shows only as a smear found by eye. Fail closed: throw before
 * any pass runs, so the live loop's ACCUM fault path (teardown → fresh
 * buffer → cooldown) clears it and repeated faults trip the watchdog.
 */
export class AccumRecipeError extends Error {
  constructor(field) {
    super(`[accum] recipe field "${field}" is not finite — refusing to feed the buffer`);
    this.name = 'AccumRecipeError';
  }
}
export function assertRecipeFinite(p) {
  const bad = (v) => (Array.isArray(v) ? v.some(bad) : typeof v === 'number' && !Number.isFinite(v));
  for (const [k, v] of Object.entries(p)) if (bad(v)) throw new AccumRecipeError(k);
}

/**
 * Phase B1 — audio-reactive dynamics. Pure: takes recipe params and one
 * envelope sample { rms, flux, beatPulse } and returns modulated params.
 * The three gestures are deliberately distinct (per the audio research):
 *   rms       — loudness: swells keep and optics (the "swell")
 *   flux      — transient novelty: punches keep and stretches motion
 *   beatPulse — where-in-the-beat: fires 1.0 at each beat, decays over one
 *               beat interval (the "on the one" hit)
 * Silence (all zeros) returns the input values exactly — the no-audio path
 * is untouched. Note the optics modulation is deliberately gentle: bloom
 * is an additive per-frame feedback (accum.rgb += bloomAmount * blurred),
 * so large optics swings ratchet bright content toward white over a long
 * sequence. Audio swells the glow; it doesn't shove it.
 *
 * Modulation (documented in docs/ACCUM.md):
 *   keep   += 0.08*rms + 0.04*flux            (clamped <= 0.99)
 *   optics += (1 - optics) * swell * (0.3*rms + 0.1*beatPulse)   (headroom-relative)
 *   tunnel / prism amounts scale x (1 + 2*rms + flux + beatPulse)
 *
 * `swell` (0..1, default 1, third arg) is the audio→glow fader: it scales
 * only the glow gesture, so a performer can tame the washout a loud
 * passage causes at high optics without touching the slider. swell = 0
 * means audio never moves the glow; the keep/tunnel/prism gestures are
 * unaffected. The headroom-relative form (#303) is untouched — audio
 * swells toward the slider's ceiling, never past it.
 */
export function applyAudioEnvelope(p, a = {}, opts = {}) {
  const { rms, flux, beatPulse } = sanitizeAudioSample(a);
  const r = rms;
  const x = flux;
  const b = beatPulse;
  // #790 PR5 (render.accum): the assignable route's output, in hundredths of
  // keep (0..40 → +0..0.40 trail persistence). Clamped finite here too — the
  // recipe guard trips the watchdog on non-finite, so never trust the caller.
  const accumAudio = Number.isFinite(opts.accumAudio) ? Math.min(40, Math.max(0, opts.accumAudio)) : 0;
  if (r <= 0 && x <= 0 && b <= 0 && accumAudio <= 0) return { ...p };
  // #306: swell scales the audio contribution to the glow only. clamp01
  // coerces garbage (NaN, non-numeric) to 0, so a bad caller mutes the glow
  // gesture rather than exploding it.
  const swell = clamp01(opts.swell ?? 1);
  const stretch = 1 + 2 * r + x + b;
  const keep = Math.min(0.99, p.keep + 0.08 * r + 0.04 * x + accumAudio / 100);
  return {
    ...p,
    keep,
    // #1800: the gesture scales the spectral vec3 by re-deriving it from
    // the modulated keep — the half-life ratios (the spread itself)
    // survive exactly, so loudness lengthens every channel's clock in
    // proportion instead of flattening the age read against the clamps.
    keepVec: spectralKeep(keep),
    // #273: optics modulation is headroom-relative — audio swells the glow
    // toward the slider's ceiling instead of adding past it, so loud audio
    // can never peg GLOW at 1. The gesture keeps its full strength at
    // optics = 0 and tapers as the slider rises; the slider keeps authority.
    // #306: multiplied by swell — the performer's washout control.
    // Optics is one amount driving the glow system: recompute every
    // derived field so the glow genuinely swells with the music.
    ...opticsDerived(clamp01(p.optics + (1 - p.optics) * swell * (0.3 * r + 0.1 * b))),
    // #1803: the tint is palette state, not optics state — the recompute
    // above would reset it to the fallback constant, so the gesture
    // re-carries the params' own tint (the keepVec law, one field over).
    halationTint: p.halationTint,
    tunnelZoom: 1 + (p.tunnelZoom - 1) * stretch,
    tunnelSpin: p.tunnelSpin * stretch,
    prismUv: p.prismUv * stretch,
  };
}

/** Sanitize one audio envelope sample for the recipe (rms/flux/beatPulse 0..1). */
export function sanitizeAudioSample({ rms = 0, flux = 0, beatPulse = 0 } = {}) {
  return { rms: clamp01(rms), flux: clamp01(flux), beatPulse: clamp01(beatPulse) };
}

/** Sanitize the optics amount for the scene contract (additive field). */
export function sanitizeAccumOptics(v) {
  return clamp01(v);
}

/** Sanitize the tunnel amount for the scene contract (additive field). */
export function sanitizeAccumTunnel(v) {
  return clamp01(v);
}

/** Sanitize the prism amount for the scene contract (additive field). */
export function sanitizeAccumPrism(v) {
  return clamp01(v);
}

/** Sanitize the flow amount for the scene contract (additive field). */
export function sanitizeAccumFlow(v) {
  return clamp01(v);
}

/** Sanitize the echo tap count for the scene contract (additive field). */
export function sanitizeAccumEchoes(v) {
  return Math.min(4, Math.max(0, Math.round(Number(v) || 0)));
}

/** Sanitize the age-buffer request for the scene contract (additive field, #1805). */
export function sanitizeAccumAgeBuffer(v) {
  return v === true;
}

/** Sanitize the buffer-statistics request (session-side, #1807): strict true, like the age request. */
export function sanitizeAccumStats(v) {
  return v === true;
}

/** Sanitize the slit-scan amount for the scene contract (additive field, #1804). */
export function sanitizeAccumScan(v) {
  return clamp01(v);
}

/** Sanitize the slit-scan direction for the scene contract (#1804):
 *  +1 = delay grows left→right (the deep past sits at the right edge),
 *  −1 = the flip. Accepts the number or the panel's word; anything else
 *  is the unflipped default — direction is presentation, never a hazard. */
export function sanitizeAccumScanDirection(v) {
  return Number(v) === -1 || v === 'rtl' || v === 'left' ? -1 : 1;
}

/** #1804 — the delay LUT's width in texels. The acceptance ceiling from
 *  the issue: the scan map is a ≤256px texture, never a frame target. */
export const SCAN_LUT_WIDTH = 256;

/**
 * #1804 — the slit-scan delay ramp: for each LUT texel, the quantised tap
 * delay (0 = the live frame, d = the frame from d steps ago) that column
 * of the frame samples. Pure and integer-only, so the GPU (sampling the
 * uploaded LUT) and the JS mirror (reading this array) select identical
 * taps by construction.
 *
 * delay(u) = floor(ramp(u) · scan · (taps + 1)), clamped to taps, where
 * ramp(u) = u (direction +1: delay grows left→right) or 1 − u (−1, the
 * flip). SCAN is the steepness: at scan = 1 the ramp sweeps the full ring
 * depth across the frame; at scan = 0.5 it sweeps the recent half; at 0
 * every texel is delay 0 (plain echoes). Quantisation to the available
 * taps is the honest v1 look — banded staccato ribbons, not a smooth
 * smear (docs/ACCUM.md B3).
 */
export function scanDelayRamp({ taps = 0, scan = 0, direction = 1 } = {}) {
  const k = Math.min(4, Math.max(0, Math.round(Number(taps) || 0)));
  const s = clamp01(scan);
  const flip = sanitizeAccumScanDirection(direction) < 0;
  const lut = new Uint8Array(SCAN_LUT_WIDTH);
  for (let i = 0; i < SCAN_LUT_WIDTH; i++) {
    const u = (i + 0.5) / SCAN_LUT_WIDTH;
    const ramp = flip ? 1 - u : u;
    lut[i] = Math.min(k, Math.floor(ramp * s * (k + 1)));
  }
  return lut;
}

/** The share of each band, at its far edge, that crossfades into the next tap.
 *  A hard band edge is a visible seam: with ECHOES at one tap the slit-scan is
 *  two bands, so the picture splits at exactly x = 50% — the live frame at full
 *  weight on one side, a one-frame-old copy at the tap's weight on the other. The
 *  last SCAN_FEATHER of each band now eases into the next tap, so the delay (and
 *  the weight with it) is continuous across every edge. Bands still read as bands. */
export const SCAN_FEATHER = 0.5;

/**
 * The crossfade toward the next tap for each LUT texel, 0..255 (0 = this
 * band's tap alone). Same ramp and quantisation as scanDelayRamp — the GPU
 * samples this as the LUT's G channel and the mirror reads this array, so the
 * two cannot disagree. Smoothstep over the band's last SCAN_FEATHER, reaching
 * 1 exactly at the edge where the next band begins, so nothing steps.
 */
export function scanBlendRamp({ taps = 0, scan = 0, direction = 1 } = {}) {
  const k = Math.min(4, Math.max(0, Math.round(Number(taps) || 0)));
  const s = clamp01(scan);
  const flip = sanitizeAccumScanDirection(direction) < 0;
  const lut = new Uint8Array(SCAN_LUT_WIDTH);
  for (let i = 0; i < SCAN_LUT_WIDTH; i++) {
    const u = (i + 0.5) / SCAN_LUT_WIDTH;
    const f = (flip ? 1 - u : u) * s * (k + 1);
    if (f >= k) continue; // the last tap has no next band to ease into
    const t = Math.min(1, Math.max(0, (f - Math.floor(f) - (1 - SCAN_FEATHER)) / SCAN_FEATHER));
    lut[i] = Math.round(t * t * (3 - 2 * t) * 255);
  }
  return lut;
}

/** The delay a frame of width w samples at pixel column x: the GPU reads
 *  the LUT texture with NEAREST at v_cuv.x = (x + 0.5) / w, which lands on
 *  texel floor((x + 0.5) / w · SCAN_LUT_WIDTH). The mirror uses this exact
 *  indexing, so the two can never disagree about a column's tap. */
export function scanDelayAt(lut, x, w) {
  const i = Math.min(SCAN_LUT_WIDTH - 1, Math.max(0, Math.floor(((x + 0.5) / Math.max(1, w)) * SCAN_LUT_WIDTH)));
  return lut[i];
}

/** #287 — CSS hex ('#rgb' / '#rrggbb') → [r, g, b] 0..1. Unparseable → black. */
function hexToRgb01(hex) {
  const m = /^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.exec(String(hex || ''));
  if (!m) return [0, 0, 0];
  const h =
    m[1].length === 3
      ? m[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

// --- GLSL -----------------------------------------------------------------

export const FADE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec3 u_keep;  // #1800: per-channel keep (spectral fade); equal components = the legacy scalar fade
uniform vec3 u_bg;  // #287 fade-to-paper: the fade target (palette background)
uniform float u_tunnelZoom;  // 1.0 = off
uniform float u_tunnelSpin;  // 0.0 = off (radians per frame)
uniform float u_prism;       // 0.0 = off (radial UV offset per channel)
in vec2 v_cuv;
out vec4 o;
void main() {
  // Phase A feedback: the transform branch is skipped unless a feedback
  // amount is live, so tunnel = 0 / prism = 0 is exactly the old sample
  // (no float drift through the affine math — the optics no-op precedent).
  vec2 tuv = v_cuv;
  if (u_tunnelZoom != 1.0 || u_tunnelSpin != 0.0) {
    vec2 off = v_cuv - vec2(0.5);
    float ca = cos(u_tunnelSpin);
    float sa = sin(u_tunnelSpin);
    vec2 rot = vec2(ca * off.x - sa * off.y, sa * off.x + ca * off.y);
    tuv = vec2(0.5) + rot * u_tunnelZoom;
  }
  vec4 c;
  if (u_prism > 0.0) {
    vec2 poff = tuv - vec2(0.5);
    vec2 pr = (poff / max(length(poff), 1e-4)) * u_prism;
    c = vec4(
      texture(u_src, tuv + pr).r,
      texture(u_src, tuv).g,
      texture(u_src, tuv - pr).b,
      texture(u_src, tuv).a);
  } else {
    c = texture(u_src, tuv);
  }
  o = vec4(mix(u_bg, c.rgb, u_keep), c.a);
}`;

// Phase B2 — flow-advected feedback. Samples the buffer at
// uv + flow(uv) * u_flow. Default flow() is the integer hash (legacy,
// seedless). When u_flowShared is set, the displacement is the project-seed
// curl table uploaded by the loop — the same createNoise the swarm uses.
// The hash stays so a step with no field is byte-identical to before.
// Skipped on the CPU side at flow = 0 — exact old behavior.
export const FEED_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform sampler2D u_flowField;
uniform float u_flow;   // max UV displacement; 0 = off (pass skipped)
uniform float u_flowShared; // 1 = sample the project-seed curl table
in vec2 v_cuv;
out vec4 o;
uint ihash(uvec2 p) {
  p = p * 1664525u + 1013904223u;
  uint h = p.x ^ p.y;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u;
  return h;
}
float hash2(vec2 p) { return float(ihash(uvec2(p))) * 2.3283064365386963e-10; }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec2 flowVec(vec2 uv) {
  // Static curl-ish field: two coarse octaves minus their means, plus a
  // fine octave for braid detail. Static per frame, but the buffer is
  // re-advected every frame, so trails curl as they decay.
  vec2 p = uv * 6.0;
  float n1 = vnoise(p);
  float n2 = vnoise(p + vec2(7.3, 2.9));
  float n3 = vnoise(p * 2.0 + vec2(3.1, 9.7));
  return vec2(n1 - 0.5 + 0.5 * (n3 - 0.5), n2 - 0.5 - 0.5 * (n3 - 0.5));
}
void main() {
  // RGBA8 table: xy packed from [-1,1] into [0,1]. CI's GL probe rejects RGBA16F uploads.
  vec2 advect = u_flowShared > 0.5 ? texture(u_flowField, v_cuv).xy * 2.0 - 1.0 : flowVec(v_cuv);
  vec2 tuv = v_cuv + advect * u_flow;
  o = texture(u_src, tuv);
}`;

// Phase B3 — echoes. Mixes the live frame with ring-buffer taps:
// tap i holds the frame from i+1 steps ago (delays 1..K). Additive
// ghosts — the live frame stays at weight 1.0.
//
// #1804 — slit-scan: at u_scan > 0 the mix becomes per-column tap
// SELECTION. The delay is a sampled value (the u_scanDelay LUT, 256
// texels, R = quantised delay 0..K) — the shader never computes the
// ramp, so a v2 map source (a field, an asset) is a LUT-source change,
// not a new pass. A column shows ONE moment: the frame from d steps
// ago, at that tap's echo weight (delay 0 = the live frame at full
// weight) — the selected frame has a depth in the mix, not a stack of
// ghosts, so motion smears sideways through time (the stargate look).
// The delay clamps to u_ntaps: early in a sequence the ring holds fewer
// frames than the ramp asks for, and the oldest held frame is the
// honest answer. At u_scan = 0 the shader is the pre-#1804 mix,
// operation for operation.
export const ECHO_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;   // live frame
uniform sampler2D u_t0;
uniform sampler2D u_t1;
uniform sampler2D u_t2;
uniform sampler2D u_t3;
uniform vec4 u_w;          // per-tap weights
uniform int u_ntaps;
uniform sampler2D u_scanDelay; // #1804: delay LUT (R8-valued bytes 0..K), sampled at v_cuv.x
uniform float u_scan;          // #1804: 0 = the additive mix below; > 0 = per-column selection
in vec2 v_cuv;
out vec4 o;
// One moment at its tap's weight: delay 0 = the live frame at full weight.
vec4 scanPick(int d) {
  if (d == 1) return texture(u_t0, v_cuv) * u_w.x;
  if (d == 2) return texture(u_t1, v_cuv) * u_w.y;
  if (d == 3) return texture(u_t2, v_cuv) * u_w.z;
  if (d >= 4) return texture(u_t3, v_cuv) * u_w.w;
  return texture(u_src, v_cuv);
}
void main() {
  vec4 acc;
  if (u_scan > 0.0) {
    vec4 lut = texture(u_scanDelay, vec2(v_cuv.x, 0.5));
    int d = int(lut.r * 255.0 + 0.5);
    if (d > u_ntaps) d = u_ntaps;
    int d1 = d + 1;
    if (d1 > u_ntaps) d1 = u_ntaps;
    // G = the crossfade toward the next tap (0 = this band alone — the
    // pre-feather selection, operation for operation).
    acc = scanPick(d);
    if (lut.g > 0.0) acc = mix(acc, scanPick(d1), lut.g);
  } else {
    acc = texture(u_src, v_cuv);
    if (u_ntaps > 0) acc += texture(u_t0, v_cuv) * u_w.x;
    if (u_ntaps > 1) acc += texture(u_t1, v_cuv) * u_w.y;
    if (u_ntaps > 2) acc += texture(u_t2, v_cuv) * u_w.z;
    if (u_ntaps > 3) acc += texture(u_t3, v_cuv) * u_w.w;
  }
  // Additive RGB, but the result feeds source-over: clamp alpha to <= 1.
  o = vec4(acc.rgb, min(acc.a, 1.0));
}`;

// #560 comet-head: the bright head. COMET promises "a bright head and a short
// tail" — the tail is the 0.72 keep cap, the head is this boost on the incoming
// frame in the shared OVER_FS. Same program, parameterized (not a fork), so
// #815's "no second fade law" holds. Hot-fade is deliberately NOT built.
const COMET_HEAD_BOOST = 1.15;

export const OVER_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;   // new frame
uniform sampler2D u_dst;   // faded accum
uniform float u_headBoost; // 1.0 = off (today's render, bit-identical)
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 s = texture(u_src, v_cuv);
  s.rgb *= u_headBoost;      // brighten the incoming head; the tail law is untouched
  vec4 d = texture(u_dst, v_cuv);
  o = s + d * (1.0 - s.a);   // premultiplied source-over
}`;

// #1805 — the age buffer's twin pass (the issue's builder's-call design:
// one program beside FADE/OVER rather than a second output on the pair,
// which is bridge-owned with a single attachment). One program, three
// modes, dispatched at most twice per requested step:
//   mode 0 (age, right after the fade): the age field advances with the
//     light it tracks. The previous age is sampled through the fade's own
//     feedback transform (tunnel/prism centre — age is one channel, it
//     rides green's path), then: where the just-faded colour still holds
//     light (difference-luminance from the ground above u_floor) the age
//     grows by u_dt; light with no age (it appeared since the last step —
//     bloom, advection) starts at u_dt; dead light's age is void (-1).
//   mode 1 (reset, right after the over): where the incoming frame
//     covered (alpha > 0), the newest light is this frame's — age 0.
//   mode 2 (void): every pixel void — allocation and begin()/CLEAR.
// Ages are seconds of show time; the target is R16F, so stored ages carry
// half-float precision by design (the format is the issue's).
export const AGE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_age;    // previous age field (R16F, .r is the age)
uniform sampler2D u_src;    // mode 0: the just-faded colour; mode 1: the incoming frame (post-echo)
uniform vec3 u_bg;          // the fade target (the ground), mode 0
uniform float u_dt;         // show-time seconds this step, mode 0
uniform float u_floor;      // aliveness floor (difference luminance), mode 0
uniform float u_mode;       // 0 = age, 1 = reset on new light, 2 = void
uniform float u_tunnelZoom; // the fade's feedback transform, mode 0 (1.0 = identity)
uniform float u_tunnelSpin; // radians per frame, mode 0 (0.0 = identity)
in vec2 v_cuv;
out vec4 o;
void main() {
  if (u_mode > 1.5) {
    o = vec4(-1.0, 0.0, 0.0, 1.0);
    return;
  }
  if (u_mode > 0.5) {
    float prev = texture(u_age, v_cuv).r;
    float cov = texture(u_src, v_cuv).a;
    o = vec4(cov > 0.0 ? 0.0 : prev, 0.0, 0.0, 1.0);
    return;
  }
  vec2 tuv = v_cuv;
  if (u_tunnelZoom != 1.0 || u_tunnelSpin != 0.0) {
    vec2 off = v_cuv - vec2(0.5);
    float ca = cos(u_tunnelSpin);
    float sa = sin(u_tunnelSpin);
    vec2 rot = vec2(ca * off.x - sa * off.y, sa * off.x + ca * off.y);
    tuv = vec2(0.5) + rot * u_tunnelZoom;
  }
  float prev = texture(u_age, tuv).r;
  vec3 faded = texture(u_src, v_cuv).rgb;
  float lum = dot(abs(faded - u_bg), vec3(0.299, 0.587, 0.114));
  float aged = prev < 0.0 ? u_dt : prev + u_dt;
  o = vec4(lum > u_floor ? aged : -1.0, 0.0, 0.0, 1.0);
}`;

// #1807 — one tap of the buffer-statistics reduction: an 8x8 box MEAN of
// (r, g, b, saturation) via texelFetch, exact like DOWN_FS. Saturation is
// the fraction of the box's texels whose brightest channel reaches the
// knee (u_knee = HIGHLIGHT_KNEE — the pixels the #1801 ceiling is
// actually shaping). Boxes at the source edge divide by the texels they
// really read, never by 64, so edge means stay honest. The engine chains
// this tap from pair resolution down to a single texel and reads THAT
// texel back — a reduction, never a full-buffer readback (the issue's
// hard rule: a synchronous full readback would stall the pipeline).
export const STATS_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_srcSize;
uniform float u_knee;
in vec2 v_cuv;
out vec4 o;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy - vec2(0.5, 0.5)) * 8;
  vec3 sum = vec3(0.0);
  float sat = 0.0;
  float n = 0.0;
  for (int j = 0; j < 8; j++) {
    for (int i = 0; i < 8; i++) {
      ivec2 t = base + ivec2(i, j);
      if (float(t.x) >= u_srcSize.x || float(t.y) >= u_srcSize.y) continue;
      vec3 c = texelFetch(u_src, t, 0).rgb;
      sum += c;
      sat += step(u_knee, max(c.r, max(c.g, c.b)));
      n += 1.0;
    }
  }
  // A box with no texels in bounds reads as no light, never NaN: the
  // chain's own shapes (output = ceil(input/8)) always have n >= 1, but
  // the shader stays total for any caller (the debug sweep renders the
  // tap at lab size, where outer boxes fall wholly outside the input).
  o = vec4(n > 0.0 ? sum / n : vec3(0.0), n > 0.0 ? sat / n : 0.0);
}`;

/** #1807 — the statistics throttle: the reduction runs at most once per
 *  this many accum steps (the issue's bound), and the object it produces
 *  is stamped with the step it describes. */
export const STATS_EVERY = 15;

// 8x8 box downsample via texelFetch (filtering-independent, exact) into
// the glow target's base mip level.
export const DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
in vec2 v_cuv;
out vec4 o;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy - vec2(0.5, 0.5)) * ${GLOW_DIV};
  vec4 acc = vec4(0.0);
  for (int j = 0; j < ${GLOW_DIV}; j++) {
    for (int i = 0; i < ${GLOW_DIV}; i++) {
      acc += texelFetch(u_src, base + ivec2(i, j), 0);
    }
  }
  o = acc / float(${GLOW_DIV * GLOW_DIV});
}`;

// The glow pass (#308): mip-chain bloom + stipple diffusion + chromatic
// offset. There is no gaussian blur in this instrument — sampling a smaller
// mip level *is* the blur (the hardware builds the chain via
// generateMipmap, near-free), and it has its own look: dreamier than
// gaussian, broken into engraving dots by the stipple, fringed at the
// edges by the chromatic offset.
const GLOW_FS_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_base;    // full-res accum
uniform sampler2D u_glow;    // mipmapped glow target (RGBA8, LINEAR_MIPMAP_LINEAR)
uniform vec2 u_glowSize;     // base mip level size in px
uniform float u_lod;         // mip level to read (1.0 = 1/16 of the canvas)
uniform float u_stipple;     // 0..1: how pointillist the glow reads
uniform float u_chromaTexels;// radial RGB shift, in texels of the sampled mip
uniform float u_amount;
uniform vec3 u_tint;
uniform float u_film;        // #2794: 1 = buffer/glow hold linear light
in vec2 v_cuv;
out vec4 o;
uint ihash(uvec2 p) {
  p = p * 1664525u + 1013904223u;
  uint h = p.x ^ p.y;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u;
  return h;
}
// #1801 highlight soft-ceiling: identity at/below the knee, a smooth
// invertible Reinhard shoulder above it (slope exactly 1 at the knee),
// asymptoting at the ceiling. Replaces the hard min(lit, 1.0) clamp —
// the bloom ratchet that pinned hot cores to flat white. Constants are
// baked from the JS HIGHLIGHT_KNEE / HIGHLIGHT_CEILING (one source of
// truth; the selfcheck pins the baked numbers). The wet glow variant
// inherits this through the shared tail below.
float softCeil(float x) {
  float t = x - ${glslFloat(HIGHLIGHT_KNEE)};
  return t <= 0.0 ? x : ${glslFloat(HIGHLIGHT_KNEE)} + ${glslFloat(HIGHLIGHT_CEILING - HIGHLIGHT_KNEE)} * t / (${glslFloat(HIGHLIGHT_CEILING - HIGHLIGHT_KNEE)} + t);
}
vec3 softCeil3(vec3 v) {
  return vec3(softCeil(v.r), softCeil(v.g), softCeil(v.b));
}
void main() {
  vec4 base = texture(u_base, v_cuv);
  // Chromatic offset: radial RGB shift at the edges, sized in texels of the
  // sampled mip so the fringe is visible at any lod. Green stays centered.
  vec2 texel = exp2(u_lod) / u_glowSize;
  vec2 coff = (v_cuv - vec2(0.5)) * u_chromaTexels * texel;
  vec3 glow;
  glow.r = textureLod(u_glow, v_cuv + coff, u_lod).r;
  glow.g = textureLod(u_glow, v_cuv, u_lod).g;
  glow.b = textureLod(u_glow, v_cuv - coff, u_lod).b;
  // Stipple diffusion: a screen-space dot grid; each dot survives where the
  // local glow luminance clears a hashed threshold — bright cores read
  // solid, dim falloff dissolves into fading dots. Pointillist, not
  // airbrushed: Haeckel's engraving language, Davis's print logic.
  // The hash is quantized to 16 bits: float(uint) rounds below bit 24, so
  // the full 32-bit hash would not reproduce exactly across GPU/CPU — the
  // 16-bit threshold is bit-exact on both sides (the JS mirror uses the
  // same quantization), isolating cross-check noise to the glow value.
  vec2 grid = floor(gl_FragCoord.xy / ${STIPPLE_PITCH}.0);
  float h = float(ihash(uvec2(grid)) >> 16u) * 1.52587890625e-05;
  // #2794: the stipple gate thresholds authored (encoded) luminance;
  // under FILM the glow read is linear, so encode for the gate only.
  float lum = dot(u_film > 0.5 ? kc_lin2srgb(clamp(glow, 0.0, 1.0)) : glow, vec3(0.299, 0.587, 0.114));
  float gate = mix(1.0, step(h, clamp(lum * 2.0, 0.0, 1.0)), u_stipple);
  vec3 lit = base.rgb + u_amount * u_tint * glow * gate;
  o = vec4(softCeil3(lit), base.a);
}`;

// #2794: kc_ chunks for the FILM gate encode; film off never calls in.
export const GLOW_FS = injectCommon(GLOW_FS_SRC);

// #970 slice 2/3 — wet programs. Built from the dry strings so FEED_FS /
// FADE_FS / GLOW_FS stay the dry path. Not registered as cost tiers: they
// are the same passes, used only when wetStep === 1. The dry path does not
// bind u_wetVel or u_wetMask.
export const FEED_WET_FS = FEED_FS.replace(
  'uniform float u_flowShared; // 1 = sample the project-seed curl table',
  `uniform float u_flowShared; // 1 = sample the project-seed curl table
uniform sampler2D u_wetVel; // added velocity, bilinear. Not the dry program.
uniform float u_wetGain;    // UV scale of the added offset`,
).replace(
  'vec2 tuv = v_cuv + advect * u_flow;',
  `vec2 tuv = v_cuv + advect * u_flow;
  vec2 wet = texture(u_wetVel, v_cuv).xy * 2.0 - 1.0;
  tuv += wet * u_wetGain;`,
);

export const FADE_WET_FS = FADE_FS.replace(
  'out vec4 o;',
  `out vec4 o;
uniform sampler2D u_wetMask; // 64x64 wet, bilinear. Not the dry program.
uniform float u_wetAmount;
uint ihashWet(uvec2 p) {
  p = p * 1664525u + 1013904223u;
  uint h = p.x ^ p.y;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u;
  return h;
}`,
).replace(
  'o = vec4(mix(u_bg, c.rgb, u_keep), c.a);',
  `float wet = texture(u_wetMask, tuv).r;
  float paper = float(ihashWet(uvec2(gl_FragCoord.xy)) >> 16u) * 1.52587890625e-05;
  float edge = wet * (1.0 - wet) * 4.0;
  vec3 rgb = c.rgb * (1.0 - 0.45 * edge * u_wetAmount);
  // Granulation is multiplicative: pigment brightness varies with the paper
  // hash. Additive grain would pump a noise floor into the feedback loop
  // (the keep-fade amplifies any per-frame addition by 1/(1-keep)).
  rgb *= 1.0 + (paper - 0.5) * 0.5 * (1.0 - wet) * u_wetAmount;
  o = vec4(mix(u_bg, rgb, u_keep), c.a);`,
);

export const GLOW_WET_FS = GLOW_FS.replace(
  'uniform vec3 u_tint;',
  `uniform vec3 u_tint;
uniform sampler2D u_wetMask;
uniform float u_wetAmount;`,
).replace(
  'vec3 lit = base.rgb + u_amount * u_tint * glow * gate;',
  `vec3 lit = base.rgb + u_amount * u_tint * glow * gate;
  float wet = texture(u_wetMask, v_cuv).r;
  float paper = float(ihash(uvec2(gl_FragCoord.xy)) >> 16u) * 1.52587890625e-05;
  float edge = wet * (1.0 - wet) * 4.0;
  lit *= 1.0 - 0.28 * edge * u_wetAmount;
  // Multiplicative granulation (see FADE_WET_FS): the glow pass writes back
  // into the feedback buffer, so additive grain would accumulate.
  lit *= 1.0 + (paper - 0.5) * 0.35 * (1.0 - wet) * u_wetAmount;`,
);

// #1811 — the fade gains a pigment variant: the buffer's light is
// absorbed by the wet field's deposited layer, multiplied by the
// deposit's Kubelka-Munk reflectance (packed on the CPU by the wet
// service — gl/vortex.mjs packPigmentDeposited; exactly 1 where nothing
// has settled, so a bound-but-empty field changes nothing). Built from
// FADE_WET_FS so the wet terms can never drift apart; used only when
// the recipe's pigStep is 1. KM reflectance is the display law here —
// not Beer-Lambert (the issue's ruling).
export const FADE_PIG_FS = FADE_WET_FS.replace(
  'uniform float u_wetAmount;\nuint ihashWet',
  `uniform float u_wetAmount;
uniform sampler2D u_pigDep; // #1811 deposited KM reflectance (rgb), density (a). Not the wet program.
uint ihashWet`,
).replace(
  'o = vec4(mix(u_bg, rgb, u_keep), c.a);',
  `vec3 depRefl = texture(u_pigDep, tuv).rgb;
  rgb *= depRefl;
  o = vec4(mix(u_bg, rgb, u_keep), c.a);`,
);

// #970 slice 5 — cheap pigment mix. Not Kubelka-Munk. Dry OVER_FS is untouched.
// While the wet mask is up, two deposits blend toward their concentration
// average instead of stacking toward white.
export const OVER_WET_FS = OVER_FS.replace(
  "uniform float u_headBoost; // 1.0 = off (today's render, bit-identical)",
  `uniform float u_headBoost; // 1.0 = off (today's render, bit-identical)
uniform sampler2D u_wetMask;
uniform float u_wetAmount;`,
).replace(
  'o = s + d * (1.0 - s.a);   // premultiplied source-over',
  `vec4 over = s + d * (1.0 - s.a);
  float wet = texture(u_wetMask, v_cuv).r * u_wetAmount;
  vec3 sc = clamp(s.rgb / max(s.a, 1e-4), 0.0, 1.0);
  vec3 dc = clamp(d.rgb / max(d.a, 1e-4), 0.0, 1.0);
  vec3 pigment = (sc * s.a + dc * d.a) / max(s.a + d.a, 1e-4);
  float mixT = wet * step(0.02, d.a);
  o = vec4(mix(over.rgb, pigment * over.a, mixT), over.a);`,
);

// Frame resample for #309: the feedback pair runs at logical size, but the
// incoming frame can be backing-store sized (live retina path). This pass
// brings the frame down to the write target's size with manual bilinear
// sampling (texelFetch — exact regardless of the source texture's filter
// mode, and exact for any downsample factor, including fractional
// dprScale). At an integer factor of 2 it reduces to the 2x2 box average.
// Coordinates are clamped before texelFetch (out-of-range is UB).
export const RESAMPLE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_srcSize;   // source size in px
in vec2 v_cuv;
out vec4 o;
void main() {
  vec2 st = v_cuv * u_srcSize - vec2(0.5);
  vec2 f = fract(st);
  ivec2 b = ivec2(floor(st));
  ivec2 lo = ivec2(0);
  ivec2 hi = ivec2(u_srcSize) - ivec2(1);
  vec4 s00 = texelFetch(u_src, clamp(b, lo, hi), 0);
  vec4 s10 = texelFetch(u_src, clamp(b + ivec2(1, 0), lo, hi), 0);
  vec4 s01 = texelFetch(u_src, clamp(b + ivec2(0, 1), lo, hi), 0);
  vec4 s11 = texelFetch(u_src, clamp(b + ivec2(1, 1), lo, hi), 0);
  o = mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}`;

/**
 * Every ACCUM GPU program in one table — the single source of truth for
 * what createAccum builds and what the debug harness audits (#193 second
 * pass). `uniforms` is the exact set each pass's setup callback uploads;
 * the checked audit throws if the shader declares anything outside it.
 */
/**
 * Cost-tier declarations (hardening 3/6): the cost lives IN each pass
 * definition, not in a separate list. The whole ACCUM chain is tier 1 —
 * the governor's perfTier1 shed covers the chain exactly (see
 * costTiers.tier1ShedIds()); copy/over/down are structural plumbing
 * *within* the chain, so they ride tier 1 with it rather than tier 0.
 * One 1080p RGBA16F frame = 1920*1080*8 bytes.
 *
 * The registry reads the declarations straight out of ACCUM_PROGRAMS —
 * there is no parallel cost-only map to drift out of sync.
 */
const FRAME_16F = 1920 * 1080 * 8;
export const ACCUM_PROGRAMS = {
  // Fade + tunnel/prism feedback in one pass.
  fade: {
    fs: FADE_FS,
    file: 'accum.mjs:FADE_FS',
    uniforms: ['u_src', 'u_keep', 'u_bg', 'u_tunnelZoom', 'u_tunnelSpin', 'u_prism'],
    cost: { tier: 1, memoryBytes: FRAME_16F, timeMs: 0.8, notes: 'fade + tunnel/prism feedback; shed with ACCUM' },
  },
  // Flow feedback: advects the buffer through the flow field.
  feed: {
    fs: FEED_FS,
    file: 'accum.mjs:FEED_FS',
    uniforms: ['u_src', 'u_flowField', 'u_flow', 'u_flowShared'],
    cost: { tier: 1, memoryBytes: FRAME_16F, timeMs: 1.0, notes: 'flow feedback advection' },
  },
  // Echoes: mixes up to 4 past frames; the ring is the memory-heavy one.
  // #1804: the same pass also does slit-scan selection — the delay LUT is
  // a 256×1 RGBA8 texture (1 KB), no new target, no new pass, so the
  // declared cost is unchanged; the memory gate stays the ring's.
  echo: {
    fs: ECHO_FS,
    file: 'accum.mjs:ECHO_FS',
    uniforms: ['u_src', 'u_t0', 'u_t1', 'u_t2', 'u_t3', 'u_w', 'u_ntaps', 'u_scanDelay', 'u_scan'],
    cost: {
      tier: 1,
      memoryBytes: 5 * FRAME_16F,
      timeMs: 1.2,
      notes:
        '4-frame ring + mix; ring dominates the working set; #1804 slit-scan selection rides this pass (256px delay LUT)',
      memoryGate: { minWidth: 2048, maxTaps: 3 },
    },
  },
  copy: {
    fs: COPY_FS,
    file: 'shaders.mjs:COPY_FS',
    uniforms: ['u_src'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F,
      timeMs: 0.2,
      notes: 'chain plumbing: ping-pong copy, shed with the chain',
    },
  },
  over: {
    fs: OVER_FS,
    file: 'accum.mjs:OVER_FS',
    uniforms: ['u_src', 'u_dst', 'u_headBoost'],
    cost: { tier: 1, memoryBytes: FRAME_16F, timeMs: 0.25, notes: 'chain plumbing: source-over, shed with the chain' },
  },
  // #1805 — the age buffer's twin pass: ages ride the fade, resets ride
  // the over; the target is R16F at pair size (2 bytes/px = FRAME_16F/4
  // at 1080p, 1/8 of the colour pair per target). Allocated only when a
  // step's params request it; tier 1, so the governor's ACCUM shed takes
  // the age field down with the family.
  age: {
    fs: AGE_FS,
    file: 'accum.mjs:AGE_FS',
    uniforms: ['u_age', 'u_src', 'u_bg', 'u_dt', 'u_floor', 'u_mode', 'u_tunnelZoom', 'u_tunnelSpin'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F / 4,
      timeMs: 0.3,
      notes: '#1805 age buffer twin pass (R16F target, 1/8 of the pair per target); shed with ACCUM',
    },
  },
  // #1807 — the buffer-statistics reduction tap: an 8x8 box mean of
  // (r, g, b, saturation), chained from pair resolution to a single
  // texel at most once per STATS_EVERY steps, only when a step's params
  // request stats. The chain's targets total ~1/64 of the pair; tier 1,
  // shed with the ACCUM family.
  stats: {
    fs: STATS_FS,
    file: 'accum.mjs:STATS_FS',
    uniforms: ['u_src', 'u_srcSize', 'u_knee'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F / 64,
      timeMs: 0.3,
      notes: '#1807 buffer-statistics reduction tap (throttled, 1-texel readback); shed with ACCUM',
    },
  },
  down: {
    fs: DOWN_FS,
    file: 'accum.mjs:DOWN_FS',
    uniforms: ['u_src'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F / 64,
      timeMs: 0.3,
      notes: 'chain plumbing: 8x8 box downsample into the glow target, shed with the chain',
    },
  },
  // The glow pass (#308): mip-chain bloom + stipple diffusion + chromatic
  // offset. One pass per glow tier (bloom, halation); the mip levels are
  // built by the hardware (generateMipmap), so the per-pass cost is a
  // single textured fullscreen read with a few ALU ops. There is no blur
  // pass in this instrument anymore.
  glow: {
    fs: GLOW_FS,
    file: 'accum.mjs:GLOW_FS',
    uniforms: [
      'u_base',
      'u_glow',
      'u_glowSize',
      'u_lod',
      'u_stipple',
      'u_chromaTexels',
      'u_amount',
      'u_tint',
      'u_film',
    ],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F,
      timeMs: 0.6,
      notes: 'mip-chain bloom + stipple + chroma; one pass per tier (bloom, halation); shed with ACCUM',
    },
  },
  // #309: backing-store frame -> logical-size feedback pair, one fullscreen
  // pass, only in the live retina path (resDiv > 1). Tier 0 structural
  // plumbing — shedding it alone would break the recipe (frame/pair size
  // mismatch), so it lives and dies with the chain itself.
  resample: {
    fs: RESAMPLE_FS,
    file: 'accum.mjs:RESAMPLE_FS',
    uniforms: ['u_src', 'u_srcSize'],
    cost: {
      tier: 0,
      memoryBytes: FRAME_16F,
      timeMs: 0.3,
      notes: 'structural ACCUM plumbing (frame resample to feedback-pair size); never shed alone',
    },
  },
};

for (const [name, def] of Object.entries(ACCUM_PROGRAMS)) {
  registerCostTier(`accum/${name}`, def.cost);
}

/**
 * Audio modulation: scalar math on the recipe params per frame (CPU, no
 * GPU pass, no textures). Effectively free — tier 0, never shed, per the
 * architecture contract. Declared at its definition site
 * (applyAudioEnvelope, just below).
 */
registerCostTier('audio/modulation', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.01,
  notes: 'scalar per-frame recipe math (CPU); the cheapest thing in the chain, never shed',
});

// #560 LEAVE. Hold is the copy pass, not a new shader. Tier 1 with the chain:
// a shed loses the stamps and they recover when the chain comes back.
// Disclosed, not engineered around. CLEAR still wipes both pair buffers.
registerCostTier('accum/leave', {
  tier: 1,
  memoryBytes: FRAME_16F,
  timeMs: 0.2,
  notes: 'LEAVE hold: copy instead of fade. Shed loses the stamps; CLEAR wipes both buffers',
});

// --- targets ---------------------------------------------------------------

function makeTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[accum] framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

function deleteTarget(gl, t) {
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fb);
}

/**
 * #1805 — one age target: R16F, a single float per pixel (the age of the
 * newest light there, in seconds of show time; AGE_VOID when the light
 * has died). NEAREST like the pair — age is data, never filtered.
 */
function makeAgeTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[accum] age framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

/**
 * #1807 — one reduction-chain target: RGBA16F (means are O(1) values, so
 * half float's precision is ample and the format renders wherever the
 * pair does). NEAREST — the chain is data, texelFetch-exact.
 */
function makeStatsTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[accum] stats framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

/**
 * The glow target (#308): RGBA8 with a full mip chain. The DOWN pass
 * renders the 8x8 box average into level 0, then generateMipmap builds
 * the chain — RGBA8 is always filterable, so the chain works on every
 * WebGL2 implementation with no float-filtering extension. Glow is
 * additive lift light; 8 bits per channel is plenty.
 */
function makeGlowTarget(gl, w, h, film = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // #2794 FILM: the glow chain carries linear HDR light, so the target
  // is RGBA16F like the rest of the feedback (the bridge glow target's
  // precedent — float-linear filtering is already assumed there). Film
  // off keeps the RGBA8 target byte for byte.
  if (film) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[accum] glow framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

// --- JS mirror (float64) of the per-frame recipe, for cross-checks ---------

// (#308: the gaussian helpers are gone — blurPassSigmas, gaussKernel and
// mirrorGaussBlur were deleted with the blur passes. The mirror below
// reproduces the new glow system: box downsample, a mip chain, trilinear
// sampling with chromatic offsets, and the stipple gate.)

/**
 * Drain any pending (sticky) GL errors. WebGL errors are sticky flags, not
 * exceptions: an error raised by earlier non-ACCUM work in the same frame
 * (content render, timer queries) stays queued until something calls
 * getError(). step()'s post-pass check must only reflect the ACCUM passes
 * themselves — without this drain, a benign upstream error is misattributed
 * to ACCUM, step() throws every frame, and the live loop (which has no other
 * fault isolation for the ACCUM branch) freezes on the last presented frame.
 * The queue is finite; the cap is pure paranoia.
 */
export function drainGlErrors(gl, maxDrain = 16) {
  for (let i = 0; i < maxDrain; i++) {
    if (gl.getError() === gl.NO_ERROR) break;
  }
}

/**
 * Box-downsample into the glow target's base mip level, then quantize to
 * 8-bit: the GPU's DOWN pass renders float light into an RGBA8 target, so
 * the mirror rounds exactly like the framebuffer write does.
 */
function boxDownsample(src, w, h, div = GLOW_DIV) {
  const bw = Math.max(1, Math.floor(w / div));
  const bh = Math.max(1, Math.floor(h / div));
  const out = new Float64Array(bw * bh * 4);
  const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      for (let c = 0; c < 4; c++) {
        let a = 0;
        for (let j = 0; j < div; j++) {
          for (let i = 0; i < div; i++) {
            a += src[(Math.min(h - 1, y * div + j) * w + Math.min(w - 1, x * div + i)) * 4 + c];
          }
        }
        out[(y * bw + x) * 4 + c] = q(a / (div * div));
      }
    }
  }
  return { px: out, w: bw, h: bh };
}

/**
 * Mirror of the hardware mip chain (generateMipmap): each level is the 2x2
 * box average of the previous, quantized to 8-bit per level like the
 * RGBA8 chain the GPU builds. Level sizes halve (floor, min 1), matching
 * the GL spec's mip sizing.
 */
export function mirrorMipChain(base, gw, gh) {
  const levels = [{ px: base, w: gw, h: gh }];
  const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
  let prev = levels[0];
  while (prev.w > 1 || prev.h > 1) {
    const w = Math.max(1, Math.floor(prev.w / 2));
    const h = Math.max(1, Math.floor(prev.h / 2));
    const px = new Float64Array(w * h * 4);
    const fetch = (x, y, c) => prev.px[(Math.min(prev.h - 1, y) * prev.w + Math.min(prev.w - 1, x)) * 4 + c];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 4; c++) {
          px[(y * w + x) * 4 + c] = q(
            (fetch(2 * x, 2 * y, c) +
              fetch(2 * x + 1, 2 * y, c) +
              fetch(2 * x, 2 * y + 1, c) +
              fetch(2 * x + 1, 2 * y + 1, c)) /
              4,
          );
        }
      }
    }
    prev = { px, w, h };
    levels.push(prev);
  }
  return levels;
}

/**
 * Bilinear sample of one mip level, mirroring the hardware LINEAR filter:
 * texel centers at (i+0.5)/size, clamped edges (CLAMP_TO_EDGE).
 */
function bilinearLevel(level, u, v, c) {
  const { px, w, h } = level;
  const stx = u * w - 0.5,
    sty = v * h - 0.5;
  const fx = stx - Math.floor(stx),
    fy = sty - Math.floor(sty);
  const bx = Math.floor(stx),
    by = Math.floor(sty);
  const fetch = (x, y) => px[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + c];
  const s00 = fetch(bx, by),
    s10 = fetch(bx + 1, by);
  const s01 = fetch(bx, by + 1),
    s11 = fetch(bx + 1, by + 1);
  return (s00 * (1 - fx) + s10 * fx) * (1 - fy) + (s01 * (1 - fx) + s11 * fx) * fy;
}

/**
 * Trilinear sample of the mip chain at (u, v, lod) — mirrors textureLod
 * with LINEAR_MIPMAP_LINEAR: bilinear within the two bracketing levels,
 * mixed by the fractional lod. Lods past the smallest level clamp to it,
 * like the hardware.
 */
export function mirrorTrilinear(chain, u, v, lod) {
  const maxLod = chain.length - 1;
  const l = Math.min(Math.max(lod, 0), maxLod);
  const l0 = Math.floor(l),
    f = l - l0;
  const l1 = Math.min(l0 + 1, maxLod);
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = bilinearLevel(chain[l0], u, v, c);
    const b = bilinearLevel(chain[l1], u, v, c);
    out[c] = a * (1 - f) + b * f;
  }
  return out;
}

/**
 * One glow-tier sample at canvas UV (u, v), mirroring GLOW_FS: chromatic
 * offsets per channel (radial, sized in texels of the sampled mip) plus
 * the stipple gate. x/y are device px (bottom-first, like the mirror) for
 * the screen-space dot grid — gl_FragCoord.xy is (x+0.5, y+0.5).
 */
export function mirrorGlowSample(chain, gw, gh, u, v, x, y, { lod, stipple, chromaTexels }) {
  const texelX = Math.pow(2, lod) / gw,
    texelY = Math.pow(2, lod) / gh;
  const cox = (u - 0.5) * chromaTexels * texelX;
  const coy = (v - 0.5) * chromaTexels * texelY;
  const r = mirrorTrilinear(chain, u + cox, v + coy, lod)[0];
  const g = mirrorTrilinear(chain, u, v, lod)[1];
  const b = mirrorTrilinear(chain, u - cox, v - coy, lod)[2];
  const glow = [r, g, b];
  if (!(stipple > 0)) return glow;
  // Stipple gate: the same 16-bit-quantized integer hash as GLOW_FS on the
  // dot grid, so the mirror's dots land exactly where the GPU's do (up to
  // float rounding in the glow value itself).
  const gx = Math.floor((x + 0.5) / STIPPLE_PITCH);
  const gy = Math.floor((y + 0.5) / STIPPLE_PITCH);
  const h = Math.floor(ihash2(gx, gy) * 65536) / 65536;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const on = Math.min(1, lum * 2) >= h ? 1 : 0; // step(h, clamp(lum*2))
  const gate = 1 + (on - 1) * Math.min(1, Math.max(0, stipple)); // mix(1, on, stipple)
  return [r * gate, g * gate, b * gate];
}

/**
 * Phase B2 mirror of the FEED pass noise field. Integer hash — identical
 * algorithm to FEED_FS (GLSL uint wraps mod 2^32; JS uses Math.imul + >>>0),
 * so the mirror reproduces the GPU field up to float32/float64 rounding.
 * All lattice coords are non-negative (uv in [0,1], positive offsets), so
 * float->uint truncation matches uvec2() on both sides.
 */
function ihash2(px, py) {
  const x = (Math.imul(px, 1664525) + 1013904223) >>> 0;
  const y = (Math.imul(py, 1664525) + 1013904223) >>> 0;
  let h = (x ^ y) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}

function vnoise2(px, py) {
  const ix = Math.floor(px),
    iy = Math.floor(py);
  const fx = px - ix,
    fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const a = ihash2(ix, iy);
  const b = ihash2(ix + 1, iy);
  const c = ihash2(ix, iy + 1);
  const d = ihash2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

/** Flow displacement vector for UV (u, v).
 *  No field: legacy hash, matching FEED_FS flowVec.
 *  Field: project-seed curl table, matching the shared sampler. */
export function mirrorFlowVec(u, v, field = null) {
  if (field) {
    // Late import keeps accum.mjs free of a cycle through the field builder.
    return sampleFlowField(field, u, v);
  }
  const px = u * 6,
    py = v * 6;
  const n1 = vnoise2(px, py);
  const n2 = vnoise2(px + 7.3, py + 2.9);
  const n3 = vnoise2(px * 2 + 3.1, py * 2 + 9.7);
  return [n1 - 0.5 + 0.5 * (n3 - 0.5), n2 - 0.5 - 0.5 * (n3 - 0.5)];
}

/** Phase B3 echo ring state for the mirror (persists across steps). */
export function createEchoState() {
  return { frames: [] };
}

/**
 * #1805 age-field state for the mirror (persists across steps, like the
 * echo ring): one float per pixel — the age of the newest light there, in
 * seconds of show time; AGE_VOID where the light has died. Starts void:
 * a fresh buffer holds no light.
 */
export function createAgeState(w, h) {
  return { data: new Float64Array(w * h).fill(AGE_VOID), scratch: null };
}

/**
 * #1807 — the buffer statistics, computed exactly from a float buffer
 * (the mirror's twin of the GPU reduction): trail energy (mean
 * luminance, the Rec601 weights GLOW_FS itself reads), the per-channel
 * means (under #1800's spectral fade their ratios are a coarse average
 * age of the held light), and saturation pressure — the fraction of
 * pixels whose brightest channel exceeds HIGHLIGHT_KNEE, the pixels the
 * #1801 ceiling is actually shaping. Alpha is not light and never
 * counts. An empty buffer is no reading: null, not zeros (the
 * silence-is-default law, one level down).
 * @returns {{ energy: number, channels: [number, number, number], saturation: number } | null}
 */
export function accumStats(buf, w, h) {
  const n = w * h;
  if (!buf || buf.length < n * 4 || n <= 0) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  let sat = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const cr = buf[o];
    const cg = buf[o + 1];
    const cb = buf[o + 2];
    r += cr;
    g += cg;
    b += cb;
    // >=, matching the shader's step(knee, c): a pixel AT the knee is a
    // pixel the ceiling is already shaping.
    if (Math.max(cr, cg, cb) >= HIGHLIGHT_KNEE) sat += 1;
  }
  const channels = [r / n, g / n, b / n];
  return { energy: lum601(channels), channels, saturation: sat / n };
}

/**
 * Float64 mirror of one recipe step. accum/frame are Float64Array(w*h*4),
 * premultiplied, bottom-first. Returns a new Float64Array.
 * @param {object} [args.echo] — createEchoState() ring; required when
 *   params.echoTaps > 0, ignored otherwise.
 * @param {object} [args.age] — createAgeState(w, h) field; required when
 *   params.ageBuffer is set, ignored otherwise. Mutated in place.
 */
export function mirrorAccumStep({ accum, frame, w, h, params, echo = null, age = null }) {
  const p = params;
  const n = w * h * 4;
  // 0. echoes — ring buffer of past frames, multi-tap mix. Tap i mixes the
  // frame from i+1 steps ago. Skipped at echoTaps = 0 (no ring, no mix).
  // Mix from the historical frames FIRST, then push the current frame:
  // K targets hold exactly K past-frame taps (delays 1..K).
  let frameIn = frame;
  if (p.echoTaps > 0) {
    if (!echo) throw new Error('[accum] mirrorAccumStep: echoTaps > 0 requires an echo state (createEchoState())');
    const taps = Math.min(echo.frames.length, p.echoTaps);
    if (p.scan > 0) {
      // #1804 slit-scan: per-column tap SELECTION. Each column shows one
      // moment — the frame from d steps ago at that tap's echo weight
      // (delay 0 = the live frame at full weight) — never a stack. The
      // delay comes from the same scanDelayRamp the GPU uploads, read
      // with the same texel indexing (scanDelayAt), and clamps to the
      // frames the ring actually holds, exactly like ECHO_FS's u_ntaps
      // clamp. Integer delays: deterministic by construction.
      const lut = scanDelayRamp({ taps: p.echoTaps, scan: p.scan, direction: p.scanDirection });
      const blend = scanBlendRamp({ taps: p.echoTaps, scan: p.scan, direction: p.scanDirection });
      frameIn = new Float64Array(n);
      const pick = (d) => ({
        src: d === 0 ? frame : echo.frames[echo.frames.length - d],
        g: d === 0 ? 1 : p.echoWeights[d - 1] || 0,
      });
      for (let x = 0; x < w; x++) {
        const d = Math.min(scanDelayAt(lut, x, w), taps);
        const t = scanDelayAt(blend, x, w) / 255; // the band-edge feather: ease into the next tap
        const a = pick(d);
        const b = t > 0 ? pick(Math.min(d + 1, taps)) : null;
        for (let y = 0; y < h; y++) {
          const o = (y * w + x) * 4;
          for (let c = 0; c < 4; c++) {
            const va = a.src[o + c] * a.g;
            frameIn[o + c] = b ? va + (b.src[o + c] * b.g - va) * t : va;
          }
        }
      }
      // The selection feeds source-over: clamp alpha to <= 1 (ECHO_FS).
      for (let i = 3; i < n; i += 4) frameIn[i] = Math.min(1, frameIn[i]);
    } else if (taps > 0) {
      frameIn = frame.slice();
      for (let t = 0; t < taps; t++) {
        const past = echo.frames[echo.frames.length - 1 - t];
        const wt = p.echoWeights[t] || 0;
        for (let i = 0; i < n; i++) frameIn[i] += past[i] * wt;
      }
      // Additive RGB, but the result must stay a valid source-over alpha.
      for (let i = 3; i < n; i += 4) frameIn[i] = Math.min(1, frameIn[i]);
    }
    echo.frames.push(frame.slice());
    while (echo.frames.length > p.echoTaps) echo.frames.shift();
  }
  // 1. feed — Phase B2 flow advection of the buffer. The buffer texture is
  // NEAREST + CLAMP_TO_EDGE, so the mirror samples the nearest texel. At
  // flow = 0 the pass is skipped and the buffer is exactly the old one.
  let fed = accum;
  const wetOn = p.wetStep === 1 && p.wetVel;
  if (p.flowUv > 0 || wetOn) {
    fed = new Float64Array(n);
    const nearest = (u, v, c) => {
      const sx = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
      const sy = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      return accum[(sy * w + sx) * 4 + c];
    };
    const wetVec = (u, v) => {
      if (!wetOn) return [0, 0];
      const field = p.wetVel;
      const gn = field.n;
      const gx = Math.max(0, Math.min(gn - 1.0001, u * (gn - 1)));
      const gy = Math.max(0, Math.min(gn - 1.0001, v * (gn - 1)));
      const i0 = gx | 0;
      const j0 = gy | 0;
      const tx = gx - i0;
      const ty = gy - j0;
      const i1 = Math.min(gn - 1, i0 + 1);
      const j1 = Math.min(gn - 1, j0 + 1);
      const at = (j, i, c) => field.rgba[(j * gn + i) * 4 + c] / 255;
      const s = (c) =>
        (1 - tx) * (1 - ty) * at(j0, i0, c) +
        tx * (1 - ty) * at(j0, i1, c) +
        (1 - tx) * ty * at(j1, i0, c) +
        tx * ty * at(j1, i1, c);
      return [s(0) * 2 - 1, s(1) * 2 - 1];
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w,
          v = (y + 0.5) / h;
        const [fx, fy] = p.flowUv > 0 ? mirrorFlowVec(u, v, p.flowField) : [0, 0];
        const [wx, wy] = wetVec(u, v);
        const tu = u + fx * p.flowUv + wx * (p.wetGain || 0);
        const tv = v + fy * p.flowUv + wy * (p.wetGain || 0);
        const o = (y * w + x) * 4;
        fed[o] = nearest(tu, tv, 0);
        fed[o + 1] = nearest(tu, tv, 1);
        fed[o + 2] = nearest(tu, tv, 2);
        fed[o + 3] = nearest(tu, tv, 3);
      }
    }
  }
  // #970 slice 3 — edge darkening + granulation, only on the wet path.
  // Paper height is the same 16-bit hash the glow stipple uses. Dry skips
  // this block, so the fade below is the old path.
  if (wetOn && p.wetMask && p.wetAmount > 0) {
    const mask = p.wetMask;
    const gn = mask.n;
    const amt = p.wetAmount;
    const at = (j, i) => mask.rgba[(j * gn + i) * 4] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const v = (y + 0.5) / h;
        const gx = Math.max(0, Math.min(gn - 1.0001, u * (gn - 1)));
        const gy = Math.max(0, Math.min(gn - 1.0001, v * (gn - 1)));
        const i0 = gx | 0;
        const j0 = gy | 0;
        const tx = gx - i0;
        const ty = gy - j0;
        const i1 = Math.min(gn - 1, i0 + 1);
        const j1 = Math.min(gn - 1, j0 + 1);
        const wet =
          (1 - tx) * (1 - ty) * at(j0, i0) +
          tx * (1 - ty) * at(j0, i1) +
          (1 - tx) * ty * at(j1, i0) +
          tx * ty * at(j1, i1);
        const edge = wet * (1 - wet) * 4;
        let hh = Math.imul((x * 1664525 + y) ^ 1013904223, 2246822519) >>> 16;
        const paper = (hh & 65535) / 65535;
        const o = (y * w + x) * 4;
        const dark = 1 - 0.45 * edge * amt;
        // Multiplicative granulation (mirrors FADE_WET_FS): additive grain
        // would pump a noise floor into the feedback loop.
        const grain = 1 + (paper - 0.5) * 0.5 * (1 - wet) * amt;
        fed[o] = fed[o] * dark * grain;
        fed[o + 1] = fed[o + 1] * dark * grain;
        fed[o + 2] = fed[o + 2] * dark * grain;
      }
    }
  }
  // #1811 — deposited-pigment absorption, the FADE_PIG_FS term: the fed
  // light is multiplied by the deposited layer's KM reflectance, sampled
  // on the same field grid and at the same point in the step as the wet
  // terms above (the fade pass's own position). The pack reads exactly
  // 1 where no deposit sits, and the block is skipped entirely when the
  // recipe's pigStep is 0 — the pre-pigment wet path, byte-identical.
  if (wetOn && p.pigStep === 1 && p.pigDep) {
    const dep = p.pigDep;
    const gn = dep.n;
    const dat = (j, i, c) => dep.rgba[(j * gn + i) * 4 + c] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const v = (y + 0.5) / h;
        const gx = Math.max(0, Math.min(gn - 1.0001, u * (gn - 1)));
        const gy = Math.max(0, Math.min(gn - 1.0001, v * (gn - 1)));
        const i0 = gx | 0;
        const j0 = gy | 0;
        const tx = gx - i0;
        const ty = gy - j0;
        const i1 = Math.min(gn - 1, i0 + 1);
        const j1 = Math.min(gn - 1, j0 + 1);
        const chan = (c) =>
          (1 - tx) * (1 - ty) * dat(j0, i0, c) +
          tx * (1 - ty) * dat(j0, i1, c) +
          (1 - tx) * ty * dat(j1, i0, c) +
          tx * ty * dat(j1, i1, c);
        const o = (y * w + x) * 4;
        fed[o] = fed[o] * chan(0);
        fed[o + 1] = fed[o + 1] * chan(1);
        fed[o + 2] = fed[o + 2] * chan(2);
      }
    }
  }
  // 2. fade (+ Phase A feedback transform). The feedback textures are
  // NEAREST + CLAMP_TO_EDGE, so the mirror samples the nearest texel:
  // sx = clamp(floor(u * w), 0, w - 1). At tunnel/prism = 0 the transform
  // is skipped and this is the exact old path.
  const faded = new Float64Array(n);
  const feedback = p.tunnelZoom !== 1 || p.tunnelSpin !== 0 || p.prismUv !== 0;
  // #287 fade-to-paper: the fade lerps toward the palette background, not
  // black. With the default black bg this is exactly the old `* keep`
  // (0 * (1 - keep) = 0), so the legacy fade hashes can't move.
  const bg0 = p.bg[0],
    bg1 = p.bg[1],
    bg2 = p.bg[2];
  // #1800: each channel fades at its own keep (p.keepVec) — toward its own
  // channel of the paper on light grounds, so trails warm as they fall.
  const kv = p.keepVec;
  const fadeTo = (c, b, k) => b * (1 - k) + c * k;
  if (!feedback) {
    for (let i = 0; i < n; i += 4) {
      faded[i] = fadeTo(fed[i], bg0, kv[0]);
      faded[i + 1] = fadeTo(fed[i + 1], bg1, kv[1]);
      faded[i + 2] = fadeTo(fed[i + 2], bg2, kv[2]);
      faded[i + 3] = fed[i + 3];
    }
  } else {
    const nearest = (u, v, c) => {
      const sx = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
      const sy = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      return fed[(sy * w + sx) * 4 + c];
    };
    const ca = Math.cos(p.tunnelSpin),
      sa = Math.sin(p.tunnelSpin);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w,
          v = (y + 0.5) / h;
        const ox = u - 0.5,
          oy = v - 0.5;
        const tu = 0.5 + (ca * ox - sa * oy) * p.tunnelZoom;
        const tv = 0.5 + (sa * ox + ca * oy) * p.tunnelZoom;
        let r, g, b, a;
        if (p.prismUv > 0) {
          const pox = tu - 0.5,
            poy = tv - 0.5;
          const len = Math.max(Math.hypot(pox, poy), 1e-4);
          const prx = (pox / len) * p.prismUv,
            pry = (poy / len) * p.prismUv;
          r = nearest(tu + prx, tv + pry, 0);
          g = nearest(tu, tv, 1);
          b = nearest(tu - prx, tv - pry, 2);
          a = nearest(tu, tv, 3);
        } else {
          r = nearest(tu, tv, 0);
          g = nearest(tu, tv, 1);
          b = nearest(tu, tv, 2);
          a = nearest(tu, tv, 3);
        }
        const o = (y * w + x) * 4;
        faded[o] = fadeTo(r, bg0, kv[0]);
        faded[o + 1] = fadeTo(g, bg1, kv[1]);
        faded[o + 2] = fadeTo(b, bg2, kv[2]);
        faded[o + 3] = a;
      }
    }
  }
  // #1805 — the age step (AGE_FS mode 0's mirror): the age of the light
  // at each pixel advances by dt where the faded buffer still holds
  // light, sampled from the previous age field through the same feedback
  // transform the fade just used (the centre path — age is one channel),
  // so age travels with the light. Light with no age (it appeared since
  // the last step) starts at dt; dead light's age goes void. The feed
  // pass does not advect the age field in v1 — age rides the fade's
  // sampling only (documented in docs/ACCUM.md).
  if (p.ageBuffer) {
    if (!age || !age.data || age.data.length !== w * h) {
      throw new Error('[accum] mirrorAccumStep: ageBuffer requires an age state (createAgeState(w, h))');
    }
    const prev = age.data;
    const next = age.scratch && age.scratch.length === w * h ? age.scratch : new Float64Array(w * h);
    age.scratch = next;
    const dtA = p.dt;
    const alive = (i) =>
      Math.abs(faded[i] - bg0) * 0.299 + Math.abs(faded[i + 1] - bg1) * 0.587 + Math.abs(faded[i + 2] - bg2) * 0.114 >
      AGE_LIGHT_FLOOR;
    if (!feedback) {
      for (let pxI = 0, i = 0; pxI < w * h; pxI++, i += 4) {
        const a = prev[pxI];
        next[pxI] = alive(i) ? (a < 0 ? dtA : a + dtA) : AGE_VOID;
      }
    } else {
      const caA = Math.cos(p.tunnelSpin),
        saA = Math.sin(p.tunnelSpin);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = (x + 0.5) / w,
            v = (y + 0.5) / h;
          const ox = u - 0.5,
            oy = v - 0.5;
          const tu = 0.5 + (caA * ox - saA * oy) * p.tunnelZoom;
          const tv = 0.5 + (saA * ox + caA * oy) * p.tunnelZoom;
          const sx = Math.min(w - 1, Math.max(0, Math.floor(tu * w)));
          const sy = Math.min(h - 1, Math.max(0, Math.floor(tv * h)));
          const a = prev[sy * w + sx];
          const pxI = y * w + x;
          next[pxI] = alive(pxI * 4) ? (a < 0 ? dtA : a + dtA) : AGE_VOID;
        }
      }
    }
    age.data.set(next);
  }
  // 3. (#308: removed) — no blur-over-time; the incoming frame lands sharp.
  const fIn = frameIn;
  // 4. over — mirrors OVER_FS exactly, including the #560 comet head-bright
  // (u_headBoost on the incoming frame's rgb; 1.0 = off, bit-identical).
  const headBoost = p.comet ? COMET_HEAD_BOOST : 1.0;
  const comp = new Float64Array(n);
  const mixWet = wetOn && p.wetMask && p.wetAmount > 0;
  for (let i = 0; i < n; i += 4) {
    const sa = fIn[i + 3];
    const sr = fIn[i] * headBoost;
    const sg = fIn[i + 1] * headBoost;
    const sb = fIn[i + 2] * headBoost;
    const dr = faded[i];
    const dg = faded[i + 1];
    const db = faded[i + 2];
    const da = faded[i + 3];
    const or = sr + dr * (1 - sa);
    const og = sg + dg * (1 - sa);
    const ob = sb + db * (1 - sa);
    const oa = sa + da * (1 - sa);
    if (!mixWet || da <= 0.02) {
      comp[i] = or;
      comp[i + 1] = og;
      comp[i + 2] = ob;
      comp[i + 3] = oa;
      continue;
    }
    const px = (i / 4) % w;
    const py = (i / 4 / w) | 0;
    const u = (px + 0.5) / w;
    const v = (py + 0.5) / h;
    const mask = p.wetMask;
    const gn = mask.n;
    const gx = Math.max(0, Math.min(gn - 1.0001, u * (gn - 1)));
    const gy = Math.max(0, Math.min(gn - 1.0001, v * (gn - 1)));
    const i0 = gx | 0;
    const j0 = gy | 0;
    const tx = gx - i0;
    const ty = gy - j0;
    const i1 = Math.min(gn - 1, i0 + 1);
    const j1 = Math.min(gn - 1, j0 + 1);
    const at = (j, ii) => mask.rgba[(j * gn + ii) * 4] / 255;
    const wet =
      ((1 - tx) * (1 - ty) * at(j0, i0) +
        tx * (1 - ty) * at(j0, i1) +
        (1 - tx) * ty * at(j1, i0) +
        tx * ty * at(j1, i1)) *
      p.wetAmount;
    const sc = [sr, sg, sb].map((c) => Math.min(1, c / Math.max(sa, 1e-4)));
    const dc = [dr, dg, db].map((c) => Math.min(1, c / Math.max(da, 1e-4)));
    const denom = Math.max(sa + da, 1e-4);
    const pigment = sc.map((c, k) => (c * sa + dc[k] * da) / denom);
    comp[i] = (1 - wet) * or + wet * pigment[0] * oa;
    comp[i + 1] = (1 - wet) * og + wet * pigment[1] * oa;
    comp[i + 2] = (1 - wet) * ob + wet * pigment[2] * oa;
    comp[i + 3] = oa;
  }
  // #2765 DR2 — drip deposit over-pass mirror: bilinear premultiplied source-over
  // of the drip pack onto comp, so drip trails become ordinary ACCUM content and
  // fade on ACCUM's fade. Skipped when dripStep !== 1 (unarmed Looks byte-identical).
  if (p.dripStep === 1 && p.dripDep) {
    const dep = p.dripDep;
    const gn = dep.n;
    const dat = (j, ii, c) => dep.rgba[(j * gn + ii) * 4 + c] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const v = (y + 0.5) / h;
        const gx = Math.max(0, Math.min(gn - 1.0001, u * (gn - 1)));
        const gy = Math.max(0, Math.min(gn - 1.0001, v * (gn - 1)));
        const i0 = gx | 0;
        const j0 = gy | 0;
        const tx = gx - i0;
        const ty = gy - j0;
        const i1 = Math.min(gn - 1, i0 + 1);
        const j1 = Math.min(gn - 1, j0 + 1);
        const ch = (c) =>
          (1 - tx) * (1 - ty) * dat(j0, i0, c) +
          tx * (1 - ty) * dat(j0, i1, c) +
          (1 - tx) * ty * dat(j1, i0, c) +
          tx * ty * dat(j1, i1, c);
        const sa = ch(3);
        if (!(sa > 0)) continue;
        const o = (y * w + x) * 4;
        const inv = 1 - sa;
        comp[o] = ch(0) + comp[o] * inv;
        comp[o + 1] = ch(1) + comp[o + 1] * inv;
        comp[o + 2] = ch(2) + comp[o + 2] * inv;
        comp[o + 3] = sa + comp[o + 3] * inv;
      }
    }
  }
  // #1805 — the age reset (AGE_FS mode 1's mirror): where the incoming
  // frame covered (alpha > 0), the newest light is this frame's — age 0.
  // Runs after the composite regardless of optics, exactly as the GPU
  // pass runs after the over.
  if (p.ageBuffer) {
    for (let pxI = 0, i = 0; pxI < w * h; pxI++, i += 4) {
      if (fIn[i + 3] > 0) age.data[pxI] = 0;
    }
  }
  if (p.optics <= 0) return comp;
  // 5/6. glow (#308): mip-chain bloom + stipple diffusion + chromatic
  // offset. One shared downsampled mip chain; two tiers read it — the
  // tight bloom and the wider warm halation.
  const { px: down, w: gw, h: gh } = boxDownsample(comp, w, h);
  const chain = mirrorMipChain(down, gw, gh);
  const out = new Float64Array(n);
  const [tr, tg, tb] = p.halationTint;
  const glowArgs = (lod) => ({ lod, stipple: p.stipple, chromaTexels: p.chromaTexels });
  const g1args = glowArgs(p.bloomLod),
    g2args = glowArgs(p.halationLod);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / h;
      const o = (y * w + x) * 4;
      const g1 = mirrorGlowSample(chain, gw, gh, u, v, x, y, g1args);
      const g2 = mirrorGlowSample(chain, gw, gh, u, v, x, y, g2args);
      // #1801: the soft ceiling shapes each tier's add-back separately,
      // exactly as the two GPU passes do (bloom pass writes back, then
      // the halation pass reads the shaped result). The pre-#1801 code
      // summed both tiers and clamped once at 1.0 — the same number the
      // GPU got only because a hard clamp of a monotone sum is
      // order-blind; a shoulder is not, so the tiers shape in sequence.
      const sr = highlightSoftCeiling(comp[o] + p.bloomAmount * g1[0]);
      const sg = highlightSoftCeiling(comp[o + 1] + p.bloomAmount * g1[1]);
      const sb = highlightSoftCeiling(comp[o + 2] + p.bloomAmount * g1[2]);
      out[o] = highlightSoftCeiling(sr + p.halationAmount * tr * g2[0]);
      out[o + 1] = highlightSoftCeiling(sg + p.halationAmount * tg * g2[1]);
      out[o + 2] = highlightSoftCeiling(sb + p.halationAmount * tb * g2[2]);
      out[o + 3] = comp[o + 3]; // the glow lifts light only; the buffer stays opaque
    }
  }
  return out;
}

// --- GPU object ------------------------------------------------------------

/**
 * @param {WebGL2RenderingContext} gl
 * @param {object} bridge the JS↔GL bridge (owns the feedback ping-pong)
 * @param {object} size { width, height } canvas px — the LOGICAL size the
 *   feedback pair runs at. opts.resDiv (default 1): the incoming frame is
 *   resDiv× larger per axis (live retina path: pass the dprScale the bridge
 *   was resized with); step() resamples the frame down to the pair's size
 *   before the recipe. Stills/export paths pass resDiv 1 (frame already
 *   logical-sized) and skip the resample.
 */
export function createAccum(gl, bridge, { width, height, resDiv = 1 }) {
  if (bridge.lost) throw new Error('[accum] context lost — recreate after restore');
  let W = Math.max(4, Math.round(width));
  let H = Math.max(4, Math.round(height));
  // Resolution divisor of the incoming frame vs the feedback pair (#309).
  const RD = Math.max(1, resDiv);
  // #2794 FILM: 1 while the feedback buffer holds linear light. The
  // renderer arms it from the scene contract (setFilm); ground and
  // tint colours decode at upload, the glow target goes 16F. Toggling
  // mid-session leaves held trails in the old space until they fade or
  // the buffer re-begins — the loop owns reseeds, this only follows.
  let filmOn = false;

  const progs = {};
  const locs = {};
  const build = () => {
    for (const [name, def] of Object.entries(ACCUM_PROGRAMS)) {
      progs[name] = buildProgramChecked(gl, FULL_VS, def.fs, {
        name: `accum-${name}`,
        vsFile: 'accum.mjs:FULL_VS',
        fsFile: def.file,
      });
      // Uniform gate (#193 second pass): the shader may only declare
      // uniforms its pass uploads. A mismatch throws here — naming the
      // pass and file — instead of failing silently mid-render.
      auditProgramChecked(gl, progs[name], def.uniforms, {
        name: `accum-${name}`,
        file: def.file,
      });
      const L = {};
      const U = (n) => gl.getUniformLocation(progs[name], n);
      for (const u of [
        'u_src',
        'u_dst',
        'u_headBoost',
        'u_keep',
        'u_bg',
        'u_tunnelZoom',
        'u_tunnelSpin',
        'u_prism',
        'u_flow',
        'u_flowField',
        'u_flowShared',
        'u_t0',
        'u_t1',
        'u_t2',
        'u_t3',
        'u_w',
        'u_ntaps',
        'u_scanDelay', // #1804: echo's slit-scan LUT + amount (a name missing
        'u_scan', //      here makes its upload a silent no-op — the audit
        //      checks ACCUM_PROGRAMS, not this list)
        'u_base',
        'u_glow',
        'u_glowSize',
        'u_lod',
        'u_stipple',
        'u_chromaTexels',
        'u_amount',
        'u_tint',
        'u_film',
        'u_srcSize',
        'u_age',
        'u_dt',
        'u_floor',
        'u_mode',
        'u_knee',
      ]) {
        L[u] = U(u);
      }
      locs[name] = L;
    }
  };
  build();

  // #970 wet variants. Not in ACCUM_PROGRAMS — same passes, dry path never
  // uses them, so the cost-tier list stays the 8 ACCUM ids.
  const wetProgs = {};
  const wetLocs = {};
  const buildWet = (name, fs, file, uniforms) => {
    wetProgs[name] = buildProgramChecked(gl, FULL_VS, fs, {
      name: `accum-${name}`,
      vsFile: 'accum.mjs:FULL_VS',
      fsFile: file,
    });
    auditProgramChecked(gl, wetProgs[name], uniforms, { name: `accum-${name}`, file });
    const L = {};
    for (const u of uniforms) L[u] = gl.getUniformLocation(wetProgs[name], u);
    wetLocs[name] = L;
  };
  buildWet('feedWet', FEED_WET_FS, 'accum.mjs:FEED_WET_FS', [
    'u_src',
    'u_flowField',
    'u_flow',
    'u_flowShared',
    'u_wetVel',
    'u_wetGain',
  ]);
  buildWet('fadeWet', FADE_WET_FS, 'accum.mjs:FADE_WET_FS', [
    'u_src',
    'u_keep',
    'u_bg',
    'u_tunnelZoom',
    'u_tunnelSpin',
    'u_prism',
    'u_wetMask',
    'u_wetAmount',
  ]);
  // #1811: the wet fade's pigment variant — same pass plus the deposited
  // layer's KM reflectance. Like the other wet variants it is not in
  // ACCUM_PROGRAMS (same pass family, dry path never uses it).
  buildWet('fadePig', FADE_PIG_FS, 'accum.mjs:FADE_PIG_FS', [
    'u_src',
    'u_keep',
    'u_bg',
    'u_tunnelZoom',
    'u_tunnelSpin',
    'u_prism',
    'u_wetMask',
    'u_wetAmount',
    'u_pigDep',
  ]);
  buildWet('glowWet', GLOW_WET_FS, 'accum.mjs:GLOW_WET_FS', [
    'u_base',
    'u_glow',
    'u_glowSize',
    'u_lod',
    'u_stipple',
    'u_chromaTexels',
    'u_amount',
    'u_tint',
    'u_film',
    'u_wetMask',
    'u_wetAmount',
  ]);
  buildWet('overWet', OVER_WET_FS, 'accum.mjs:OVER_WET_FS', [
    'u_src',
    'u_dst',
    'u_headBoost',
    'u_wetMask',
    'u_wetAmount',
  ]);

  // Fullscreen triangle; FULL_VS maps a_pos via v_cuv = a_pos*0.5+0.5.
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  // Bridge-owned feedback ping-pong (the ACCUM buffer itself) — runs at
  // logical size (div = RD), the trail system of #309.
  let L = bridge.layer(ACCUM_LAYER_ID, { div: RD });
  // Accum-owned scratch: frame resample + the mipmapped glow target + the
  // B3 echo mix target. (The old full-res and quarter-res blur scratch is
  // gone with the blur passes — #308.)
  let scratch = null;
  const allocScratch = () => {
    const gw = Math.max(1, Math.floor(W / GLOW_DIV));
    const gh = Math.max(1, Math.floor(H / GLOW_DIV));
    scratch = {
      rs: makeTarget(gl, W, H), // #309: frame -> pair-size resample target
      em: makeTarget(gl, W, H), // B3 echo mix target
      gm: makeGlowTarget(gl, gw, gh, filmOn), // mip-chain bloom source (RGBA8; RGBA16F under FILM)
      gw,
      gh,
    };
  };
  allocScratch();

  // B3 echo ring: accum-owned targets holding past frames (at the pair's
  // logical size — the echo taps, weights, and mix are untouched by #309).
  // Tap i = frame from i+1 steps ago (delays 1..K).
  let echoRing = [];
  let echoHead = 0; // next slot to write
  let echoCount = 0; // valid frames in the ring
  const ensureEcho = (taps) => {
    if (echoRing.length !== taps) {
      for (const t of echoRing) deleteTarget(gl, t);
      echoRing = [];
      for (let i = 0; i < taps; i++) echoRing.push(makeTarget(gl, W, H));
      echoHead = 0;
      echoCount = 0;
    }
  };
  const freeEcho = () => {
    for (const t of echoRing) deleteTarget(gl, t);
    echoRing = [];
    echoHead = 0;
    echoCount = 0;
  };

  // #1805 — the age buffer: an R16F ping-pong at pair size, allocated
  // ONLY when a step's params request it (p.ageBuffer) — an unrequested
  // recipe allocates nothing and runs byte-identically. Two targets
  // because a pass may not sample the target it writes (the WebGL
  // feedback rule); each target is 1/8 of the colour pair's bytes.
  let ageCur = null; // target holding the current age field
  let ageNext = null; // target the next age pass writes
  const voidAgeTarget = (t) => {
    pass('age', t, (u, bind) => {
      gl.uniform1i(u.u_age, bind(0, flowTex));
      gl.uniform1i(u.u_src, bind(1, flowTex));
      gl.uniform3f(u.u_bg, 0, 0, 0);
      gl.uniform1f(u.u_dt, 0);
      gl.uniform1f(u.u_floor, AGE_LIGHT_FLOOR);
      gl.uniform1f(u.u_mode, 2);
      gl.uniform1f(u.u_tunnelZoom, 1);
      gl.uniform1f(u.u_tunnelSpin, 0);
    });
  };
  const ensureAge = () => {
    if (ageCur) return;
    ageCur = makeAgeTarget(gl, W, H);
    ageNext = makeAgeTarget(gl, W, H);
    voidAgeTarget(ageCur);
    voidAgeTarget(ageNext);
  };
  const freeAge = () => {
    if (ageCur) deleteTarget(gl, ageCur);
    if (ageNext) deleteTarget(gl, ageNext);
    ageCur = null;
    ageNext = null;
  };
  const swapAge = () => {
    const t = ageCur;
    ageCur = ageNext;
    ageNext = t;
  };

  // #1807 — the buffer statistics: a reduction chain (pair → 1 texel by
  // 8x8 box means), allocated ONLY when a step's params request stats
  // (p.stats) — an unrequested recipe allocates nothing and runs
  // byte-identically. The chain runs at most once per STATS_EVERY steps
  // and ends in a ONE-TEXEL readback; a full-buffer readback never
  // happens (the issue's hard rule). If the readback ever errors, the
  // latch keeps stats absent rather than poisoning the chain — the
  // feature degrades to silence, never to a fault or a fake number.
  let statsChain = null; // reduction targets, pair-sized cascade to 1x1
  let statsNow = null; // { frame, energy, channels, saturation } | null
  let statsBroken = false;
  let stepCount = 0; // steps since begin() — the stats frame stamp's clock
  const ensureStats = () => {
    if (statsChain) return;
    statsChain = [];
    let w = W;
    let h = H;
    while (w > 1 || h > 1) {
      w = Math.max(1, Math.ceil(w / 8));
      h = Math.max(1, Math.ceil(h / 8));
      statsChain.push(makeStatsTarget(gl, w, h));
    }
    if (!statsChain.length) statsChain.push(makeStatsTarget(gl, 1, 1));
  };
  const freeStats = () => {
    if (statsChain) for (const t of statsChain) deleteTarget(gl, t);
    statsChain = null;
    statsNow = null;
  };
  const runStats = () => {
    let src = cur;
    let w = W;
    let h = H;
    for (const t of statsChain) {
      pass('stats', t, (u, bind) => {
        gl.uniform1i(u.u_src, bind(0, src.tex));
        gl.uniform2f(u.u_srcSize, w, h);
        gl.uniform1f(u.u_knee, HIGHLIGHT_KNEE);
      });
      src = t;
      w = t.w;
      h = t.h;
    }
    const px = new Float32Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, src.fb);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (gl.getError() !== gl.NO_ERROR) {
      statsNow = null;
      statsBroken = true;
      return;
    }
    const channels = [px[0], px[1], px[2]];
    statsNow = { frame: stepCount, energy: lum601(channels), channels, saturation: px[3] };
  };

  let cur = L.t0; // target holding the current accum image
  const other = () => (cur === L.t0 ? L.t1 : L.t0);

  // #1808 slice 1: recipe steps since begin(). The trail grid's
  // deterministic stamp — it counts the step sequence itself, so two
  // runs of the same steps carry the same stamps (never a wall clock).
  let stepsTaken = 0;

  // #1805's age readback, factored so readTrail() (#1808) shares the
  // exact path: { data: Float32Array(w*h), width, height } or null when
  // the age buffer was never requested.
  const readAgeField = () => {
    if (!ageCur) return null;
    const px = new Float32Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ageCur.fb);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const err = gl.getError();
    if (err !== gl.NO_ERROR) throw new Error(`[accum] GL error reading the age buffer: 0x${err.toString(16)}`);
    const data = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) data[i] = px[i * 4];
    return { data, width: W, height: H };
  };

  const bindTex = (unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  };

  // Project-seed curl table. Static. Rebuilt only when the seed changes.
  // 1x1 zero keeps the sampler valid when the legacy hash path is on.
  const flowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, flowTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 0, 255]));
  gl.bindTexture(gl.TEXTURE_2D, null);
  let flowKey = null;
  const ensureFlow = (field) => {
    if (!field || flowKey === field.seed) return;
    const n = field.n;
    const rgba = new Uint8Array(n * n * 4);
    const pack = (v) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
    for (let i = 0; i < n * n; i++) {
      rgba[i * 4] = pack(field.data[i * 2]);
      rgba[i * 4 + 1] = pack(field.data[i * 2 + 1]);
      rgba[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, flowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
    flowKey = field.seed;
  };

  // #970 velocity + wet mask. LINEAR so the 64×64 field bilinear-upsamples.
  // Uploaded only on a wet step; the dry path does not bind them.
  const makeLinear = () => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 0, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  };
  const wetVelTex = makeLinear();
  const wetMaskTex = makeLinear();
  const pigDepTex = makeLinear(); // #1811: deposited KM reflectance pack
  let dripTex = null; // #2765 DR2: lazily allocated only when a Look arms drip
  const uploadPacked = (tex, packed) => {
    if (!packed) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.n, packed.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
  };

  // #1804 — the slit-scan delay LUT: SCAN_LUT_WIDTH×1 RGBA8, NEAREST (the
  // delay is an integer tap index; filtering it would invent moments).
  // R carries the quantised delay 0..K from scanDelayRamp, G the crossfade
  // toward the next tap from scanBlendRamp (the band-edge feather) — the
  // same derivations the JS mirror reads, so GPU and mirror select identically.
  // Rebuilt only when (echoTaps, scan, scanDirection) changes; 1 KB.
  const scanDelayTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, scanDelayTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.bindTexture(gl.TEXTURE_2D, null);
  let scanKey = null;
  const ensureScanLUT = (p) => {
    const key = `${p.echoTaps}|${p.scan}|${p.scanDirection}`;
    if (scanKey === key) return;
    const lut = scanDelayRamp({ taps: p.echoTaps, scan: p.scan, direction: p.scanDirection });
    const blend = scanBlendRamp({ taps: p.echoTaps, scan: p.scan, direction: p.scanDirection });
    const rgba = new Uint8Array(SCAN_LUT_WIDTH * 4);
    for (let i = 0; i < SCAN_LUT_WIDTH; i++) {
      rgba[i * 4] = lut[i];
      rgba[i * 4 + 1] = blend[i];
      rgba[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, scanDelayTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SCAN_LUT_WIDTH, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
    scanKey = key;
  };

  function pass(name, writeT, setup) {
    if (bridge.lost) throw new Error('[accum] context lost — chain paused');
    gl.bindFramebuffer(gl.FRAMEBUFFER, writeT.fb);
    gl.viewport(0, 0, writeT.w, writeT.h);
    gl.disable(gl.BLEND);
    gl.useProgram(progs[name]);
    setup(locs[name], bindTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  function passWet(name, writeT, setup) {
    if (bridge.lost) throw new Error('[accum] context lost — chain paused');
    gl.bindFramebuffer(gl.FRAMEBUFFER, writeT.fb);
    gl.viewport(0, 0, writeT.w, writeT.h);
    gl.disable(gl.BLEND);
    gl.useProgram(wetProgs[name]);
    setup(wetLocs[name], bindTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Build the glow target's mip chain after the DOWN pass wrote level 0. */
  function buildGlowMips() {
    // The texture is attached to scratch.gm.fb: unbind the framebuffer
    // first (sampling a texture from its own attached FBO is feedback),
    // then the hardware builds the chain.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, scratch.gm.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  const hexToRgb = hexToRgb01;

  return {
    version: ACCUM_VERSION,

    /** #2794: arm/disarm the linear-light feedback space. Reallocates
     *  the glow target when the format actually changes. */
    setFilm(v) {
      const on = !!v;
      if (on === filmOn) return;
      filmOn = on;
      if (scratch) {
        deleteTarget(gl, scratch.gm);
        scratch.gm = makeGlowTarget(gl, scratch.gw, scratch.gh, filmOn);
      }
    },

    /** Clear the feedback buffer to the background color (opaque). */
    begin(background = '#000000') {
      if (bridge.lost) throw new Error('[accum] context lost — chain paused');
      L = bridge.layer(ACCUM_LAYER_ID, { div: RD });
      cur = L.t0;
      echoHead = 0;
      echoCount = 0; // B3: the ring holds no valid frames after CLEAR
      stepsTaken = 0; // #1808: CLEAR begins a new buffer epoch — stamps restart
      stepCount = 0; // #1807: a begun buffer holds no light and no stats yet
      statsNow = null;
      const [r, g, b] = filmOn ? srgb2lin3(hexToRgb(background)) : hexToRgb(background);
      for (const t of [L.t0, L.t1]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
        gl.viewport(0, 0, t.w, t.h);
        gl.clearColor(r, g, b, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // #1805: CLEAR is the only erase — a begun buffer holds no light,
      // so every age is void (when the field is allocated at all).
      if (ageCur) {
        voidAgeTarget(ageCur);
        voidAgeTarget(ageNext);
      }
    },

    /**
     * Run one frame of the recipe.
     * @param {WebGLTexture} frameTex 16F premultiplied frame (resDiv× the
     *   pair's size when resDiv > 1; pair-sized otherwise)
     * @param {object} params from accumRecipeParams()
     * @param {object} [frameSize] { width, height } actual frame px (only
     *   needed when resDiv > 1 and the frame isn't exactly W*RD × H*RD,
     *   e.g. fractional dprScale rounding)
     * @returns the target holding the current accum image (bridge-owned)
     */
    step(frameTex, params, frameSize) {
      const p = params;
      assertRecipeFinite(p);
      stepCount += 1; // #1807: the stats frame stamp counts steps from begin()
      // Drain stale errors first so the post-step check below only reflects
      // this step's own passes (see drainGlErrors).
      drainGlErrors(gl);
      // #309: the feedback pair runs at logical size. A backing-store-sized
      // frame (live retina path, RD > 1) is resampled down to the pair's
      // size first — manual bilinear, exact for any dprScale. The echo ring,
      // blur, and composite all run on the pair-sized frame (echo taps,
      // weights, and the mix shader are untouched).
      let frameIn = frameTex;
      if (RD > 1) {
        const fw = frameSize?.width || W * RD;
        const fh = frameSize?.height || H * RD;
        pass('resample', scratch.rs, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, frameTex));
          gl.uniform2f(u.u_srcSize, fw, fh);
        });
        frameIn = scratch.rs.tex;
      }
      // The live frame (post-resample) pushed into the ring: taps hold
      // past FRAMES, never the echo mix.
      const ringSrc = frameIn;
      // 0. echoes (B3) — mix the live frame with the ring's past taps
      // FIRST, then push the incoming frame: K targets hold exactly K
      // past-frame taps (delays 1..K). Skipped at echoTaps = 0: the live
      // frame feeds the composite directly (exact old behavior).
      if (p.echoTaps > 0) {
        ensureEcho(p.echoTaps);
        const K = echoRing.length;
        const taps = Math.min(echoCount, p.echoTaps);
        if (taps > 0) {
          // #1804: the delay LUT is (re)built only when the scan shape
          // changes; u_scan = 0 keeps ECHO_FS on the pre-#1804 mix.
          ensureScanLUT(p);
          pass('echo', scratch.em, (u, bind) => {
            gl.uniform1i(u.u_src, bind(0, frameIn));
            for (let i = 0; i < 4; i++) {
              // Tap i = frame from i+1 steps ago (ring holds past frames only).
              const slot = i < taps ? echoRing[(echoHead - 1 - i + 2 * K) % K].tex : frameIn; // unused sampler: any valid texture
              gl.uniform1i(u[`u_t${i}`], bind(1 + i, slot));
            }
            const wv = p.echoWeights;
            gl.uniform4f(u.u_w, wv[0] || 0, wv[1] || 0, wv[2] || 0, wv[3] || 0);
            gl.uniform1i(u.u_ntaps, taps);
            gl.uniform1i(u.u_scanDelay, bind(5, scanDelayTex));
            gl.uniform1f(u.u_scan, p.scan);
          });
          frameIn = scratch.em.tex;
        }
        pass('copy', echoRing[echoHead], (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, ringSrc));
        });
        echoHead = (echoHead + 1) % K;
        echoCount = Math.min(echoCount + 1, K);
      }
      // 1. feed (B2). Skipped at flow = 0 and wetStep = 0: the buffer is
      // exactly the old one. Wet adds an offset on another program and
      // does not bind the velocity texture on the dry path.
      let write = other();
      const wetOn = p.wetStep === 1 && p.wetVel && p.wetMask;
      // #1811: deposited pigment absorbs — only on the wet path, only
      // when the recipe carries a live deposited pack.
      const pigOn = wetOn && p.pigStep === 1 && p.pigDep;
      if (p.flowUv > 0 || wetOn) {
        if (p.flowUv > 0) ensureFlow(p.flowField);
        if (wetOn) {
          uploadPacked(wetVelTex, p.wetVel);
          uploadPacked(wetMaskTex, p.wetMask);
          if (pigOn) uploadPacked(pigDepTex, p.pigDep);
          passWet('feedWet', write, (u, bind) => {
            gl.uniform1i(u.u_src, bind(0, cur.tex));
            gl.uniform1i(u.u_flowField, bind(1, flowTex));
            gl.uniform1f(u.u_flow, p.flowUv);
            gl.uniform1f(u.u_flowShared, p.flowField ? 1 : 0);
            gl.uniform1i(u.u_wetVel, bind(2, wetVelTex));
            gl.uniform1f(u.u_wetGain, p.wetGain);
          });
        } else {
          pass('feed', write, (u, bind) => {
            gl.uniform1i(u.u_src, bind(0, cur.tex));
            gl.uniform1i(u.u_flowField, bind(1, flowTex));
            gl.uniform1f(u.u_flow, p.flowUv);
            gl.uniform1f(u.u_flowShared, p.flowField ? 1 : 0);
          });
        }
        cur = write;
        write = other();
      }
      // 2. fade, or Leave: copy the held stamps. Clear is the only erase.
      // Wet fade is a different program: edge darkening + paper granulation.
      if (p.leave && p.keep >= 1) {
        pass('copy', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, cur.tex));
        });
      } else if (wetOn) {
        passWet(pigOn ? 'fadePig' : 'fadeWet', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, cur.tex));
          gl.uniform3f(u.u_keep, p.keepVec[0], p.keepVec[1], p.keepVec[2]);
          const bgF = filmOn ? srgb2lin3(p.bg) : p.bg;
          gl.uniform3f(u.u_bg, bgF[0], bgF[1], bgF[2]);
          gl.uniform1f(u.u_tunnelZoom, p.tunnelZoom);
          gl.uniform1f(u.u_tunnelSpin, p.tunnelSpin);
          gl.uniform1f(u.u_prism, p.prismUv);
          gl.uniform1i(u.u_wetMask, bind(2, wetMaskTex));
          gl.uniform1f(u.u_wetAmount, p.wetAmount);
          if (pigOn) gl.uniform1i(u.u_pigDep, bind(3, pigDepTex));
        });
      } else {
        pass('fade', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, cur.tex));
          gl.uniform3f(u.u_keep, p.keepVec[0], p.keepVec[1], p.keepVec[2]);
          const bgF = filmOn ? srgb2lin3(p.bg) : p.bg;
          gl.uniform3f(u.u_bg, bgF[0], bgF[1], bgF[2]);
          gl.uniform1f(u.u_tunnelZoom, p.tunnelZoom);
          gl.uniform1f(u.u_tunnelSpin, p.tunnelSpin);
          gl.uniform1f(u.u_prism, p.prismUv);
        });
      }
      cur = write;
      // #1805 — the age step (AGE_FS mode 0): age the light the fade just
      // produced, sampled through the fade's transform. Only when the
      // recipe requests the buffer. The LEAVE copy path holds the light
      // still, so its ages advance unsampled (identity transform).
      if (p.ageBuffer) {
        ensureAge();
        const held = p.leave && p.keep >= 1;
        pass('age', ageNext, (u, bind) => {
          gl.uniform1i(u.u_age, bind(0, ageCur.tex));
          gl.uniform1i(u.u_src, bind(1, cur.tex));
          const bgF = filmOn ? srgb2lin3(p.bg) : p.bg;
          gl.uniform3f(u.u_bg, bgF[0], bgF[1], bgF[2]);
          gl.uniform1f(u.u_dt, p.dt);
          gl.uniform1f(u.u_floor, AGE_LIGHT_FLOOR);
          gl.uniform1f(u.u_mode, 0);
          gl.uniform1f(u.u_tunnelZoom, held ? 1 : p.tunnelZoom);
          gl.uniform1f(u.u_tunnelSpin, held ? 0 : p.tunnelSpin);
        });
        swapAge();
      }
      // 3. (#308: removed) — no blur-over-time; the frame lands sharp.
      // 4. over. Wet uses a different program so two pigments mix instead
      // of stacking. Dry is the old source-over, texture unbound.
      write = other();
      if (wetOn) {
        passWet('overWet', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, frameIn));
          gl.uniform1i(u.u_dst, bind(1, cur.tex));
          gl.uniform1f(u.u_headBoost, p.comet ? COMET_HEAD_BOOST : 1.0);
          gl.uniform1i(u.u_wetMask, bind(2, wetMaskTex));
          gl.uniform1f(u.u_wetAmount, p.wetAmount);
        });
      } else {
        pass('over', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, frameIn));
          gl.uniform1i(u.u_dst, bind(1, cur.tex));
          gl.uniform1f(u.u_headBoost, p.comet ? COMET_HEAD_BOOST : 1.0);
        });
      }
      cur = write;
      // #2765 DR2 — inject drip trail deposits into ACCUM via the existing source-over
      // pass so slime drips over the graphic and fades on ACCUM's own spectral fade.
      // Skipped completely when dripStep !== 1 (unarmed Looks byte-identical).
      if (p.dripStep === 1 && p.dripDep) {
        if (!dripTex) dripTex = makeLinear();
        uploadPacked(dripTex, p.dripDep);
        write = other();
        pass('over', write, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, dripTex));
          gl.uniform1i(u.u_dst, bind(1, cur.tex));
          gl.uniform1f(u.u_headBoost, 1.0);
        });
        cur = write;
      }
      // #1805 — the age reset (AGE_FS mode 1): where the incoming frame
      // covered, the newest light is this frame's — age 0. Runs after the
      // over, before the glow (bloom is the buffer's own light, not a
      // landing; halos start aging from the next step's age pass).
      if (p.ageBuffer) {
        pass('age', ageNext, (u, bind) => {
          gl.uniform1i(u.u_age, bind(0, ageCur.tex));
          gl.uniform1i(u.u_src, bind(1, frameIn));
          gl.uniform3f(u.u_bg, 0, 0, 0);
          gl.uniform1f(u.u_dt, 0);
          gl.uniform1f(u.u_floor, AGE_LIGHT_FLOOR);
          gl.uniform1f(u.u_mode, 1);
          gl.uniform1f(u.u_tunnelZoom, 1);
          gl.uniform1f(u.u_tunnelSpin, 0);
        });
        swapAge();
      }
      // 5/6. glow (#308): mip-chain bloom + stipple diffusion + chromatic
      // offset. No gaussian anywhere. One shared downsampled mip chain;
      // two tiers read it — the tight bloom and the wider warm halation.
      if (p.optics > 0) {
        pass('down', scratch.gm, (u, bind) => {
          gl.uniform1i(u.u_src, bind(0, cur.tex));
        });
        buildGlowMips();
        const addGlow = (lod, amount, tint) => {
          write = other();
          const glowPass = wetOn ? passWet : pass;
          const glowName = wetOn ? 'glowWet' : 'glow';
          glowPass(glowName, write, (u, bind) => {
            gl.uniform1i(u.u_base, bind(0, cur.tex));
            gl.uniform1i(u.u_glow, bind(1, scratch.gm.tex));
            gl.uniform2f(u.u_glowSize, scratch.gw, scratch.gh);
            gl.uniform1f(u.u_lod, lod);
            gl.uniform1f(u.u_stipple, p.stipple);
            gl.uniform1f(u.u_chromaTexels, p.chromaTexels);
            gl.uniform1f(u.u_amount, amount);
            const tintF = filmOn ? srgb2lin3(tint) : tint;
            gl.uniform3f(u.u_tint, tintF[0], tintF[1], tintF[2]);
            gl.uniform1f(u.u_film, filmOn ? 1 : 0);
            if (wetOn) {
              gl.uniform1i(u.u_wetMask, bind(2, wetMaskTex));
              gl.uniform1f(u.u_wetAmount, p.wetAmount);
            }
          });
          cur = write;
        };
        addGlow(p.bloomLod, p.bloomAmount, [1, 1, 1]);
        addGlow(p.halationLod, p.halationAmount, p.halationTint);
      }
      // #1807 — the buffer statistics: on the throttle beat, reduce the
      // finished buffer to its three numbers. After the glow, so the
      // stats describe the buffer exactly as presented. A failure here
      // latches the feature off (stats stay absent) — it must never
      // fault the chain it only observes.
      if (p.stats && !statsBroken && stepCount % STATS_EVERY === 0) {
        try {
          ensureStats();
          runStats();
        } catch {
          statsNow = null;
          statsBroken = true;
        }
      }
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[accum] GL error after step: 0x${err.toString(16)}`);
      stepsTaken += 1; // #1808: the step landed — the stamp counts landed steps only
      return cur;
    },

    /** Current accum image (bridge-owned target). */
    texture() {
      return cur;
    },

    /** #1805 — the current age texture (R16F), or null when the age
     *  buffer was never requested (nothing allocated). */
    ageTexture() {
      return ageCur ? ageCur.tex : null;
    },

    /**
     * #1805 — read the age field back: { data: Float32Array(w*h), width,
     * height } (ages in seconds of show time, AGE_VOID where dead), or
     * null when the buffer was never requested. Readout/still paths only —
     * never a per-frame stage read.
     */
    readAge() {
      return readAgeField();
    },

    /**
     * #1808 slice 1 — read one trail snapshot back for the grid: the
     * current colour buffer (premultiplied RGBA floats, bottom-first)
     * plus the age field when it was requested (null otherwise), and
     * the step stamp. { data, ageData, width, height, stamp }.
     * Readout paths only (the ?debug=trailgrid backstage view's poll) —
     * never a per-frame stage read.
     */
    readTrail() {
      const px = new Float32Array(W * H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fb);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[accum] GL error reading the trail buffer: 0x${err.toString(16)}`);
      const age = readAgeField();
      return { data: px, ageData: age ? age.data : null, width: W, height: H, stamp: stepsTaken };
    },

    /**
     * #1807 — the latest buffer statistics { frame, energy, channels,
     * saturation }, stamped with the step they describe, or null when no
     * requesting step has produced one yet (never requested, just begun,
     * or the readback latched off). Absence is the honest state — there
     * is no zero-filled reading.
     */
    readStats() {
      return statsNow;
    },

    /** #1807 — steps since begin(): the consumer's clock for judging a
     *  stat's staleness against its frame stamp. */
    statsFrame() {
      return stepCount;
    },

    /** #1807 — whether the reduction chain is allocated (test/backstage). */
    statsAllocated() {
      return statsChain !== null;
    },

    resize(width, height) {
      W = Math.max(4, Math.round(width));
      H = Math.max(4, Math.round(height));
      for (const t of [scratch.rs, scratch.em, scratch.gm]) deleteTarget(gl, t);
      allocScratch();
      freeEcho(); // B3: ring targets are sized to the canvas
      freeAge(); // #1805: reallocates lazily at the new size on the next requested step
      freeStats(); // #1807: the reduction chain is pair-sized too; reallocates lazily
      // Bridge-owned feedback targets resize via bridge.resize (caller-owned).
      L = bridge.layer(ACCUM_LAYER_ID, { div: RD });
      cur = L.t0;
    },

    dispose() {
      for (const t of [scratch.rs, scratch.em, scratch.gm]) deleteTarget(gl, t);
      scratch = null;
      freeEcho();
      freeAge();
      freeStats();
      for (const p of Object.values(progs)) gl.deleteProgram(p);
      for (const prog of Object.values(wetProgs)) gl.deleteProgram(prog);
      gl.deleteTexture(wetVelTex);
      gl.deleteTexture(wetMaskTex);
      gl.deleteTexture(scanDelayTex);
      gl.deleteTexture(pigDepTex);
      if (dripTex) gl.deleteTexture(dripTex);
      gl.deleteBuffer(vbo);
      // Bridge-owned feedback targets die with bridge.dispose().
    },
  };
}

/**
 * Additive export for the MLX harness intelligence work (backend hardening 6/6).
 * Maps accum pass name -> its fragment shader source, for static feature
 * extraction (app/src/gl/mlx/). Nothing above changed; this only exposes what
 * was already there.
 */
export const ACCUM_PASS_SOURCES = Object.freeze({
  fade: FADE_FS,
  feed: FEED_FS,
  echo: ECHO_FS,
  copy: COPY_FS,
  over: OVER_FS,
  age: AGE_FS,
  stats: STATS_FS,
  down: DOWN_FS,
  glow: GLOW_FS,
  resample: RESAMPLE_FS,
});
