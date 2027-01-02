// Pure placement + asset + color + mirror pipeline.
// Shared by live preview (useCanvasItems) and renderFinal (#24 / #32).
// Kernel K0: asset + color channels index-stable (#58).
//
// Kernel v2 (#108) step 4: optional staged-eval cache. Pass `cache` (an
// object the CALLER owns and keeps across calls — useCanvasItems holds one
// per Layer in a ref) and stages A/B (geometry + displacement), D (asset
// bind) and E (colour) are skipped whenever their inputs are unchanged,
// leaving only stage C (scale/rotate/alpha arithmetic) and the item build.
//
// This matters because liveLoop ticks lifeT every rAF frame, so
// effectiveScale/effectiveAlpha are fresh arrays on every frame while the
// geometry params sit still — the full pipeline was re-deriving identical
// positions, asset picks and colours 60x a second.
//
// Omit `cache` and nothing is retained: the function computes everything,
// exactly as before. Selfchecks and studio/render.mjs take that path.

import { layoutShape } from './fillShape.mjs'; // #2980
import { applyTotem, totemInk } from './totem.mjs'; // #3022
import { arrangeMarks, arrangeSize, canArrange, hasTurned } from './arrange.mjs'; // #3023
import { applyLiving } from './living.mjs';
import { applyFit, canFit, fitHome, holdFit, solveFit } from './interlock.mjs'; // #3023
import { fillScale } from './kernel/sample/fill.js'; // #2980
import { computeGeometrySoA, applyAttributes, geometrySignature } from './placement.js';
import { makeHeroInfo, applyHeroes } from './kernel/field/attractors.js';
import { dealPoles, applyPoles } from './kernel/field/poleField.js';
import { applyKinemeDrivers, applyRhythm, applyTransport, isFamilyAnchored } from './kineme.js';
import { applyPhylloDrift, phylloTurn } from './phylloDrift.mjs'; // #2931
import { phylloCurl } from './kernel/sample/stageLaw1.js';
import { applySurge } from './surge.js'; // #1576 P3 — SURGE (its own module: the kill-criterion split line)
import { applyParallaxDrift } from './parallaxDrift.js'; // #1576 P3 — parallax drift (surge's sibling, independently removable)
import { assignColor, resolveStrategy, applyLean, ACCENT_OFFSET } from './kernel/color/index.js';
import { dealColorField, colorFieldPull } from './kernel/color/colorField.js';
import { hexToRgb255, rgb255ToHex } from './colorHex.mjs'; // #2018 — the plate ink rule measures distance in the palette's own RGB
import { fillDishPoints } from './kernel/dish.js';
import { applyCultureScale, applyCultureLife } from './dishLifeCouple.mjs'; // #1923 Phase 2 — the culture coupling's scale fold
import { applyFluidDrift, applyPoemLean } from './dishFluidDrift.mjs'; // one force seam slice 1 — the ferrofluid leans the stage's own marks
import { applyGroundNudge } from './groundNudge.js'; // #1183 tile-edge nudge
import { applyRiftShear, riftSplitMap, expandRiftSplits } from './riftShear.mjs'; // #1183 rift: marks shear with the tear above them; #2474: and split at its bands
import { applyGroundSnap } from './groundSnap.js'; // #1183 palette snap
import { applyWeatherFade, weatherAlphaScale } from './weatherAir.mjs'; // #1183 weather slice 1: haze as air
import { applyMathTone, applyMathPull } from './dishMath.mjs'; // #2474 dishMath: the MATH layer above retints the marks (tone) and pulls them (force)

// #1183 weather — the per-call fade scratch: grown to the largest placement set seen and reused,
// never per-frame allocated (the #1250 scratch discipline). It is fully rewritten for k < soa.n on
// every active call before anything reads it, and buildPlacements never re-enters itself, so one
// shared buffer across calls is safe.
let _airFadeScratch = new Float32Array(0);
function airFadeScratch(n) {
  if (_airFadeScratch.length < n) _airFadeScratch = new Float32Array(n);
  return _airFadeScratch;
}
// #2474 weather slice 2 — the grain settle's own scratch, same discipline. It must NOT share the
// air buffer: both weathers can stand over one layer in the same call, and each fade is read at
// item build, after both are written.
let _grainFadeScratch = new Float32Array(0);
function grainFadeScratch(n) {
  if (_grainFadeScratch.length < n) _grainFadeScratch = new Float32Array(n);
  return _grainFadeScratch;
}
// #1575 — the travel stretch scratch (the deform triple applyTransport
// fills: amount + the perpendicular axis), same grown-and-reused
// discipline. Fully rewritten by applyTransport on every call that hands
// it in (it zeroes on entry), and read only for this call's items.
let _travelDeform = { amt: new Float32Array(0), ax: new Float32Array(0), ay: new Float32Array(0) };
function travelDeformScratch(n) {
  if (_travelDeform.amt.length < n) {
    _travelDeform = { amt: new Float32Array(n), ax: new Float32Array(n), ay: new Float32Array(n) };
  }
  return _travelDeform;
}
import { mkRng } from './prng.js';
import { getPreset } from '../data/presets.js';
import { resolveColorTargets, targetColor, targetSlot } from './colorTargets.mjs'; // #2416
import { resolveChromeTargets, isChromeTarget } from './chromeTargets.mjs'; // #2768 (Loot CH2)
import { getQualityCaps } from '../data/quality.js';
import { TOTEM_LITERAL, mirrorMultiplier } from '../data/layout-modes.js';
import { getBiologyPolicy } from '../biology/policy.js';
import { fadeForAge } from '../biology/lifecycle.js';
import { sortGlassInstances } from './glassSort.mjs';
import { splitBands, interleaveMirror } from './drawBands.mjs'; // WEAVE DO1 (#2895)
import { isGlassMaterial, glassAlphaFrom } from './glassBody.mjs'; // #1547 — material:'glass'
import { isPlateMaterial, plateGeoFrom, PLATE_GEO_DEFAULTS } from './plateBody.mjs'; // #1548 — material:'plate'
import { isWashMaterial, washParamsFrom, WASH_PARAM_DEFAULTS } from './washBody.mjs'; // #1549 — material:'wash'
import { isStippleMaterial, stippleDotScaleFrom, STIPPLE_DOT_SCALE } from './stippleBody.mjs'; // #1549 — material:'stipple'
import { sanitizeFieldMap, applyFieldMap } from './fieldMap.mjs'; // #1199 — field→channel MAP
import { sanitizeFieldForm, reviewAdjustedForm } from '../poets/fieldForm.js'; // #1904 — FIELD: the armed poet's form, as data; #2006 slice 3: the review transform
import { rayGunForm } from '../poets/rayGunForm.js'; // #2003 — the treatment record, drawn from the plain form
import { stampWidthEm } from '../poets/placement.js'; // #2005 — the plate zone is measured in the stamps' own ink
import { pickWeightedIndexStable } from './kernel/rng.js';
import { dealRisoField, createBreathState, stepBreath, breatheFieldAt, RISO_FIELD_LOOK_ID } from './risoField.mjs'; // #2008 — the Riso field Look's dealer + cluster breathing
import { risoIconId, RISO_CANON_SEED } from './risoGrammar.mjs'; // #2008 — the riso catalogue's address space (the canon seed)
import { sanitizeCast, heroRoleOf } from './cast.js'; // Casting C3 (#2598) — the cast record's door + the hero role

/** Authored per-asset weight → selection frequency. */
export const SELECTION_WEIGHT = { heavy: 4, medium: 2, light: 1 };

/**
 * #1904 — FIELD: placement `em` (glyph cap height as a fraction of dish
 * height) → item scale units. Item scale is sized against the canvas
 * height in the scene contract, and a letter's cap is ~0.4 of its baked
 * cell, so one em of cap height reads at roughly this many scale units.
 * Calibrated on the live stage (kc-field-shots, 2026-11-01): at 12.5 a
 * form's glyphs landed at scale ≈ 0.69 (em ≈ 0.055) and vanished among
 * the room's ordinary scale 0.8–1.8 marks; at 20 the same forms land at
 * scale ≈ 0.83–1.10 — the size of ordinary marks, which is what the
 * baked letter stamps are. The form reads as a held block of type among
 * the marks, neither whisper nor billboard.
 * #1932 note: placement's recipes grew their em in #1928 (true cap
 * heights, ~0.054–0.092 before the fit clamp), so forms now land at
 * scale ≈ 1.1–1.8 — still the ordinary-mark band. A live-stage
 * recalibration read belongs to Matt's feel gate on this issue.
 */
export const FIELD_EM_SCALE = 20;

/**
 * FIELD S5 (#1906) — the whisper register: an armed form carrying
 * `register: 'whisper'` (poets/fieldForm.js) draws at this fraction of its
 * full-voice alpha — the same placed field, quieter. Positions, scales,
 * rotation and colours are untouched; alpha is the only thing the register
 * moves. 0.35 was picked to sit clearly under full voice (the form reads as
 * present but hushed, roughly a third of the layer's top alpha) without
 * dropping toward the vanishing end of the room's alpha range — the final
 * call is Matt's feel gate on #1906.
 */
export const WHISPER_ALPHA = 0.35;

/**
 * #2005 — the plate's room: an armed form carrying the `plate` register
 * (poets/fieldForm.js) stands in a quieted room — non-form marks whose
 * ink enters its zone render at PLATE_ROOM_ALPHA of their built alpha,
 * while the plate's own stamps keep the full field alpha. The inverse of
 * WHISPER: the whisper quiets the poem, the plate quiets the room. The
 * zone is the form's ink bounding box breathed out by PLATE_ZONE_PAD_EM
 * of the form's type size on every side — a margin of air proportional
 * to the type, not a fixed frame. 0.15 sits well under WHISPER_ALPHA:
 * the room around a plate is not hushed, it is cleared. Both numbers are
 * Matt's feel gate on #2005.
 *
 * #2018 (the plate presence audit) — the room is APPLIED at the end of
 * the build, on the final list: the test is each mark's ink FOOTPRINT
 * (centre ± half its ink extent — the scene contract's central cell
 * box), not its centre alone (at drive density 76% of the residual
 * coverage over a small plate was centre-outside marks leaning in at
 * full alpha), and it runs after mirroring, in final coordinates, so a
 * reflection is quieted in the zone it lands in and a mirrored plate's
 * room exists. The plate's items then move after every mark of the
 * layer — within its own layer a plate, a moment, sits above its marks
 * (layers above and the finish still act on it as on any citizen) —
 * and the plate's stamps deal in the palette swatch most distant from
 * the layer's mark colours, so presence lives in colour as well as
 * alpha. Every part of this is plate-gated: no plate standing, the item
 * list is byte-identical to the pre-#2005 pipeline.
 */
export const PLATE_ROOM_ALPHA = 0.15;
export const PLATE_ZONE_PAD_EM = 0.75;

/**
 * Casting C3 (#2598; docs/design/casting-spec.md §4) — a cast hero's item index: a base no mark (≤ MAX_ABSOLUTE_COUNT)
 * or FIELD stamp index can reach, plus the hero's slot number. The colour draw rides it, so a hero's colour is its
 * slot's, steady across recasts of the same slot.
 */
export const CAST_HERO_INDEX_BASE = 0x5000000;
/**
 * A cast hero stands upright (rotation 0) — the figure reads as a figure, not a scattered mark. Choice for Matt.
 */
export const CAST_HERO_ROTATION = 0;

/**
 * Casting C3 — the keep-out zones the ordinary marks are dealt around: each cast zone, plus its reflections under the
 * layer's mirror state. A source point whose REFLECTION would land in a zone stands in that zone's reflection, so
 * rejecting against the reflected circles keeps every mirrored copy's centre out too. Pure.
 */
