/**
 * FX layer filters — effect definitions + SVG filter compiler.
 *
 * An FX layer holds an ordered `effects` array, e.g.
 *   [{ kind: 'rgbSplit', params: { dx: 3 } }, { kind: 'grain', params: { amount: 0.4 } }]
 * This module compiles it into a single SVG <filter> per layer, as an
 * ordered list of filter primitives. Effects chain top-down: the first
 * effect reads SourceGraphic, and each later effect reads the previous
 * effect's output, so the stack compounds like an adjustment-layer chain.
 * (Before chaining, every effect read SourceGraphic independently and only
 * the last effect's output was visible.) The live instrument renders FX
 * through the GL chain (gl/bridge) and the offline studio path uses
 * renderFxFilterString() (studio/render.mjs). Both consume the same
 * primitive list, so live and export agree.
 * (#268: the retired SVG FxFilterDefs.jsx is deleted.)
 *
 * Hard rules:
 * - Unknown effect kinds fail closed: skipped, never crash the render.
 * - Param values are sanitized against FX_EFFECT_DEFS (clamped, defaulted).
 * - Filter output is EXCLUDED from the determinism contract (like audio/LFO):
 *   filter rasterization may vary subtly across browsers and resvg.
 * - #192 retired the Showrunner FX cut ladder: effects always compile at
 *   full fidelity (ctx.turbulenceOctaves from the quality tier). No effect
 *   is ever silently simplified or dropped — the governor sheds resolution
 *   (renderScale) before anything visible is cut.
 */

import { gradientStopsFromParams, sampleGradient } from './gradientMap.mjs';

const r3 = (v) => Math.round(Number(v) * 1000) / 1000;

