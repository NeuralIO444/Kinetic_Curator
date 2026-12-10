// dishMath.mjs — #2474 (one-dish remainder): the marks' response to the MATH layer above them.
//
// "PATTERN is the ground they rest on, FX is the weather they move through, MATH is the force and
// tone the marks answer to" (docs/design/dish-strata-sketch.md). Until this slice a MATH layer
// only folded as post-pass tone over the finished picture; nothing connected it to the marks
// below. This module is the marks' half, mirroring engine/weatherAir.mjs: pure colour maths in
// the CPU resolver (never filter OUTPUT — FX rasterization is outside the determinism contract),
// fresh arrays out, base arrays untouched, so the bind cache can never serve a stale re-tint.
//
// Matt's ruling 1 of 3 on #2474 (2026-12-09): a PER-OP SPLIT — each of the 12 ops declares its
// own action on the layers below (fx/mathFilters.js MATH_OP_ACTIONS, beside the op list).
// Declared here: the eleven pointwise ops as TONE — each one's maths below is the CPU mirror of
// its shader in gl/effects/mathShaders.mjs, applied to the mark's own colour and wet-blended by
// the seam strength (the layer's MATH dial, resolved by gl/dishMath.mjs). Vignette — the one
// spatial op, whose declaration is genuinely ambiguous — is pending Matt's ruling and has NO
// entry here: an undeclared op is skipped by the seam, never guessed at.
//
// Pure: no clock, no store, no DOM, no GL.
import { toHexColor } from './kernel/color/index.js';
import { hexToRgb255 } from './colorHex.mjs';
import { refLuma, refRgb2hsl, refHsl2rgb } from '../gl/effects/chunkReference.mjs';
import { registerCostTier } from './kernel/costRegistry.mjs';

const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fract = (v) => v - Math.floor(v);
const smoothstep = (e0, e1, v) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The kinds with a tone response here — exactly the ops declared 'tone' in MATH_OP_ACTIONS. */
const TONE_KINDS = new Set([
  'gain',
  'lift',
  'contrast',
  'saturate',
  'threshold',
  'quantize',
  'knee',
  'tempTint',
  'channelMix',
  'hueRotate',
  'levelsFixed',
]);

/** Whether `kind` has a tone response the marks can obey (a declared tone op). */
export function hasMathTone(kind) {
  return TONE_KINDS.has(kind);
}

/**
 * One op's tone maths on one colour (r, g, b in 0..1): the CPU mirror of the op's shader in
 * gl/effects/mathShaders.mjs, clamp for clamp. Returns [r, g, b], or null for a kind with no
 * tone response (an undeclared op — vignette pending Matt's ruling, or an unknown kind).
 * Intermediate values are NOT clamped between ops: a chain runs over floats and only the hex
 * formatter clamps, exactly as the fold's passes hand values along.
 */
export function mathToneOp(kind, params, r, g, b) {
  const p = params || {};
  switch (kind) {
    case 'gain': {
      const f = 2 ** (Number(p.exposure) || 0); // the shader's exp2()
      return [r * f, g * f, b * f];
    }
    case 'lift': {
      const o = Number(p.offset) || 0;
      return [clamp(r + o, 0, 1), clamp(g + o, 0, 1), clamp(b + o, 0, 1)];
    }
    case 'contrast': {
      const a = Number(p.amount) || 0;
      const curve = (c) => c + (clamp(c * c * (3 - 2 * c), 0, 1) - c) * a;
      return [curve(r), curve(g), curve(b)];
    }
    case 'saturate': {
      const s = Number.isFinite(Number(p.saturation)) ? Number(p.saturation) : 1;
      const l = refLuma(r, g, b);
      return [clamp(l + (r - l) * s, 0, 1), clamp(l + (g - l) * s, 0, 1), clamp(l + (b - l) * s, 0, 1)];
    }
    case 'threshold': {
      const level = Number.isFinite(Number(p.level)) ? Number(p.level) : 0.5;
      const w = Math.max(Number(p.softness) || 0, 1e-4);
      const t = smoothstep(level - w * 0.5, level + w * 0.5, refLuma(r, g, b));
      return [t, t, t];
    }
    case 'quantize': {
      const s = Number.isFinite(Number(p.steps)) ? Number(p.steps) : 8;
      const q = (c) => Math.floor(c * s + 0.5) / s;
      return [q(r), q(g), q(b)];
    }
    case 'knee': {
      const roll = (Number(p.rolloff) || 0) * 0.6;
      const bend = (c) => c - Math.max(c - 0.8, 0) * roll;
      return [bend(r), bend(g), bend(b)];
    }
    case 'tempTint': {
      const temp = Number(p.temperature) || 0;
      const tint = Number(p.tint) || 0;
      return [
        clamp(r * (1 + temp * 0.25), 0, 1),
        clamp(g * (1 + tint * 0.15), 0, 1),
        clamp(b * (1 - temp * 0.25), 0, 1),
      ];
    }
    case 'channelMix': {
      const rr = Number.isFinite(Number(p.r_to_r)) ? Number(p.r_to_r) : 1;
      const rg = Number(p.r_to_g) || 0;
      const rb = Number(p.r_to_b) || 0;
      return [clamp(r * rr, 0, 1), clamp(g + (r - g) * rg, 0, 1), clamp(b + (r - b) * rb, 0, 1)];
    }
    case 'hueRotate': {
      const deg = Number(p.degrees) || 0;
      const [h, s, l] = refRgb2hsl(r, g, b);
      const out = refHsl2rgb(fract(h + deg / 360), s, l);
      return [clamp(out[0], 0, 1), clamp(out[1], 0, 1), clamp(out[2], 0, 1)];
    }
    case 'levelsFixed': {
      const black = Number(p.black) || 0;
      const white = Number.isFinite(Number(p.white)) ? Number(p.white) : 1;
      const span = Math.max(white - black, 1e-4);
      const fix = (c) => clamp((c - black) / span, 0, 1);
      return [fix(r), fix(g), fix(b)];
    }
    default:
      return null;
  }
}

