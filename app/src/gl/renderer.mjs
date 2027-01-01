/**
 * WebGL2 scene renderer — Phase 1 (#187), layer compositing + mattes (#189),
 * ACCUM feedback + bloom on GPU (#190).
 * Browser-safe (no Node imports).
 *
 * Consumes the Phase 0 scene contract (docs/GL_CONTRACT.md, v1) and renders
 * it to RGBA pixels for the parity harness. Structure mirrors the SVG
 * reference path (studio/render.mjs):
 *
 * - bg clear (palette bg, opaque)
 * - one 16F FBO per content layer: instanced textured quads, premultiplied
 *   "over" compositing, per-item blend fallback via scratch FBO
 * - layer -> target compositing with full CSS blend modes (plus-lighter
 *   falls back to screen, matching the SVG reference's #96 substitution)
 *   + group opacity + optional layer matte (mask texture, #154 re-plan)
 * - FX wrap groups: content layers folded into a wrap FBO (same as the
 *   SVG <g filter> fold), effect chain as fullscreen passes, SVG filter-
 *   region clipping, then compositing with the wrap opacity (and the FX
 *   layer's own matte, if any)
 * - final resolve to RGBA8 premultiplied bytes (resvg's pixel convention)
 *
 * Animated params (life/beat) are buffer updates by construction: per-frame
 * work is instance-buffer upload + draw calls, never placement rebuilds.
 *
 * Two entry points share one core (createRendererBase):
 * - createRenderer(canvas): one-shot stills/exports (renderScene,
 *   renderAccumSequence). Allocates frame targets per render.
 * - createLiveRenderer(canvas): the live instrument (issue #224, PERFORM).
 *   Persistent GL resources across frames (atlas, grain LUTs, frame targets,
 *   ACCUM feedback); renders through the same renderFrameInto() core as
 *   stills, presents to the visible canvas, and exposes GPU readback for
 *   capture. One instrument, one pipeline.
 */

import {
  QUAD_VS,
  QUAD_FS,
  quadFsVariant,
  QUAD_FEATURES,
  QUAD_FEATURE_ALL,
  FIELD_VS,
  MESH_VS,
  FULL_VS,
  COMPOSITE_FS,
  COMPOSITE_FS_LEAN, // #2794 FILM: the FILM-off composite
  COPY_FS,
  ROT_COPY_FS,
  UPSCALE_FS,
  blendIdFor,
} from './shaders.mjs';
import { TO_P3_FS, wideFold, wideScreen } from './wideColor.mjs'; // #2799
import { FILM_DISPLAY_FS, RESOLVE_FS, RESOLVE_FS_LEAN } from './resolveFs.mjs'; // #2794 FILM: RESOLVE_FS_LEAN is the FILM-off resolve
import { WET_LOOK, WET_LOOK_FS } from './wetLook.mjs';
import { bindResolveProbe, resolveGain } from './resolveBind.mjs';
import { createStbnTexture } from './stbn.mjs'; // #2795: the STBN mask atlas, uploaded once at init
import { srgb2lin3 } from './filmCurve.mjs'; // #2794 FILM: authored sRGB -> linear at upload
import { createUniformLocator } from './uniformLocations.mjs';
import { buildProgramChecked, auditProgramChecked } from './debug/diagnostics.mjs';
import { createBridge } from './bridge/bridge.mjs';
import { attachVelocities } from './velocitySmear.mjs';
import { registerBuiltinEffects } from './bridge/builtinEffects.mjs';
import { registerFxShaders, compileFxShaders } from './effects/fxShaders.mjs';
import { registerMathShaders, applyMathMod } from './effects/mathShaders.mjs';
import { createPatternFrames, patternBytes, patternDrawSize } from '../pattern/patternSource.js'; // #1098/#1101: a PATTERN track's frame
import { boilSec, boilStep } from '../engine/kineme.js'; // #2104 step 4: the world's boil grid, for the clocks it binds
import { TRAIL_VS, TRAIL_FS } from './trailShaders.mjs'; // teamLab TL4.2 (#2743): the TRAILS line pass
import { TRAIL_FLOATS } from './trailLines.mjs';
import { GLOW_VS, GLOW_FS, GLOW_FLOATS, glowRows } from './glowPass.mjs'; // GARDEN (#2842): the per-mark glow pass
import { packFieldDensity, fieldBodyDrawCount, FIELD_BODY_VOCAB_MAX } from '../engine/dishFluidChannel.mjs'; // #2178: the field-body channel's packing + budget law

// #520 Phase 2: kept local so renderer.mjs stays browser-safe (the parity
// harness serves only src/gl/, not src/fx/). Must match fxFilters.js.
// #1610: dither joins the family — it runs in the finish chain, post-accum.
const GRAIN_FAMILY_KINDS = ['grain', 'dither', 'riso', 'stipple']; // #2008: riso joins the finish family (fx/fxFilters.js is the source); #2038: stipple joins it
import { createAccum, accumRecipeParams, applyAudioEnvelope } from './accum.mjs';
import { createScanography } from './scanography.mjs';

import { soakFieldState, WET_SOAK } from './wetSoak.mjs'; // #1814: strata soak recipe + payload normaliser
import { registerCostTier } from './costTiers.mjs';
import {
  ASSET_CELL_KINEME,
  getCellKineme,
  cellIndexAt,
  cellPeriodForLaw,
  cellUvWindow,
  stripFramesFor,
} from '../data/cellKinemes.js'; // #1431 KINEME C
import { LIVE_MARK_LAW, markSeed, markWord } from './markSeed.mjs';
import { growWords, growCell, CHARS_HIGH, GROW_COLS, GROW_ROWS } from './growLaw.mjs'; // GROW and WAVE
import { GROW_MAP_SIZE } from './growMap.mjs';
import { charMapOf, growMapOf, warmGrowMaps } from './growStore.mjs';
import { countWords, COUNT_CELL, COUNT_COLS } from './countLaw.mjs'; // COUNT
import { isCountMark } from '../data/countMarks.mjs';
import { isGrowMark } from '../data/growMarks.mjs';
import { NOTE_PERIOD_LAW } from '../engine/clockLaw.mjs'; // Beat clock BC3 (#2815)
import { isStrokeOnlyInkAsset } from '../data/inkPaint.js'; // #2104 Q2: the paint-structure predicate — line work takes the ink
import { kinemePhase, KINEME_KINDS, KINEME_TABLE_MAX } from '../data/kinemes.js'; // #1433 R2: per-region phase = the house seed hash of (asset id, region id); #2116: the scatter kind
import { createBevelField, BEVEL_FIELD_COST } from './bevelField.mjs'; // #2797
import { createSunField, SUN_FIELD_COST } from './sunField.mjs'; // #2798
import { createContactShadow, CONTACT_SHADOW_COST, POOL_INK, POOL_PAPER } from './contactShadow.mjs'; // #1183 contact shadow, #2796
import { PLATE_GEO_DEFAULTS } from '../engine/plateBody.mjs'; // #1585 (Materials M4): packer defaults for the param attribute
import { WASH_PARAM_DEFAULTS } from '../engine/washBody.mjs'; // #1585
import { STIPPLE_DOT_SCALE } from '../engine/stippleBody.mjs'; // #1585
import { CHROME_BODY_CODE, CHROME_DEFAULT_STOPS, CHROME_HORIZON_DEFAULT } from '../engine/chromeBody.mjs'; // #2767 (Loot CH1)
import { createCoalesceFinish } from './coalesceFinish.mjs'; // #1411 coalescence finish
import {
  beginFrame as uploadMeterBeginFrame,
  noteUpload as uploadMeterNoteUpload,
  noteStreamBytes as uploadMeterNoteStream,
  snapshot as uploadMeterSnapshot,
  reset as uploadMeterReset,
} from './uploadMeter.mjs';
import { hasSpinSlot, kinemeOriginRow, packSpinDefs, relativeBreak } from './kinemePhase.mjs'; // Beat clock BC7 (#2819)
import { createStreamSlot, invalidateSlot, planStreams, DYN_FLOATS, STATIC_FLOATS } from './instanceStreams.mjs'; // #2183 WS4

// #533 PR1 — upload-byte meter (measure-only). renderer.mjs is the only file
// allowed to change, so the debug handle attaches here rather than in
// liveLoop.mjs. QA reads it via page.evaluate(() => window.__uploadMeter.snapshot()).
if (typeof window !== 'undefined') {
  window.__uploadMeter = { snapshot: uploadMeterSnapshot, reset: uploadMeterReset };
}

/**
 * Resolve per-layer mattes (#189, #154 re-plan) to renderable mask specs.
 *
 * Returns Map(layerId -> { sourceId, mode: 'alpha'|'luma', invert } | null).
 * Fail-closed: a matte is ignored (null) when the source is missing, is not
 * a content layer, or the source chain cycles back (self-matte, A↔B, longer
 * loops). The chain is walked only to detect cycles — the mask always
 * renders the *immediate* source's raw group content, never an FX-wrapped
 * or recursively-matted result.
 *
 * Pure (no GL): unit-tested in composite.selfcheck.mjs.
 */
export function resolveLayerMattes(contract) {
  const byId = new Map((contract.layers || []).map((l) => [l.id, l]));
  const out = new Map();
  for (const layer of contract.layers || []) {
    const m = layer.matte;
    let valid = false;
    if (m && typeof m.sourceId === 'string' && m.sourceId) {
      const seen = new Set([layer.id]);
      let cur = m.sourceId;
      for (;;) {
        if (seen.has(cur)) break; // cycle → ignore the matte
        const src = byId.get(cur);
        if (!src || src.type !== 'content') break; // missing / non-content → ignore
        seen.add(cur);
        const next = src.matte && typeof src.matte.sourceId === 'string' ? src.matte.sourceId : '';
        if (!next) {
          valid = true;
          break;
        } // chain ends cleanly
        cur = next; // walk on, cycle-checking
      }
    }
    out.set(
      layer.id,
      valid ? { sourceId: m.sourceId, mode: m.mode === 'luma' ? 'luma' : 'alpha', invert: !!m.invert } : null,
    );
  }
  return out;
}

/**
 * #1806 slice 1 — selective accumulation: which strata CAN feed the ACCUM
 * buffer. Only the light-source strata feed: content tracks and pattern
 * tracks (a pattern composites like a content track, #1098). MATH and FX
 * strata never feed — they are transforms and finishes, not light sources,
 * and the buffer receives the selected strata's pre-FX light (the grain
 * law, #520/#820: finishes run after the buffer, never into it).
 *
 * Pure (no GL): the one definition slices 2 (recipe wiring) and 3 (the
 * BUILD flag + project field) share, unit-tested in
 * accumInput.selfcheck.mjs.
 */
export function isAccumFeedLayer(layer) {
  return !!layer && (layer.type === 'content' || layer.type === 'pattern');
}

/**
 * The contract layers that feed the buffer for a performer's selection:
 * the feed-capable layers whose id is in `layerIds`, in compositeOrder
 * (bottom -> top). Unknown ids and MATH/FX ids in the selection are
 * ignored — naming a transform stratum can never make it a light source.
 */
export function accumFeedLayers(contract, layerIds) {
  const wanted = new Set(layerIds || []);
  const byId = new Map((contract.layers || []).map((l) => [l.id, l]));
  const out = [];
  for (const id of contract.compositeOrder || []) {
    const layer = byId.get(id);
    if (layer && wanted.has(layer.id) && isAccumFeedLayer(layer)) out.push(layer);
  }
  return out;
}

/**
 * #1806 slice 2 — the scene's OWN feed selection, read off its layers: a
 * feed-capable stratum carries `feedsAccum: false` when the performer has
 * flagged it off (buildSceneContract carries the flag from the document
 * layer; absence means the stratum feeds — the default that preserves
 * every existing scene exactly).
 *
 * Returns null when every feed-capable stratum feeds (no selection: the
 * recipe takes the full composite, byte-identical to the pre-#1806
 * path), otherwise the feeding strata's ids in compositeOrder — possibly
 * empty (every stratum flagged off: the buffer is fed transparency and
 * the trails die, while the stage renders untouched). The capability
 * rule is accumFeedLayers' — this helper only reads the flags, so the
 * recipe, the live loop and the governor's sensor can never disagree
 * about who feeds. Pure; unit-tested in accumFeed.selfcheck.mjs.
 */
export function accumFeedSelection(contract) {
  const layers = (contract && contract.layers) || [];
  if (!layers.some((l) => isAccumFeedLayer(l) && l.feedsAccum === false)) return null;
  const feeding = layers.filter((l) => isAccumFeedLayer(l) && l.feedsAccum !== false).map((l) => l.id);
  return accumFeedLayers(contract, feeding).map((l) => l.id);
}

// All program builds go through the debug harness (#193): a compile/link
// failure throws naming the program, source file, and line number.

function makeTarget(gl, w, h, float16) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (float16) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[gl] framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

const textureSizes = new WeakMap(); // texture -> [w, h], for a pass that needs its source's size

function uploadTexture(gl, pixels, w, h, { mipmap = false, nearest = false, mipmaps = null } = {}) {
  const tex = gl.createTexture();
  textureSizes.set(tex, [w, h]);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (mipmaps && mipmaps.length > 1) {
    // Explicit CPU-generated mip chain (level 0 already uploaded).
    for (let i = 1; i < mipmaps.length; i++) {
      const m = mipmaps[i];
      gl.texImage2D(gl.TEXTURE_2D, i, gl.RGBA8, m.width, m.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, m.pixels);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  return tex;
}

/**
 * Standard hue-rotation matrix about the sRGB luminance (gray) axis —
 * the same matrix SVG's feColorMatrix type="hueRotate" uses, so the GL
 * layer path matches the SVG reference (studio/render.mjs).
 *
 * @param {number} deg rotation in degrees (the LAYOUT panel slider unit)
 * @returns {Float32Array} 3x3 in column-major order for uniformMatrix3fv
 * Identity (exactly) when deg is 0 or a multiple of 360.
 */
export function hueRotateMatrix(deg) {
  const rad = (((Number(deg) || 0) % 360) * Math.PI) / 180;
  const c = Math.cos(rad),
    s = Math.sin(rad);
  // Row-major SVG hueRotate matrix...
  const r00 = 0.213 + c * 0.787 - s * 0.213;
  const r01 = 0.715 - c * 0.715 - s * 0.715;
  const r02 = 0.072 - c * 0.072 + s * 0.928;
  const r10 = 0.213 - c * 0.213 + s * 0.143;
  const r11 = 0.715 + c * 0.285 + s * 0.14;
  const r12 = 0.072 - c * 0.072 - s * 0.283;
  const r20 = 0.213 - c * 0.213 - s * 0.787;
  const r21 = 0.715 - c * 0.715 + s * 0.715;
  const r22 = 0.072 + c * 0.928 + s * 0.072;
  // ...stored column-major for uniformMatrix3fv.
  return new Float32Array([r00, r10, r20, r01, r11, r21, r02, r12, r22]);
}
const HUE_IDENTITY = hueRotateMatrix(0); // exact identity: cos=1, sin=0

// #420: packInstanceData calls this twice per instance per frame (tint +
// accent), and both are drawn from a bounded palette set — memoize by the
// hex string itself. Never invalidated: a given hex string always parses
// to the same [r,g,b], so there's nothing to go stale.
const HEX_RGB_CACHE = new Map();
const hexToRgb = (hex) => {
  const cached = HEX_RGB_CACHE.get(hex);
  if (cached) return cached;
  const h = hex.replace('#', '');
  const v =
    h.length <= 4
      ? h
          .slice(0, 3)
          .split('')
          .map((c) => c + c)
          .join('')
      : h.slice(0, 6);
  const rgb = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  HEX_RGB_CACHE.set(hex, rgb);
  return rgb;
};

/**
 * Every renderer-owned GPU program in one table — the single source of
 * truth for what createRenderer builds and what the debug harness audits
 * (#193 second pass). `uniforms` is the exact set the renderer uploads
 * for the program; the checked audit throws if the shader declares
 * anything outside it.
 */
/**
 * Cost-tier declarations (hardening 3/6): the cost lives IN each program
 * definition — the renderer's own programs are structural plumbing
 * (compositing and present), so tier 0, never shed, per the architecture
 * contract. The registry reads the declarations straight out of
 * RENDERER_PROGRAMS; there is no parallel cost-only map.
 */
export const RENDERER_PROGRAMS = [
  {
    key: 'quad',
    name: 'quad',
    vs: QUAD_VS,
    fs: QUAD_FS,
    vsFile: 'shaders.mjs:QUAD_VS',
    fsFile: 'shaders.mjs:QUAD_FS',
    uniforms: [
      'u_canvas',
      'u_atlas',
      'u_smear',
      'u_distHeat', // #2010 P3: the distortion channel's heat
      'u_liveTint',
      'u_sun',
      'u_sunLight',
      'u_ambient',
      'u_sunMat',
      'u_pool',
      'u_poolInk', // #2796
      'u_poolPaper',
      'u_bevelField', // #2797
      'u_bevelMix',
      'u_kinemeTab', // #2821: the 256-slot kineme table texture
      'u_kinemeTime',
      'u_break',
      'u_hands',
      'u_handsLate',
      'u_spec',
      'u_specA',
      'u_specN',
      'u_film', // #2794 FILM decode gate (QUAD_FS)
      'u_chromeHorizon', // #2767 (Loot CH1)
      'u_chromeStops', // #2767 (Loot CH1)
      'u_growMap', // GROW and WAVE (gl/growLaw.mjs)
      'u_growTurn',
    ],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes: 'structural renderer program (composite/present plumbing); never shed',
    },
  },
  {
    // Phase 2 S2 — the wing-warp mesh program: MESH_VS places resolver-skinned vertices and fills the
    // quad varyings; the fragment stage is QUAD_FS itself, so a warped wing shades identically to a quad.
    // Structural like the quad program (tier 0); the warp FEATURE registers separately as engine/wing-warp.
    key: 'mesh',
    name: 'mesh',
    vs: MESH_VS,
    fs: QUAD_FS,
    vsFile: 'shaders.mjs:MESH_VS',
    fsFile: 'shaders.mjs:QUAD_FS',
    uniforms: [
      'u_canvas',
      'u_atlas',
      'u_distHeat', // #2010 P3: the shared QUAD_FS declares it; a mesh carries no record (v_dist = 0)
      'u_liveTint',
      'u_sun',
      'u_sunLight',
      'u_ambient',
      'u_sunMat',
      'u_pool',
      'u_poolInk', // #2796
      'u_poolPaper',
      'u_bevelField', // #2797
      'u_bevelMix',
      'u_hands',
      'u_spec',
      'u_specA',
      'u_specN',
      'u_film', // #2794: the shared QUAD_FS declares it
      'u_chromeHorizon', // #2767: shared QUAD_FS declares it
      'u_chromeStops',
      'u_growMap', // GROW: the same
      'u_growTurn',
    ],
    cost: {
      tier: 0,
      memoryBytes: 49152,
      timeMs: 0.05,
      notes:
        'Phase 2 S2 wing warp draw: skinned wing meshes in list order; transient VBO (~48 KB at the 4-creature cap)',
    },
  },
  {
    // #2178 — the ferrofluid's field-body program: FIELD_VS seats the pooled body from
    // gl_InstanceID against the density + vocabulary textures (no instance buffer at all);
    // the fragment stage is QUAD_FS itself, so a pooled stamp shades identically to an
    // ordinary item. Structural like the quad/mesh programs (tier 0): the channel's cost
    // is governed by the descriptor's budget uniform, not by shedding the program.
    key: 'fieldBody',
    name: 'fieldBody',
    vs: FIELD_VS,
    fs: QUAD_FS,
    vsFile: 'shaders.mjs:FIELD_VS',
    fsFile: 'shaders.mjs:QUAD_FS',
    uniforms: [
      'u_canvas',
      'u_density',
      'u_vocab',
      'u_seed',
      'u_floor',
      'u_vocabCount',
      'u_recon', // #2182 WS3
      'u_scaleBase',
      'u_accent',
      'u_opacity',
      'u_atlas',
      'u_distHeat', // the shared QUAD_FS declares it; the body carries no distortion record (v_dist = 0)
      'u_liveTint',
      'u_sun',
      'u_sunLight',
      'u_ambient',
      'u_sunMat',
      'u_pool',
      'u_poolInk', // #2796
      'u_poolPaper',
      'u_bevelField', // #2797
      'u_bevelMix',
      'u_hands',
      'u_film', // #2794: the shared QUAD_FS declares it
      'u_chromeHorizon', // #2767: shared QUAD_FS declares it
      'u_chromeStops',
      'u_growMap', // GROW: the same
      'u_growTurn',
    ],
    cost: {
      tier: 0,
      memoryBytes: 49152,
      timeMs: 0.05,
      notes:
        '#2178 field-body draw: one instanced draw per frame at the top content layer slot, instance count = the channel budget ladder (8192 max); two small textures (RG8 density 96x54, RGBA32F vocabulary 128x2)',
    },
  },
  {
    // teamLab TL4.2 (#2743) — the TRAILS line pass: one instanced quad per segment of a moving citizen's line, drawn into the
    // layer's own target right after its clear (BEHIND its marks), crisp analytic edge, no texture. GL-only: the SVG/print path
    // draws no trails (parity/corpus.mjs KNOWN_DIVERGENCES 'trails-gl-only'). Tier 2 (a quality scaler), shed on the contact
    // shadow's rung (sceneContract.trailsShed) as one piece; with the dial at 0 nothing is sent and this program never runs.
    key: 'trailLine',
    name: 'trailLine',
    vs: TRAIL_VS,
    fs: TRAIL_FS,
    vsFile: 'trailShaders.mjs:TRAIL_VS',
    fsFile: 'trailShaders.mjs:TRAIL_FS',
    uniforms: ['u_canvas', 'u_opacity'],
    cost: {
      tier: 2,
      memoryBytes: 64 * 48 * TRAIL_FLOATS * 4,
      timeMs: 0.15,
      notes:
        'teamLab TL4.2 trails: one instanced draw per layer that has lines (<= 64 citizens x 47 segments = 3008 quads, 44 B each), no texture, no pass; off = never entered; shed on the contact shadow rung (perfTier1 + PERF quality)',
    },
  },
  {
    // GARDEN (#2842, spec G6/G21) — the per-mark glow: one soft radial halo per instance carrying a `glow` key (a moving
    // GARDEN mark's bloom weight), added over its layer's marks (ONE, ONE). GL-only (parity/corpus.mjs 'glow-gl-only').
    // Shed on GARDEN's bloom rung (engine/gardenShed.mjs): a shed frame tags no mark, so this program never runs.
    key: 'glowHalo',
    name: 'glowHalo',
    vs: GLOW_VS,
    fs: GLOW_FS,
    vsFile: 'glowPass.mjs:GLOW_VS',
    fsFile: 'glowPass.mjs:GLOW_FS',
    uniforms: ['u_canvas', 'u_opacity'],
    cost: {
      tier: 2,
      memoryBytes: 512 * GLOW_FLOATS * 4,
      timeMs: 0.1,
      notes:
        'GARDEN per-mark glow: one instanced draw per layer that has glowing marks (moving GARDEN marks only), 28 B a halo, no texture, no pass; no glow key = never entered; shed on the GARDEN bloom rung',
    },
  },
  {
    key: 'composite',
    name: 'composite',
    vs: FULL_VS,
    fs: COMPOSITE_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'shaders.mjs:COMPOSITE_FS',
    uniforms: [
      'u_src',
      'u_dst',
      'u_blend',
      'u_opacity',
      'u_clip',
      'u_clipOn',
      'u_mask',
      'u_maskOn',
      'u_maskMode',
      'u_maskInvert',
      'u_hueOn',
      'u_hueMat',
      'u_soakOn',
      'u_soakMask',
      'u_soakVel',
      'u_soakPig',
      'u_soakPigOn',
      'u_soakAmt',
      'u_soakGround',
      'u_soakVelScale',
      'u_film', // #2794: blend convert-around gate
      'u_srcFilm', // #2794: pattern-texture decode gate
    ], // hueRotate (#262); strata soak uniforms (#1814)
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes: 'structural renderer program (composite/present plumbing); never shed',
    },
  },
  {
    key: 'resolve',
    name: 'resolve',
    vs: FULL_VS,
    fs: RESOLVE_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'resolveFs.mjs:RESOLVE_FS',
    uniforms: [
      'u_src',
      'u_aces',
      'u_exposure',
      'u_dither',
      'u_fxaa',
      'u_weave',
      'u_fake',
      'u_light',
      'u_shape',
      'u_present',
      'u_film', // #2794: filmic curve + the one sRGB encode
      'u_stbn', // #2795: the STBN mask atlas sampler
      'u_stbnMode', // #2795: 0 = Bayer, 1 = STBN TPDF
      'u_stbnFrame', // #2795: the take/performance frame (slice = frame mod 32)
    ],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      // #2794: the FILM curve (OKLCH sigmoid + gamut scale-back + encode)
      // is more ALU than the ACES rational fit it replaces — same one-tap
      // class, no new pass/target, governor tier unchanged. Estimate;
      // re-bless with measure-costs on hardware.
      // #2795: the STBN dither adds ONE texture tap (two texelFetches of an
      // R8 atlas) inside the same resolve — no new pass or target, same
      // class, governor Δ ≈ 0. Estimate, as above.
      timeMs: 0.4,
      notes:
        'final resolve: exposure + ACES (or #2794 FILM curve + sRGB encode) + dither (Bayer, or #2795 STBN TPDF: one extra R8 tap), one tap; structural, never shed (FXAA is its own governor cut, see renderer/resolve-fxaa)',
    },
  },
  {
    key: 'copy',
    name: 'copy',
    vs: FULL_VS,
    fs: COPY_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'shaders.mjs:COPY_FS',
    uniforms: ['u_src'],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes: 'structural renderer program (composite/present plumbing); never shed',
    },
  },
  {
    // #2038: the rotating copy — turns a stratum's texture contribution
    // (pattern field, FX wrap seed/result, finish-chain frame) by the
    // stratum's rotation detent. Runs only while a rotation is non-zero.
    // Tier 0 structural plumbing, never shed.
    key: 'rotcopy',
    name: 'rotcopy',
    vs: FULL_VS,
    fs: ROT_COPY_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'shaders.mjs:ROT_COPY_FS',
    uniforms: ['u_src', 'u_rot', 'u_res'],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes: 'structural renderer program (per-stratum rotation plumbing); never shed',
    },
  },
  {
    // #309: presents the half-res ACCUM feedback pair at backing size
    // (manual bilinear upscale). Tier 0 structural plumbing, never shed.
    key: 'upscale',
    name: 'upscale',
    vs: FULL_VS,
    fs: UPSCALE_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'shaders.mjs:UPSCALE_FS',
    uniforms: ['u_src', 'u_srcSize'],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes: 'structural renderer program (composite/present plumbing); never shed',
    },
  },
  {
    // #1813: the wet-look display pass — one fullscreen pass over the
    // upscaled ACCUM presentation, in linear before the resolve, run
    // only while the wet-frame service serves a field (the loop arms it
    // per frame via setWetLook; disarmed it costs nothing and the
    // present path is byte-identical). Tier 0 like the upscale it
    // follows: presentation plumbing, never shed. timeMs is the
    // author's estimate (one frame tap + one mask tap at 1080p, the
    // upscale/resolve class) — the sweep harness measures it through
    // this same table; re-tier on a real measurement, not on vibes.
    key: 'wetlook',
    name: 'wetlook',
    vs: FULL_VS,
    fs: WET_LOOK_FS,
    vsFile: 'shaders.mjs:FULL_VS',
    fsFile: 'wetLook.mjs:WET_LOOK_FS',
    uniforms: [
      'u_src',
      'u_wetMask',
      'u_wetAmt',
      'u_damp',
      'u_full',
      'u_bg',
      'u_groundSplit',
      'u_sat',
      'u_skew',
      'u_paperSkew',
      'u_sheen',
      'u_sheenPow',
    ],
    cost: {
      tier: 0,
      memoryBytes: 1920 * 1080 * 8,
      timeMs: 0.3,
      notes:
        '#1813 wet-look: fullscreen remap of the upscaled presentation (saturation/skew/sheen by the wet field, in linear pre-resolve); only while the field is served; unmeasured estimate in the upscale class',
    },
  },
];