/** Effect catalog: the single source of truth for compiler, UI, and docs. */
export const FX_EFFECT_DEFS = {
  rgbSplit: {
    label: 'RGB Split',
    hint: 'Chromatic aberration — red shifts right, blue shifts left, green stays put. dx accepts live modulation for shimmer.',
    params: {
      dx: { label: 'Shift', min: 0, max: 24, step: 0.5, def: 3, hint: 'Pixel offset: red +dx, blue −dx' },
    },
  },
  displace: {
    label: 'Displace',
    hint: 'Warped, melted edges via fractal-noise displacement. Seed keeps the look stable per preset.',
    params: {
      scale: { label: 'Scale', min: 0, max: 120, step: 1, def: 24, hint: 'Maximum warp displacement in pixels' },
      seed: { label: 'Seed', min: 0, max: 99, step: 1, def: 7, hint: 'Noise seed — same seed, same warp' },
      // #590 — additive: 0 is the legacy displace, primitive-for-primitive.
      warp: {
        label: 'Warp',
        min: 0,
        max: 60,
        step: 1,
        def: 0,
        hint: 'Domain warp — bends the noise field itself, so edges boil instead of wobble. 0 is the legacy displace.',
      },
    },
  },
  // #704 — GL renders the halo with ring taps; this SVG builder is an
  // APPROXIMATION (see buildHalo). Intent matches, pixels do not.
  halo: {
    label: 'Halo',
    hint: 'Soft, wide bloom on the bright parts plus an edge vignette — tuned for dark grounds. Defaults are identity.',
    params: {
      amount: {
        label: 'Amount',
        min: 0,
        max: 1.5,
        step: 0.05,
        def: 0,
        hint: 'Bloom strength. 0 is the layer untouched.',
      },
      radius: {
        label: 'Radius',
        min: 1,
        max: 64,
        step: 1,
        def: 18,
        hint: 'How far the light spreads, in pixels. The outer ring reaches twice this.',
      },
      threshold: {
        label: 'Threshold',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.45,
        hint: 'Only light above this blooms. Low values fog a dark ground.',
      },
      vignette: { label: 'Vignette', min: 0, max: 1, step: 0.05, def: 0, hint: 'Edge falloff. 0 is off.' },
    },
  },
  // #2736 TL2.1 — GL renders bloom as a gated mip-chain glow added in linear light and fitted along the ray
  // from black (fx/bloomMath.mjs is the law); this SVG builder is an APPROXIMATION (see buildBloom). Halo is
  // untouched; the two stack. No chroma dial and no luminance threshold: a dial that can wash to white
  // contradicts #2414's "full chroma, never white" ruling.
  bloom: {
    label: 'Bloom',
    hint: 'Colour as light: coloured marks glow at their own chroma and never wash to white. Grey and white marks do not bloom. Defaults are identity.',
    params: {
      gate: {
        label: 'Gate',
        min: 0,
        max: 0.4,
        step: 0.01,
        def: 0.08,
        hint: 'Minimum OKLCH chroma for a mark to be a bloom source. Grey and white sit under it.',
      },
      intensity: {
        label: 'Intensity',
        min: 0,
        max: 2,
        step: 0.05,
        def: 0,
        hint: 'Glow strength. 0 is the layer untouched.',
      },
      radius: {
        label: 'Radius',
        min: 4,
        max: 128,
        step: 1,
        def: 24,
        hint: 'How far the light spreads, in pixels. It reaches out through the mip chain.',
      },
      soften: {
        label: 'Soften',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.35,
        hint: 'Dissolves a coloured mark’s edge into its glow. 0 keeps the mark crisp.',
      },
    },
  },
  // #591 — GL grades in OKLCH; this SVG builder is an APPROXIMATION (see
  // buildGrade). The two backends agree on intent, not on pixels.
  grade: {
    label: 'Grade',
    hint: 'Colour grade in OKLCH: hue travels without losing brightness. Defaults are identity.',
    params: {
      hue: {
        label: 'Hue',
        min: -180,
        max: 180,
        step: 1,
        def: 0,
        hint: 'Rotate hue in degrees. L and C are untouched, so nothing dims.',
      },
      chroma: {
        label: 'Chroma',
        min: 0,
        max: 2,
        step: 0.05,
        def: 1,
        hint: 'Scale colourfulness. 0 is neutral gray, 1 is unchanged.',
      },
      lift: {
        label: 'Lift',
        min: 0.5,
        max: 1.5,
        step: 0.01,
        def: 1,
        hint: 'Scale perceptual lightness. 1 is unchanged.',
      },
    },
  },
  // #2443 — GRADIENT MAP: the stage re-colored by its own luminance
  // through a five-stop gradient (the Photoshop gradient-map move).
  // Spectral-law declaration (#2361): a per-tone RECOLOR — it neither
  // mixes matter as pigment nor adds light as light; it re-assigns
  // colour by tone (fx/gradientMap.mjs carries the law + CPU reference).
  // The stops are per-Look recipe constants, resolved by the scene
  // contract from the standing Look and attached to the chain step —
  // never document params — so the only catalog param is the strength
  // dial, the guard against the map going extreme on flat material.
  // The GL shader grades the composited stage below the FX stratum
  // (the chain input, #227), at this item's own slot position.
  gradientMap: {
    label: 'Gradient Map',
    hint: 'Re-colors the stage by its own luminance through the standing Look’s gradient: shadows, midtones and highlights take the gradient’s colours. Strength is the guard — on flat material a full map goes extreme fast.',
    params: {
      strength: {
        label: 'Strength',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.6,
        hint: 'How far the gradient takes over. 0 is the stage untouched; 1 is the full map.',
      },
    },
  },
  // #1022 — the Blur / Focus family gets its two planned effects. The GL
  // shaders are in gl/effects/fxShaders.mjs; the SVG builders below are
  // APPROXIMATIONS (SVG has no 4-tap unsharp radius and no luminance-weighted
  // veil), kept so the print path never silently drops them.
  sharpen: {
    label: 'Sharpen',
    hint: 'Unsharp mask: edges gain contrast, flat areas stay put. Four taps, no blur pass. Amount 0 is the layer untouched.',
    params: {
      amount: {
        label: 'Amount',
        min: 0,
        max: 2,
        step: 0.05,
        def: 0.6,
        hint: 'Edge contrast. 0 is the layer untouched; past 1 it starts to ring.',
      },
      radius: { label: 'Radius', min: 0.5, max: 3, step: 0.1, def: 1, hint: 'How wide an edge counts, in pixels.' },
    },
  },
  haze: {
    label: 'Haze',
    hint: 'A veil of mist over the plate: shadows lift and colour drains toward the veil. Amount 0 is the layer untouched.',
    params: {
      amount: {
        label: 'Amount',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.35,
        hint: 'How much mist. 0 is the layer untouched.',
      },
      lift: {
        label: 'Lift',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.5,
        hint: 'How light the mist is: low is smoke, high is fog.',
      },
    },
  },
  // #1490 — spectral path P4: the feedback warp's carrier. This item is NOT a chain filter: it registers
  // no GL shader (gl/effects/fxShaders.mjs has no entry, so the GL chain compiles no step and no extra
  // pass runs) and its SVG builder below is the identity pass-through. The amount is the warp's address:
  // the live loop reads it off the FX stratum (gl/spectrumWarp.mjs feedbackWarpAmount) and lets the
  // spectrum drive the ACCUM feedback recipe (zoom from bass deviation, spin from attenuated mids, decay
  // 0.92..0.985, treble to chromatic aberration / grain). Live only — a baked export has no live spectrum
  // to warp by, the spectrum COLOUR precedent (docs/design/spectral-path.md, P3). A document without this
  // item carries no warp key anywhere, so off is byte-identical by construction.
  feedbackWarp: {
    label: 'Feedback Warp',
    hint: 'Previous-frame feedback warped by the music: bass deviation zooms, mids spin, treble fringes. Live only — needs ACCUM on. Amount 0 is the layer untouched.',
    params: {
      amount: {
        label: 'Amount',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0,
        hint: 'How hard the spectrum warps the feedback. 0 is off.',
      },
    },
  },
  // #2466 — count and range only: orientation and reorder are the Look's constants (fx/slicer.mjs).
  slice: {
    label: 'Slicer',
    hint: 'Cuts the stage into strips that move with the beat and settle back to rest when it drops.',
    params: {
      slices: { label: 'Slices', min: 2, max: 48, step: 1, def: 12, hint: 'Strips across the canvas' },
      range: { label: 'Range', min: 0, max: 200, step: 1, def: 60, hint: 'Farthest a strip moves at full drive' },
    },
    // #2466 Q5 — named starter settings. The effect works the same with these deleted.
    presets: [
      { name: 'Venetian', params: { slices: 36, range: 18 } },
      { name: 'Shutter', params: { slices: 12, range: 60 } },
      { name: 'Slabs', params: { slices: 5, range: 140 } },
    ],
  },
  tear: {
    label: 'Tear',
    hint: 'Horizontal scanline slice-tears: banded rows shear left/right. X-only displacement (Y is flattened).',
    params: {
      bands: { label: 'Bands', min: 2, max: 60, step: 1, def: 18, hint: 'Tear bands across the canvas height' },
      amount: { label: 'Amount', min: 0, max: 40, step: 1, def: 12, hint: 'Maximum horizontal shear in pixels' },
    },
  },
  grain: {
    label: 'Grain',
    hint: 'Animated film grain composited over the source.',
    params: {
      amount: { label: 'Amount', min: 0, max: 1, step: 0.05, def: 0.4, hint: 'Grain opacity' },
    },
  },
  scanlines: {
    label: 'Scanlines',
    hint: 'CRT scanline banding: fine horizontal dark lines over the artwork.',
    params: {
      density: {
        label: 'Density',
        min: 0.05,
        max: 1,
        step: 0.05,
        def: 0.35,
        hint: 'Line frequency — higher = finer lines',
      },
      amount: { label: 'Amount', min: 0, max: 1, step: 0.05, def: 0.5, hint: 'Line darkness' },
    },
  },
  // #1610 — EF-4's dither kind, out of the stub list and into the grain
  // family. The math is the shared ordered-Bayer stage the ROOM codec
  // faces run on (curator/roomDither.js — BAYER4 / orderedLevel, #1560
  // §09): one pipeline, two tenants. The codec lane reuses that stage;
  // this kind applies the same stage per channel to the plate — never
  // re-derive a second Bayer here.
  dither: {
    label: 'Dither',
    hint: 'Ordered Bayer dithering: tones re-cut into a one-bit dot weave — the print finish. Amount 0 is the layer untouched.',
    params: {
      cell: {
        label: 'Cell',
        min: 1,
        max: 8,
        step: 1,
        def: 2,
        hint: 'Pixels per Bayer step — the 4×4 pattern repeats every 4×cell px. Small is fine print, large is chunky.',
      },
      amount: {
        label: 'Amount',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.5,
        hint: 'How far the one-bit cut takes over. 0 is the layer untouched; 1 is the full one-bit weave.',
      },
    },
  },
  // #2038 — EF-4's stipple kind, the rack's last "planned" stub made
  // real (Strata Q Phase 4 shipped dither; stipple fell between the
  // stools and no issue owned it until the strata rebuild). A dot
  // SCREEN, not a weave: within each cell the threshold rises with the
  // squared distance from the cell centre, so a tone re-cuts into round
  // halftone dots whose size follows the tone — dark grows fat dots,
  // light stays sparse specks. Distinct from dither (a Bayer weave at
  // fixed pitch) and from the Materials stipple (a placement-level dot
  // body, #1549): this is the finish-family screen over the plate.
  // Grain family: post-accum, like grain and dither.
  stipple: {
    label: 'Stipple',
    hint: 'Dot-screen finish: tones re-cut into round stipple dots — dot size follows the tone. Amount 0 is the layer untouched.',
    params: {
      cell: {
        label: 'Cell',
        min: 1,
        max: 8,
        step: 1,
        def: 3,
        hint: 'Pixels per dot cell — the screen pitch. Small is fine stipple, large is bold dots.',
      },
      amount: {
        label: 'Amount',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0.5,
        hint: 'How far the dot screen takes over. 0 is the layer untouched; 1 is the full screen.',
      },
    },
  },
  // #2008 — RISO overprint: the stage-wide print finish. Two ink passes with a
  // ruled misregistration (shift detents 0..4 px), overlap multiplying like ink.
  // The GL pass + CPU reference live in engine/risoFinish.mjs; this SVG builder
  // is an approximation (see buildRiso). Grain family: it runs post-composite
  // over the finished frame, never inside the feedback loop.
  riso: {
    label: 'Riso Overprint',
    hint: 'Risograph finish over the whole frame: a second ink pass, misregistered by the shift detent, multiplying where the passes overlap. Amount 0 is the frame untouched.',
    params: {
      amount: {
        label: 'Amount',
        min: 0,
        max: 1,
        step: 0.05,
        def: 0,
        hint: 'How hard the second pass prints. 0 is off — the frame byte-identical.',
      },
      shift: {
        label: 'Shift',
        min: 0,
        max: 4,
        step: 1,
        def: 2,
        hint: 'Misregistration in pixels (detents 0–4), down-right — the press drift.',
      },
    },
  },
  posterize: {
    label: 'Posterize',
    hint: 'Reduce each channel to a fixed number of tonal steps. Flat poster look, one primitive.',
    params: {
      levels: { label: 'Levels', min: 2, max: 8, step: 1, def: 4, hint: 'Tonal steps per channel' },
    },
  },
  invert: {
    label: 'Invert',
    hint: 'Flip every channel. No parameters — stack it, strobe it.',
    params: {},
  },
  solarize: {
    label: 'Solarize',
    hint: 'Fold the tonal curve: mid-tones push bright, shadows and highlights stay dark. Psych-poster look.',
    params: {},
  },
  edge: {
    label: 'Edge Detect',
    hint: '3×3 convolution edge detection. Alpha channel is preserved, so transparent areas stay clean.',
    params: {},
  },
};

