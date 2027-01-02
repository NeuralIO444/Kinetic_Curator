/**
 * GL scene contract — Phase 0 (#186).
 *
 * The exact data the future WebGL backend consumes, built from the app's
 * existing resolved-layer data with no GL code and no store/schema changes.
 * The builder is a pure data transform: resolveLayers() output + project
 * doc + render caps in, versioned scene object out.
 *
 * Frozen decisions baked in:
 * - Effect stacks execute top-down in array order (#185): the first effect
 *   reads the layer's source, each later effect reads the previous effect's
 *   output. The contract records the stack verbatim (sanitized); Phase 2
 *   changes only the compiler target, never the order.
 * - An FX layer wraps all content accumulated below it (buildLayerStack
 *   fold); the precomputed `fxWraps` array captures that fold exactly.
 * - Filter rasterization stays outside the determinism contract (as in
 *   fxFilters.js) — parity for FX scenes uses the relaxed policy.
 *
 * Versioning: GL_CONTRACT_VERSION bumps on any breaking shape change.
 * Additive fields do not bump the version. Consumers must reject
 * `version` values they don't understand.
 */

import { isGrowMark } from '../data/growMarks.mjs'; // GROW
import { isCountMark } from '../data/countMarks.mjs'; // COUNT
import { sanitizeFxEffects, FX_EFFECT_KINDS } from '../fx/fxFilters.js';
import { withGradientStops } from '../fx/gradientMap.mjs'; // #2443 — resolve the gradient map's per-Look stops into the chain
import { withSlicer } from '../fx/slicer.mjs'; // #2466
import { contractDistort, distortError } from './itemDistort.mjs'; // #2010 P3: the shared distortion channel
import { sanitizeMathEffects, MATH_OP_KINDS, mathTrackWetCeiling } from '../fx/mathFilters.js';
import { sanitizeStratumRotation } from '../state/stratumRotation.js'; // #2038 — per-stratum rotation detents
import {
  sanitizeAccumOptics,
  sanitizeAccumTunnel,
  sanitizeAccumPrism,
  sanitizeAccumFlow,
  sanitizeAccumEchoes,
  sanitizeAccumAgeBuffer,
  sanitizeAccumScan,
  sanitizeAccumScanDirection,
} from './accum.mjs';
import { normalizeSeedOffsets } from '../engine/kernel/rng.js';
import { expandCreatureInstances, davisFitOf, sanitizeFigurePalette } from '../engine/creatureRig.js'; // #1851 — creature rigs, #1945 role deal; #2568 slice 1 — the figure palette door
import { recordKinemeDrops } from '../engine/kernel/tracks/patchDiag.mjs'; // #2820 — kineme table drops, never silent
import { LIVE_DRAW_LAW, isDrawLawVersion } from '../engine/drawBands.mjs'; // WEAVE DO3 (#2897): the shared FLOOR
import { spinFigures } from '../engine/figureSpin.mjs'; // #2831 — ROTATE spin carries a rig's parts with its body
import { poseFigure } from '../engine/motionCore/rigSources.js'; // #2119 step 3.3 — the figure poser the expansion is re-piped through
// #2119 step 3.3 — registration is the consuming seam's job (step 3.1's note): the kineme sources poseFigure resolves bone
// sources through. #2826: the table's slots are filled from the same sources.
import { kinemeSlotEntry } from '../engine/motionCore/kinemeSources.js';
import { contractLight } from '../data/light.js';
import { sanitizeWorld } from '../data/world.js'; // #2104: the Canon world record
import { chapterStyleResponse, applyMaterialLight } from '../data/canon/response.js'; // #2104 Q2: the standing style's material answers the sun
import { sanitizeFieldBody } from '../engine/dishFluidChannel.mjs'; // #2178: the ferrofluid's GPU field-body descriptor (the door)
import { sanitizeMagnets, FLUID_GRID_COLS, FLUID_GRID_ROWS } from '../engine/dishFluid.mjs'; // #2178: the pull field's magnet door + dish grid
import { musicalView, resolvePhrase, phraseEntry, phrasePairEntry, phrasePairFades } from '../data/kinemePhrases.js'; // #2118: kineme phrases
import {
  KINEME_KINDS,
  KINEME_TABLE_MAX,
  getKineme,
  getKinemePhrase,
  getAssetKineme,
  kinemePhase,
  sanitizeAssetKineme,
  rotateSpinKineme,
  spinSignedPeriod,
  spinVariant,
  BEND_KINEME_ID,
} from '../data/kinemes.js';
import { KINEME_PHASE_LAW, LIVE_CLOCK_LAW, usesNotePeriods } from '../engine/clockLaw.mjs'; // Beat clock BC3 (#2815)
import { stripFramesFor } from '../data/cellKinemes.js';
import {
  regionsForAsset,
  regionAssignmentFor,
  selectAnimatedRegions,
  isStrokeRegion,
  bendSlicesFor,
  REGION_TAG_CAP,
} from '../data/regionKinemes.js';
import { resolvePalette } from '../data/palettes.js';
import { darkestSwatch, poolColors } from './contactShadow.mjs'; // #1183 contact shadow colour, #2796 POOL's
import {
  chromeHorizonFrom,
  chromeStopsFromPalette,
  hasChromeHorizon,
  CHROME_STOPS_COUNT,
} from '../engine/chromeBody.mjs'; // #2767 (Loot CH1)
import { COALESCE_MAX_FIELDS } from '../engine/dishCoalesce.mjs'; // #1411 coalescence field cap
import { sanitizePattern } from '../state/patternTrack.js';
import { patternPalette } from '../pattern/patternSource.js';

export const GL_CONTRACT_VERSION = 1;

/** Canvas the contract is built for (matches studio/render.mjs). */
export const CONTRACT_CANVAS = Object.freeze({ w: 1000, h: 700 });

const KNOWN_BLENDS = new Set([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
  'plus-lighter',
]);

const r3 = (v) => Math.round(Number(v) * 1000) / 1000;
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v)));

/**
 * Sanitize a doc layer's `matte` field (#154 re-plan, landed in #189 as a
 * mask texture — never the SVG mask/feColorMatrix path).
 *
 * Shape: { sourceId, mode: 'alpha'|'luma', invert }. Returns null when the
 * field is absent or unusable; the backend then renders the layer normally
 * (fail closed). Additive: does not bump GL_CONTRACT_VERSION.
 */
export function sanitizeMatte(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.sourceId !== 'string' || !raw.sourceId) return null;
  return {
    sourceId: raw.sourceId,
    mode: raw.mode === 'luma' ? 'luma' : 'alpha',
    invert: !!raw.invert,
  };
}

function hexColor(c, fallback = '#000000') {
  const s = String(c || '');
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

const r5 = (v) => Math.round(Number(v) * 100000) / 100000;

/**
 * Phase 2 S2 — sanitize a resolver item's wing-warp mesh (engine/wingWarp.mjs) into the contract.
 *
 * Shape: { pos: [x, y, ...] (scene space), uv: [u, v, ...] (quad-corner space, the mapping QUAD_VS
 * applies), idx: [i, ...] }. The mesh rides ONLY on a bent wing item — the builder emits none at rest —
 * so an unbent contract (and its hash) is exactly the pre-S2 contract. Fail closed like sanitizeMatte:
 * any malformed or oversized mesh is dropped and the item draws as its plain quad. Positions round to
 * r3 like every contract number; UVs to 5 places (sub-texel on a 400px cell).
 */
export function sanitizeMesh(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { pos, uv, idx } = raw;
  if (!Array.isArray(pos) || !Array.isArray(uv) || !Array.isArray(idx)) return null;
  const verts = pos.length / 2;
  if (pos.length % 2 || uv.length !== pos.length || !Number.isInteger(verts) || verts < 4 || verts > 128) return null;
  if (!idx.length || idx.length % 3 || idx.length > 768) return null;
  const outPos = new Array(pos.length);
  const outUv = new Array(uv.length);
  for (let i = 0; i < pos.length; i++) {
    if (!Number.isFinite(pos[i]) || !Number.isFinite(uv[i])) return null;
    outPos[i] = r3(pos[i]);
    outUv[i] = r5(uv[i]);
  }
  const outIdx = new Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    if (!Number.isInteger(idx[i]) || idx[i] < 0 || idx[i] >= verts) return null;
    outIdx[i] = idx[i];
  }
  return { pos: outPos, uv: outUv, idx: outIdx };
}

/**
 * Map one placement item to a contract instance (an instanced quad).
 * Draw order = array order; the backend must not re-sort.
 */