for (const def of RENDERER_PROGRAMS) {
  registerCostTier(`renderer/${def.key}`, def.cost);
}
// #594 — the one CHIAROSCURO sun: a per-instance diffuse term in the existing
// quad shader (a few ALU ops at the instance centre, one multiply per fragment),
// no pass, no texture; off is byte-identical. Tier 0, like the #309 smear.
// #1183 — the soft contact shadow: 3 half-size passes + 1 full-size lay-down per SHADOWED layer only (a layer
// carries `shadow` in the contract only when its knob is up, a pattern is below, and it is not shed). Tier 2 per
// Matt (2026-10-12): shed after the tier-1 extras, as one piece — sceneContract.js applies the shed.
registerCostTier('gl/contact-shadow', CONTACT_SHADOW_COST);
registerCostTier('gl/bevel-field', BEVEL_FIELD_COST);
registerCostTier('gl/sun-field', SUN_FIELD_COST);
// #1482 P3: spectrum marks — three texelFetch per instance and a 4 KB texture, only while a dial is up. Shed with the
// contact shadow's rung (sceneContract.spectrumMarksShed: perfTier1 AND PERF quality), before body counts.
registerCostTier('gl/spectrum-marks', {
  tier: 2,
  memoryBytes: 256 * 4,
  timeMs: 0.05,
  notes:
    '#1482 spectrum marks: vertex-shader lookup into a 256x4 R8 texture; off sends zeros and never enters the branch; shed after tier 1 (perfTier1 + PERF quality), like the contact shadow',
});
registerCostTier('gl/sun', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.02,
  notes: '#594 PR1 sun: per-instance diffuse in QUAD_VS/FS; zero passes; live + GL stills',
});
// #1814 — the strata soak's sampling (WET_ENGINE Phase C's "cost tier
// for the new sampling"): no pass and no new program — three extra
// source taps + three field taps inside the existing composite, only
// for strata flagged WET and only while a field is served, plus the
// three 128² field-pack textures. Tier 0, never shed: the governor's
// answer for the soak is the wet service's own shed (perfTier1 → mask
// absent → static blend, with the row's indicator dimmed in BUILD) —
// a user-selected interaction mode is never silently thinned here.
registerCostTier('gl/wet-soak', {
  tier: 0,
  memoryBytes: 3 * 128 * 128 * 4,
  timeMs: 0.05,
  notes:
    '#1814 wet soak: in-composite sampling for WET-flagged strata only (3 src taps + mask/vel/pigment taps per soaked composite); zero passes; live + captures + GL stills; shed is the wet service shed at perfTier1 (mask absent → static blend), never a silent thinning',
});
// #781 KINEME Build A: whole-mark motion (spin/rock/pulse/blink/bob) evaluated
// per vertex in the existing quad shader, only for instances with a kineme;
// no pass, no texture, no atlas cells. Stills pause with loop time. Tier 0.
registerCostTier('gl/kineme', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.01,
  notes:
    '#781 KINEME A: per-instance motion in QUAD_VS from a 16-slot uniform table; moving instances only; zero passes/cells; live + GL stills',
});
// #1431 KINEME C: strip playback is a UV window chosen at pack time inside
// the existing quad pass — no pass, no texture beyond the strip frames the
// atlas already carries (their cell count is the kineme's costCells). Shed
// on the tier-2 rung (sceneContract.cellKinemesShed) pins cell 0.
registerCostTier('gl/cell-kineme', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0,
  notes:
    '#1431 KINEME C: cell window picked in packInstanceData per strip instance; zero passes; frames ride the atlas (costCells in cellKinemes.js); shed pins cell 0; live + GL stills',
});
// #1433 R2: region expansion is pack-time instance multiplication inside
// the existing quad pass — no pass, no texture beyond the region cells
// the atlas carries. The extra instances ARE the cost: they pack and
// draw at full price, and the governor selects how many regions animate
// via contract.regionAnim (sceneContract.regionAnimBudget). Shed ladder:
// freeze on the tier-2 rung (budget -> 0), then collapse to the single
// original quad (the pre-R2 code path, exact).
registerCostTier('gl/region-instances', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0,
  notes:
    '#1433 R2: region instances expand in packInstanceData inside the quad pass; zero passes; region cells ride the atlas; governor selection via regionAnim budget; freeze tier-2, collapse deeper; live + GL stills; #1435 R4: a bend region expands into slice instances along its length — same pass, the slices are instances at full price',
});
// #594 PR2 bevel: 4 extra atlas taps per LIT fragment (only when the sun is on
// and bevel > 0), inside the same quad pass. Declared tier 0 like the rest of the
// quad program because the cost gate needs a harness measurement for tiers 1–3
// and the sweep harness cannot drive the instanced quad program yet — this is an
// UNMEASURED estimate. Re-tier to 2 (quality scaler) once a quad sweep exists.
registerCostTier('gl/sun-bevel', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.15,
  notes:
    '#594 PR2 bevel-from-alpha normals + spec: +4 atlas taps per lit fragment; unmeasured estimate (no quad sweep yet) — re-tier to 2 when measurable',
});
// #740: FXAA runs inside the resolve pass behind u_fxaa (same pass, no new texture) —
// declared separately so the harness can measure resolve with it on. Tier 0 stays: the
// pass is structural; the governor sheds FXAA as its own cut 0 (governorCuts.js), not
// via this tier. timeMs is the author's estimate (9 display-referred taps at 1080p).
registerCostTier('renderer/resolve-fxaa', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.4,
  notes: 'resolve pass with FXAA 3.11 console (9 taps, ~+30 ALU); shed by governor cut 0, not by tier',
});
// #1806 slice 2: the selective-feed subset render — one extra PARTIAL
// scene render per frame while a stratum selection is live (the selected
// strata only, through the composite's own programs: no new pass, no new
// shader, nothing for the pass sweep to drive). Tier 0 like the #740
// FXAA declaration: the governor sheds it as its own cut (1.47, subset →
// composite), not via this tier. The cost was MEASURED on the parity
// bench scene (two content strata, 19 instances, + an invert FX
// stratum; 512×512; page-side render loops in the harness, medians of
// 7, 2026-10-29 — docs/review/1833/README.md carries the full table):
// in SwiftShader wall time the subset render (one stratum of two) ran
// 641.9 ms against the full composite's 903.7 ms — a ratio of 0.71,
// placement-bound, scaling with the SELECTED strata's counts, which the
// governor already budgets. timeMs is the author's estimate from that
// ratio against the iPad render cap (FRAME_BUDGETS renderCapMs 5.0 ms
// in data/quality.js): 0.71 × 5.0 ≈ 3.5 ms at 1080p iPad-class — a
// hardware re-bless supersedes it. memoryBytes is the live wrapper's
// dedicated target set at 1080p (6 RGBA16F + 1 RGBA8 targets); the
// still path allocates the same set per sequence.
registerCostTier('gl/accum-feed', {
  tier: 0,
  memoryBytes: 6 * 1920 * 1080 * 8 + 1920 * 1080 * 4,
  timeMs: 3.5,
  notes:
    '#1806 slice 2 selective ACCUM feed: the subset render (selected strata only, existing composite programs); cost is the selected strata placement counts the governor already budgets; shed by governor cut 1.47 (subset -> composite), not by tier; timeMs = author estimate from the measured SwiftShader ratio (subset 641.9ms / full 903.7ms wall medians, 512x512, 19 instances, 2026-10-29) x the 5.0ms iPad render cap — hardware re-bless supersedes',
});

/**
 * #309 velocity smear amount (QUAD_VS u_smear = (k, max)): each scene-unit
 * of per-frame velocity stretches the instance 6% along its own motion
 * direction, capped at 2x length. Zero velocity is exactly the old path.
 * Fixed recipe constants — no panel, no controls (issue #309 is NEEDS HIS
 * EYES; Matt judges the amount on the live canvas).
 */
export const SMEAR_K = 0.06;
export const SMEAR_MAX = 1.0;

export const comboKey = (asset, tint, accent) => `${asset}|${tint}|${accent}`;

/**
 * #1433 (R2) — the region-cell index over a cells map: base cell key ->
 * { remainder, regions: [{ id, cell }] } in bake (record) order. Built
 * once per cells object (WeakMap): the live loop swaps cells objects
 * only on a rebake, and stills build one per render. Region cells ride
 * the atlas under `<base>#rem` and `<base>#r:<regionId>` keys (both
 * bakers, atlas.mjs + liveAtlas.mjs).
 */
const regionIndexCache = new WeakMap();
function regionIndexFor(cells) {
  let idx = regionIndexCache.get(cells);
  if (idx) return idx;
  idx = new Map();
  const entryFor = (base) => {
    let e = idx.get(base);
    if (!e) {
      e = { remainder: null, regions: [], ids: new Set() };
      idx.set(base, e);
    }
    return e;
  };
  for (const key of Object.keys(cells)) {
    const rPos = key.indexOf('#r:');
    if (rPos > 0) {
      const e = entryFor(key.slice(0, rPos));
      const id = key.slice(rPos + 3);
      e.regions.push({ id, cell: cells[key] });
      e.ids.add(id);
    } else if (key.endsWith('#rem')) {
      entryFor(key.slice(0, -4)).remainder = cells[key];
    }
  }
  regionIndexCache.set(cells, idx);
  return idx;
}

/** #2118 — does a kineme table entry play this kind, as its member or (a stack, a fading phrase pair) its second? */
const entryHasKind = (e, kind) => !!e && (e.kind === kind || (!!e.b && e.b.kind === kind));

/**
 * #2116 — the break-up vector for a region whose pivot sits (lx, ly) from the mark's centre (mark-local, already scaled):
 * the unit direction rotated by the mark's rotation (co, si = its cos / sin) times the mark's box side, in scene units.
 * A pivot within 1 unit of the centre has no direction, so it takes the hashed angle 2*pi*phase (never random).
 */
export function breakVector(lx, ly, co, si, it, phase) {
  const box = 100 * Math.max(it.scaleX, it.scaleY);
  const len = Math.hypot(lx, ly);
  const [ux, uy] = len < 1 ? [Math.cos(2 * Math.PI * phase), Math.sin(2 * Math.PI * phase)] : [lx / len, ly / len];
  return [(ux * co - uy * si) * box, (ux * si + uy * co) * box];
}

/**
 * #1433 (R2) — pack-time region expansion. A mark whose asset the
 * contract's regionAnim governs expands, in place, into a remainder
 * instance (the mark minus its regions — it keeps the mark's own
 * kineme, transform and flags) plus one ordinary instance per region:
 * the region's cell, the mark's transform applied first, origin (the
 * kineme pivot) on the region centroid. A region the governor selected
 * (slot > 0 in regionAnim.assets) carries its own kineme slot + the
 * seed-hash phase of (asset id, region id); every other region
 * inherits the mark's kineme, so the mark still moves as one body.
 *
 * Fail-closed, like Spine B: an asset whose region cells are missing
 * or incomplete (or whose assignment names a region the bake doesn't
 * have) keeps the single-quad path — the mark always draws complete.
 * When nothing expands, the ORIGINAL array is returned untouched.
 */
function expandRegionInstances(instances, cells, regionAnim, kinemeTable = null, frameInk = null) {
  const idx = regionIndexFor(cells);
  if (!idx.size) return instances;
  const assets = regionAnim.assets || {};
  let out = null; // lazy: no expansion anywhere -> the caller's array, untouched
  for (let i = 0; i < instances.length; i++) {
    const it = instances[i];
    const assignment = assets[it.asset];
    // #2104 Q2: the combo is keyed by the instance's EFFECTIVE ink, so a
    // stroke-only mark under a standing world finds the cells the stills
    // bake made for the world's ink (the live path keys cells by asset and
    // falls back exactly as before).
    const combo = `${it.asset}|${effectiveInk(it, frameInk)}|${it.accent}`;
    const base = cells[combo] ? combo : cells[it.asset] ? it.asset : null;
    const entry = assignment && base ? idx.get(base) : null;
    const complete =
      entry &&
      entry.remainder &&
      entry.regions.length &&
      entry.regions.every((r) => r.cell.geo) &&
      Object.keys(assignment).every((id) => entry.ids.has(id));
    if (!complete) {
      if (out) out.push(it);
      continue;
    }
    if (!out) out = instances.slice(0, i);
    out.push({ ...it, _cell: entry.remainder });
    // The mark's affine, applied to the region centroid: local vector
    // (pivot - box centre) * scale, rotated by the mark's rotation
    // (the shader's own convention), translated to the mark's origin.
    const th = (it.rotation * Math.PI) / 180;
    const co = Math.cos(th),
      si = Math.sin(th);
    const bend = regionAnim.bend?.[it.asset];
    for (const r of entry.regions) {
      const geo = r.cell.geo;
      const slot = assignment[r.id] || 0;
      // #1435 (R4) — the bend: a selected stroke region (the contract's
      // bend map carries its slice count) expands into SLICES along its
      // length instead of one instance. Each slice is an ordinary region
      // instance — a sub-window of the region's own cell (cellUvWindow's
      // even split, the C-wire math), its pivot on the slice centre, the
      // region's kineme slot — with the phase stepped 1/N per slice, so
      // the kineme's wave travels along the stroke and the stroke
      // articulates. Only the stroke's own pixels subdivide: the region
      // cell holds nothing else (R1's partition), and every other region
      // of the mark takes the single-instance path below, untouched.
      const slices = slot > 0 && bend && Number.isInteger(bend[r.id]) && bend[r.id] >= 2 ? bend[r.id] : 0;
      if (slices) {
        const basePhase = kinemePhase(it.asset, r.id);
        const alongX = geo.sx >= geo.sy; // the cell rect's long axis
        for (let j = 0; j < slices; j++) {
          const fc = (j + 0.5) / slices - 0.5; // slice centre, -0.5..0.5 along the axis
          const sGeo = alongX
            ? { px: geo.px + fc * 199.5 * geo.sx, py: geo.py, sx: geo.sx / slices, sy: geo.sy }
            : { px: geo.px, py: geo.py + fc * 199.5 * geo.sy, sx: geo.sx, sy: geo.sy / slices };
          const sCell = alongX
            ? { ...r.cell, ...cellUvWindow(r.cell, j, slices), geo: sGeo }
            : {
                ...r.cell,
                geo: sGeo,
                v0: r.cell.v0 + ((r.cell.v1 - r.cell.v0) * j) / slices,
                v1: r.cell.v0 + ((r.cell.v1 - r.cell.v0) * (j + 1)) / slices,
              };
          const lx = (sGeo.px - 50) * it.scaleX;
          const ly = (sGeo.py - 50) * it.scaleY;
          out.push({
            ...it,
            _cell: sCell,
            x: it.x + lx * co - ly * si,
            y: it.y + lx * si + ly * co,
            scaleX: it.scaleX * sGeo.sx,
            scaleY: it.scaleY * sGeo.sy,
            kineme: slot,
            kinemePhase: (basePhase + j / slices) % 1,
          });
        }
        continue;
      }
      const lx = (geo.px - 50) * it.scaleX;
      const ly = (geo.py - 50) * it.scaleY;
      const placed = {
        ...it,
        _cell: r.cell,
        x: it.x + lx * co - ly * si,
        y: it.y + lx * si + ly * co,
        scaleX: it.scaleX * geo.sx,
        scaleY: it.scaleY * geo.sy,
        kineme: slot > 0 ? slot : it.kineme,
        kinemePhase: slot > 0 ? kinemePhase(it.asset, r.id) : it.kinemePhase,
      };
      // #2116 — a SELECTED scatter region carries its break-up vector: the mark-centre -> region-pivot direction in scene
      // units (the mark's own rotation applied, y-down) x the mark's box side. Only scatter slots get one, so every other
      // instance packs exactly the zeros it packed before.
      // (#2118: a fading phrase pair may carry the scatter as its second member)
      if (
        slot > 0 &&
        (entryHasKind(kinemeTable && kinemeTable[slot - 1], KINEME_KINDS.scatter) ||
          entryHasKind(kinemeTable && kinemeTable[slot - 1], KINEME_KINDS.assemble)) // #2116: assemble flies out along the same vector
      ) {
        placed.brk = breakVector(lx, ly, co, si, it, kinemePhase(it.asset, r.id));
      }
      // #2116 — orbit sizes its circle by the MARK's box, which a region instance (it carries the region's own scale) cannot
      // know: an orbit piece carries the box side in the vector's x. That covers a selected orbit region and a region that
      // inherits a whole-mark orbit, so the mark still circles as one body. The remainder keeps the mark's scale: it needs none.
      const effSlot = placed.kineme;
      if (effSlot > 0 && entryHasKind(kinemeTable && kinemeTable[effSlot - 1], KINEME_KINDS.orbit)) {
        placed.brk = [100 * Math.max(Math.abs(it.scaleX), Math.abs(it.scaleY)), 0];
      }
      out.push(placed);
    }
  }
  return out || instances;
}

/** Floats per instance in the quad VBO (#2116: 51 — the break-up vector's two appended to the 49; #2010 P3: 49 — the distortion channel's four appended to the 45). */
export const INSTANCE_STRIDE = 51;

/**
 * #2104 Q2 — the ONE effective-ink decision every colour seam in this file
 * shares: while a world stands (frameInk), an instance whose asset paints
 * its ink slot with strokes only takes the world's ink — for the packed
 * tint AND the baked-combo cell key alike, so the live mask path and the
 * stills bake path can never disagree. Every other instance (fills, mixed
 * paintings per Q1, accent lines per Q3) keeps its dealt tint; a null
 * frameInk (no world) is the dealt tint, always.
 */
const effectiveInk = (it, frameInk) => (frameInk && isStrokeOnlyInkAsset(it.asset) ? frameInk : it.tint);

/**
 * #2645 — which optional QUAD_FS branches can this instanced draw enter?
 * A bit per shaders.mjs QUAD_FEATURES, read from the same inputs the shader
 * tests:
 *   sun     u_sun.w > 0.5           ← sun truthy
 *   hands   u_hands.y > 0.0         ← hands.open
 *   plate / wash / stipple          ← some a_plate == 1 / 2 / 3 (QUAD_VS: v_plate = a_plate == 1.0, ...)
 *   eng     v_engP.x > 1.5          ← some a_engP.x not <= 1
 *   grow    v_engP.x < -0.5         ← some a_engP.x < 0
 *   dist    v_dist.y + v_dist.z > 0 ← some a_dist.y or a_dist.z not <= 0
 *   film    u_film > 0.5            ← the frame's filmOn (#2794)
 *   texel   the baked path's decode ← filmOn, and not a live tint atlas (u_liveTint)
 * A clear bit is a proof that no fragment of the draw enters that branch
 * (NaN and any doubt set the bit), so the variant without it renders the
 * full shader's output bit for bit. The test-only `__KC_QUAD_LEAN_OFF`
 * (inert in production) returns every bit, so a probe can A/B the two.
 */
export const QUAD_LEAN_OFFSETS = Object.freeze({ plate: 24, engCount: 41, melt: 46, tear: 47 });
const QBIT = Object.fromEntries(QUAD_FEATURES.map((f, i) => [f, 1 << i]));
export function quadFeatureMask(data, sun, hands, film = false, liveTint = false) {
  if (typeof globalThis !== 'undefined' && globalThis.__KC_QUAD_LEAN_OFF === true) return QUAD_FEATURE_ALL;
  let m = 0;
  if (sun) m |= QBIT.sun;
  if (film) m |= QBIT.film; // #2794: u_film = filmOn ? 1 : 0 — off compiles FILM out
  if (film && !liveTint) m |= QBIT.texel;
  const open = (hands && hands.open) || 0; // the uniform's own reading (u_hands.y = hands.open || 0)
  if (!(open <= 0)) m |= QBIT.hands;
  const { plate, engCount, melt, tear } = QUAD_LEAN_OFFSETS;
  for (let o = 0; o + INSTANCE_STRIDE <= data.length; o += INSTANCE_STRIDE) {
    const code = data[o + plate];
    if (code === 1) m |= QBIT.plate;
    else if (code === 2) m |= QBIT.wash;
    else if (code === 3) m |= QBIT.stipple;
    else if (code === CHROME_BODY_CODE) m |= QBIT.chrome;
    if (!(data[o + engCount] <= 1)) m |= QBIT.eng;
    if (!(data[o + engCount] >= 0)) m |= QBIT.grow;
    if (!(data[o + melt] <= 0) || !(data[o + tear] <= 0)) m |= QBIT.dist;
  }
  return m;
}