export const FX_EFFECT_KINDS = Object.keys(FX_EFFECT_DEFS);

// #520 Phase 1 — grain-family kinds that may only occupy the last (EF-4 FINISH)
// position. #1610: Dither joins — the family's second kind (ordered Bayer,
// post-accum like grain: a dither inside the feedback loop would compound
// its own weave).
// #2008 — riso joins the family: a finish over the finished frame belongs
// post-accum with grain and dither, never compounding in the feedback loop.
// #2038 — stipple joins: the dot screen is a finish over the finished
// frame for the same reason (a screen inside the loop would compound
// its own dots).
export const GRAIN_FAMILY_KINDS = ['grain', 'dither', 'riso', 'stipple'];

/**
 * #520 — EF rack: 4 fixed slots per FX layer, applied bottom-up (EF-1 first,
 * EF-4 last). Each slot has a curated family; EF-4 is hard-exclusive to its
 * family. Phase 4 wires the rack UI; this is the data contract for offer-lists
 * and the slot enforcement added in phases 1-3.
 *
 * #1609 (D6) — the slot enforcement is dead: picks are free (see
 * availableFxKinds). The rack survives as the kind→family catalog: it names
 * each kind's family for tile faces and gives the offer-list and insert
 * order their canonical EF-1..EF-4 sequence. Families classify kinds; they
 * no longer ration them.
 *
 * `stubs` are planned kinds not yet in FX_EFFECT_DEFS — they appear in the
 * rack UI as disabled placeholders so the slot is never visually empty.
 */
export const FX_RACK = [
  // #1022 — EF-1 holds real effects again; the two stubs it promised are built.
  { slot: 'EF-1', label: 'Blur / Focus', kinds: ['sharpen', 'haze'], stubs: [] },
  {
    slot: 'EF-2',
    label: 'Distort',
    kinds: ['displace', 'tear', 'slice', 'rgbSplit', 'edge', 'feedbackWarp'],
    stubs: [],
  },
  { slot: 'EF-3', label: 'Tonal', kinds: ['posterize', 'solarize', 'invert', 'grade', 'gradientMap'], stubs: [] },
  // #2038 — stipple is built: EF-4's stub list is empty, the rack holds no
  // planned kinds any more.
  {
    slot: 'EF-4',
    label: 'Finish',
    kinds: ['grain', 'scanlines', 'bloom', 'halo', 'dither', 'riso', 'stipple'],
    stubs: [],
  },
];

/**
 * #310 — the FX add-menu is curated to four visible effects: RGB Split,
 * Displace, Tear, Invert. The other five roster effects (grain, scanlines,
 * posterize, solarize, edge) stay fully renderable — they compile on the
 * SVG studio path and the GL chain alike — but they leave the add-menu.
 * Nothing cut or demoted returns unless a performer reaches for it mid-set
 * and it is not there, or Matt's eyes miss it on the demo.
 */
// #704 — halo joins the add-menu: the chiaroscuro mode needs it reachable,
// and it is the only effect in the set tuned for a dark ground.
// #1022 — sharpen and haze join: the Blur / Focus slot must offer something
// from every add surface (section +, family chooser, slot editor).
// #1490 — feedbackWarp joins: the spectral feedback warp must be reachable from every add surface or
// its amount could never be raised (the #1022 rule for sharpen/haze).
// #2466 — slice joins: a loot effect must be dealable by KINETIC (Matt's loot integration law).
export const FX_MENU_KINDS = [
  'rgbSplit',
  'displace',
  'tear',
  'slice',
  'invert',
  'halo',
  'sharpen',
  'haze',
  'feedbackWarp',
  // #2737 (TL2.2) — bloom joins: a loot effect must be dealable by KINETIC (the #2466 law). It sits BEFORE halo in
  // EF-4 and in every stack order (bloomBeforeHalo): halo first would wash the colour bloom then reads (TL2.1 QA).
  'bloom',
];

export function isFxLayer(layer) {
  return !!layer && layer.type === 'fx';
}

/**
 * #1609 (Strata Q Phase 3, D6) — the FX layer holds at most this many effects.
 * The skeleton is one FX layer of any 4 kinds; the cap is per layer, and with
 * MAX_FX_TRACKS at 1 there is only ever the one layer.
 */
export const MAX_FX_EFFECTS = 4;