function toInstance(item, layerId, itemBlend, deformShed = false) {
  const s = Number(item.scale) || 0;
  const mirrored = !!item._mirrored;
  // #1202 — non-uniform scale: item.scaleY rides the Y range when X/Y are
  // unlinked, and falls back to the X scale when linked (or absent).
  const sy = Number(item.scaleY ?? s) || 0;
  return {
    asset: String(item.assetId),
    layer: layerId,
    x: r3(item.x),
    y: r3(item.y),
    scaleX: r3(mirrored ? -s : s),
    scaleY: r3(sy),
    rotation: r3(item.rotation), // degrees, clockwise (SVG convention)
    tint: hexColor(item.color),
    accent: hexColor(item.accent),
    opacity: clamp01((Number(item.alpha) || 0) / 100),
    // #623: the smear move drives synthetic per-frame velocity from
    // blendItems; QUAD_VS (velocitySmear) stretches the quad along it.
    // Absent (the common case) reads as zero — exactly the old path.
    vx: Number(item.vx) || 0,
    vy: Number(item.vy) || 0,
    blend: KNOWN_BLENDS.has(itemBlend) ? itemBlend : 'normal',
    zTier: Number(item.zTier) || 0,
    key: String(item.key ?? ''),
    seedOffset: Number(item.seedOffset) || 0,
    // a mark halfway through becoming another one lets go of its bend (gl/markSeed.mjs markWord); absent at rest
    ...(r3(item.loose || 0) > 0 ? { loose: r3(item.loose) } : {}),
    // GROW: how much of a line mark is drawn while it arrives or leaves (engine/kernel/itemMorph.mjs); absent = all of it
    ...(Number.isFinite(item.grow) && item.grow < 1 ? { grow: r3(Math.max(0, item.grow)) } : {}),
    // #1410 — petri dish B1 impact deform: [axisX, axisY, amount], the
    // world-space squash QUAD_VS applies (area-preserving). The key rides
    // only on a body that is actually dented or wobbling, and never when
    // shed, so an undeformed contract (and its hash) is exactly what it
    // was before B1.
    // The amount is rounded to 3 places like every contract number, so a wobble under 0.0005 would round to 0
    // and fail the (0, 1] check below on EVERY frame it rode (the capture never got a clean frame): such a
    // body is simply at rest and carries no key.
    ...(!deformShed && r3(Math.min(1, item.deformAmt || 0)) > 0
      ? { deform: [r3(item.deformAxisX || 0), r3(item.deformAxisY || 0), r3(Math.min(1, item.deformAmt))] }
      : {}),
    // Phase 2 S2 — the wing-warp mesh rides the same conditional way: present only on a bent wing
    // item (the builder emits none at rest), so a neutral contract is byte-identical to pre-S2.
    // The renderer draws it through MESH_VS + the shared QUAD_FS at the item's list position.
    ...((m) => (m ? { mesh: m } : {}))(item.mesh ? sanitizeMesh(item.mesh) : null),
    // #1547 — the glass flag rides only when set (the deform precedent
    // above): packInstanceData reads it into a_glass, selecting the
    // #1129 soft-bevel / caustic / striation terms in the quad shader.
    // Before M1 the flag died at this seam — buildPlacements set it on
    // items and no contract instance carried it, so v_glass was 0 on
    // every contract render and the #1129 lighting was unreachable.
    // Absent (the common case) the packer reads enamel, exactly the
    // old path, and the contract hash is unchanged.
    ...(item.glass ? { glass: true } : {}),
    // #1548 — the plate flag rides the same way (Materials M2):
    // packInstanceData reads it into a_plate, selecting the radial
    // plate ramp on the ink channel in the quad shader. Absent (flat /
    // wash / stipple / glass strata) the contract is byte-identical.
    ...(item.plate ? { plate: true } : {}),
    // #1549 — the wash and stipple flags ride the same way (Materials
    // M3): packInstanceData folds them into the same a_plate tail slot
    // as body codes 2 and 3, selecting the vertical wash ramp / the
    // stipple dot screen on the ink channel in the quad shader.
    // Absent (the common case) the contract is byte-identical.
    ...(item.wash ? { wash: true } : {}),
    ...(item.stipple ? { stipple: true } : {}),
    // #2767 (Loot CH1) — the chrome fill flag rides the same conditional way:
    // packInstanceData encodes it as material body code 4 in a_plate, so it
    // composes with glass (a_glass) and unflagged contracts stay byte-identical.
    ...(item.chrome ? { chrome: true } : {}),
    // #1585 (Materials M4) — the body's tunables ride the same way:
    // buildPlacements stamps `matParams` only when the stratum's
    // knobs moved off the shipped defaults, so an unmoved Look's
    // contract (and its hash) is exactly the pre-M4 contract, and the
    // packer fills the param attribute from the leaves' defaults
    // whenever the key is absent. Rounded to 3 places like every
    // contract number.
    ...(Array.isArray(item.matParams) ? { mat: item.matParams.map((v) => r3(v)) } : {}),
    // Phase 2 S4 — the engraving rides the same way: creature.js stamps
    // `engrave` (16 numbers: the spine joints in the body item's quad
    // frame + [count, spacing, width, strength], engine/engraveBody.mjs)
    // only on an engraved body item; packInstanceData reads it into the
    // appended a_eng* attributes, selecting the contour-line finish in
    // the quad shader. Absent (every non-creature instance, and every
    // creature while the finish is off) the contract is byte-identical.
    ...(Array.isArray(item.engrave) ? { engrave: item.engrave.map((v) => r3(v)) } : {}),
    // WEAVE DO3 (#2897) / #2828 — carry `band: 'floor'` only when stamped so floorFirst lifts it to FLOOR under drawLaw 1.
    ...(item.band === 'floor' ? { band: 'floor' } : {}),
    // #2010 P3 — the shared distortion channel rides the same way (gl/itemDistort.mjs): [shear, melt, tear, seed],
    // present only when a producer stamped a non-zero record on the item, so an undistorted contract (and its hash)
    // is byte-identical. packInstanceData reads it into the appended a_dist attribute.
    ...((d) => (d ? { distort: d } : {}))(contractDistort(item.distort)),
    // GARDEN (#2842) — a moving GARDEN mark's bloom weight (engine/gardenTrails.mjs tagGardenMotion), drawn by the renderer's
    // per-mark glow pass (gl/glowPass.mjs). Rides only on a tagged mark, so a frame with nothing moving is byte-identical.
    ...(r3(Math.min(1, Number(item.gardenBloom) || 0)) > 0 ? { glow: r3(Math.min(1, item.gardenBloom)) } : {}),
  };
}

/**
 * Precompute the buildLayerStack fold: FX layers wrap the composite
 * accumulated below them. Returns { wraps, shedFxLayerIds }: ordered wrap
 * groups (each names the FX layer, its filter id, its opacity, and the ids
 * of ALL content layers below it, bottom-up — empty when the FX layer sits
 * at the very bottom), plus the ids of any FX layer that did NOT get a
 * wrap. Every FX layer with effects gets a wrap: the canvas background is
 * below the bottom layer, so there is always something to wrap; only an
 * over-budget FX layer lands in shedFxLayerIds (reported, never silent).
 *
 * #227: the renderer's wrap input is the whole composite below the FX
 * layer — the current main image (background + every lower layer's output,
 * including lower FX layers) with the pending segment folded over it —
 * so each FX layer genuinely adjusts everything below it.
 *
 * Mirrors studio/render.mjs exactly, including the shed rules: the tier's
 * maxFxLayers budget drops FX layers past the budget, and a layer whose
 * effects sanitize to nothing produces no filter (fxFilterStringForLayer
 * returns null) — both pass content through unwrapped (no wrap entry).
 *
 * #192: the shed is REPORTED, never silent. Every FX layer that loses its
 * wrap lands in shedFxLayerIds and the contract carries it as
 * `shed.fxLayerIds` — the silent-cull trap (an FX layer shown in the UI
 * while culled) must not survive in any form. With maxFxLayers retired as
 * a tier budget (all live tiers are Infinity), this is empty in normal
 * operation; it stays wired so a future cap can never go silent again.
 * Additive: does not bump GL_CONTRACT_VERSION.
 */
function buildFxWraps(resolvedLayers, caps) {
  const wraps = [];
  const shedFxLayerIds = [];
  const maxFx = caps?.maxFxLayers ?? Infinity;
  // #227: an FX layer wraps EVERYTHING below it, so the fold tracks all
  // content below each FX layer — not just the segment since the previous
  // FX layer. An FX layer stacked directly above another FX layer still
  // gets a wrap (its input is the lower FX layer's output). Every FX layer
  // with effects gets a wrap: the canvas background is below the bottom
  // layer, so "everything below" always includes it (the renderer seeds
  // each wrap from the current main composite, background included).
  let below = [];
  let fxIndex = 0;
  for (const rl of resolvedLayers) {
    if (rl.isFx) {
      // #1010 — MATH tracks ride the same wrap machinery; their chain
      // sanitizes against the math catalog instead.
      const fx = rl.isMath ? sanitizeMathEffects(rl.layer?.effects) : sanitizeFxEffects(rl.layer?.effects);
      let opacity = clamp01(rl.layerOpacity ?? 1);
      // HUE ROTATE's default wet ceiling: the grade can never run hotter
      // than 50% while the dangerous op is in the chain. One rule, shared with
      // the wet slider (#1023), so the UI cannot show what this refuses.
      if (rl.isMath) opacity = Math.min(opacity, mathTrackWetCeiling(rl.layer));
      if (fxIndex < maxFx && fx.length > 0) {
        wraps.push({
          fxLayerId: rl.id,
          filterId: `fx-${String(rl.id).replace(/[^A-Za-z0-9_-]/g, '_')}`,
          opacity,
          contentLayerIds: below.map((l) => l.id),
          // #2038 — the stratum's rotation detent rides the wrap only
          // while non-zero: the renderer seeds the wrap in the rotated
          // frame and rotates the result back, so the effect field
          // turns and the picture below keeps its geometry. Absent, the
          // wrap (and the contract hash) is exactly what it was.
          ...(sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation)
            ? { rotation: sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation) }
            : {}),
        });
      } else if (fx.length > 0) {
        // Over budget: the wrap is shed, and the layer id is reported so
        // the shed can never be silent.
        shedFxLayerIds.push(rl.id);
      }
      fxIndex += 1;
    } else {
      below.push(rl);
    }
  }
  return { wraps, shedFxLayerIds };
}

/**
 * Build the scene contract.
 *
 * @param {object} args
 * @param {object} args.doc — project document (seed, quality, layers…)
 * @param {Array} args.resolvedLayers — resolveLayers(doc, {caps}) output
 * @param {object} [args.caps] — render caps (recorded for provenance)
 * @param {object|null} [args.accum] — { enabled, fade, optics, tunnel, prism, flow, echoes, scan, scanDirection, background, ageBuffer } or null
 * @returns versioned, JSON-serializable scene object
 */
const warnedMaterials = new Set();

/**
 * Disclose — don't silently drop — the materials that don't survive
 * studio.py still (#168, "live and studio agree or refuse").
 *
 * The historical vocabulary is COMPLETE in GL since #1549 (Materials
 * M3): 'glass' engages the #1129 machinery (#1547, M1), 'plate'
 * paints its radial ramp on the ink channel (#1548, M2), and 'wash'
 * (vertical accent→ink ramp) and 'stipple' (dot-field screen) paint
 * theirs on the same channel via the contract's wash/stipple flags
 * (#1549, M3) — in the live tab, and in composed (miner) stills via
 * the retired defs themselves. This warning is not about the live
 * tab or composed stills; it discloses the one surface where two of
 * the four still don't survive: `studio.py still` (and the accum
 * still), the headless GL export (renderExportViaGL →
 * createRenderer, u_liveTint = 0). That renderer has no channel
 * decomposition to ramp against, so the two COLOUR-RAMP bodies —
 * plate and wash — render flat there. The other two survive the
 * export: glass's body is placement-level (alpha + sort, and its
 * bevel terms sit outside the tint path), and stipple's screen is
 * applied to the atlas sample itself, which needs no channel
 * decomposition. Plate and wash are therefore disclosed here — warn
 * once per material per process, like studio/blendFallback.mjs —
 * until the export atlas bake carries their ramps at bake time.
 *
 * @param {Array} resolvedLayers — resolveLayers(doc, {caps}) output
 */