export function packInstanceData(instances, cells, alphaScale = 1, cellFrame = null) {
  // Spine B (#388): skip instances whose cells[comboKey] is missing instead
  // of throwing. Do not invent UVs; new combos simply do not draw until baked.
  if (!instances || instances.length === 0 || !cells) return new Float32Array(0);
  // #2104 Q2 — the standing world's ink, when the caller rides it on the frame
  // (the renderer does, only while a world stands). The contract instance
  // itself is never touched — its tint stays the dealt colour — and the
  // accent floats never move (Q3).
  const frameInk = cellFrame && typeof cellFrame.ink === 'string' && cellFrame.ink ? cellFrame.ink : null;
  // #1433 (R2): region expansion (above). Only when the caller supplies
  // the frame's region state and it is not the collapse shed — the shed
  // and every pre-R2 caller take the exact single-quad path below.
  let list = instances;
  if (cellFrame && cellFrame.regions && !cellFrame.regions.shed) {
    list = expandRegionInstances(instances, cells, cellFrame.regions, cellFrame.kinemes, frameInk);
  }

  // 49 floats/instance (196-byte stride; 45/180 until #2010 P3): (x,y,sx,sy) (rot,opacity,u0,v0)
  // (u1,v1,vx,vy) (inkR,inkG,inkB,accR) (accG,accB,kineme,kinemePhase) (glass)
  // (defX,defY,defAmt) (material body code) (material params x4)
  // (engraving joints A x4) (engraving joints B x4) (engraving joints C x4)
  // (engraving params x4).
  // #781: kineme 0 = still (exactly the old zeros).
  // #1129 PR2: glass is 1 for glass-voice instances (soft bevel), else 0.
  // #1410: deform is the impact squash (axis + amount); absent reads 0 =
  // round, exactly the old quad.
  // #1548: the tail float was appended for plate (1 = plate-material
  // instance, the radial ink ramp) so every earlier offset is unchanged.
  // #1549: the same tail float now carries the material BODY CODE —
  // 0 flat, 1 plate, 2 wash, 3 stipple — decoded in QUAD_VS. The stride,
  // the attribute pointer and every earlier offset are unchanged, so
  // plate (1) and flat (0) pack bit-identically to M2.
  // #1585 (Materials M4): four param floats appended after the body
  // code (the M2 append pattern — every earlier offset unchanged).
  // The body's own reading: plate (cx, cy, radius, 0), wash
  // (strength, spread, 0, 0), stipple (dotScale, 0, 0, 0). An
  // instance whose contract carries no `mat` (its Look never moved
  // the knobs) packs the leaves' shipped defaults, so the shader
  // reads the pre-M4 constants for it, bit for bit.
  // Phase 2 S4: sixteen engraving floats appended after the M4 params
  // (the same append pattern — every earlier offset unchanged): the
  // spine joints in the body item's quad frame (3 x vec4) and the
  // finish params (count, spacing, width, strength). An instance whose
  // contract carries no `engrave` packs zeros there (the buffer is
  // zero-initialised), the shader's count reads 0, and the engraving
  // branch never enters — the pre-S4 quad, bit for bit.
  const maxLen = list.length;
  const buf = new Float32Array(maxLen * INSTANCE_STRIDE);
  let o = 0;
  for (let i = 0; i < maxLen; i++) {
    const it = list[i];
    // Spine D: fallback supports both live (R/G mask per asset) and offline (baked combos)
    // #1433: an expanded region/remainder instance carries its resolved cell.
    // #2104 Q2: the combo key carries the EFFECTIVE ink, matching the stills bake.
    const effInk = effectiveInk(it, frameInk);
    const cell = it._cell || cells[`${it.asset}|${effInk}|${it.accent}`] || cells[it.asset];
    if (!cell) continue; // Spine B: skip missing instance, never throw
    let u0 = cell.u0,
      v0 = cell.v0,
      u1 = cell.u1,
      v1 = cell.v1;
    // #1431 KINEME C — a strip asset's UV window steps through its baked
    // frames: when the caller supplies the frame clock (the renderer
    // always does), the strip table is authoritative for strip assets —
    // cellIndexAt picks the cell from motion time, cellUvWindow rewrites
    // the UVs. Shed pins cell 0 (the canonical frame). Callers without a
    // clock (every pre-#1431 caller) never consult the table, so their
    // packed output is byte-identical to before. Non-strip assets fall
    // through untouched.
    // GROW and WAVE (gl/growLaw.mjs): a mark that draws itself holds its first cell and waves in the shader. That goes for
    // the squiggle a world boils too: its first frame is half as long as the others, so the boil made it jump in length.
    const own =
      cellFrame && cellFrame.grow && !it.engrave && isGrowMark(it.asset, cellFrame.grow.law)
        ? growWords(it, markSeed(it), cellFrame.grow, cellFrame.growCell(it.asset), it._cell?.geo)
        : cellFrame && cellFrame.count && !it.engrave && !it._cell && isCountMark(it.asset, cellFrame.count.law)
          ? cellFrame.countChars(countWords(it.asset, cellFrame.count))
          : null;
    const stripK = cellFrame && stripFramesFor(it.asset) ? getCellKineme(ASSET_CELL_KINEME[it.asset]) : null;
    if (stripK) {
      // #2104 step 4 (§10 ruling 4) — the cell library's LINE-BOIL runs on the standing
      // world's boil clock instead of its own library period, while a world stands: the
      // boil step picks the cell (shed still parks on cell 0, the canonical frame). Every
      // other strip kineme keeps its period; no boil on the frame → the period path,
      // byte-identical to before.
      const idx =
        stripK.id === 'line-boil' && cellFrame.boilFps
          ? cellFrame.shed || own
            ? 0
            : boilStep(cellFrame.motionTime, cellFrame.boilFps) % stripK.cells
          : cellIndexAt(cellFrame.motionTime, {
              // BC3 (#2815): the contract says which table; a frame without the mark keeps the old periods
              period: cellPeriodForLaw(stripK, cellFrame.noteCells ? NOTE_PERIOD_LAW : 0),
              cells: stripK.cells,
              shed: !!cellFrame.shed || !!own,
            });
      const win = cellUvWindow(cell, idx, stripK.cells);
      u0 = win.u0;
      v0 = win.v0;
      u1 = win.u1;
      v1 = win.v1;
    } else if (it.cellIndex != null && it.cellCount > 1) {
      const n = it.cellCount;
      const i = Math.max(0, Math.min(n - 1, it.cellIndex | 0));
      const w = (u1 - u0) / n;
      u0 = u0 + w * i;
      u1 = u0 + w;
    }
    buf[o] = it.x;
    buf[o + 1] = it.y;
    buf[o + 2] = it.scaleX;
    buf[o + 3] = it.scaleY;
    buf[o + 4] = it.rotation;
    buf[o + 5] = it.opacity * alphaScale;
    buf[o + 6] = u0;
    buf[o + 7] = v0;
    buf[o + 8] = u1;
    buf[o + 9] = v1;
    buf[o + 10] = it.vx || 0;
    buf[o + 11] = it.vy || 0;
    const ink = hexToRgb(effInk);
    const acc = hexToRgb(it.accent);
    buf[o + 12] = ink[0];
    buf[o + 13] = ink[1];
    buf[o + 14] = ink[2];
    buf[o + 15] = acc[0];
    buf[o + 16] = acc[1];
    buf[o + 17] = acc[2];
    buf[o + 18] = it.kineme || 0;
    buf[o + 19] = it.kinemePhase || 0;
    buf[o + 20] = it.glass ? 1 : 0; // #1129 PR2: missing flag (old producers) reads 0 = enamel
    const df = it.deform; // #1410: [axisX, axisY, amount]; missing (old producers) reads 0 = round
    buf[o + 21] = df ? df[0] : 0;
    buf[o + 22] = df ? df[1] : 0;
    buf[o + 23] = df ? df[2] : 0;
    buf[o + 24] = it.chrome ? CHROME_BODY_CODE : it.plate ? 1 : it.wash ? 2 : it.stipple ? 3 : 0; // #1548/#1549/#2767: material body code; missing flags read 0 = flat ink
    // #1585: the body's M4 params (see the stride note above). `mat`
    // rides the contract only when the Look moved a knob; absent, the
    // body code selects the shipped defaults.
    const mat = it.mat;
    if (buf[o + 24] === 1) {
      buf[o + 25] = mat ? mat[0] : PLATE_GEO_DEFAULTS.cx;
      buf[o + 26] = mat ? mat[1] : PLATE_GEO_DEFAULTS.cy;
      buf[o + 27] = mat ? mat[2] : PLATE_GEO_DEFAULTS.radius;
      buf[o + 28] = 0;
    } else if (buf[o + 24] === 2) {
      buf[o + 25] = mat ? mat[0] : WASH_PARAM_DEFAULTS.strength;
      buf[o + 26] = mat ? mat[1] : WASH_PARAM_DEFAULTS.spread;
      buf[o + 27] = 0;
      buf[o + 28] = 0;
    } else if (buf[o + 24] === 3) {
      buf[o + 25] = mat ? mat[0] : STIPPLE_DOT_SCALE;
      buf[o + 26] = 0;
      buf[o + 27] = 0;
      buf[o + 28] = 0;
    } else {
      buf[o + 25] = 0;
      buf[o + 26] = 0;
      buf[o + 27] = 0;
      buf[o + 28] = 0;
    }
    // The fourth material float is spare in every body: it carries the mark's own number (gl/markSeed.mjs), only when the
    // frame asks for it. 0 = the shader hashes the position, as it always did.
    if (cellFrame && cellFrame.ownSeeds) buf[o + 28] = markWord(it);
    // Phase 2 S4: the engraving block (engine/engraveBody.mjs). Absent
    // (the common case) the sixteen floats stay zero — exactly the old
    // tail — because the buffer is zero-initialised and nothing writes.
    const eg = it.engrave;
    if (Array.isArray(eg)) {
      for (let k = 0; k < 16; k++) buf[o + 29 + k] = eg[k] || 0;
    } else if (own) {
      for (let k = 0; k < 16; k++) buf[o + 29 + k] = own[k];
    }
    // #2010 P3: the shared distortion channel — [shear, melt, tear, seed] appended after the engraving block (the
    // same append pattern: every earlier offset unchanged). Absent (the common case) the four floats stay zero and
    // both shader branches are gated off: the old quad, bit for bit.
    const ds = it.distort;
    if (Array.isArray(ds)) {
      buf[o + 45] = ds[0] || 0;
      buf[o + 46] = ds[1] || 0;
      buf[o + 47] = ds[2] || 0;
      buf[o + 48] = ds[3] || 0;
    }
    // #2116: the break-up vector (a_brk) — a scatter region's home-to-centroid direction x its mark's box side, scene units;
    // an orbit region's (mark box side, 0). Absent (every other instance) the two floats stay zero.
    const bk = it.brk;
    if (Array.isArray(bk)) {
      buf[o + 49] = bk[0] || 0;
      buf[o + 50] = bk[1] || 0;
    }
    o += INSTANCE_STRIDE;
  }
  if (o === 0) return new Float32Array(0);
  if (o === buf.length) return buf;
  return buf.subarray(0, o);
}