export function castKeepOutZones(zones, mirrorState, W, H) {
  const out = [];
  for (const z of zones) {
    out.push(z);
    if (mirrorState === 'x' || mirrorState === 'xy') out.push({ x: W - z.x, y: z.y, r: z.r });
    if (mirrorState === 'y' || mirrorState === 'xy') out.push({ x: z.x, y: H - z.y, r: z.r });
    if (mirrorState === 'xy') out.push({ x: W - z.x, y: H - z.y, r: z.r });
  }
  return out;
}

/**
 * A form's room zone in canvas pixels: the ink bounding box of its
 * DRAWN stamps (the caller passes the stamps the build actually draws
 * — plate stamps, or a review-adjusted poem's), breathed out by
 * PLATE_ZONE_PAD_EM of the largest drawn em. One formula, two readers:
 * the build below (the plate's room, and #2006 slice 4's borrowed room
 * for a quieted poem) and gl/liveResolve's review-morph channel, whose
 * room settle must quiet exactly the zone the build quieted.
 */
export function fieldRoomZonePx(drawnStamps, aspect, canvasW, canvasH) {
  let zx0 = Infinity;
  let zy0 = Infinity;
  let zx1 = -Infinity;
  let zy1 = -Infinity;
  let emMax = 0;
  for (const s of drawnStamps) {
    const cx = (s.x / aspect) * canvasW;
    const cy = s.y * canvasH;
    const hw = ((stampWidthEm(s.assetId, s.ch) * s.em) / 2 / aspect) * canvasW;
    const hh = (s.em / 2) * canvasH;
    if (cx - hw < zx0) zx0 = cx - hw;
    if (cx + hw > zx1) zx1 = cx + hw;
    if (cy - hh < zy0) zy0 = cy - hh;
    if (cy + hh > zy1) zy1 = cy + hh;
    if (s.em > emMax) emMax = s.em;
  }
  if (!Number.isFinite(zx0)) return null;
  const padX = ((PLATE_ZONE_PAD_EM * emMax) / aspect) * canvasW;
  const padY = PLATE_ZONE_PAD_EM * emMax * canvasH;
  return [zx0 - padX, zy0 - padY, zx1 + padX, zy1 + padY];
}

/**
 * Seeded weighted pick from an asset list (sequential stream — tests / legacy).
 * Prefer pickWeightedIndexStable for pipeline.
 */
export function pickWeighted(assets, weights, totalWeight, rng) {
  let r = rng() * totalWeight;
  for (let i = 0; i < assets.length; i++) {
    r -= weights[i];
    if (r <= 0) return assets[i];
  }
  return assets[assets.length - 1];
}

/**
 * Element-wise signature compare. Uses Object.is, so NaN matches NaN and
 * objects (caGrid, activeAssets, palette) compare by identity — which is
 * what we want: the store replaces those references on edit rather than
 * mutating them, and a deep compare per frame would cost more than the
 * recompute it saves.
 *
 * ponytail: identity compare means a caller that mutates activeAssets or
 * palette in place gets a stale cache. Upgrade path is a version counter on
 * those slices, not a deep compare.
 */