export function warnUnsupportedMaterials(resolvedLayers) {
  const used = new Set();
  for (const L of resolvedLayers || []) {
    const mat = L.layoutParams?.material;
    if (mat === 'plate' || mat === 'wash') {
      if (Array.isArray(L.items) && L.items.some((it) => it.role === 'wing')) {
        used.add(mat);
      }
    }
    if (Array.isArray(L.items) && L.items.some((it) => it.chrome)) {
      used.add('chrome');
    }
  }
  for (const mat of used) {
    if (warnedMaterials.has(mat)) continue;
    warnedMaterials.add(mat);
    console.warn(
      `[export] material "${mat}" renders flat in studio stills (#168): ` +
        'its colour-ramp body renders in the live tab and in composed stills, but the GL export ' +
        '(studio.py still) has no channel decomposition to ramp against. See docs/QUALITY.md.',
    );
  }
}

/** #1127 — a layer's ROTATE spin in rev/s: finite, 0..1, anything else is still. */
const spinOf = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(1, n) : 0;
};
/**
 * #2905 — under the OS reduced-motion setting, ROTATE spin keeps turning at a quarter of its rate (Matt, 2026-12-18):
 * still the layer's look, gentler. Read in ONE place (the layer's rev/s below), so plain marks (the shader spin
 * kineme) and figures (engine/figureSpin.mjs, #2831) slow together. Off (the default) is byte-identical.
 */
export const REDUCED_MOTION_SPIN = 0.25;

/**
 * #1183 contact shadow — is it shed? Tier 2 (Matt, 2026-10-12): it goes only after the tier-1 extras are already
 * gone (perfTier1) AND the quality has stepped down to PERF, as one piece. Exports and stills never shed it.
 */
export function contactShadowShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1482 P3 — spectrum marks go quiet on the same rung as the contact shadow: after the tier-1 extras are gone
 * (perfTier1) AND the quality has stepped down to PERF. Before body counts are touched.
 */