function createRendererBase(canvas, { alpha = false, isLive = false } = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error('[gl] WebGL2 not available');
  if (!gl.getExtension('EXT_color_buffer_float')) {
    throw new Error('[gl] EXT_color_buffer_float not available');
  }

  const progs = {};
  for (const def of RENDERER_PROGRAMS) {
    progs[def.key] = buildProgramChecked(gl, def.vs, def.fs, {
      name: def.name,
      vsFile: def.vsFile,
      fsFile: def.fsFile,
    });
    // Uniform gate (#193 second pass): the shader may only declare
    // uniforms the renderer uploads. A mismatch throws here — naming the
    // program and file — instead of failing silently mid-render.
    auditProgramChecked(gl, progs[def.key], def.uniforms, {
      name: def.name,
      file: 'shaders.mjs',
    });
  }
  const quadProg = progs.quad;
  const quadProgFull = quadProg; // #2645: drawInstances shadows quadProg with the variant it picks
  // #2645 — the lean quad variants (shaders.mjs quadFsVariant): the same
  // vertex stage, the optional fragment branches a draw cannot reach compiled
  // out. Built on first use per feature mask and cached; not registry
  // programs (each is quad minus code a draw has proved it cannot reach), so
  // each carries quad's uniform list through the same build + audit. A failed
  // build caches null and that mask draws with quad exactly as before.
  const quadDef = RENDERER_PROGRAMS.find((d) => d.key === 'quad');
  const quadVariants = new Map(); // feature mask -> program | null
  function quadProgFor(mask) {
    if (mask === QUAD_FEATURE_ALL) return quadProgFull;
    if (quadVariants.has(mask)) return quadVariants.get(mask) || quadProgFull;
    let p = null;
    try {
      p = buildProgramChecked(gl, quadDef.vs, quadFsVariant(mask), {
        name: `quad~${mask}`,
        vsFile: quadDef.vsFile,
        fsFile: 'shaders.mjs:quadFsVariant',
      });
      // Branches compiled out take their uniforms with them: audit only what the variant still declares.
      auditProgramChecked(
        gl,
        p,
        quadDef.uniforms.filter((n) => gl.getUniformLocation(p, n) !== null),
        { name: `quad~${mask}`, file: 'shaders.mjs' },
      );
    } catch (e) {
      console.warn(`[gl] quad variant ${mask} unavailable — its draws use the full quad shader:`, e);
      if (p) gl.deleteProgram(p);
      p = null;
    }
    quadVariants.set(mask, p);
    return p || quadProgFull;
  }
  const fieldProg = progs.fieldBody; // #2178
  const trailProg = progs.trailLine; // teamLab TL4.2 (#2743)
  const glowProg = progs.glowHalo; // GARDEN (#2842)
  // #2795: the STBN mask, uploaded once beside the resolve resources and
  // bound at unit 1 by every resolve draw (gl/stbn.mjs owns the layout).
  const stbnTex = createStbnTexture(gl);
  // #2794 FILM — the lean (FILM-off) composite and resolve (shaders.mjs COMPOSITE_FS_LEAN, resolveFs.mjs
  // RESOLVE_FS_LEAN: every u_film test read as its constant at u_film = 0). Software GL pays for every branch body,
  // taken or not, so FILM-off frames draw with these; a FILM-on frame swaps the full registry programs back in
  // (selectFilmProgs, from renderFrameInto). Built once through the same checked build + audit; a failed build keeps
  // the full program, exactly as before.
  const compFull = progs.composite;
  const resFull = progs.resolve;
  const buildFilmLean = (key, fs, kind = 'lean') => {
    const def = RENDERER_PROGRAMS.find((d) => d.key === key);
    let p = null;
    try {
      p = buildProgramChecked(gl, def.vs, fs, { name: `${def.name}~${kind}`, vsFile: def.vsFile, fsFile: def.fsFile });
      auditProgramChecked(
        gl,
        p,
        def.uniforms.filter((n) => gl.getUniformLocation(p, n) !== null),
        { name: `${def.name}~lean`, file: def.fsFile },
      );
    } catch (e) {
      console.warn(`[gl] lean ${key} unavailable — FILM-off frames use the full ${key} shader:`, e);
      if (p) gl.deleteProgram(p);
      p = null;
    }
    return p;
  };
  const compLean = buildFilmLean('composite', COMPOSITE_FS_LEAN) || compFull;
  const resLean = buildFilmLean('resolve', RESOLVE_FS_LEAN) || resFull;
  // FILM's curve on its own, for a frame that FXAA smooths afterwards (resolveFs.mjs FILM_DISPLAY_FS).
  const filmDispProg = buildFilmLean('resolve', FILM_DISPLAY_FS);
  // #2799: the same two FILM programs for a P3 canvas, and an sRGB picture written in P3 numbers. Built when a frame first
  // asks, so a screen without P3 never compiles them. null = not to be had, and the stage stays in sRGB.
  const wideProgs = {};
  function wideProg(key) {
    if (!(key in wideProgs)) {
      wideProgs[key] = buildFilmLean(
        'resolve',
        key === 'curve'
          ? wideFold(FILM_DISPLAY_FS, 'FILM_DISPLAY_FS')
          : key === 'whole'
            ? wideFold(RESOLVE_FS, 'RESOLVE_FS')
            : TO_P3_FS,
        `p3-${key}`,
      );
    }
    return wideProgs[key];
  }
  let filmDispT = null; // its target, made on the first such frame
  function freeFilmDisplay() {
    if (!filmDispT) return;
    gl.deleteTexture(filmDispT.tex);
    gl.deleteFramebuffer(filmDispT.fb);
    filmDispT = null;
  }
  /** The frame as the viewer sees it, encoded, when that is worth a pass of its own; null = resolve it whole. */
  function filmDisplay(tex, w, h, opts, prog = filmDispProg) {
    const faked = (opts.fake || []).some((v) => v > 0);
    // `whole`: how stbnResolve.selfcheck.mjs asks for the one-pass resolve, to compare the two
    if (!filmOn || !opts.fxaa || faked || opts.whole || !prog || resLean === resFull) return null;
    if (!filmDispT || filmDispT.w !== w || filmDispT.h !== h) {
      freeFilmDisplay();
      filmDispT = makeTarget(gl, w, h, true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, filmDispT.fb);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.uniform1i(U(prog, 'u_src'), bindTex(0, tex));
    gl.uniform1f(U(prog, 'u_exposure'), resolveGain(opts));
    drawFullscreen(prog);
    return filmDispT;
  }
  let compProg = compLean;
  let resProg = resLean;
  progs.composite = compProg;
  progs.resolve = resProg;
  const copyProg = progs.copy;
  const rotcopyProg = progs.rotcopy;

  // FX chain execution lives in the JS↔GL bridge (#194): programs compile
  // once, uniform uploads are dirty-checked, targets are bridge-owned.
  const bridge = createBridge(gl, canvas, { width: 2, height: 2, dpr: 1 });
  registerBuiltinEffects(bridge);
  registerFxShaders(bridge, gl); // Phase-2 template effects (#188): displace, tear, scanlines, solarize, edge
  registerMathShaders(bridge, gl); // #1010: twelve tier-3 tone ops on the same contract

  const U = createUniformLocator(gl); // #1665: locations fetched once per (program, name), not per pass

  // Fullscreen quad (two triangles via TRIANGLE_STRIP).
  const fullVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  // Instanced quad corners + instance buffer.
  const cornerVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const instVbo = gl.createBuffer();
  // Spine G: capped, reused instance buffer. drawInstances is called many
  // times a frame (normal batches, mask bakes, one isolated draw per
  // non-normal-blend item) — bufferData() reallocates driver storage on
  // every call; bufferSubData() into a buffer sized once (grown on demand)
  // does not.
  let instCapacityBytes = 0;

  // #2183 WS4 — split-stream upload: per persistent slot, a dynamic VBO (15 floats/item, re-sent every draw) and a
  // static VBO (36 floats/item, re-sent only where the bytes changed — see gl/instanceStreams.mjs). Slots are the
  // draw ordinals of a frame, so the frame's big batch keeps the same buffers frame after frame. Small draws (the
  // one-item isolated blends, mask bakes) stay on the legacy whole-array path: their uploads are tiny and a slot
  // per one-off draw would only churn buffers.
  const STREAM_MIN_ITEMS = 16;
  const STREAM_MAX_SLOTS = 6;
  let instanceStreamsOn = false; // default OFF until measured on stage hardware (PR body); window.__kcInstanceStreams flips it
  const streamSlots = [];
  let streamCursor = 0;
  function streamSlotFor(ordinal) {
    const i = Math.min(ordinal, STREAM_MAX_SLOTS - 1);
    let sl = streamSlots[i];
    if (!sl) {
      sl = { dynVbo: gl.createBuffer(), statVbo: gl.createBuffer(), dynCap: 0, statCap: 0, plan: createStreamSlot() };
      streamSlots[i] = sl;
    }
    return sl;
  }
  // Debug/QA handle (like __uploadMeter): the A/B pixel proof flips this between renders.
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, '__kcInstanceStreams', {
      configurable: true,
      get: () => ({ on: instanceStreamsOn }),
      set: (v) => {
        instanceStreamsOn = !!(v && v.on);
      },
    });
  }

  function drawFullscreen(prog) {
    gl.bindBuffer(gl.ARRAY_BUFFER, fullVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(0);
  }

  function bindTex(unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  }

  /**
   * #2038 — draw srcTex into dstTarget turned by `deg` degrees
   * CLOCKWISE about the frame centre, as the stage sees it (the
   * stratumRotation law: a stratum's own contribution renders in a
   * frame rotated by its detent). The sample field turns against the
   * image, and the v axis flips between canvas UV (y-down) and GL
   * texture space (y-up: v_cuv.y = 1 − stageY) — the two flips
   * compose so the pair below is (cos, +sin): with it, a mark right
   * of centre lands BELOW centre at +90°, the same clockwise the
   * CPU rotateItems performs (verified against a standalone GL
   * harness driving this exact shader + uniform pair through the
   * paint → turn → present chain).
   *
   * The turn itself is a PIXEL-SPACE rotation: u_res carries the
   * destination size in px, the shader rotates pixel offsets about
   * the centre and scales back — exactly the law
   * stratumRotation.rotatePoint applies to content marks on stage
   * pixels, so a texture-path stratum lands at the same angle and
   * the same radius as a CPU-path stratum at the same detent, on
   * any aspect. (The first build rotated normalized UV instead;
   * on a non-square frame that squashes the angle — QA measured a
   * 15° detent landing at 10.6° on a 1000×700 stage — and is not
   * rigid at 90°. The strataRebuild selfcheck pins the shader's
   * transcription against rotatePoint on non-square frames.)
   * Callers run this only while a rotation detent is non-zero, so the
   * unrotated frame never pays for it and stays byte-identical.
   */
  function rotateCopy(srcTex, dstTarget, deg) {
    const rad = (deg * Math.PI) / 180;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fb);
    gl.viewport(0, 0, dstTarget.w, dstTarget.h);
    gl.disable(gl.BLEND);
    gl.useProgram(rotcopyProg);
    gl.uniform1i(U(rotcopyProg, 'u_src'), bindTex(0, srcTex));
    gl.uniform2f(U(rotcopyProg, 'u_rot'), Math.cos(rad), Math.sin(rad));
    gl.uniform2f(U(rotcopyProg, 'u_res'), dstTarget.w, dstTarget.h);
    drawFullscreen(rotcopyProg);
  }

  /** Mix srcTex into dstTarget: `amount` 0 leaves the target, 1 is the source (both premultiplied). */
  function mixInto(srcTex, dstTarget, amount) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fb);
    gl.viewport(0, 0, dstTarget.w, dstTarget.h);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendColor(0, 0, 0, amount);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.useProgram(copyProg);
    gl.uniform1i(U(copyProg, 'u_src'), bindTex(0, srcTex));
    drawFullscreen(copyProg);
    gl.disable(gl.BLEND);
  }

  /**
   * Composite srcTex over dstTex (ping-pong): reads dstRead, writes dstWrite.
   * blend: blend id from blendIdFor(); opacity: group opacity; clip: [x0,y0,x1,y1] or null.
   * mask: { tex, mode: 'alpha'|'luma', invert } or null — a layer matte (#189).
   * hueRotate: degrees from layer.layout.hueRotate (0 = off) — hue-rotation
   *   color matrix in the shader (#262).
   */
  function composite(
    prog,
    u,
    srcTex,
    dstRead,
    dstWrite,
    blend,
    opacity,
    clip,
    mask = null,
    hueRotate = 0,
    soak = false,
    srcFilm = false, // #2794: src still holds encoded bytes (pattern texture)
  ) {
    // FILM converts in here only around a blend mode, a hue turn, a luma matte and an encoded source. Without any of them
    // the two programs draw the same pixels, and the lean one does not pay for the conversions.
    if (prog === compFull && !blend && !Number(hueRotate) && !srcFilm && mask?.mode !== 'luma') {
      prog = compLean;
      u = compULean;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstWrite.fb);
    gl.viewport(0, 0, dstWrite.w, dstWrite.h);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.uniform1i(u.u_src, bindTex(0, srcTex));
    gl.uniform1i(u.u_dst, bindTex(1, dstRead.tex));
    gl.uniform1i(u.u_blend, blend);
    gl.uniform1f(u.u_opacity, opacity);
    if (clip) {
      gl.uniform4f(u.u_clip, clip[0], clip[1], clip[2], clip[3]);
      gl.uniform1f(u.u_clipOn, 1);
    } else {
      gl.uniform1f(u.u_clipOn, 0);
    }
    // Matte: bind a real texture even when off (the sampler must be valid).
    gl.uniform1i(u.u_mask, bindTex(2, mask ? mask.tex : dstRead.tex));
    gl.uniform1f(u.u_maskOn, mask ? 1 : 0);
    gl.uniform1i(u.u_maskMode, mask && mask.mode === 'luma' ? 1 : 0);
    gl.uniform1f(u.u_maskInvert, mask && mask.invert ? 1 : 0);
    // Hue rotation (#262): branch-gated in the shader so hueRotate=0 is
    // pixel-identical to the pre-#262 path (identity matrix, no arithmetic).
    const hue = Number(hueRotate) || 0;
    gl.uniform1f(u.u_hueOn, hue ? 1 : 0);
    gl.uniformMatrix3fv(u.u_hueMat, false, hue ? hueRotateMatrix(hue) : HUE_IDENTITY);
    // Strata soak (#1814): the field packs bind on their own units for
    // a WET-flagged layer while a field is served; otherwise dummies
    // bind (the matte discipline) and u_soakOn stays 0 — the shader
    // branch never runs and the composite is byte-identical.
    const soakOn = !!(soak && soakField);
    gl.uniform1i(u.u_soakMask, bindTex(3, soakOn ? soakMaskTex : dstRead.tex));
    gl.uniform1i(u.u_soakVel, bindTex(4, soakOn && soakField.vel ? soakVelTex : dstRead.tex));
    gl.uniform1i(u.u_soakPig, bindTex(5, soakOn && soakField.pig ? soakPigTex : dstRead.tex));
    gl.uniform1f(u.u_soakOn, soakOn ? 1 : 0);
    gl.uniform1f(u.u_soakPigOn, soakOn && soakField.pig ? 1 : 0);
    gl.uniform1f(u.u_soakAmt, soakOn ? soakField.amount : 0);
    const sg = soakOn ? soakField.ground : [0, 0, 0];
    gl.uniform3f(u.u_soakGround, sg[0], sg[1], sg[2]);
    gl.uniform2f(
      u.u_soakVelScale,
      soakOn ? (soakField.velPack * WET_SOAK.smear) / sceneW : 0,
      soakOn ? (soakField.velPack * WET_SOAK.smear) / sceneH : 0,
    );
    // #2794 FILM gates: blend convert-around + pattern decode. Both 0
    // on the pre-FILM path, where the shader never converts.
    gl.uniform1f(u.u_film, filmOn ? 1 : 0);
    gl.uniform1f(u.u_srcFilm, srcFilm && filmOn ? 1 : 0);
    drawFullscreen(prog);
  }
  const compUFor = (compProg) => ({
    u_src: U(compProg, 'u_src'),
    u_dst: U(compProg, 'u_dst'),
    u_blend: U(compProg, 'u_blend'),
    u_opacity: U(compProg, 'u_opacity'),
    u_clip: U(compProg, 'u_clip'),
    u_clipOn: U(compProg, 'u_clipOn'),
    u_mask: U(compProg, 'u_mask'),
    u_maskOn: U(compProg, 'u_maskOn'),
    u_maskMode: U(compProg, 'u_maskMode'),
    u_maskInvert: U(compProg, 'u_maskInvert'),
    u_hueOn: U(compProg, 'u_hueOn'),
    u_hueMat: U(compProg, 'u_hueMat'),
    u_soakOn: U(compProg, 'u_soakOn'),
    u_soakMask: U(compProg, 'u_soakMask'),
    u_soakVel: U(compProg, 'u_soakVel'),
    u_soakPig: U(compProg, 'u_soakPig'),
    u_soakPigOn: U(compProg, 'u_soakPigOn'),
    u_soakAmt: U(compProg, 'u_soakAmt'),
    u_soakGround: U(compProg, 'u_soakGround'),
    u_soakVelScale: U(compProg, 'u_soakVelScale'),
    u_film: U(compProg, 'u_film'),
    u_srcFilm: U(compProg, 'u_srcFilm'),
  });
  const compULean = compUFor(compLean);
  const compUFull = compLean === compFull ? compULean : compUFor(compFull);
  let compU = compULean;
  // #2794 — the frame's FILM state picks the stage pair: full programs while FILM is on, the lean ones while off.
  // `progs` is shared with the present/playback paths (b.progs), so they follow the same pick.
  function selectFilmProgs() {
    compProg = filmOn ? compFull : compLean;
    resProg = filmOn ? resFull : resLean;
    compU = filmOn ? compUFull : compULean;
    progs.composite = compProg;
    progs.resolve = resProg;
  }

  // #1183 — the contact shadow's programs go through the same checked build + uniform audit as the renderer's.
  const contactShadow = createContactShadow(gl, {
    buildProgram: (def) => {
      const p = buildProgramChecked(gl, FULL_VS, def.fs, {
        name: def.name,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: def.fsFile,
      });
      auditProgramChecked(gl, p, def.uniforms, { name: def.name, file: 'contactShadow.mjs' });
      return p;
    },
    drawFullscreen,
    bindTex,
  });

  // #2798 — the sun's soft shadows and bounce: the same checked build, compiled when a light first carries shade.
  const sunField = createSunField(gl, {
    buildProgram: (def) => {
      const p = buildProgramChecked(gl, FULL_VS, def.fs, {
        name: def.name,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: def.fsFile,
      });
      auditProgramChecked(gl, p, def.uniforms, { name: def.name, file: 'sunField.mjs' });
      return p;
    },
    drawFullscreen,
    bindTex,
  });

  // #2797 — the bevel's distance field: the same checked build, compiled at the first bake.
  const bevelField = createBevelField(gl, {
    buildProgram: (def) => {
      const p = buildProgramChecked(gl, FULL_VS, def.fs, {
        name: def.name,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: def.fsFile,
      });
      auditProgramChecked(gl, p, def.uniforms, { name: def.name, file: 'bevelField.mjs' });
      return p;
    },
    drawFullscreen,
    bindTex,
    sizeOf: (tex) => textureSizes.get(tex),
  });

  // #1411 — the coalescence finish's program goes through the same checked build + audit.
  const dishCoalesce = createCoalesceFinish(gl, {
    buildProgram: (def) => {
      const p = buildProgramChecked(gl, FULL_VS, def.fs, {
        name: def.name,
        vsFile: 'shaders.mjs:FULL_VS',
        fsFile: def.fsFile,
      });
      auditProgramChecked(gl, p, def.uniforms, { name: def.name, file: 'coalesceFinish.mjs' });
      return p;
    },
    drawFullscreen,
    bindTex,
  });

  /** Single fullscreen effect pass: reads srcTex, writes dstFb. */
  /** Draw instance list (Float32Array, 12 floats each) into the bound FBO. */
  // #594: the frame's sun, set by renderFrameInto from the contract (null = off).
  let sun = null;
  // #2794 FILM: the frame's colour space, set by renderFrameInto from
  // contract.film (absent = off). On: authored colour decodes to linear
  // on read and every 16F target holds linear light until the resolve
  // encodes once. Off: the pre-FILM encoded pipeline, byte-identical.
  let filmOn = false;
  // #2795: the frame's dither, set by renderFrameInto beside filmOn: FILM
  // selects STBN; a scene may also carry dither: 'stbn' directly. Off =
  // the 4×4 Bayer, byte-identical.
  let stbnOn = false;
  // The sun's authored sRGB colour, decoded for the linear pipeline.
  const sunColor = () => {
    if (!sun) return [1, 1, 1];
    return filmOn ? srgb2lin3(sun.color) : sun.color;
  };
  /** POOL (#594): its strength and the two colours it pools. #2796: under FILM the contract carries the palette's. */
  const poolUniforms = (p) => {
    const ink = sun?.poolInk ?? POOL_INK;
    const paper = sun?.poolPaper ?? POOL_PAPER;
    gl.uniform1f(U(p, 'u_pool'), sun ? sun.pool || 0 : 0);
    gl.uniform3fv(U(p, 'u_poolInk'), filmOn ? srgb2lin3(ink) : ink);
    gl.uniform3fv(U(p, 'u_poolPaper'), filmOn ? srgb2lin3(paper) : paper);
  };
  // #2767 (Loot CH1): per-Look chrome horizon and 5 palette stops, decoded to linear under FILM.
  let chromeCfg = null;
  const chromeStopsBuf = new Float32Array(15);
  const chromeUniforms = (p) => {
    const locH = U(p, 'u_chromeHorizon');
    const locS = U(p, 'u_chromeStops');
    if (locH === null && locS === null) return;
    const h = Number.isFinite(chromeCfg?.horizon) ? chromeCfg.horizon : CHROME_HORIZON_DEFAULT;
    const stops =
      Array.isArray(chromeCfg?.stops) && chromeCfg.stops.length === 5 ? chromeCfg.stops : CHROME_DEFAULT_STOPS;
    for (let i = 0; i < 5; i++) {
      const c = filmOn ? srgb2lin3(stops[i]) : stops[i];
      chromeStopsBuf[i * 3] = c[0];
      chromeStopsBuf[i * 3 + 1] = c[1];
      chromeStopsBuf[i * 3 + 2] = c[2];
    }
    if (locH !== null) gl.uniform1f(locH, h);
    if (locS !== null) gl.uniform3fv(locS, chromeStopsBuf);
  };
  /** #2797: the light's edges, and the atlas's distance field (baked at the frame's start, only when one asks for it). */
  const BEVEL_UNIT = 8; // clear of the atlas, the spectrum, the field body, the kineme table and GROW
  const bevelUniforms = (p, atlasTex) => {
    const mix = sun?.edges;
    gl.uniform4f(U(p, 'u_bevelMix'), ...(mix ?? [1, 0, 0, 0]));
    gl.uniform1i(U(p, 'u_bevelField'), bindTex(BEVEL_UNIT, mix ? bevelField.of(atlasTex) : null));
    gl.activeTexture(gl.TEXTURE0);
  };
  let hands = { crooked: 0, open: 0 };
  let ownSeeds = true; // mark law 1 (gl/markSeed.mjs); a take recorded before it draws under law 0
  let kinemeTable = null; // #781: the frame's kineme table (null = nothing moves)
  let kinemeTime = 0;
  let kinemeBreak = null; // #2116: the contract's assemble trigger stamps [tOut, tIn] (null = no trigger live)
  // #2104 step 4: the frame's standing world, set by renderFrameInto from the contract
  // (absent = no world: every world read below is its pre-world value). The boil binds the
  // pattern element kinemes and the cell library's line-boil; the finish is the final pass.
  let worldBoilFps = 0;
  let worldFinishGrain = 0;
  // #2104 Q2: the standing world's ink (hex; null = no world). Read by the pack seam
  // (stroke-only instances pack it instead of their dealt tint), the mesh path (the
  // same resolution) and the pattern texture (stroke-only glyph tiles draw in it).
  let worldInk = null;
  let cellShed = false; // #1431: contract.cellShed — strip assets park on cell 0
  let noteCells = false; // Beat clock BC3 (#2815): contract.noteCells — strips step on note-value periods
  let regionAnim = null; // #1433: contract.regionAnim — region playback state (null = pre-R2 path)
  // #2821 — the kineme table: KINEME_TABLE_MAX slots x 3 rows of RGBA32F, on its own texture unit (shaders.mjs QUAD_VS).
  // Row 0 = (kind, period, amp, f #2118), row 1 = #2117's stack member (kind, period, amp, 0); untouched slots stay 0.
  // One texture serves every quad variant (texture data is not per program), uploaded only when the frame's table
  // changes — a still scene uploads nothing (under clock law 5 a moving one sends row 2, the phases, once a frame).
  const KINEME_UNIT = 6; // clear of the atlas (0), the composite's 0..2, the spectrum (3) and the field body (4, 5)
  const kinemeTab = new Float32Array(KINEME_TABLE_MAX * 3 * 4);
  const kinemeTabSent = new Float32Array(KINEME_TABLE_MAX * 3 * 4);
  // Beat clock BC7 (#2819): row 2 = the slots' phase origins under clock law 5 (contract.kinemeOrigins), else zeros. It moves
  // every frame, so it is sent on its own, only as wide as the table; ROTATE marks' phases go up in their own small buffer.
  const originRow = new Float32Array(KINEME_TABLE_MAX * 4);
  let originSlots = 0; // how many slots of row 2 may hold a phase on the GPU
  let kinemeOrigins = false;
  let originsSent = false; // this frame's row 2 is on the GPU (a frame draws many times)
  const spinVbo = gl.createBuffer();
  let spinDefs = new Float32Array(0);
  function uploadKinemeOrigins() {
    if (originsSent) return;
    originsSent = true;
    const table = kinemeOrigins && kinemeTable ? kinemeTable.slice(0, KINEME_TABLE_MAX) : [];
    const n = Math.max(table.length, originSlots);
    if (!n) return;
    originRow.fill(0);
    kinemeOriginRow(table, kinemeTime, originRow);
    gl.activeTexture(gl.TEXTURE0 + KINEME_UNIT);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 2, n, 1, gl.RGBA, gl.FLOAT, originRow.subarray(0, n * 4));
    gl.activeTexture(gl.TEXTURE0);
    originSlots = table.length;
  }
  let kinemeTex = null;
  let kinemeTabFresh = false; // the texture holds kinemeTabSent
  function uploadKinemeTable(table) {
    kinemeTab.fill(0);
    if (table) {
      const row1 = KINEME_TABLE_MAX * 4;
      table.slice(0, KINEME_TABLE_MAX).forEach((k, i) => {
        kinemeTab[i * 4] = k.kind;
        kinemeTab[i * 4 + 1] = k.period;
        kinemeTab[i * 4 + 2] = k.amp;
        kinemeTab[i * 4 + 3] = k.f > 0 ? k.f : 0;
        if (k.b) {
          kinemeTab[row1 + i * 4] = k.b.kind;
          kinemeTab[row1 + i * 4 + 1] = k.b.period;
          kinemeTab[row1 + i * 4 + 2] = k.b.amp;
        }
      });
    }
    if (!kinemeTex) {
      kinemeTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + KINEME_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, kinemeTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      kinemeTabFresh = false;
    }
    let same = kinemeTabFresh;
    for (let i = 0; same && i < kinemeTab.length; i++) if (kinemeTab[i] !== kinemeTabSent[i]) same = false;
    gl.activeTexture(gl.TEXTURE0 + KINEME_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, kinemeTex);
    if (!same) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, KINEME_TABLE_MAX, 3, 0, gl.RGBA, gl.FLOAT, kinemeTab);
      originsSent = false; // the whole texture went up, row 2 with it as zeros
      kinemeTabSent.set(kinemeTab);
      kinemeTabFresh = true;
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  // #2116 lazy upload — u_break armed — so a scene without a trigger writes nothing and a scene losing one re-zeroes
  // once. #2645: uniform values live PER PROGRAM and drawInstances draws with one of several quad variants, so the
  // written flag is kept per program too (a variant that never saw the clearing upload must still clear its own).
  const quadLazyWritten = new WeakMap(); // program -> { brk }
  let squash = 0; // #594 PR3: the frame's squash-and-stretch amount (0 = stretch only)
  // GROW and WAVE (gl/growLaw.mjs): the frame's block, and the marks' maps in one small texture, each made the first time
  // its mark is drawn.
  const GROW_UNIT = 7; // clear of the atlas, the spectrum, the field body and the kineme table
  let grow = null;
  let growTex = null;
  const growMade = new Map(); // asset -> its cell, or null when its drawing holds no line
  function growCellReady(asset) {
    if (growMade.has(asset)) return growMade.get(asset);
    const cell = growCell(asset);
    const map = cell && growMapOf(asset);
    if (map) {
      const N = GROW_MAP_SIZE;
      growTexture();
      const x = Math.round(cell[0] * GROW_COLS) * N;
      const y = Math.round(cell[1] / cell[3]) * N;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, N, N, gl.RG, gl.FLOAT, map);
      gl.activeTexture(gl.TEXTURE0);
    }
    growMade.set(asset, map ? cell : null);
    return growMade.get(asset);
  }
  /** The texture of the maps, on its unit: the marks' maps, and the stamps' characters under them. */
  function growTexture() {
    gl.activeTexture(gl.TEXTURE0 + GROW_UNIT);
    if (!growTex) {
      growTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, growTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, GROW_COLS * GROW_MAP_SIZE, CHARS_TOP + CHARS_HIGH);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, growTex);
  }
  // COUNT (gl/countLaw.mjs): the frame's block, and the characters that are up already.
  let count = null;
  const CHARS_TOP = GROW_ROWS * GROW_MAP_SIZE;
  const charsUp = new Set();
  function countChars(words) {
    for (let k = 4; k < 12; k++) {
      const i = words[k];
      if (i < 0 || charsUp.has(i)) continue;
      const N = COUNT_CELL;
      growTexture();
      const y = CHARS_TOP + Math.floor(i / COUNT_COLS) * N;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % COUNT_COLS) * N, y, N, N, gl.RG, gl.FLOAT, charMapOf(i));
      gl.activeTexture(gl.TEXTURE0);
      charsUp.add(i);
    }
    return words;
  }
  function growUniforms(p) {
    gl.uniform1i(U(p, 'u_growMap'), bindTex(GROW_UNIT, growTex));
    gl.uniform1f(U(p, 'u_growTurn'), grow ? grow.turn : 0);
    gl.activeTexture(gl.TEXTURE0);
  }
  let distortHeat = 1; // #2010 P3: the distortion channel's heat (1 = full; the tier-2 shed lowers it, never to 0)
  // #1482 P3: the frame's spectrum marks ({ map, scale, displace, colour, tex } or null = off, today's frame).
  let spec = null;
  let specTex = null;
  let specUploaded = false;
  // #1814: the frame's soak field (wetSoak.soakFieldState over the
  // payload's wet packs) and its three pack textures. Set per
  // renderFrameInto; null = no field served (dry project, perfTier1
  // shed) = every composite runs the dry path — mask absent → static
  // blend, the signed fallback. Uploads key on pack identity: the live
  // service hands fresh packs per frame, a still's packs upload once.
  let soakField = null;
  let soakMaskTex = null,
    soakVelTex = null,
    soakPigTex = null;
  const soakUploaded = { mask: null, vel: null, pig: null };
  // #2178 — the ferrofluid's field-body channel: the frame's descriptor (contract.fieldBody)
  // and its out-of-band density data (payload.fieldBody: { density, blocked, step }), set per
  // renderFrameInto. Either absent → no draw, and the frame is exactly the pre-channel frame.
  // The density texture re-uploads only when the fluid steps (or the bedrock mask changes
  // identity); the vocabulary texture re-uploads only when its packed contents change.
  let fieldBody = null;
  // teamLab TL4.2 (#2743) — the TRAILS instances for this frame ({ [layerId]: { data: Float32Array, count } }), out of band.
  let trailFrame = null;
  let glowVbo = null; // GARDEN (#2842): the halo rows
  let glowVboBytes = 0;
  let trailVbo = null;
  let trailVboBytes = 0;
  let fieldBodyData = null;
  // #2182 WS3 — the field body's display-resolution density read: 0 cell (default), 1 bilinear, 2 bicubic. A QA/review
  // handle, not a dial: which mode becomes the default is Matt's call after he sees the captures.
  let fieldRecon = 0;
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, '__kcFieldRecon', {
      configurable: true,
      get: () => fieldRecon,
      set: (v) => {
        fieldRecon = v === 1 || v === 2 ? v : 0;
      },
    });
  }
  let fbDensityTex = null;
  let fbVocabTex = null;
  const fbUploaded = { step: null, blocked: null };
  let fbVocabPacked = null;
  function ensureFieldBodyTextures() {
    if (!fbDensityTex) {
      fbDensityTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fbDensityTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (!fbVocabTex) {
      fbVocabTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fbVocabTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }
  /**
   * teamLab TL4.2 (#2743) — draw one layer's trail segments into the bound layer target (BEHIND its marks: called right after the
   * clear). Fails closed: no instances for this layer → no state touched at all (so TRAILS off leaves GL state exactly as before).
   */
  function drawTrails(layerId, w, h, groupOpacity) {
    const t = trailFrame && layerId !== null ? trailFrame[layerId] : null;
    if (!t || !t.count) return;
    if (!trailVbo) trailVbo = gl.createBuffer();
    gl.useProgram(trailProg);
    gl.uniform2f(U(trailProg, 'u_canvas'), sceneW, sceneH);
    gl.uniform1f(U(trailProg, 'u_opacity'), groupOpacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, trailVbo);
    if (t.data.byteLength > trailVboBytes) {
      gl.bufferData(gl.ARRAY_BUFFER, t.data, gl.DYNAMIC_DRAW);
      trailVboBytes = t.data.byteLength;
    } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, t.data);
    const stride = TRAIL_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, t.count);
    for (const loc of [1, 2, 3]) {
      gl.vertexAttribDivisor(loc, 0);
      gl.disableVertexAttribArray(loc);
    }
  }

  /**
   * GARDEN (#2842) — draw one layer's halos into the bound layer target, OVER its marks (called after they flush). Fails
   * closed: no instance carries `glow` → no state touched at all (a frame with nothing moving is exactly as before).
   */
  function drawGlow(instances, groupOpacity) {
    const g = glowRows(instances);
    if (!g) return;
    if (!glowVbo) glowVbo = gl.createBuffer();
    gl.useProgram(glowProg);
    gl.uniform2f(U(glowProg, 'u_canvas'), sceneW, sceneH);
    gl.uniform1f(U(glowProg, 'u_opacity'), groupOpacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, glowVbo);
    if (g.data.byteLength > glowVboBytes) {
      gl.bufferData(gl.ARRAY_BUFFER, g.data, gl.DYNAMIC_DRAW);
      glowVboBytes = g.data.byteLength;
    } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, g.data);
    const stride = GLOW_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.count);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const loc of [1, 2]) {
      gl.vertexAttribDivisor(loc, 0);
      gl.disableVertexAttribArray(loc);
    }
  }

  /**
   * #2178 — draw the ferrofluid's pooled body into the currently bound layer target: one
   * instanced draw, no instance buffer — FIELD_VS seats every stamp from gl_InstanceID
   * against the density + vocabulary textures (engine/dishFluidChannel.mjs's law). Called at
   * the end of the top content layer's own render (and its mask bakes), so the body
   * composites, blends and mattes exactly where the retired CPU body's items rode. Fails
   * closed: no descriptor, no payload density, or a zero budget draws nothing.
   */
  function drawFieldBody(atlasTex, cells, w, h, groupOpacity) {
    const desc = fieldBody;
    const data = fieldBodyData;
    if (!desc || !data || !data.density) return;
    const count = fieldBodyDrawCount(desc.budget);
    if (!count) return;
    ensureFieldBodyTextures();
    if (fbUploaded.step !== data.step || fbUploaded.blocked !== data.blocked) {
      gl.bindTexture(gl.TEXTURE_2D, fbDensityTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RG8,
        96,
        54,
        0,
        gl.RG,
        gl.UNSIGNED_BYTE,
        packFieldDensity(data.density, data.blocked),
      );
      fbUploaded.step = data.step;
      fbUploaded.blocked = data.blocked;
    }
    // The vocabulary texture: row 0 = each pool asset's atlas cell for the (ink, ink) bake —
    // the packer's own lookup, fallback included — row 1 = its effective ink under the
    // standing world-ink rule (the packer's predicate). An asset with no baked cell packs a
    // degenerate rect and the shader's gate 0 retires its seats.
    const packed = new Float32Array(FIELD_BODY_VOCAB_MAX * 2 * 4);
    desc.vocab.forEach((id, i) => {
      const effInk = worldInk && isStrokeOnlyInkAsset(id) ? worldInk : desc.ink;
      const cell = cells[`${id}|${effInk}|${desc.ink}`] || cells[id];
      const o = i * 4;
      if (cell) {
        packed[o] = cell.u0;
        packed[o + 1] = cell.v0;
        packed[o + 2] = cell.u1;
        packed[o + 3] = cell.v1;
      }
      const rgb = hexToRgb(effInk);
      const o2 = FIELD_BODY_VOCAB_MAX * 4 + i * 4;
      packed[o2] = rgb[0];
      packed[o2 + 1] = rgb[1];
      packed[o2 + 2] = rgb[2];
      packed[o2 + 3] = 1;
    });
    let vocabDirty = !fbVocabPacked || fbVocabPacked.length !== packed.length;
    if (!vocabDirty) {
      for (let i = 0; i < packed.length; i++) {
        if (fbVocabPacked[i] !== packed[i]) {
          vocabDirty = true;
          break;
        }
      }
    }
    if (vocabDirty) {
      gl.bindTexture(gl.TEXTURE_2D, fbVocabTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, FIELD_BODY_VOCAB_MAX, 2, 0, gl.RGBA, gl.FLOAT, packed);
      fbVocabPacked = packed;
    }
    const p = fieldProg;
    gl.useProgram(p);
    gl.uniform2f(U(p, 'u_canvas'), sceneW, sceneH);
    gl.uniform1i(U(p, 'u_atlas'), bindTex(0, atlasTex));
    gl.uniform1i(U(p, 'u_density'), bindTex(4, fbDensityTex));
    gl.uniform1i(U(p, 'u_vocab'), bindTex(5, fbVocabTex));
    gl.uniform1ui(U(p, 'u_seed'), desc.seedKey >>> 0);
    gl.uniform1f(U(p, 'u_floor'), desc.floor);
    gl.uniform1f(U(p, 'u_vocabCount'), desc.vocab.length);
    gl.uniform1f(U(p, 'u_recon'), fieldRecon); // #2182 WS3: 0 = the cell's texel (default, unchanged)
    gl.uniform1f(U(p, 'u_scaleBase'), desc.scaleBase);
    const acc = hexToRgb(desc.ink);
    gl.uniform3f(U(p, 'u_accent'), acc[0], acc[1], acc[2]);
    gl.uniform1f(U(p, 'u_opacity'), groupOpacity);
    gl.uniform1f(U(p, 'u_distHeat'), distortHeat);
    gl.uniform1f(U(p, 'u_liveTint'), isLive ? 1.0 : 0.0);
    gl.uniform4f(U(p, 'u_sun'), sun ? sun.x : 0, sun ? sun.y : 0, sun ? sun.height : 1, sun ? 1 : 0);
    const sc = sunColor();
    gl.uniform4f(U(p, 'u_sunLight'), sc[0], sc[1], sc[2], sun ? sun.intensity : 0);
    gl.uniform1f(U(p, 'u_film'), filmOn ? 1 : 0);
    growUniforms(p);
    gl.uniform1f(U(p, 'u_ambient'), sun ? sun.ambient : 1);
    gl.uniform2f(U(p, 'u_sunMat'), sun ? sun.bevel : 0, sun ? sun.spec : 0);
    poolUniforms(p);
    chromeUniforms(p);
    bevelUniforms(p, atlasTex);
    gl.uniform2f(U(p, 'u_hands'), hands.crooked || 0, hands.open || 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);
    gl.viewport(0, 0, w, h);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.disableVertexAttribArray(0);
    gl.disable(gl.BLEND);
  }
  function ensureSoakTextures() {
    if (soakMaskTex) return;
    const mk = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    soakMaskTex = mk();
    soakVelTex = mk();
    soakPigTex = mk();
  }
  function syncSoakTextures() {
    if (!soakField) return;
    ensureSoakTextures();
    const up = (tex, pack) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pack.n, pack.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, pack.rgba);
    };
    if (soakUploaded.mask !== soakField.mask) {
      up(soakMaskTex, soakField.mask);
      soakUploaded.mask = soakField.mask;
    }
    if (soakField.vel && soakUploaded.vel !== soakField.vel) {
      up(soakVelTex, soakField.vel);
      soakUploaded.vel = soakField.vel;
    }
    if (soakField.pig && soakUploaded.pig !== soakField.pig) {
      up(soakPigTex, soakField.pig);
      soakUploaded.pig = soakField.pig;
    }
  }
  const SPEC_UNIT = 3; // the quad program uses unit 0 (atlas); 3 stays clear of the composite's 0..2
  function uploadSpectrum() {
    if (specUploaded || !spec || !spec.tex) return;
    // The live loop hands a Uint8Array; a contract that was cloned or serialised (the parity harness) hands an
    // array-like. Either way the texture is exactly 256 x 4 bytes, and anything else is not uploaded.
    const bytes =
      spec.tex instanceof Uint8Array
        ? spec.tex
        : Uint8Array.from(Array.isArray(spec.tex) ? spec.tex : Object.values(spec.tex));
    if (bytes.length !== 256 * 4) return;
    gl.activeTexture(gl.TEXTURE0 + SPEC_UNIT); // upload on its own unit: unit 0 holds the atlas right now
    if (!specTex) {
      specTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, specTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 4, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); // no mip chain: the default would be incomplete
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, specTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 4, gl.RED, gl.UNSIGNED_BYTE, bytes);
    }
    specUploaded = true;
  }

  let sceneW = 1000,
    sceneH = 700;

  // #1932 — the FIELD type-plate composite that lived here (#1928: a coverage-mask overlay drawn after the
  // resolve on every exit) is RETIRED with poets/typePlate.mjs: the poem is stage material now — its letters
  // are instances in the frame like every other mark — so there is no overlay pass, no mask cache, and no
  // plate program. What plays is what renders because there is only the one render.

  function drawInstances(data, atlasTex, w, h) {
    if (data.length === 0) return;
    const streamed = instanceStreamsOn && data.length / INSTANCE_STRIDE >= STREAM_MIN_ITEMS;
    let streamSlot = null;
    if (streamed) {
      // #2183 WS4: the dynamic stream goes up whole, the static stream only where it changed.
      streamSlot = streamSlotFor(streamCursor++);
      const plan = planStreams(data, streamSlot.plan);
      const dynBytes = plan.n * DYN_FLOATS * 4;
      const statBytes = plan.n * STATIC_FLOATS * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, streamSlot.dynVbo);
      if (dynBytes > streamSlot.dynCap) {
        streamSlot.dynCap = dynBytes * 2;
        gl.bufferData(gl.ARRAY_BUFFER, streamSlot.dynCap, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, plan.dynamic);
      gl.bindBuffer(gl.ARRAY_BUFFER, streamSlot.statVbo);
      if (statBytes > streamSlot.statCap) {
        // A reallocated static buffer holds nothing: everything must go up this draw.
        streamSlot.statCap = statBytes * 2;
        gl.bufferData(gl.ARRAY_BUFFER, streamSlot.statCap, gl.DYNAMIC_DRAW);
        invalidateSlot(streamSlot.plan);
        const full = planStreams(data, streamSlot.plan);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, full.statics);
        uploadMeterNoteStream(full.dynBytes + full.staticBytes);
      } else {
        for (const [a, b] of plan.ranges) {
          gl.bufferSubData(
            gl.ARRAY_BUFFER,
            a * STATIC_FLOATS * 4,
            plan.statics.subarray(a * STATIC_FLOATS, b * STATIC_FLOATS),
          );
        }
        uploadMeterNoteStream(plan.dynBytes + plan.staticBytes);
      }
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      if (data.byteLength > instCapacityBytes) {
        // Grow with 2x headroom so a fluctuating count doesn't reallocate
        // every frame near a boundary. drawArraysInstanced below uses the
        // instance count from `data`, not the buffer's capacity, so unused
        // tail bytes are never read.
        instCapacityBytes = data.byteLength * 2;
        gl.bufferData(gl.ARRAY_BUFFER, instCapacityBytes, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }
    uploadMeterNoteUpload(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); // #533 PR1: measure-only
    // #2645 — the variant without the branches this draw cannot enter (the
    // full quad shader when it may enter all of them).
    const quadProg = quadProgFor(quadFeatureMask(data, sun, hands, filmOn, isLive));
    gl.useProgram(quadProg);
    gl.uniform2f(U(quadProg, 'u_canvas'), sceneW, sceneH);
    gl.uniform3f(U(quadProg, 'u_smear'), SMEAR_K, SMEAR_MAX, squash); // #594 PR3: z = squash
    gl.uniform1f(U(quadProg, 'u_distHeat'), distortHeat); // #2010 P3
    gl.uniform1f(U(quadProg, 'u_liveTint'), isLive ? 1.0 : 0.0);
    // #594 the one sun (off → w = 0 and the shader's light term is exactly 1.0).
    gl.uniform4f(U(quadProg, 'u_sun'), sun ? sun.x : 0, sun ? sun.y : 0, sun ? sun.height : 1, sun ? 1 : 0);
    const sc = sunColor();
    gl.uniform4f(U(quadProg, 'u_sunLight'), sc[0], sc[1], sc[2], sun ? sun.intensity : 0);
    gl.uniform1f(U(quadProg, 'u_film'), filmOn ? 1 : 0);
    growUniforms(quadProg);
    gl.uniform1f(U(quadProg, 'u_ambient'), sun ? sun.ambient : 1);
    gl.uniform2f(U(quadProg, 'u_sunMat'), sun ? sun.bevel : 0, sun ? sun.spec : 0); // #594 PR2
    poolUniforms(quadProg);
    chromeUniforms(quadProg);
    bevelUniforms(quadProg, atlasTex);
    // #781 KINEME / #2821: the table texture (kind, period, amp, fade; stack row) per slot; untouched slots stay 0.
    uploadKinemeTable(kinemeTable);
    uploadKinemeOrigins();
    gl.uniform1i(U(quadProg, 'u_kinemeTab'), KINEME_UNIT);
    let lazy = quadLazyWritten.get(quadProg);
    if (!lazy) quadLazyWritten.set(quadProg, (lazy = { brk: false }));
    gl.uniform1f(U(quadProg, 'u_kinemeTime'), kinemeOrigins ? 0 : kinemeTime);
    // #2116: the assemble trigger uploads only while one is live (and once more to disarm), so a scene with none writes nothing.
    if (kinemeBreak || lazy.brk) {
      const kb = kinemeBreak && kinemeOrigins ? relativeBreak(kinemeBreak, kinemeTime) : kinemeBreak;
      if (kb) gl.uniform3f(U(quadProg, 'u_break'), kb[0], kb[1], 1);
      else gl.uniform3f(U(quadProg, 'u_break'), 0, 0, 0);
      lazy.brk = !!kinemeBreak;
    }
    gl.uniform2f(U(quadProg, 'u_hands'), hands.crooked || 0, hands.open || 0);
    gl.uniform1f(U(quadProg, 'u_handsLate'), hands.crookedLate ?? (hands.crooked || 0));
    gl.uniform1i(U(quadProg, 'u_atlas'), bindTex(0, atlasTex));
    // #1482 P3: off uploads nothing and sends zeros, so the shader's branch never enters (byte-identical frame).
    uploadSpectrum();
    if (spec && specTex && specUploaded) {
      gl.uniform1i(U(quadProg, 'u_spec'), bindTex(SPEC_UNIT, specTex));
      gl.uniform4f(U(quadProg, 'u_specA'), spec.map, spec.scale, spec.displace, spec.colour);
      gl.uniform1f(U(quadProg, 'u_specN'), data.length / INSTANCE_STRIDE); // instance count (29 through #1585, +engraving in S4, +distort in #2010 P3)
    } else {
      gl.uniform4f(U(quadProg, 'u_specA'), 0, 0, 0, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    if (streamSlot) {
      // #2183 WS4: the same sixteen attributes, read from the two streams. Offsets are the legacy ones minus the
      // floats that live in the other stream; the values the shader sees are bit-identical.
      const DS = DYN_FLOATS * 4; // dynamic stride, 60 B
      const SS = STATIC_FLOATS * 4; // static stride, 144 B
      const att = (loc, size, stride, off) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
        gl.vertexAttribDivisor(loc, 1);
      };
      gl.bindBuffer(gl.ARRAY_BUFFER, streamSlot.dynVbo);
      att(1, 4, DS, 0); // x, y, sx, sy
      att(2, 4, DS, 16); // rot, opacity, u0, v0
      att(3, 4, DS, 32); // u1, v1, vx, vy
      att(7, 3, DS, 48); // a_def
      gl.bindBuffer(gl.ARRAY_BUFFER, streamSlot.statVbo);
      att(4, 4, SS, 0); // ink rgb, accR
      att(5, 4, SS, 16); // accG, accB, kineme, kinemePhase
      att(6, 1, SS, 32); // a_glass
      att(8, 1, SS, 36); // a_plate (material body code)
      att(9, 4, SS, 40); // a_matP
      for (let i = 10; i <= 13; i++) att(i, 4, SS, 56 + (i - 10) * 16); // a_engA/B/C/P
      att(14, 4, SS, 120); // a_dist
      att(15, 2, SS, 136); // a_brk
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      for (let i = 1; i <= 5; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, INSTANCE_STRIDE * 4, (i - 1) * 16);
        gl.vertexAttribDivisor(i, 1);
      }
      // #1129 PR2: a_glass — single float at byte 80.
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 1, gl.FLOAT, false, INSTANCE_STRIDE * 4, 80);
      gl.vertexAttribDivisor(6, 1);
      // #1410: a_def — vec3 (axisX, axisY, amount) at byte 84.
      gl.enableVertexAttribArray(7);
      gl.vertexAttribPointer(7, 3, gl.FLOAT, false, INSTANCE_STRIDE * 4, 84);
      gl.vertexAttribDivisor(7, 1);
      // #1548/#1549: a_plate — the material body code, single float at byte 96 (the appended tail float).
      gl.enableVertexAttribArray(8);
      gl.vertexAttribPointer(8, 1, gl.FLOAT, false, INSTANCE_STRIDE * 4, 96);
      gl.vertexAttribDivisor(8, 1);
      // #1585: a_matP — the material body's M4 param vec4 at byte 100 (29-float stride).
      gl.enableVertexAttribArray(9);
      gl.vertexAttribPointer(9, 4, gl.FLOAT, false, INSTANCE_STRIDE * 4, 100);
      gl.vertexAttribDivisor(9, 1);
      // Phase 2 S4: a_engA/a_engB/a_engC — the engraving spine joints (vec4
      // pairs) at bytes 116/132/148; a_engP — [count, spacing, width,
      // strength] at byte 164.
      for (let i = 10; i <= 13; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, INSTANCE_STRIDE * 4, 116 + (i - 10) * 16);
        gl.vertexAttribDivisor(i, 1);
      }
      // #2010 P3: a_dist — [shear, melt, tear, seed] at byte 180 (the 49-float stride's tail).
      gl.enableVertexAttribArray(14);
      gl.vertexAttribPointer(14, 4, gl.FLOAT, false, INSTANCE_STRIDE * 4, 180);
      gl.vertexAttribDivisor(14, 1);
      // #2116: a_brk — the break-up vector at byte 196 (the 51-float stride's tail).
      gl.enableVertexAttribArray(15);
      gl.vertexAttribPointer(15, 2, gl.FLOAT, false, INSTANCE_STRIDE * 4, 196);
      gl.vertexAttribDivisor(15, 1);
    }
    if (kinemeOrigins && hasSpinSlot(kinemeTable)) {
      // BC7: a_def with the mark's spin phase in its spare fourth float (all sixteen attributes are taken)
      const n = data.length / INSTANCE_STRIDE;
      if (spinDefs.length < n * 4) spinDefs = new Float32Array(n * 8);
      packSpinDefs(data, INSTANCE_STRIDE, kinemeTable, kinemeTime, spinDefs);
      gl.bindBuffer(gl.ARRAY_BUFFER, spinVbo);
      gl.bufferData(gl.ARRAY_BUFFER, spinDefs.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 0, 0);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);
    gl.viewport(0, 0, w, h);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / INSTANCE_STRIDE);
    for (let i = 0; i <= 15; i++) {
      gl.disableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 0);
    }
    gl.disable(gl.BLEND);
  }

  // Phase 2 S2 — mesh draws (bent wing items, engine/wingWarp.mjs): the resolver skins the wing's
  // vertices in scene space; here they are interleaved per-vertex (23 floats — the MESH_VS attribute
  // layout in shaders.mjs) with the item's colour/centre/cell resolved exactly as packInstanceData
  // resolves an instance (same cell lookup, same live-tint hexes), and drawn with the shared QUAD_FS.
  // Buffers grow like the instance VBO's (2x headroom); one draw per consecutive mesh run.
  const MESH_STRIDE = 23;
  let meshCapacityBytes = 0;
  let meshIndexCapacityBytes = 0;
  const meshVbo = gl.createBuffer();
  const meshIbo = gl.createBuffer();
  const MESH_ATTRIBS = [
    [0, 2, 0],
    [1, 2, 8],
    [2, 3, 16],
    [3, 3, 28],
    [4, 4, 40],
    [5, 4, 56],
    [6, 4, 72],
    [7, 1, 88],
  ];
  function drawMeshes(list, cells, atlasTex, w, h, groupOpacity, layerCount) {
    const verts = [];
    const idxs = [];
    for (const { it, index } of list) {
      const m = it.mesh;
      if (!m) continue;
      // #2104 Q2 — the mesh path resolves colour exactly as the packer does: the
      // effective ink keys the cell and sets the tint alike.
      const effInk = effectiveInk(it, worldInk);
      const cell = it._cell || cells[`${it.asset}|${effInk}|${it.accent}`] || cells[it.asset];
      if (!cell) continue; // Spine B (#388): no cell, no draw — the packer's rule
      const ink = hexToRgb(effInk);
      const acc = hexToRgb(it.accent);
      const op = (it.opacity ?? 1) * groupOpacity;
      const th = (it.rotation * Math.PI) / 180;
      const co = Math.cos(th);
      const si = Math.sin(th);
      // v_rot mirror signs, QUAD_VS's rule: scale sign x atlas uv direction.
      const mx = (it.scaleX < 0 ? -1 : 1) * (cell.u1 < cell.u0 ? -1 : 1);
      const my = (it.scaleY < 0 ? -1 : 1) * (cell.v1 < cell.v0 ? -1 : 1);
      const base = verts.length / MESH_STRIDE;
      const own = ownSeeds ? markSeed(it) : 0;
      for (let v = 0; v < m.pos.length; v += 2) {
        verts.push(
          m.pos[v],
          m.pos[v + 1],
          cell.u0 + (cell.u1 - cell.u0) * m.uv[v],
          cell.v0 + (cell.v1 - cell.v0) * m.uv[v + 1],
          ink[0],
          ink[1],
          ink[2],
          acc[0],
          acc[1],
          acc[2],
          it.x,
          it.y,
          it.rotation,
          own + index,
          co,
          si,
          mx,
          my,
          cell.u0,
          cell.v0,
          cell.u1,
          cell.v1,
          op,
        );
      }
      for (const ix of m.idx) idxs.push(base + ix);
    }
    if (!idxs.length) return;
    const vdata = new Float32Array(verts);
    const idata = new Uint32Array(idxs);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    if (vdata.byteLength > meshCapacityBytes) {
      meshCapacityBytes = vdata.byteLength * 2;
      gl.bufferData(gl.ARRAY_BUFFER, meshCapacityBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vdata);
    uploadMeterNoteUpload(new Uint8Array(vdata.buffer, vdata.byteOffset, vdata.byteLength)); // #533 PR1: measure-only
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIbo);
    if (idata.byteLength > meshIndexCapacityBytes) {
      meshIndexCapacityBytes = idata.byteLength * 2;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshIndexCapacityBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idata);
    const p = progs.mesh;
    gl.useProgram(p);
    gl.uniform2f(U(p, 'u_canvas'), sceneW, sceneH);
    gl.uniform1f(U(p, 'u_liveTint'), isLive ? 1.0 : 0.0);
    gl.uniform1f(U(p, 'u_distHeat'), distortHeat); // #2010 P3: inert here (v_dist = 0), set for the audit's law
    // #594 the one sun — the same uploads the quad draw makes (the shared FS reads u_sunMat/u_pool/u_hands).
    gl.uniform4f(U(p, 'u_sun'), sun ? sun.x : 0, sun ? sun.y : 0, sun ? sun.height : 1, sun ? 1 : 0);
    const sc = sunColor();
    gl.uniform4f(U(p, 'u_sunLight'), sc[0], sc[1], sc[2], sun ? sun.intensity : 0);
    gl.uniform1f(U(p, 'u_film'), filmOn ? 1 : 0);
    growUniforms(p);
    gl.uniform1f(U(p, 'u_ambient'), sun ? sun.ambient : 1);
    gl.uniform2f(U(p, 'u_sunMat'), sun ? sun.bevel : 0, sun ? sun.spec : 0);
    poolUniforms(p);
    chromeUniforms(p);
    bevelUniforms(p, atlasTex);
    gl.uniform2f(U(p, 'u_hands'), hands.crooked || 0, hands.open || 0);
    gl.uniform1i(U(p, 'u_atlas'), bindTex(0, atlasTex));
    // #1482 P3: off uploads nothing and sends zeros, so the shader's branch never enters.
    uploadSpectrum();
    if (spec && specTex && specUploaded) {
      gl.uniform1i(U(p, 'u_spec'), bindTex(SPEC_UNIT, specTex));
      gl.uniform4f(U(p, 'u_specA'), spec.map, spec.scale, spec.displace, spec.colour);
      gl.uniform1f(U(p, 'u_specN'), layerCount); // the layer's instance count (INDEX bins by list position)
    } else {
      gl.uniform4f(U(p, 'u_specA'), 0, 0, 0, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    for (const [loc, size, off] of MESH_ATTRIBS) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, MESH_STRIDE * 4, off);
      gl.vertexAttribDivisor(loc, 0);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);
    gl.viewport(0, 0, w, h);
    gl.drawElements(gl.TRIANGLES, idata.length, gl.UNSIGNED_INT, 0);
    for (const [loc] of MESH_ATTRIBS) gl.disableVertexAttribArray(loc);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  const instanceData = packInstanceData;

  /**
   * Render one content layer's instances into layerTarget (cleared first).
   * Non-normal per-item blends go through the scratch target (slow but
   * exact) — but a CONSECUTIVE run of items sharing one blend value draws
   * as a single scratch pass + composite, not one per item. Spine G: the
   * scene contract assigns one blendMode per layer today (sceneContract.js
   * toInstance), so a "run" is typically the layer's entire isolated set —
   * e.g. the SWARM voice's ~420 screen-blended wings, previously silently
   * skipped by the old cell-lookup bug (#408) and now, un-batched, a
   * per-item FBO-clear/draw/composite/copy cycle 420x a frame. Safe to
   * batch because nothing of a different blend sits between them in
   * stacking order to reorder past.
   * groupOpacity folds into instance alpha (mask bakes; normal layers keep
   * group opacity in the composite pass, matching the SVG <g opacity>).
   */
  function renderLayerInstances(
    layerTarget,
    instances,
    cells,
    atlasTex,
    scratch,
    blendTmp,
    w,
    h,
    groupOpacity = 1,
    layerId = null,
  ) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, layerTarget.fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawTrails(layerId, w, h, groupOpacity); // teamLab TL4.2 (#2743): the lines sit BEHIND the layer's marks
    // #1431: the frame clock every strip instance in this layer (and its
    // mask bakes, which flow through here too) packs against.
    // #1433: the same frame state carries the region playback state.
    const cellFrame = {
      motionTime: kinemeTime,
      shed: cellShed,
      ...(noteCells ? { noteCells } : {}),
      regions: regionAnim,
      kinemes: kinemeTable,
      ...(ownSeeds ? { ownSeeds } : {}),
      ...(grow ? { grow, growCell: growCellReady } : {}),
      ...(count ? { count, countChars } : {}),
      // #2104 step 4 — the standing world's boil rides the frame clock only while a world
      // stands, so a world-less frame's cellFrame is exactly the pre-world shape.
      ...(worldBoilFps > 0 ? { boilFps: worldBoilFps } : {}),
      // #2104 Q2 — the standing world's ink rides the frame the same way: spread only
      // while a world stands, so a world-less frame's cellFrame is exactly the pre-ink shape.
      ...(worldInk ? { ink: worldInk } : {}),
    };
    let batch = [];
    const flushNormal = () => {
      if (batch.length) {
        const data = instanceData(batch, cells, groupOpacity, cellFrame);
        if (data.length) drawInstances(data, atlasTex, w, h);
      }
      batch = [];
    };
    // The isolated treatment (draw into scratch, composite with the blend, copy back) — shared by
    // quad runs and, since S2, by a mesh item sitting on a non-normal layer.
    const isolateDraw = (drawFn, blendMode) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, scratch.fb);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      drawFn();
      composite(compProg, compU, scratch.tex, layerTarget, blendTmp, blendIdFor(blendMode), 1, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layerTarget.fb);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.BLEND);
      gl.useProgram(copyProg);
      gl.uniform1i(U(copyProg, 'u_src'), bindTex(0, blendTmp.tex));
      drawFullscreen(copyProg);
    };
    const flushIsolatedRun = (items, blendMode) => {
      if (!items.length) return;
      const data = instanceData(items, cells, groupOpacity, cellFrame);
      if (!data.length) return; // Spine B (#388): nothing bakeable in this run yet
      flushNormal();
      isolateDraw(() => drawInstances(data, atlasTex, w, h), blendMode);
    };
    // Phase 2 S2 — mesh items (bent wings) draw at their exact list position: the pending normal
    // batch flushes ahead of them, consecutive mesh items accumulate into one draw, and a mesh item
    // on a non-normal layer takes the isolated treatment above. Mesh items never enter the packer.
    let meshRun = [];
    const flushMesh = () => {
      if (meshRun.length) drawMeshes(meshRun, cells, atlasTex, w, h, groupOpacity, instances.length);
      meshRun = [];
    };
    let isolatedRun = [];
    let isolatedRunBlend = null;
    for (let n = 0; n < instances.length; n++) {
      const it = instances[n];
      const b = it.blend && it.blend !== 'normal' ? it.blend : 'normal';
      if (it.mesh) {
        if (isolatedRun.length) {
          flushIsolatedRun(isolatedRun, isolatedRunBlend);
          isolatedRun = [];
          isolatedRunBlend = null;
        }
        flushNormal();
        if (b === 'normal') {
          meshRun.push({ it, index: n });
          continue;
        }
        flushMesh();
        isolateDraw(() => drawMeshes([{ it, index: n }], cells, atlasTex, w, h, groupOpacity, instances.length), b);
        continue;
      }
      if (b === 'normal') {
        if (isolatedRun.length) {
          flushIsolatedRun(isolatedRun, isolatedRunBlend);
          isolatedRun = [];
          isolatedRunBlend = null;
        }
        flushMesh();
        batch.push(it);
        continue;
      }
      flushMesh();
      if (isolatedRun.length && b !== isolatedRunBlend) {
        flushIsolatedRun(isolatedRun, isolatedRunBlend);
        isolatedRun = [];
      }
      isolatedRunBlend = b;
      isolatedRun.push(it);
    }
    if (isolatedRun.length) flushIsolatedRun(isolatedRun, isolatedRunBlend);
    flushNormal();
    flushMesh();
    drawGlow(instances, groupOpacity); // GARDEN (#2842): a moving mark's bloom, light added over the layer's marks
    // #2178 — the ferrofluid's body rides the TOP content layer's slot: when this render is
    // that layer's (its composite pass, or a mask bake of it), the channel draws after the
    // layer's own items, into the same target, under the same group opacity — the retired
    // CPU body's exact seat in the stack. Any other layer's render draws nothing.
    if (layerId !== null && fieldBody && fieldBody.layerId === layerId) {
      drawFieldBody(atlasTex, cells, w, h, groupOpacity);
    }
  }

  /**
   * Upload the per-render static textures (atlas). Shared by
   * renderScene and renderAccumSequence — a sequence uploads once.
   */
  function uploadStatic(payload) {
    const atlasTex = uploadTexture(gl, payload.atlas.pixels, payload.atlas.width, payload.atlas.height, {
      mipmaps: payload.atlas.mipmaps || null,
    });
    return { atlasTex };
  }

  /** An atlas goes with the field baked from it. */
  function freeAtlas(tex) {
    bevelField.free(tex);
    gl.deleteTexture(tex);
  }

  function freeStatic(uploaded) {
    freeAtlas(uploaded.atlasTex);
  }

  /** Frame targets (16F premultiplied; RGBA8 for final output). */
  // #1098 — one texture per PATTERN track, re-uploaded only when its frame changes. A static pattern
  // (DRIFT 0) draws once and uploads once. #1101: each track owns a frame source that remembers what does not
  // change between frames (a moving quilt repaints only its turning tiles), a moving pattern is drawn at no
  // more than the scene's own width and scaled up by the GPU, and the upload flips the rows on the GPU.
  const patternTex = new Map(); // layerId -> { tex, key, frames }
  let patternSeen = new Set();
  function patternTexture(layer, w, h) {
    patternSeen.add(layer.id);
    let e = patternTex.get(layer.id);
    if (!e) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      e = { tex, key: null, frames: createPatternFrames() };
      patternTex.set(layer.id, e);
    }
    const size = patternDrawSize(layer.pattern.drift, w, h);
    // #1923 Phase 2 slice C: the coupling's TIDES descriptor rides the contract layer (absent =
    // uncoupled, the dealt frame). The drift-amplitude modes need nothing here — their bias is
    // already the block's drift value, which also drives the draw size above.
    // #2104 step 4 (§10 ruling 4) — the pattern elements' kinemes run on the standing
    // world's boil clock: their time is the pattern's own t snapped to the boil grid.
    // No world → undefined → the frame source reads plain t, as before.
    const kinT =
      worldBoilFps > 0 && Number.isFinite(layer.pattern.t) ? boilSec(layer.pattern.t, worldBoilFps) : undefined;
    // #2104 Q2/Q4 — the standing world's ink rides the same call: the glyph board's
    // stroke-only tiles draw in it. No world → null → the dealt frame, byte for byte.
    // #1796 slice 2b — the ground's quantized dents ride last: absent = the mode's own frame, byte for byte.
    const f = e.frames.frame(
      layer.pattern,
      layer.palette,
      size.w,
      size.h,
      layer.pattern.t,
      null,
      layer.patternCulture ?? null,
      kinT,
      worldInk,
      layer.patternDisturbance ?? null,
    );
    if (e.key !== f.key) {
      gl.bindTexture(gl.TEXTURE_2D, e.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // the frame is top row first; GL wants bottom row first
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, f.w, f.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, patternBytes(f));
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // every other upload in this file expects the default
      // hard edges at the size it was drawn; a capped (moving) pattern is smoothed on the way up
      const filter = size.scaled ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      e.key = f.key;
    }
    return e.tex;
  }
  function sweepPatternTextures() {
    for (const [id, e] of patternTex) {
      if (!patternSeen.has(id)) {
        gl.deleteTexture(e.tex);
        patternTex.delete(id);
      }
    }
  }

  function allocFrameTargets(w, h) {
    const layerT = makeTarget(gl, w, h, true);
    const scratchT = makeTarget(gl, w, h, true);
    const blendT = makeTarget(gl, w, h, true);
    const maskT = makeTarget(gl, w, h, true); // layer-matte bakes (#189)
    const mainA = makeTarget(gl, w, h, true);
    const mainB = makeTarget(gl, w, h, true);
    const outT = makeTarget(gl, w, h, false);
    return { layerT, scratchT, blendT, maskT, mainA, mainB, outT };
  }

  function freeFrameTargets(T) {
    for (const t of Object.values(T)) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
  }

  /**
   * Composite one scene contract into the main ping-pong.
   * `accumInput` (#1806 slice 1): { layerIds } renders the ACCUM input
   * frame instead — only the selected strata, pre-FX, over transparent.
   * @returns the 16F target holding the frame (one of T.mainA/mainB)
   */
  function renderFrameInto(payload, T, uploaded, { transparent = false, accumInput = null } = {}) {
    uploadMeterBeginFrame(); // #533 PR1: measure-only — resets call-slot indexing for this frame
    streamCursor = 0; // #2183 WS4: the frame's draw ordinals restart
    const { width: w, height: h, contract, cells, bg } = payload;
    sceneW = payload.sceneW || 1000; // #606: scene units follow the authored canvas
    sceneH = payload.sceneH || 700;
    sun = contract.light || null;
    chromeCfg = contract.chrome || null; // #2767 (Loot CH1): absent when no instance is chrome
    filmOn = !!contract.film; // #2794: absent = off, the pre-FILM pipeline
    stbnOn = filmOn || contract.dither === 'stbn'; // #2795: FILM selects STBN; a scene may choose it directly
    selectFilmProgs(); // #2794: FILM-off frames draw with the lean composite + resolve
    bridge.film = filmOn ? 1 : 0; // template/builtin FX read it as u_film
    hands = contract.hands || { crooked: 0, open: 0 };
    ownSeeds = (contract.markLaw ?? LIVE_MARK_LAW) !== 0;
    if (contract.grow && !grow) warmGrowMaps();
    grow = contract.grow || null; // GROW and WAVE: absent = every mark as it is drawn
    count = contract.count || null; // COUNT: absent = every stamp as it is drawn
    spec = contract.spectrum || null; // #1482 P3
    specUploaded = false;
    squash = contract.squash || 0; // #594 PR3
    distortHeat = Number.isFinite(contract.distortHeat) ? contract.distortHeat : 1; // #2010 P3: the shed lands on heat
    kinemeTable = contract.kinemes || null; // #781
    kinemeTime = contract.kinemeTime || 0;
    kinemeBreak = contract.kinemeBreak || null;
    kinemeOrigins = !!contract.kinemeOrigins; // Beat clock BC7 (#2819)
    originsSent = false;
    // #2104 step 4 — the contract's world (door-clean by construction): its boil grid and
    // its finish grain ride the frame. No world on the contract → both 0 → every consumer
    // below runs its pre-world path.
    // #2104 Q2 — the world's ink rides the same read: null when no world stands, and every
    // ink consumer below runs its dealt-colour path on null.
    worldBoilFps = contract.world ? contract.world.boilFps : 0;
    worldFinishGrain = contract.world ? Math.max(0, contract.world.finish?.grain ?? 0) : 0;
    worldInk = contract.world ? contract.world.ink : null;
    cellShed = !!contract.cellShed; // #1431
    noteCells = !!contract.noteCells;
    regionAnim = contract.regionAnim || null; // #1433
    // #2178 — the ferrofluid's field-body channel: the descriptor rides the contract, the
    // density rides the payload out of band (the accumInput precedent). Either absent →
    // the channel draws nothing this frame.
    fieldBody = contract.fieldBody || null;
    fieldBodyData = payload.fieldBody || null;
    trailFrame = payload.trails || null; // teamLab TL4.2 (#2743) — out of band, like the density
    // #1814: the frame's soak field, normalised from the payload's wet
    // packs (the live service result and the warm-up export ferry carry
    // one shape). No packs → null → every composite runs the dry path
    // (mask absent → static blend). The ground is the frame's own bg —
    // term (a)'s no-pigment absorption fallback.
    soakField = soakFieldState(payload.wet, filmOn ? srgb2lin3(hexToRgb(bg || '#000000')) : hexToRgb(bg || '#000000'));
    syncSoakTextures();
    const { atlasTex } = uploaded;
    if (sun?.edges) bevelField.of(atlasTex); // #2797: before any layer's target is bound
    const { layerT, scratchT, blendT, maskT, mainA, mainB } = T;
    const fxFinishChains = [];
    // #1806 slice 2 — the pattern-texture sweep (the call at the end of
    // this function) is owned by the FULL render: an accumInput render
    // marks only its selected strata, so it starts from the full render's
    // seen set instead of resetting it — its sweep then frees nothing the
    // full render still needs when the two interleave per frame (the
    // slice-1 seam alone re-created an unselected pattern's texture every
    // frame). A pattern that leaves the scene is still freed by the next
    // full render; a subset-only session merely holds textures longer,
    // which costs memory, never correctness.
    patternSeen = accumInput ? new Set(patternSeen) : new Set();

    const byLayer = new Map();
    for (const it of contract.instances) {
      if (!byLayer.has(it.layer)) byLayer.set(it.layer, []);
      byLayer.get(it.layer).push(it);
    }
    const layerById = new Map(contract.layers.map((l) => [l.id, l]));
    const wrapByFx = new Map((contract.fxWraps || []).map((x) => [x.fxLayerId, x]));
    const matteMap = resolveLayerMattes(contract);
    // #1806 slice 1 — in accumInput mode only the feeding strata draw
    // (accumFeedLayers: selected content/pattern layers; MATH/FX can
    // never feed). Null on every production path today: the full
    // composite below is byte-identical to the pre-#1806 renderer.
    const feedIds = accumInput ? new Set(accumFeedLayers(contract, accumInput.layerIds).map((l) => l.id)) : null;

    // Bake a matte source layer's raw group content into maskT (premultiplied).
    // The mask is the source layer's own content over transparent — its blend
    // mode and any matte of its own are ignored (documented #154 semantics);
    // its opacity is baked into the mask alpha.
    const renderMask = (sourceId) => {
      const src = layerById.get(sourceId);
      renderLayerInstances(
        maskT,
        byLayer.get(sourceId) || [],
        cells,
        atlasTex,
        scratchT,
        blendT,
        w,
        h,
        src.opacity,
        sourceId,
      );
    };
    const maskFor = (layerId) => {
      const m = matteMap.get(layerId);
      if (!m) return null;
      renderMask(m.sourceId);
      return { tex: maskT.tex, mode: m.mode, invert: m.invert };
    };

    // Main accumulation, ping-ponged.
    let mRead = mainA,
      mWrite = mainB;
    gl.bindFramebuffer(gl.FRAMEBUFFER, mRead.fb);
    gl.viewport(0, 0, w, h);
    if (transparent || feedIds) {
      // ACCUM input frames: transparent so the opaque project background
      // owned by accum.begin() shows through; opaque here would erase trails
      // in the OVER pass (s.a=1 -> o=s). #1806 accumInput frames are ACCUM
      // input by definition, so they take this clear regardless of the flag.
      gl.clearColor(0, 0, 0, 0);
    } else {
      // #2794: the ground is authored sRGB; under FILM the clear is its
      // linear value, so the backdrop the resolve encodes is the bg hex.
      const [br, bgc, bb] = filmOn ? srgb2lin3(hexToRgb(bg)) : hexToRgb(bg);
      gl.clearColor(br, bgc, bb, 1);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    const compositeLayerTo = (layer, instances, dRead, dWrite) => {
      // hueRotate (#262): implemented in the composite shader via the
      // SVG feColorMatrix hue-rotation matrix; 0 is pixel-identical to off.
      const hueRotate = (layer.layout && layer.layout.hueRotate) || 0;
      // #2770 OV1 — overprint (#2415): the layer's marks print one at a
      // time straight onto the accumulation below (the ground is the
      // base the first ink prints on), each composited with multiply
      // through the same COMP shader the isolated per-item blends use.
      // Crossings darken and hue-mix, black prints full, white prints
      // nothing — print semantics, exact per mark, in stacking order.
      // The layer's own blend is superseded for its marks (multiply IS
      // the layer's compositing now); its opacity, matte, hueRotate and
      // soak ride every print, as they ride the single composite on the
      // alpha path. The layer-texture treatments do not run on an
      // overprint layer in this slice: coalescence and the contact
      // shadow rewrite the layer as ONE texture first, and overprint is
      // precisely the marks never being one texture. Cost: one scratch
      // render + one fullscreen composite per mark — the isolated
      // path's known price, paid only by layers a Look arms.
      if (layer.type === 'content' && layer.overlapMode === 'overprint') {
        const mask = maskFor(layer.id); // once: it re-renders the matte source into maskT
        let cur = dRead,
          alt = dWrite;
        const printTo = (tex, blend) => {
          composite(
            compProg,
            compU,
            tex,
            cur,
            alt,
            blend,
            layer.opacity,
            null,
            mask,
            hueRotate,
            layer.wetSoak === true,
          );
          [cur, alt] = [alt, cur];
        };
        for (const it of instances) {
          renderLayerInstances(layerT, [it], cells, atlasTex, scratchT, blendT, w, h, 1, null);
          printTo(layerT.tex, blendIdFor('multiply'));
        }
        // #2178 — the field body keeps its seat: after the layer's own
        // marks, into the same accumulation, under the layer's blend —
        // the alpha path's order, with the printed marks as its layer.
        if (fieldBody && fieldBody.layerId === layer.id) {
          renderLayerInstances(layerT, [], cells, atlasTex, scratchT, blendT, w, h, 1, layer.id);
          printTo(layerT.tex, blendIdFor(layer.blend));
        }
        if (cur !== dWrite) {
          // An even print count landed the result in dRead; the caller's
          // convention is dWrite, so copy it across (the isolateDraw
          // copy-back idiom).
          gl.bindFramebuffer(gl.FRAMEBUFFER, dWrite.fb);
          gl.viewport(0, 0, w, h);
          gl.disable(gl.BLEND);
          gl.useProgram(copyProg);
          gl.uniform1i(U(copyProg, 'u_src'), bindTex(0, cur.tex));
          drawFullscreen(copyProg);
        }
        return;
      }
      // #1098 — a PATTERN track is one generated texture, not instances: it skips the layer target
      // and composites straight from its own texture, with the same blend / opacity / matte.
      let srcTex =
        layer.type === 'pattern'
          ? patternTexture(layer, w, h)
          : (renderLayerInstances(layerT, instances, cells, atlasTex, scratchT, blendT, w, h, 1, layer.id), layerT.tex);
      // #2038 — a rotated PATTERN stratum: its field texture turns by
      // the detent before it composites (blendT is free here — the
      // contact shadow, its other tenant, is content-only). The marks
      // of a rotated CONTENT stratum need nothing here: the resolver
      // already turned their positions.
      if (layer.type === 'pattern' && layer.rotation) {
        rotateCopy(srcTex, blendT, layer.rotation);
        srcTex = blendT.tex;
      }
      // #1411 — coalescence: fuse the layer's merge fields into its own marks BEFORE anything else reads
      // them, so the membrane is part of the layer (its contact shadow silhouettes the fused shape).
      // No `coalesce` key: nothing runs and the frame is pixel-identical.
      if (layer.type === 'content' && layer.coalesce && layer.coalesce.length) {
        srcTex = dishCoalesce.apply({ srcTex, fields: layer.coalesce, sceneW, sceneH, w, h, film: filmOn }).tex;
      }
      // #1183 — the contact shadow is laid over what is below BEFORE the marks land on top. It writes the shadowed
      // backdrop into blendT (free once the layer's marks are drawn), and the layer composites from there into
      // dWrite, so every caller's single ping-pong swap stays correct. No `shadow` key: nothing runs.
      const mask = maskFor(layer.id); // once: it re-renders the matte source into maskT
      let base = dRead;
      if (layer.type === 'content' && sun?.shade) {
        // #2798: the sun's own shadow stands in for the contact shadow; a layer's SHADOW knob can still deepen it.
        sunField.apply({
          srcTex,
          mask,
          dstRead: dRead,
          dstWrite: blendT,
          sun,
          amount: Math.max(sun.shade, layer.shadow?.amount ?? 0),
          opacity: layer.opacity,
          sceneW,
          sceneH,
          w: blendT.w,
          h: blendT.h,
        });
        base = blendT;
      } else if (layer.type === 'content' && layer.shadow) {
        contactShadow.apply({
          srcTex,
          mask,
          dstRead: dRead,
          dstWrite: blendT,
          shadow: layer.shadow,
          sun,
          film: filmOn, // #2794: shadow colour decodes to linear
          opacity: layer.opacity,
          sceneW,
          sceneH,
          w: blendT.w,
          h: blendT.h,
        });
        base = blendT;
      }
      const land = (target, blend) =>
        composite(
          compProg,
          compU,
          srcTex,
          base,
          target,
          blendIdFor(blend),
          layer.opacity,
          null,
          mask,
          hueRotate,
          layer.wetSoak === true, // #1814: WET interaction mode — the composite soaks where the field is wet
          layer.type === 'pattern', // #2794: pattern bytes decode on read under FILM
        );
      land(dWrite, layer.blend);
      // a blend mode that is melting into this one: the same marks laid down the old way, for what is left of it.
      // scratchT is free once the layer's marks are drawn.
      if (layer.blendFrom) {
        land(scratchT, layer.blendFrom.mode);
        mixInto(scratchT.tex, dWrite, 1 - layer.blendFrom.mix);
      }
    };

    let pending = []; // content layers accumulated below the next FX layer (SVG pushAcc fold)
    const flushPendingPlain = () => {
      for (const layer of pending) {
        compositeLayerTo(layer, byLayer.get(layer.id) || [], mRead, mWrite);
        [mRead, mWrite] = [mWrite, mRead];
      }
      pending = [];
    };

    for (const layerId of contract.compositeOrder) {
      const layer = layerById.get(layerId);
      if (!layer) throw new Error(`[gl] compositeOrder references unknown layer ${layerId}`);
      // #1806 slice 1: in accumInput mode every non-feeding layer is
      // skipped whole — an unselected stratum leaves no light in the
      // frame, and MATH/FX strata (never in feedIds) get no wrap, no
      // fold, and no finish chain. Selected strata draw through the
      // exact compositeLayerTo path below, so their placements, blends,
      // mattes, and per-instance data are the main render's own.
      if (feedIds && !feedIds.has(layerId)) continue;
      // #1010 — MATH tracks ride the FX fold verbatim: seed the wrap with
      // the composite below, run the chain, composite back with wet/dry
      // opacity. No new plumbing — the branch is the same machine.
      if (layer.type === 'fx' || layer.type === 'math') {
        const wrap = wrapByFx.get(layerId);
        if (!wrap) {
          // #192: no silent shed — an FX layer with no wrap is named in
          // contract.shed.fxLayerIds by buildSceneContract (maxFxLayers is
          // retired as a budget, so this is empty in normal operation).
          // Effect-less FX layers also land here: content passes through
          // unwrapped, like the SVG pushAcc.
          for (const pl of pending) {
            compositeLayerTo(pl, byLayer.get(pl.id) || [], mRead, mWrite);
            [mRead, mWrite] = [mWrite, mRead];
          }
          pending = [];
          continue;
        }
        // #227: an FX layer adjusts EVERYTHING below it — seed the wrap with
        // the current main composite (background + lower layers' output,
        // including lower FX layers), then fold the pending content over it.
        // The wrap used to start from transparent, so with multiple FX
        // layers an upper one never saw what the lower ones had done.
        const bt = bridge.layer(layerId);
        let wRead = bt.t0,
          wWrite = bt.t1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, wRead.fb);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        const solo = layer.type === 'math' && layer.soloGrade ? (layer.soloMix ?? 1) : 0;
        if (solo >= 1) {
          // #1010 — MATH solo: the grade's contribution only, over neutral
          // mid-grey. Opaque grey in premultiplied space. #2794: under
          // FILM the seed is the linear value of that same authored grey.
          const grey = filmOn ? srgb2lin3([0.5, 0.5, 0.5])[0] : 0.5;
          gl.clearColor(grey, grey, grey, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        } else if (wrap.rotation) {
          // #2038 — a rotated FX/MATH stratum: the wrap is seeded with
          // the composite turned −θ, so the chain works in the stratum's
          // turned frame; the result is turned back +θ after the chain
          // (below), leaving the picture's geometry untouched and only
          // the effect field rotated. (SoloGrade above seeds a uniform
          // grey — turning it would be identity, so it skips the seed
          // turn and only takes the turn-back.)
          rotateCopy(mRead.tex, wRead, -wrap.rotation);
        } else {
          gl.useProgram(copyProg);
          gl.uniform1i(U(copyProg, 'u_src'), bindTex(0, mRead.tex));
          drawFullscreen(copyProg);
        }
        if (solo > 0 && solo < 1) {
          // the solo's grey comes up over the picture, or goes (gl/layerEase.mjs)
          const grey = filmOn ? srgb2lin3([0.5, 0.5, 0.5])[0] : 0.5;
          gl.bindFramebuffer(gl.FRAMEBUFFER, wWrite.fb);
          gl.viewport(0, 0, w, h);
          gl.clearColor(grey, grey, grey, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          mixInto(wWrite.tex, wRead, solo);
        }
        for (const pl of pending) {
          compositeLayerTo(pl, byLayer.get(pl.id) || [], wRead, wWrite);
          [wRead, wWrite] = [wWrite, wRead];
        }
        pending = [];
        // #520 Phase 2: split FX chain at GRAIN_FAMILY_KINDS — grain-family
        // effects belong in EF-4 FINISH and must run post-accum so they don't
        // compound in the feedback loop. Non-grain steps still run pre-accum.
        // #1079: grain is procedural hash speckle — no aux texture exists.
        // #1010 — per-knob MOD (none/rms/flux/beatPulse) pushes routed knobs
        // toward their catalog max on the envelope; null audio is a no-op.
        const chainFx = layer.type === 'math' ? applyMathMod(layer.fx || [], payload.audio) : layer.fx || [];
        const preEffects = chainFx.filter((f) => !GRAIN_FAMILY_KINDS.includes(f.kind));
        const finEffects = (layer.fx || []).filter((f) => GRAIN_FAMILY_KINDS.includes(f.kind));
        const preSteps = compileFxShaders(preEffects);
        const afterFx = preSteps.length ? bridge.runChain(layerId, wRead, preSteps) : wRead;
        if (finEffects.length) {
          fxFinishChains.push({
            layerId,
            steps: compileFxShaders(finEffects),
            // #2038 — the finish steps are this stratum's too: their
            // field turns by the same detent when the finish runs.
            ...(wrap.rotation ? { rotation: wrap.rotation } : {}),
          });
        }
        // #2038 — turn the wrap result back +θ into the bridge's other
        // target (its chain intermediate is spent) before compositing.
        let fxOut = afterFx;
        if (wrap.rotation) {
          const back = afterFx === bt.t0 ? bt.t1 : bt.t0;
          rotateCopy(afterFx.tex, back, wrap.rotation);
          fxOut = back;
        }
        // An FX layer's own matte masks the wrap result at composite time.
        // #227: no region clip — the FX output is defined over the whole
        // composite below, so clipping to the pending layers' bbox would cut
        // the effect (e.g. an invert would only invert inside the box).
        composite(
          compProg,
          compU,
          fxOut.tex,
          mRead,
          mWrite,
          blendIdFor('normal'),
          wrap.opacity,
          null,
          maskFor(layerId),
        );
        [mRead, mWrite] = [mWrite, mRead];
        continue;
      }
      pending.push(layer);
    }
    flushPendingPlain();

    // #550 — LIVE-or-cut: textRuns is CUT. Nothing produces it (the glyph-atlas
    // baker is gone; text is baked into stamp assets), and the contract keeps the
    // field as [] for shape/hash stability. This used to throw if a run ever
    // arrived — a mid-frame crash for a field with no producer. The renderer now
    // never reads it; wiring live text later is a deliberate change here AND in
    // sceneContract.js (whose selfcheck pins the field to [] so it can't drift in).
    // #2104 step 4 (§10 ruling 3) — the world's FINISH is only the final pass: one grain
    // chain appended AFTER every look's own finish chain, so a look's grain survives
    // untouched and runs first, exactly as dealt; the world's grain lays over the whole
    // finished frame last. Post-ACCUM like every finish (applyFinishChains runs after the
    // buffer), never into it. No world (or a world with grain 0) → no chain, as before.
    if (worldFinishGrain > 0) {
      fxFinishChains.push({
        layerId: 'world',
        steps: compileFxShaders([{ kind: 'grain', params: { amount: worldFinishGrain } }]),
      });
    }
    sweepPatternTextures(); // #1098: a pattern track that left the scene frees its texture
    return { ...mRead, fxFinishChains };
  }

  // #740: resolve-pass options (FXAA) — one bag shared by the live present and the
  // readback/export path so what you see is what you export. Empty = the probe
  // defaults (fxaa off), which is what the golden/parity harness renderers use.
  let resolveOpts = {};
  function setResolveOptions(o) {
    resolveOpts = { ...o };
  }

  /** Resolve a 16F premultiplied target to RGBA8 bytes (top-first rows). */
  function resolveTargetToBytes(mRead, T, w, h) {
    const shown = filmDisplay(mRead.tex, w, h, resolveOpts);
    const prog = shown ? resLean : resProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.outT.fb);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.uniform1i(U(prog, 'u_src'), bindTex(0, (shown || mRead).tex));
    gl.uniform1i(U(prog, 'u_stbn'), bindTex(1, stbnTex)); // #2795: the mask rides unit 1
    // #741: stills/exports never take the weave offset — they stay exact.
    // #2794: the resolve's film gate follows the frame's contract
    // unless a caller explicitly armed it in the options bag.
    // #2795: the dither follows the frame's contract the same way (FILM, or
    // an explicit stbn scene); the bag's ditherMode is the probe/capture
    // override seam (it can ask for Bayer under FILM), and the bag's frame
    // names the recorded frame a still stands for (default 0).
    const effStbn = resolveOpts.ditherMode ? resolveOpts.ditherMode === 'stbn' : stbnOn;
    bindResolveProbe(
      gl,
      (n) => U(prog, n),
      {
        film: filmOn ? 1 : 0,
        stbn: effStbn ? 1 : 0,
        frame: Number.isFinite(resolveOpts.frame) ? resolveOpts.frame : 0,
        ...resolveOpts,
        weave: null,
      },
      !!shown,
    );
    drawFullscreen(prog);
    // #1932 — nothing rides the readback any more: #1928's type plate was composited here (and on the
    // present) because it was not part of the frame; the poem is instances now, already in the frame.
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }

  function disposeBase() {
    gl.deleteTexture(stbnTex); // #2795
    freeFilmDisplay();
    if (filmDispProg) gl.deleteProgram(filmDispProg);
    for (const p of Object.values(wideProgs)) if (p) gl.deleteProgram(p);
    contactShadow.dispose(); // #1183
    bevelField.dispose();
    sunField.dispose();
    dishCoalesce.dispose(); // #1411
    bridge.dispose();
    for (const e of patternTex.values()) gl.deleteTexture(e.tex);
    patternTex.clear();
    if (growTex) gl.deleteTexture(growTex);
    growTex = null;
    charsUp.clear();
    growMade.clear();
    if (finScratch)
      for (const t of finScratch) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      }
    finScratch = null;
    // #2794: both stage pairs (a lean build that failed is the full program — delete each once)
    for (const p of new Set([quadProg, compFull, resFull, compLean, resLean, copyProg, rotcopyProg]))
      gl.deleteProgram(p);
    for (const p of quadVariants.values()) if (p) gl.deleteProgram(p); // #2645
    quadVariants.clear();
    gl.deleteBuffer(fullVbo);
    gl.deleteBuffer(cornerVbo);
    gl.deleteBuffer(instVbo);
    gl.deleteBuffer(spinVbo);
    for (const sl of streamSlots)
      if (sl) {
        gl.deleteBuffer(sl.dynVbo);
        gl.deleteBuffer(sl.statVbo);
      }
  }

  /**
   * #1069 — run the grain-family finish chains on a composed frame.
   *
   * Grain is split off the FX chain on purpose (#520 Phase 2): with ACCUM on it
   * must run AFTER the feedback step, or it compounds in the loop. That split
   * left every path WITHOUT accumulation never applying it, so grain only
   * showed with ACCUM on. Without accum there is no feedback loop to protect,
   * so the chain simply runs on the finished frame. Every presenter and every
   * readback calls this; with no chains it returns the target untouched.
   * @param {object} target a composed frame target (`.tex`)
   * @param {Array<{layerId:string, steps:Array}>} [chains] defaults to target.fxFinishChains
   */
  // #2038 — the finish-chain rotation scratch: two frame targets owned
  // here, (re)allocated to the finished frame's size on first use. Only
  // a rotated stratum's finish chain ever touches them.
  let finScratch = null;
  function finishScratchFor(target) {
    if (!finScratch || finScratch[0].w !== target.w || finScratch[0].h !== target.h) {
      if (finScratch)
        for (const t of finScratch) {
          gl.deleteTexture(t.tex);
          gl.deleteFramebuffer(t.fb);
        }
      finScratch = [makeTarget(gl, target.w, target.h, true), makeTarget(gl, target.w, target.h, true)];
    }
    return finScratch;
  }

  function applyFinishChains(target, chains = target && target.fxFinishChains) {
    let t = target;
    for (const chain of chains || []) {
      const { layerId, steps, rotation } = chain;
      if (!rotation) {
        t = bridge.runChain(layerId, t, steps);
        continue;
      }
      // #2038 — a rotated stratum's finish: turn the frame −θ, run the
      // chain in the stratum's frame, turn back +θ (the wrap's law,
      // applied at the finish's own seam).
      const [sIn, sOut] = finishScratchFor(t);
      rotateCopy(t.tex, sIn, -rotation);
      const out = bridge.runChain(layerId, sIn, steps);
      rotateCopy(out.tex, sOut, rotation);
      t = sOut;
    }
    return t;
  }

  return {
    gl,
    canvas,
    bridge,
    progs,
    U,
    bindTex,
    drawFullscreen,
    composite,
    mixInto,
    drawInstances,
    instanceData,
    renderLayerInstances,
    uploadStatic,
    freeStatic,
    freeAtlas,
    makeTarget,
    allocFrameTargets,
    freeFrameTargets,
    renderFrameInto,
    resolveTargetToBytes,
    filmDisplay,
    wideProg,
    resolveLean: resLean,
    applyFinishChains,
    rotateCopy,
    disposeBase,
    setResolveOptions,
    getResolveOptions: () => resolveOpts,
    get filmOn() {
      return filmOn;
    },
    get stbnOn() {
      return stbnOn;
    },
    stbnTex,
  };
}

