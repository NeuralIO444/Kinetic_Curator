/**
 * sweepEffects.mjs — per-effect sweep tables for the uniform-sweep property
 * tests (backend hardening 1/6). Browser-safe (no Node imports).
 *
 * Every shader effect routed through the checked builders gets a sweep:
 * the 5 template FX shaders (fxShaders.mjs), the 5 builtin FX modes
 * (EFFECT_FS via builtinEffects.mjs), and the 9 ACCUM passes (accum.mjs).
 * The renderer programs (quad/composite/copy) are not effects — they have
 * no sweepable parameters — so they are covered by the compile+audit gate
 * only. The exception is the final resolve pass (#740): it carries FXAA
 * behind u_fxaa, so it is swept twice — off (`renderer/resolve`) and on
 * (`renderer/resolve-fxaa`) — and the harness measures the difference.
 *
 * Case kinds:
 * - 'contract': values the effect's knobs can actually take (descriptor /
 *   catalog min..max, defaults, zero, boundaries). Asserts: (1) no
 *   NaN/Infinity in the output, (2) output in [0,1] unless the pass is
 *   HDR by design (echo/add — additive light on 16F buffers), (3) when
 *   tagged noop/near, the zero-param output matches the input.
 * - 'hostile': negative / below-min / extreme values, uploaded RAW
 *   (bypassing sanitizeParams) to probe the shader itself. Asserts finite
 *   output only — out-of-range here is logged, not failed. Rationale: the
 *   shader owns "never non-finite"; the sanitizers own "hostile values
 *   never arrive" (sanitization audit, hardening item 7). A HOSTILE-NaN
 *   finding is printed loudly and counted, but does not fail the build:
 *   the value is outside every knob's contract.
 *
 * Where the zero-no-op lives, per effect (the house pattern is "off means
 * off, provably" — flow=0 skips exactly, silence is a no-op):
 * - shader identity: displace/scale=0, tear/amount=0, scanlines/amount=0,
 *   grain/amount=0, glow/amount=0, feed/flow=0, fade/(keep=1,tz=1,ts=0,prism=0),
 *   echo/ntaps=0, copy — byte-exact (noop: true).
 *   (#308: the instrument has no gaussian blur — the builtin blur and the
 *   accum blur/add sweep entries were deleted with the blur passes. The
 *   glow pass has a sweep entry (accum/glow: mip-chain bloom + stipple +
 *   chromatic offset, measured for the cost-tier gate) and is also covered
 *   by the GPU-vs-mirror parity checks in accum.selfcheck.mjs.)
 * - N/A (always-on, binary): solarize, edge, invert — off means dropped
 *   from the chain, so there is no zero-param identity to prove.
 * - N/A (data, not light): age (#1805) — off means the buffer is never
 *   allocated; there is no identity output to prove.
 * - rgbSplit at dx=0 is NOT a no-op (the screen-alpha recombine
 *   1-(1-a)^3 changes fractional alphas — matches the SVG reference, so
 *   this is as-designed, not a bug); off means dropped from the chain.
 *
 * Uniform values replicate the production upload sites exactly:
 * - template FX: uploadUniformsFor (the production function, sanitizer
 *   included) for contract cases; raw direct upload for hostile cases.
 * - builtins: the u_p packers from registerBuiltinEffects
 *   (builtinEffects.mjs) — invert [0,0,0,0], rgbSplit [dx/1000,0,0,0],
 *   grain [amount,0,0,0], posterize [levels,0,0,0]; u_clipOn=0
 *   (#1079: grain is procedural — no aux texture).
 * - ACCUM: the setup callbacks in createAccum (accum.mjs).
 */

import { FULL_VS, EFFECT_FS } from '../shaders.mjs';
import { RESOLVE_FS } from '../resolveFs.mjs';
import { TEMPLATE_VS, uniformDecls, uploadUniformsFor } from '../effects/template.mjs';
import { injectCommon } from '../effects/chunks.mjs';
import { buildProgramChecked, auditProgramChecked } from './diagnostics.mjs';
import { UNIFORMS as BUILTIN_UNIFORMS } from '../bridge/builtinEffects.mjs';
import { ACCUM_PROGRAMS } from '../accum.mjs';
import { SCANO_PROGRAMS, scanoDelayRamp, scanoBlendRamp } from '../scanography.mjs';
import { CONTACT_SHADOW_PROGRAMS, SHADOW_LIFT, SHADOW_MAX_OFFSET, SHADOW_SOFT } from '../contactShadow.mjs';
import { FX_SHADER_EFFECTS } from '../effects/fxShaders.mjs';
import { gradientStopParams } from '../../fx/gradientMap.mjs'; // #2443 — hostile cases feed raw values, so they must carry the stops explicitly
import { MATH_SHADER_EFFECTS } from '../effects/mathShaders.mjs';
import { createSweepLab, runEffectSweep, locMap } from './sweep.mjs';

/* ------------------------------------------------------------------ */
/* shared test textures                                                */
/* ------------------------------------------------------------------ */