export function spectrumMarksShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * teamLab TL4.2 (#2743) — the TRAILS shed rung: trails stand down on the contact shadow's rung (perfTier1 AND quality PERF), as
 * ONE piece, after the tier-1 extras and before body counts. The stage then holds nothing (kc-trail/1 `shedTo(0)`).
 */
export function trailsShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1431 KINEME C — cell kinemes (strip playback inside the mark) park on
 * cell 0 on the same tier-2 rung as the spectrum marks: after the tier-1
 * extras are gone (perfTier1) AND quality has stepped down to performance.
 * Shed pins the canonical frame — cell 0, the frame the pre-#1431
 * single-cell bake carried. Exports and stills never shed: their docs do
 * not carry the live governor state, so the predicate is false there.
 */
export function cellKinemesShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1433 (R2) — the region-kineme freeze: region motion sheds on the
 * tier-2 rung, with the cell kinemes and spectrum marks (after the
 * tier-1 extras are gone AND quality has stepped down to performance).
 * The freeze tightens the region budget to 0: regions still draw, at
 * rest — only their motion sheds. Exports and stills never freeze:
 * their docs do not carry the live governor state.
 */
export function regionKinemesFrozen(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1433 (R2) — the collapse, one rung deeper than the freeze: the
 * regions themselves go and the pack draws the single original quad
 * (the pre-R2 code path — exact, not a re-render). Needs the freeze
 * rung PLUS any deeper governor cut: asset thinning, the count clamp,
 * or the motion freeze (slowRender).
 */
export function regionCollapseShed(doc) {
  return regionKinemesFrozen(doc) && !!(doc && (doc.assetThin || doc.perfClamp || doc.slowRender));
}

/**
 * #2568 slice 4 — is figure ornament shed? The FIRST presentation rung (the ruled order: ornament sheds
 * first, then the ground, then the figure collapses): it goes the moment the governor's tier-1 shed is
 * active, at any quality — the dishCoalesceShed shape, one rung BEFORE the shadow and the ground.
 * Ornament is pure decoration; it is the first thing the figure gives up. Exports and stills never shed:
 * their docs carry no governor state, so the predicate is false there.
 *
 * (Stage C step 0 re-ladder: Stage B had this predicate on the tier-2 shape and the ground on the
 * region-collapse shape, so at the seam the ground could only shed once the figure had ALREADY
 * collapsed to body-alone — slice 3's acceptance, a shed ground under a standing dressed figure,
 * could never occur live. The ladder now reads: tier 1 → ornament off, ground + dressed figure stand;
 * tier 2 → ground off too, the dressed graded figure stands on ink + grading; the deeper region-collapse
 * rung → body alone.)
 */
export function figureOrnamentShed(doc) {
  return !!(doc && doc.perfTier1);
}

/**
 * #2568 slice 3 — is the figure ground shed? The SECOND presentation rung: the contact-shadow rung's
 * shape — after the tier-1 extras are gone (perfTier1) AND quality has stepped down to performance.
 * Under it the figure still stands — ink + grading carry it. Exports and stills never shed.
 */
export function figureGroundShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1433 (R2) — how many of a mark's tagged regions may animate
 * individually this frame. The caller's device-class budget
 * (doc.regionBudget — 12 desktop / 8 iPad-class; data/quality.js
 * REGION_BUDGETS) is the ceiling; reduced motion (regions hold rest)
 * and the freeze rung tighten it to 0. Absent a caller budget the
 * ceiling is the tag cap, so exports and stills animate every
 * assigned region.
 */
export function regionAnimBudget(doc) {
  if (doc && doc.reducedMotion) return 0;
  if (regionKinemesFrozen(doc)) return 0;
  const b = Number(doc?.regionBudget);
  if (!Number.isFinite(b)) return REGION_TAG_CAP;
  return Math.max(0, Math.min(REGION_TAG_CAP, Math.floor(b)));
}

/**
 * #1410 petri dish B1 — is impact deform shed? Same tier-2 rung as the
 * contact shadow, by the same rule (spec §7 ladder: FX finishes first,
 * then deform, then radius fidelity and body counts): it goes only after
 * the tier-1 extras are already gone (perfTier1) AND quality has stepped
 * down to performance. Exports and stills never shed it — their docs do
 * not carry the live governor state, so the predicate is false there.
 */
export function dishDeformShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1411 petri dish B2 — is coalescence shed? Tier 1 (spec §5: it "sheds
 * with the FX finishes", first on the ladder): it goes the moment the
 * governor's tier-1 shed is active, at any quality — one rung BEFORE
 * the shadow and deform. Exports and stills never shed it: their docs
 * do not carry the live governor state.
 */
/**
 * #2010 P3 — the distortion channel's heat (gl/itemDistort.mjs). The spec's shed law: treatment fidelity sheds on
 * HEAT, never on/off — a distorted poem must not snap plain mid-performance. On the deform rung (tier 2: tier-1
 * extras gone AND quality at performance) every distortion is drawn at DISTORT_SHED_HEAT of its strength; otherwise
 * at full. Exports and stills never shed (their docs carry no governor state).
 */
export const DISTORT_SHED_HEAT = 0.5;
export function distortHeatOf(doc) {
  return dishDeformShed(doc) ? DISTORT_SHED_HEAT : 1;
}

export function dishCoalesceShed(doc) {
  return !!(doc && doc.perfTier1);
}

/**
 * #1412 petri dish B3 — is pigment exchange shed? Tier 2, deform's
 * rung and rule (spec §7 ladder: FX finishes first, then deform +
 * exchange, then radius fidelity and body counts): it goes only after
 * the tier-1 extras are already gone (perfTier1) AND quality has
 * stepped down to performance. The shed stops the trade in the engine
 * (the resolver forwards it spread-only into update()); colour
 * already earned is history and stays — a shed never repaints a body.
 * Exports and stills never shed it: their docs do not carry the live
 * governor state, so the predicate is false there and their bakes
 * trade exactly as the live dish did.
 */
export function dishPigmentShed(doc) {
  return !!(doc && doc.perfTier1) && String(doc.quality || '') === 'performance';
}

/**
 * #1411 — a content layer's coalescence fields for the contract, or
 * null (the key is then omitted, so every contract without a merge, and
 * its hash, is exactly what it was). Sanitized fail-closed like the
 * shadow: finite geometry, radius above 0, factor in (0, 1] AFTER the
 * contract's 3-place rounding (a factor that rounds to 0 is rest, not
 * a merge), tint a #rrggbb hex; anything else drops the field.
 */
export function contractCoalesce(rl, shed) {
  if (shed || !Array.isArray(rl?.coalesce) || rl.coalesce.length === 0) return null;
  const out = [];
  for (const f of rl.coalesce) {
    if (!f || typeof f !== 'object') continue;
    const x = Number(f.x);
    const y = Number(f.y);
    const r = Number(f.r);
    const fac = r3(Number(f.f));
    const tint = typeof f.tint === 'string' ? f.tint.toLowerCase() : '';
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!Number.isFinite(r) || !(r > 0)) continue;
    if (!(fac > 0) || fac > 1) continue;
    if (!/^#[0-9a-f]{6}$/.test(tint)) continue;
    out.push({ x: r3(x), y: r3(y), r: r3(r), f: fac, tint });
    if (out.length >= COALESCE_MAX_FIELDS) break;
  }
  return out.length ? out : null;
}

/**
 * #1183 — a content layer's contact shadow for the contract, or null (the key is then omitted, so every contract
 * without a shadow, and its hash, is exactly what it was). Needs the knob above 0 and a PATTERN below (decision 4).
 */
export function contractShadow(rl, groundBelow, shed) {
  if (shed || !groundBelow) return null;
  const a = Number(rl?.layoutParams?.groundShadow);
  if (!Number.isFinite(a) || !(a > 0)) return null;
  return { amount: Math.round(Math.min(1, a) * 1000) / 1000, color: darkestSwatch(rl.palette) };
}

/**
 * #2178 — the ferrofluid's pull field for the creature expansion, read off the doc the loop
 * builds from the resolver's plan: { density, magnets, pull, aspectHW, W, H } or null. The
 * density array is validated by shape only (it is the fluid stage's own published array,
 * never retained past the frame); the magnets go through the kernel's door. The field is
 * consumed by the expansion's pull samplers and never lands on the contract — the pull is a
 * pose input, and the poses it bends are already the contract's instances.
 */
function pullFieldOf(doc) {
  const raw = doc && doc.fluidPull;
  if (!raw || typeof raw !== 'object') return null;
  const density = raw.density;
  if (!density || typeof density.length !== 'number' || density.length !== FLUID_GRID_COLS * FLUID_GRID_ROWS)
    return null;
  const W = Number(raw.W);
  const H = Number(raw.H);
  if (!(W > 0) || !(H > 0)) return null;
  const pull = Number(raw.pull);
  const aspectHW = Number(raw.aspectHW);
  return {
    density,
    magnets: sanitizeMagnets(raw.magnets),
    pull: Number.isFinite(pull) ? Math.min(1, Math.max(0, pull)) : 0,
    aspectHW: Number.isFinite(aspectHW) && aspectHW > 0 ? aspectHW : H / W,
    W,
    H,
  };
}

/**
 * #2568 slice 1 — the figure palettes for the creature expansion: each resolved layer's own palette,
 * validated through the expansion's door (sanitizeFigurePalette), keyed by layer id — a creature tile
 * wears the palette of the layer it stands on. The palettes are consumed by the expansion and never land
 * on the contract, so a contract without a figure-gated tile is exactly what it was. Null when no layer
 * carries a usable palette.
 */
function figurePalettesOf(resolvedLayers) {
  const map = new Map();
  for (const rl of resolvedLayers || []) {
    if (!rl || rl.isFx || rl.isMath) continue;
    const pal = sanitizeFigurePalette(rl.palette);
    if (pal) map.set(String(rl.id), pal);
  }
  return map.size ? map : null;
}

/** WEAVE DO3 (#2897) — the contract's draw law: a known doc.drawLaw (a take played back names its own), else the live law. */
export function contractDrawLaw(doc) {
  return doc && isDrawLawVersion(doc.drawLaw) ? doc.drawLaw : LIVE_DRAW_LAW;
}
/** A blend mode that is melting into another (gl/layerEase.mjs): { blendFrom: { mode, mix } }, carried only while it does. */
function blendFromOf(layer) {
  const f = layer?.blendFrom;
  if (!f || !KNOWN_BLENDS.has(f.mode) || !(f.mix >= 0 && f.mix < 1)) return {};
  return { blendFrom: { mode: f.mode, mix: f.mix } };
}

/**
 * WEAVE DO3 (#2897, spec D6 / W4) — the shared FLOOR: under drawLaw 1 a layer's FLOOR items (band 'floor': the figure
 * ground and the beast trace, tagged where creatureRig makes them) move to the bottom of that layer's content, keeping
 * their relative order; everything else keeps its order. Law 0, or a list with no floor item, is returned as it is.
 */
export function floorFirst(instances, drawLaw) {
  if (drawLaw !== 1 || !instances.some((it) => it && it.band === 'floor')) return instances;
  const byLayer = new Map();
  for (const it of instances) {
    const k = it.layer;
    if (!byLayer.has(k)) byLayer.set(k, { floor: [], rest: [] });
    byLayer.get(k)[it.band === 'floor' ? 'floor' : 'rest'].push(it);
  }
  // layers keep the order they first appear in (a layer's instances are contiguous: the stage packs layer by layer)
  const out = [];
  for (const { floor, rest } of byLayer.values()) out.push(...floor, ...rest);
  return out;
}

// #2821 — kinemeCap: the kineme table's slot count, KINEME_TABLE_MAX (256, the QUAD_VS table texture's width) unless a
// caller names a smaller one. The overflow law (drop + report, #2820) is the same at any cap; the selfchecks pin it at
// the old 16, which a real library can no longer fill.
export function buildSceneContract({ doc, resolvedLayers, caps = null, accum = null, kinemeCap = KINEME_TABLE_MAX }) {
  if (!doc || typeof doc !== 'object') throw new TypeError('buildSceneContract: doc required');
  if (!Array.isArray(resolvedLayers)) throw new TypeError('buildSceneContract: resolvedLayers required');
  if (!(Number.isInteger(kinemeCap) && kinemeCap >= 1 && kinemeCap <= KINEME_TABLE_MAX))
    throw new RangeError(`buildSceneContract: kinemeCap must be an integer 1..${KINEME_TABLE_MAX}`);

  // Beat clock BC3 (#2815): the clock law this frame plays, for the kineme periods. The loop's phrase view names it
  // (gl/frameClock.mjs phraseViewOf: a played v0 / v1 take keeps its periods); a still or an export names none = live.
  // A project's own `clockLaw` note is not read: live play of that project runs the live law too (projectDocument.js).
  const clockLaw = doc.musical?.law ?? LIVE_CLOCK_LAW;

  const layers = [];
  const instances = [];
  const spinning = new Map(); // #1127: instance -> ROTATE spin (rev/s) of its layer
  const assetIds = new Set();
  // Doc layers are looked up by id for fields resolveLayers() doesn't
  // forward (matte); the app model itself is untouched (#189).
  const docLayerById = new Map((doc.layers || []).filter((l) => l && l.id != null).map((l) => [String(l.id), l]));

  const shadowShed = contactShadowShed(doc); // #1183
  const deformShed = dishDeformShed(doc); // #1410
  const coalesceShed = dishCoalesceShed(doc); // #1411
  let groundBelow = false; // #1183: a visible PATTERN layer has been laid down below the current one
  for (const rl of resolvedLayers) {
    if (rl.isFx && !rl.isMath) {
      layers.push({
        id: String(rl.id),
        name: String(rl.layer?.name ?? rl.id),
        type: 'fx',
        visible: true, // resolved layers are pre-filtered for visibility
        opacity: clamp01(rl.layerOpacity ?? rl.layer?.layerOpacity ?? 1),
        blend: 'normal', // FX wrap groups carry no blend mode (buildLayerStack)
        // #2443 — a gradientMap step carries the standing Look's resolved
        // stops (per-Look recipe constants, attached here so the take
        // records the exact stops it renders with; a no-op for every
        // other kind, so contracts without the item stay byte-identical).
        // #2466 — a slice step likewise gets the Look's constants and this frame's drive (rl.slice).
        fx: withSlicer(
          withGradientStops(sanitizeFxEffects(rl.layer?.effects), doc.layoutParams?.composition),
          doc.layoutParams?.composition,
          rl.slice,
        ), // top-down, #185 order preserved
        matte: sanitizeMatte(rl.layer?.matte),
        // #2038 — rotation detent, carried only while non-zero (the
        // wrap carries it too; this is the layer's own record of it).
        ...(sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation)
          ? {
              rotation: sanitizeStratumRotation(
                rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation,
              ),
            }
          : {}),
      });
      continue;
    }
    if (rl.isMath) {
      // #1010 — MATH tracks: same adjustment-layer contract as FX, chain
      // sanitized against the math catalog. soloGrade seeds mid-grey.
      layers.push({
        id: String(rl.id),
        name: String(rl.layer?.name ?? rl.id),
        type: 'math',
        visible: true, // resolved layers are pre-filtered for visibility
        opacity: clamp01(rl.layerOpacity ?? rl.layer?.layerOpacity ?? 1),
        blend: 'normal',
        fx: sanitizeMathEffects(rl.layer?.effects), // top-down, #185 order preserved
        soloGrade: !!rl.soloGrade,
        // the grey is coming up or going (gl/layerEase.mjs): carried only while it does
        ...(rl.soloGrade && rl.layer?.soloMix < 1 ? { soloMix: clamp01(rl.layer.soloMix) } : {}),
        matte: sanitizeMatte(rl.layer?.matte),
        // #2038 — rotation detent, carried only while non-zero.
        ...(sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation)
          ? {
              rotation: sanitizeStratumRotation(
                rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation,
              ),
            }
          : {}),
      });
      continue;
    }
    if (rl.isPattern) {
      // #1098 — a PATTERN track: no instances, one generated texture. It composites like a content
      // track (blend, opacity, matte, the FX fold above it). `t` rides the block ONLY while it
      // drifts, so a static pattern's contract and hash do not change from frame to frame.
      const pattern = sanitizePattern(rl.pattern);
      groundBelow = true; // #1183: resolved layers are pre-filtered for visibility, bottom -> top
      layers.push({
        id: String(rl.id),
        name: String(rl.layer?.name ?? rl.id),
        type: 'pattern',
        visible: true,
        opacity: clamp01(rl.layerOpacity ?? 1),
        blend: KNOWN_BLENDS.has(rl.layerBlendMode) ? rl.layerBlendMode : 'normal',
        ...blendFromOf(rl.layer),
        matte: sanitizeMatte(docLayerById.get(String(rl.id))?.matte),
        // #1806 slice 2 — FEEDS ACCUM, carried only while OFF (see the
        // content branch below for the rule).
        ...((off) => (off ? { feedsAccum: false } : {}))(
          rl.layer?.feedsAccum === false || docLayerById.get(String(rl.id))?.feedsAccum === false,
        ),
        pattern:
          pattern.drift > 0
            ? { ...pattern, t: Number.isFinite(Number(rl.t)) ? Math.round(Number(rl.t) * 1000) / 1000 : 0 }
            : pattern,
        // #1923 Phase 2 slice C — the coupling's TIDES descriptor (plain data: the dial and a
        // level-grid snapshot) rides to the renderer only while the resolver attached one; an
        // uncoupled pattern's contract is exactly the pre-slice contract.
        ...(rl.patternCulture ? { patternCulture: rl.patternCulture } : {}),
        // #1796 slice 2b — the ground's quantized dents (plain data), carried only while the resolver attached them:
        // a clean-ground pattern's contract is exactly the pre-slice contract.
        ...(rl.patternDisturbance ? { patternDisturbance: rl.patternDisturbance } : {}),
        // #2038 — rotation detent, carried only while non-zero: the
        // renderer turns the pattern's field texture by it.
        ...(sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation)
          ? {
              rotation: sanitizeStratumRotation(
                rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(String(rl.id))?.rotation,
              ),
            }
          : {}),
        palette: patternPalette(rl.palette),
      });
      continue;
    }
    const layerId = String(rl.id);
    const itemBlend = rl.layoutParams?.blendMode || 'normal';
    layers.push({
      id: layerId,
      name: String(rl.layer?.name ?? layerId),
      type: 'content',
      visible: true,
      opacity: clamp01(rl.layerOpacity ?? 1),
      blend: KNOWN_BLENDS.has(rl.layerBlendMode) ? rl.layerBlendMode : 'normal',
      ...blendFromOf(rl.layer),
      matte: sanitizeMatte(docLayerById.get(layerId)?.matte),
      // #1806 slice 2 — the FEEDS ACCUM flag (#1806 design: a per-stratum
      // property, default on). Carried ONLY while off: absence means the
      // stratum feeds the ACCUM buffer, so an unflagged scene's contract
      // — and its hash — is exactly what it was before the flag existed
      // (the squash/cellShed additive-field precedent). Read from the
      // resolver's layer or the document layer, like matte (#189): the
      // document is the flag's home until slice 3's BUILD toggle edits
      // it there. Slice 2 only wires the recipe to honour it.
      ...((off) => (off ? { feedsAccum: false } : {}))(
        rl.layer?.feedsAccum === false || docLayerById.get(layerId)?.feedsAccum === false,
      ),
      // #1814 — the WET interaction mode (WET_ENGINE Phase B): a
      // per-stratum property, default OFF. Carried ONLY while on —
      // absence means the stratum composites exactly as it always has,
      // so an unflagged scene's contract — and its hash — is exactly
      // what it was before the mode existed (the feedsAccum rule,
      // mirrored). Content strata only: the mode modulates a stratum's
      // own blending, and FX/MATH/PATTERN strata have no marks to soak.
      // Read from the resolver's layer or the document layer, like
      // matte (#189): the document is the flag's home.
      ...((on) => (on ? { wetSoak: true } : {}))(
        rl.layer?.wetSoak === true || docLayerById.get(layerId)?.wetSoak === true,
      ),
      // #2770 OV1 — the content layer's overlap mode (#2415): a per-Look
      // property carried in layoutParams, default 'alpha' (absent).
      // Carried ONLY while 'overprint' — absence means the layer's marks
      // alpha-composite exactly as they always have, so an unflagged
      // scene's contract — and its hash — is exactly what it was before
      // the mode existed (the wetSoak rule, mirrored). Content strata
      // only: the mode governs how a stratum's own marks land on the
      // ground and on each other. Read from the resolved layer's
      // layoutParams, where the standing Look's recipe lands (the
      // blendMode/hueRotate channel above).
      ...((on) => (on ? { overlapMode: 'overprint' } : {}))(rl.layoutParams?.overlapMode === 'overprint'),
      layout: {
        blendMode: KNOWN_BLENDS.has(itemBlend) ? itemBlend : 'normal',
        hueRotate: Number(rl.layoutParams?.hueRotate) || 0,
      },
      // #2038 — rotation detent, carried only while non-zero. The
      // stratum's instances were already turned by the resolver (the
      // rigid rotation lives in liveResolve); this records the detent
      // on the layer for every contract consumer.
      ...(sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(layerId)?.rotation)
        ? {
            rotation: sanitizeStratumRotation(rl.rotation ?? rl.layer?.rotation ?? docLayerById.get(layerId)?.rotation),
          }
        : {}),
      // #1183 — the contact shadow; key absent unless it casts (knob > 0, ground below, not shed)
      ...((sh) => (sh ? { shadow: sh } : {}))(contractShadow(rl, groundBelow, shadowShed)),
      // #1411 — the coalescence fields; key absent unless a pair is mid-merge (and not tier-1 shed)
      ...((co) => (co ? { coalesce: co } : {}))(contractCoalesce(rl, coalesceShed)),
    });
    const layerSpin = spinOf(rl.layoutParams?.rotateSpin) * (doc && doc.reducedMotion ? REDUCED_MOTION_SPIN : 1); // #2905
    for (const item of rl.items || []) {
      assetIds.add(String(item.assetId));
      const inst = toInstance(item, layerId, itemBlend, deformShed);
      if (layerSpin) spinning.set(inst, layerSpin);
      instances.push(inst);
    }
  }

  // #1851 — creature rigs: a placed wet-lab creature tile expands into its body + one part per invisible bone, each part
  // an ordinary instance dealt from the stage's own shapes (Davis) and posed by Lois's gait at this frame's motion time
  // (engine/creatureRig.js). Done here, before kinemes and the atlas list, so the parts are honest instances every
  // path bakes, counts and records. The #1433 governor rungs apply: frozen → the rest pose, collapsed → the body alone.
  // A scene without a creature tile returns the very same array (its contract — and hash — unchanged).
  {
    const overlay = Array.isArray(doc.customAssets) && doc.customAssets.length ? doc.customAssets : null;
    if (overlay && overlay.some((a) => a && a.rig)) {
      const overlayById = new Map(overlay.map((a) => [a && a.id, a]));
      // #1945 — Davis deals by role fit: library traits are baked, an import's ride its overlay record. `davisRoleDeal:
      // false` (or window.__KC_DAVIS_ROLE_OFF = true, for the live app) is the named A/B switch (the deal is then exactly what it was). `kitPool` (optional ids) narrows the pile.
      const fitOf =
        doc.davisRoleDeal === false || globalThis.__KC_DAVIS_ROLE_OFF === true ? null : davisFitOf(overlayById);
      // #2119 step 3.3 — Davis's source palette (§11 ruling 1): the kinemes this stage is already
      // running — the placed marks' own asset kinemes and their region assignments, resolved from
      // the same doc fields the kineme pass below reads. (Layer spin is not in the palette: its
      // kinemes are synthetic per-variant records, not library sources a bone can name.) Sorted —
      // the palette's order is part of the deal's key, so the deal is a pure function of the stage.
      const paletteIds = new Set();
      const assetKinemeMap = sanitizeAssetKineme(doc.assetKineme) || {};
      const paletteSeen = new Set();
      for (const inst of instances) {
        const own = getAssetKineme(assetKinemeMap[inst.asset]);
        if (own && own.kind !== 'phrase') paletteIds.add(own.id); // #2118: a phrase is not a source a bone can name
        if (paletteSeen.has(inst.asset)) continue;
        paletteSeen.add(inst.asset);
        const assignment = regionAssignmentFor(inst.asset, doc.regionKinemes, overlayById.get(inst.asset));
        if (assignment) for (const kid of Object.values(assignment)) if (!getKinemePhrase(kid)) paletteIds.add(kid);
      }
      const sourcePalette = [...paletteIds].sort().map((id) => `kineme:${id}`);
      // #2831 — the tiles on a ROTATE-spinning layer that would take the layer's spin (an asset with its own kineme
      // keeps it, the kineme pass's rule): read before expansion, so their figures can turn as one about the tile.
      const spinTiles = new Map();
      for (const inst of instances) {
        const rev = spinning.get(inst);
        if (!rev || typeof inst.key !== 'string' || getAssetKineme(assetKinemeMap[inst.asset])) continue;
        spinTiles.set(inst.key, { x: inst.x, y: inst.y, seedOffset: inst.seedOffset, key: inst.key, rev });
      }
      const expanded = expandCreatureInstances(instances, overlayById, {
        fitOf,
        poseFigure,
        figurePalettes: figurePalettesOf(resolvedLayers), // #2568 slice 1 — each layer's stage palette, for figure ink
        // #2568 slices 3–4 — the contract seam IS the stage: it alone sets the figure-stage opt (the WetLab
        // miniature path never does — the miniature already has its dark frame, so it keeps exactly its
        // Stage A behaviour), and it computes the two presentation shed rungs from the doc's governor fields
        figureStage: true,
        figureGroundShed: figureGroundShed(doc),
        figureOrnamentShed: figureOrnamentShed(doc),
        // #2568 slice 5 — the birth-beat channel, stamped on the doc by the loop from the resolver
        // fold's publication (engine/figureBirths.mjs); consumed by the expansion only, never landed
        // on the contract. Absent (stills, exports, old takes) → no beat, byte-identical.
        figureBirths: doc.figureBirths || null,
        clockLaw, // Beat clock BC3 (#2815): the bone kineme sources' periods
        // #2568 slice 6 — hero scale, the beastRoam A/B pattern: `creatureHeroScale: false` (or
        // window.__KC_CREATURE_HERO_OFF = true) turns the hero factor off; a positive number
        // overrides it; unstamped → the expansion's HERO_CREATURE_SCALE for figure-gated tiles.
        figureHeroScale:
          doc.creatureHeroScale === false || globalThis.__KC_CREATURE_HERO_OFF === true ? 0 : doc.creatureHeroScale,
        pullField: pullFieldOf(doc), // #2178 — the ferrofluid's pull, when the frame's fluid runs
        // #2475 — the QUEEN's gait picks the creature and beast tiles wear this frame (engine/creatureGait.mjs
        // gaitContractFields, from the frame's effective input); absent = every tile poses exactly as before
        gaitWorn: doc.gaitWorn || null,
        sourcePalette: sourcePalette.length ? sourcePalette : null,
        pileOnly: Array.isArray(doc.kitPool) && doc.kitPool.length ? new Set(doc.kitPool.map(String)) : null,
        seed: Number(doc.seed) || 0,
        t: Number(doc.kinemeTime) || 0,
        frozen: regionKinemesFrozen(doc) || !!doc.reducedMotion,
        collapsed: regionCollapseShed(doc),
        face: typeof doc.loisFace === 'string' ? doc.loisFace : null,
        davis: typeof doc.davisMood === 'string' ? doc.davisMood : null, // #1949 — Davis's live state
        // #1867 — the beast's travelling home. `beastRoam: false` (or window.__KC_BEAST_ROAM_OFF = true) walks it in place;
        // an object overrides the ruled tuning (turnGain, holdMin/holdMax, …); window.__KC_BEAST_ROAM tunes the live app
        // teamLab TL1.3 (#2734) — the law the beast roams under (engine/creatureRig.js caps its crank rate and turn gain).
        // The live loop's doc names none, so the stage gets the live law; a pinned golden names v0.
        motionLaw: doc.motionLaw,
        // WEAVE DO3 (#2897) — the draw law the stage paints under: the doc's (a played take's, laid over the view by
        // playback.mjs), else the live law, the same default the resolver's placements take for every caller.
        drawLaw: contractDrawLaw(doc),
        beastRoam:
          doc.beastRoam === false || globalThis.__KC_BEAST_ROAM_OFF === true
            ? false
            : doc.beastRoam || globalThis.__KC_BEAST_ROAM || null,
        // #1868 S5b — the feet's fading trace: `beastTrace: false` (or window.__KC_BEAST_TRACE_OFF = true) leaves none; an object
        // overrides the ruled tuning (count, fade, alpha, ramp, size); window.__KC_BEAST_TRACE tunes the live app
        beastTrace:
          doc.beastTrace === false || globalThis.__KC_BEAST_TRACE_OFF === true
            ? false
            : doc.beastTrace || globalThis.__KC_BEAST_TRACE || null,
      });
      if (expanded !== instances) {
        // #2831 — a figure on a spinning layer turns as one about its tile's centre (engine/figureSpin.mjs); its
        // members are new instances, so none of them is in `spinning` and the shader never turns them a second time.
        const spun = spinFigures(expanded, spinTiles, Number(doc.kinemeTime) || 0).instances;
        instances.length = 0;
        instances.push(...floorFirst(spun, contractDrawLaw(doc))); // WEAVE DO3 (#2897): the shared FLOOR
        for (const it of spun) assetIds.add(it.asset);
      }
    }
  }
  if (contractDrawLaw(doc) === 1 && instances.some((it) => it && it.band === 'floor')) {
    // WEAVE DO3 (#2897) / #2828 — lift any direct `band: 'floor'` items (e.g. CULTURE dish figure ground) to FLOOR
    const ordered = floorFirst(instances, 1);
    instances.length = 0;
    instances.push(...ordered);
  }

  // #781 KINEME (Build A): instances whose asset has a kineme carry its table
  // index (1-based; 0/absent = still) and a per-instance phase. The table and
  // the motion time ride on the contract ONLY when something moves, so every
  // motionless contract (and its hash) is exactly what it was before.
  const kinemeFields = (() => {
    const map = sanitizeAssetKineme(doc.assetKineme) || {};
    const table = [];
    const slot = new Map();
    // #2820 — over the 16-slot cap a mark silently went still. Count every drop (never silent, the #1069 rule): the
    // distinct kinemes refused a slot, the marks left still, the regions left still. Reported, never stored — the
    // contract (and its hash) is exactly what it was.
    const dropped = new Set();
    let droppedMarks = 0;
    let droppedRegions = 0;
    // #2118 — kineme PHRASES. A phrase mark resolves, HERE and every contract, to the kineme its step names (never stored):
    // a pure function of (phrase, the doc's musical view, the mark's seed phase). The musical view is read only when a
    // phrase id is present and never rides the scene, so a phrase-less contract is byte-identical. Slots: one per phrase
    // kineme (shared by every phrase mark on it, key `phrase:<id>`), one per fading pair. Over budget a phrase mark drops
    // to its phrase's FIRST step (allocated ahead of the active steps and the pairs, so the fallback exists), never a blank.
    let phraseViewMemo = null;
    const phraseView = () => (phraseViewMemo ||= { ...musicalView(doc.musical), law: clockLaw });
    const phraseT = Number.isFinite(Number(doc.kinemeTime)) ? Number(doc.kinemeTime) : 0;
    const phraseSlot = (key, make) => {
      if (slot.has(key)) return slot.get(key);
      if (table.length >= kinemeCap) return 0;
      slot.set(key, table.length + 1);
      table.push(make());
      return table.length;
    };
    const phraseMemberSlot = (k) => phraseSlot(`phrase:${k.id}`, () => phraseEntry(k, phraseView(), phraseT));
    /** The slot a resolved phrase position plays in: its fade pair, else its active step; the first step when over budget. */
    const phrasePlaySlot = (r, firstSlot) => {
      const active = phraseMemberSlot(r.out);
      if (!r.in || !phrasePairFades(r.out, r.in)) return active || firstSlot;
      const pair = phraseSlot(`phrase:${r.out.id}>${r.in.id}`, () =>
        phrasePairEntry(r.out, r.in, r.w, phraseView(), phraseT),
      );
      return pair || firstSlot;
    };
    const phraseMarks = [];
    for (const inst of instances) {
      // #1127 — an asset with its own kineme keeps it; every other mark takes the layer's ROTATE spin, if it has one.
      // Each mark spins at its own speed and direction (kinemes.js spinVariant), from the angle it stands at: at motion
      // time 0 every mark sits exactly on its static angle. #2821: the layer's spin takes ONE slot per rate
      // (rotateSpinKineme); the mark's own speed and direction ride its phase float as a signed period (kind 9).
      const rev = spinning.get(inst);
      const own = getAssetKineme(map[inst.asset]); // #2117: a single kineme or a stack of two
      const k = own || (rev ? rotateSpinKineme(rev) : null);
      if (!k) continue;
      if (k.kind === 'phrase') {
        // first steps join this pass (interleaved with the singles and stacks); actives and pairs follow it, below
        const phase01 = kinemePhase(inst.seedOffset, inst.key);
        phraseMarks.push({
          inst,
          phase01,
          r: resolvePhrase(k, phraseView(), phase01),
          first: phraseMemberSlot(k.steps[0].kineme),
        });
        continue;
      }
      if (!slot.has(k.id)) {
        if (table.length >= kinemeCap) {
          // #2821: the cap is the table texture's width (256)
          dropped.add(k.id); // #2820
          droppedMarks++;
          continue;
        }
        slot.set(k.id, table.length + 1);
        // #2117: a stack takes ONE slot; its second member rides the entry as `b` (the renderer's parallel table). A
        // single kineme's entry has no `b`, so a scene without a stack builds exactly the pre-stacking table.
        table.push(kinemeSlotEntry(k, clockLaw));
      }
      inst.kineme = slot.get(k.id);
      inst.kinemePhase = own
        ? kinemePhase(inst.seedOffset, inst.key)
        : spinSignedPeriod(rev, spinVariant(inst.seedOffset, inst.key));
    }
    // #2118: phrase active steps first, then the fade pairs (the spec's allocation order)
    for (const m of phraseMarks) phraseMemberSlot(m.r.out);
    for (const m of phraseMarks) {
      const s = phrasePlaySlot(m.r, m.first);
      if (!s) {
        // only where a single kineme in its place would also have been skipped by the cap
        dropped.add(m.r.out.id); // #2820
        droppedMarks++;
        continue;
      }
      m.inst.kineme = s;
      m.inst.kinemePhase = m.phase01;
    }
    // #1433 (R2) — per-region kinemes join the SAME table (one animation
    // system: region instances ride instance floats 18/19 like any
    // instance). Slots append after the instance kinemes, so a scene
    // without region assignments builds exactly the pre-R2 table. The
    // governor's selection resolves HERE, where the budget lives: the
    // regionAnim map names region id -> slot, with slot 0 = assigned but
    // NOT selected (over budget, or the budget tightened to 0) — that
    // region renders merged, at rest. The data itself is R3 (#1434):
    // family defaults ride the record's own field, the artist's override
    // rides doc.regionKinemes, and custom (user:) assets resolve their
    // records from the doc's customAssets — regionAssignmentFor merges
    // all three.
    const regionAssets = {};
    const bendAssets = {};
    {
      const seenAssets = new Set();
      const budget = regionAnimBudget(doc);
      const overlayById =
        Array.isArray(doc.customAssets) && doc.customAssets.length
          ? new Map(doc.customAssets.map((a) => [a && a.id, a]))
          : null;
      for (const inst of instances) {
        if (seenAssets.has(inst.asset)) continue;
        seenAssets.add(inst.asset);
        // GROW and WAVE (gl/growLaw.mjs) move this mark now: its built-in piece motions would cut it. The artist's own stay.
        if (doc.selfDraw > 0 && isGrowMark(inst.asset, doc.selfDraw) && !doc.regionKinemes?.[inst.asset]) continue;
        if (doc.counting > 0 && isCountMark(inst.asset, doc.counting) && !doc.regionKinemes?.[inst.asset]) continue; // COUNT: same
        const record = overlayById ? overlayById.get(inst.asset) : undefined;
        const records = regionsForAsset(inst.asset, record);
        if (!records) continue;
        const assignment = regionAssignmentFor(inst.asset, doc.regionKinemes, record);
        if (!assignment) continue;
        const animated = selectAnimatedRegions(records, assignment, budget);
        const recordById = new Map(records.map((r) => [r.id, r]));
        const entry = {};
        for (const [regionId, kid] of Object.entries(assignment)) {
          if (!animated.has(regionId)) {
            entry[regionId] = 0;
            continue;
          }
          // #2118 — a region phrase: its offset and phase are the region's own seed hash; first step before the active one
          const phrase = getKinemePhrase(kid);
          if (phrase) {
            const phase01 = kinemePhase(inst.asset, regionId);
            const first = phraseMemberSlot(phrase.steps[0].kineme);
            entry[regionId] = phrasePlaySlot(resolvePhrase(phrase, phraseView(), phase01), first);
            continue;
          }
          const k = getKineme(kid); // sanitizeRegionKinemes proved it exists
          if (!k) {
            entry[regionId] = 0;
            continue;
          }
          if (!slot.has(k.id)) {
            if (table.length >= kinemeCap) {
              entry[regionId] = 0;
              dropped.add(k.id); // #2820
              droppedRegions++;
              continue;
            } // 16-slot cap, shared with instance kinemes
            slot.set(k.id, table.length + 1);
            table.push(kinemeSlotEntry(k, clockLaw));
          }
          entry[regionId] = slot.get(k.id);
          // #1435 (R4) — a SELECTED region riding the bend kineme whose
          // geometry is a stroke subdivides at pack time: the contract
          // carries the slice count (a pure function of the record), the
          // pack cuts the region's cell into that many slices and steps
          // the phase along the length. Unselected regions (slot 0) and
          // non-stroke regions never appear here — they render merged or
          // whole, exactly as R2/R3 left them.
          if (kid === BEND_KINEME_ID && isStrokeRegion(recordById.get(regionId))) {
            (bendAssets[inst.asset] ||= {})[regionId] = bendSlicesFor(recordById.get(regionId));
          }
        }
        if (Object.keys(entry).length) regionAssets[inst.asset] = entry;
      }
    }
    const regionAnim = Object.keys(regionAssets).length
      ? {
          regionAnim: {
            budget: regionAnimBudget(doc),
            ...(regionCollapseShed(doc) ? { shed: true } : {}),
            assets: regionAssets,
            ...(Object.keys(bendAssets).length ? { bend: bendAssets } : {}),
          },
        }
      : {};
    // #2820 — the frame's drops, to the patch diagnostics board and (on change) the governor's log line.
    recordKinemeDrops({ kinemes: dropped.size, marks: droppedMarks, regions: droppedRegions, cap: kinemeCap });
    if (!table.length) {
      // #1431 — cell kinemes read the same clock: motion time rides the
      // contract even when no instance kineme is assigned, or a strip-only
      // scene would sit on cell 0 forever. A doc without kinemeTime still
      // gets no key, so motionless contracts (and their hashes) are
      // exactly what they were.
      const t = Number(doc.kinemeTime);
      return { ...(Number.isFinite(t) ? { kinemeTime: t } : {}), ...regionAnim };
    }
    const t = Number(doc.kinemeTime);
    // #2116 assemble: the trigger stamps ride the contract only while a scene uses an assemble region AND a trigger is live,
    // so every other scene's contract (and hash) is exactly what it was.
    const kb = doc.kinemeBreak;
    const breakKey =
      Array.isArray(kb) &&
      Number.isFinite(kb[0]) &&
      Number.isFinite(kb[1]) &&
      table.some((k) => k.kind === KINEME_KINDS.assemble)
        ? { kinemeBreak: [kb[0], kb[1]] }
        : {};
    return {
      kinemes: table,
      kinemeTime: Number.isFinite(t) ? t : 0,
      ...(clockLaw >= KINEME_PHASE_LAW ? { kinemeOrigins: true } : {}), // Beat clock BC7 (#2819): the renderer sends phases, not seconds
      ...breakKey,
      ...regionAnim,
    };
  })();

  const scene = {
    version: GL_CONTRACT_VERSION,
    canvas: { w: CONTRACT_CANVAS.w, h: CONTRACT_CANVAS.h },
    seed: Number(doc.seed) >>> 0,
    // Sub-seed stream offsets (#305): part of the render recipe, so a kept
    // render replays bit-identically. Absent in older callers → zeros.
    seedOffsets: normalizeSeedOffsets(doc.seedOffsets),
    quality: String(doc.quality || 'balanced'),
    atlas: {
      // Phase 1 fills uv rects when assets are baked to the texture atlas.
      // Phase 0 records the referenced asset ids (100x100 source box each).
      assets: [...assetIds].sort().map((id) => ({ id, w: 100, h: 100, uv: null })),
    },
    layers,
    compositeOrder: layers.map((l) => l.id), // bottom -> top; backend draws in this order
    ...(() => {
      const { wraps, shedFxLayerIds } = buildFxWraps(resolvedLayers, caps);
      return {
        fxWraps: wraps,
        // #192: reported shed — never silent. Empty in normal operation.
        shed: { fxLayerIds: shedFxLayerIds },
      };
    })(),
    instances, // draw order = array order within each layer's slice
    // #1932 — no `plate` key: #1928 carried the FIELD poem here as a clean type plate for the renderer to
    // composite over the finished frame; Matt's 2026-11-03 clarification superseded the plate — the poem is
    // stage material, and its letters are already IN `instances` (buildPlacements deals the armed form's
    // stamps as items of their layer). A poem-less contract is exactly as before, and so is a poem contract:
    // the poem is marks, and marks are the contract's one language.
    // #594 — the ONE scene sun. Key omitted when off, so an unlit contract (and
    // its hash) is exactly what it was before lighting existed. Colour comes
    // from a palette slot: callers that already resolved the palette (live,
    // incl. user palettes) pass doc.palette; export paths resolve from the id.
    ...(() => {
      if (!doc.light) return {};
      const pal = doc.palette || resolvePalette(doc.paletteId || 'praystation', doc.paletteOverrides || null);
      const sun = contractLight(doc.light, pal, doc.film === true ? poolColors(pal) : null, contactShadowShed(doc)); // #2796
      if (!sun) return {};
      // #2104 Q2 — the standing style's MATERIAL answers this sun, through light only
      // (ruled 2026-11-13): while a world stands, the contract sun is the response's
      // material read through the one light table (data/canon/response.js). The world
      // is doored here exactly as the world spread below doors it — the door is pure,
      // so the answer is the same record. No shipped style names a material and
      // measurement never names one, so today the helper returns the sun itself and
      // this contract (and its hash) is exactly the pre-material one.
      const world = sanitizeWorld(doc.world);
      const light = world ? applyMaterialLight(sun, chapterStyleResponse(world.chapter)?.material) : sun;
      return { light };
    })(),
    // #2104 — the ONE standing world (Canon world record), scene-level like the sun. Key
    // omitted when no world stands, so a world-less contract (and its hash) is exactly what
    // it was before the world existed. The record rides whole, through its door: the renderer
    // reads the boil (pattern kinemes, cell line-boil) and the finish (the final pass) from it.
    ...(() => {
      const world = sanitizeWorld(doc.world);
      return world ? { world } : {};
    })(),
    // #2794 FILM — linear light + filmic curve, scene-level like the sun. Key omitted when
    // off, so an un-filmed contract (and its hash) is exactly what it was before FILM existed.
    ...(doc.film === true ? { film: true } : {}),
    // #2767 (Loot CH1) — chrome fill parameters (horizon + 5 palette stops).
    // Omitted when no instance carries `chrome: true`, so unflagged contracts
    // and all existing golden hashes stay byte-identical.
    ...(() => {
      const hasChrome = instances.some((it) => it.chrome);
      if (!hasChrome) return {};
      const pal = doc.palette || resolvePalette(doc.paletteId || 'praystation', doc.paletteOverrides || null);
      const isContent = (L) => L && !L.isFx && !L.isMath && !L.isPattern;
      const chromeLayer =
        resolvedLayers.find(
          (L) =>
            isContent(L) &&
            Array.isArray(L.items) &&
            L.items.some((it) => it.chrome) &&
            hasChromeHorizon(L.layoutParams),
        ) || resolvedLayers.find((L) => isContent(L) && hasChromeHorizon(L.layoutParams));
      const horizon = r3(chromeHorizonFrom(chromeLayer?.layoutParams || doc.layoutParams));
      const stops = chromeStopsFromPalette(pal).map((c) => c.map((v) => r3(v)));
      return { chrome: { horizon, stops } };
    })(),
    // #2795 — the resolve's dither, scene-level like film. Key omitted while
    // 'bayer' (the default), so a bayer contract (and its hash) is exactly
    // what it was before the STBN mask existed.
    ...(doc.dither === 'stbn' ? { dither: 'stbn' } : {}),
    // #2178 — the ferrofluid's GPU field-body descriptor (engine/dishFluidChannel.mjs): the
    // vocabulary, ink, seed, floor, budget and scale law the renderer seats the fluid's body
    // from, against the density it receives out of band. Key omitted when no fluid runs, so
    // a fluid-less contract (and its hash) is exactly what it was before the channel existed.
    // The contract is not the hashed surface, so the descriptor costs the take story nothing;
    // the density itself never enters the contract.
    ...(() => {
      const fb = sanitizeFieldBody(doc.fieldBody);
      return fb ? { fieldBody: fb } : {};
    })(),
    // #594 PR3 — squash-and-stretch amount (scene-level, like the sun). Key
    // omitted at 0 so every existing contract and its hash are unchanged.
    ...(() => {
      const q = Number(doc.squash ?? doc.layoutParams?.squash);
      return Number.isFinite(q) && q > 0 ? { squash: Math.min(1, q) } : {};
    })(),
    ...kinemeFields,
    // #1431 — cell-kineme shed state. Key present only while shed, so an
    // unshed contract (and its hash) is exactly what it was.
    ...(cellKinemesShed(doc) ? { cellShed: true } : {}),
    // Beat clock BC3 (#2815): the strips step on note-value periods; present only under law 2 with a strip on stage
    ...(usesNotePeriods(clockLaw) && [...assetIds].some((id) => stripFramesFor(id)) ? { noteCells: true } : {}),
    // #2010 P3 — the distortion channel's heat, present only while shed (see distortHeatOf), same hash rule.
    ...(distortHeatOf(doc) < 1 ? { distortHeat: distortHeatOf(doc) } : {}),
    textRuns: [], // #550: CUT — no producer (glyph-atlas baker removed; text is baked into stamp assets). Kept as [] for shape/hash stability; the renderer never reads it.
    accum:
      accum && accum.enabled
        ? {
            enabled: true,
            fade: Math.min(0.99, Math.max(0, Number(accum.fade ?? 0.88))),
            optics: sanitizeAccumOptics(accum.optics ?? 0), // #190: bloom/halation/blur-over-time amount
            tunnel: sanitizeAccumTunnel(accum.tunnel ?? 0), // Phase A: feedback zoom/spin amount
            prism: sanitizeAccumPrism(accum.prism ?? 0), // Phase A: chromatic drift amount
            flow: sanitizeAccumFlow(accum.flow ?? 0), // Phase B2: flow-advected feedback amount
            echoes: sanitizeAccumEchoes(accum.echoes ?? 0), // Phase B3: echo tap count
            // #1804: slit-scan rides echoes. Keys present only while scan
            // is live, so an unscanned contract (and its hash) is exactly
            // what it was (the squash/cellShed additive-field precedent).
            ...(() => {
              const s = sanitizeAccumScan(accum.scan ?? 0);
              return s > 0 ? { scan: s, scanDirection: sanitizeAccumScanDirection(accum.scanDirection ?? 1) } : {};
            })(),
            background: hexColor(accum.background, '#000000'),
            // #1805: the age buffer exists only when a consumer requests
            // it. Key present only while requested, so an unrequested
            // contract (and its hash) is exactly what it was (the
            // squash/cellShed additive-field precedent).
            ...(sanitizeAccumAgeBuffer(accum.ageBuffer) ? { ageBuffer: true } : {}),
          }
        : null,
    provenance: {
      contractVersion: GL_CONTRACT_VERSION,
      caps: caps ? { ...caps } : null,
    },
  };
  assertSceneContract(scene);
  return scene;
}