/**
 * Offer-list: which kinds can still be added to this stack?
 *
 * #1609 (D6) supersedes the #520 Phase 1b slot law: picks are FREE — any live
 * kind not already in the layer may be added, whatever family it belongs to,
 * until the layer holds MAX_FX_EFFECTS effects. The CRT recipe (Scanlines +
 * Halo + Grain + RGB Split) is the acceptance case: three EF-4 kinds and one
 * EF-2 kind coexist in one layer. A kind already present is not offered again
 * (one instance per kind per layer, as every prior UI assumed). Returns live
 * kinds only (no stubs), ordered by slot (EF-1..EF-4) so the list is stable.
 * Used by FxEffectEditor for the add picker and by fxEffectAdd to reject
 * kinds that are not addable.
 */
export function availableFxKinds(effects) {
  const list = effects || [];
  if (list.length >= MAX_FX_EFFECTS) return [];
  const present = new Set(list.map((e) => e && e.kind));
  return FX_RACK.flatMap((slot) => slot.kinds.filter((k) => !present.has(k)));
}

/**
 * #520 Phase 1b — where should a new effect of this kind be inserted to keep
 * the stack in slot order (EF-1 first, EF-4 last)? Returns the splice index.
 * Unknown kinds (not in any FX_RACK slot) append to the end.
 */
export function fxEffectInsertIndex(kind, effects) {
  const slotIdx = FX_RACK.findIndex((s) => s.kinds.includes(kind));
  if (slotIdx < 0) return (effects || []).length;
  const i = (effects || []).findIndex((e) => {
    const eSlot = FX_RACK.findIndex((s) => s.kinds.includes(e.kind));
    return eSlot > slotIdx;
  });
  const at = i < 0 ? (effects || []).length : i;
  // #2737 — bloom stands before halo (halo first washes the colour bloom reads): a new bloom lands ahead of a halo.
  if (kind === 'bloom') {
    const h = (effects || []).findIndex((e) => e && e.kind === 'halo');
    if (h >= 0 && h < at) return h;
  }
  return at;
}

/**
 * #2737 — the order law for a whole stack: bloom comes BEFORE halo. A stack with both and halo first has the
 * bloom moved to just ahead of the halo; every other effect keeps its place. Returns the same array when the
 * order already holds, so a legacy stack is untouched.
 */
export function bloomBeforeHalo(effects) {
  const list = effects || [];
  const h = list.findIndex((e) => e && e.kind === 'halo');
  const b = list.findIndex((e) => e && e.kind === 'bloom');
  if (h < 0 || b < 0 || b < h) return list;
  const out = list.filter((_, i) => i !== b);
  out.splice(h, 0, list[b]);
  return out;
}

/** Default stack for a newly added FX layer: empty rack, designer builds from scratch. */
export function defaultFxEffects() {
  return [];
}

/** Default params for one effect kind (used by "add effect"). */
export function defaultFxParams(kind) {
  const def = FX_EFFECT_DEFS[kind];
  if (!def) return null;
  const params = {};
  for (const [key, p] of Object.entries(def.params)) params[key] = p.def;
  return params;
}

/**
 * Sanitize a raw effects array: drop unknown kinds and non-objects, clamp
 * params to their defined ranges, fill defaults. Fail closed, never throw.
 *
 * #520 Phase 1 — grain-family kinds (GRAIN_FAMILY_KINDS) must only appear as
 * the final effects in the stack (EF-4 FINISH slot). Any grain-family entry
 * with a non-grain-family effect after it is moved to the end. The optional
 * onMove callback receives { kinds } (array of kind strings) so callers on
 * load paths can shed-report the migration (#192: never silent).
 * Render-path callers (sceneContract) pass no callback and stay silent.
 */
export function sanitizeFxEffects(raw, { onMove } = {}) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const fx of raw) {
    if (!fx || typeof fx !== 'object') continue;
    const def = FX_EFFECT_DEFS[fx.kind];
    if (!def) continue; // unknown kind: skipped
    const params = {};
    const src = fx.params && typeof fx.params === 'object' ? fx.params : {};
    for (const [key, p] of Object.entries(def.params)) {
      const v = Number(src[key]);
      params[key] = Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.def;
    }
    // `wet` is there only while the effect fades in or out (gl/layerEase.mjs)
    out.push({ kind: fx.kind, params, ...(fx.wet >= 0 && fx.wet < 1 ? { wet: fx.wet } : {}) });
  }
  // Enforce grain-family-last: any grain-family effect that has a non-grain-family
  // effect after it is out of position. Stable-sort: non-grain-family first,
  // grain-family last, preserving relative order within each group.
  const violated = out.some(
    (e, i) =>
      GRAIN_FAMILY_KINDS.includes(e.kind) && out.slice(i + 1).some((e2) => !GRAIN_FAMILY_KINDS.includes(e2.kind)),
  );
  if (violated) {
    const nonFinish = out.filter((e) => !GRAIN_FAMILY_KINDS.includes(e.kind));
    const finish = out.filter((e) => GRAIN_FAMILY_KINDS.includes(e.kind));
    out.length = 0;
    out.push(...nonFinish, ...finish);
    if (typeof onMove === 'function') onMove({ kinds: finish.map((e) => e.kind) });
  }
  return out;
}