/** A chain of tone ops (chain order, as the fold applies them) on one colour: [r, g, b] floats. */
export function mathToneChain(ops, r, g, b) {
  let out = [r, g, b];
  for (const fx of ops || []) {
    const next = mathToneOp(fx && fx.kind, fx && fx.params, out[0], out[1], out[2]);
    if (next) out = next;
  }
  return out;
}

/**
 * Retint placed colours by the MATH chain above them.
 *
 * `ops` is the layer's declared tone chain (gl/dishMath.mjs resolves it; undeclared ops never
 * reach here, and any that slip through are skipped by mathToneOp). `strength` (0..1) is the
 * layer's MATH dial — the wet of the marks' obedience: at 1 a mark's colour is the chain's
 * output, at 0 (or with no tone ops) the input arrays return UNTOUCHED — the same references —
 * so an inactive seam is provably today's output, not a re-encode. Otherwise fresh arrays come
 * back; the inputs are never mutated (the bind cache keeps the base colours).
 */
export function applyMathTone({ colors, accents, ops, strength }) {
  const s = clamp01(strength);
  if (!(s > 0) || !ops || !ops.length) return { colors, accents };
  const toneOps = ops.filter((fx) => fx && hasMathTone(fx.kind));
  if (!toneOps.length) return { colors, accents };
  const mapAll = (arr) =>
    arr.map((c) => {
      const [r255, g255, b255] = hexToRgb255(c);
      const r = r255 / 255;
      const g = g255 / 255;
      const b = b255 / 255;
      let [tr, tg, tb] = mathToneChain(toneOps, r, g, b);
      if (s < 1) {
        tr = r + (tr - r) * s;
        tg = g + (tg - g) * s;
        tb = b + (tb - b) * s;
      }
      return toHexColor(tr * 255, tg * 255, tb * 255);
    });
  return { colors: mapAll(colors), accents: mapAll(accents) };
}

// The response's declared cost (the governor thesis: no module runs undeclared). Tier 1 —
// sheds with the FX finishes, first on the ladder; the MATH look itself never sheds (#192).
// timeMs is MEASURED on this module (800 marks × 2 arrays, median of 25 runs, 2026-12-09):
// hueRotate alone ≈1.29 ms, gain+contrast ≈1.06 ms on the same box where the weather fade
// measures ≈0.68 ms against its registered 0.6 — the math response is the dearer of the two
// colour responses because each op is a full colour transform, not a single mix.
registerCostTier('math/dish-tone', {
  tier: 1,
  memoryBytes: 0,
  timeMs: 1.3,
  notes:
    '#2474 dishMath seam: measured ≈1.3 ms @800 marks in the resolver (hex parse + the chain\u2019s pure-ALU colour transforms, both arrays; hueRotate the dearest op). Tier 1 — the marks\u2019 math response sheds with the finishes; the MATH fold itself never sheds (#192).',
});