function sameSignature(a, b) {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

/**
 * #269 — absolute placement ceiling, defense-in-depth. clampCount trusted the
 * caller's count via caps alone, so a hostile/erroneous count of 1e7
 * allocated until the V8 heap died — uncatchable. The richest tier (FINAL)
 * tops out at maxCount 800; the mirror multiplier (1/2/2/4) is priced into
 * clampCount below, so 4096 leaves real headroom while no raw caller can
 * OOM the process. Clamp, don't throw; valid inputs are unaffected.
 */
export const MAX_ABSOLUTE_COUNT = 4096;

export function clampCount(count, mirror, caps) {
  // #1202 — the cap scales with the reflection multiplier so the ITEM budget
  // stays constant: maxCountMirrored is sized for 2×, so 4× (XY) halves it.
  const mult = mirrorMultiplier(mirror);
  const base = mult > 1 ? (caps.maxCountMirrored ?? caps.maxCount ?? 420) : (caps.maxCount ?? 420);
  const maxForMirror = mult > 2 ? Math.floor((base * 2) / mult) : base;
  return Math.min(MAX_ABSOLUTE_COUNT, Math.max(1, Number(count) || 1), maxForMirror);
}

/**
 * #1202 — reflect items across canvas axes. Pure: returns a new array with
 * the mirrored copies appended (the source list is never mutated).
 *  'x'  → 2×: (x → W−x, rotation negated, _mirrored)
 *  'y'  → 2×: (y → H−y, rotation negated, _mirrored)
 *  'xy' → 4×: x-mirror + y-mirror + the 180° turn (x → W−x, y → H−y,
 *           rotation unchanged — two reflections restore chirality)
 * 'off' (or anything unrecognized) → the list unchanged.
 */
export function mirrorItems(items, mirrorState, W, H) {
  // Legacy boolean true reads as X (the old X-only mirror).
  const st = mirrorState === true ? 'x' : mirrorState;
  if (st !== 'x' && st !== 'y' && st !== 'xy') return items;
  const out = [...items];
  const mirrored = (item, fx, fy) => ({
    ...item,
    x: fx ? W - item.x : item.x,
    y: fy ? H - item.y : item.y,
    // A single reflection flips chirality (negate rotation, flip scaleX via
    // _mirrored); two reflections are a 180° turn — chirality restored.
    rotation: fx !== fy ? -item.rotation : item.rotation,
    ...(fx !== fy ? { _mirrored: true } : null),
    // #1410 — a reflected copy's deform axis reflects with it, like its
    // rotation. Only live swarm items carry the fields; placement items
    // never do, so their mirrored copies are exactly what they were.
    ...(item.deformAmt > 0
      ? {
          deformAxisX: fx ? -item.deformAxisX : item.deformAxisX,
          deformAxisY: fy ? -item.deformAxisY : item.deformAxisY,
        }
      : null),
    key: item.key ? `${item.key}-m${fx ? 'x' : ''}${fy ? 'y' : ''}` : undefined,
  });
  if (st === 'x' || st === 'xy') {
    for (const item of items) out.push(mirrored(item, true, false));
  }
  if (st === 'y' || st === 'xy') {
    for (const item of items) out.push(mirrored(item, false, true));
  }
  if (st === 'xy') {
    for (const item of items) out.push(mirrored(item, true, true));
  }
  return out;
}

/**
 * HYBRID's spectrum colour (#2385): the colour at place `t` along a word that runs from swatch `a` to swatch `b`
 * (indices folded by the palette's own length, so any drawn pair lands on two real swatches). Linear in RGB between
 * the two swatches — every colour it can return lies on the line between two colours the palette holds.
 */
function spectrumColor(swatches, [a, b, t]) {
  const n = swatches.length;
  const from = hexToRgb255(swatches[((a % n) + n) % n]);
  const to = hexToRgb255(swatches[((b % n) + n) % n]);
  return rgb255ToHex(from.map((c, k) => c + (to[k] - c) * t));
}

/**
 * Build fully attributed items for the canvas (or offline render).
 */
/** A scale range (or a linked { x, y } pair of them) times k. */
const shrink = (r, k) =>
  Array.isArray(r) ? r.map((v) => v * k) : r?.x ? { x: shrink(r.x, k), y: shrink(r.y ?? r.x, k) } : r;

export function buildPlacements({
  // WEAVE DO1 (#2895) — the draw law (engine/drawBands.mjs). 0 / absent = today's order, byte-identical; 1 = the bands
  // FLOOR → MARKS → TYPE → HEROES → LEAD: mirror copies right after their originals, the small-first and glass sorts
  // inside MARKS only, supporting heroes in slot order, the lead (a leading poem, a plate, the lead figure) last.
  drawLaw = 0,
  easedTiers = false, // mark law 2: the size factor of a depth tier travels smoothly between whole counts
  layoutParams,
  seed,
  seedOffsets = null,
  activeAssets,
  palette,
  caGrid = null,
  caps: capsIn,
  canvasW,
  canvasH,
  scale: scaleOverride,
  scaleY: scaleYOverride, // #1202 — breath-modulated Y range (array) or undefined
  alpha: alphaOverride,
  cache,
  // #720 — DLA / Eden growth. growthTick advances the aggregate one step
  // per presented frame (the live resolver owns the counter, per layer);
  // audioEnergy (0..1, null when the Stimuli bus is silent) is the default
  // audio driver for the cells-per-tick rate. Both ride into geoParams like
  // caGrid — geometry inputs, not layout params.
  growthTick = 0,
  audioEnergy = null,
  kineme = null,
  // #1574 — travel transport (P1, FLOW). Ephemeral per-frame input like
  // kineme — NEVER in geometrySignature: { store, sceneId, frameMs, shed,
  // ipadClass }. The mode/leash/strength are recipe data and ride
  // layoutParams (transport / transportLeash / transportFlow). ipadClass
  // (#1574 Q2) is the device class the governor's traveler budget reads —
  // machine state from the resolver input, absent = desktop class = the
  // P1 behaviour. No travel input, mode 'still' or leash 0 → the pass
  // never runs and the SoA is bit-identical to the pre-#1574 pipeline
  // (the parity gate, engine/travel.selfcheck).
  // #1575 — P2 adds the 'path' mode and its recipe keys (transportPath /
  // transportSpeed / transportRadius) under the same gate and parity law.
  travel = null,
  // #1576 — P3's two ephemeral inputs, same deal as travel: NEVER in
  // geometrySignature. surge = { store, sceneId, frameMs, shed, trigger }
  // (engine/surge.js; the trigger is the Queen's stamp — Q3, ruled
  // 2026-10-20 — inert on every frame she does not call) gated on
  // layoutParams.transportSurge > 0;
  // parallaxDrift = { store, sceneId, frameMs, shed }
  // (engine/parallaxDrift.js) gated on layoutParams.transportParallax > 0.
  // Either amount at 0 (the defaults) → its pass never runs, its store is
  // never touched, and the SoA is bit-identical to the stage-2 pipeline.
  surge = null,
  parallaxDrift = null,
  // #1245 — layer id for the unknown-sampler fallback diagnostic; rides into
  // geoParams below and down to getSampler. Optional; null reads as '?'.
  layerId = null,
  // #1183 slice 1 — the dish. The orchestrator fills it once per placement
  // call (never per frame); `lean` (0..1) mixes mark colors toward
  // dish.ground. Both are ephemeral: no dish/lean → today's path exactly.
  dish = null,
  lean = 0,
  // #1183 tile-edge nudge (0..1): marks ease off the edges of the tile beneath them (dish.groundCell). 0 = off.
  nudge = 0,
  // #1183 palette snap (0..1): the SHARE of marks that take the exact colours of the tile beneath them
  // (dish.groundRoles). Snapped marks are not leaned. 0 = off.
  snap = 0,
  // #1183 weather slice 1 — haze as air. `air` (0..1) is the EFFECTIVE strength (the haze amount of
  // the nearest FX layer above × this layer's WEATHER dial, resolved by gl/dishWeather.mjs);
  // dish.air(x, y) samples the mist field and airVeil is the veil colour marks fade toward.
  // air = 0 (or no dish.air) → today's path exactly.
  air = 0,
  airVeil = null,
  // #2474 weather slice 2 — grain as settle. `grain` (0..1) is the EFFECTIVE strength (the grain
  // amount of the nearest FX layer above × this layer's WEATHER dial, resolved by
  // gl/dishWeather.mjs); dish.grain(x, y) samples the settle field and the marks THIN by it —
  // alpha only, the dish's existing thin verb; no colour change, no jitter.
  // grain = 0 (or no dish.grain) → today's path exactly.
  grain = 0,
  // #1183 rift slice 1 — { bands, amount, strength, W, H } from gl/dishRift.mjs when an FX layer above carries a
  // tear and this layer's RIFT dial is up: marks shear sideways by what the shader shears the picture. null = off.
  rift = null,
  // #2474 dishMath — { ops, strength } from gl/dishMath.mjs when a MATH layer above carries a declared op and
  // this layer's MATH dial is up: the declared tone ops retint the marks and the declared force ops
  // (vignette, ruling 4) pull their positions toward centre (engine/dishMath.mjs). null = off.
  dishMath = null,
  // #1923 Phase 2 slice A — the DISH LIFE coupling's first consumer: SCALE. Ephemeral per-frame
  // input — NEVER in geometrySignature (the kineme deal): cultureScale = { coupling, sampler },
  // the dial already shed-folded by the resolver and a sampler over the field culture's published
  // field (engine/dishLifeCouple.mjs). null — every caller but the live resolver with the dial
  // up — the pass never runs and the SoA is bit-identical to the pre-Phase-2 pipeline.
  cultureScale = null,
  // One force seam slice 1 (docs/design/one-force-seam.md) — the ferrofluid's lean on the marks: { density, magnets,
  // pull, aspectHW, W, H } from the live resolver while a fluid runs. Ephemeral per-frame input, NEVER in
  // geometrySignature; null — every other caller — never runs the pass.
  uploads = null, // #2980 — the player's own marks, on or off: FILL fills the newest one
  library = null, // #2980 — every mark there is, on or off: the SHAPE the player chose is looked up here
  phylloSec = null, // #2931 — the seconds PHYLLO's drift counts (null: it stands)
  fluidDrift = null,
  // #2008 — the Riso field Look's breath channel. Ephemeral per-frame
  // input — NEVER in geometrySignature (the cultureScale deal): the live
  // resolver owns one breath state per riso layer and hands it in as
  // risoBreath = { state, dtSec, driver }; it is advanced only when the
  // layer's resolved Look IS the Riso field Look, so every other caller
  // (stills, bakes, suites) deals the field at its anchored rest and no
  // state is ever touched. null = anchored.
  risoBreath = null,
  // Casting C3 (#2598) — the cast record (castStage's output, engine/cast.js shape) or null. null — CAST off, the
  // default, and every caller until C4 wires the live resolver — runs today's pipeline exactly. A standing cast:
  // hero-role assets leave the ordinary pool, ordinary points inside its zones are rejected, and its heroes join the
  // list after the marks (keys `h<n>-<assetId>`, reflected by no mirror).
  cast = null,
  // Kineme living-motion drivers (slice 2). Ephemeral per-frame input —
  // NEVER in geometrySignature (same deal as audioEnergy): a living canvas
  // must not bust the geometry cache. kineme = {
  //   driverSec, boilStep, seed,
  //   amounts: { breath, drift, pulse, brushWobble, paletteBreath },
  //   canvasW, canvasH, shedTier,
  //   rhythm: { type: 'perlin'|'sine' } | null }  // #1198 — the rhythm layer
  // #1151 — buildPlacements attaches palette ({ swatches }) and colorArrays
  // ({ colors, accents }) to the ctx before the applier runs.
}) {
  const caps = capsIn || getQualityCaps('balanced');
  const preset = getPreset(layoutParams.composition);
  // Casting C3 — the door. Anything that is not a cast record reads as CAST off.
  const castRec = cast == null ? null : sanitizeCast(cast);

  if (!activeAssets || activeAssets.length === 0) {
    return { preset, items: [], safeCount: 0 };
  }

  // #1202 — mirror is a 4-state enum now ('off'|'x'|'y'|'xy'); a legacy
  // boolean still reads (true → 'x') via mirrorMultiplier.
  const mirrorState =
    typeof layoutParams.mirror === 'boolean' ? (layoutParams.mirror ? 'x' : 'off') : (layoutParams.mirror ?? 'off');
  const safeCount = clampCount(layoutParams.count, mirrorState, caps);
  const countInt = Math.ceil(safeCount);
  const countFrac = safeCount - Math.floor(safeCount);
  // #1202 — resolve X/Y ranges. Breath overrides (arrays) win per-axis;
  // otherwise the authored {x, y} pair (a legacy array reads as linked).
  const sc = layoutParams.scale;
  const xBase = (Array.isArray(sc) ? sc : sc?.x) ?? [0.4, 1.6];
  const xRange = scaleOverride ?? xBase;
  const yRange = scaleYOverride ?? (Array.isArray(sc) ? sc : sc?.y) ?? xRange;
  const scale = { x: xRange, y: yRange };
  const alpha = alphaOverride ?? layoutParams.alpha;

  // Casting C3 — while a cast stands, the hero-role assets (constructs, creatures, beasts) are placed only as heroes:
  // the ordinary pool is the rest. A pool of heroes only deals no ordinary marks at all (count 0 below).
  const markAssets = castRec ? markPoolOf(activeAssets, cache) : activeAssets;
  const geoParams = {
    mode: layoutParams.mode,
    count: castRec && markAssets.length === 0 ? 0 : countInt,
    layerId, // #1245 — unknown-sampler diagnostic key; not in geometrySignature
    seed,
    seedOffsets,
    jitter: layoutParams.jitter,
    density: layoutParams.density,
    zTiers: layoutParams.zTiers,
    easedTiers,
    bleed: layoutParams.bleed,
    canvasW,
    canvasH,
    caGrid: layoutParams.mode === 'ca' ? caGrid : null,
    phylloDivergence: layoutParams.phylloDivergence,
    phylloForm: layoutParams.phylloForm, // #2931
    // #2980 FILL, #3022 TOTEM
    fillShape: layoutShape(layoutParams, { uploaded: uploads, library, pool: activeAssets, seed }),
    lsysDepth: layoutParams.lsysDepth,
    lsysAngle: layoutParams.lsysAngle,
    // #720 — DLA / Eden growth. Rate/branch knobs come from layoutParams
    // (curator-driven); the tick and audio drive are per-frame resolver
    // inputs, like caGrid.
    growthRate: layoutParams.growthRate,
    growthBranch: layoutParams.growthBranch,
    growthTick,
    audioEnergy,
    // Brush line + slice 2 (the crooked) — forwarded like growth/lsys.
    // Until #1516 the document's stored values never reached
    // computeGeometrySoA, which ran its hardcoded defaults (24 / 0.5 /
    // 0.004 / 6 / 0 / 0.5 — the same values DEFAULT_LAYOUT_PARAMS
    // carries, so forwarding the defaults is bit-identical).
    // geometrySignature already lists all six, so the staged-eval
    // cache stays honest: a brush edit busts the geometry stage.
    brushSize: layoutParams.brushSize,
    brushSpacing: layoutParams.brushSpacing,
    fieldScale: layoutParams.fieldScale,
    trailCount: layoutParams.trailCount,
    wobbleAmp: layoutParams.wobbleAmp,
    wobbleFreq: layoutParams.wobbleFreq,
    // Colonize species (#1197) — forwarded like growth/lsys/brush.
    // Until #1517 the document's stored values never reached
    // computeGeometrySoA, which ran its hardcoded defaults (90 / 18 /
    // 0.25 / 7 — the same values DEFAULT_LAYOUT_PARAMS carries, so
    // forwarding the defaults is bit-identical).
    // geometrySignature already lists all four, so the staged-eval
    // cache stays honest: a colonize edit busts the geometry stage.
    colonizeInfluence: layoutParams.colonizeInfluence,
    colonizeKill: layoutParams.colonizeKill,
    colonizeBranch: layoutParams.colonizeBranch,
    colonizeStep: layoutParams.colonizeStep,
    // Streamlines (#1794) — forwarded like colonize/brush: the document's
    // stored values must reach computeGeometrySoA, and geometrySignature
    // lists all three, so a streamline edit busts the geometry stage.
    streamlineTraces: layoutParams.streamlineTraces,
    streamlineSteps: layoutParams.streamlineSteps,
    streamlineStep: layoutParams.streamlineStep,
    layoutLaw: layoutParams.layoutLaw,
    gaussianSigma: layoutParams.gaussianSigma,
    displacement: layoutParams.displacement,
    noiseFreq: layoutParams.noiseFreq,
    noiseSpeed: layoutParams.noiseSpeed,
    // #1195 — circle packing packs for the BASE scale slider range, never the audio-modulated override (that would
    // re-pack every frame). Other modes: null, not in their signature.
    packScale: layoutParams.mode === 'circlepack' ? [xBase[0], xBase[1]] : null,
    // #1200 — attractor density pooling. attractorCount/attractorRadius ride
    // stage A (density pooling) and join geometrySignature. Defaults off:
    // no attractors is byte-identical to current behavior. UI homes are
    // #1204's shift layer (attractors = shift of WILD) — that panel work
    // lands separately.
    attractorCount: layoutParams.attractorCount ?? 0,
    attractorRadius: layoutParams.attractorRadius,
    // Casting C3 — the keep-out zones (and their mirror reflections). Absent when CAST is off: computeGeometrySoA's
    // default null, and geometrySignature reads 0 — the pre-cast signature's value.
    ...(castRec && castRec.zones.length
      ? {
          castZones: castKeepOutZones(castRec.zones, caps.allowMirror ? mirrorState : 'off', canvasW, canvasH),
        }
      : null),
  };

  const strategy = resolveStrategy(layoutParams, preset);
  // The colour field: null for every other strategy, so their deals are untouched. `fieldAt` reads it under one mark.
  const colorField =
    strategy === 'colorfield'
      ? dealColorField({ seed, swatches: palette?.swatches, w: canvasW, h: canvasH, seedOffsets })
      : null;
  const fieldAt = colorField ? (x, y) => colorFieldPull(colorField, x, y, canvasW, canvasH) : () => undefined;
  // #2416 — the Look's slot↔tag bindings against this pool; null (every Look but those that declare them) = untouched.
  const colorTargets = resolveColorTargets(preset, activeAssets, palette?.swatches?.length || 0);
  // #2768 (Loot CH2) — the Look's chrome tag/role bindings against this pool; null = untouched.
  const chromeTargets = resolveChromeTargets(preset, activeAssets, layoutParams);

  // ── Stage A+B: geometry. Reused whenever nothing it reads has changed.
  const geoSig = geometrySignature(geoParams);
  const geoHit = cache && sameSignature(cache.geoSig, geoSig);
  // Reuse the buffers even on a miss — same shape, one fewer allocation.
  const soa = geoHit ? cache.soa : computeGeometrySoA(geoParams, cache?.soa);

  // ── Stage C: attributes. Always runs; this is what the audio/life
  // modulation actually moves, and it is pure arithmetic over cached units.
  // #1200 — heroes ride stage C (HEROES is #1204's shift function of a
  // MOTION control; the panel work lands separately). makeHeroInfo is the
  // off-state no-op: 0 heroes -> null -> applyAttributes untouched.
  const heroInfo = makeHeroInfo(seed, countInt, layoutParams.heroes ?? 0, seedOffsets);
  // POLES turn every mark to line up with a few seeded magnets, in place of the ROTATE range. Heroes come after, so
  // they still break from the field. No poles: one call, exactly as before.
  const poles = dealPoles({ seed, count: layoutParams.poles ?? 0, w: canvasW, h: canvasH, seedOffsets });
  const heroesLast = poles.length > 0;
  // #2980 — FILL draws its marks small enough for the gaps, whatever moves the scale above it
  const fit =
    layoutParams.mode === 'fill' ? fillScale({ ...geoParams, w: canvasW, h: canvasH }, [xBase[0], xBase[1]]) : 1;
  const drawn = fit < 1 ? { x: shrink(xRange, fit), y: shrink(yRange, fit) } : scale;
  applyAttributes(soa, { scale: drawn, rotate: layoutParams.rotate, alpha, heroes: heroesLast ? null : heroInfo });
  if (heroesLast) applyHeroes(applyPoles(soa, poles), heroInfo);
  // Spine E: float count fades the spawning/dying point's alpha
  if (countFrac > 0.001 && soa.n > 0) {
    soa.alpha[soa.n - 1] *= countFrac;
  }
  // #793 — biology: old growth fades. The sampler's `t` is the cell's age01;
  // the policy maps it through GrowthHooks.fadeWeight into the per-item alpha
  // channel stage C already owns. Growth modes bust the geometry cache every
  // frame (growthTick is in the signature), so this recomputes honestly and
  // the render path is untouched. Young cells are always being born
  // (cellsPerTick floors at 1), so the form never goes fully dark.
  // Under layout law 1 (#2924) a grown cell stays, so nothing fades.
  if ((layoutParams.mode === 'dla' || layoutParams.mode === 'eden') && !layoutParams.layoutLaw && soa.t) {
    const fade = getBiologyPolicy().growth;
    for (let k = 0; k < soa.n; k++) {
      soa.alpha[k] *= fadeForAge(soa.t[k], fade);
    }
  }

  // ── Stage D+E: asset bind + colour. Both are functions of (seed, index)
  // plus the asset pool / palette / strategy — never of the ranges — so they
  // ride on the geometry cache plus their own inputs.
  // geoHit is required: the bind arrays are indexed by slot, and a geometry
  // change can alter both n and which source index sits in each slot.
  // The sub-seed offsets ride as scalars (#305): a mutate changes a number,
  // never object identity, so Object.is comparison stays sound.
  const so = seedOffsets || {};
  const bindSig = [
    activeAssets,
    palette,
    strategy,
    preset.colorTargets || null, // #2416 — a Look switch that changes only the bindings still re-binds
    seed,
    so.spatial || 0,
    so.color || 0,
    so.asset || 0,
    so.noise || 0,
    castRec ? 1 : 0, // Casting C3 — the ordinary pool differs while a cast stands
  ];
  const bindHit = cache && geoHit && sameSignature(cache.bindSig, bindSig);

  let assetIds;
  let colors;
  let accents;
  let keys;
  let palSlots;
  if (bindHit) {
    ({ assetIds, colors, accents, keys } = cache);
  } else {
    // #733 — a shape-mixer weight (already normalized) replaces the asset's
    // own heavy/medium/light when the resolver set one.
    const weights = markAssets.map((a) => (a.mixWeight > 0 ? a.mixWeight : SELECTION_WEIGHT[a.weight] || 1));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    assetIds = new Array(soa.n);
    colors = new Array(soa.n);
    accents = new Array(soa.n);
    keys = new Array(soa.n);
    palSlots = new Array(soa.n);
    for (let k = 0; k < soa.n; k++) {
      const index = soa.index[k];
      const asset = pickWeightedIndexStable(markAssets, weights, totalWeight, seed, index, seedOffsets);
      // K5 (#64): colour comes from the kernel's colour channel only.
      const field = fieldAt(soa.x[k], soa.y[k]);
      let dealt = assignColor({ seed, index, t: soa.t[k], seedOffsets, field }, palette, strategy);
      if (colorTargets) dealt = targetColor(colorTargets, asset.id, palette.swatches, dealt);
      const { color, accent, slot } = dealt;
      assetIds[k] = asset.id;
      colors[k] = color;
      accents[k] = accent;
      keys[k] = `p${index}-${asset.id}`;
      palSlots[k] = slot; // #1151 — base palette slot; the breath applier shifts around it
    }
    soa.palSlot = palSlots;
  }

  if (cache) {
    cache.geoSig = geoSig;
    cache.soa = soa;
    cache.bindSig = bindSig;
    cache.assetIds = assetIds;
    cache.colors = colors;
    cache.accents = accents;
    cache.keys = keys;
    if (!bindHit) cache.arranged = undefined;
  }

  let turning = null; // each mark's size while ARRANGE changes it
  // #3023 — ARRANGE: the same marks, dealt again by place. Worked out once for the hand; a frame takes the dial's share. Never
  // under a cast: the marks were dealt around the heroes.
  if (layoutParams.arrange > 0 && !castRec && canArrange(layoutParams.mode)) {
    let arranged = cache?.arranged;
    if (arranged === undefined) {
      const byId = new Map(markAssets.map((a) => [a.id, a]));
      const dealt = assetIds.map((id) => byId.get(id));
      arranged = arrangeMarks({
        x: soa.x,
        y: soa.y,
        index: soa.index,
        dealt,
        n: soa.n,
        w: canvasW,
        h: canvasH,
        seed,
        seedOffsets,
      });
      if (arranged && colorTargets) {
        // a Look that colours by drawing colours the new drawing
        arranged.ink = arranged.to.map((asset, k) => {
          if (!asset) return null;
          const field = fieldAt(soa.x[k], soa.y[k]);
          const own = assignColor({ seed, index: soa.index[k], t: soa.t[k], seedOffsets, field }, palette, strategy);
          return targetColor(colorTargets, asset.id, palette.swatches, own);
        });
      }
      if (cache) cache.arranged = arranged;
    }
    if (arranged) {
      [assetIds, colors, accents] = [assetIds, colors, accents].map((a) => a.slice());
      const held = kineme?.stillAssets;
      turning = new Float32Array(soa.n).fill(1);
      for (let k = 0; k < soa.n; k++) {
        // a pinned drawing keeps its place, and is dealt to no other
        if (held?.size && (held.has(assetIds[k]) || held.has(arranged.to[k]?.id))) continue;
        turning[k] = arrangeSize(arranged, k, layoutParams.arrange);
        if (!hasTurned(arranged, k, layoutParams.arrange)) continue;
        assetIds[k] = arranged.to[k].id; // the key stays: it is the same mark, so LIFECYCLE sees no one leave or arrive
        if (arranged.ink) [colors[k], accents[k]] = [arranged.ink[k].color, arranged.ink[k].accent];
      }
    }
  }

  let stillMarks = null;
  if (kineme && kineme.stillAssets && kineme.stillAssets.size) {
    stillMarks = new Uint8Array(soa.n);
    for (let k = 0; k < soa.n; k++) if (kineme.stillAssets.has(assetIds[k])) stillMarks[k] = 1;
  }
  // #3023 — FIT: neighbours meet. Solved once for the layout as laid out, over the marks' own sizes and not the sound's, and a
  // frame takes the dial's share. Never under a cast: the marks were dealt around the heroes' room.
  let undoFit = null;
  if (cache && !geoHit) cache.fit = null; // laid out again, maybe while the dial was at 0
  if (layoutParams.interlock > 0 && !castRec && canFit(layoutParams.mode)) {
    const fitSig = JSON.stringify([
      [xBase, (Array.isArray(sc) ? sc : sc?.y) ?? xBase, scaleOverride ? 0 : xRange],
      [layoutParams.rotate, layoutParams.heroes, layoutParams.poles, layoutParams.zTiers, canvasH, soa.n],
      stillMarks ? stillMarks.join('') : 0, // which marks are held, not which assets: another pool binds them anew
    ]);
    let solved = cache?.fit && cache.fitSig === fitSig ? cache.fit : null;
    if (!solved) {
      const own = (k) => {
        if (!scaleOverride) return 1;
        const drawnAt = xRange[0] + (xRange[1] - xRange[0]) * soa.uScale[k];
        return drawnAt > 0 ? (xBase[0] + (xBase[1] - xBase[0]) * soa.uScale[k]) / drawnAt : 1;
      };
      const sized = (from) => Float32Array.from(from.subarray(0, soa.n), (v, k) => v * own(k));
      solved = solveFit({
        x: soa.x,
        y: soa.y,
        scale: sized(soa.scale),
        scaleY: sized(soa.scaleY),
        rotation: soa.rotation,
        n: soa.n,
        h: canvasH,
        pinned: stillMarks,
      });
      if (cache) Object.assign(cache, { fit: solved, fitSig });
    }
    undoFit = applyFit(soa, solved, layoutParams.interlock);
  }
  // ARRANGE's marks shrink and grow after FIT has met them at their whole size
  if (turning)
    for (let k = 0; k < soa.n; k++) {
      soa.scale[k] *= turning[k];
      soa.scaleY[k] *= turning[k];
    }
  if (cache) cache.fitted = undoFit ? layoutParams.interlock : 0; // the resolver's later motion holds back by it too
  // #3022 — TOTEM's sheets drift and its shape shows through. First of all, so everything below meets a mark where it stands.
  // Under a cast the sheets hold, as PHYLLO does: the marks were dealt around the heroes' room.
  const totem =
    layoutParams.mode === 'totem'
      ? applyTotem(soa, {
          shape: geoParams.fillShape,
          sec: castRec ? 0 : phylloSec,
          w: canvasW,
          h: canvasH,
          literal: layoutParams.totemLiteral ?? TOTEM_LITERAL,
          sense: layoutParams.totemSense,
          still: stillMarks,
        })
      : null;
  if (totem)
    ({ colors, accents } = applyWeatherFade({ colors, accents, fade: totem.warm, veil: totemInk(palette?.swatches) }));
  // LIVING: every mark stands on its line this frame. Under a cast the lines hold, like TOTEM's sheets.
  const living =
    layoutParams.mode === 'living'
      ? applyLiving(soa, {
          seed,
          seedOffsets,
          sec: castRec ? 0 : phylloSec,
          w: canvasW,
          h: canvasH,
          still: stillMarks,
        })
      : null;

  // #1183 slice 1 — the dish + tile-color lean. The orchestrator fills the
  // dish once per placement call (never per frame): every mark lands as an
  // addressable entity { id, family: 'mark', source: assetId }. Ephemeral
  // like kineme: the bind cache keeps the BASE colors, and the lean applies
  // to a fresh array, so a lean change can never serve stale cache.
  // lean = 0 (or no dish.ground) is byte-identical to the old path —
  // applyLean returns the input untouched. The dish holds the unmirrored
  // placement set; mirror is a render-time reflection applied below.
  // #1183 weather: this call's per-mark fade (strength × mist under the mark), consumed by the
  // item build below; null whenever the weather is inactive, which keeps both item paths exact.
  let airFade = null;
  // #2474 weather slice 2: this call's per-mark settle (strength × grain field under the mark),
  // consumed the same way; null whenever grain is inactive.
  let grainFade = null;
  if (dish) {
    const entities = new Array(soa.n);
    for (let k = 0; k < soa.n; k++) {
      entities[k] = {
        id: keys[k],
        family: 'mark',
        source: assetIds[k],
        x: soa.x[k],
        y: soa.y[k],
        index: soa.index[k],
        t: soa.t[k],
      };
    }
    fillDishPoints(dish, 'marks', entities);
    // #1183 palette snap — before the lean, and the snapped marks skip it (snap wins). Fresh arrays, like the
    // lean: the bind cache keeps the base colours. Re-read per frame, so a drifting ground re-colours the marks.
    let snapped = null;
    if (dish.groundRoles && snap > 0) {
      const sn = applyGroundSnap({ soa, colors, accents, rolesAt: dish.groundRoles, share: snap, seed, seedOffsets });
      if (sn) {
        colors = sn.colors;
        accents = sn.accents;
        snapped = sn.snapped;
      }
    }
    if (dish.ground && lean > 0) {
      colors = colors.map((c, k) => (snapped && snapped[k] ? c : applyLean(c, dish.ground(soa.x[k], soa.y[k]), lean)));
    }
    // #1183 weather slice 1 — after snap and lean: the marks fade in the mist of the FX layer
    // above them. fade[k] = effective strength × the field under the mark, into the shared
    // scratch; colours mix toward the veil on fresh arrays (weatherAir), and the item build
    // below thins alpha by the same fade. Sampled at the placement position, like the lean.
    if (dish.air && air > 0) {
      airFade = airFadeScratch(soa.n);
      for (let k = 0; k < soa.n; k++) airFade[k] = air * dish.air(soa.x[k], soa.y[k]);
      if (airVeil) {
        const faded = applyWeatherFade({ colors, accents, fade: airFade, veil: airVeil });
        colors = faded.colors;
        accents = faded.accents;
      }
    }
    // #2474 weather slice 2 — the settle: sampled at the same placement position as the mist.
    // Grain changes NO colour (the ruling is thinning only); the item build below thins alpha
    // by weatherAlphaScale(grainFade[k]) — the same thin verb the mist uses, composed with it.
    if (dish.grain && grain > 0) {
      grainFade = grainFadeScratch(soa.n);
      for (let k = 0; k < soa.n; k++) grainFade[k] = grain * dish.grain(soa.x[k], soa.y[k]);
    }
  }

  // #2474 dishMath — after the dish's own responses (snap, lean, weather): the MATH stratum sits
  // ABOVE the FX, so its declared tone ops are the last word on a mark's colour. Fresh arrays out
  // (dishMath.mjs), the bind cache keeps the base colours; no dishMath → the arrays pass through
  // untouched, byte-identical. The kineme palette-breath below captures these arrays, so a
  // breathing palette starts from the retinted colour, never a stale base.
  if (dishMath) {
    const toned = applyMathTone({ colors, accents, ops: dishMath.ops, strength: dishMath.strength });
    colors = toned.colors;
    accents = toned.accents;
  }

  // Kineme living-motion drivers (slice 2): per-instance scale/position deltas folded into the stage-C channels.
  // Ephemeral: the geometry and bind caches are untouched, and amount 0 is bit-identical. They run AFTER the asset
  // bind (#1128) because the artist can pin an asset still, and which asset a mark is only known once it is bound
  // (neither bind nor colour reads x, y or scale). The applier returns an undo that puts the cached x/y back.
  if (kineme) {
    // #1151 — palette-breath resources: the resolved palette for the wrap
    // modulus and the bind-cache color arrays the applier shifts in place
    // (its undo restores base values, so the cache stays clean).
    kineme.palette = palette;
    kineme.colorArrays = { colors, accents };
    // #2416 — palette-breath shifts slots after the deal; the shift obeys the same bindings.
    kineme.slotFor = colorTargets ? (k, slot) => targetSlot(colorTargets, assetIds[k], slot) : null;
  }
  // #1198 — the rhythm layer runs first: it IS the placement layer (a static
  // field over the placed positions), and the time drivers compose on top.
  // Each applier undoes its own cached-x/y writes; undos run in reverse of
  // application below.
  // #2931 — PHYLLO's slow drift runs before every other position pass: it is where the layout stands this frame. Under a
  // cast it holds, because the marks were dealt around the heroes' room and winding would carry them through it.
  const undoPhyllo =
    layoutParams.mode === 'phyllotaxis' && layoutParams.phylloDrift > 0 && phylloSec !== null && !castRec
      ? applyPhylloDrift(
          soa,
          {
            turn: phylloTurn(phylloSec, soa.n > 0 ? soa.index[soa.n - 1] + 1 : 0, layoutParams.phylloDrift), // by the rim's own index: marks may be missing
            curl: phylloCurl(seed, seedOffsets),
            w: canvasW,
            h: canvasH,
          },
          stillMarks,
        )
      : null;
  const undoRhythm = kineme ? applyRhythm(soa, kineme, stillMarks) : null;
  const metAt = undoFit && kineme ? fitHome(soa) : null; // after RHYTHM: that is where a mark stands, not how it sways
  const undoKineme = kineme ? applyKinemeDrivers(soa, kineme, stillMarks) : null;
  if (metAt) holdFit(soa, metAt, layoutParams.interlock); // #3023 — marks that have met sway less, or they would part again
  // #1183 tile-edge nudge — after the motion drivers, so the PRESENTED position feels the (possibly drifting)
  // tile it is over. Per frame, undone below like the drivers; nudge 0 or no ground never calls it.
  const undoNudge =
    dish && dish.groundCell && nudge > 0 ? applyGroundNudge(soa, dish.groundCell, nudge, stillMarks) : null;
  // #1183 rift — after the nudge: the presented mark shears with the tear above it. Per frame, undone below.
  // #2474 rift slice 2 — the split is decided here too, on the placed SoA: a mark crossing a band
  // boundary divides at the band when its items expand below, so it skips the centre shear (each
  // piece takes its own band's). The Riso field's dealt icons are not loose marks (the FIELD-form
  // exemption the dish responses above observe), so the split never arms for that Look.
  const riftSplits = rift && preset.id !== RISO_FIELD_LOOK_ID ? riftSplitMap(soa, rift, rift.H, stillMarks) : null;
  let shearSkip = stillMarks;
  if (riftSplits) {
    shearSkip = new Uint8Array(soa.n);
    for (let k = 0; k < soa.n; k++) shearSkip[k] = (stillMarks && stillMarks[k] === 1) || riftSplits[k] ? 1 : 0;
  }
  const undoRift = rift ? applyRiftShear(soa, rift, rift.W, rift.H, rift.strength, shearSkip) : null;
  // #2474 dishMath force — after the rift: the MATH stratum sits above the FX stratum, so a
  // declared force op (vignette's centre-pull, ruling 4) has the last strata word on a mark's
  // position, and the transport below treats the pulled position as home exactly as it treats
  // the sheared one. Still-pinned marks are exempt, as from every position pass. Per frame,
  // undone below; a chain with no force op (or no dishMath) never runs it and the SoA is
  // untouched — the tone-only seam stays byte-identical.
  const undoMathPull = dishMath
    ? applyMathPull(soa, { ops: dishMath.ops, strength: dishMath.strength, W: canvasW, H: canvasH }, stillMarks)
    : null;
  // #1574 — the transport pass runs LAST: home is the presented placement
  // (post rhythm/drivers/nudge), and the sim's offsets fold on top. The
  // gate is the parity contract: no ephemeral input, 'still', or leash 0
  // never calls the sim, so an off scene's SoA is today's, bit for bit.
  // #1575 — the pass now takes 'path' too (the pure-function anchors in
  // kineme.js), and the per-mark assignment rides the still array: a mark
  // is held home when the artist pinned its asset (stillMarks, the #1434
  // taming override) OR when its family anchors it (heavy solids —
  // familyDefaultTransport's 'still', Q1 ruled). Unnamed families follow
  // the stratum's word, so P1's FLOW scenes roam exactly as they did.
  const transportMode = layoutParams.transport;
  const travelOn =
    !!travel && (transportMode === 'flow' || transportMode === 'path') && layoutParams.transportLeash > 0;
  let travelStill = stillMarks;
  let travelDeform = null;
  if (travelOn) {
    const byId = new Map(activeAssets.map((a) => [a.id, a]));
    let anchored = null;
    for (let k = 0; k < soa.n; k++) {
      if (isFamilyAnchored(byId.get(assetIds[k]))) {
        if (!anchored) anchored = new Uint8Array(soa.n);
        anchored[k] = 1;
      }
    }
    if (anchored) {
      travelStill = new Uint8Array(soa.n);
      for (let k = 0; k < soa.n; k++) travelStill[k] = (stillMarks && stillMarks[k]) || anchored[k] ? 1 : 0;
    }
    travelDeform = travelDeformScratch(soa.n);
  }
  const undoTravel = travelOn
    ? applyTransport(
        soa,
        {
          seed,
          canvasW,
          canvasH,
          travel: {
            mode: transportMode,
            leash: layoutParams.transportLeash,
            flow: layoutParams.transportFlow,
            path: layoutParams.transportPath,
            speed: layoutParams.transportSpeed,
            radius: layoutParams.transportRadius,
            deform: travelDeform,
            store: travel.store,
            sceneId: travel.sceneId ?? layerId,
            frameMs: travel.frameMs,
            shed: travel.shed,
            ipadClass: travel.ipadClass, // #1574 Q2 — the traveler budget's device class (undefined = desktop)
          },
        },
        travelStill,
      )
    : null;

  // #1576 — P3's passes run after transport, in sibling order: parallax
  // drift (an anchor drift, like transport) then surge (the z event,
  // composing on the presented placement). Each is gated on its own
  // amount > 0 with its own ephemeral input present — the parity gate
  // above, per sibling, so either can be removed without the other
  // noticing. The artist's pin (stillMarks) tames both; the family
  // anchor does not apply — neither pass roams a mark from its stratum.
  const undoParallaxDrift =
    parallaxDrift && layoutParams.transportParallax > 0
      ? applyParallaxDrift(
          soa,
          {
            seed,
            drift: {
              amount: layoutParams.transportParallax,
              store: parallaxDrift.store,
              sceneId: parallaxDrift.sceneId ?? layerId,
              frameMs: parallaxDrift.frameMs,
              shed: parallaxDrift.shed,
            },
          },
          stillMarks,
        )
      : null;
  const undoSurge =
    surge && layoutParams.transportSurge > 0
      ? applySurge(
          soa,
          {
            seed,
            surge: {
              amount: layoutParams.transportSurge,
              store: surge.store,
              sceneId: surge.sceneId ?? layerId,
              frameMs: surge.frameMs,
              shed: surge.shed,
              trigger: surge.trigger,
            },
          },
          stillMarks,
        )
      : null;

  // #1923 Phase 2 slice A — the coupling's scale fold, the LAST SoA pass: it samples the published
  // field at the presented position (post rhythm/drivers/nudge/rift/transport/surge) and folds
  // into the stage-C scale channels like the kineme scale fold — no undo, because stage C
  // recomputes scale on every call and the fold never accumulates. FIELD form items are built
  // below from the form, never from this SoA, so the poem is structurally out of the culture's
  // reach; the artist's still pins are skipped inside the applier, as every driver skips them.
  if (cultureScale) applyCultureScale(soa, cultureScale, stillMarks);
  // #2152 slice 1 — the LIFE consumer rides the same ctx (cultureScale.life, the LIFE dial already shed-folded) and runs right
  // after: marks over decaying cells fade, over dead cells vanish. Inert unless the LIFE dial is up.
  if (cultureScale && cultureScale.life > 0) applyCultureLife(soa, cultureScale, stillMarks);
  // One force seam, order 2 — the fluid moves what the culture left: marks in dense field lean toward the nearest magnet.
  // A position pass, so it is undone below with the others (first undone: applied last).
  const undoFluidDrift = fluidDrift ? applyFluidDrift(soa, fluidDrift, stillMarks) : null;

  // Items: rebuilt fresh on any geometry/bind miss, or when overlap is off
  // (below sorts the array, see the pool guard for why that must stay
  // unpooled). On a full hit with overlap on, x/y/index/t/zTier/assetId/
  // color/accent/key are all still valid from the geo+bind cache — only
  // scale/rotation/alpha (stage C) and ARRANGE's marks can have moved — so the pooled objects
  // from last call are mutated in place instead of reallocated. That does
  // alias last frame's returned items (the old caution below no longer
  // fully holds for this path), but nothing downstream holds a reference
  // across frames — useCanvasItems' useMemo hands out a fresh result each
  // call and Layer only ever reads the latest one.
  const poolHit =
    cache && geoHit && bindHit && layoutParams.overlap && cache.itemPool && cache.itemPool.length === soa.n;

  let mapped;
  if (poolHit) {
    mapped = cache.itemPool;
    for (let k = 0; k < soa.n; k++) {
      const item = mapped[k];
      item.x = soa.x[k];
      item.y = soa.y[k];
      item.assetId = assetIds[k]; // ARRANGE may have changed it since the last call
      item.key = keys[k];
      item.scale = soa.scale[k];
      item.scaleY = soa.scaleY[k]; // #1202 — equals scale when X/Y linked
      item.rotation = soa.rotation[k];
      item.alpha = soa.alpha[k];
      // #1183 weather: thin by this call's fade — multiplied into the alpha just assigned from
      // stage C, never accumulated across pooled frames (the fieldMap no-accumulation rule).
      if (airFade) item.alpha *= weatherAlphaScale(airFade[k]);
      if (grainFade) item.alpha *= weatherAlphaScale(grainFade[k]); // #2474: the settle thins too, composed
      // #1575 — travel stretch: the deform triple is this call's, never
      // accumulated (the same rule). Placement items carry no deform of
      // their own, so the fields are travel-owned here: set when the
      // mark stretched, cleared when it did not.
      if (travelDeform) {
        if (travelDeform.amt[k] > 0) {
          item.deformAmt = travelDeform.amt[k];
          item.deformAxisX = travelDeform.ax[k];
          item.deformAxisY = travelDeform.ay[k];
        } else if (item.deformAmt) {
          item.deformAmt = 0;
          item.deformAxisX = 0;
          item.deformAxisY = 0;
        }
      }
    }
  } else {
    mapped = new Array(soa.n);
    for (let k = 0; k < soa.n; k++) {
      mapped[k] = {
        x: soa.x[k],
        y: soa.y[k],
        scale: soa.scale[k],
        scaleY: soa.scaleY[k], // #1202
        rotation: soa.rotation[k],
        // #1183 weather: mist thins; #2474: the grain settle thins by the same verb, composed.
        alpha:
          soa.alpha[k] *
          (airFade ? weatherAlphaScale(airFade[k]) : 1) *
          (grainFade ? weatherAlphaScale(grainFade[k]) : 1),
        index: soa.index[k],
        t: soa.t[k],
        zTier: soa.zTier[k],
        assetId: assetIds[k],
        color: colors[k],
        accent: accents[k],
        key: keys[k],
      };
      // #1575 — travel stretch along velocity, where the deform channel
      // can express it: present only while the mark is actually
      // stretched (the deform elision discipline — a resting mark's
      // item is field-for-field the pre-P2 item). A fresh placement
      // item never carries its own deform, so nothing is overwritten;
      // the guard stands for any future producer that does.
      if (travelDeform && travelDeform.amt[k] > 0 && !(mapped[k].deformAmt > 0)) {
        mapped[k].deformAmt = travelDeform.amt[k];
        mapped[k].deformAxisX = travelDeform.ax[k];
        mapped[k].deformAxisY = travelDeform.ay[k];
      }
    }
  }

  // #1199 — field→channel MAP (MATH stratum): sample the field at each
  // mark's position and remap the selected visual channel. Runs on the
  // built items, before the overlap sort, so the small-first order sees
  // final scales. The hard gate inside applyFieldMap makes the all-off
  // config a strict no-op (no field built, no math). On the pool path the
  // colors are refreshed from the bind arrays first: the saturation
  // channel must always start from the placed color, never last frame's
  // remapped one (the same no-accumulation rule palette-breath's undo
  // enforces on the bind cache).
  if (poolHit) {
    for (let k = 0; k < soa.n; k++) {
      const item = mapped[k];
      item.color = colors[k];
      item.accent = accents[k];
    }
  }
  applyFieldMap(
    mapped,
    sanitizeFieldMap({
      field: layoutParams.fieldMapField,
      channel: layoutParams.fieldMapChannel,
      amount: layoutParams.fieldMapAmount,
      curve: layoutParams.fieldMapCurve,
    }),
    { seed, canvasW, canvasH },
  );

  // #2474 rift slice 2 — remember which built items the split claims, keyed by the item itself:
  // `mapped` is still slot-aligned here, and the overlap sort below reorders the array, never the
  // objects, so the claim survives it. The expansion itself runs after the pool stash (the pool
  // keeps its slot-indexed list exactly) and before the mirror (a torn mark's reflection is torn
  // the same way). Form stamps and cast heroes join after this point and are never claimed.
  let riftSplitByItem = null;
  if (riftSplits) {
    riftSplitByItem = new Map();
    for (let k = 0; k < soa.n; k++) if (riftSplits[k]) riftSplitByItem.set(mapped[k], riftSplits[k]);
  }

  // #2008 (option 1, Matt 2026-11-09) — the Riso field Look: when the
  // layer's resolved Look IS the Riso field Look, the layer's content is
  // the dealt riso icon field — the pool marks built above are replaced
  // wholesale, at the same seam the FIELD form joins below, so mirror,
  // materials and the tail treat the icons as ordinary citizens of the
  // layer (and an armed FIELD form still appends after them). The deal is
  // a pure function of recorded inputs: the layer seed deals the
  // arrangement, the recipe's count is the field count, the canvas is the
  // stage's. The icons' asset ids address the catalogue through the CANON
  // seed — the only seed the catalogue was baked for; the dealer's own
  // assetId is consumable only at that seed, so the wiring re-addresses
  // each dealt iconIndex through it. Colours come from this layer's
  // palette/strategy and the ink sits at the top of its alpha range,
  // exactly like the FIELD form's stamps below. The breathing is the
  // Davis channel: the resolver's recorded-time inputs (frame delta +
  // beat drive) advance the breath state it owns; with no risoBreath
  // input the field stands at its anchored rest, byte-identical.
  let risoFieldActive = false;
  if (preset.id === RISO_FIELD_LOOK_ID) {
    risoFieldActive = true;
    const field = dealRisoField({ seed, count: countInt, w: canvasW, h: canvasH });
    if (risoBreath && risoBreath.state) stepBreath(risoBreath.state, risoBreath.dtSec, risoBreath.driver);
    const positions = breatheFieldAt(field, risoBreath?.state ?? createBreathState());
    const sc = layoutParams.scale;
    const authoredScale = (Array.isArray(sc) ? sc : sc?.x) ?? [0.4, 1.6];
    const scaleMid = (authoredScale[0] + authoredScale[1]) / 2;
    const fieldAlpha = Array.isArray(alpha) ? alpha[1] : alpha;
    mapped = field.placements.map((p, j) => {
      const { color, accent } = assignColor({ seed, index: j, t: 0.5, seedOffsets }, palette, strategy);
      const scale = p.scale * scaleMid;
      return {
        x: positions[j].x,
        y: positions[j].y,
        scale,
        scaleY: scale,
        rotation: p.rotation,
        alpha: fieldAlpha,
        index: j,
        t: 0.5,
        zTier: 0,
        assetId: risoIconId(RISO_CANON_SEED, p.iconIndex),
        color,
        accent,
        key: p.key,
      };
    });
  }

  // #1904 — FIELD: an armed poet's form reaches the dish. The form was
  // placed at pick time (poets/placement.js) and rides the layer's recipe
  // data (layoutParams.fieldForm); here it is only drawn — stamps become
  // items at exactly the placed positions, coloured by this layer's own
  // colour strategy, at the top of the layer's alpha range (a held form is
  // present, not a ghost) — the one exception being the S5 whisper register
  // (#1906), which quiets that alpha on the performer's say-so. They join the item list before the overlap sort
  // and the material flag loop, so mirror / glass / materials treat them
  // as ordinary marks of the layer. The dish lean/snap/weather above reads
  // the SoA and does not move them: a held form is not loose marks.
  // No form — the default, and every pre-FIELD document — sanitize returns
  // null and the item list is byte-identical to the pre-FIELD pipeline.
  //
  // #1932 (Matt's clarification, 2026-11-03): this block is RESTORED. #1928
  // lifted the poem off the dish onto a clean type plate composited over
  // the finished frame (poets/typePlate.mjs, now retired); played live,
  // the plate made the poem a headline and the marks its background —
  // "KC1 looks like a background maker". The poem is stage material again:
  // citizens of the layer, in the same world as the assets, taking the
  // layer's mirror, materials and finish like any mark. What #1928 got
  // right STANDS and is not restored away: placement's measured metrics
  // (the spacing floor — glyph ink never overlaps, within a word or across
  // lines, at every density and aspect) live in poets/placement.js and
  // are asserted in poets/placement.selfcheck.mjs.
  // #2018 — the plate's room, measured in the FIELD block below and
  // applied at the end of the build (after mirroring, in final
  // coordinates): { zone, keys } or null when no plate stands.
  // #2006 slice 4 — the poem's borrowed room rides the same seam: a
  // non-plate form carrying the ladder's `review.quietZone` measures
  // { zone, keys } the same way, and the tail quiets its zone with the
  // plate's level — but the poem is a citizen, not a plate: its items
  // do NOT move last in the layer (the #2018 partition is the plate's
  // citizenship amendment, plates only). The two rooms can never stand
  // in one build — the door refuses plate + review whole — but the
  // tail's pass is written for both, with one suppression per mark.
  let plateRoom = null;
  let quietRoom = null;
  const fieldForm = sanitizeFieldForm(layoutParams.fieldForm);
  if (fieldForm) {
    const fullAlpha = Array.isArray(alpha) ? alpha[1] : alpha;
    // #1906 (FIELD S5) — the whisper register: the SAME placed field drawn
    // quiet, at WHISPER_ALPHA of its full-voice alpha. A presentation
    // register, not a second system — stamps, positions, scales and colours
    // below are exactly the full-voice ones; only this alpha moves. No
    // register on the form: fieldAlpha is fullAlpha itself, byte-identical
    // to the pre-S5 pipeline.
    const fieldAlpha = fieldForm.register === 'whisper' ? fullAlpha * WHISPER_ALPHA : fullAlpha;
    // #2003 — RAY GUN: when the form carries a treatment record, the
    // drawn list is the blast recomputed from the plain form (the stored
    // stamps never move — cycling back to plain is the record's absence).
    // The transform is pure geometry: positions, scales and rotations
    // below read the treated stamps; colours, alpha and the register are
    // exactly the plain form's, so WHISPER and RAY GUN compose. No record:
    // drawnForm IS fieldForm, byte-identical to the pre-#2003 pipeline.
    const treatedForm = fieldForm.raygun ? rayGunForm(fieldForm, fieldForm.raygun) : fieldForm;
    // #2006 slice 3 — the review transform: when the form carries the
    // ladder's repair record, the drawn list is the plain form scaled
    // about its ink centre and shifted, recomputed here on every build
    // (poets/fieldForm.reviewAdjustedForm — the stored stamps never
    // move, so removing the record restores the landing exactly, and
    // the review's measures, which read this built list, judge the
    // same ink the room sees). The two records never compose — the
    // door refuses review + raygun whole — so treatedForm IS the plain
    // form whenever a review record stands; WHISPER composes (it moves
    // only the alpha above). No record: drawnForm is treatedForm,
    // byte-identical to the pre-slice-3 pipeline.
    const drawnForm = fieldForm.review ? reviewAdjustedForm(treatedForm) : treatedForm;
    // #2018 (audit lever 2) — the plate's ink: while a plate stands, its
    // stamps deal in the palette swatch MOST distant from the colours
    // this layer's marks actually wear (the dealt colours on `mapped`,
    // field map already applied). The distance is collective, in the
    // palette's own RGB space: a swatch's score is its squared distance
    // to the marks' colours summed over every mark, so a colour the
    // room wears often pulls its score down in proportion to how much
    // of the room wears it (a bare maximin over the worn set collapses
    // to zero the moment the layer wears the whole palette). The
    // highest score wins; ties keep the earliest swatch. The accent
    // follows the colour by the kernel's standing ACCENT_OFFSET
    // derivation from the slot. The pick is a pure function of the
    // dealt state — it spends no draws and replay reproduces it
    // bit-for-bit. With no swatches, or no marks to contrast against,
    // the plate falls back to the per-stamp assignment every other form
    // uses.
    let plateInk = null;
    if (fieldForm.plate) {
      const swatches = palette?.swatches;
      if (Array.isArray(swatches) && swatches.length > 0 && mapped.length > 0) {
        const markRgb = mapped.map((it) => hexToRgb255(it.color));
        let bestSlot = -1;
        let bestScore = -1;
        for (let si = 0; si < swatches.length; si++) {
          const [r, g, b] = hexToRgb255(swatches[si]);
          let total = 0;
          for (const [mr, mg, mb] of markRgb) {
            total += (r - mr) * (r - mr) + (g - mg) * (g - mg) + (b - mb) * (b - mb);
          }
          if (total > bestScore) {
            bestScore = total;
            bestSlot = si;
          }
        }
        if (bestSlot >= 0) {
          plateInk = {
            color: swatches[bestSlot],
            accent: swatches[(bestSlot + ACCENT_OFFSET) % swatches.length],
          };
        }
      }
    }
    const fieldItems = new Array(drawnForm.stamps.length);
    for (let j = 0; j < drawnForm.stamps.length; j++) {
      const s = drawnForm.stamps[j];
      const assigned = plateInk ?? assignColor({ seed, index: soa.n + j, t: 0.5, seedOffsets }, palette, strategy);
      const { accent } = assigned;
      // Persona Kernel P5 (#2385) — HYBRID's spectrum: a stamp the record's `spectrum` axis gave a `spec` runs between
      // two of the palette's own swatches along its word. Inside the palette only (never a colour it does not hold);
      // a plate keeps its ink; no spec, no swatches: the colour is exactly what it was.
      const color =
        s.spec && !fieldForm.plate && Array.isArray(palette?.swatches) && palette.swatches.length > 1
          ? spectrumColor(palette.swatches, s.spec)
          : assigned.color;
      fieldItems[j] = {
        x: (s.x / fieldForm.aspect) * canvasW,
        y: s.y * canvasH,
        scale: s.em * FIELD_EM_SCALE,
        scaleY: s.em * FIELD_EM_SCALE,
        rotation: s.rotation,
        // HYBRID's planes (#2385): a stamp in a deeper plane carries `alpha`, a share of the form's own alpha.
        alpha: s.alpha === undefined ? fieldAlpha : fieldAlpha * s.alpha,
        index: soa.n + j,
        t: 0.5,
        zTier: 0,
        assetId: s.assetId,
        color,
        accent,
        key: `field-${fieldForm.poetId}-${fieldForm.pieceId}-${j}`,
        // #2010 P3 — a treated glyph's distortion record rides its item to the seam (gl/itemDistort.mjs): the quad
        // itself leans, drips or tears. Only the ray gun's draw stamps one; a plain form's items are unchanged.
        ...(s.distort ? { distort: s.distort } : {}),
        // #2010 P4 — the armed meeting with the dish's culture, read off the record (key present only when armed,
        // so an unarmed poem's items — and every hash over them — are exactly as before).
        ...(fieldForm.raygun?.life ? { life: fieldForm.raygun.life } : {}),
      };
    }
    // #2005 — the plate's room, measured: the zone is the drawn stamps'
    // own ink bounding box — stamp centres and ink widths in canvas
    // pixels, exactly as the field items above are positioned — breathed
    // out by PLATE_ZONE_PAD_EM of the form's largest em (fieldRoomZonePx,
    // the one formula). The suppression itself is applied at the end of
    // the build, on the final list (see the #2018 block at the tail of
    // this function): by footprint, after mirroring, with the plate's
    // items moved last in the layer. What is remembered here is the zone
    // and the plate items' keys (mirror copies carry their source's key
    // plus a suffix). Restoration is still the rebuild's: the next build
    // re-derives every item's alpha from the SoA (stage C), so when the
    // plate leaves the stage returns exactly — the multiply never
    // compounds, the glass multiply's discipline.
    // #2006 slice 4 — the quieted poem's room is measured identically,
    // off the same drawn stamps (the review transform already applied:
    // the zone is the poem's ink footprint at its final placement), and
    // remembered the same way; only the tail's citizenship differs.
    if (fieldForm.plate) {
      plateRoom = {
        zone: fieldRoomZonePx(drawnForm.stamps, fieldForm.aspect, canvasW, canvasH),
        keys: new Set(fieldItems.map((it) => it.key)),
      };
    } else if (fieldForm.review?.quietZone === true) {
      quietRoom = {
        zone: fieldRoomZonePx(drawnForm.stamps, fieldForm.aspect, canvasW, canvasH),
        keys: new Set(fieldItems.map((it) => it.key)),
      };
    }
    // One force seam slice 3 (Matt, 2026-11-16) — the ferrofluid leans the poem by WHOLE WORDS, each capped at
    // POEM_LEAN_EM of its em so ink never closes (engine/dishFluidDrift.mjs). After the rooms are measured (a plate or
    // quiet zone is padded wider than the cap). The items are fresh this build, so no undo. null field — every caller
    // but the live resolver with a fluid, a magnet and the seam marker — never runs it.
    if (fluidDrift) applyPoemLean(fieldItems, drawnForm.stamps, fluidDrift, (j) => drawnForm.stamps[j].em * canvasH);
    // On a pool hit `mapped` IS cache.itemPool — never append to it. The
    // copy costs one array of references, only while a form is armed.
    mapped = [...mapped, ...fieldItems];
  }

  // Casting C3 — the heroes join after the marks (and after an armed form's stamps). `pooled` is the list the item
  // pool may keep: the hero items are never pooled, so the pool stays indexed by SoA slot.
  const pooled = mapped;
  const heroItems = castRec
    ? castHeroItems(castRec, activeAssets, { seed, seedOffsets, palette, strategy, colorTargets, alpha, fieldAt })
    : null;
  if (heroItems && heroItems.length) mapped = [...mapped, ...heroItems];

  // WEAVE DO1 — under the bands the sort waits for the final pass (MARKS only, D4); the pool is not stashed either,
  // exactly as when the sort runs here, so the pool's life is the same under both laws.
  const bands = drawLaw === 1;
  if (!layoutParams.overlap && bands) {
    // sorted in the band pass below
  } else if (!layoutParams.overlap) {
    // `mapped` is already a fresh array we own — no defensive copy needed.
    // Never stash a sorted array into cache.itemPool: the pool is indexed by
    // soa slot (item[k] <-> soa.x[k]/scale[k]/...), and sorting breaks that
    // correspondence — a later pool-hit would mutate the wrong item's
    // scale/rotation/alpha. That aliasing bug was caught in review; the
    // overlap-only guard above is what prevents it.
    mapped.sort((a, b) => a.scale - b.scale);
  } else if (cache && !risoFieldActive) {
    // #2008 — a riso field list is never the SoA's pool: its items are not
    // indexed by SoA slot, so a later pool-hit would mutate the wrong
    // items (the aliasing law the FIELD form's sort guard states above).
    cache.itemPool = pooled;
  }

  // #2474 rift slice 2 — the split expands here: after the pool stash (the pool stays
  // slot-indexed; the expansion is a fresh array of fresh piece objects), before the mirror.
  if (riftSplitByItem) mapped = expandRiftSplits(mapped, riftSplitByItem, rift, rift.W, rift.H, rift.strength);

  // #1202 — 4-state reflection via the shared helper (off/x/y/xy).
  // Casting C3 (rule 6) — heroes never copy: only the ordinary items reflect. The originals keep their order (the
  // overlap sort's), and the copies append exactly as mirrorItems would append them for the ordinary list alone.
  if (caps.allowMirror && bands) {
    // WEAVE DO1 (W3, D1) — each copy right after its original; heroes never copy.
    const isHero = (it) => it.castSlot !== undefined;
    const ordinary = mapped.filter((it) => !isHero(it));
    mapped = interleaveMirror(mapped, mirrorItems(ordinary, mirrorState, canvasW, canvasH), isHero);
  } else if (caps.allowMirror) {
    if (heroItems && heroItems.length) {
      const ordinary = mapped.filter((it) => it.castSlot === undefined);
      mapped = [...mapped, ...mirrorItems(ordinary, mirrorState, canvasW, canvasH).slice(ordinary.length)];
    } else {
      mapped = mirrorItems(mapped, mirrorState, canvasW, canvasH);
    }
  }

  // #1129 PR1 — translucent sort. Flag glass-type instances from the voice
  // param, then order the glass set back-to-front by z-tier so overlapping
  // alpha layers composite in depth order under the premultiplied single
  // pass (gl.ONE, gl.ONE_MINUS_SRC_ALPHA). sortGlassInstances returns a new
  // array and moves glass items only relative to each other: non-glass
  // order (the RULES small-first sort above, #565's z-fight fix) is
  // untouched, and the pool keeps soa-slot order because the sorted array is
  // never stashed in cache.itemPool (same guard as the overlap sort above).
  //
  // #1547 (Materials M1) — `material: 'glass'` is the second switch into
  // this same machinery, and the one that gives the body its alpha:
  // a glass material attenuates every instance it places
  // (glassBody's alpha — the GLASS_BODY_ALPHA constant, a live param
  // since #1585), here at placement time so the census,
  // the stills and the live contract all see the one body. The alpha is
  // keyed to the material only — the bool path's translucency is the
  // voice's own alpha range and stays exactly as shipped. Item alpha is
  // re-derived from the SoA on every build (stage C, above), so the
  // multiply never compounds across pooled frames.
  const materialGlass = isGlassMaterial(layoutParams.material);
  const glassOn = !!layoutParams.glass || materialGlass;
  // #1585 (Materials M4) — the bodies' tunables, resolved once per
  // build from this stratum's params (each leaf's resolver falls back
  // to the shipped constant, so an unmoved knob is the constant).
  // Glass spends its param here (the alpha multiply below); the three
  // ramp/screen bodies carry theirs on the items as `matParams`,
  // stamped in the flag loop — present only when a knob actually
  // moved, so default placements gain no field (the deform/flag
  // elision discipline the scene contract's hash parity rests on).
  const glassAlpha = glassAlphaFrom(layoutParams);
  const plateGeo = plateGeoFrom(layoutParams);
  const washPrm = washParamsFrom(layoutParams);
  const stippleScale = stippleDotScaleFrom(layoutParams);
  // #1548 (Materials M2) — `material: 'plate'` is the second material
  // switch: it flags every instance it places, and the flag is all
  // placement does. The plate body is a radial ramp INSIDE each glyph
  // (plateBody.mjs — accent heart → ink rim, from the retired SVG
  // def), so it cannot be a placement field: it is applied where the
  // glyph is painted — the quad shader's live-tint branch via the
  // scene contract, and the composed stills via an SVG gradient def.
  // Plate is the DEFAULT material, so this flags most instances; the
  // flag costs one boolean at build time and nothing per frame.
  const materialPlate = isPlateMaterial(layoutParams.material);
  // #1549 (Materials M3) — `material: 'wash'` and `material: 'stipple'`
  // are the last two switches of the restoration: each flags every
  // instance it places, and the flag is all placement does. The wash
  // body is a vertical accent→ink ramp inside each glyph (washBody
  // .mjs) and the stipple body a dot-field screen (stippleBody.mjs);
  // both paint where the glyph is painted — the quad shader's
  // live-tint branch via the scene contract, and the composed stills
  // via SVG defs — exactly as plate does. The three material values
  // are mutually exclusive by construction (one `material` param),
  // and the renderer carries them in the one tail slot as a body
  // code (packInstanceData: 1 plate, 2 wash, 3 stipple).
  const materialWash = isWashMaterial(layoutParams.material);
  const materialStipple = isStippleMaterial(layoutParams.material);
  for (const it of mapped) {
    const chromeOn = isChromeTarget(chromeTargets, it);
    if (chromeOn) it.chrome = true;
    else delete it.chrome; // omit key when false so frameHash() and legacy replays stay byte-identical
    it.glass = glassOn;
    if (materialGlass) it.alpha *= glassAlpha;
    // Assigned unconditionally like `glass` above: pooled items are
    // reused across builds, so a stale true must never survive a
    // material change. Glass wins where both could claim the item:
    // the layout glass toggle (#1129) forces the glass body, so a
    // glass-flagged instance never takes the plate ramp — glass
    // renders stay exactly as M1 left them, on every surface.
    // #2768 (Loot CH2): chrome composes orthogonally with glass, while
    // mutually exclusive ink ramps (plate/wash/stipple) yield to chrome.
    it.plate = materialPlate && !glassOn && !chromeOn;
    // #1549: same unconditional assignment, same glass/chrome precedence —
    // a glass- or chrome-flagged instance takes no wash/stipple body either.
    it.wash = materialWash && !glassOn && !chromeOn;
    it.stipple = materialStipple && !glassOn && !chromeOn;
    // #1585: the M4 param vector for the body this item carries —
    // a 4-slot array in the body's own reading (plate: cx, cy,
    // radius; wash: strength, spread; stipple: dot scale; the rest
    // zero). Cleared unconditionally first (pooled items), then set
    // only when the stratum's knobs moved off the shipped defaults,
    // so a default build's items are field-for-field the pre-M4 items.
    it.matParams = undefined;
    if (
      it.plate &&
      (plateGeo.cx !== PLATE_GEO_DEFAULTS.cx ||
        plateGeo.cy !== PLATE_GEO_DEFAULTS.cy ||
        plateGeo.radius !== PLATE_GEO_DEFAULTS.radius)
    ) {
      it.matParams = [plateGeo.cx, plateGeo.cy, plateGeo.radius, 0];
    } else if (
      it.wash &&
      (washPrm.strength !== WASH_PARAM_DEFAULTS.strength || washPrm.spread !== WASH_PARAM_DEFAULTS.spread)
    ) {
      it.matParams = [washPrm.strength, washPrm.spread, 0, 0];
    } else if (it.stipple && stippleScale !== STIPPLE_DOT_SCALE) {
      it.matParams = [stippleScale, 0, 0, 0];
    }
  }
  if (glassOn && !bands) mapped = sortGlassInstances(mapped); // WEAVE DO1: under the bands, MARKS only (D5)

  // #2018 — the plate's room, applied (audit levers 1 + 3): on the final
  // list, after the overlap sort, mirroring and the glass sort, so the
  // coordinates tested are the coordinates drawn. Zones: the plate's own
  // (measured in the FIELD block) plus its reflections under the layer's
  // mirror state — a mirrored plate's room is this zone reflected, and
  // every mark is tested against every zone it can stand in. A mark is
  // suppressed when its ink FOOTPRINT enters a zone: its box is centre ±
  // 50 × scale (the scene contract's central cell box — the full quad is
  // ±100 units, the ink lives in the middle hundred), rotation aside,
  // exactly the geometry the presence audit measured with. Suppression
  // lands once per mark, however many zones its ink crosses. The plate's
  // own items are recognised by key — originals by the set the FIELD
  // block remembered, mirror copies by their source key under the copy's
  // suffix — and are never suppressed. Finally the partition: the
  // plate's items move after every mark of the layer, each side keeping
  // its built order (lever 3 — within its layer the plate draws last;
  // layers above still composite over it, and the FX/finish chain still
  // acts on it like any citizen). A fresh array is built, so a pooled
  // list is never reordered in place.
  // #2006 slice 4 — the same pass carries the quieted poem's borrowed
  // room: its zones join the zone list, its items join the never-
  // suppressed set, and a mark claimed by ANY room is suppressed
  // exactly once (the at-most-one-room law, now across rooms as well
  // as across a room's own reflections). The partition below stays the
  // plate's alone — a quieted poem's items keep their built order.
  if (plateRoom || quietRoom) {
    const rooms = [plateRoom, quietRoom].filter(Boolean);
    const zones = [];
    const roomKeys = new Set();
    for (const room of rooms) {
      const [zx0, zy0, zx1, zy1] = room.zone;
      zones.push(room.zone);
      if (caps.allowMirror && mirrorState !== 'off') {
        if (mirrorState === 'x' || mirrorState === 'xy') zones.push([canvasW - zx1, zy0, canvasW - zx0, zy1]);
        if (mirrorState === 'y' || mirrorState === 'xy') zones.push([zx0, canvasH - zy1, zx1, canvasH - zy0]);
        if (mirrorState === 'xy') zones.push([canvasW - zx1, canvasH - zy1, canvasW - zx0, canvasH - zy0]);
      }
      for (const k of room.keys) roomKeys.add(k);
    }
    const isRoomItem = (item) => {
      const k = item.key;
      if (typeof k !== 'string') return false;
      if (roomKeys.has(k)) return true;
      const m = /-m[xy]{1,2}$/.exec(k);
      return !!m && roomKeys.has(k.slice(0, m.index));
    };
    for (const item of mapped) {
      if (isRoomItem(item)) continue;
      const hx = 50 * item.scale;
      const hy = 50 * (item.scaleY ?? item.scale);
      for (const z of zones) {
        if (item.x + hx >= z[0] && item.x - hx <= z[2] && item.y + hy >= z[1] && item.y - hy <= z[3]) {
          item.alpha *= PLATE_ROOM_ALPHA;
          break;
        }
      }
    }
    if (plateRoom) {
      const isPlateItem = (item) => {
        const k = item.key;
        if (typeof k !== 'string') return false;
        if (plateRoom.keys.has(k)) return true;
        const m = /-m[xy]{1,2}$/.exec(k);
        return !!m && plateRoom.keys.has(k.slice(0, m.index));
      };
      const marks = [];
      const plateItems = [];
      for (const item of mapped) (isPlateItem(item) ? plateItems : marks).push(item);
      mapped = [...marks, ...plateItems];
    }
  }

  // WEAVE DO1 (#2895) — the band pass, on the final list (after the rooms, so a plate's alpha is settled): FLOOR →
  // MARKS → TYPE → HEROES → LEAD, each band in its built order; MARKS alone takes the small-first sort (OVERLAP off,
  // keyed on the placed — designed — scale; lifecycle scales are applied downstream) and the glass sort. Both sorts are
  // stable, so a mirror copy (same scale, same tier) stays right after its original.
  if (bands) {
    const leadSlot = castRec ? castRec.lead : null;
    const poemLeads = !!leadSlot && castRec.heroes.some((h) => h.slot === leadSlot && h.kind === 'type');
    const plateKeys = plateRoom ? plateRoom.keys : null;
    const isPlate = plateKeys
      ? (item) => {
          const k = item.key;
          if (typeof k !== 'string') return false;
          if (plateKeys.has(k)) return true;
          const m = /-m[xy]{1,2}$/.exec(k);
          return !!m && plateKeys.has(k.slice(0, m.index));
        }
      : null;
    const b = splitBands(mapped, { poemLeads, isPlate });
    let marks = b.marks;
    if (!layoutParams.overlap) marks = marks.slice().sort((x, y) => x.scale - y.scale);
    if (glassOn) marks = sortGlassInstances(marks);
    mapped = [...b.floor, ...marks, ...b.type, ...b.heroes, ...b.lead];
  }

  if (undoFluidDrift) undoFluidDrift(); // one force seam — reverse of application (applied last)
  if (undoSurge) undoSurge(); // #1576 — reverse of application
  if (undoParallaxDrift) undoParallaxDrift(); // #1576 — reverse of application
  if (undoTravel) undoTravel(); // #1574 — reverse of application
  if (undoMathPull) undoMathPull(); // #2474 dishMath force — reverse of application
  if (undoRift) undoRift(); // #1183 rift — reverse of application
  if (undoNudge) undoNudge(); // #1183 — reverse of application
  if (undoKineme) undoKineme();
  if (undoRhythm) undoRhythm(); // #1198 — reverse of application
  if (undoPhyllo) undoPhyllo(); // #2931 — applied first, undone last
  if (living) living.undo();
  if (totem) totem.undo(); // #3022 — before even that
  if (undoFit) undoFit(); // #3023 — the very first
  return { preset, items: mapped, safeCount };
}

/**
 * Casting C3 — the ordinary pool while a cast stands: every asset whose role is 'mark'. Kept on the caller's cache by
 * the pool's identity, so a still pool keeps one array (the bind cache compares the pool by identity).
 */
function markPoolOf(activeAssets, cache) {
  if (cache && cache.castPoolSrc === activeAssets) return cache.castPool;
  const pool = activeAssets.filter((a) => heroRoleOf(a) === 'mark');
  if (cache) {
    cache.castPoolSrc = activeAssets;
    cache.castPool = pool;
  }
  return pool;
}

/**
 * Casting C3 — the cast's heroes as items: one per hero whose asset is in the layer's pool, at the spot and scale the
 * casting step gave it, upright (CAST_HERO_ROTATION), at the top of the layer's alpha range (a hero is present, like
 * an armed form). Key `h<n>-<assetId>` — never `p…`, so the morph pairing of ordinary marks is untouched. The type
 * hero is not drawn here: an armed poem is drawn by its own FIELD block (C5 makes it a hero item); its zone still
 * keeps the marks out. `castSlot` marks a hero for the mirror (heroes never copy) and C4's no-double-scale rule;
 * `castLead` rides the lead only.
 */
function castHeroItems(castRec, activeAssets, { seed, seedOffsets, palette, strategy, alpha, colorTargets, fieldAt }) {
  const inPool = new Set(activeAssets.map((a) => a.id));
  const heroAlpha = Array.isArray(alpha) ? alpha[1] : alpha;
  const items = [];
  for (const h of castRec.heroes) {
    if (h.kind === 'type' || !inPool.has(h.assetId)) continue;
    const slotN = Number(h.slot.slice(1));
    const index = CAST_HERO_INDEX_BASE + slotN;
    const dealt = assignColor({ seed, index, t: 0.5, seedOffsets, field: fieldAt(h.x, h.y) }, palette, strategy);
    const { color, accent } = colorTargets ? targetColor(colorTargets, h.assetId, palette.swatches, dealt) : dealt;
    items.push({
      x: h.x,
      y: h.y,
      scale: h.scale,
      scaleY: h.scale,
      rotation: CAST_HERO_ROTATION,
      alpha: heroAlpha,
      index,
      t: 0.5,
      zTier: 0,
      assetId: h.assetId,
      color,
      accent,
      key: `${h.slot}-${h.assetId}`,
      castSlot: h.slot,
      ...(castRec.lead === h.slot ? { castLead: true } : null),
    });
  }
  return items;
}

// Re-export for tests that still use sequential streams
export { mkRng };