/** DOM-safe filter id for a layer. */
export function fxFilterId(layerId) {
  return `fx-${String(layerId).replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

// ---------------------------------------------------------------------------
// Primitive builders — each returns [{ prim, attrs, children? }]
// ---------------------------------------------------------------------------

const CH_R = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
const CH_G = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
const CH_B = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';

function buildRgbSplit(params, ctx, rid, src) {
  const dx = r3(params.dx + (ctx.dxMod || 0));
  const rIso = rid(),
    gIso = rid(),
    bIso = rid(),
    rOff = rid(),
    bOff = rid(),
    rg = rid();
  return [
    { prim: 'feColorMatrix', attrs: { in: src, type: 'matrix', values: CH_R, result: rIso } },
    { prim: 'feColorMatrix', attrs: { in: src, type: 'matrix', values: CH_G, result: gIso } },
    { prim: 'feColorMatrix', attrs: { in: src, type: 'matrix', values: CH_B, result: bIso } },
    { prim: 'feOffset', attrs: { in: rIso, dx, dy: 0, result: rOff } },
    { prim: 'feOffset', attrs: { in: bIso, dx: r3(-dx), dy: 0, result: bOff } },
    // screen() recombines isolated channels losslessly: screen(c,0)=c per channel.
    { prim: 'feBlend', attrs: { in: rOff, in2: gIso, mode: 'screen', result: rg } },
    { prim: 'feBlend', attrs: { in: rg, in2: bOff, mode: 'screen' } },
  ];
}

function buildDisplace(params, ctx, rid, src) {
  // The turbulenceOctaves tier budget clamps noise detail (#192: no FX cuts).
  const octaves = Math.max(1, Math.min(4, Math.round(ctx.octaves ?? 3)));
  const noise = rid();
  const warp = Math.max(0, Number(params.warp) || 0);
  // #590 — domain warp, the SVG half: displace the NOISE by a second, slower
  // turbulence before using it as the displacement map. Same idea as the GL
  // shader's fbm-of-fbm, expressed in primitives.
  //
  // Gated on warp > 0 so the default emits the identical two-primitive list it
  // always has — a warp-0 filter is byte-for-byte the legacy one, not a
  // re-derivation that happens to look the same.
  if (warp > 0) {
    const warpNoise = rid();
    const warped = rid();
    return [
      {
        prim: 'feTurbulence',
        attrs: {
          type: 'fractalNoise',
          baseFrequency: 0.0054,
          numOctaves: Math.min(2, octaves),
          seed: Math.round(params.seed) + 41,
          result: warpNoise,
        },
      },
      {
        prim: 'feTurbulence',
        attrs: {
          type: 'fractalNoise',
          baseFrequency: 0.012,
          numOctaves: octaves,
          seed: Math.round(params.seed),
          result: noise,
        },
      },
      {
        prim: 'feDisplacementMap',
        attrs: {
          in: noise,
          in2: warpNoise,
          scale: r3(warp),
          xChannelSelector: 'R',
          yChannelSelector: 'G',
          result: warped,
        },
      },
      {
        prim: 'feDisplacementMap',
        attrs: { in: src, in2: warped, scale: r3(params.scale), xChannelSelector: 'R', yChannelSelector: 'G' },
      },
    ];
  }
  return [
    {
      prim: 'feTurbulence',
      attrs: {
        type: 'fractalNoise',
        baseFrequency: 0.012,
        numOctaves: octaves,
        seed: Math.round(params.seed),
        result: noise,
      },
    },
    {
      prim: 'feDisplacementMap',
      attrs: { in: src, in2: noise, scale: r3(params.scale), xChannelSelector: 'R', yChannelSelector: 'G' },
    },
  ];
}

/**
 * #704 — the SVG half of the halo. An honest approximation, like the OKLCH
 * grade: SVG has no ring-tap primitive, so the bloom is a bright-pass
 * (feComponentTransfer) into a feGaussianBlur composited back over the source.
 * Same intent, different pixels — and notably the GL side deliberately avoids
 * a gaussian (see the shader), so these two cannot match by construction.
 *
 * Kept in sync anyway because an unknown kind is DROPPED by
 * sanitizeFxEffects: a GL-only halo would silently vanish from the print path
 * and a bloomed canvas would print flat, with no warning.
 *
 * Identity at amount 0 AND vignette 0: emits the same pass-through the other
 * builders use, so a halo layer at defaults costs a filter that changes nothing.
 */
function buildHalo(params, ctx, rid, src) {
  const amount = Math.max(0, Number(params.amount) || 0);
  const radius = Math.max(1, Number(params.radius) || 18);
  const rawT = Number(params.threshold);
  const threshold = Math.min(1, Math.max(0, Number.isFinite(rawT) ? rawT : 0.45));
  const vignette = Math.min(1, Math.max(0, Number(params.vignette) || 0));
  if (amount <= 0 && vignette <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const out = [];
  let cur = src;
  if (amount > 0) {
    const bright = rid();
    const blur = rid();
    const lit = rid();
    // Bright-pass: a linear ramp with a negative intercept keeps only values
    // above the threshold, matching the shader's smoothstep gate closely
    // enough for print.
    out.push({
      prim: 'feComponentTransfer',
      attrs: { in: cur, result: bright },
      children: ['R', 'G', 'B'].map((chan) => ({
        prim: `feFunc${chan}`,
        attrs: {
          type: 'linear',
          slope: r3(1 / Math.max(0.05, 1 - threshold)),
          intercept: r3(-threshold / Math.max(0.05, 1 - threshold)),
        },
      })),
    });
    out.push({ prim: 'feGaussianBlur', attrs: { in: bright, stdDeviation: r3(radius * 0.6), result: blur } });
    out.push({
      prim: 'feComposite',
      attrs: { in: blur, in2: cur, operator: 'arithmetic', k1: 0, k2: r3(amount), k3: 1, k4: 0, result: lit },
    });
    cur = lit;
  }
  if (vignette > 0) {
    const mask = rid();
    const vig = rid();
    out.push({
      prim: 'feFlood',
      attrs: { 'flood-color': '#000000', 'flood-opacity': r3(vignette), result: mask },
    });
    out.push({ prim: 'feComposite', attrs: { in: mask, in2: cur, operator: 'in', result: vig } });
    out.push({ prim: 'feBlend', attrs: { in: cur, in2: vig, mode: 'multiply' } });
  }
  return out;
}

/**
 * #591 — the SVG half of the OKLCH grade, and an honest approximation rather
 * than a port. SVG filters have no cube root, so Oklab's non-linearity cannot
 * be expressed: feColorMatrix is linear and its `hueRotate` is a YIQ rotation,
 * which is the very thing OKLCH exists to replace. This chain (hueRotate +
 * saturate + linear slope) lands in the same place for small moves and drifts
 * from the GL result as hue and chroma grow.
 *
 * Kept in sync anyway, because the alternative is worse: an unknown kind is
 * DROPPED by sanitizeFxEffects, so a GL-only grade would silently vanish from
 * the print path — a graded canvas would print ungraded, with no warning. An
 * approximation is visible and directionally right; silence is not. The five
 * template effects already carry no parity scenes by design (fxShaders.mjs
 * header), so this is a difference in degree, not in kind.
 */
function buildGrade(params, ctx, rid, src) {
  const hue = Number(params.hue) || 0;
  const chroma = Number.isFinite(Number(params.chroma)) ? Number(params.chroma) : 1;
  const lift = Number.isFinite(Number(params.lift)) ? Number(params.lift) : 1;
  const out = [];
  let cur = src;
  if (hue !== 0) {
    const id = rid();
    out.push({ prim: 'feColorMatrix', attrs: { in: cur, type: 'hueRotate', values: r3(hue), result: id } });
    cur = id;
  }
  if (chroma !== 1) {
    const id = rid();
    out.push({
      prim: 'feColorMatrix',
      attrs: { in: cur, type: 'saturate', values: r3(Math.max(0, chroma)), result: id },
    });
    cur = id;
  }
  if (lift !== 1) {
    const id = rid();
    out.push({
      prim: 'feComponentTransfer',
      attrs: { in: cur, result: id },
      children: ['R', 'G', 'B'].map((ch) => ({
        prim: `feFunc${ch}`,
        attrs: { type: 'linear', slope: r3(lift), intercept: 0 },
      })),
    });
    void id;
  }
  // Identity grade must still emit something the chain can hand on.
  if (!out.length) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  return out;
}

/**
 * #2443 — the SVG half of GRADIENT MAP, an honest approximation like
 * grade/halo: the luminance is folded into all three channels
 * (feColorMatrix), then each channel is re-cut through a 16-point table
 * sampled from the gradient (feComponentTransfer type=table), and the
 * result is mixed with the source by strength (feComposite arithmetic —
 * alpha passes through unchanged, since both sides carry the source
 * alpha). Two known drifts from the GL pass: SVG works on the
 * premultiplied chain, so the table reads a·lum rather than the straight
 * luminance the shader un-premultiplies to; and a raw document layer
 * carries no resolved stops (the scene contract attaches them only to
 * the GL chain), so the print path falls back to the default gradient
 * when the standing Look authored its own. Kept in sync for the
 * standing reason: an unknown kind is DROPPED by sanitizeFxEffects, so
 * a GL-only gradient map would silently vanish from the print path.
 * Strength 0 emits the identity pass-through the other builders use.
 */
function buildGradientMap(params, ctx, rid, src) {
  const strength = Math.min(1, Math.max(0, Number(params.strength) || 0));
  if (strength <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const stops = gradientStopsFromParams(params);
  const SAMPLES = 16;
  const table = (ch) =>
    Array.from({ length: SAMPLES }, (_, i) => r3(sampleGradient(stops, i / (SAMPLES - 1))[ch])).join(' ');
  const lum = rid();
  const mapped = rid();
  const LUM_ROW = '0.2126 0.7152 0.0722 0 0';
  return [
    {
      prim: 'feColorMatrix',
      attrs: { in: src, type: 'matrix', values: `${LUM_ROW}  ${LUM_ROW}  ${LUM_ROW}  0 0 0 1 0`, result: lum },
    },
    {
      prim: 'feComponentTransfer',
      attrs: { in: lum, result: mapped },
      children: [0, 1, 2].map((ch) => ({
        prim: `feFunc${'RGB'[ch]}`,
        attrs: { type: 'table', tableValues: table(ch) },
      })),
    },
    {
      prim: 'feComposite',
      attrs: { in: mapped, in2: src, operator: 'arithmetic', k1: 0, k2: r3(strength), k3: r3(1 - strength), k4: 0 },
    },
  ];
}

// #2466 — SLICER in print: the SVG path has no beat, and at rest the strips sit
// exactly where they were, so the builder is the identity.
function buildSlice(params, ctx, rid, src) {
  return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
}

function buildTear(params, ctx, rid, src) {
  // Stretched noise: varies along Y (bands across the height), near-constant
  // along X. Y displacement is flattened to exactly 0 via feFuncG so the
  // shear is strictly horizontal.
  const fy = r3(Math.max(0.002, params.bands / 700));
  const raw = rid(),
    flat = rid();
  return [
    {
      prim: 'feTurbulence',
      attrs: { type: 'fractalNoise', baseFrequency: `0.008 ${fy}`, numOctaves: 1, seed: 7, result: raw },
    },
    {
      prim: 'feComponentTransfer',
      attrs: { in: raw, result: flat },
      children: [{ prim: 'feFuncG', attrs: { type: 'linear', slope: 0, intercept: 0.5 } }],
    },
    {
      prim: 'feDisplacementMap',
      attrs: { in: src, in2: flat, scale: r3(params.amount * 4), xChannelSelector: 'R', yChannelSelector: 'G' },
    },
  ];
}

function buildGrain(params, ctx, rid, src, srcAlpha) {
  const n = rid(),
    ga = rid(),
    gam = rid();
  const k = r3(Math.max(0, Math.min(1, params.amount)));
  return [
    { prim: 'feTurbulence', attrs: { type: 'fractalNoise', baseFrequency: 0.9, numOctaves: 2, seed: 3, result: n } },
    // Noise alpha channel, RGB zeroed: black grain with varying opacity.
    {
      prim: 'feColorMatrix',
      attrs: { in: n, type: 'matrix', values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${k} 0`, result: ga },
    },
    // Alpha-aware: mask the grain by the chained source's own alpha so it never paints
    // the filter-region box over transparent areas.
    { prim: 'feComposite', attrs: { in: ga, in2: srcAlpha, operator: 'in', result: gam } },
    { prim: 'feComposite', attrs: { in: gam, in2: src, operator: 'over' } },
  ];
}