/**
 * createRenderer(canvas) — one-shot stills/exports. Unchanged API:
 * renderScene(payload) and renderAccumSequence(frames, opts), each
 * allocating frame targets per render. #1806 slice 1 adds
 * renderAccumInput(payload, layerIds): the selective-accumulation seam.
 */
export function createRenderer(canvas) {
  const b = createRendererBase(canvas, { alpha: false });
  const {
    gl,
    bridge,
    uploadStatic,
    freeStatic,
    freeAtlas,
    allocFrameTargets,
    freeFrameTargets,
    renderFrameInto,
    resolveTargetToBytes,
    applyFinishChains,
    rotateCopy,
    setResolveOptions,
    getResolveOptions,
  } = b;

  // #1815 — the stills wet-look pass: the #1813 pass (same program,
  // same constants, same uniform recipe as the live renderer's
  // applyWetLook) driven by a payload-carried display state instead of
  // the loop's per-frame setWetLook. The mask pack arrives with the
  // payload — wetWarmup.mjs built it by rehearsing the field for a
  // fixed K steps — and uploads into our own LINEAR texture; the pass
  // writes the ping-pong partner of the finished frame, in linear,
  // before the resolve (the live pass's exact place). Callers invoke
  // this only when a field was warmed; without one the render is
  // byte-identical to the pre-#1815 path.
  let stillWetMaskTex = null;
  function applyStillWetLook(T, src, display) {
    if (!display || !display.mask) return src;
    if (!stillWetMaskTex) {
      stillWetMaskTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, stillWetMaskTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const packed = display.mask;
    gl.bindTexture(gl.TEXTURE_2D, stillWetMaskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.n, packed.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
    // The ping-pong partner is chosen by TEXTURE, not by object:
    // renderFrameInto returns a spread copy of its read target, so
    // object identity would miss and draw a texture into itself.
    const out = src.tex === T.mainB.tex ? T.mainA : T.mainB;
    const p = b.progs.wetlook;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, out.w, out.h);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.uniform1i(b.U(p, 'u_src'), b.bindTex(0, src.tex));
    gl.uniform1i(b.U(p, 'u_wetMask'), b.bindTex(1, stillWetMaskTex));
    gl.uniform1f(b.U(p, 'u_wetAmt'), display.amount || 0);
    gl.uniform1f(b.U(p, 'u_damp'), display.damp);
    gl.uniform1f(b.U(p, 'u_full'), display.full);
    const bgRaw = display.bg || [0, 0, 0];
    const bg = b.filmOn ? srgb2lin3(bgRaw) : bgRaw; // #2794: ground decodes with the frame
    gl.uniform3f(b.U(p, 'u_bg'), bg[0], bg[1], bg[2]);
    gl.uniform1f(b.U(p, 'u_groundSplit'), WET_LOOK.groundSplit);
    gl.uniform1f(b.U(p, 'u_sat'), WET_LOOK.saturation);
    gl.uniform1f(b.U(p, 'u_skew'), WET_LOOK.skew);
    gl.uniform1f(b.U(p, 'u_paperSkew'), WET_LOOK.paperSkew);
    gl.uniform1f(b.U(p, 'u_sheen'), WET_LOOK.sheen);
    gl.uniform1f(b.U(p, 'u_sheenPow'), WET_LOOK.sheenPow);
    b.drawFullscreen(p);
    return out;
  }

  /**
   * @param {object} payload
   * @returns {{pixels: Uint8Array, width: number, height: number}} bottom-first RGBA
   */
  function renderScene(payload) {
    const { width: w, height: h, contract } = payload;
    if (contract.version !== 1) throw new Error(`[gl] unsupported contract version ${contract.version}`);
    canvas.width = w;
    canvas.height = h;
    bridge.resize(w, h, 1);

    const uploaded = uploadStatic(payload);
    const T = allocFrameTargets(w, h);
    try {
      // #1069 — one-shot stills never accumulate, so grain runs on the finished frame.
      const mRead = applyFinishChains(renderFrameInto(payload, T, uploaded));
      // #1815 — a warmed field rides the payload (payload.wet.display):
      // the wet-look pass runs over the finished frame before the
      // resolve. No warmed field → mRead resolves untouched.
      const shown = payload.wet && payload.wet.display ? applyStillWetLook(T, mRead, payload.wet.display) : mRead;
      const pixels = resolveTargetToBytes(shown, T, w, h);
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[gl] GL error after render: 0x${err.toString(16)}`);
      return { pixels, width: w, height: h };
    } finally {
      freeFrameTargets(T);
      freeStatic(uploaded);
    }
  }

  /**
   * #1806 slice 1 — the selective-accumulation seam: render ONLY the
   * selected strata (layerIds naming content/pattern layers; MATH/FX ids
   * are ignored, they never feed) as an ACCUM input frame — pre-FX light
   * over transparent, resolved to bytes in renderScene's layout. This is
   * the frame accum.step() will consume when any stratum's FEEDS ACCUM
   * flag is off (slice 2 wires the recipe and the live loop; slice 3 adds
   * the flag itself). No finish chains run: grain never enters a buffer
   * input (#520/#820). Nothing in production calls this yet — the seam
   * ships proven by accumInput.selfcheck.mjs, per the slice spec.
   *
   * @param {object} payload same shape as renderScene's
   * @param {Iterable<string>} layerIds the strata that feed the buffer
   * @returns {{pixels: Uint8Array, width: number, height: number}} RGBA bytes
   */
  function renderAccumInput(payload, layerIds) {
    const { width: w, height: h, contract } = payload;
    if (contract.version !== 1) throw new Error(`[gl] unsupported contract version ${contract.version}`);
    canvas.width = w;
    canvas.height = h;
    bridge.resize(w, h, 1);

    const uploaded = uploadStatic(payload);
    const T = allocFrameTargets(w, h);
    try {
      const mRead = renderFrameInto(payload, T, uploaded, { transparent: true, accumInput: { layerIds } });
      const pixels = resolveTargetToBytes(mRead, T, w, h); // #1932: no plate option — the poem is instances, and
      // instances of unselected strata simply are not in this selective render (the seam's own rule)
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[gl] GL error after accum-input render: 0x${err.toString(16)}`);
      return { pixels, width: w, height: h };
    } finally {
      freeFrameTargets(T);
      freeStatic(uploaded);
    }
  }

  /**
   * ACCUM trail still — Phase 4 (#190). Renders each frame contract through
   * renderFrameInto, then feeds the frame texture through the shared ACCUM
   * recipe (app/src/gl/accum.mjs): the SAME code the future live loop and
   * `studio.py render --accum` run. The buffer is off by default — this entry
   * is only called when the caller passes accum-enabled contracts.
   * #1806 slice 2: a frame contract that flags strata off (feedsAccum)
   * feeds the buffer the subset render instead of the composite — the
   * selection is derived per frame from the contract itself
   * (accumFeedSelection), so stills honour a project's flags through the
   * shared contract builder with no still-side option to skew.
   *
   * @param {Array<object>} frames per-frame render payloads (shared atlas)
   * @param {object} opts { fade: 0..0.99, optics: 0..1, background: '#rrggbb',
   *   palette: swatch hex list or null (#1803 halation tint derivation),
   *   ageBuffer: request the #1805 age buffer, dt: show-time seconds per step }
   * @returns {{pixels: Uint8Array, width: number, height: number,
   *   age: {data: Float32Array, width: number, height: number} | null}}
   *   top-first RGBA; age is the final age field (bottom-first, buffer
   *   order) when requested, else null — nothing allocated unrequested.
   */
  function renderAccumSequence(
    frames,
    {
      fade = 0.88,
      optics = 0,
      tunnel = 0,
      prism = 0,
      flow = 0,
      echoes = 0,
      scan = 0,
      scanDirection = 1,
      audio = null,
      swell = 1,
      background = '#000000',
      palette = null,
      ageBuffer = false,
      dt = 1 / 60,
      stats = false,
      wet = null,
      ribbon = false, // teamLab TL4.2 (#2743): the ACCUM `ribbon` trail mode, so a still can be compared against TRAILS
    } = {},
  ) {
    if (!frames.length) throw new Error('[gl] renderAccumSequence: no frames');
    const { width: w, height: h, contract } = frames[0];
    if (contract.version !== 1) throw new Error(`[gl] unsupported contract version ${contract.version}`);
    canvas.width = w;
    canvas.height = h;
    bridge.resize(w, h, 1);

    const uploaded = uploadStatic(frames[0]);
    const T = allocFrameTargets(w, h);
    const accum = createAccum(gl, bridge, { width: w, height: h });
    accum.setFilm(!!contract.film); // #2794: feedback space follows the scene
    let subT = null; // #1806 slice 2: the subset render's targets (lazy, freed below)
    try {
      accum.begin(background);
      const base = accumRecipeParams({
        fade,
        optics,
        tunnel,
        prism,
        flow,
        echoes,
        scan,
        scanDirection,
        echoWidth: w,
        background,
        palette,
        ageBuffer,
        dt,
        stats,
        ribbon,
        // #1815 — the warmed field, held for the whole sequence (the
        // wet-frame service's freeze-hold semantics: the field was
        // rehearsed before rendering, it does not step per frame).
        // Absent, the recipe is exactly the pre-#1815 one.
        ...(wet
          ? {
              wetStep: wet.wetStep,
              wetGain: wet.wetGain,
              wetAmount: wet.wetAmount,
              wetVel: wet.wetVel,
              wetMask: wet.wetMask,
              pigStep: wet.pigStep,
              pigDep: wet.pigDep,
            }
          : {}),
      });
      // #309 velocity smear: per-frame displacement per instance, attached
      // as vx/vy — the stills/export path smears exactly like the live loop.
      const velPrev = new Map();
      let lastFxFinishChains = [];
      // #1806 slice 2 — selective feed: a frame whose contract flags any
      // stratum off steps the SUBSET render (the selected strata's own
      // light, via the slice-1 seam) instead of the full composite. The
      // subset renders into its own target set, allocated on first use;
      // the full render still runs every frame — its finish chains land
      // on the final buffer exactly as before — it is simply not what
      // the buffer eats. No flags (every existing scene): the selection
      // is null, no second render happens, and the step consumes the
      // composite exactly as it did before #1806.
      let i = 0;
      for (const payload of frames) {
        if (payload.contract.version !== 1) {
          throw new Error(`[gl] unsupported contract version ${payload.contract.version}`);
        }
        attachVelocities(payload.contract.instances, velPrev);
        // #1814 — the held field rides each frame's payload, so a WET
        // stratum soaks through the sequence exactly as in a one-shot
        // still (the same renderFrameInto consumption; the #1069 rule).
        const framePayload = wet ? { ...payload, wet } : payload;
        // Transparent: accum.begin() owns the opaque project background.
        const frameT = renderFrameInto(framePayload, T, uploaded, { transparent: true });
        // B1: per-frame audio envelope modulates the recipe params.
        // #306: swell scales the glow gesture only (the washout control).
        const params = audio ? applyAudioEnvelope(base, audio[i] || {}, { swell }) : base;
        const feedIds = accumFeedSelection(payload.contract);
        if (feedIds) {
          if (!subT) subT = allocFrameTargets(w, h);
          const subFrame = renderFrameInto(framePayload, subT, uploaded, {
            transparent: true,
            accumInput: { layerIds: feedIds },
          });
          accum.step(subFrame.tex, params);
        } else {
          accum.step(frameT.tex, params);
        }
        lastFxFinishChains = frameT.fxFinishChains || [];
        i++;
      }
      // #520 Phase 2: apply grain-family finish chain once against the final accum.
      let finalTex = accum.texture();
      for (const { layerId, steps, rotation } of lastFxFinishChains) {
        if (!rotation) {
          finalTex = bridge.runChain(layerId, finalTex, steps);
          continue;
        }
        // #2038 — a rotated stratum's finish, the applyFinishChains law
        // on this path's own scratch targets (the frame loop is done;
        // blendT/scratchT are free).
        rotateCopy(finalTex.tex, T.blendT, -rotation);
        const out = bridge.runChain(layerId, T.blendT, steps);
        rotateCopy(out.tex, T.scratchT, rotation);
        finalTex = T.scratchT;
      }
      // #1815 — the wet-look pass over the finished sequence (the
      // display state was assembled against this sequence's background
      // in wetExportPayload). No warmed field → finalTex untouched.
      const shownTex = wet && wet.display ? applyStillWetLook(T, finalTex, wet.display) : finalTex;
      // #2795: the sequence's still stands for its last recorded frame — the
      // STBN slice is that frame's (unless the caller named a frame), and the
      // caller's options bag is restored untouched afterwards.
      const prevOpts = getResolveOptions();
      if (!Number.isFinite(prevOpts.frame)) setResolveOptions({ ...prevOpts, frame: frames.length - 1 });
      let pixels;
      try {
        pixels = resolveTargetToBytes(shownTex, T, w, h);
      } finally {
        if (!Number.isFinite(prevOpts.frame)) setResolveOptions(prevOpts);
      }
      // #1805: when the age buffer was requested, read the final age field
      // back before the accum object is disposed (the still's --age-out
      // consumes it). Unrequested this is null and nothing was allocated.
      const age = ageBuffer ? accum.readAge() : null;
      // #1807: when the statistics were requested, the sequence's final
      // stamped reading rides back too (computed on the throttle beat
      // inside the step; a short sequence may honestly have none yet).
      const trailStats = stats ? accum.readStats() : null;
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[gl] GL error after accum render: 0x${err.toString(16)}`);
      return { pixels, width: w, height: h, age, stats: trailStats };
    } finally {
      accum.dispose();
      if (subT) freeFrameTargets(subT);
      freeFrameTargets(T);
      freeStatic(uploaded);
    }
  }

  function dispose() {
    if (stillWetMaskTex) gl.deleteTexture(stillWetMaskTex);
    b.disposeBase();
  }

  // setResolveOptions is forwarded from the base like the live renderer
  // forwards it (#1806: data-space proof renders — raw clamp, no ACES /
  // dither — run through it; production callers never touch it).
  return { renderScene, renderAccumSequence, renderAccumInput, setResolveOptions, dispose };
}

/**
 * createLiveRenderer(canvas) — the live instrument's GPU session (#224).
 *
 * Persistent resources: atlas texture, grain LUT textures, ping-pong frame
 * targets, ACCUM feedback pair. Targets re-allocate only when the render
 * size changes (governor renderScale). Rendering runs through the same
 * renderFrameInto() core as stills, so what plays is what renders.
 *
 * Frame flow per tick:
 *   renderFrame(payload) -> present(target)      // to the visible canvas
 *   readback(target, w, h)                       // GPU pixels for capture
 * Capture never touches preserveDrawingBuffer: readback resolves into the
 * persistent outT FBO, then readPixels — the visible canvas can stay
 * preserveDrawingBuffer:false.
 *
 * #270 — DPR: the scene contract is always in logical 1000×700 scene units
 * (drawInstances maps via u_canvas, so render size and scene units are
 * decoupled — the same trick governor renderScale uses below 1x). The live
 * canvas backing store renders at liveDisplayScale() (capped at 2 for perf)
 * while the CSS layout size is untouched, so retina displays get real
 * pixels, not a CSS upscale. Capture exports pass dprScale: 1 explicitly —
 * export resolution is the caller's choice, never the display's.
 */

/**
 * #270: live canvas display scale. min(devicePixelRatio, 2) — 3x phone
 * panels get 2x (perf), desktop retina gets its native 2x. Pure function
 * of window.devicePixelRatio; call per frame so moving the window across
 * monitors with different DPR re-resolves (ensureTargets reallocs).
 */
export function liveDisplayScale() {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  return Math.max(1, Math.min(dpr, 2));
}

export function createLiveRenderer(canvas) {
  const b = createRendererBase(canvas, { alpha: true, isLive: true });
  const { gl, bridge } = b;

  let T = null;
  let TW = 0,
    TH = 0;
  let atlasTex = null;
  let accum = null;
  let scanography = null;

  // #607 — the last presented target ({tex,w,h}-like) and a monotonically
  // increasing present counter, so the stage mirror can read back the live
  // frame without re-rendering and skip duplicate grabs while paused.
  let presented = null;
  let presentedCount = 0;

  // #267: last live geometry, so offscreen captures can restore the
  // bridge to exactly the live size after rendering at capture size.
  let liveW = 0,
    liveH = 0,
    liveDpr = 1;
  function ensureTargets(w, h, dprScale = 1) {
    // Backing-store (pixel) size: logical render size × dprScale. The CSS
    // layout size never changes — only canvas.width/height (the backing
    // store) and the render targets follow.
    liveW = w;
    liveH = h;
    liveDpr = dprScale;
    const bw = Math.max(2, Math.round(w * dprScale));
    const bh = Math.max(2, Math.round(h * dprScale));
    if (T && bw === TW && bh === TH) return;
    if (T) b.freeFrameTargets(T);
    T = b.allocFrameTargets(bw, bh);
    TW = bw;
    TH = bh;
    // Resizing the canvas clears it; the loop re-renders every frame, so
    // this costs one frame on renderScale changes only.
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    // The bridge allocates its FBOs at W×DPR internally (targetSize), so
    // passing the DPR here keeps its layers in sync with the targets.
    bridge.resize(w, h, dprScale);
    // #309: the ACCUM feedback pair runs at LOGICAL size (resDiv), so it
    // resizes with the logical dimensions, not the backing store.
    if (accum) accum.resize(w, h);
    if (scanography) scanography.resize(w, h);
  }

  function setAtlas(pixels, w, h, mipmaps) {
    if (atlasTex) b.freeAtlas(atlasTex);
    atlasTex = uploadTexture(gl, pixels, w, h, {
      mipmaps: mipmaps && mipmaps.length ? mipmaps : null,
    });
  }

  /**
   * Render one frame into the persistent targets.
   * payload: { width, height, bg, contract, cells, transparent? } —
   *   contract instances are in logical 1000x700 scene units regardless of
   *   width/height (governor renderScale only changes output resolution).
   * dprScale multiplies the backing-store size only (live display path);
   * capture exports pass dprScale: 1 to keep export resolution exact.
   * Returns the target holding the composited frame.
   */
  function renderFrame(payload, { transparent = false, dprScale = liveDisplayScale() } = {}) {
    if (!atlasTex) throw new Error('[gl-live] atlas not uploaded — call setAtlas first');
    ensureTargets(payload.width, payload.height, dprScale);
    // Draw at backing-store size; u_canvas stays 1000×700 so the scene
    // layout is identical — the extra pixels are pure sharpness.
    return b.renderFrameInto({ ...payload, width: TW, height: TH }, T, { atlasTex }, { transparent });
  }

  // The picture that stays on the glass while FILM changes over (gl/switchEase.mjs): kept in display bytes, because the
  // two ways of working have no space in common before that.
  let heldT = null;
  let heldAmount = 0;
  // #2799: what the glass holds now, 'display-p3' or 'srgb'. P3 needs FILM (its curve is what makes the wider colour) or
  // the melt in or out of it: both pictures of a melt are written in the same numbers, so neither end of it jumps.
  // The context keeps its colour space when it is lost and restored, and a new renderer can find it in P3.
  let glassWide = gl.drawingBufferColorSpace === 'display-p3';
  let heldWide = false;
  /** P3 can be had now: the context has it, the screen shows it, nothing is recording, and every program is built. */
  const canWide = () =>
    'drawingBufferColorSpace' in gl && wideScreen() && ['curve', 'whole', 'flat'].every((key) => b.wideProg(key));
  function wantsWide() {
    if (heldT && heldAmount > 0) {
      if (!heldWide || canWide()) return heldWide;
      dropHeld(); // a recording began in the middle of a melt: its numbers are P3, and the file's must not be
    }
    return b.filmOn && canWide();
  }
  function setGlass(wide) {
    if (wide === glassWide) return;
    gl.drawingBufferColorSpace = wide ? 'display-p3' : 'srgb';
    glassWide = wide;
  }
  /** Keep the picture last presented. Call it before the next frame is drawn: that frame reuses its target. */
  function holdPresented() {
    if (!presented?.tex) return;
    if (heldT && (heldT.w !== canvas.width || heldT.h !== canvas.height)) dropHeld();
    if (heldT && heldAmount > 0) {
      // changed back before the last one was gone: what is on the glass is the two together, so that is what is kept
      const now = b.makeTarget(gl, canvas.width, canvas.height, false);
      resolveOnto(presented, now.fb, heldWide);
      b.mixInto(now.tex, heldT, 1 - Math.min(1, heldAmount));
      gl.deleteTexture(now.tex);
      gl.deleteFramebuffer(now.fb);
      return;
    }
    heldT ??= b.makeTarget(gl, canvas.width, canvas.height, false);
    // Kept for the melt between FILM on and off, so in P3 numbers wherever FILM is P3.
    heldWide = canWide();
    resolveOnto(presented, heldT.fb, heldWide);
  }
  function dropHeld() {
    if (!heldT) return;
    gl.deleteTexture(heldT.tex);
    gl.deleteFramebuffer(heldT.fb);
    heldT = null;
  }
  /** How much of the held picture lies over the next frames, 0..1. At 0 it is let go. */
  function setHeld(amount) {
    heldAmount = amount;
    if (!(amount > 0)) dropHeld();
  }

  /** Present a composited target to the visible canvas (Y-flip resolve). */
  function present(target) {
    // #607 — remember what was presented so the stage mirror can read back
    // the live frame without re-rendering the scene.
    presented = target;
    presentedCount += 1;
    const wide = wantsWide();
    setGlass(wide);
    resolveOnto(target, null, wide);
    if (heldT && heldAmount > 0)
      b.mixInto(heldT.tex, { fb: null, w: canvas.width, h: canvas.height }, Math.min(1, heldAmount));
  }

  function resolveOnto(target, fb, wide = false) {
    if (wide && !b.filmOn) {
      // FILM off, sharing the glass with a FILM picture for the length of a melt
      const flat = b.makeTarget(gl, canvas.width, canvas.height, false);
      resolveOnto(target, flat.fb);
      const p = b.wideProg('flat');
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.useProgram(p);
      gl.uniform1i(b.U(p, 'u_src'), b.bindTex(0, flat.tex));
      b.drawFullscreen(p);
      gl.deleteTexture(flat.tex);
      gl.deleteFramebuffer(flat.fb);
      return;
    }
    const ro = b.getResolveOptions();
    const shown = b.filmDisplay(target.tex, target.w ?? TW, target.h ?? TH, ro, wide ? b.wideProg('curve') : undefined);
    const prog = shown ? b.resolveLean : wide ? b.wideProg('whole') : b.progs.resolve;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.uniform1i(b.U(prog, 'u_src'), b.bindTex(0, (shown || target).tex));
    gl.uniform1i(b.U(prog, 'u_stbn'), b.bindTex(1, b.stbnTex)); // #2795: the mask rides unit 1
    // #741: targets are NEAREST; a sub-pixel weave needs bilinear, so filter LINEAR for
    // this one draw (RGBA16F linear is core WebGL2) and restore NEAREST straight after.
    if (ro.weave) {
      gl.activeTexture(gl.TEXTURE0); // the frame's unit: the mask was bound last, on unit 1
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    // present: the default framebuffer shows row 0 at the bottom, so it samples the frame un-flipped (a readback
    // target flips so its first row read is the frame's top). Without this the live view is upside-down.
    // #2795: the present resolves with the frame's contract dither at the
    // presented frame; the loop's options bag may name the frame (the
    // take/performance counter) or override the mode via ditherMode.
    const effStbn = ro.ditherMode ? ro.ditherMode === 'stbn' : b.stbnOn;
    bindResolveProbe(
      gl,
      (n) => b.U(prog, n),
      {
        film: b.filmOn ? 1 : 0,
        stbn: effStbn ? 1 : 0,
        frame: Math.max(0, presentedCount - 1),
        ...ro,
        present: true,
      },
      !!shown,
    );
    b.drawFullscreen(prog);
    if (ro.weave) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    // #1932 — no plate overlay on the present: the poem is in the frame (instances), presented like everything else.
  }

  // #1813 — the wet-look display state, re-pushed by the loop every
  // frame (the setResolveOptions discipline): { mask, amount, bg, damp,
  // full } while the wet-frame service serves a field beside ACCUM, or
  // null. The mask pack uploads into a LINEAR texture of our own — the
  // pack is fresh each served frame and small (the 128 grid is 64 KB).
  let wetLookState = null;
  let wetLookMaskTex = null;
  function setWetLook(state) {
    wetLookState = state && state.mask ? state : null;
    if (!wetLookState) return;
    if (!wetLookMaskTex) {
      wetLookMaskTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, wetLookMaskTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const packed = wetLookState.mask;
    gl.bindTexture(gl.TEXTURE_2D, wetLookMaskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.n, packed.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /**
   * #1813 — run the wet-look pass over an upscaled presentation target
   * (linear, before the resolve) into the ping-pong partner target, and
   * return the target to present. Disarmed — no field served — it
   * returns the input untouched: no pass runs and the presentation is
   * byte-identical to the pre-#1813 path.
   */
  function applyWetLook(src) {
    if (!wetLookState || !wetLookMaskTex || !T) return src;
    const out = T.mainB === src ? T.mainA : T.mainB;
    const p = b.progs.wetlook;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, out.w, out.h);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.uniform1i(b.U(p, 'u_src'), b.bindTex(0, src.tex));
    gl.uniform1i(b.U(p, 'u_wetMask'), b.bindTex(1, wetLookMaskTex));
    gl.uniform1f(b.U(p, 'u_wetAmt'), wetLookState.amount || 0);
    gl.uniform1f(b.U(p, 'u_damp'), wetLookState.damp);
    gl.uniform1f(b.U(p, 'u_full'), wetLookState.full);
    const bgRaw = wetLookState.bg || [0, 0, 0];
    const bg = b.filmOn ? srgb2lin3(bgRaw) : bgRaw; // #2794
    gl.uniform3f(b.U(p, 'u_bg'), bg[0], bg[1], bg[2]);
    gl.uniform1f(b.U(p, 'u_groundSplit'), WET_LOOK.groundSplit);
    gl.uniform1f(b.U(p, 'u_sat'), WET_LOOK.saturation);
    gl.uniform1f(b.U(p, 'u_skew'), WET_LOOK.skew);
    gl.uniform1f(b.U(p, 'u_paperSkew'), WET_LOOK.paperSkew);
    gl.uniform1f(b.U(p, 'u_sheen'), WET_LOOK.sheen);
    gl.uniform1f(b.U(p, 'u_sheenPow'), WET_LOOK.sheenPow);
    b.drawFullscreen(p);
    return out;
  }

  // #1815 — the offscreen twin of applyWetLook, for renderFrameOffscreen:
  // a capture hands its wet display state in the payload (liveLoop
  // assembles it from the capture frame's own served field — the
  // setWetLook assembly), because the armed state belongs to the
  // tick's frame, not the capture's. Same program, same constants,
  // same uniform recipe; the mask uploads into a dedicated texture so
  // the live mask texture is never clobbered mid-frame. No state →
  // the input returns untouched.
  let wetLookStillTex = null;
  function applyWetLookTo(targetSet, src, state) {
    if (!state || !state.mask) return src;
    if (!wetLookStillTex) {
      wetLookStillTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, wetLookStillTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const packed = state.mask;
    gl.bindTexture(gl.TEXTURE_2D, wetLookStillTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, packed.n, packed.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
    // Texture identity, not object identity (renderFrameInto returns a
    // spread copy of its read target) — see applyStillWetLook.
    const out = src.tex === targetSet.mainB.tex ? targetSet.mainA : targetSet.mainB;
    const p = b.progs.wetlook;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, out.w, out.h);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.uniform1i(b.U(p, 'u_src'), b.bindTex(0, src.tex));
    gl.uniform1i(b.U(p, 'u_wetMask'), b.bindTex(1, wetLookStillTex));
    gl.uniform1f(b.U(p, 'u_wetAmt'), state.amount || 0);
    gl.uniform1f(b.U(p, 'u_damp'), state.damp);
    gl.uniform1f(b.U(p, 'u_full'), state.full);
    const bgRaw = state.bg || [0, 0, 0];
    const bg = b.filmOn ? srgb2lin3(bgRaw) : bgRaw; // #2794
    gl.uniform3f(b.U(p, 'u_bg'), bg[0], bg[1], bg[2]);
    gl.uniform1f(b.U(p, 'u_groundSplit'), WET_LOOK.groundSplit);
    gl.uniform1f(b.U(p, 'u_sat'), WET_LOOK.saturation);
    gl.uniform1f(b.U(p, 'u_skew'), WET_LOOK.skew);
    gl.uniform1f(b.U(p, 'u_paperSkew'), WET_LOOK.paperSkew);
    gl.uniform1f(b.U(p, 'u_sheen'), WET_LOOK.sheen);
    gl.uniform1f(b.U(p, 'u_sheenPow'), WET_LOOK.sheenPow);
    b.drawFullscreen(p);
    return out;
  }

  /**
   * Present a smaller target — the half-res ACCUM feedback pair (#309) —
   * to the visible canvas. The pair is NEAREST-filtered, so it is upscaled
   * with the manual-bilinear upscale pass (soft, not blocky) into a
   * backing-size scratch target, then presented through the normal Y-flip
   * resolve path. T.mainA is the scratch: renderFrameInto() overwrites it
   * every frame, so there is no cross-frame state. #1813: while the wet
   * field is served, the wet-look pass remaps that scratch (into mainB)
   * in linear before the resolve — see applyWetLook.
   */
  function presentUpscaled(target) {
    if (!T) {
      present(target);
      return;
    } // degenerate: no live targets yet
    const up = b.progs.upscale;
    const dst = T.mainA;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.disable(gl.BLEND);
    gl.useProgram(up);
    gl.uniform1i(b.U(up, 'u_src'), b.bindTex(0, target.tex));
    gl.uniform2f(b.U(up, 'u_srcSize'), target.w, target.h);
    b.drawFullscreen(up);
    present(applyWetLook(dst));
  }

  /**
   * GPU readback of a composited target: resolves through RESOLVE_FS into
   * the persistent outT (top-first), then readPixels. Safe with
   * preserveDrawingBuffer:false — never reads the default framebuffer.
   */
  function readback(target, w, h) {
    return b.resolveTargetToBytes(target, T, w, h);
  }

  /**
   * #607 — read back the last presented frame (top-first RGBA bytes) without
   * re-rendering. Returns null when nothing has presented yet. Safe with
   * preserveDrawingBuffer:false — resolves through the persistent outT FBO,
   * exactly like the capture path.
   */
  function readPresented() {
    if (!presented || !T) return null;
    const w = Math.max(1, Math.floor(presented.w || 0));
    const h = Math.max(1, Math.floor(presented.h || 0));
    if (!presented.tex || w < 1 || h < 1) return null;
    const pixels = b.resolveTargetToBytes(presented, T, w, h);
    return { pixels, width: w, height: h, n: presentedCount };
  }

  /** Lazily create (and keep) the ACCUM feedback pair at the render size. */
  let accumDprScale = 1; // the dprScale the feedback pair was built for
  function ensureAccum(w, h, dprScale = liveDisplayScale()) {
    // #309: the feedback pair runs at logical size (resDiv = dprScale). A
    // dprScale change (window moved across monitors) rebuilds the pair at
    // the new ratio — the caller re-begins it, so trails restart cleanly.
    if (accum && accumDprScale !== dprScale) dropAccum();
    ensureTargets(w, h, dprScale);
    if (!accum) {
      accum = createAccum(gl, bridge, { width: w, height: h, resDiv: dprScale });
      accumDprScale = dprScale;
    }
    accum.setFilm(b.filmOn); // #2794: feedback space follows the scene
    return accum;
  }

  function dropAccum() {
    if (accum) {
      accum.dispose();
      accum = null;
    }
  }

  // #2252 — scanography's ring chain, kept exactly like the ACCUM pair:
  // lazily created at the render size, rebuilt when the display scale
  // changes (the caller re-begins it, so the memory restarts cleanly).
  let scanoDprScale = 1;
  function ensureScanography(w, h, dprScale = liveDisplayScale()) {
    if (scanography && scanoDprScale !== dprScale) dropScanography();
    ensureTargets(w, h, dprScale);
    if (!scanography) {
      scanography = createScanography(gl, bridge, { width: w, height: h, resDiv: dprScale });
      scanoDprScale = dprScale;
    }
    return scanography;
  }

  function dropScanography() {
    if (scanography) {
      scanography.dispose();
      scanography = null;
    }
  }

  // #278 — VJ MIX palette crossfade decks. holdT keeps the outgoing
  // palette's last rendered frame (snapshotted once per dissolve);
  // mixT receives the dissolved output each frame. Both are 16F like the
  // main ping-pong, allocated lazily at the live render size and REUSED
  // across dissolves — no per-dissolve allocation, no per-frame allocation.
  // (One 16F target ≈ 5.6MB at 1000×700; the pair is ~11MB.)
  let holdT = null,
    mixT = null,
    mixW = 0,
    mixH = 0;
  let compU = null;
  let compUProg = null; // #2794: the table belongs to one program; FILM swaps b.progs.composite
  const getCompU = () => {
    if (!compU || compUProg !== b.progs.composite) {
      const p = b.progs.composite;
      compUProg = p;
      compU = {
        u_src: b.U(p, 'u_src'),
        u_dst: b.U(p, 'u_dst'),
        u_blend: b.U(p, 'u_blend'),
        u_opacity: b.U(p, 'u_opacity'),
        u_clip: b.U(p, 'u_clip'),
        u_clipOn: b.U(p, 'u_clipOn'),
        u_mask: b.U(p, 'u_mask'),
        u_maskOn: b.U(p, 'u_maskOn'),
        u_maskMode: b.U(p, 'u_maskMode'),
        u_maskInvert: b.U(p, 'u_maskInvert'),
        u_hueOn: b.U(p, 'u_hueOn'),
        u_hueMat: b.U(p, 'u_hueMat'),
      };
    }
    return compU;
  };
  /** Ensure the deck targets match the live render size. Returns true when (re)allocated. */
  function ensureMixTargets(w, h) {
    if (holdT && mixW === w && mixH === h) return false;
    dropMixTargets();
    holdT = b.makeTarget(gl, w, h, true);
    mixT = b.makeTarget(gl, w, h, true);
    mixW = w;
    mixH = h;
    return true;
  }
  function dropMixTargets() {
    for (const t of [holdT, mixT]) {
      if (t) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      }
    }
    holdT = null;
    mixT = null;
    mixW = 0;
    mixH = 0;
  }
  /**
   * Snapshot a rendered frame as the dissolve's outgoing deck. Must be
   * called BEFORE the next renderFrameInto (which ping-pongs over the
   * live targets). Returns false when there is nothing valid to hold.
   */
  function snapshotHoldFrame(srcTarget) {
    try {
      if (!srcTarget || !srcTarget.tex || !srcTarget.fb) return false;
      ensureMixTargets(TW, TH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, holdT.fb);
      gl.viewport(0, 0, mixW, mixH);
      gl.disable(gl.BLEND);
      gl.useProgram(b.progs.copy);
      gl.uniform1i(b.U(b.progs.copy, 'u_src'), b.bindTex(0, srcTarget.tex));
      b.drawFullscreen(b.progs.copy);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    } catch {
      return false;
    }
  }
  /**
   * Dissolve the incoming frame (srcTarget) over the held outgoing deck.
   * t=0 shows the held frame, t=1 the incoming frame — a normal 'over'
   * composite with opacity=t. Returns { target, resized }: resized is true
   * when the deck targets had to be reallocated this call (the held frame
   * is blank) — the caller must cancel the dissolve, never composite
   * against it.
   */
  function mixWithHold(srcTarget, t) {
    const resized = ensureMixTargets(TW, TH);
    const e = Math.min(1, Math.max(0, Number(t) || 0));
    b.composite(b.progs.composite, getCompU(), srcTarget.tex, holdT, mixT, blendIdFor('normal'), e, null);
    return { target: mixT, resized };
  }

  // #267: dedicated offscreen targets for captures. A capture renders the
  // scene contract at the requested size into its own target set — the live
  // canvas and the shared live targets T are never touched, so the visible
  // canvas can't flash and a running WebM recording never sees a mid-stream
  // resolution jump. The bridge (FX-layer FBOs) is resized to the capture
  // size for the render and restored to the live geometry afterwards, so the
  // next live tick's ensureTargets is a no-op.
  let OT = null,
    OTW = 0,
    OTH = 0;
  // #267: the capture size rides in the payload (width/height) — one shape
  // for every caller, so a signature skew can't silently mis-size a capture.
  function renderFrameOffscreen(payload, { transparent = false } = {}) {
    const w = payload.width,
      h = payload.height;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0)
      throw new Error(`[gl-live] renderFrameOffscreen needs payload.width/height, got ${w}x${h}`);
    if (!atlasTex) throw new Error('[gl-live] atlas not uploaded — call setAtlas first');
    if (!OT || OTW !== w || OTH !== h) {
      if (OT) b.freeFrameTargets(OT);
      OT = b.allocFrameTargets(w, h);
      OTW = w;
      OTH = h;
    }
    bridge.resize(w, h, 1);
    try {
      // u_canvas stays 1000×700 (scene layout units) — the extra pixels are
      // pure sharpness, same trick governor renderScale uses below 1x.
      const mRead = b.renderFrameInto({ ...payload, width: w, height: h }, OT, { atlasTex }, { transparent });
      // #1069 — captures (PNG stills, batch, Print Desk) get their grain too.
      if (!payload.wet || !payload.wet.display) return b.resolveTargetToBytes(b.applyFinishChains(mRead), OT, w, h);
      // #1815 — the capture frame's field was served (payload.wet is
      // the one wet shape: the field packs renderFrameInto soaks from,
      // plus the wet-look display state under .display): the still
      // gets the wet-look pass the audience sees, over the finished
      // frame, before the resolve — instead of silently dropping it.
      // #1814 unified the shape: pre-#1814 this site read the display
      // state off payload.wet directly, which would have clobbered
      // the soak packs the same key now carries.
      const finished = b.applyFinishChains(mRead);
      return b.resolveTargetToBytes(applyWetLookTo(OT, finished, payload.wet.display), OT, w, h);
    } finally {
      // A capture can only run after the first live frame (waitForReady), so
      // liveW is set — the guard is belt-and-braces against a 0-size alloc.
      if (liveW > 0 && liveH > 0) bridge.resize(liveW, liveH, liveDpr);
    }
  }

  // #1806 slice 2 — the live selective-feed render: the payload's feeding
  // strata drawn again (the resolver's instances, never re-resolved) into
  // a dedicated target set, returned as the frame accum.step() consumes
  // while a subset selection is live. The full render always runs first
  // in the tick — it owns the pattern-texture sweep and produces the
  // grain finish chains — so this is the second, partial render the
  // issue's cost paragraph prices: bounded by the selected strata's own
  // placement counts, skipped entirely when no stratum is flagged off,
  // and dropped by the governor's accum-feed shed (cut 1.47) under load.
  let AT = null,
    ATW = 0,
    ATH = 0;
  function renderAccumInputFrame(payload, layerIds) {
    if (!atlasTex) throw new Error('[gl-live] renderAccumInputFrame: atlas not uploaded — call setAtlas first');
    if (!T) throw new Error('[gl-live] renderAccumInputFrame: no live targets yet — renderFrame must run first');
    if (!AT || ATW !== TW || ATH !== TH) {
      if (AT) b.freeFrameTargets(AT);
      AT = b.allocFrameTargets(TW, TH);
      ATW = TW;
      ATH = TH;
    }
    return b.renderFrameInto(
      { ...payload, width: TW, height: TH },
      AT,
      { atlasTex },
      { transparent: true, accumInput: { layerIds } },
    );
  }

  function dispose() {
    dropAccum();
    dropScanography();
    dropMixTargets();
    dropHeld();
    if (wetLookMaskTex) gl.deleteTexture(wetLookMaskTex);
    if (wetLookStillTex) gl.deleteTexture(wetLookStillTex);
    if (atlasTex) b.freeAtlas(atlasTex);
    if (T) b.freeFrameTargets(T);
    if (OT) b.freeFrameTargets(OT);
    if (AT) b.freeFrameTargets(AT);
    b.disposeBase();
  }

  return {
    setAtlas,
    setResolveOptions: (o) => b.setResolveOptions(o),
    setWetLook,
    holdPresented,
    setHeld,
    get wide() {
      return glassWide; // #2799: the canvas is in Display P3
    },
    hasAtlas: () => !!atlasTex,
    renderFrame,
    renderAccumInputFrame,
    renderFrameOffscreen,
    present,
    presentUpscaled,
    readback,
    readPresented,
    applyFinishChains: (target, chains) => b.applyFinishChains(target, chains),
    ensureAccum,
    dropAccum,
    ensureScanography,
    dropScanography,
    snapshotHoldFrame,
    mixWithHold,
    dropMixTargets,
    getGL: () => gl,
    getBridge: () => bridge,
    dispose,
  };
}

export { accumRecipeParams, applyAudioEnvelope };
