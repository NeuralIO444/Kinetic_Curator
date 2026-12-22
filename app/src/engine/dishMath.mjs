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
// spatial op, whose declaration was genuinely ambiguous — was held out of the first build and
// ruled by Matt as ruling 4 (2026-12-09): FORCE, a pull toward centre, implemented below
// (mathVignetteFalloff / applyMathPull) with its magnitude grounded in the op's own field.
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
 * tone response (a force op — vignette, whose response is the pull below — or an unknown kind).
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
    if (!next) continue;
    const wet = fx.wet ?? 1; // an op that is fading in or out (gl/layerEase.mjs)
    out = wet < 1 ? out.map((v, i) => v + (next[i] - v) * wet) : next;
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

/** The kinds with a force response here — exactly the ops declared 'force' in MATH_OP_ACTIONS. */
const FORCE_KINDS = new Set(['vignette']);

/** Whether `kind` has a force response the marks can obey (a declared force op). */
export function hasMathForce(kind) {
  return FORCE_KINDS.has(kind);
}

/**
 * The vignette field at one point of the frame (u, v in 0..1 canvas UV, y-down as the shader's
 * v_cuv): the CPU mirror of MATH_VIGNETTE_FS's falloff — amount · smoothstep(0.6, 1.4, dist),
 * where dist is the length of the centred, roundness-shaped offset ((uv − 0.5) · 2, x squashed
 * by mix(1, 0.75, roundness)). This is the fraction of light the op removes at that point: 0
 * inside dist ≤ 0.6, the full amount from dist ≥ 1.4 out. Params read as the descriptor defines
 * them (the seam only ever passes sanitized chains, clamped to the catalog ranges with defaults
 * filled; a missing value falls back to the descriptor default, as the tone mirrors do).
 */
export function mathVignetteFalloff(params, u, v) {
  const p = params || {};
  const amount = Number.isFinite(Number(p.amount)) ? Number(p.amount) : 0.5;
  const roundness = Number.isFinite(Number(p.roundness)) ? Number(p.roundness) : 0.5;
  const dx = (u - 0.5) * 2 * (1 + (0.75 - 1) * roundness); // d.x *= mix(1.0, 0.75, u_roundness)
  const dy = (v - 0.5) * 2;
  return amount * smoothstep(0.6, 1.4, Math.hypot(dx, dy));
}

/**
 * The vignette pull (Matt's ruling 4 on #2474, 2026-12-09: vignette = FORCE — it pulls marks
 * toward centre), as a position pass over the placed SoA, in the applyRiftShear shape: marks
 * move in place and the returned undo puts the cached positions back, so the geometry cache
 * never sees the pull. `ops` is the seam's declared chain (gl/dishMath.mjs); only its force
 * ops act, in chain order, each evaluated at the position the previous one left.
 *
 * The magnitude law is the op's own maths, not a new constant: MATH_VIGNETTE_FS multiplies the
 * picture's light at a point by v = 1 − falloff(point). The pull multiplies the mark's
 * centre-distance by the same factor — at seam strength 1 a mark keeps exactly the fraction v
 * of its radial offset that the shader lets the light at its position keep; at strength s the
 * offset scales by 1 − s · falloff, the dial wet-blending the pull exactly as it wet-blends
 * the tone. Every number in the law (amount, the 0.75 roundness squash, the 0.6/1.4 edges) is
 * the op's own. Still-pinned marks are exempt, as from every position pass.
 *
 * Returns the undo, or null when nothing moved (no force op, strength 0, a degenerate frame,
 * or every mark inside the field's dead zone) — an inactive pull never touches the SoA.
 */
export function applyMathPull(soa, { ops, strength, W, H } = {}, stillMarks = null) {
  const s = clamp01(strength);
  if (!soa || !(s > 0) || !(W > 0) || !(H > 0)) return null;
  const forceOps = (ops || []).filter((fx) => fx && hasMathForce(fx.kind));
  if (!forceOps.length) return null;
  const n = soa.n | 0;
  const cx = W / 2;
  const cy = H / 2;
  const touched = new Uint8Array(n);
  const idx = [];
  const ox = [];
  const oy = [];
  for (const fx of forceOps) {
    for (let k = 0; k < n; k++) {
      if (stillMarks && stillMarks[k] === 1) continue;
      const x = soa.x[k];
      const y = soa.y[k];
      const f = s * (fx.wet ?? 1) * mathVignetteFalloff(fx.params, x / W, y / H);
      if (!(f > 0)) continue;
      if (!touched[k]) {
        touched[k] = 1;
        idx.push(k);
        ox.push(x);
        oy.push(y);
      }
      soa.x[k] = cx + (x - cx) * (1 - f);
      soa.y[k] = cy + (y - cy) * (1 - f);
    }
  }
  if (!idx.length) return null;
  return () => {
    for (let j = 0; j < idx.length; j++) {
      soa.x[idx[j]] = ox[j];
      soa.y[idx[j]] = oy[j];
    }
  };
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

// The force response's own registration (ruling 4): a single radial field evaluation per mark
// — no hex parsing, no colour transform — measured ≈0.15 ms @800 marks (median of 25 runs,
// 2026-12-09), an order cheaper than the tone chain on the same box.
registerCostTier('math/dish-force', {
  tier: 1,
  memoryBytes: 0,
  timeMs: 0.2,
  notes:
    '#2474 dishMath seam, the vignette pull: measured ≈0.15 ms @800 marks in the resolver (one hypot + smoothstep per mark, positions only). Tier 1 — sheds with the finishes alongside the tone response; the MATH fold itself never sheds (#192).',
});