// #310: buildBlur removed with the roster entry — #308 retired gaussian
// blur on the GPU path, so the SVG studio builder went with it. A chain
// carrying kind 'blur' now fails closed (unknown kind: skipped) everywhere.
function buildScanlines(params, ctx, rid, src, srcAlpha) {
  // The turbulenceOctaves tier budget clamps noise detail (#192: no FX cuts).
  const octaves = Math.max(1, Math.min(4, Math.round(ctx.octaves ?? 3)));
  // Noise varies along Y (bands across the height), near-constant along X:
  // fine horizontal dark lines. Alpha-masked to the source like grain.
  const n = rid(),
    la = rid(),
    lam = rid();
  const fy = r3(Math.max(0.01, params.density));
  const k = r3(Math.max(0, Math.min(1, params.amount)));
  return [
    {
      prim: 'feTurbulence',
      attrs: { type: 'fractalNoise', baseFrequency: `0.01 ${fy}`, numOctaves: octaves, seed: 11, result: n },
    },
    {
      prim: 'feColorMatrix',
      attrs: { in: n, type: 'matrix', values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${k} 0`, result: la },
    },
    { prim: 'feComposite', attrs: { in: la, in2: srcAlpha, operator: 'in', result: lam } },
    { prim: 'feComposite', attrs: { in: lam, in2: src, operator: 'over' } },
  ];
}

/**
 * #1610 — the SVG half of DITHER, an honest approximation like grade/halo:
 * SVG filters have no pixel-addressable threshold, so the print path can
 * make the one-bit CUT but not the Bayer WEAVE — each channel quantizes
 * at the mid threshold (the weave's average behaviour), blended toward
 * the source by amount exactly as the GL pass mixes. `cell` has no SVG
 * analog and is ignored here. Kept in sync anyway for the standing
 * reason: an unknown kind is DROPPED by sanitizeFxEffects, so a GL-only
 * dither would silently vanish from the print path — a dithered canvas
 * would print smooth, with no warning. Amount 0 emits the identity
 * pass-through the other builders use.
 */
function buildDither(params, ctx, rid, src) {
  const amount = Math.min(1, Math.max(0, Number(params.amount) || 0));
  if (amount <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const q = rid();
  const cut = (prim) => ({ prim, attrs: { type: 'discrete', tableValues: '0 1' } });
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src, result: q },
      children: [cut('feFuncR'), cut('feFuncG'), cut('feFuncB')],
    },
    {
      prim: 'feComposite',
      attrs: { in: q, in2: src, operator: 'arithmetic', k1: 0, k2: r3(amount), k3: r3(1 - amount), k4: 0 },
    },
  ];
}

/**
 * #2038 — the SVG half of STIPPLE, an honest approximation like dither's:
 * SVG filters have no pixel-addressable threshold, so the print path can
 * make the one-bit CUT but not the dot screen — each channel quantizes
 * at the mid threshold (the screen's average behaviour: half the cell
 * is past the mid-radius), blended toward the source by amount exactly
 * as the GL pass mixes. `cell` has no SVG analog and is ignored here.
 * Kept in sync for the standing reason: an unknown kind is DROPPED by
 * sanitizeFxEffects, so a GL-only stipple would silently vanish from
 * the print path. Amount 0 emits the identity pass-through.
 */
function buildStipple(params, ctx, rid, src) {
  const amount = Math.min(1, Math.max(0, Number(params.amount) || 0));
  if (amount <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const q = rid();
  const cut = (prim) => ({ prim, attrs: { type: 'discrete', tableValues: '0 1' } });
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src, result: q },
      children: [cut('feFuncR'), cut('feFuncG'), cut('feFuncB')],
    },
    {
      prim: 'feComposite',
      attrs: { in: q, in2: src, operator: 'arithmetic', k1: 0, k2: r3(amount), k3: r3(1 - amount), k4: 0 },
    },
  ];
}

function buildPosterize(params, ctx, rid, src) {
  const levels = Math.max(2, Math.min(8, Math.round(params.levels)));
  const table = Array.from({ length: levels }, (_, i) => r3(i / (levels - 1))).join(' ');
  const func = (prim) => ({ prim, attrs: { type: 'discrete', tableValues: table } });
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src },
      children: [func('feFuncR'), func('feFuncG'), func('feFuncB')],
    },
  ];
}

function buildInvert(params, ctx, rid, src) {
  const flip = (prim) => ({ prim, attrs: { type: 'linear', slope: -1, intercept: 1 } });
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src },
      children: [flip('feFuncR'), flip('feFuncG'), flip('feFuncB')],
    },
  ];
}

function buildSolarize(params, ctx, rid, src) {
  const curve = (prim) => ({ prim, attrs: { type: 'table', tableValues: '0 0.5 1 0.5 0' } });
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src },
      children: [curve('feFuncR'), curve('feFuncG'), curve('feFuncB')],
    },
  ];
}

function buildEdge(params, ctx, rid, src) {
  return [
    {
      prim: 'feConvolveMatrix',
      attrs: { in: src, order: 3, kernelMatrix: '-1 -1 -1 -1 8 -1 -1 -1 -1', preserveAlpha: 'true' },
    },
  ];
}

// #1022 — SVG half of SHARPEN: a 3x3 cross unsharp kernel, centre 1+a, arms
// -a/4. One pixel radius only (SVG convolve has no radius); preserveAlpha so a
// silhouette never grows. Amount 0 emits the identity kernel.
function buildSharpen(params, ctx, rid, src) {
  const a = Math.min(2, Math.max(0, Number(params.amount) || 0));
  if (a <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const arm = r3(-a / 4);
  return [
    {
      prim: 'feConvolveMatrix',
      attrs: {
        in: src,
        order: 3,
        kernelMatrix: `0 ${arm} 0 ${arm} ${r3(1 + a)} ${arm} 0 ${arm} 0`,
        preserveAlpha: 'true',
      },
    },
  ];
}

// #1022 — SVG half of HAZE: a linear pull of each channel toward the veil.
// The GL shader weakens the veil on bright pixels; this uses the mean weight,
// so the two agree on intent, not on pixels.
function buildHaze(params, ctx, rid, src) {
  const amount = Math.min(1, Math.max(0, Number(params.amount) || 0));
  if (amount <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const lift = Math.min(1, Math.max(0, Number.isFinite(Number(params.lift)) ? Number(params.lift) : 0.5));
  const veil = 0.35 + (0.95 - 0.35) * lift;
  const k = amount * 0.75;
  return [
    {
      prim: 'feComponentTransfer',
      attrs: { in: src },
      children: ['R', 'G', 'B'].map((chan) => ({
        prim: `feFunc${chan}`,
        attrs: { type: 'linear', slope: r3(1 - k), intercept: r3(k * veil) },
      })),
    },
  ];
}

// #1490 — the SVG half of FEEDBACK WARP is the identity, honestly: the warp is temporal (previous-frame
// feedback driven by a live spectrum) and a still has neither a previous frame nor a spectrum to warp
// by — the same live-only limit the spectral path states for COLOUR (spectral-path.md, P3). What this
// builder guarantees is the print path never silently drops the item: the layer compiles, the chain
// hands on untouched, and the amount stays in the document for the live instrument. Emitting the
// pass-through the other identity cases use keeps a warp-only layer's filter byte-stable.
function buildFeedbackWarp(params, ctx, rid, src) {
  return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
}

/**
 * #2008 — the SVG half of RISO, an honest approximation like dither/halo: the
 * second pass is the source offset by the shift detent, multiplied with the
 * first, and mixed back by amount. SVG blend arithmetic works on its own
 * premultiplied terms, so print pixels differ from the GL pass in degree, not
 * in intent. Kept in sync for the standing reason: an unknown kind is DROPPED
 * by sanitizeFxEffects, so a GL-only riso would silently vanish from print.
 * Amount 0 emits the identity pass-through.
 */
function buildRiso(params, ctx, rid, src) {
  const amount = Math.min(1, Math.max(0, Number(params.amount) || 0));
  if (amount <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const shift = Math.min(4, Math.max(0, Math.round(Number(params.shift) || 0)));
  const off = rid();
  const mul = rid();
  return [
    { prim: 'feOffset', attrs: { in: src, dx: shift, dy: shift, result: off } },
    { prim: 'feBlend', attrs: { in: src, in2: off, mode: 'multiply', result: mul } },
    {
      prim: 'feComposite',
      attrs: { in: mul, in2: src, operator: 'arithmetic', k1: 0, k2: r3(amount), k3: r3(1 - amount), k4: 0 },
    },
  ];
}

/**
 * #2736 — the SVG half of BLOOM, an honest approximation like halo and grade. The GL pass gates sources by
 * OKLCH chroma, reads a hardware mip chain and fits the sum along the ray from black; SVG has none of that,
 * so this builds the same INTENT from filter primitives:
 *   - the chroma gate: |src - gray(src)| per channel (two arithmetic composites), summed into alpha and
 *     ramped by the gate, then `in` keeps the source colour only where that mask is on (grey/white drop out);
 *   - the glow: a gaussian of the gated source, radius * 0.6 (SVG has no mip chain; GL deliberately has no gaussian);
 *   - the add: arithmetic k2 = intensity, k3 = 1. SVG clips per channel here (the GL pass does not), so the
 *     print path can wash a very hot core where GL cannot. Intent matches, pixels do not.
 * Kept in sync because an unknown kind is DROPPED by sanitizeFxEffects: a GL-only bloom would silently
 * vanish from the print path. Intensity 0 emits the identity pass-through.
 */
function buildBloom(params, ctx, rid, src) {
  const intensity = Math.min(2, Math.max(0, Number(params.intensity) || 0));
  if (intensity <= 0) return [{ prim: 'feOffset', attrs: { in: src, dx: 0, dy: 0 } }];
  const rawG = Number(params.gate);
  const gate = Math.min(0.4, Math.max(0, Number.isFinite(rawG) ? rawG : 0.08));
  const rawR = Number(params.radius);
  const radius = Math.min(128, Math.max(4, Number.isFinite(rawR) ? rawR : 24));
  const rawS = Number(params.soften);
  const soften = Math.min(1, Math.max(0, Number.isFinite(rawS) ? rawS : 0.35));
  const gray = rid();
  const up = rid();
  const down = rid();
  const dsum = rid();
  const mask = rid();
  const gated = rid();
  const blur = rid();
  const arith = (a, b, k2, k3, result) => ({
    prim: 'feComposite',
    attrs: { in: a, in2: b, operator: 'arithmetic', k1: 0, k2, k3, k4: 0, ...(result ? { result } : {}) },
  });
  const out = [];
  out.push({ prim: 'feColorMatrix', attrs: { in: src, type: 'saturate', values: '0', result: gray } });
  out.push(arith(src, gray, 1, -1, up));
  out.push(arith(gray, src, 1, -1, down));
  out.push(arith(up, down, 1, 1, dsum));
  // Ramp: alpha = K * (|dR|+|dG|+|dB|) - K * 3 * gate, K wide enough that the mask is on a little above the gate.
  const K = r3(1 / 0.04 / 3);
  out.push({
    prim: 'feColorMatrix',
    attrs: {
      in: dsum,
      type: 'matrix',
      values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${K} ${K} ${K} 0 ${r3(-gate * 3 * K)}`,
      result: mask,
    },
  });
  out.push({ prim: 'feComposite', attrs: { in: src, in2: mask, operator: 'in', result: gated } });
  out.push({ prim: 'feGaussianBlur', attrs: { in: gated, stdDeviation: r3(radius * 0.6), result: blur } });
  let base = src;
  if (soften > 0) {
    const edge = rid();
    const lessOwn = rid();
    const soft = rid();
    out.push({
      prim: 'feGaussianBlur',
      attrs: { in: gated, stdDeviation: r3(Math.max(1, radius * 0.12)), result: edge },
    });
    out.push(arith(src, gated, 1, r3(-soften), lessOwn));
    out.push(arith(lessOwn, edge, 1, r3(soften), soft));
    base = soft;
  }
  out.push(arith(blur, base, r3(intensity), 1));
  return out;
}