function solidTexture(gl, w, h, r, g, b, a) {
  const bytes = new Uint8Array(w * h * 4);
  for (let k = 0; k < bytes.length; k += 4) {
    bytes[k] = r;
    bytes[k + 1] = g;
    bytes[k + 2] = b;
    bytes[k + 3] = a;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/**
 * Mipmapped warm aux texture (#308): stand-in for the ACCUM glow target —
 * RGBA8 with a full mip chain (LINEAR_MIPMAP_LINEAR), the format GLOW_FS
 * samples with textureLod. Solid warm gray so every mip level is finite
 * and the sweep's byte-exact no-op case (amount=0) holds.
 */
function glowTexture(gl, size) {
  const bytes = new Uint8Array(size * size * 4);
  for (let k = 0; k < bytes.length; k += 4) {
    bytes[k] = 200;
    bytes[k + 1] = 160;
    bytes[k + 2] = 120;
    bytes[k + 3] = 255;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/* ------------------------------------------------------------------ */
/* builders                                                            */
/* ------------------------------------------------------------------ */

function buildChecked(gl, { vs, fs, name, vsFile, fsFile, decls }) {
  const program = buildProgramChecked(gl, vs, fs, { name, vsFile, fsFile });
  auditProgramChecked(gl, program, Object.keys(decls), { name, file: fsFile });
  return { program, locs: locMap(gl, program, Object.keys(decls)) };
}

/** Raw (unsanitized) template values — hostile cases bypass sanitizeParams. */
function rawTemplateValues(descriptor, params, inputTex, w, h) {
  const out = { u_tex: inputTex, u_res: [w, h] };
  if (descriptor.animated) out.u_time = 0;
  for (const [pname, p] of Object.entries(descriptor.params)) {
    let v = params[pname];
    if (p.type === 'bool') v = v ? 1 : 0;
    out[`u_${pname}`] = v;
  }
  return out;
}

/** One template-FX sweep entry (displace/tear/scanlines/solarize/edge). */
function templateEffectDef(kind) {
  const found = FX_SHADER_EFFECTS.find(([k]) => k === kind);
  if (!found) throw new Error(`[sweep] unknown template effect "${kind}"`);
  const def = found[1];
  const descriptor = def.descriptor;
  const decls = uniformDecls(descriptor);
  return {
    id: `fx/${kind}`,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: TEMPLATE_VS,
        fs: injectCommon(def.fs),
        name: `sweep-fx/${kind}`,
        vsFile: 'template.mjs:TEMPLATE_VS',
        fsFile: def.file,
        decls,
      });
      return {
        program,
        locs,
        apply: (glA, locsA, c, lab, targets) => {
          const values =
            c.kind === 'hostile'
              ? rawTemplateValues(descriptor, c.params, lab.input.tex, lab.w, lab.h)
              : uploadUniformsFor(descriptor, {
                  readTex: lab.input.tex,
                  width: lab.w,
                  height: lab.h,
                  time: 0,
                  params: c.params,
                });
          lab.render(program, targets.out, locsA, decls, values);
        },
        dispose: () => gl.deleteProgram(program),
      };
    },
  };
}

/** One template-MATH sweep entry (#1010). Mirrors templateEffectDef: the
 *  same template contract, the same sweep semantics, id math/<kind>. */
function mathEffectDef(kind) {
  const found = MATH_SHADER_EFFECTS.find(([k]) => k === kind);
  if (!found) throw new Error(`[sweep] unknown math effect "${kind}"`);
  const def = found[1];
  const descriptor = def.descriptor;
  const decls = uniformDecls(descriptor);
  return {
    id: `math/${kind}`,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: TEMPLATE_VS,
        fs: injectCommon(def.fs),
        name: `sweep-math/${kind}`,
        vsFile: 'template.mjs:TEMPLATE_VS',
        fsFile: def.file,
        decls,
      });
      return {
        program,
        locs,
        apply: (glA, locsA, c, lab, targets) => {
          const values =
            c.kind === 'hostile'
              ? rawTemplateValues(descriptor, c.params, lab.input.tex, lab.w, lab.h)
              : uploadUniformsFor(descriptor, {
                  readTex: lab.input.tex,
                  width: lab.w,
                  height: lab.h,
                  time: 0,
                  params: c.params,
                });
          lab.render(program, targets.out, locsA, decls, values);
        },
        dispose: () => gl.deleteProgram(program),
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* builtin FX (EFFECT_FS modes)                                        */
/* ------------------------------------------------------------------ */

const S = (unit) => ({ kind: 'sampler', unit });

/**
 * One builtin-FX sweep entry. `mode` is the EFFECT_FS u_effect id;
 * `pack(c, lab)` returns u_p exactly as registerBuiltinEffects packs it.
 */
function builtinEffectDef(id, mode, pack) {
  const decls = BUILTIN_UNIFORMS;
  return {
    id: `builtin/${id}`,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: FULL_VS,
        fs: EFFECT_FS,
        name: `sweep-builtin/${id}`,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: 'shaders.mjs:EFFECT_FS',
        decls,
      });
      const upload = (glA, locsA, c, lab, target) => {
        lab.render(program, target, locsA, decls, {
          u_src: lab.input.tex,
          u_effect: mode,
          u_p: pack(c, lab),
          u_texel: [1 / target.w, 1 / target.h],
          u_clip: [0, 0, 0, 0],
          u_clipOn: 0,
        });
      };
      return {
        program,
        locs,
        apply: (glA, locsA, c, lab, targets) => upload(glA, locsA, c, lab, targets.out),
        dispose: () => {
          gl.deleteProgram(program);
        },
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* final resolve pass (#740: exposure -> ACES -> [FXAA] -> dither)      */
/* ------------------------------------------------------------------ */

const F = { kind: 'float' };
const RESOLVE_DECLS = {
  u_src: S(0),
  u_aces: F,
  u_film: F, // #2794 — sweep runs the FILM-off resolve, as production defaults
  u_stbn: S(1), // #2795 — the mask sampler; the sweep runs mode 0 (Bayer), so it is never sampled
  u_stbnMode: F, // #2795 — sweep runs the Bayer resolve, as production defaults
  u_stbnFrame: F,
  u_exposure: F,
  u_dither: F,
  u_fxaa: F,
  u_weave: { kind: 'vec2' },
  u_fake: { kind: 'vec4' },
  u_light: { kind: 'vec2' },
  u_shape: F,
  u_present: F,
};

/** Uniform values match resolveBind.mjs's production defaults (aces 1, dither 1/255). */
function resolveDef(id, fxaa) {
  return {
    id,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: FULL_VS,
        fs: RESOLVE_FS,
        name: `sweep-${id}`,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: 'resolveFs.mjs:RESOLVE_FS',
        decls: RESOLVE_DECLS,
      });
      return {
        program,
        locs,
        apply: (glA, locsA, c, lab, targets) => {
          lab.render(program, targets.out, locsA, RESOLVE_DECLS, {
            u_src: lab.input.tex,
            u_aces: 1,
            u_film: 0,
            u_stbn: lab.input.tex, // #2795 — a stand-in texture; mode 0 never samples it
            u_stbnMode: 0,
            u_stbnFrame: 0,
            u_exposure: c.params.exposure ?? 1,
            u_dither: 1 / 255,
            u_fxaa: fxaa,
            u_weave: c.params.weave ?? [0, 0],
            u_fake: [0, 0, 0, 0],
            u_light: [0.4, 0.7],
            u_shape: 0,
            u_present: 0, // the sweep reads back, it never presents to the visible canvas
          });
        },
        dispose: () => gl.deleteProgram(program),
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* #1183 contact shadow: silhouette -> blur x -> blur y -> lay down     */
/* ------------------------------------------------------------------ */

const SHADOW_DECLS = {
  silhouette: {
    u_src: S(0),
    u_mask: S(1),
    u_maskOn: F,
    u_maskMode: { kind: 'int' },
    u_maskInvert: F,
    u_scene: { kind: 'vec2' },
    u_sun: { kind: 'vec4' },
    u_throw: { kind: 'vec3' },
    u_film: F, // #2794
  },
  blur: { u_src: S(0), u_step: { kind: 'vec2' } },
  lay: { u_shadow: S(0), u_dst: S(1), u_color: { kind: 'vec3' }, u_strength: F },
};

/**
 * All four passes of one shadowed layer, run in production order (the lab is full size, so the three half-size
 * passes are measured at full size: the number errs expensive). The lab input stands in for both the layer's marks
 * (its alpha) and the composite below. Final image in targets.out.
 */
function contactShadowDef() {
  return {
    id: 'gl/contact-shadow',
    build(gl) {
      const built = {};
      for (const def of CONTACT_SHADOW_PROGRAMS) {
        built[def.key] = buildChecked(gl, {
          vs: FULL_VS,
          fs: def.fs,
          name: `sweep-${def.name}`,
          vsFile: 'shaders.mjs:FULL_VS',
          fsFile: def.fsFile,
          decls: SHADOW_DECLS[def.key],
        });
      }
      return {
        program: built.lay.program,
        locs: built.lay.locs,
        apply: (glA, _locs, c, lab, targets) => {
          const sun = c.params.sun ? [-200, 350, 120, 1] : [0, 0, 1, 0];
          lab.render(built.silhouette.program, targets.tmp, built.silhouette.locs, SHADOW_DECLS.silhouette, {
            u_src: lab.input.tex,
            u_mask: lab.input.tex,
            u_maskOn: c.params.matte ? 1 : 0,
            u_maskMode: 0,
            u_maskInvert: 0,
            u_scene: [1000, 700],
            u_sun: sun,
            u_throw: [SHADOW_LIFT, SHADOW_MAX_OFFSET, 0],
            u_film: 0,
          });
          lab.render(built.blur.program, targets.out, built.blur.locs, SHADOW_DECLS.blur, {
            u_src: targets.tmp.tex,
            u_step: [SHADOW_SOFT / 1000 / 2, 0],
          });
          lab.render(built.blur.program, targets.tmp, built.blur.locs, SHADOW_DECLS.blur, {
            u_src: targets.out.tex,
            u_step: [0, SHADOW_SOFT / 700 / 2],
          });
          lab.render(built.lay.program, targets.out, built.lay.locs, SHADOW_DECLS.lay, {
            u_shadow: targets.tmp.tex,
            u_dst: lab.input.tex,
            u_color: [0.1, 0.16, 0.29],
            u_strength: c.params.strength,
          });
        },
        dispose: () => {
          for (const b of Object.values(built)) gl.deleteProgram(b.program);
        },
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* ACCUM passes                                                        */
/* ------------------------------------------------------------------ */

/** One ACCUM-pass sweep entry. `decls`/`values(c, lab, aux)` mirror createAccum's setup callbacks. */
function accumDef(name, decls, values, { hdr = false, multi = null } = {}) {
  const accDef = ACCUM_PROGRAMS[name];
  return {
    id: `accum/${name}`,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: FULL_VS,
        fs: accDef.fs,
        name: `sweep-accum/${name}`,
        vsFile: 'accum.mjs:FULL_VS',
        fsFile: accDef.file,
        decls,
      });
      const aux = {
        gray: solidTexture(gl, 32, 32, 128, 128, 128, 255),
        clear: solidTexture(gl, 32, 32, 0, 0, 0, 0),
        // (#308) mipmapped stand-in for the ACCUM glow target, for the glow
        // sweep entry's u_glow sampler.
        glow: glowTexture(gl, 64),
      };
      const single = (glA, locsA, c, lab, targets) => {
        lab.render(program, targets.out, locsA, decls, values(c, lab, aux));
      };
      return {
        program,
        locs,
        apply: multi
          ? (glA, locsA, c, lab, targets) => multi(glA, locsA, c, lab, targets, program, decls, values, aux)
          : single,
        dispose: () => {
          gl.deleteProgram(program);
          for (const t of Object.values(aux)) gl.deleteTexture(t);
        },
      };
    },
    hdr,
  };
}

/* ------------------------------------------------------------------ */
/* SCANO passes (#2252)                                                */
/* ------------------------------------------------------------------ */

/**
 * The scanography chain's aux textures, production-shaped: an RGBA8
 * LINEAR atlas stand-in (a 2×6 grid of 16×16 cells, one flat tone —
 * the composite's cost is its tap count, not the content) and the
 * REAL delay LUT for the SLIT SCAN recipe (length 12, smear 1,
 * displace 0.35), built by the module's own ramp derivations.
 */
function scanoAuxTextures(gl) {
  const ring = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, ring);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const cellBytes = new Uint8Array(32 * 96 * 4);
  for (let k = 0; k < cellBytes.length; k += 4) {
    cellBytes[k] = 128;
    cellBytes[k + 1] = 96;
    cellBytes[k + 2] = 160;
    cellBytes[k + 3] = 255;
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 32, 96, 0, gl.RGBA, gl.UNSIGNED_BYTE, cellBytes);
  const delay = scanoDelayRamp({ length: 12, smear: 1, displace: 0.35 });
  const blend = scanoBlendRamp({ length: 12, smear: 1, displace: 0.35 });
  const lutBytes = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    lutBytes[i * 4] = delay[i];
    lutBytes[i * 4 + 1] = blend[i];
    lutBytes[i * 4 + 3] = 255;
  }
  const lut = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, lut);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutBytes);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { ring, lut };
}

/** One SCANO-pass sweep entry. `decls`/`values(c, lab, aux)` mirror createScanography's setup callbacks. */
function scanoDef(name, decls, values) {
  const def = SCANO_PROGRAMS[name];
  return {
    id: `scano/${name}`,
    build(gl) {
      const { program, locs } = buildChecked(gl, {
        vs: FULL_VS,
        fs: def.fs,
        name: `sweep-scano/${name}`,
        vsFile: 'scanography.mjs:FULL_VS',
        fsFile: def.file,
        decls,
      });
      const aux = scanoAuxTextures(gl);
      return {
        program,
        locs,
        apply: (glA, locsA, c, lab, targets) => {
          lab.render(program, targets.out, locsA, decls, values(c, lab, aux));
        },
        dispose: () => {
          gl.deleteProgram(program);
          for (const t of Object.values(aux)) gl.deleteTexture(t);
        },
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* the sweep table                                                     */
/* ------------------------------------------------------------------ */

const C = (name, params, extra = {}) => ({ name, kind: 'contract', params, ...extra });
const H = (name, params, extra = {}) => ({ name, kind: 'hostile', params, ...extra });

export const SWEEP_EFFECTS = [
  // ---- template FX ----
  {
    ...templateEffectDef('displace'),
    cases: [
      C('defaults', { scale: 24, seed: 7 }),
      C('zero → no-op', { scale: 0, seed: 7 }, { noop: true }),
      C('max', { scale: 120, seed: 99 }, { costly: true }),
      C('min scale, min seed', { scale: 1, seed: 0 }),
      H('hostile negative scale', { scale: -10, seed: 7 }),
      // #590 — domain warp.
      C('warp mid', { scale: 24, seed: 7, warp: 30 }),
      C('warp max', { scale: 24, seed: 7, warp: 60 }, { costly: true }),
      H('hostile negative warp', { scale: 24, seed: 7, warp: -20 }),
    ],
  },
  {
    ...templateEffectDef('slice'), // #2466
    cases: [
      C('defaults at rest → no-op', { slices: 12, range: 60 }, { noop: true }),
      C('horizontal at peak', { slices: 12, range: 60, level: 1, phase: 0.25 }),
      C('vertical at peak', { slices: 12, range: 60, axis: 1, level: 1, phase: 0.25 }),
      C(
        'grid reorder max',
        { slices: 48, range: 200, axis: 2, reorder: true, level: 1, phase: 0.6, hit: 3 },
        { costly: true },
      ),
      H('hostile zero slices', { slices: 0, range: 60, level: 1 }),
    ],
  },
  {
    ...templateEffectDef('tear'),
    cases: [
      C('defaults', { bands: 18, amount: 12 }),
      C('zero → no-op', { bands: 18, amount: 0 }, { noop: true }),
      C('max', { bands: 60, amount: 40 }, { costly: true }),
      C('min', { bands: 2, amount: 1 }),
      H('hostile negative bands', { bands: -4, amount: 12 }),
      H('hostile negative amount', { bands: 18, amount: -5 }),
    ],
  },
  {
    ...templateEffectDef('scanlines'),
    cases: [
      C('defaults', { density: 0.35, amount: 0.5 }),
      C('zero → no-op', { density: 0.35, amount: 0 }, { noop: true }),
      C('max', { density: 1, amount: 1 }, { costly: true }),
      C('min', { density: 0.05, amount: 0.05 }),
      H('hostile negative density', { density: -1, amount: 0.5 }),
      H('hostile over-max amount', { density: 0.35, amount: 2 }),
    ],
  },
  {
    ...templateEffectDef('solarize'),
    cases: [
      // No params: always-on transform. Off means dropped from the chain,
      // so there is no zero-param identity to prove.
      C('always-on', {}, { costly: true }),
    ],
  },
  {
    ...templateEffectDef('sharpen'),
    cases: [
      // #1022 — amount 0 must return the source byte-for-byte.
      C('identity → no-op', { amount: 0, radius: 1 }, { noop: true }),
      C('default', { amount: 0.6, radius: 1 }),
      C('strong', { amount: 1.5, radius: 2 }),
      C('max', { amount: 2, radius: 3 }, { costly: true }),
      C('min radius', { amount: 1, radius: 0.5 }),
      H('hostile negative amount', { amount: -3, radius: 1 }),
      H('hostile huge radius', { amount: 1, radius: 1e6 }),
      H('hostile zero radius', { amount: 1, radius: 0 }),
    ],
  },
  {
    ...templateEffectDef('haze'),
    cases: [
      // #1022 — amount 0 must return the source byte-for-byte.
      C('identity → no-op', { amount: 0, lift: 0.5 }, { noop: true }),
      C('default', { amount: 0.35, lift: 0.5 }),
      C('smoke', { amount: 0.8, lift: 0 }),
      C('fog', { amount: 0.8, lift: 1 }, { costly: true }),
      C('max', { amount: 1, lift: 1 }),
      H('hostile negative amount', { amount: -4, lift: 0.5 }),
      H('hostile over-max lift', { amount: 0.5, lift: 9 }),
    ],
  },
  {
    ...templateEffectDef('halo'),
    cases: [
      // #704 — identity at defaults: amount 0 AND vignette 0 must return the
      // source byte-for-byte, so adding a halo layer costs nothing until used.
      C('identity → no-op', { amount: 0, radius: 18, threshold: 0.45, vignette: 0 }, { noop: true }),
      C('soft wide bloom', { amount: 0.6, radius: 24, threshold: 0.45, vignette: 0 }),
      C('vignette only', { amount: 0, radius: 18, threshold: 0.45, vignette: 0.6 }),
      C('both', { amount: 0.8, radius: 40, threshold: 0.35, vignette: 0.5 }),
      C('max', { amount: 1.5, radius: 64, threshold: 0, vignette: 1 }, { costly: true }),
      C('tight radius', { amount: 0.5, radius: 1, threshold: 0.9, vignette: 0 }),
      H('hostile negative amount', { amount: -2, radius: 18, threshold: 0.45, vignette: 0 }),
      H('hostile huge radius', { amount: 0.5, radius: 1e6, threshold: 0.45, vignette: 0 }),
      H('hostile negative threshold', { amount: 0.5, radius: 18, threshold: -5, vignette: 2 }),
    ],
  },
  {
    ...templateEffectDef('grade'),
    cases: [
      // #591 — defaults are IDENTITY: hue 0, chroma 1, lift 1 must return the
      // source unchanged, which is what `noop` asserts byte-for-byte.
      C('identity → no-op', { hue: 0, chroma: 1, lift: 1 }, { noop: true }),
      C('hue walk', { hue: 120, chroma: 1, lift: 1 }),
      C('hue back', { hue: -180, chroma: 1, lift: 1 }),
      C('desaturate', { hue: 0, chroma: 0, lift: 1 }),
      C('max', { hue: 180, chroma: 2, lift: 1.5 }, { costly: true }),
      C('crush lift', { hue: 0, chroma: 1, lift: 0.5 }),
      H('hostile negative chroma', { hue: 0, chroma: -3, lift: 1 }),
      H('hostile huge hue', { hue: 1e6, chroma: 1, lift: 1 }),
      H('hostile zero lift', { hue: 0, chroma: 1, lift: 0 }),
    ],
  },
  {
    ...templateEffectDef('gradientMap'),
    cases: [
      // #2443 — strength 0 must return the source byte-for-byte; the stops
      // ride at their descriptor defaults (the default gradient) — the
      // sweep measures the map's shape, not any one Look's recipe.
      C('identity → no-op', { strength: 0 }, { noop: true }),
      C('default', { strength: 0.6 }),
      C('max', { strength: 1 }, { costly: true }),
      // Hostile cases bypass the sanitizer (raw values by design), so the
      // five stop colours ride explicitly — the shader reads them raw.
      H('hostile negative strength', { strength: -2, ...gradientStopParams(null) }),
      H('hostile huge strength', { strength: 1e6, ...gradientStopParams(null) }),
    ],
  },
  {
    ...templateEffectDef('edge'),
    cases: [
      // No params: always-on transform (see solarize note).
      C('always-on', {}, { costly: true }),
    ],
  },

  // ---- template MATH (#1010: pure-ALU tone ops) ----
  // Identity-at-defaults ops prove the noop case byte-for-byte, so a math
  // track at defaults costs nothing until a knob moves.
  {
    ...mathEffectDef('gain'),
    cases: [
      C('identity → no-op', { exposure: 0 }, { noop: true }),
      // HDR op: the fold is RGBA16F, so +exposure legitimately pushes past 1
      // (that's what KNEE's shoulder is for downstream).
      C('max', { exposure: 3 }, { costly: true, hdr: true }),
      C('min', { exposure: -3 }),
      H('hostile huge exposure', { exposure: 40 }),
    ],
  },
  {
    ...mathEffectDef('lift'),
    cases: [
      C('identity → no-op', { offset: 0 }, { noop: true }),
      C('max', { offset: 1 }, { costly: true }),
      C('min', { offset: -1 }),
      H('hostile huge offset', { offset: 5 }),
    ],
  },
  {
    ...mathEffectDef('contrast'),
    cases: [
      C('identity → no-op', { amount: 0 }, { noop: true }),
      C('max', { amount: 1 }, { costly: true }),
      C('mid', { amount: 0.5 }),
      H('hostile over-max amount', { amount: 3 }),
    ],
  },
  {
    ...mathEffectDef('saturate'),
    cases: [
      C('identity → no-op', { saturation: 1 }, { noop: true }),
      C('max', { saturation: 2 }, { costly: true }),
      C('grey', { saturation: 0 }),
      H('hostile over-max saturation', { saturation: 8 }),
    ],
  },
  {
    ...mathEffectDef('threshold'),
    cases: [
      // No identity: always-on transform (see solarize note).
      C('hard cut', { level: 0.5, softness: 0 }),
      C('soft edge', { level: 0.5, softness: 0.4 }, { costly: true }),
      C('low level', { level: 0.1, softness: 0 }),
      H('hostile level above range', { level: 2, softness: 0 }),
    ],
  },
  {
    ...mathEffectDef('quantize'),
    cases: [
      // No identity: always-on transform (see solarize note).
      C('hard posterize', { steps: 2 }, { costly: true }),
      C('gentle', { steps: 8 }),
      C('fine', { steps: 16 }),
      H('hostile zero steps', { steps: 0 }),
    ],
  },
  {
    ...mathEffectDef('knee'),
    cases: [
      C('identity → no-op', { rolloff: 0 }, { noop: true }),
      C('max', { rolloff: 1 }, { costly: true }),
      C('mid', { rolloff: 0.5 }),
    ],
  },
  {
    ...mathEffectDef('tempTint'),
    cases: [
      C('identity → no-op', { temperature: 0, tint: 0 }, { noop: true }),
      C('warm', { temperature: 1, tint: 0 }),
      C('cool green', { temperature: -1, tint: 1 }, { costly: true }),
      H('hostile huge temperature', { temperature: 10, tint: 0 }),
    ],
  },
  {
    ...mathEffectDef('vignette'),
    cases: [
      C('identity → no-op', { amount: 0, roundness: 0.5 }, { noop: true }),
      C('max', { amount: 1, roundness: 0 }, { costly: true }),
      C('round', { amount: 0.7, roundness: 1 }),
    ],
  },
  {
    ...mathEffectDef('channelMix'),
    cases: [
      C('identity → no-op', { r_to_r: 1, r_to_g: 0, r_to_b: 0 }, { noop: true }),
      C('full red crossfade', { r_to_r: 1, r_to_g: 1, r_to_b: 1 }, { costly: true }),
      C('no red', { r_to_r: 0, r_to_g: 0, r_to_b: 0 }),
    ],
  },
  {
    ...mathEffectDef('hueRotate'),
    cases: [
      // No noop case: the rgb2hsl→hsl2rgb round trip is not byte-exact at
      // 0° (float rounding), so a byte-for-byte identity cannot hold.
      C('full turn', { degrees: 180 }, { costly: true }),
      C('quarter turn', { degrees: 90 }),
      H('hostile over-range degrees', { degrees: 720 }),
    ],
  },
  {
    ...mathEffectDef('levelsFixed'),
    cases: [
      C('identity → no-op', { black: 0, white: 1 }, { noop: true }),
      C('contrast stretch', { black: 0.2, white: 0.8 }, { costly: true }),
      C('lift blacks', { black: 0, white: 0.5 }),
    ],
  },

  // ---- builtin FX ----
  {
    ...builtinEffectDef('invert', 0, () => [0, 0, 0, 0]),
    cases: [
      // No strength param: always-on (see solarize note).
      C('on', {}, { costly: true }),
    ],
  },
  {
    ...builtinEffectDef('rgbSplit', 1, (c) => [(c.params.dx || 0) / 1000, 0, 0, 0]),
    cases: [
      C('defaults', { dx: 3 }),
      // dx=0 is NOT a no-op: the screen-alpha recombine 1-(1-a)^3 changes
      // fractional alphas. Matches the SVG reference (as-designed); off
      // means dropped from the chain.
      C('zero (not a no-op by design)', { dx: 0 }),
      C('max', { dx: 24 }, { costly: true }),
      C('mid', { dx: 12 }),
      H('hostile negative dx', { dx: -8 }),
    ],
  },
  {
    ...builtinEffectDef('grain', 2, (c) => [c.params.amount ?? 0.4, 0, 0, 0]),
    cases: [
      C('defaults', { amount: 0.4 }),
      C('zero → no-op', { amount: 0 }, { noop: true }),
      C('max', { amount: 1 }, { costly: true }),
      C('high', { amount: 0.7 }),
      H('hostile negative amount', { amount: -0.5 }),
    ],
  },
  // ---- final resolve pass, FXAA off / on (#740) ----
  // Not noop: ACES + dither always run, so there is no identity case to prove.
  {
    ...resolveDef('renderer/resolve', 0),
    cases: [
      C('defaults', { exposure: 1 }, { costly: true }),
      C('exposure 4', { exposure: 4 }),
      C('gate weave max', { exposure: 1, weave: [0.6, -0.6] }),
      H('hostile negative exposure', { exposure: -2 }),
    ],
  },
  // ---- #1183 contact shadow (all four passes of one shadowed layer) ----
  {
    ...contactShadowDef(),
    cases: [
      // strength 0 lays nothing: the composite below comes back byte-for-byte
      C('zero → no-op', { strength: 0 }, { noop: true }),
      C('no sun', { strength: 0.8 }),
      C('sun', { strength: 0.8, sun: true }),
      C('sun + matte, max', { strength: 0.8, sun: true, matte: true }, { costly: true }),
      H('hostile over-max strength', { strength: 5 }),
      H('hostile negative strength', { strength: -3 }),
    ],
  },
  {
    ...resolveDef('renderer/resolve-fxaa', 1),
    cases: [
      C('defaults', { exposure: 1 }, { costly: true }),
      C('exposure 4', { exposure: 4 }),
      H('hostile negative exposure', { exposure: -2 }),
    ],
  },
  {
    ...builtinEffectDef('posterize', 5, (c) => [c.params.levels ?? 4, 0, 0, 0]),
    cases: [
      C('defaults', { levels: 4 }),
      C('min', { levels: 2 }),
      C('max', { levels: 8 }, { costly: true }),
      // levels=1 is below the catalog minimum of 2: 0/0 → NaN. Reachable
      // today only via unclamped project JSON (builtins pass params
      // through) — flagged for the sanitization audit (item 7).
      H('hostile levels=1 (below min)', { levels: 1 }),
      H('hostile levels=0', { levels: 0 }),
    ],
  },

  // ---- ACCUM passes ----
  {
    ...accumDef(
      'fade',
      {
        u_src: S(0),
        u_keep: { kind: 'vec3' },
        u_bg: { kind: 'vec3' },
        u_tunnelZoom: { kind: 'float' },
        u_tunnelSpin: { kind: 'float' },
        u_prism: { kind: 'float' },
      },
      (c, lab) => ({
        u_src: lab.input.tex,
        // #1800: u_keep is the spectral vec3 now. The sweep drives the
        // shader with equal components — the legacy scalar shape; the
        // recipe's per-channel derivation lives in accum.mjs.
        u_keep: [c.params.keep, c.params.keep, c.params.keep],
        // #287 fade-to-paper target — production sources this from the
        // palette bg (accum.mjs's real 'fade' pass); the sweep has no
        // palette, so a fixed stand-in is enough to satisfy the uniform
        // audit and give the keep<1 cases a real fade destination.
        u_bg: [0, 0, 0],
        u_tunnelZoom: c.params.tz,
        u_tunnelSpin: c.params.ts,
        u_prism: c.params.prism,
      }),
    ),
    cases: [
      C('defaults', { keep: 0.88, tz: 1, ts: 0, prism: 0 }),
      // keep=1 is the shader's identity point (the recipe clamps fade to
      // <=0.99, so this is the shader-level proof of the no-op shape).
      C('identity → no-op', { keep: 1, tz: 1, ts: 0, prism: 0 }, { noop: true }),
      C('zero keep (fade to black)', { keep: 0, tz: 1, ts: 0, prism: 0 }),
      C('max feedback', { keep: 0.88, tz: 1.01, ts: 0.01, prism: 0.001 }, { costly: true }),
      H('hostile negative keep', { keep: -0.5, tz: 1, ts: 0, prism: 0 }),
    ],
  },
  {
    ...accumDef(
      'feed',
      { u_src: S(0), u_flowField: S(1), u_flow: { kind: 'float' }, u_flowShared: { kind: 'float' } },
      (c, lab) => ({ u_src: lab.input.tex, u_flowField: lab.input.tex, u_flow: c.params.flow, u_flowShared: 0 }),
    ),
    cases: [
      // The house pattern: flow=0 skips exactly (createAccum.step); the
      // shader at flow=0 is independently the identity.
      C('zero → no-op', { flow: 0 }, { noop: true }),
      C('light', { flow: 0.015 }),
      C('max', { flow: 0.03 }, { costly: true }),
      H('hostile negative flow', { flow: -0.03 }),
      H('hostile huge flow', { flow: 0.5 }),
    ],
  },
  {
    ...accumDef(
      'echo',
      {
        u_src: S(0),
        u_t0: S(1),
        u_t1: S(2),
        u_t2: S(3),
        u_t3: S(4),
        u_w: { kind: 'vec4' },
        u_ntaps: { kind: 'int' },
        // #1804: the sweep drives the pre-#1804 mix (u_scan = 0); the LUT
        // sampler just needs any valid texture bound.
        u_scanDelay: S(5),
        u_scan: { kind: 'float' },
      },
      (c, lab, aux) => ({
        u_src: lab.input.tex,
        u_t0: lab.input.tex,
        u_t1: aux.gray,
        u_t2: aux.clear,
        u_t3: lab.input.tex,
        u_w: [0.5, 0.35, 0.25, 0.18],
        u_ntaps: c.params.ntaps,
        u_scanDelay: lab.input.tex,
        u_scan: 0,
      }),
      { hdr: true },
    ),
    cases: [
      // ntaps=0: the echo mix is skipped in the recipe; the shader at
      // ntaps=0 is independently the identity.
      C('zero taps → no-op', { ntaps: 0 }, { noop: true }),
      C('one tap', { ntaps: 1 }),
      C('two taps', { ntaps: 2 }),
      C('four taps', { ntaps: 4 }, { costly: true }),
    ],
  },
  {
    ...accumDef('copy', { u_src: S(0) }, (c, lab) => ({ u_src: lab.input.tex })),
    cases: [
      // Identity control: proves the sweep machinery itself is bit-exact.
      C('passthrough → no-op', {}, { noop: true, costly: true }),
    ],
  },
  {
    ...accumDef('over', { u_src: S(0), u_dst: S(1), u_headBoost: { kind: 'float' } }, (c, lab, aux) => ({
      u_src: lab.input.tex,
      u_dst: aux.gray,
      u_headBoost: 1.0,
    })),
    cases: [C('source-over', {}, { costly: true })],
  },
  {
    ...accumDef(
      'age',
      {
        u_age: S(0),
        u_src: S(1),
        u_bg: { kind: 'vec3' },
        u_dt: { kind: 'float' },
        u_floor: { kind: 'float' },
        u_mode: { kind: 'float' },
        u_tunnelZoom: { kind: 'float' },
        u_tunnelSpin: { kind: 'float' },
      },
      (c, lab, aux) => ({
        u_age: lab.input.tex,
        u_src: aux.gray,
        u_bg: [0, 0, 0],
        u_dt: c.params.dt,
        u_floor: 1 / 255, // AGE_LIGHT_FLOOR — one 8-bit step of luminance
        u_mode: c.params.mode,
        u_tunnelZoom: c.params.tz,
        u_tunnelSpin: c.params.ts,
      }),
      // hdr: the output is DATA, not light — void is -1 and ages are
      // unbounded seconds, so the [0,1] range assertion does not apply;
      // finiteness is the contract (the echo precedent).
      { hdr: true },
    ),
    cases: [
      C('age a living field', { mode: 0, dt: 1 / 60, tz: 1, ts: 0 }, { costly: true }),
      C('tunnel feedback', { mode: 0, dt: 1 / 60, tz: 1.01, ts: 0.01 }),
      C('reset', { mode: 1, dt: 0, tz: 1, ts: 0 }),
      C('void', { mode: 2, dt: 0, tz: 1, ts: 0 }),
      H('hostile negative dt', { mode: 0, dt: -1, tz: 1, ts: 0 }),
      H('hostile huge dt', { mode: 0, dt: 1000, tz: 1, ts: 0 }),
    ],
  },
  {
    ...accumDef(
      'stats',
      { u_src: S(0), u_srcSize: { kind: 'vec2' }, u_knee: { kind: 'float' } },
      (c, lab) => ({
        u_src: lab.input.tex,
        u_srcSize: [32, 32], // the lab input's size — one tap reads it in 8x8 boxes
        u_knee: c.params.knee ?? 1.0, // HIGHLIGHT_KNEE — the #1801 ceiling's working point
      }),
      // hdr: the output is a MEAN OF HDR LIGHT (plus a fraction) — means of
      // a buffer holding more than 1.0 legitimately exceed 1.0, so the
      // [0,1] range assertion does not apply; finiteness is the contract.
      { hdr: true },
    ),
    // Production shape (#1807): the tap chains pair -> 1 texel. The lab
    // renders the tap at full lab size: boxes over the 32x32 input are
    // real means, boxes wholly outside it read as no light (the shader
    // stays total) — finiteness across the whole target is the check.
    cases: [
      C('box mean of the field', {}, { costly: true }),
      C('saturation fraction at a low knee', { knee: 0.25 }),
      H('hostile negative knee', { knee: -1 }),
    ],
  },
  {
    ...accumDef('down', { u_src: S(0) }, (c, lab) => ({ u_src: lab.input.tex })),
    // Production shape (#308): the downsample pass box-filters 8x8 source
    // blocks (GLOW_DIV) via texelFetch into the glow target's base level.
    // The lab renders it into the quarter-res t16q target (32 -> 8), so the
    // outer blocks read past the 32px source edge and return 0 — harmless
    // for the finiteness/range scan, which is all this entry asserts.
    outSize: 8,
    cases: [C('8x8 box downsample', {}, { costly: true })],
  },
  {
    ...accumDef(
      'glow',
      {
        u_base: S(0),
        u_glow: S(1),
        u_glowSize: { kind: 'vec2' },
        u_lod: { kind: 'float' },
        u_stipple: { kind: 'float' },
        u_chromaTexels: { kind: 'float' },
        u_amount: { kind: 'float' },
        u_tint: { kind: 'vec3' },
        u_film: { kind: 'float' }, // #2794
      },
      (c, lab, aux) => ({
        u_base: lab.input.tex,
        u_glow: aux.glow,
        u_glowSize: [64, 64],
        u_lod: c.params.lod ?? 1,
        u_stipple: c.params.stipple ?? 0.5,
        u_chromaTexels: c.params.chromaTexels ?? 1,
        u_amount: c.params.amount ?? 0.55,
        u_tint: [1.0, 0.6, 0.35],
        u_film: 0,
      }),
      // hdr: amount=1 over a bright input exceeds 1.0 by design (bloom adds light).
      { hdr: true },
    ),
    // Production shape (#308): the glow target is canvas/8 RGBA8 with a full
    // mip chain; lod 1 ≈ canvas/16. amount=0 is a provable no-op
    // (base + 0·tint·glow·gate is exactly base, IEEE).
    cases: [
      C('defaults', {}),
      C('zero → no-op', { amount: 0 }, { noop: true }),
      C('max', { amount: 1, stipple: 1, chromaTexels: 1.5, lod: 3 }, { costly: true }),
      H('hostile negative amount', { amount: -0.5 }),
    ],
  },
  {
    // #2252: the ring copy is accum's RESAMPLE_FS verbatim (one resample
    // derivation) — production feeds it the rendered frame at frame size
    // and writes a half-size cell; the lab feeds its input at lab size.
    ...scanoDef('copy', { u_src: S(0), u_srcSize: { kind: 'vec2' } }, (c, lab) => {
      const side = Math.sqrt(lab.input.bytes.length / 4);
      return { u_src: lab.input.tex, u_srcSize: [side, side] };
    }),
    cases: [C('frame resample into the ring slot', {}, { costly: true })],
  },
  {
    // #2252: the slit-scan composite — every row reads its assigned
    // moment from the ring atlas (two taps at band edges, one elsewhere;
    // the costly case is the full ring, where the feather is live).
    ...scanoDef(
      'composite',
      {
        u_ring: S(0),
        u_delay: S(1),
        u_head: { kind: 'float' },
        u_filled: { kind: 'float' },
        u_length: { kind: 'float' },
        u_grid: { kind: 'vec2' },
        u_cellUv: { kind: 'vec2' },
        u_cellTexel: { kind: 'vec2' },
      },
      (c, lab, aux) => ({
        u_ring: aux.ring,
        u_delay: aux.lut,
        u_head: c.params.head ?? 0,
        u_filled: c.params.filled ?? 12,
        u_length: 12,
        u_grid: [2, 6],
        u_cellUv: [1 / 2, 1 / 6],
        u_cellTexel: [1 / 16, 1 / 16],
      }),
    ),
    cases: [
      C('full window (ring full)', {}, { costly: true }),
      C('first frames (ring filling)', { filled: 2 }),
      H('hostile negative head', { head: -3 }),
    ],
  },
];

/** Run every effect's sweep table on an existing WebGL2 context. Returns { lines, failures, skipped? }. */
export function runAllSweeps(gl) {
  if (!gl) {
    const msg = 'sweep tests skipped: no headless Chromium (WebGL2 unavailable)';
    console.log(`  [SKIP] ${msg}`);
    return { lines: [`  [SKIP] ${msg}`], failures: [], skipped: true };
  }
  const lab = createSweepLab(gl);
  const lines = [];
  const failures = [];
  let cases = 0;
  let hostile = 0;
  let noops = 0;
  for (const def of SWEEP_EFFECTS) {
    const r = runEffectSweep(gl, lab, def);
    lines.push(...r.lines);
    failures.push(...r.failures);
    cases += r.cases;
    hostile += r.hostileNotes.length;
    noops += def.cases.filter((c) => c.noop || c.near != null).length;
  }
  lab.dispose();
  lines.unshift(
    `sweep: ${SWEEP_EFFECTS.length} effects, ${cases} cases, ${noops} no-op proof(s)` +
      (hostile ? `, ${hostile} hostile note(s) (logged, not failing)` : ''),
  );
  return { lines, failures };
}