/**
 * Validate a scene contract. Throws on the first violation.
 * Unknown effect kinds are rejected here (the builder sanitizes, so a
 * hand-built scene with an unknown kind is a bug, not data).
 */
export function assertSceneContract(scene) {
  const fail = (msg) => {
    throw new Error(`sceneContract: ${msg}`);
  };
  if (!scene || typeof scene !== 'object') fail('scene must be an object');
  if (scene.version !== GL_CONTRACT_VERSION) fail(`unsupported version ${scene.version}`);
  if (!scene.canvas || !Number.isFinite(scene.canvas.w) || !Number.isFinite(scene.canvas.h)) {
    fail('canvas.w/h must be finite numbers');
  }
  if (!Array.isArray(scene.layers)) fail('layers must be an array');
  if (!Array.isArray(scene.instances)) fail('instances must be an array');
  if (!Array.isArray(scene.textRuns)) fail('textRuns must be an array');
  if (!Array.isArray(scene.fxWraps)) fail('fxWraps must be an array');
  if (scene.distortHeat !== undefined && !(scene.distortHeat > 0 && scene.distortHeat < 1)) {
    fail('distortHeat, when carried, must be in (0, 1) — full heat carries no key'); // #2010 P3
  }
  if (scene.film !== undefined && scene.film !== true) {
    fail('film, when carried, must be true — off carries no key'); // #2794
  }
  if (scene.chrome !== undefined) {
    const ch = scene.chrome;
    if (!ch || typeof ch !== 'object' || !Number.isFinite(ch.horizon) || ch.horizon < 0.1 || ch.horizon > 0.9) {
      fail('chrome.horizon must be a finite number in [0.1, 0.9]'); // #2767
    }
    if (
      !Array.isArray(ch.stops) ||
      ch.stops.length !== CHROME_STOPS_COUNT ||
      ch.stops.some((c) => !Array.isArray(c) || c.length !== 3 || c.some((v) => !Number.isFinite(v) || v < 0 || v > 1))
    ) {
      fail('chrome.stops must be 5 RGB triples in [0, 1]'); // #2767
    }
  }
  if (scene.dither !== undefined && scene.dither !== 'stbn') {
    fail("dither, when carried, must be 'stbn' — 'bayer' carries no key"); // #2795
  }
  if (scene.world !== undefined) {
    // #2104 — a carried world is a fixed point of its door (the take stamp's rule, step 3):
    // anything the door would change is not a world record.
    const w = sanitizeWorld(scene.world);
    if (!w || JSON.stringify(w) !== JSON.stringify(scene.world)) {
      fail('world, when carried, must be a world record exactly as its door writes it');
    }
  }
  // #192: the reported shed is part of the validated shape — an FX layer
  // that loses its wrap must always be named here, never silent.
  if (!scene.shed || !Array.isArray(scene.shed.fxLayerIds)) {
    fail('shed.fxLayerIds must be an array');
  }
  const layerIds = new Set();
  for (const l of scene.layers) {
    if (!l.id || layerIds.has(l.id)) fail(`duplicate or missing layer id: ${l.id}`);
    layerIds.add(l.id);
    if (l.type !== 'content' && l.type !== 'fx' && l.type !== 'math' && l.type !== 'pattern')
      fail(`layer ${l.id}: bad type ${l.type}`);
    if (l.type === 'pattern') {
      if (!l.pattern || typeof l.pattern !== 'object') fail(`pattern layer ${l.id}: pattern block required`);
      if (!l.palette || !Array.isArray(l.palette.swatches)) fail(`pattern layer ${l.id}: palette required`);
    }
    if (l.shadow !== undefined) {
      // #1183 contact shadow
      const sh = l.shadow;
      if (l.type !== 'content') fail(`layer ${l.id}: only content layers cast a shadow`);
      if (!sh || typeof sh !== 'object' || !Number.isFinite(sh.amount) || sh.amount <= 0 || sh.amount > 1) {
        fail(`layer ${l.id}: shadow.amount must be in (0, 1]`);
      }
      if (typeof sh.color !== 'string' || !/^#[0-9a-f]{6}$/.test(sh.color))
        fail(`layer ${l.id}: shadow.color must be #rrggbb`);
    }
    if (l.coalesce !== undefined) {
      // #1411 coalescence fields
      if (l.type !== 'content') fail(`layer ${l.id}: only content layers coalesce`);
      if (!Array.isArray(l.coalesce) || l.coalesce.length === 0 || l.coalesce.length > COALESCE_MAX_FIELDS) {
        fail(`layer ${l.id}: coalesce must be an array of 1..${COALESCE_MAX_FIELDS} fields`);
      }
      for (const f of l.coalesce) {
        if (!f || typeof f !== 'object' || !Number.isFinite(f.x) || !Number.isFinite(f.y)) {
          fail(`layer ${l.id}: coalesce field x/y must be finite`);
        }
        if (!Number.isFinite(f.r) || !(f.r > 0)) fail(`layer ${l.id}: coalesce field r must be > 0`);
        if (!Number.isFinite(f.f) || !(f.f > 0) || f.f > 1) fail(`layer ${l.id}: coalesce field f must be in (0, 1]`);
        if (typeof f.tint !== 'string' || !/^#[0-9a-f]{6}$/.test(f.tint))
          fail(`layer ${l.id}: coalesce field tint must be #rrggbb`);
      }
    }
    if (l.matte !== null && l.matte !== undefined) {
      const m = l.matte;
      if (typeof m !== 'object' || typeof m.sourceId !== 'string' || !m.sourceId) {
        fail(`layer ${l.id}: matte.sourceId must be a non-empty string`);
      }
      if (m.mode !== 'alpha' && m.mode !== 'luma') fail(`layer ${l.id}: matte.mode must be alpha|luma`);
      if (typeof m.invert !== 'boolean') fail(`layer ${l.id}: matte.invert must be boolean`);
    }
    if (l.feedsAccum !== undefined) {
      // #1806 slice 2 — the feed flag rides a layer only while OFF, and
      // only a light-source stratum can carry it (MATH/FX never feed).
      if (l.type !== 'content' && l.type !== 'pattern')
        fail(`layer ${l.id}: only content/pattern layers carry a feed flag`);
      if (l.feedsAccum !== false) fail(`layer ${l.id}: feedsAccum is only ever false (absence = feeds)`);
    }
    if (l.wetSoak !== undefined) {
      // #1814 — the soak flag rides a layer only while ON, and only a
      // content stratum can carry it (the mode modulates a stratum's
      // own blending; FX/MATH/PATTERN strata have no marks to soak).
      if (l.type !== 'content') fail(`layer ${l.id}: only content layers carry a soak flag`);
      if (l.wetSoak !== true) fail(`layer ${l.id}: wetSoak is only ever true (absence = off)`);
    }
    if (l.overlapMode !== undefined) {
      // #2770 OV1 — the overlap mode rides a layer only while
      // 'overprint', and only a content stratum can carry it (the mode
      // governs how a stratum's own marks print; FX/MATH/PATTERN strata
      // have no marks to overprint).
      if (l.type !== 'content') fail(`layer ${l.id}: only content layers carry an overlap mode`);
      if (l.overlapMode !== 'overprint') fail(`layer ${l.id}: overlapMode is only ever 'overprint' (absence = alpha)`);
    }
    if (l.rotation !== undefined) {
      // #2038 — the rotation detent rides a layer only while non-zero,
      // and only ever as a detent (absence = unrotated). Any stratum
      // type may carry it.
      if (l.rotation !== 15 && l.rotation !== 45 && l.rotation !== 90) {
        fail(`layer ${l.id}: rotation is only ever a detent (15/45/90; absence = 0)`);
      }
    }
    if (l.type === 'fx') {
      if (!Array.isArray(l.fx)) fail(`fx layer ${l.id}: fx must be an array`);
      for (const fx of l.fx) {
        if (!FX_EFFECT_KINDS.includes(fx.kind)) fail(`fx layer ${l.id}: unknown effect kind ${fx.kind}`);
        if (!fx.params || typeof fx.params !== 'object') fail(`fx layer ${l.id}: params must be an object`);
      }
    }
    if (l.type === 'math') {
      if (!Array.isArray(l.fx)) fail(`math layer ${l.id}: fx must be an array`);
      for (const fx of l.fx) {
        if (!MATH_OP_KINDS.includes(fx.kind)) fail(`math layer ${l.id}: unknown math op ${fx.kind}`);
        if (!fx.params || typeof fx.params !== 'object') fail(`math layer ${l.id}: params must be an object`);
      }
    }
  }
  for (const w of scene.fxWraps) {
    if (!layerIds.has(w.fxLayerId)) fail(`fxWrap references unknown fx layer ${w.fxLayerId}`);
    for (const id of w.contentLayerIds) {
      if (!layerIds.has(id)) fail(`fxWrap references unknown content layer ${id}`);
    }
    // #2038 — a wrap's rotation is the stratum's detent, same law as
    // the layer's own key: only ever 15/45/90 when present.
    if (w.rotation !== undefined && w.rotation !== 15 && w.rotation !== 45 && w.rotation !== 90) {
      fail(`fxWrap ${w.fxLayerId}: rotation is only ever a detent (15/45/90; absence = 0)`);
    }
  }
  for (const it of scene.instances) {
    if (!layerIds.has(it.layer)) fail(`instance references unknown layer ${it.layer}`);
    for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity']) {
      if (!Number.isFinite(it[k])) fail(`instance ${it.key}: ${k} must be finite`);
    }
    if (it.opacity < 0 || it.opacity > 1) fail(`instance ${it.key}: opacity out of range`);
    if (it.deform !== undefined) {
      // #1410 impact deform
      const d = it.deform;
      if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) {
        fail(`instance ${it.key}: deform must be [axisX, axisY, amount] of finite numbers`);
      }
      if (Math.abs(Math.hypot(d[0], d[1]) - 1) > 0.01) fail(`instance ${it.key}: deform axis must be a unit vector`);
      if (!(d[2] > 0 && d[2] <= 1)) fail(`instance ${it.key}: deform amount must be in (0, 1]`);
    }
    if (it.glow !== undefined && !(Number.isFinite(it.glow) && it.glow > 0 && it.glow <= 1)) {
      fail(`instance ${it.key}: glow must be in (0, 1]`); // GARDEN (#2842) per-mark glow
    }
    if (it.distort !== undefined) {
      // #2010 P3 distortion channel
      const err = distortError(it.distort);
      if (err) fail(`instance ${it.key}: ${err}`);
    }
    if (it.engrave !== undefined) {
      // Phase 2 S4 engraving (engine/engraveBody.mjs)
      const e = it.engrave;
      if (!Array.isArray(e) || e.length !== 16 || !e.every(Number.isFinite)) {
        fail(`instance ${it.key}: engrave must be 16 finite numbers [joints x6, count, spacing, width, strength]`);
      }
      if (!(e[12] >= 2 && e[12] <= 6)) fail(`instance ${it.key}: engrave joint count must be in [2, 6]`);
      if (!(e[13] > 0)) fail(`instance ${it.key}: engrave spacing must be > 0`);
    }
  }
  if (scene.regionAnim !== undefined) {
    // #1433 region playback state
    const ra = scene.regionAnim;
    if (!ra || typeof ra !== 'object' || Array.isArray(ra)) fail('regionAnim must be an object');
    if (!Number.isInteger(ra.budget) || ra.budget < 0 || ra.budget > REGION_TAG_CAP) {
      fail(`regionAnim.budget must be an integer in [0, ${REGION_TAG_CAP}]`);
    }
    if (ra.shed !== undefined && ra.shed !== true) fail('regionAnim.shed must be true when present');
    if (!ra.assets || typeof ra.assets !== 'object' || Array.isArray(ra.assets))
      fail('regionAnim.assets must be an object');
    for (const [assetId, entry] of Object.entries(ra.assets)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        fail(`regionAnim.assets.${assetId} must be an object`);
      for (const [regionId, s] of Object.entries(entry)) {
        if (!Number.isInteger(s) || s < 0 || s > (scene.kinemes?.length || 0)) {
          fail(`regionAnim slot for ${assetId}/${regionId} out of range`);
        }
      }
    }
    if (ra.bend !== undefined) {
      // #1435 R4: per-region bend slice counts
      if (!ra.bend || typeof ra.bend !== 'object' || Array.isArray(ra.bend)) fail('regionAnim.bend must be an object');
      for (const [assetId, entry] of Object.entries(ra.bend)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
          fail(`regionAnim.bend.${assetId} must be an object`);
        for (const [regionId, n] of Object.entries(entry)) {
          if (!Number.isInteger(n) || n < 3 || n > 8) {
            fail(`regionAnim bend slices for ${assetId}/${regionId} out of range`);
          }
          if (!(regionId in (ra.assets[assetId] || {}))) {
            fail(`regionAnim bend for ${assetId}/${regionId} names no regionAnim region`);
          }
        }
      }
    }
  }
  return true;
}

/** Deterministic JSON for hashing / snapshot comparison. */
export function serializeSceneContract(scene) {
  assertSceneContract(scene);
  return JSON.stringify(scene);
}