const BUILDERS = {
  bloom: buildBloom,
  sharpen: buildSharpen,
  haze: buildHaze,
  rgbSplit: buildRgbSplit,
  displace: buildDisplace,
  halo: buildHalo,
  grade: buildGrade,
  gradientMap: buildGradientMap,
  tear: buildTear,
  slice: buildSlice,
  grain: buildGrain,
  scanlines: buildScanlines,
  dither: buildDither,
  stipple: buildStipple,
  riso: buildRiso,
  posterize: buildPosterize,
  invert: buildInvert,
  solarize: buildSolarize,
  edge: buildEdge,
  feedbackWarp: buildFeedbackWarp,
};

/**
 * Compile an effects array into filter primitives.
 * ctx: { octaves, dxMod, primBudget }
 *  - octaves: turbulence detail budget from the quality tier (displace,
 *    tear, scanlines). #192: effects are never silently simplified.
 *  - primBudget: soft ceiling — exceeding it warns (see docs/FX_LAYERS.md
 *    for why this warns instead of dropping: the binding degradation is
 *    the shed ladder, not prim counting).
 */
export function compileFxPrimitives(effects, ctx = {}) {
  const list = sanitizeFxEffects(effects);
  const prims = [];
  let n = 0;
  const rid = () => `r${n++}`;
  // Chain top-down: the first effect reads SourceGraphic/SourceAlpha; each
  // later effect reads the previous effect's output, so the stack compounds.
  // Only non-final effects get a named output id — the final effect's last
  // primitive stays implicit (it becomes the filter output), which keeps
  // single-effect stacks compiling exactly as before.
  const active = list.filter((fx) => {
    // #192: no FX culling — every sanitized effect compiles, always.
    return !!BUILDERS[fx.kind]; // unknown kind: fail closed (also guarded by sanitize)
  });
  let src = 'SourceGraphic';
  let srcAlpha = 'SourceAlpha';
  active.forEach((fx, i) => {
    const built = BUILDERS[fx.kind](fx.params, ctx, rid, src, srcAlpha);
    if (i < active.length - 1) {
      const out = rid();
      built[built.length - 1].attrs.result = out;
      src = out;
      srcAlpha = out;
    }
    prims.push(...built);
  });
  if (ctx.primBudget != null && prims.length > ctx.primBudget && !compileFxPrimitives._warned) {
    compileFxPrimitives._warned = true;
    console.warn(
      `[fx] ${prims.length} filter primitives exceed budget ${ctx.primBudget} — stacking FX is the steepest per-frame cost; consider fewer effects or layers`,
    );
  }
  return prims;
}
compileFxPrimitives._warned = false;

// ---------------------------------------------------------------------------
// String renderer (studio path + selfcheck)
// ---------------------------------------------------------------------------

function escAttr(v) {
  return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function primToString(p) {
  const attrs = Object.entries(p.attrs)
    .map(([k, v]) => ` ${k}="${escAttr(v)}"`)
    .join('');
  const kids = (p.children || []).map(primToString).join('');
  return `<${p.prim}${attrs}>${kids}</${p.prim}>`;
}

/**
 * One self-contained <filter> string. Region is clamped to the viewport
 * (MAX_FILTER_REGION = 1.0): unbounded filter regions are a silent
 * frame-rate killer, so this is a clamp, not a tier.
 */
export function renderFxFilterString(id, prims) {
  const inner = prims.map(primToString).join('');
  return `<filter id="${escAttr(id)}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">${inner}</filter>`;
}

/** Compile + render in one step (studio convenience). */
export function fxFilterStringForLayer(layer, ctx = {}) {
  const prims = compileFxPrimitives(layer.effects, ctx);
  if (!prims.length) return null;
  return renderFxFilterString(fxFilterId(layer.id), prims);
}
