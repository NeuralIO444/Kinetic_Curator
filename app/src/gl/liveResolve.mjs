/** liveResolve — FEED delay-1 + FIELD same-frame */
import { castForLayer, castEaseStep, castEaseRestamp } from '../engine/castLive.js'; // Casting C4 (#2599) — the cast the layer deals around
import { REBUILD_SOURCE } from '../engine/rebuildSource.js'; // Rebuild B4 (#2633) — the committed rebuild records, as live pieces
import { rebuildSignalAt, rebuildGaitFor } from '../engine/rebuildPieces.js'; // Rebuild B4 — the field signal at a mark; the default break-up gait
import {
  buildPlacements,
  clampCount,
  mirrorItems,
  PLATE_ROOM_ALPHA,
  fieldRoomZonePx,
} from '../engine/buildPlacements.js';
import { createBreathState, RISO_FIELD_LOOK_ID } from '../engine/risoField.mjs'; // #2008 — the Riso field Look's breath state
import { applyHandPress, HAND_SCENT_AMOUNT } from '../engine/handTrack.mjs'; // #2153 — the performer's hand: the marks press + the scent amount
import { getPreset } from '../data/presets.js'; // #2008 — the layer's resolved Look gates its breath channel
import {
  createDriverClock,
  driverTimeSec,
  patternAmounts,
  rhythmTypeForPattern,
  createTravelStore,
  pruneTravelStore,
  snapshotTravelStore,
  restoreTravelStore,
  checkTravelStoreSnapshot,
  boilStep as boilStepAt,
} from '../engine/kineme.js'; // #1128: the living-motion floor; #1574: the travel store
import { sanitizeWorld } from '../data/world.js'; // #2104 step 4: the standing world, read through its door
import { chapterStyleResponse, blendResponseAmounts } from '../data/canon/response.js'; // #2104 Q1: the standing chapter's style response, blended into the floor's amounts
import {
  createSurgeStore,
  pruneSurgeStore,
  snapshotSurgeStore,
  restoreSurgeStore,
  checkSurgeStoreSnapshot,
} from '../engine/surge.js'; // #1576: the surge envelope store
import {
  createParallaxStore,
  pruneParallaxStore,
  snapshotParallaxStore,
  restoreParallaxStore,
  checkParallaxStoreSnapshot,
} from '../engine/parallaxDrift.js'; // #1576: the parallax drift store
import { ParticleSystem } from '../engine/particles.js';
import { packContactBodies } from './dishContactsGpu.mjs'; // K3 contacts producer: the end-of-step body table
import { createGpuSwarmHost, gpuSwarmWanted } from './gpuSwarmHost.mjs'; // K3 wiring: the GPU swarm in SHADOW (JS stays authoritative); OFF unless asked for
import { isLiveSwarmMode, isOrganismMode, DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { resolvePalette } from '../data/palettes.js';
import { getQualityCaps, particleCapsFor } from '../data/quality.js';
import { shapeMixWeights, liveShapeLevels } from '../data/voices.js';
import { getAssetCost } from '../assets/cost.js';
import { isFxLayer } from '../fx/fxFilters.js';
import { seasonFx, seasonItems, seasonParticles } from '../engine/seasonStage.mjs'; // teamLab TL7.2 (#2750)
import { composedParticles, composedSeason } from '../engine/stillness.mjs'; // teamLab TL8.2 (#2756)
import { resolveColorTargets, targetSlot, targetAccent } from '../engine/colorTargets.mjs'; // #2416
import { createSliceState, stepSlice } from '../fx/slicer.mjs'; // #2466
import { recordSliceSample, removeSliceSample } from '../fx/slicerDiag.mjs'; // #2778 — SL2 live drive readout
import { isMathLayer } from '../fx/mathFilters.js';
import { stratumRotationOf, rotateItems, rotateFields, rotatePoint } from '../state/stratumRotation.js'; // #2038 — per-stratum rotation detents
import { mergePool } from '../assets/overlay.js';
import { ASSETS } from '../data/assets/index.js';
import { CANVAS_W, CANVAS_H } from '../hooks/useCanvasViewport.js';
import { createFeedLive } from '../engine/kernel/tracks/feedLive.js';
import { createResolverDish, creatureGround, groundArgs } from './dishGround.mjs'; // #1183: the dish, and the ground a layer rests on
import { weatherArgs } from './dishWeather.mjs'; // #1183 weather: the haze in the air over a layer
import { riftArgs, RIFT_KEY } from './dishRift.mjs'; // #1183 rift: the tear above a layer shears its marks
import { mathArgs, MATH_KEY } from './dishMath.mjs'; // #2474 dishMath: the MATH layer above a layer acts on its marks
import { applyMod, motionMetrics, MAX_TRACKS } from '../engine/kernel/tracks/trackGraph.js';
// #1307 — SoA slice 2/5: FIELD/FEED column loops (zero per-point allocation,
// bit-identical to the map-based path they replace — see the module header).
import { resolveFieldItems, resolveFeedItems } from './fieldFeedColumns.mjs';
// #507 — inline PATCH diagnostic: record-only bulletin calls (no logic change).
import { recordPatchSample } from '../engine/kernel/tracks/patchDiag.mjs';

import { createNoise } from '../engine/noise.js';
import { createScentField } from '../engine/kernel/field/scent.js';
import {
  createDishSession,
  enrolDishBody,
  releaseDishBody,
  armDish,
  dishEnrolRadius,
  snapshotDishSession,
  restoreDishSession,
  checkDishSessionSnapshot,
  restoreDishEntries,
  dishActiveEntries,
} from '../engine/dishContacts.mjs'; // #1407: one shared grid across strata; #1367: its snapshot
import { createFeedDelay } from '../engine/kernel/tracks/feedDelay.js'; // #1367 — restore validation builds a throwaway delay
import { coalescenceFields } from '../engine/dishCoalesce.mjs'; // #1411: the layer system's composed merge fields
import { publishDishDensity, EMPTY_DISH_DENSITY } from '../engine/dishDensity.mjs'; // #1412: the shared grid's density field, published per frame
import { tickDishTrails, clearDishTrails } from '../engine/dishTrails.mjs'; // #1415: the trail substrate's tick + seed-change wipe (the law lives in the module)
import { dishPigmentShed } from './sceneContract.js'; // #1412: the tier-2 shed predicate (the governor's rule, one home)
import { dealStops, glideSeed, onStage, STOP_TIME } from '../engine/kernel/waypoints.mjs'; // #2980
import { blendItems, planMorph, planMorphByKey, matchItems } from '../engine/kernel/itemMorph.mjs';
import { MARK_MOTION_LAW } from './markSeed.mjs';
import { GROW_LAW } from './growLaw.mjs';
import { calmKeeps, calmPattern } from './stageBreath.mjs';
import { sanitizeFieldForm, fieldFormInkBBox, reviewAdjustedForm } from '../poets/fieldForm.js'; // #2006 slice 3 — the review morph's janky pose; slice 4 — the adjusted form's room zone
import { morphEase } from './paletteMix.mjs';
import {
  LIVE_MOTION_LAW,
  isMotionLawVersion,
  lawFor,
  lawMixSeconds,
  lawSqueezedSeconds,
  clampSpeed,
} from '../engine/motionLaw.mjs'; // teamLab TL1.2 (#2733): the transition floors; TL1.3 (#2734): the ceilings
import { LIVE_DRAW_LAW, isDrawLawVersion, interleaveMirror } from '../engine/drawBands.mjs'; // WEAVE DO1 (#2895) / DO2 (#2896)
import { readMeterBandLevels } from '../hooks/audioMeterTap.js'; // #720 — default audio drive for DLA/Eden growth
import { ensureAggregate, GrowthHooks } from '../engine/kernel/sample/growth.js'; // #793 — biology regrow
import { assessAggregate, decideLifecycle, forgetLifecycleState, recordLifecycleState } from '../biology/lifecycle.js';
import { getBiologyPolicy } from '../biology/policy.js';
import { createCreatureBuilder, mothItemBound, wingTimeMs } from '../engine/creature.js'; // #1355 step 4: the moth, on formed pins
import { createDishCreatureBuilder, dishCreatureItemBound } from '../engine/dishCreature.js'; // #1634 slice 2: the dish creature, on the hosted pin
import { createCultureDishStage, cultureDishItemBound } from '../engine/cultureDishStage.mjs'; // #2828 CULTURE takeover 1: dish creature posed from CULTURE physics + 12-Principles feel
import { createCultureMothStage, cultureMothItemBound } from '../engine/cultureMothStage.mjs'; // #2829 CULTURE takeover 2: moth posed from the shared CULTURE world + 12-Principles feel
import { createCultureBeastStage, cultureBeastItemBound } from '../engine/cultureBeastStage.mjs'; // #2830 CULTURE takeover 3: strandbeest posed from the shared CULTURE world
import { createCreatureSpawnState, registerSpawnState } from '../curator/spawnState.js'; // #1694 slice 1: the spawn channel, resolver-owned
import { CREATURE_ASSET_ID, mothsAllowed, dishAllowed } from '../curator/creatureCitizen.js'; // #1694 slice 2: the pool citizen's reads
import { ASSETS_KANA } from '../data/assets/assets-kana.js'; // #1982: the poem-only kana stamps
import { ASSETS_KANJI } from '../data/assets/assets-kanji.js'; // #1998: the poem-only kanji stamps
import { ASSETS_LATIN } from '../data/assets/assets-latin.js'; // #2002: the poem-only lowercase + punctuation stamps
import { ASSETS_SERIF } from '../data/assets/assets-serif.js'; // #2002: the poem-only serif face stamps
import { ASSETS_ORNAMENTS } from '../data/assets/assets-ornaments.js'; // #2002: the poem-only ornament stamps
import { ASSETS_PLATE } from '../data/assets/assets-plate.js'; // #2005: the poem-only plate stamps
import { ASSETS_WEAR } from '../data/assets/assets-wear.js'; // #2010 P1: the poem-only worn letters (torn / xerox)
import { ASSETS_BITMAP } from '../data/assets/assets-bitmap.js'; // #2385 P5: HYBRID's poem-only bitmap letters
import { ASSETS_RISO } from '../data/assets/assets-riso.js'; // #2008: the grammar-composed riso icons
import { ASSETS_REDRAWN } from '../data/assets/assets-redrawn.js';
import { ASSETS_CONSTRUCTS, HOUSE_CONSTRUCT_RECORDS } from '../data/assets/index.js'; // #2108: the house constructs (catalogue-only until the gate); #2327: and their records
import { constructPieceItems } from '../engine/constructStage.js'; // #2327: a construct tile dealt as its live pieces
import { gaitStageOptionsFor } from '../engine/gaitStage.js'; // #2329: a construct's assigned gait moves its pieces
import { createGaitBlend, checkBlendSnapshot } from '../engine/gaitBlend.js'; // #2329 follow-up: a gait swap eases over one beat
import { createFigureBirths, checkFigureBirthsSnapshot } from '../engine/figureBirths.mjs'; // #2568 slice 5: the birth-beat fold
import {
  createPatternDisturbanceStage,
  checkPatternDisturbanceSnapshot,
  publishPatternDisturbance,
  handPoints,
} from '../pattern/disturbanceStage.mjs'; // #1796 slice 2a: the pattern's disturbance ledger on the stage
import { quantizeDisturbance } from '../pattern/disturbVerbs.mjs'; // #1796 slice 2b: the dents the raster answers
import { groundSampler } from '../pattern/disturbTilt.mjs'; // #1796 slice 3: the dents as one signal among several
import { sanitizeFigureLook, sanitizeRig, isFigureTreeRig } from '../engine/creatureRig.js'; // #2568 slice 5: the figure gate, for the fold's standing read
import { createGaitBreakup, checkBreakSnapshot } from '../engine/gaitBreakup.js'; // #2330: the field breaks a construct up; its gait says how
import { createLifecycleStage } from '../engine/lifecycleStage.mjs'; // teamLab TL3.2 (#2740): LIFECYCLE — deals grow in, cuts wither, touches scatter
import { HIER_GLOBAL_BUDGET } from '../engine/hierarchy.js';
import { createTrailStage } from '../engine/trailStage.mjs'; // teamLab TL4.2 (#2743): TRAILS — moving citizens' lingering lines // TL3.2: the shared piece budget the lifecycle's ghosts count against

// #1982 — the kana stamps are catalogue members for the census and the stage
// atlas, but they are dealt by the FIELD director alone (Teijo's native
// script): never a placeable mark, excluded here by id alongside the citizen.
// #1998 — the curated kanji stamps are excluded by the same set: the
// poem-only set is the native-script union (kana + kanji).
// #2002 — the slice-3 packs are excluded by the same set: the poem-only set
// is the whole union the FIELD director deals alone.
// #2005 — the plate pack (Fraunces) is excluded by the same set.
const POEM_ONLY_IDS = new Set(
  [
    ...ASSETS_KANA,
    ...ASSETS_KANJI,
    ...ASSETS_LATIN,
    ...ASSETS_SERIF,
    ...ASSETS_ORNAMENTS,
    ...ASSETS_PLATE,
    ...ASSETS_WEAR,
    ...ASSETS_BITMAP,
    ...ASSETS_RISO,
  ].map((a) => a.id),
);
// #2108 — the house constructs are placeable ONLY when a pool names them (an explicit enabledAssets entry, which only
// the CONSTRUCTS gate's deal writes). An 'all'-era project (enabledAssets null) never places them, and with the gate
// off no pool names one, so every frame is as it was.
// The redraws are the same: a project from before them keeps its drawings, frame for frame.
const NAMED_ONLY_IDS = new Set([...ASSETS_CONSTRUCTS, ...ASSETS_REDRAWN].map((a) => a.id));
import { isCultureCells, unpackCultureCells } from '../engine/dishCultureCells.mjs';
import { createDishLifeStage, isTerrain } from '../engine/dishLifeStage.mjs'; // #1923: the idle-pickup culture, driven by input.dishLife (absent = no work)
import { isContactStamps } from '../engine/dishContactStamps.mjs'; // K3 slice 2c: the GPU contact list as a recorded input (consumed by the dish pass)
import { isFluidCells, unpackFluidCells } from '../engine/dishFluidCells.mjs'; // K1 slice 4b: the GPU field as a recorded input
import { createDishFluidStage } from '../engine/dishFluidStage.mjs'; // #1997: the ferrofluid, driven by input.dishFluid (absent = no work)
import { lifeBornItems, isLifeBorn } from '../engine/dishLifeBorn.mjs'; // #2152 slice 2 — Life births as copies of real marks
import { fluidDuplicateItems, isFluidDuplicate } from '../engine/dishFluidDuplicates.mjs'; // one force seam slice 1b — the fluid's density as copies of real marks
import { coverageField } from '../engine/dishLifeSeed.mjs'; // #1997: the terrain coverage the attachment's bedrock mask is derived from (the culture seed's own field)
import { FLUID_GRID_COLS, FLUID_GRID_ROWS, FLUID_KERNEL_COLS, FLUID_KERNEL_ROWS } from '../engine/dishFluid.mjs'; // #1997: the dish grid the bedrock mask is sampled at; #2178 ch3: the kernel grid the fluid snapshot's state rides at
import {
  fieldSampler,
  effectiveCoupling,
  fieldMean,
  fieldLevelGrid,
  culturePatternDriftFactor,
  cultureBreathFactor,
} from '../engine/dishLifeCouple.mjs'; // #1923 Phase 2: the coupling seam — sample the field stage's publication, fold the governor's hold
import { CALM_RATE, fliesCalm } from '../engine/calmFlight.mjs'; // #2925
import { roamsWide } from '../engine/wideRoam.mjs'; // #2926
import { SWARM_STEP_SEC, createSwarmClock, isSwarmClockSnapshot, swarmOnFixedStep } from '../engine/swarmClock.mjs'; // Beat clock BC5 (#2817)
import { windRecord } from './frameClock.mjs'; // CHOREO (#3060): the wind's own count
import { motionSecOf, gaitBeatOf, motionBeatsOf } from '../engine/clockLaw.mjs'; // Beat clock BC2a (#2814): what the beat-reading movers count
import {
  FLOCK_GARDEN_LAW,
  IDLE_GARDEN_LAW,
  LIVE_GARDEN_LAW,
  isGardenLawVersion,
  TRAILS_GARDEN_LAW,
} from '../engine/garden.js'; // GARDEN GD1 (#2837): the garden law
import { createGardenJudge, JUDGE_GARDEN_LAW } from '../engine/gardenJudge.mjs'; // GARDEN GD7 (#2843)
import { gardenRelax, gardenRelaxStep } from '../engine/gardenShed.mjs'; // GARDEN GD8 (#2844)
import { SHED_GARDEN_LAW, WATER_GARDEN_LAW, WEAVE_GARDEN_LAW } from '../engine/garden.js';
import { createWeave, weaveOrder } from '../engine/weave.mjs'; // WEAVE (#2903)
import { createGardenTrailStage, tagGardenMotion } from '../engine/gardenTrails.mjs'; // GARDEN GD6 (#2842): trails + bloom tags
import { holdFitItems } from '../engine/interlock.mjs'; // FIT (#3023)
import { carryFlock } from '../engine/choreo/flockWind.mjs'; // and the wind on a flock
import { choreoGains } from '../engine/choreo/gains.mjs'; // and what it leaves of a pulse
import { moveStage } from '../engine/choreo/stage.mjs'; // CHOREO (#3060): every plug-in motion, in one sum
import { createGardenTapper, TAP_GARDEN_LAW } from '../engine/gardenTap.mjs'; // GARDEN GD4 (#2840): the QUEEN's taps
import {
  gardenCouplingFrame,
  SEEK_BEATS as GARDEN_SEEK_BEATS,
  pushGardenWave,
  createGardenCouplingState,
  snapshotGardenCouplings,
  restoreGardenCouplings,
  COUPLE_GARDEN_LAW,
  gardenWaterFromStamp,
} from '../engine/gardenCouplings.mjs'; // GARDEN GD5 (#2841): centre waves + lifecycle; the water rides the input (#2986)
import { assetStyle } from '../data/assetStyle.js'; // GARDEN GD1 (#2837): a mark's Canon style pool

const HOP_MAX_PX = 4;

/**
 * #564 — cheap content hash (djb2-xor) for overlay SVG bodies. Only ever run
 * when the customAssets array reference changes (the store replaces it on
 * every Assets-tab edit), never per frame: ≤ OVERLAY_CAP (32) small strings.
 */
function hashStr(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * #425 — ambient life drift (#107), computed per layer inside the resolver:
 * a pure function of the layer's own params, its own locks, and the shared
 * loop clock. setActiveLayer makes snapshot and top-level equal for both
 * layers at the swap boundary, so every layer's rendered values are
 * identical before and after a focus click — the old active-layer-only
 * driftOverlay clicked the breathing over to the other layer in one frame.
 * Magnitudes match the original useContinuousLife ticker (0.04 phase per
 * 80ms, i.e. a continuous rate of 0.0005/ms); the caller gates on
 * slowRender / batchPaused, which is where life used to pause too.
 *
 * #431 — the phase used to be quantized to an 80ms/12.5Hz tick
 * (`Math.floor(loopTimeMs/80)*0.04`), which every layer reads off the
 * same shared loopTimeMs: every layer's jitter/displacement/noiseSpeed
 * stepped on the exact same frame, all at once ("stop...start" stair-
 * stepping, plus every layer's placement geoSig invalidating together —
 * a main-thread rebuild spike once per tick instead of spread out). Same
 * rate, continuous instead of stepped: smooth per-frame motion, and
 * rounding thresholds are no longer crossed in lockstep across layers.
 *
 * Hitch fix — the value quantizers (Math.round / toFixed) remained, so
 * each layer's geoSig still invalidated whenever a rounded value stepped
 * (irregular ~0.8–2s spacing): a full geometry rebuild and a single-frame
 * canvas blink. The drift is now a smooth post-geometry offset applied
 * after buildPlacements (see the warp pass below), not a mutation of the
 * layout params that participate in geometrySignature. Base jitter /
 * displacement / noiseSpeed stay stable, the cache holds, and the motion
 * is continuous.
 */

// Deterministic pseudo-random in [0, 1) for stable per-point drift offsets.
// Integer arithmetic only (no float magic constants).
function hash01(n) {
  let h = Math.imul((n | 0) + 0x9e3779b9, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}

/** The layer's own living motion as asked for: its dials, the style's pull on them, then the Director's pattern. */
function motionAmounts(layoutParams, beatDrive, styleResponse) {
  return patternAmounts(
    // #2104 Q1 — the dealt amounts first blend toward the standing style's measured
    // response (breath/drift only, by the one pull in data/canon/response.js), THEN the
    // Director pattern re-weights what the look brings, exactly as it always has — the
    // pattern's and the beat's say still comes last. A null response is the identity:
    // this literal reaches patternAmounts untouched, bit-for-bit the pre-blend path.
    blendResponseAmounts(
      { breath: layoutParams.kinemeBreath, drift: layoutParams.kinemeDrift, pulse: layoutParams.kinemePulse },
      styleResponse,
    ),
    layoutParams.kinemePattern,
    beatDrive,
  );
}

/**
 * CHOREO (#3060), garden law 13: the breeze's dials for one layer. Read from the layer itself, not from the kinemes: a paused
 * or frozen stage has none, and its marks must stay where they were. `share` is the calm, taken once, by the breeze.
 */
function idleDials(layoutParams, input, layerId, styleResponse) {
  const { breath, drift } = motionAmounts(layoutParams, input.beatDrive, styleResponse);
  const pinned = input.assetStill && typeof input.assetStill === 'object' ? Object.keys(input.assetStill) : [];
  return {
    breath: breath || 0,
    drift: drift || 0,
    life: layoutParams.lifeDrift ?? 0.35,
    share: calmShare(input, layerId),
    ...(pinned.length ? { still: new Set(pinned) } : {}),
  };
}

/** #1923: a living FIELD under a mark deepens or shallows its breath, as it always has. */
function fieldBreathAt(fb) {
  if (typeof fb?.sampler?.sample !== 'function') return {};
  const cell = { level: 0, activity: 0 };
  return {
    breathAt: (it) => (fb.sampler.sample(it.x, it.y, cell) ? cultureBreathFactor(cell.activity, fb.coupling) : 1),
  };
}

function applyLifeDrift(lp, locked, loopTimeMs) {
  const depth = lp.lifeDrift ?? 0.35;
  if (depth <= 0.01) return;
  const t = loopTimeMs * 0.0005;
  // Continuous drift offsets, applied post-geometry. NOT written into
  // lp.jitter / lp.displacement / lp.noiseSpeed — those feed
  // geometrySignature and must stay stable or the placement cache
  // invalidates every time a rounded value steps (the hitch).
  const drift = {};
  if (!locked.jitter) {
    drift.j = Math.sin(t * 0.7) * 12 * depth;
  }
  if (!locked.displacement) {
    drift.d = Math.sin(t * 0.45 + 1.2) * 18 * depth;
  }
  if (!locked.noiseSpeed) {
    drift.ns = Math.sin(t * 0.3 + 0.5) * 0.25 * depth;
  }
  lp.lifeDriftOffset = drift;
}

export function nodePhase(base, it) {
  // #558 — phase is a seed offset, speedMul scales the loop clock. Neither reads wall time.
  const speed = Number(it?.speedMul);
  const phase = Number(it?.phaseOffset);
  return base * (Number.isFinite(speed) && speed > 0 ? speed : 1) + (Number.isFinite(phase) ? phase : 0);
}

/** GROW: do line marks draw themselves in and out here? The law, the dial, and no reduced motion. */
const growsIn = (input) =>
  input.markLaw >= GROW_LAW && (input.layoutParams?.markGrow ?? 1) > 0 && input.reducedMotion !== true;
/** How much of its own motion a layer keeps while a big moment calms the ones not in hand (gl/stageBreath.mjs). */
const calmShare = (input, id) => (id !== input.activeLayerId ? calmKeeps(input.calm) : 1);

/**
 * #1128 — the living-motion floor for one layer: breath and drift (and pulse, which is off until a Director pattern
 * asks) from the layer's own layout, evaluated FROM rest so the first frame is the placed picture. null when every
 * amount is 0 (the hard gate: nothing is computed), and null under shed tier 3 (the governor froze motion: identity).
 * #1151 — palette-breath joins the floor: a per-instance palette sweep in the color domain, orthogonal to the motion
 * drivers (patterns don't re-weight it). Reduced motion damps it to zero (DS rule 7).
 * #1198 — the rhythm layer: ORGANIC/CADENCE select a placement-layer modulation (Perlin/sine over spacing, scale,
 * rotation) that switches on even when every motion amount is 0 — the pattern is the gate, not the amounts.
 */
function livingMotion(
  layoutParams,
  seed,
  driverSec,
  W,
  H,
  slowRender,
  beatDrive,
  assetStill,
  reducedMotion,
  culture = null,
  fieldBreath = null,
  worldBoilFps = 0,
  styleResponse = null,
  weight = false, // mark law 2: an even breath, a pulse with squash (engine/kineme.js)
  share = 1, // of its own motion: under 1 while a big moment calms this layer (gl/stageBreath.mjs)
  loop = null, // a loop capture: the slow drivers go round and come back (engine/kineme.js slowSec)
) {
  if (slowRender) return null;
  const amounts = motionAmounts(layoutParams, beatDrive, styleResponse);
  if (share < 1) for (const k of ['breath', 'drift', 'pulse']) amounts[k] *= share;
  amounts.paletteBreath = reducedMotion ? 0 : layoutParams.kinemePaletteBreath;
  // #1516 — brushWobble is assigned beside paletteBreath, for the same
  // reason: patternAmounts carries only the three pattern-weighted
  // amounts, and no pattern re-weights the boil channel. Until this
  // line nothing populated the field, so the brush-wobble driver
  // (kineme.js) read a permanent 0 and the kinemeBrushWobble param
  // was dead. (evaluateKineme's dWobble itself stays unapplied until
  // brush mode lands its stage-C consumer — #894/#897.)
  amounts.brushWobble = layoutParams.kinemeBrushWobble;
  const rhythmType = rhythmTypeForPattern(layoutParams.kinemePattern);
  const rhythm = rhythmType ? { type: rhythmType } : null;
  // #1923 — the quiet culture is one more motion source on this system (a secondary read; engine/kineme.js)
  const cultureSrc = culture && !reducedMotion && culture.strength > 0 ? culture : null;
  if (
    !rhythm &&
    !cultureSrc &&
    !(amounts.breath > 0) &&
    !(amounts.drift > 0) &&
    !(amounts.pulse > 0) &&
    !(amounts.paletteBreath > 0) &&
    !(amounts.brushWobble > 0)
  )
    return null;
  const pinned = assetStill && typeof assetStill === 'object' ? Object.keys(assetStill) : null;
  return {
    seed,
    driverSec,
    ...(loop ? { loop } : {}),
    // #2104 step 4 (§10 ruling 4) — the standing world's boil clock binds the mark clock: the
    // ctx's boil channel advances on the world's grid instead of standing at 0 (its pre-world
    // value since #1128 — production never advanced it). No world standing → 0, exactly as
    // before. The brush-wobble driver is the channel's only reader today and its output is
    // still unapplied (#894/#897), so this binds the clock without moving a mark.
    boilStep: worldBoilFps > 0 ? boilStepAt(driverSec, worldBoilFps) : 0,
    amounts,
    canvasW: W,
    canvasH: H,
    shedTier: 0,
    anchored: true,
    ...(weight ? { weight } : {}),
    rhythm,
    ...(cultureSrc ? { culture: cultureSrc } : {}),
    // #1923 Phase 2 slice B — the FIELD culture's seam rides the ctx to the breath driver
    // (engine/kineme.js). It is NOT a motion source: it never un-nulls this floor (the gate above
    // ignores it) — it only deepens or shallows a breath the scene already has. The object is the
    // same one buildPlacements receives as cultureScale, so one shed-folded coupling drives both
    // consumers and neither can outlive the other.
    ...(fieldBreath ? { fieldBreath } : {}),
    ...(pinned && pinned.length ? { stillAssets: new Set(pinned) } : {}),
  };
}

/**
 * #1469 — the latest resolved frame's living-motion read, for the STIMULI MOTION strip
 * (composition/motionLive.js republishes it to hooks/motionMeterTap.js once per frame from the
 * resolve-frame tap). Module-level, like the dish-density holder: whichever resolver ran last
 * owns it. null until the first resolve completes. Shape:
 *   { kineme: <livingMotion's return for the first layer whose floor is alive> | null,
 *     wind:   <the first resolved layer's wind param, 0 on a frozen frame> | null,
 *     mothBeat: <0..1 wing openness from the creature builder> | null (no moths on stage) }
 * The kineme is the resolver's own ctx object — the same one buildPlacements consumed, after
 * pattern re-weighting, beat drive and shed (a frozen frame's kineme is null, by livingMotion's
 * own gate). Nothing here is recomputed for the readout.
 */
let lastFrameMotion = null;
export function getLastFrameMotion() {
  return lastFrameMotion;
}

/**
 * Phase 2 S1 — the last resolved frame's creature skeletons (world/scene space, per pin, null where
 * no moth), published for the ?debug=skeleton overlay. Like the motion read above: the resolver's own
 * objects, nothing recomputed. Empty when no creature was resolved (worker mode carries no creatures).
 */
let lastSkeletons = [];
export function getLastSkeletons() {
  return lastSkeletons;
}

/**
 * Phase 2 S5 — the last resolved frame's band poses (per pin, one shared object — the pose is the
 * room's; null where no moth, all null when no band rode the input), published for the consumers
 * that follow: S2's skinning and S4's material (the pose's dim above all) read them from here.
 */
let lastPoses = [];
export function getLastPoses() {
  return lastPoses;
}

/**
 * #1694 slice 1 — the last resolved frame's SPAWN decisions, published by the resolver that owns the
 * channel (curator/spawnState.js): the standing homes, and what formation decided on the frame just
 * resolved. The loop stamps them on the NEXT frame's input (dishPins / dishFormed / dishLimbs /
 * dishTraits / dishHosted / dishPressure), exactly as the App-side tap channel used to hand them over —
 * a take records decisions, never recomputes them. Module-level, last-resolver-wins, like the motion
 * read above; null until the first resolve completes. `homesChanged` is the store write-back signal:
 * the homes moved on this frame (the old tap wrote the store on exactly this condition).
 * Shape: { dishPins, dishFormed, dishLimbs, dishTraits, dishHosted, dishPressure, homesChanged }.
 */
let lastSpawnDecisions = null;
export function getLastSpawnDecisions() {
  return lastSpawnDecisions;
}

/**
 * #1841 (slice B of #1809) — the last resolved frame's DISH-WET facts,
 * published by the resolver for the loop's wet-frame request (the
 * getLastSpawnDecisions pattern): whether a dish was present on the
 * frame just resolved (an enrolled stratum with a contact radius in
 * the frame's stack order), and the contact stamps its passes
 * recorded, drained by the read — the loop serves them with the
 * frame's request and the dish reads the field they land in on the
 * NEXT frame, the one-frame interleave the service contract names.
 * Module-level, last-resolver-wins; the empty shape until the first
 * resolve completes.
 * Shape: { present: boolean, stamps: Array<{x, y, amount}> }.
 */
let lastDishWet = { present: false, stamps: [] };
export function getLastDishWet() {
  const out = lastDishWet;
  lastDishWet = { present: false, stamps: [] };
  return out;
}

/**
 * #1997 — the last resolved frame's FERROFLUID attachment plan, published by the resolver (the
 * getLastDishWet pattern): the fluid stage's stable plan object — { active, seedKey, wakeMs,
 * step, density, magnets, dial, seatCols, seatRows, matterFrac, aspectHW, blocked, fieldBody }.
 * The resolver annotates it in the same resolve (the bedrock mask + the GPU channel's
 * descriptor, #2178); the loop reads it to carry the body to the contract and the renderer.
 * Not drained: the value is a frame fact, re-published
 * by every resolve. Module-level, last-resolver-wins (the getLastFrameMotion law).
 */
/** One force seam slice 3 — a poem glyph (an armed FIELD form's stamp: buildPlacements keys them `field-<poet>-<piece>-<j>`). */
const isPoemItem = (it) => typeof it.key === 'string' && it.key.startsWith('field-');

/**
 * #2675 — TYPE OFF, the presentation side: the live loop's display mute for stage type.
 *
 * The mute is session/display state ONLY (QA finding on the first build, 2026-12-07): it
 * must never ride the resolver's frame input, because that input object is exactly what
 * the input log / performance file records — a mute stamped there would be baked into
 * every take recorded while muted and replay typeless forever. So the resolver always
 * resolves the poem exactly as the record stands, the taps record that unmuted frame
 * (its checkpoints verify against the unmuted replay), and the LIVE LOOP applies this
 * filter to the resolved layers it is about to present — live stage only. Stills and
 * exports never pass through here, so they keep the poem. Layers carrying no type pass
 * through by reference; a muted layer is a copy with its `field-` items (originals and
 * mirror copies alike — copies keep the `field-` prefix) removed and every other item
 * the very object the resolver produced.
 */
export function withoutStageType(resolvedLayers) {
  if (!Array.isArray(resolvedLayers)) return resolvedLayers;
  return resolvedLayers.map((layer) => {
    if (!layer || !Array.isArray(layer.items)) return layer;
    if (!layer.items.some((it) => it && isPoemItem(it))) return layer;
    return { ...layer, items: layer.items.filter((it) => !(it && isPoemItem(it))) };
  });
}
let lastDishFluidPlan = null;
export function getLastDishFluidPlan() {
  return lastDishFluidPlan;
}

/**
 * #2568 slice 5 — the last resolved frame's FIGURE BIRTHS, published by the resolver that owns the
 * birth-beat fold (engine/figureBirths.mjs): { births: { <tile instance key>: <driverSec of its
 * first standing frame> }, driverSec } while any figure-gated creature tile stands, else null.
 * The loop stamps it on the contract doc (the fluidPlan pattern above); the expansion reads it
 * there. The fold reads the finished frame and never writes to the outputs, so a take recorded
 * before this slice replays byte-identical resolver frames. Module-level, last-resolver-wins.
 */
let lastFigureBirths = null;
export function getLastFigureBirths() {
  return lastFigureBirths;
}

/**
 * K1 slice 3c (#2186, S1) — the births the culture dealt under the live fluid bias, as Tier D data: [{ gen, indices }]
 * in generation order, or null when the frame did not ask to record (input.dishBirthRecord). The take stores this list;
 * a replay hands it back as input.dishBirthReplay. Module-level, last-resolver-wins (the getLastDishFluidPlan law).
 */
let lastDishCultureField = null;
let lastDishLifeStage = null;
/** K2 slice 2b — the last resolver's DISH LIFE host seed (see dishLifeStage.hostSeed), or null. Last-resolver-wins, like its siblings. */
export function getLastDishHostSeed() {
  return lastDishLifeStage ? lastDishLifeStage.hostSeed() : null;
}
/**
 * K1 slice 4c — the culture's published field from the last resolve ({ active, cols, rows, level, gen } or null), for the
 * render-side GPU fluid's culture→fluid feed (one frame behind, like the JS stage's own). Last-resolver-wins.
 */
export function getLastDishCultureField() {
  return lastDishCultureField;
}
let lastDishBirths = null;
export function getLastDishBirths() {
  return lastDishBirths;
}

/**
 * #1923 Phase 2 slice D — the last resolved frame's coupling BACKGROUND read, published by the
 * resolver for the loop's background fold (the getLastDishWet pattern): { meanLevel, coupling } —
 * the dish-mean level of the very publication this frame's coupling read used (one frame behind,
 * shed-folded: null exactly when the effective coupling is 0 or no field is published) — or null
 * when the frame had no coupling read. The loop owns the stage background (the bgMode cycle, the
 * WASH / INJECT tint events, the palette), so the fold itself lands there; this channel carries
 * only the READ, and the law lives in the seam (engine/dishLifeCouple.mjs: cultureBackgroundShift /
 * cultureBackgroundHex). Not drained: the value is a frame fact, re-published by every resolve.
 * Module-level, last-resolver-wins (the getLastFrameMotion law).
 */
// Casting C6 (#2601) — the casts the last resolve stood on, by layer id: { sig, cast }. The live loop stamps them on the
// NEXT frame's input (the birth-log pattern), so a take records the cast and a replay reads it instead of re-deriving.
let lastCasts = null;
let lastCastMarks = null; // Casting C11 — { [layerId]: n } the ordinary marks each CAST layer placed (the Cast list's MARKS count)
export function getLastCastMarks() {
  return lastCastMarks;
}
export function getLastCasts() {
  return lastCasts;
}
let lastWeave = null; // WEAVE WV4 (#2902): the DEV readout, null while no garden law 9 frame has been resolved
/** Which strands stand off home, the pass's beat and each layer's damp (engine/weave.mjs readout), for the DEV X-ray. */
export function getLastWeave() {
  return lastWeave;
}
let lastCouplingBackground = null;
export function getLastCouplingBackground() {
  return lastCouplingBackground;
}

/**
 * #1841 — the live loop's wet-field read, registered by the loop at
 * creation (and cleared at its dispose): (x, y) → the standing
 * field's wetness, served by the loop's wet-frame service. A module
 * channel, NOT a frame input — inputs are recorded for takes, and a
 * closure cannot be; a take replays through the same loop, which
 * re-registers its own service, and the field re-derives from the
 * recorded inputs exactly as it already does for ACCUM. Resolvers
 * built without a loop (suites, census) never register: the dish
 * reads its enrolment scalars, as #1413 shipped.
 */
// K3 wiring (#2188) — the loop registers a getter for its GL context; the GPU swarm shadow is created lazily, only while a layer asks
// for it (layout param gpuSwarm, window.__KC_GPU_SWARM, or ?gpuSwarm=1). Nothing the shadow computes reaches the screen or the take.
let liveSwarmGl = null;
let swarmShadow = null;
let swarmShadowDead = false;
export function setLiveSwarmShadowGL(getter) {
  liveSwarmGl = typeof getter === 'function' ? getter : null;
  if (!liveSwarmGl && swarmShadow) {
    swarmShadow.dispose();
    swarmShadow = null;
  }
  swarmShadowDead = false;
}
/** The shadow's running parity + cost numbers (null when it never ran): window-readable from the loop for the stage run. */
export function getGpuSwarmShadowStats() {
  return swarmShadow ? swarmShadow.stats : null;
}
// K3 contacts producer (#2188) — the live loop asks for the dish's end-of-step body table to feed the GPU detection kernel (null
// when fewer than two strata are in play). Last-resolver-wins, like its siblings; the table is only packed when asked.
let lastDishSession = null;
export function getLastDishContactTable() {
  const active = lastDishSession ? dishActiveEntries(lastDishSession) : [];
  return active.length >= 2 ? packContactBodies(active) : null;
}
let liveWetSampler = null;
export function setLiveWetSampler(fn) {
  liveWetSampler = typeof fn === 'function' ? fn : null;
}

export function createLiveResolver({
  motionLaw = LIVE_MOTION_LAW,
  drawLaw = LIVE_DRAW_LAW,
  garden = LIVE_GARDEN_LAW,
} = {}) {
  // GARDEN GD1 (#2837) — the garden law, the draw law's pattern: live by default, a take's stamped law under verify.
  if (!isGardenLawVersion(garden)) throw new Error(`garden ${String(garden)} is not a known GARDEN law`);
  // WEAVE DO1 (#2895) — the draw law, the motion law's pattern: live by default, a take's stamped law under verify.
  if (!isDrawLawVersion(drawLaw)) throw new Error(`drawLaw ${String(drawLaw)} is not a known draw law`);
  // teamLab TL1.2 (#2733, R9) — the motion law this resolver runs: the live law by default (the loop's resolver), the
  // take's stamped law for a replay (verifyPerformance). A frame may name its own law (input.motionLaw: playback of a
  // take on the live resolver), which wins for that frame. lawFor refuses an unknown version here, at construction.
  const resolverLaw = lawFor(motionLaw);
  const placementCaches = new Map();
  const swarmState = new Map();
  const feedLive = createFeedLive(CANVAS_W, CANVAS_H);
  const dish = createResolverDish(); // #1183: one dish per document
  // #1923 DISH LIFE — the idle-pickup culture. A pure function of the recorded input stamp `input.dishLife`; holds no
  // state while the stamp is absent, so a build without a stamp is byte-identical to one without this stage.
  const dishLife = createDishLifeStage();
  // #1923 Phase 2 — the FIELD culture's own stage: a second, draw-less instance fed only by input.dishField
  // (mode:'field' stamps, produced by the loop while the coupling dial is up). It seeds from the dealt
  // scene exactly like the main stage but its whole output is publication (publishedField) — the coupling's
  // consumers read it one frame behind, the kineme culture read's contract. No stamp = no state, and a
  // build without one is byte-identical to one without this stage.
  const dishFieldStage = createDishLifeStage();
  // #1997 FERROFLUID — the dish's second mode, sibling of the culture: a Gray-Scott field (engine/dishFluid.mjs)
  // stepped at the dish grid in engine/dishFluidStage.mjs, driven only by input.dishFluid + its stamped
  // magnets/dials. It reads the culture stage's publication one frame behind and its own publication biases
  // the culture's births the same way (the dish's standing read discipline). Absent stamp = no state, and a
  // build without one is byte-identical to one without this stage.
  const dishFluid = createDishFluidStage();
  // #2330 (gait M4) — the break-up fold: which constructs the ferrofluid has broken up (or is letting rejoin), since which
  // beat. The one stateful piece of the break-up; it rides the snapshot (an OPTIONAL key), so a take replays it exactly.
  const gaitBreak = createGaitBreakup();
  // teamLab TL3.2 (#2740) — the LIFECYCLE stage: per-citizen phase + the held (withering) leavers, keyed layerId|item.key (the
  // break-up's own key). One OPTIONAL snapshot key, present only while a citizen is in flight; gated by input.lifecycle
  // (absent = off = this stage is never called and nothing here changes).
  const lifecycleStage = createLifecycleStage();
  let gardenCoupling = createGardenCouplingState(); // GARDEN GD5 (#2841)
  let gardenWaves = []; // GARDEN GD5: the centre waves the STATE choreography started
  let gardenRelaxP = 0; // GARDEN GD8 (#2844): the relax rung's progress, 0..1, slewed by motion beats
  let gardenRelaxAt = null; // the motion beat it last stepped at
  let gardenMarks = []; // #2986: where the last resolve stood its GARDEN marks (the loop reads the water there)
  let gardenMoved = false; // GARDEN GD8: did the garden move a mark this resolve (the governor's sensor)
  // teamLab TL4.2 (#2743) — the TRAILS stage: the kc-trail/1 record folded from the FINAL shown items (creatures and constructs
  // included), one line per moving citizen. Off (input.trails absent / 0) it is never called; its snapshot key is then absent.
  const trailStage = createTrailStage();
  const gardenTrails = createGardenTrailStage({ law: TRAILS_GARDEN_LAW }); // GARDEN GD6 (#2842)
  // #2329 follow-up (Matt, 2026-11-18 18:53 PT) — the gait cross-fade fold: a swap, and the drop back to still, ease the
  // driver amounts over one beat. Stateful like the break-up, so it rides the snapshot (an OPTIONAL key) too.
  const gaitBlend = createGaitBlend();
  // #2568 slice 5 — the birth-beat fold: which figure-gated creature tiles stand, and the driver time
  // each first stood. Stateful like the blend, so it rides the snapshot (an OPTIONAL key) too. The
  // gated-asset read is cached per customAssets identity (the overlayRevs pattern).
  const figureBirths = createFigureBirths();
  // #1796 slice 2a — the pattern's disturbance ledger: one per visible PATTERN track, pressed by the frame's
  // contact-density field, reset at phrase wrap. Stateful, so it rides the snapshot (an OPTIONAL key, present only
  // while some ground is disturbed). Read by nothing on screen yet (slice 2b).
  const patternDisturbance = createPatternDisturbanceStage();
  let figGateSrc = null;
  let figGateIds = new Set();
  const figureGateIdsOf = (customAssets) => {
    if (customAssets !== figGateSrc) {
      figGateSrc = customAssets;
      figGateIds = new Set(
        (Array.isArray(customAssets) ? customAssets : [])
          .filter(
            (a) =>
              a &&
              a.category === 'creature' &&
              a.source === 'wetlab' &&
              sanitizeFigureLook(a.look) &&
              // #2568 QA fix 2 — the tree-rig half of the gate, shared with the expansion
              // (creatureRig's isFigureTreeRig): a beast or a mobile carrying a stray valid
              // look never enters the standing set, so it never publishes a birth.
              isFigureTreeRig(sanitizeRig(a.rig)),
          )
          .map((a) => String(a.id)),
      );
    }
    return figGateIds;
  };
  // K1 slice 4b — input.dishFluidCells (the recorded, sparse, 8-bit field) unpacked once per distinct object (the input log
  // keeps identity, so an unchanged field is not re-unpacked); it wins over a raw dishFluidExternal (a dense host array).
  let cellsIn = null;
  let cellsOut = null;
  const externalFluid = (inp) => {
    const c = inp.dishFluidCells;
    if (isFluidCells(c)) {
      if (c !== cellsIn) {
        cellsOut = { step: Math.floor(Number(c.step)), density: unpackFluidCells(c) };
        cellsIn = c;
      }
      return cellsOut;
    }
    cellsIn = null;
    return inp.dishFluidExternal ?? null;
  };
  // K2 slice 2b — input.dishCultureCells (the GPU culture's recorded grid) unpacked once per distinct object, as the fluid's.
  let cultureCellsIn = null;
  let cultureCellsOut = null;
  const externalCulture = (inp) => {
    const c = inp.dishCultureCells;
    if (!isCultureCells(c)) {
      cultureCellsIn = null;
      return null;
    }
    if (c !== cultureCellsIn) {
      cultureCellsOut = { gen: Math.floor(Number(c.gen)), grid: unpackCultureCells(c) };
      cultureCellsIn = c;
    }
    return cultureCellsOut;
  };
  let birthReplayIn = null; // K1 slice 3c — the last input.dishBirthReplay / dishBirthRecord handed to the life stage
  let birthRecordIn = false;
  // #606: scene units follow the authored canvas (set per resolveLayers).
  let W = CANVAS_W;
  let H = CANVAS_H;
  let worldNoise = null;
  let worldNoiseSeed = null;
  // #1128: ONE anchored clock for the living-motion floor. RATE 0 freezes it where it is, a RATE change re-anchors it
  // (no jump), and a held loop clock (pause) holds it: the same contract as the library kinemes.
  const driverClock = createDriverClock();
  const swarmClock = createSwarmClock(); // Beat clock BC5 (#2817)
  // #1574: ONE travel store for every placement layer of this resolver —
  // per-instance sim state keyed by scene (layer) id + instance index +
  // seed, surviving placement rebuilds. The frame delta is measured once
  // per resolve (high-water, like warpPhase: a rolled-back frame credits
  // nothing, and a frozen frame's span is never lump-credited on thaw
  // because slowRender frames still advance the mark — see travelFrameMs).
  const travelStore = createTravelStore();
  // #1576 — P3's stores, one per resolver like the travel store: the
  // surge envelope state and the parallax drift clock. Both advance on
  // the same high-water frame delta travelFrameMs measures below.
  const surgeStore = createSurgeStore();
  const parallaxStore = createParallaxStore();
  let travelLastMs = null;

  // Item-level morph (chip clicks): per content layer, the last shown
  // (post-morph) items + the signature they were shown for, and any
  // in-flight transition. See itemMorph.mjs for why "identity" here is
  // nearest-same-asset, not a true cross-generator match.
  const lastShown = new Map(); // layerId -> { sig, items }
  const morphState = new Map(); // layerId -> { fromItems, startMs, dur }
  // #2006 slice 3 — the review morph (Sleight-of-Hand): per layer, the
  // in-flight settle of a ladder-repaired landing, and the set of
  // landing keys whose settle already played (a landing settles once,
  // however long its record stands). Resolver state, not document
  // state — it rides the #1367 snapshot as an optional key, exactly
  // like the chip channel's own state above.
  const reviewMorphState = new Map(); // layerId -> { key, fromItems, startMs, dur, plan }
  const reviewMorphPlayed = new Set(); // landing keys settled
  const reviewMorphPrev = new Map(); // layerId -> the items shown before this frame's chip update (per-frame scratch)
  // #509 phase 1 — MOD steering: transient per-target multipliers computed
  // in this tick's MOD block, applied at the NEXT tick's update spread
  // (16ms lag, same order as FEED's delay-1). Module state, never the
  // store — steering is render-only overlay, not document state.
  const modSteerByLayer = new Map(); // layerId -> { ali, coh, sep }
  // #509 phase 2 — ONE scent field for every organism layer (stigmergy
  // across layers: mold on KC-1 smells KC-2's deposits). Stepped once per
  // tick after all layers update — never per-layer (N× decay + order
  // dependence). Persists across ticks; decay empties it, no prune needed.
  const sharedScent = createScentField();
  // #1407 — ONE dish session for every swarm stratum (the shared contact
  // grid). Enrolment is refreshed per layer in swarmItems, the session is
  // armed once per resolve with the visible stack order, and the pass
  // itself runs inside the first enrolled system's update — see
  // engine/dishContacts.mjs for the protocol.
  const dishSession = createDishSession();
  // #1412 — the density tick last published from the session (see the
  // publish at the end of resolveLayers): a frame whose dish pass ran
  // publishes its field; any other frame publishes the empty field.
  let densityTickSeen = 0;
  // #432 — per-layer displacement warp phase, accumulated incrementally
  // (integral of noiseSpeed over each frame's dt) rather than derived as
  // speed × absolute session time. See the warp block below for why.
  const warpPhase = new Map(); // layerId -> { base, lastMs }
  // #720 — DLA / Eden growth tick, per layer. The aggregate advances one
  // tick per presented frame (never in slowRender); growthTick rides the
  // geometry signature, so the placement cache busts honestly — the same
  // deal as the CA grid's identity change. Pruned against documentIds like
  // warpPhase: a hidden-then-reshown layer resumes its grown form instead
  // of regrowing from the seed.
  const growthTickByLayer = new Map(); // layerId -> { tick, key }
  // #2008 — the Riso field Look's breath state, per layer ({ level, tSec }).
  // Advanced only on presented frames, from recorded-time inputs (the
  // frame delta + the beat drive) — never a wall clock. Pruned against
  // documentIds like warpPhase: a hidden riso layer resumes its breath
  // where it left it; only a removed layer frees the entry.
  const risoBreathByLayer = new Map(); // layerId -> { level, tSec }
  const sliceByLayer = new Map(); // #2466 — layerId -> { level, phase, hit, peaked }
  // #564 — Assets-tab edits that change what a layer DRAWS without changing
  // which ids are enabled: SWAP replaces an overlay asset's SVG under the
  // same id, a weight edit re-rolls which asset each slot gets. Neither
  // moved morphSig before, so both snapped — the atlas rebaked under a fully
  // visible canvas (#561). Recomputed only when the store hands over a new
  // customAssets array, which it does on every such edit.
  let overlayRevSrc;
  let overlayRevs = new Map(); // overlay asset id -> content hash
  // #457 — PATCH (MOD/FIELD/FEED) targets a stable layer id (patch.to,
  // validated in layersSlice.js), but trackGraph.js's applyMod/applyField
  // and feedLive's delay buffer are numeric-slot APIs (FEED's fixed-size
  // Float32Array-per-slot needs a small bounded int, not a string key).
  // feedSlots is the adapter: each layer id gets ONE stable numeric slot
  // for as long as it exists, assigned once and reused every frame --
  // unlike an ordinal recomputed from content[]'s current visible-only
  // position, hide/solo/reorder/remove of OTHER layers never changes it.
  const feedSlots = new Map(); // layerId -> slot [0, MAX_TRACKS)
  const feedSlotFree = [];
  let feedSlotNext = 0;
  // #2008 — a riso layer's breath state, created at its anchored rest on
  // first resolve and carried by this resolver from then on.
  function risoBreathStateFor(layerId) {
    let st = risoBreathByLayer.get(layerId);
    if (!st) {
      st = createBreathState();
      risoBreathByLayer.set(layerId, st);
    }
    return st;
  }

  // #2466 — the slicer's drive for one FX layer, advanced by the frame's recorded delta and beat drive (a held
  // frame holds; OS reduced motion drives nothing, so the strips settle to rest). Null for layers without one.
  function sliceStepFor(layer, input, frameMs) {
    if (!isFxLayer(layer) || !(layer.effects || []).some((fx) => fx?.kind === 'slice')) return null;
    let st = sliceByLayer.get(layer.id);
    if (!st) sliceByLayer.set(layer.id, (st = createSliceState()));
    const hasSource = Number.isFinite(input.beatDrive);
    const driver = !input.reducedMotion && hasSource ? input.beatDrive : 0;
    const step = stepSlice(st, { driver, dtSec: input.slowRender ? 0 : frameMs / 1000 });
    recordSliceSample(layer.id, {
      level: step.level,
      driver,
      hasSource,
      reducedMotion: !!input.reducedMotion,
      paused: !!input.slowRender,
      hit: step.hit,
    });
    return step;
  }

  function slotFor(layerId) {
    let slot = feedSlots.get(layerId);
    if (slot !== undefined) return slot;
    slot = feedSlotFree.length ? feedSlotFree.pop() : feedSlotNext++;
    // Defensive only: MAX_CONTENT_TRACKS (layersSlice.js) already caps
    // concurrent content layers at MAX_TRACKS, so this never fires today.
    if (slot >= MAX_TRACKS) slot %= MAX_TRACKS;
    feedSlots.set(layerId, slot);
    return slot;
  }

  function prune(aliveIds, documentIds) {
    for (const k of [...placementCaches.keys()]) if (!aliveIds.has(k)) placementCaches.delete(k);
    for (const k of [...swarmState.keys()]) {
      if (!aliveIds.has(k)) {
        releaseDishBody(dishSession, swarmState.get(k).system); // #1407 — a removed stratum leaves the dish
        swarmState.delete(k);
      }
    }
    for (const k of [...lastShown.keys()]) if (!aliveIds.has(k)) lastShown.delete(k);
    for (const k of [...morphState.keys()]) if (!aliveIds.has(k)) morphState.delete(k);
    for (const k of [...modSteerByLayer.keys()]) if (!aliveIds.has(k)) modSteerByLayer.delete(k);
    // #450 — warpPhase prunes against documentIds (every layer still in the
    // document, hidden or not), not the visible-only aliveIds every other
    // map here uses. World time keeps advancing while a layer is merely
    // hidden; resetting its phase to 0 on re-show is discontinuous with
    // where the shared noise field actually is by then — a one-frame
    // visible snap in the displaced pixels. Only a genuinely REMOVED layer
    // (gone from the document entirely, so absent from documentIds too)
    // should free this entry.
    for (const k of [...warpPhase.keys()]) if (!documentIds.has(k)) warpPhase.delete(k);
    for (const k of [...growthTickByLayer.keys()]) if (!documentIds.has(k)) growthTickByLayer.delete(k); // #720
    for (const k of [...risoBreathByLayer.keys()]) if (!documentIds.has(k)) risoBreathByLayer.delete(k); // #2008
    for (const k of [...sliceByLayer.keys()]) {
      if (!documentIds.has(k)) {
        sliceByLayer.delete(k); // #2466
        removeSliceSample(k); // #2778 — drop slicer drive diagnostic with removed layer
      }
    }
    pruneTravelStore(travelStore, documentIds); // #1574 — a removed layer's roam goes with it
    pruneSurgeStore(surgeStore, documentIds); // #1576 — a removed layer's envelope goes with it
    pruneParallaxStore(parallaxStore, documentIds); // #1576 — a removed layer's drift clock goes with it
    // #822 — FEED slots follow the document, not visibility. Freeing a slot
    // on hide let the next layer reuse it and read the hidden track's
    // delay-1 buffer (a snap, and a partner the picture did not have).
    // Only a removed layer returns its slot.
    for (const k of [...feedSlots.keys()]) {
      if (!documentIds.has(k)) {
        feedSlotFree.push(feedSlots.get(k));
        feedSlots.delete(k);
      }
    }
  }

  function cacheFor(layerId) {
    let c = placementCaches.get(layerId);
    if (!c) {
      c = {};
      placementCaches.set(layerId, c);
    }
    return c;
  }

  /** The layer's swarm, made (or made again) for this frame's params and enrolled in the dish. */
  function readySwarm(layerId, ctx) {
    let st = swarmState.get(layerId);
    if (!st) {
      st = { system: new ParticleSystem(), initKey: null, phraseGen: -1 };
      swarmState.set(layerId, st);
    }
    const initKey = [
      ctx.mode,
      ctx.seed,
      W,
      H,
      ctx.seedOffsets?.spatial || 0,
      ctx.seedOffsets?.color || 0,
      ctx.seedOffsets?.asset || 0,
      ctx.seedOffsets?.noise || 0,
      ctx.layoutParams.graze || 0,
    ].join('|');
    if (st.initKey !== initKey) {
      // #427 — adopt-on-enter: capture whatever was actually on screen for
      // this layer last frame BEFORE re-init scatters fresh positions from
      // the seed. A mode chip click (GRID -> MURMURATION) changes `mode`,
      // which is in initKey, so the swarm re-inits even with the seed
      // untouched -- the old items were a structured placement or a
      // different swarm state, the new ones are init's scatter, two
      // unrelated distributions. itemMorph then honestly tweens toward
      // the new scatter -- but the targets are arbitrary relative to a
      // frame ago, so every organism used to fly canvas-wide on entry.
      const wasShown = ctx.slowRender ? [] : lastShown.get(layerId)?.items || [];
      st.system.init(Math.ceil(ctx.safeParticles), W, H, ctx.activeAssets, ctx.palette, ctx.seed, ctx.seedOffsets, {
        graze: ctx.layoutParams.graze || 0,
      });
      st.initKey = initKey;
      if (wasShown.length) {
        // Right after init every particle is alive and (for organisms)
        // exactly one 'body' item exists per particle, both in ascending
        // particle-index order -- array position IS the particle index
        // here, with no ambiguity to resolve.
        // getItems() carries `.asset` (object); matchItems groups by
        // `.assetId` (string) — the same derivation swarmItems does below
        // for the presented list, needed here too or every fresh item
        // falls into one shared 'default' bucket and nothing matches.
        const fresh = st.system
          .getItems(ctx.activeAssets)
          .filter((it) => !it.role || it.role === 'body')
          .map((it) => (it.assetId ? it : { ...it, assetId: it.asset?.id }));
        const { pairs } = matchItems(wasShown, fresh);
        const adopt = pairs
          .map(([from, to]) => ({ i: fresh.indexOf(to), x: from.x, y: from.y }))
          .filter((p) => p.i >= 0);
        if (adopt.length) st.system.adoptPositions(adopt);
      }
    }
    if (st.phraseGen !== ctx.phraseWrapGen) {
      st.system.resetPhase();
      st.phraseGen = ctx.phraseWrapGen;
    }
    // #1407 — enrol this stratum in the shared dish grid, refreshed every
    // frame (contact params are live knobs). Only swarm strata reach
    // swarmItems: FX strata never enrol — they are the medium.
    // #1409 — the per-Look DISH switch gates enrolment itself: OFF enrols
    // radius 0, the session never arms, strata ghost (the bake driver
    // gates through the same helper — live and bake cannot disagree).
    enrolDishBody(dishSession, {
      key: layerId,
      sys: st.system,
      radius: dishEnrolRadius(ctx.layoutParams),
      restitution: ctx.layoutParams.contactRestitution ?? 0.5,
      contactMode: ctx.layoutParams.contactMode || 'none',
      umask: ctx.layoutParams.collideMask ?? 0xffffffff,
      organism: isOrganismMode(ctx.mode),
      // #1413 — the stratum's medium rides enrolment (the bake driver
      // enrols the same field through the same helper — live and bake
      // cannot disagree about how wet the dish is).
      // #1841 — this scalar is now the no-field fallback: with the
      // service attached (input.wetSampler → session.wetSampler) the
      // pair's wetness is the field's, sampled at the pair.
      wetness: ctx.layoutParams.accumulationWetness,
      // #1415 — the stratum's ACCUMULATION switch rides enrolment the
      // same way: up, the stratum deposits trails into the shared
      // ground (the bake driver enrols the same field).
      accum: !!ctx.layoutParams.accumulation,
      // #1416 — the stratum's ecology MODE and the governor's cap
      // ride enrolment the same way: in the mode, the stratum joins
      // the dish's pooled population ledger at this cap (the bake
      // driver enrols the same fields through the same helper).
      ecology: !!ctx.layoutParams.ecology,
      cap: ctx.caps?.maxParticles,
    });
    return st;
  }

  /** One step of a layer's swarm (none on a held frame). */
  function stepSwarm(layerId, st, frameCtx) {
    // #2925 — HYPE and DEEP run on their own half-rate clock and ease every push
    const calm = fliesCalm(frameCtx.layoutParams);
    const ctx = calm
      ? { ...frameCtx, dtSec: frameCtx.dtSec * CALM_RATE, loopTimeMs: frameCtx.loopTimeMs * CALM_RATE }
      : frameCtx;
    if (!ctx.slowRender) {
      // Spine A (#387): dtSec + loop-accumulated ms replace Date.now().
      // Spine C (#389): forward motionSmoothing for critically damped heading.
      // Spine E: forward safeParticles as float particleCount for fade spawn/death.
      // Spine F (#392): forward shared world noise + domain offset.
      const updLp = {
        ...ctx.layoutParams,
        particleCount: ctx.safeParticles,
        maxParticles: ctx.caps?.maxParticles,
        motionSmoothing: ctx.motionSmoothing,
        noise: ctx.noise,
        noiseDomainOffset: ctx.noiseDomainOffset,
        // #509 phase 1 — last tick's MOD steering for this layer (undefined
        // = identity; particles.js defaults). Spread-only, never stored.
        modSteer: modSteerByLayer.get(layerId),
        // #509 phase 2 — the shared scent field (spread-only, never
        // stored). All organism layers deposit into and read one ground.
        scentField: sharedScent,
        ...(calm ? { calmFlight: true } : {}), // #2925 (spread-only, never stored)
        ...(roamsWide(ctx.layoutParams) ? { calmFlight: true, wideRoam: true } : {}), // #2926: eased pushes at its own speed
        // #1407 — the shared dish session (spread-only, never stored).
        // Armed once per swarm step; the pass runs inside the first
        // enrolled system's update.
        dishSession,
        // #1410 — the stillness flag (spread-only, never stored): the
        // deform step renders rest under reduced-motion.
        reducedMotion: !!ctx.reducedMotion,
        // #1412 — the governor's tier-2 shed for pigment exchange
        // (spread-only, never stored), computed per layer at the
        // swarmItems call site from the frame's governor state.
        pigmentShed: !!ctx.pigmentShed,
      };
      // K3 wiring — the GPU swarm shadow: one GPU step from this layer's pre-step state, compared after the JS step below.
      let shadowTok = null;
      if (
        liveSwarmGl &&
        !calm && // #2925: the kernel knows no eased push; the JS step flies these
        !(roamsWide(ctx.layoutParams) && !ctx.swarmGpu) && // #2926: nor the roam, so its shadow would compare two different flocks
        !swarmShadowDead &&
        (ctx.swarmGpu || gpuSwarmWanted(ctx.layoutParams, typeof window !== 'undefined' ? window : null))
      ) {
        try {
          if (!swarmShadow) swarmShadow = createGpuSwarmHost(liveSwarmGl());
          shadowTok = swarmShadow.pre(
            layerId,
            st.system,
            updLp,
            {
              attractor: ctx.attractor,
              canvasW: W,
              canvasH: H,
              loopTimeMs: ctx.loopTimeMs,
              seedOffsets: ctx.seedOffsets,
              slowRender: ctx.slowRender,
              noiseSeed: worldNoise ? worldNoiseSeed || 444 : null,
              dtSec: ctx.dtSec,
              law: ctx.law, // teamLab TL1.3 (#2734): the GPU kernel caps speed under the frame's law (u_maxSpeed)
            },
            { force: !!ctx.swarmGpu },
          );
        } catch (e) {
          swarmShadowDead = true; // fail soft: the JS swarm is the reference and never waits on the shadow
          console.warn('[gpuSwarm] shadow disabled for this session:', e && e.message ? e.message : e);
        }
      }
      // K3 takeover: the loop's `swarmGpu` input marker is the switch (recorded, so the take's header says the GPU ran). The kernel's
      // steering accelerations replace the JS force loop for an eligible layer; anything else runs the JS step as always.
      const gpuSeam = ctx.swarmGpu && shadowTok ? swarmShadow.seam(shadowTok) : null;
      st.system.update(
        gpuSeam ? { ...updLp, ...gpuSeam } : updLp,
        ctx.activeAssets,
        ctx.palette,
        ctx.seed,
        ctx.loopTimeMs,
        ctx.attractor,
        ctx.seedOffsets,
        ctx.dtSec,
        ctx.law, // teamLab TL1.3 (#2734): the frame's law — the cloud/moth speed and turn ceilings
      );
      if (shadowTok) swarmShadow.post(shadowTok, st.system);
      // #2153 — the hand pushes this system's marks: a pen-down frame in
      // marks mode deals its stroke as a current over the bodies (velocity
      // along the stroke's flow, gaussian falloff — engine/handTrack.mjs,
      // the culture hand's law on the live stage). Applied after the
      // update, outside the force loop, so the JS step and the GPU seam
      // receive it identically; a pure function of the recorded input and
      // the system's own state, so a take replays the push exactly. Inside
      // the !slowRender block: a held frame is a frozen picture and pushes
      // nothing.
      if (ctx.handPress) applyHandPress(st.system, ctx.handPress, frameCtx.dtSec);
      // CHOREO (#3060), garden law 14: the stage's wind, the same way and for the same reasons
      if (ctx.wind) carryFlock(st.system, ctx.wind, frameCtx.dtSec);
    }
  }

  function swarmItems(layerId, ctx) {
    const st = readySwarm(layerId, ctx);
    if (ctx.stepDue !== false) stepSwarm(layerId, st, ctx); // Beat clock BC5 (#2817): a frame between two fixed steps takes none
    const lead = ctx.lead || 0;
    // #2416 — the Look's slot↔tag bindings for the swarm's marks (null for Looks that declare none).
    const colorTargets = resolveColorTargets(
      getPreset(ctx.layoutParams.composition),
      ctx.activeAssets,
      ctx.palette.swatches?.length || 0,
    );
    const pace = fliesCalm(ctx.layoutParams) ? CALM_RATE : 1; // #2925: a velocity is per frame of the show (the lead, MOD), not of the half-rate clock
    let items = st.system.getItems(ctx.activeAssets).map((item) => {
      const swatches = ctx.palette.swatches || [];
      // #287 — grazers are stamped in the palette bg: the ACCUM
      // over-composite then erases beneath them (the deposit/erode loop).
      // The tint is stable per asset, so the atlas bakes the bg combo once.
      const bg = ctx.palette.bg;
      // Only a colour still on its dealt slot is re-aimed; mixed pigment is earned, not dealt.
      const dealtColor =
        colorTargets && item.color === swatches[item.colorSlot]
          ? swatches[targetSlot(colorTargets, item.asset?.id, item.colorSlot)]
          : item.color;
      const accent = item.graze
        ? bg
        : colorTargets
          ? targetAccent(colorTargets, item.asset?.id, swatches, swatches.indexOf(dealtColor))
          : swatches[(swatches.indexOf(dealtColor) + 3) % swatches.length] || swatches[0];
      const u = Number.isFinite(item.u) ? Math.min(1, Math.max(0, item.u)) : 0;
      const uScale = item.role === 'wing' ? 1 + u * 0.18 : 1;
      return {
        ...item,
        ...(pace !== 1 ? { vx: (item.vx || 0) * pace, vy: (item.vy || 0) * pace } : null),
        // Beat clock BC5 (#2817): drawn at the frame's own moment, `lead` of a step past the last one, along its velocity
        ...(lead !== 0 ? { x: item.x + (item.vx || 0) * pace * lead, y: item.y + (item.vy || 0) * pace * lead } : null),
        assetId: item.asset?.id,
        accent,
        color: item.graze ? bg : dealtColor,
        scale: item.scale * ctx.scaleMul * uScale,
        // #451 — pre-breath scale, carried through the same multipliers as
        // the live scale so it stays comparable; used only as the overlap
        // sort key below, never for drawing.
        baseScale: (Number.isFinite(item.baseScale) ? item.baseScale : item.scale) * ctx.scaleMul * uScale,
        alpha: Math.min(100, item.alpha + ctx.alphaBoost),
        u,
        seedOffset: item.seedOffset,
      };
    });
    // #451 — sort by baseScale (pre-#287-breath), not the live breathing
    // scale: two items whose live scales cross mid-breath used to swap
    // draw-order position every time they crossed, a one-frame z-fight with
    // no morph or chip click involved. Sorting on the stable, non-oscillating
    // size keeps stacking order settled unless the items' designed sizes
    // actually differ, or a placement rebuild changes them.
    if (!ctx.layoutParams.overlap) items = [...items].sort((a, b) => a.baseScale - b.baseScale);
    // #1202 — 4-state reflection on the organism path (was X-only stamp).
    // A legacy 'stamp' symmetry still reads as X here; normalize promotes
    // it to mirror:'x' for new documents.
    const stampState = ctx.layoutParams.symmetry === 'stamp' ? 'x' : ctx.layoutParams.mirror;
    if (ctx.caps.allowMirror) {
      // WEAVE DO2 (#2896, D1) — under the bands each copy paints right after its original; absent = appended, as before
      items =
        ctx.drawLaw === 1
          ? interleaveMirror(items, mirrorItems(items, stampState, W, H))
          : mirrorItems(items, stampState, W, H);
    }
    return items;
  }

  // #2168 — the moth builder is a rig builder now: it builds each formed moth's skeleton every frame as
  // the rig's rest shape and poses it through poseFigure; input.wantSkeletons (the ?debug=skeleton flag)
  // gates the debug publication downstream — the overlay reads getLastSkeletons().
  const creatures = createCreatureBuilder();
  const dishCreatures = createDishCreatureBuilder(); // #1634 slice 2: the second family's body, after the moths
  const cultureDishStage = createCultureDishStage(); // #2828 CULTURE takeover 1: physical dish creature when BC6 culture stamp is present
  const cultureMothStage = createCultureMothStage(); // #2829 CULTURE takeover 2: physical moth reading the shared CULTURE world
  const cultureBeastStage = createCultureBeastStage(); // #2830 CULTURE takeover 3: physical strandbeest reading the shared CULTURE world
  const spawnState = createCreatureSpawnState(); // #1694 slice 1: formation + spawn, owned by this resolver
  registerSpawnState(spawnState);
  const gardenTapper = createGardenTapper(); // GARDEN GD4 (#2840): the QUEEN's taps, owned by this resolver

  const gardenJudge = createGardenJudge(); // GARDEN GD7 (#2843): TASTE / LOIS / season / still, owned by this resolver
  const weave = createWeave(); // WEAVE (#2903): the strands' crossing, owned by this resolver
  function resolveLayers(input) {
    // teamLab TL1.2 / TL1.3 (#2733, #2734, R9) — the frame's motion law, once per resolve: the frame's own (input.motionLaw:
    // playback of a take on the live resolver) or the resolver's (the live law; a take's stamped law under verify). Every
    // law read below — the transition floors, the particle speed/turn ceilings, the GPU swarm's cap, the kineme-rate
    // ceiling — takes this one table, so a v0 take replays under v0 throughout.
    const frameLaw = isMotionLawVersion(input.motionLaw) ? lawFor(input.motionLaw) : resolverLaw;
    const frameDrawLaw = isDrawLawVersion(input.drawLaw) ? input.drawLaw : drawLaw; // WEAVE DO1: a played take's own
    const frameGarden = isGardenLawVersion(input.garden) ? input.garden : garden; // GARDEN GD1: a played take's own
    // GARDEN GD1 (#2837) — the oscillators count the frame clock's motionBeats (clock law v1); no v1 record = no garden.
    // CHOREO (#3060): from law 13 the garden counts the wind's own beats, which no sound route hurries
    const gardenClock = frameGarden >= IDLE_GARDEN_LAW ? windRecord(input.frameClock) : input.frameClock;
    const stageBeats = frameGarden >= 1 ? motionBeatsOf(gardenClock) : null;
    // a pool's own cycle is many bars long: in a loop capture it goes round and comes back
    const gardenBeats = stageBeats === null ? null : (gardenClock.loop?.beats ?? stageBeats);
    const gardenSecPerBeat =
      gardenBeats !== null && gardenClock.bpm > 0 && gardenClock.rateStep > 0
        ? 60 / (gardenClock.bpm * gardenClock.rateStep)
        : 0;
    let gardenStyleOf = null; // built once per resolve, when a layer first needs it
    const gardenJudged =
      gardenBeats !== null && frameGarden >= JUDGE_GARDEN_LAW
        ? gardenJudge.frame({ t: gardenBeats, season: input.season, still: input.gardenStill })
        : null; // GARDEN GD7 (#2843)
    // GARDEN GD8 (#2844) — the governor's relax rung (garden law 8+): the amplitude eases to the law's drift floor and
    // back, by motion beats; a seek (a step back, or past SEEK_BEATS) counts as no time
    gardenMoved = false;
    gardenMarks = [];
    let gardenRelaxMul = 1;
    if (gardenBeats !== null && frameGarden >= SHED_GARDEN_LAW) {
      const d = gardenRelaxAt === null ? 0 : gardenBeats - gardenRelaxAt;
      gardenRelaxP = gardenRelaxStep(
        gardenRelaxP,
        input.gardenShed?.relax === true,
        d >= 0 && d <= GARDEN_SEEK_BEATS ? d : 0,
        frameLaw,
      );
      gardenRelaxAt = gardenBeats;
      gardenRelaxMul = gardenRelax(1, { progress: gardenRelaxP }, frameLaw);
    }
    // GARDEN GD5 (#2841) — the couplings (garden law 5+): centre waves re-phase pools, lifecycle scales amplitude
    const gardenCoupled = gardenBeats !== null && frameGarden >= COUPLE_GARDEN_LAW;
    // GARDEN GD4 (#2840) — the QUEEN's taps this frame (garden law 4+): one per accent, one pool at a time in rotation
    const gardenTaps =
      gardenBeats !== null && frameGarden >= TAP_GARDEN_LAW ? gardenTapper.frame(gardenClock, input.beatDrive) : null;
    // WEAVE (#2903) — garden law 9+, on the bands (draw law 1): the strands cross in paint order, home by the phrase's end
    const weaving = gardenBeats !== null && frameGarden >= WEAVE_GARDEN_LAW && frameDrawLaw === 1;
    if (weaving) weave.frame({ t: gardenBeats, taps: gardenTaps, off: input.gardenShed?.weave === true });
    let weaveCtx = null; // layer id → what bandOf cannot read off an item, for the layers with a strand off home
    registerSpawnState(spawnState); // #1694 slice 1 — whichever resolver ran last owns the live channel (the getLastFrameMotion law)
    W = input.canvasW || CANVAS_W;
    H = input.canvasH || CANVAS_H;
    // #1841 — the loop's registered wet-field read (setLiveWetSampler
    // above) rides the dish session for this frame's steps; absent
    // (no loop), the dish resolves its medium from the enrolment
    // scalars as #1413 shipped.
    dishSession.wetSampler = liveWetSampler;
    const caps = getQualityCaps(input.quality || 'balanced');
    const pool = mergePool(ASSETS, input.customAssets || []);
    if (overlayRevSrc !== input.customAssets) {
      overlayRevSrc = input.customAssets;
      overlayRevs = new Map(
        (input.customAssets || [])
          .filter((a) => a && typeof a === 'object')
          .map((a) => [String(a.id), hashStr(String(a.svg || ''))]),
      );
    }
    // teamLab TL1.3 (#2734) — the kineme-rate ceiling binds on the driver clock (the renderer's clock caps the same way,
    // gl/kinemeRateAudio.mjs). v0's ceiling is the slider's own max (4), so a v0 frame's rate passes untouched.
    const driverSec = driverTimeSec(
      driverClock,
      input.loopTimeMs ?? 0,
      clampSpeed('kinemeRate', input.layoutParams?.kinemeRate ?? 1, frameLaw),
    );
    // Beat clock BC2a (#2814): under clock law v1 the CPU drivers, rhythm patterns and gaits count the frame clock's
    // motionBeats (the record rides the input, so a take replays it); v0 / no record: driverSec, exactly as before.
    const motionSec = motionSecOf(input.frameClock) ?? driverSec;
    // What drifts by the seconds (life drift, the warp, PHYLLO, air, washes) goes round and comes back in a loop capture.
    const round = input.frameClock?.loop ?? null;
    // MOTION (CHOREO #3060, engine/choreo/motionDial.mjs): the slow movers miss the time the dial held them back
    const movePace = input.choreo?.pace ?? 1;
    const lostMs = input.choreo?.lostMs ?? 0;
    const slowMs = round ? round.ms : (input.loopTimeMs ?? 0) - lostMs; // the loop's own count starts without them
    // #2104 step 4 — the frame's standing world, through the door once per resolve (the input
    // is recorded data on replay: an unrecorded or malformed world fails closed to none).
    // Only the boil binds here; the ground, finish and pattern/cell clocks read the world
    // from the scene contract the loop builds.
    const worldNow = sanitizeWorld(input.world);
    const worldBoilFps = worldNow?.boilFps ?? 0;
    // #2104 Q1 (ruled 2026-11-13) — the response of the style the standing world's chapter
    // stands on, resolved once per resolve beside the boil. A pure function of the recorded
    // world (its chapter) and the authored Canon data — no clock, no dice — so a take
    // replays under exactly the pull it was performed with. No world, a chapterless world
    // (the house world), or a memberless style all answer null: unmodulated, the dealt
    // amounts pass through the blend untouched.
    const frameStyleResponse = chapterStyleResponse(worldNow?.chapter);
    // #1923 — the quiet culture's field, read ONE-WAY by the marks' kineme (the last applied frame's; null = none)
    const cultureField = dishLife.field();
    // #1997 — the ferrofluid coupling's two reads, BOTH taken here, before any stage applies (the
    // dish's standing read discipline: published state, one frame behind):
    //   culture → fluid: the culture stage's publication from the last applied frame, handed to
    //     the fluid stage's apply at the bottom of this resolve (it biases the fluid's feed);
    //   fluid → culture: the fluid stage's published density from the last applied frame + this
    //     frame's stamped COUPLE dial, handed to the culture stage as its birth bias.
    // A frame without fluid input sets neither (the bias setter gets null: the culture's step
    // loop stays the pre-#1997 loop, number for number).
    const fluidCoupleField = dishLife.cultureField();
    lastDishCultureField = fluidCoupleField;
    lastDishLifeStage = dishLife;
    {
      // K1 slice 3c — births as data. A recorded list (input.dishBirthReplay) is applied in place of the bias; a
      // record request (input.dishBirthRecord) logs them. Both act only on a CHANGE of the input (the setters rebuild
      // state), and absent = off: the culture's step loop is then the pre-3c loop, number for number.
      const replayIn = Array.isArray(input.dishBirthReplay) ? input.dishBirthReplay : null;
      if (replayIn !== birthReplayIn) {
        dishLife.replayBirths(replayIn);
        birthReplayIn = replayIn;
      }
      const recordIn = input.dishBirthRecord === true && !replayIn;
      if (recordIn !== birthRecordIn) {
        dishLife.recordBirths(recordIn);
        birthRecordIn = recordIn;
      }
      lastDishBirths = recordIn ? dishLife.birthLog() : null;
    }
    {
      // K1 slice 3c — births as data. A recorded list (input.dishBirthReplay) is applied in place of the bias; a
      // record request (input.dishBirthRecord) logs them. Both act only on a CHANGE of the input (the setters rebuild
      // state), and absent = off: the culture's step loop is then the pre-3c loop, number for number.
      const replayIn = Array.isArray(input.dishBirthReplay) ? input.dishBirthReplay : null;
      if (replayIn !== birthReplayIn) {
        dishLife.replayBirths(replayIn);
        birthReplayIn = replayIn;
      }
      const recordIn = input.dishBirthRecord === true && !replayIn;
      if (recordIn !== birthRecordIn) {
        dishLife.recordBirths(recordIn);
        birthRecordIn = recordIn;
      }
      lastDishBirths = recordIn ? dishLife.birthLog() : null;
    }
    {
      const fStamped = input.dishFluid != null;
      const fDial =
        fStamped && input.dishFluidDial && typeof input.dishFluidDial === 'object' ? input.dishFluidDial : null;
      dishLife.setFluidBias(
        fStamped && dishFluid.publishedFluid.active ? dishFluid.publishedFluid.density : null,
        fDial ? fDial.couple : 0,
      );
    }
    // #1923 Phase 2 — the coupling read: this frame's dial (input.dishFieldCoupling), shed-folded by
    // the field stamp's own shed (the governor's CULTURE HELD reads as coupling 0 — the sheddable
    // admission), over the field stage's publication from the last applied frame. Inert (null)
    // unless the effective dial is up AND a field is published, so a frame without the coupling is
    // bit-identical to the pre-Phase-2 resolver. ONE object, every consumer: buildPlacements folds
    // it as scale (slice A) and the kineme ctx carries it as fieldBreath (slice B) — same dial,
    // same shed fold, same one-frame-behind publication.
    const couplingNow = effectiveCoupling(input.dishFieldCoupling, input.dishField?.shed);
    // #2152 slice 1 — the LIFE dial (input.dishFieldLife) is its own dial, shed-folded the same way; it reads the same field
    // publication, so either dial alone opens the one sampler and rides the one ctx ({ coupling, life, sampler }).
    const lifeNow = effectiveCoupling(input.dishFieldLife, input.dishField?.shed);
    // #2152 slice 3 — the cycle-roll ease rides the loop's recorded marker (dishFieldEase): a take from before it lacks the
    // key and replays with the roll as it was recorded.
    const fieldEase = input.dishFieldEase === 1;
    const fieldSamplerNow =
      couplingNow > 0 || lifeNow > 0 ? fieldSampler(dishFieldStage.publishedField, W, H, { ease: fieldEase }) : null;
    const cultureScale = fieldSamplerNow
      ? { coupling: couplingNow, sampler: fieldSamplerNow, ...(lifeNow > 0 ? { life: lifeNow } : {}) }
      : null;
    // One force seam slice 1 (docs/design/one-force-seam.md) — the ferrofluid's lean on the marks, order 2 after LIFE. It
    // reads the fluid plan from the last applied frame (the stage applies at the bottom of this resolve — the same
    // one-frame-behind publication the culture's fluid bias reads above). Inert (null) unless this frame stamps a fluid,
    // the plan is live, a magnet stands and PULL is up — so a frame without the ferrofluid is bit-identical. The live loop
    // stamps input.dishFluidMarks = 1 beside the fluid: a take recorded before the seam lacks it and replays unchanged.
    const fPlan = dishFluid.plan;
    const fluidDrift =
      input.dishFluid != null &&
      input.dishFluidMarks === 1 &&
      fPlan.active &&
      fPlan.density &&
      Array.isArray(fPlan.magnets) &&
      fPlan.magnets.length &&
      fPlan.dial &&
      Number(fPlan.dial.pull) > 0
        ? {
            density: fPlan.density,
            magnets: fPlan.magnets,
            pull: Number(fPlan.dial.pull),
            aspectHW: fPlan.aspectHW,
            W,
            H,
          }
        : null;
    // #2330 (gait M4) — the break-up's "strong here" (Matt's ruling on #2330): the same lean field, but where the frame
    // carries the recorded field (input.dishFluidCells) it reads THIS frame's cells, a pure function of the recorded
    // input — so a take restored mid-break (whose host-owned field the fluid snapshot cannot carry) breaks identically.
    const breakField =
      fluidDrift && isFluidCells(input.dishFluidCells)
        ? { ...fluidDrift, density: externalFluid(input).density }
        : fluidDrift;
    // #1923 Phase 2 slice D — the background consumer's read, taken HERE, at the one coupling read:
    // the dish-mean level of the same publication, under the same shed fold (it exists only under
    // cultureScale). It is published at the end of the resolve (getLastCouplingBackground) for the
    // loop, which owns the stage background and folds the hex it dealt. No resolved output changes:
    // the background is not a layer, and this channel is the slice's only resolver footprint.
    let couplingBackgroundRead = null;
    if (cultureScale && couplingNow > 0) {
      const mean = fieldMean(dishFieldStage.publishedField);
      if (mean) couplingBackgroundRead = { meanLevel: mean.level, coupling: couplingNow };
    }
    // #1574 — this frame's travel delta on the spine-A clock, measured once
    // for every layer (high-water: a rolled-back frame credits nothing).
    // slowRender frames advance the mark without travelling, so a freeze
    // never banks sim time and a thaw never lump-credits the frozen span.
    const travelNowMs = input.loopTimeMs ?? 0;
    const travelFrameMs = travelLastMs == null ? 0 : Math.max(0, travelNowMs - travelLastMs);
    const roamFrameMs = travelFrameMs * (input.coast ?? 1); // silence slows the roam too (gl/stageBreath.mjs)
    travelLastMs = travelLastMs == null ? travelNowMs : Math.max(travelLastMs, travelNowMs);
    // #1574 Q2 — the traveler budget's device class rides the same base:
    // input.travelIpadClass is a MACHINE key (stamped by liveLoop from the
    // device, recorded in a take's input log like every resolver input).
    // Absent — every take recorded before Q2 — it reads false (desktop
    // class), whose cap is the full placement cap: P1's behaviour exactly.
    const travelBase = input.slowRender
      ? null
      : {
          store: travelStore,
          frameMs: roamFrameMs,
          shed: !!input.travelShed,
          ipadClass: input.travelIpadClass === true,
        };
    // #1576 — P3's bases ride the same measured frame delta and the same
    // travel shed. The surge TRIGGER is an input signal: input.surgeTrigger,
    // which the Queen stamps (Q3, ruled by Matt 2026-10-20 — liveLoop stamps
    // her call from the recorded keeps ledger: the curation layer's M9
    // mechanic, hosted by the Director; no beat wiring, no perform control,
    // no surface). Absent — every take recorded before Q3 — and 0 on every
    // frame she does not call, the machinery is inert and frames are
    // bit-identical to pre-P3.
    const surgeBase = input.slowRender
      ? null
      : { store: surgeStore, frameMs: travelFrameMs, shed: !!input.travelShed, trigger: input.surgeTrigger ?? 0 };
    const parallaxBase = input.slowRender
      ? null
      : { store: parallaxStore, frameMs: roamFrameMs, shed: !!input.travelShed };
    const weightOverrides = input.assetWeightOverrides || {};
    const out = [];
    // #1469 — this frame's living-motion read, published at the end of the resolve (getLastFrameMotion).
    let frameKineme = null;
    let frameWind = null;
    let frameMarks = null;
    let frameCasts = null; // Casting C6 — this frame's casts, published at the end of the resolve (getLastCasts)
    const aliveIds = new Set();
    // #450 — every layer id present in the document, regardless of
    // visibility. See prune()'s warpPhase branch for why this differs
    // from aliveIds (visible-only).
    const documentIds = new Set(
      (input.layers || []).filter((l) => l && typeof l === 'object' && typeof l.id === 'string').map((l) => l.id),
    );

    // Spine F (#392): Single shared world noise owned by the resolver.
    const projectSeed = (input.seed ?? 0) >>> 0;
    if (!worldNoise || worldNoiseSeed !== projectSeed) {
      if (input.focusSwap && worldNoise) {
        // #425 — a layer focus swap changes the top-level seed (every layer
        // carries its own), but must not reseed the shared weather: adopt
        // the seed and keep the field. Genuine reseeds (shuffle) arrive
        // with focusSwap false and still recreate.
        worldNoiseSeed = projectSeed;
      } else {
        worldNoise = createNoise(projectSeed || 444);
        worldNoiseSeed = projectSeed;
        // #1415 — state purity rides the same genuine-reseed branch:
        // a new seed starts with an empty trail field (the focus-swap
        // adoption above keeps the ground, exactly as it keeps the
        // weather). The bake never needs this — its session is born
        // empty.
        clearDishTrails(dishSession);
      }
    }

    // #720 — default audio drive for DLA/Eden growth: the mean of the
    // Stimuli meter bands, read once per resolve. null when the bus is
    // silent — the engine's seeded baseline keeps the piece alive. This is
    // a default driver, not the mapping: the curator engine (#762) owns
    // which bands drive rate/branching and will drive growthRate/growthBranch
    // directly.
    let audioEnergy = null;
    const meterBands = readMeterBandLevels();
    if (meterBands) {
      let sum = 0;
      let n = 0;
      for (const v of Object.values(meterBands)) {
        if (Number.isFinite(v)) {
          sum += v;
          n++;
        }
      }
      if (n > 0) audioEnergy = Math.min(1, Math.max(0, sum / n));
    }

    // #1407 — arm the dish for this frame with the visible stack order
    // (the order the loop below resolves in). Arms only when at least two
    // enrolled strata have contacts on; otherwise every update below
    // stays bit-identical to the per-system engine.
    // K3 slice 2c — the recorded contact list for this frame's pass (null = the grid pass finds the pairs, as always). Set per
    // resolve so a stale list can never survive into a later frame; the pass consumes it once.
    lastDishSession = dishSession;
    dishSession.contactStamps = isContactStamps(input.dishContactStamps) ? input.dishContactStamps : null;
    const visibleLayers = (input.layers || []).filter((l) => l && typeof l === 'object' && l.visible !== false);
    const armTheDish = () =>
      armDish(
        dishSession,
        visibleLayers.map((l) => l.id),
      );
    armTheDish();

    // #1923 Phase 2 slice C — the pattern consumer's seam reads, computed lazily on the first pattern
    // layer and shared by every pattern layer this frame: the field's means (the drift-amplitude
    // bias) and a SNAPSHOT of its level grid (the TIDES bias). Both read the SAME publication
    // `cultureScale` was built from, in this same resolve — one dial, one shed fold (cultureScale is
    // null exactly when the effective coupling is 0 or no field is published, and the pattern bias
    // exists only under it), one frame behind. The snapshot is a copy on purpose: pattern textures
    // are drawn after this resolve returns, and the field stage applies (steps, in place) at the
    // bottom of it — a live reference would read the next generation.
    let patternMean;
    let patternMeanDone = false;
    let patternGrid;
    let patternGridDone = false;
    const patternMeanNow = () => {
      if (!patternMeanDone) {
        patternMeanDone = true;
        patternMean = cultureScale && couplingNow > 0 ? fieldMean(dishFieldStage.publishedField) : null;
      }
      return patternMean;
    };
    const patternGridNow = () => {
      if (!patternGridDone) {
        patternGridDone = true;
        patternGrid = cultureScale && couplingNow > 0 ? fieldLevelGrid(dishFieldStage.publishedField) : null;
      }
      return patternGrid;
    };

    // #2329 follow-up — what each construct wears THIS frame (the stamp, eased over one beat at every swap), stepped
    // once per frame before any layer deals; no stamp and nothing easing = null (the hard gate). CONSTRUCTS off /
    // collapsed: every construct is its tile, nothing eases.
    let gaitWorn = null;
    if (input.constructPieces) gaitWorn = gaitBlend.step(input.gaits, driverSec);
    else if (gaitBlend.size) gaitBlend.reset();
    // #2330 follow-up — every break-up wearer that stood on stage this frame (any layer): the rest are swept below
    const breakSeen = new Set();
    // #2327 — the shared piece cap: the creatures are appended AFTER the layers deal (below), so their count is taken
    // here, as the pure upper bound their builders give for this input, and counted against the constructs' budget.
    const creatureTaken = input.constructPieces
      ? (mothsAllowed(input) ? Math.max(mothItemBound(input), cultureMothItemBound(input)) : 0) +
        (dishAllowed(input) ? Math.max(dishCreatureItemBound(input, pool), cultureDishItemBound(input)) : 0) +
        cultureBeastItemBound(input, pool)
      : 0;
    // teamLab TL3.2 (#2740) — LIFECYCLE: the stage is told the frame once, before any layer deals. Its ghosts count against
    // the same piece budget the constructs and creatures share (what the creatures took is already subtracted). Off: the
    // stage is emptied (every citizen is its dealt self) and is never called again this frame.
    const lifecycleOn = input.lifecycle === true;
    if (lifecycleOn) {
      lifecycleStage.begin({
        loopMs: input.loopTimeMs,
        beatMs: input.beatMs,
        touch: input.lifecycleTouch,
        hand: input.lifecycleHand,
        regrow: input.stillness?.regrow, // TL8.2 (#2756): freed slots regrow sooner in stillness
        sweep: input.lifecycleSweep, // TL8.2: what a moving hand passes withers
        // TL3.3 (#2741) — the user lock. The ONE lock that governs which kind a mark is is HOLD (lockedParams.fieldForm over a
        // standing poem form, layoutSlice poemHeld: "locked against re-deals"); a touch's transform is a re-deal of that mark, so a
        // held layer's citizens are exempt. Read exactly as the layer's own locks are below (active layer: the top-level locks;
        // the rest: their snapshot). No other lockedParams key governs a mark's kind (count, scale, jitter… are geometry), so no
        // other lock exempts anyone.
        lockedLayers: (input.layers || [])
          .filter((l) => {
            if (!l || typeof l !== 'object' || l.visible === false) return false;
            const snap = input.layerSnapshots?.[l.id];
            const act = l.id === input.activeLayerId;
            const locks = act ? input.lockedParams : snap ? snap.lockedParams : input.lockedParams;
            const lp = act ? input.layoutParams : snap ? snap.layoutParams : input.layoutParams;
            return !!locks?.fieldForm && !!lp?.fieldForm;
          })
          .map((l) => l.id),
        budgetLeft: HIER_GLOBAL_BUDGET - creatureTaken,
        seed: input.seed,
      });
    } else if (lifecycleStage.size) lifecycleStage.reset();
    // teamLab TL4.2 (#2743) — TRAILS: the dial rides the input (a recorded take replays it) only while > 0; the governor's shed
    // rung is `trailsShed` (liveLoop, sceneContract.trailsShed). Off is an early return: the stage is emptied and never called.
    const trailsOn = Number.isFinite(input.trails) && input.trails > 0;
    if (trailsOn) {
      trailStage.begin({
        loopMs: input.loopTimeMs,
        beatMs: input.beatMs,
        amount: input.trails,
        shed: input.trailsShed === true,
      });
    } else if (trailStage.size) trailStage.reset();
    const gardenTrailsUp = input.gardenShed?.trails !== true; // GARDEN GD6 (#2842): GD8 sheds trails and bloom
    gardenTrails.begin({ t: gardenBeats, gardenLaw: frameGarden, trails: gardenTrailsUp });
    /** The swarms' shared fields, once per step, after every layer has stepped. */
    const tickSwarmFields = () => {
      // #2153 — the hand lays scent: a pen-down frame in scent mode deposits
      // at the fingertip into the one shared field, with the organisms' own
      // deposits, before the step — a pure function of the recorded input,
      // so a take replays the laying exactly.
      if (!input.slowRender && input.handScent) {
        sharedScent.deposit(input.handScent.x, input.handScent.y, HAND_SCENT_AMOUNT);
      }
      // #509 phase 2 — step the shared scent ONCE per tick, after every
      // layer's deposits landed. Skipped under slowRender (no updates ran, so
      // no deposits — stepping would decay a frozen field, same honesty as
      // the paused-tick rollback).
      if (!input.slowRender) sharedScent.step();
      // #1415 — tick the dish's trail substrate ONCE per tick, after
      // every layer has updated, on the same protocol as the scent step
      // above: deposits read post-integration positions, so the next
      // frame's force passes all read one uniform field. The bake driver
      // ticks once per step with the same call (bake = live arithmetic).
      if (!input.slowRender) tickDishTrails(dishSession);
    };
    /** What a content layer draws from this frame: its params, pool, palette, counts and seed. */
    const basisMade = new Map(); // layers whose basis the extra steps below already made
    /** CHOREO (#3060), garden law 14: the wind as one layer's flock or creatures feel it, or null. */
    const windOn = (layoutParams, layerId, seed) => {
      if (gardenBeats === null || frameGarden < FLOCK_GARDEN_LAW || input.slowRender || input.reducedMotion)
        return null;
      const { share, ...dials } = idleDials(layoutParams, input, layerId, frameStyleResponse);
      const gain = share * choreoGains(input.choreo, stageBeats).breeze;
      return {
        ...dials,
        gain,
        t: gardenBeats,
        secPerBeat: gardenSecPerBeat,
        seed: seed >>> 0,
        W,
        H,
        loud: input.choreo?.loud ?? 0,
      };
    };
    const layerBasis = (layer) => {
      if (basisMade.has(layer)) return basisMade.get(layer);
      const isActive = layer.id === input.activeLayerId;
      const snap = input.layerSnapshots?.[layer.id];
      const src = isActive
        ? {
            seed: input.seed,
            seedOffsets: input.seedOffsets,
            paletteId: input.paletteId,
            paletteOverrides: input.paletteOverrides,
            layoutParams: input.perfClampOverride
              ? { ...input.layoutParams, ...input.perfClampOverride }
              : input.layoutParams,
            caGrid: input.caGrid,
            enabledAssets: input.enabledAssets,
          }
        : snap || {
            seed: input.seed,
            seedOffsets: input.seedOffsets,
            paletteId: input.paletteId,
            paletteOverrides: input.paletteOverrides,
            layoutParams: input.layoutParams,
            caGrid: input.caGrid,
            enabledAssets: input.enabledAssets,
          };

      const layoutParams = { ...DEFAULT_LAYOUT_PARAMS, ...(src.layoutParams || {}) };
      // #1202 — mirror is a 4-state enum; 'off' is truthy, so compare explicitly.
      if (input.perfTier1 && layoutParams.mirror !== 'off') layoutParams.mirror = 'off';
      // #425 — life drift per layer (see applyLifeDrift): own base, own
      // lifeDrift, own locks — top-level for the active layer, the snapshot
      // for the rest. Life pauses the same two ways it used to: slowRender
      // (which folds !running) and batch exports.
      if (!input.slowRender && !input.batchPaused) {
        const locks = isActive ? input.lockedParams || {} : snap ? snap.lockedParams || {} : input.lockedParams || {};
        applyLifeDrift(layoutParams, locks, slowMs);
      }
      const palette = resolvePalette(src.paletteId, src.paletteOverrides, input.userPalettes);
      // #733 — shape mixer: normalized per-asset pick weights, live only
      // while the pool is exactly the on-chips' union (liveShapeLevels).
      const mixW = shapeMixWeights(liveShapeLevels(input.shapeLevels, src.enabledAssets));
      // #1694 slice 2 — the creature citizen is a pool member, never a placeable mark: excluded
      // here, by id, BEFORE the pool signature is computed, so placements, assetSig and the swarm
      // are exactly as they were before the citizen joined the pool. By id, not by category: a
      // user duplicate of the citizen is an ordinary mark and stays placeable.
      let activeAssets = pool
        .filter(
          (a) =>
            a.id !== CREATURE_ASSET_ID &&
            !POEM_ONLY_IDS.has(a.id) &&
            (NAMED_ONLY_IDS.has(a.id)
              ? !!(src.enabledAssets && src.enabledAssets[a.id])
              : !src.enabledAssets || src.enabledAssets[a.id]),
        )
        .map((a) => (weightOverrides[a.id] ? { ...a, weight: weightOverrides[a.id] } : a))
        .map((a) => (mixW && mixW[a.id] ? { ...a, mixWeight: mixW[a.id] } : a));
      // #564 — identity of the pool this layer actually draws: which assets,
      // at what weight, with what content. Computed BEFORE assetThin on
      // purpose: a governor shed is a different class of change (#564's
      // out-of-scope list) and must not fire a transition.
      const assetSig = activeAssets
        .map((a) => `${a.id}:${a.weight || ''}:${a.mixWeight || ''}:${overlayRevs.get(a.id) || 0}`)
        .join(',');
      if (input.assetThin && activeAssets.length > 1) {
        const ranked = [...activeAssets].sort((a, b) => getAssetCost(b) - getAssetCost(a));
        const drop = Math.max(1, Math.ceil(ranked.length * 0.25));
        const dropped = new Set(ranked.slice(0, drop).map((a) => a.id));
        activeAssets = activeAssets.filter((a) => !dropped.has(a.id));
      }
      const safeCount = clampCount(layoutParams.count, layoutParams.mirror, caps);
      // K3 cap ladder: a cloud swarm whose forces the GPU carries (the recorded swarmGpu marker) runs under the tier's GPU cap.
      const pCaps = particleCapsFor(caps, !!input.swarmGpu && !isOrganismMode(layoutParams.mode));
      const seasonLocks = (isActive ? input.lockedParams : snap ? snap.lockedParams : input.lockedParams) || null; // TL7.2 (#2750): a lock wins over the arc
      const askedParticles = Math.min(Math.max(0, layoutParams.particleCount || 150), pCaps.maxParticles);
      const safeParticles = composedParticles(askedParticles, {
        season: input.season,
        stillness: input.stillness, // TL8.2 (#2756): the two density leans add, under the one cap
        max: pCaps.maxParticles,
        locks: seasonLocks,
      });
      const seed = (src.seed ?? 0) >>> 0;
      const seedOffsets = src.seedOffsets ?? input.seedOffsets ?? null;
      return {
        id: layer.id,
        isActive,
        snap,
        src,
        layoutParams,
        palette,
        activeAssets,
        assetSig,
        safeCount,
        pCaps,
        seasonLocks,
        safeParticles,
        seed,
        seedOffsets,
      };
    };
    /** What a live swarm layer steps and draws under. */
    const swarmCtx = ({ id, layoutParams, palette, activeAssets, pCaps, safeParticles, seed, seedOffsets }) => ({
      mode: layoutParams.mode,
      wind: isLiveSwarmMode(layoutParams.mode) ? windOn(layoutParams, id, seed) : null,
      safeParticles,
      activeAssets,
      palette,
      seed,
      seedOffsets,
      layoutParams,
      caps: pCaps,
      scaleMul: input.scaleMul ?? 1,
      alphaBoost: input.alphaBoost ?? 0,
      slowRender: !!input.slowRender,
      swarmGpu: !!input.swarmGpu,
      attractor: input.attractor ?? null,
      phraseWrapGen: input.phraseWrapGen || 0,
      // Spine A (#387): dt clock + loop time replace Date.now().
      dtSec: input.dtSec ?? 1 / 60,
      loopTimeMs: input.loopTimeMs ?? 0,
      law: frameLaw, // teamLab TL1.3 (#2734): the speed/turn ceilings the swarm steps under (system.update, the GPU seam)
      drawLaw: frameDrawLaw, // WEAVE DO2 (#2896): the organism path's mirror under the bands
      // Spine C (#389): forward motionSmoothing.
      motionSmoothing: input.motionSmoothing ?? layoutParams.motionSmoothing,
      // #1410 — forward the stillness flag to the swarm update.
      reducedMotion: !!input.reducedMotion,
      // #1412 — the tier-2 pigment shed, from this frame's governor
      // state (doc.perfTier1 + quality, sceneContract's predicate).
      pigmentShed: dishPigmentShed({ perfTier1: !!input.perfTier1, quality: input.quality || 'balanced' }),
      // #2153 — the hand's marks press, forwarded from the recorded
      // input (the scent deposit reads input directly at its own seam;
      // the press acts inside the swarm update, which sees only ctx).
      handPress: input.handPress ?? null,
      // Spine F (#392): shared world noise + domain offset from seedOffsets.noise
      noise: worldNoise,
      noiseDomainOffset: (seedOffsets?.noise || 0) * 100,
    });
    // Beat clock BC5 (#2817): the fixed step. A frame that owes several takes all but the last here, every swarm layer in stack
    // order at each one (they share the dish, the scent and the trails), and the last one in the loop below.
    const swarmFrame = swarmOnFixedStep(input.frameClock?.law ?? 0)
      ? swarmClock.frame({
          dtSec: (input.dtSec ?? 1 / 60) * (input.coast ?? 1),
          loopTimeMs: input.loopTimeMs ?? 0,
          held: !!input.slowRender,
        })
      : null;
    if (!swarmFrame) swarmClock.reset();
    if (swarmFrame && swarmFrame.steps > 1) {
      const swarms = visibleLayers
        .filter((l) => l.type !== 'pattern' && !isFxLayer(l) && !isMathLayer(l))
        .map((l) => {
          const basis = layerBasis(l);
          basisMade.set(l, basis);
          return { id: l.id, basis };
        })
        .filter((l) => isLiveSwarmMode(l.basis.layoutParams.mode));
      for (let j = 0; swarms.length && j < swarmFrame.steps - 1; j++) {
        for (const l of swarms) {
          const ctx = { ...swarmCtx(l.basis), dtSec: SWARM_STEP_SEC, loopTimeMs: swarmFrame.timeOf(j) };
          stepSwarm(l.id, readySwarm(l.id, ctx), ctx);
        }
        tickSwarmFields();
        armTheDish();
      }
    }

    for (const layer of visibleLayers) {
      aliveIds.add(layer.id);
      // #1097/#1098 — a PATTERN track is not a KC track: it has no snapshot (the content path below
      // would draw a phantom copy of the active KC), so it resolves here, to its own block and the
      // ACTIVE palette. It is drawn by the renderer as one generated texture.
      if (layer.type === 'pattern') {
        // #1923 Phase 2 slice C — the coupling's pattern read, on the RESOLVED block only (the
        // patternAudio precedent: the stored layer.pattern is never written; at dial 0 the block
        // carries the very same object and no descriptor, so the frame is the pre-slice frame).
        // QUILT / GLYPH / PICTURE: DRIFT is an amplitude — the field's mean ACTIVITY scales it
        // (multiplicative, centred; dealt 0 stays 0). TIDES: the level snapshot rides as a
        // descriptor and the raster shifts each cell by the level under it. FIELD (a pan RATE),
        // REWRITE (a baked growth plan, an integer step clock) and BLOCKS (a still partition) have
        // no honest continuous axis and are never biased — the survey is in the slice's report.
        let patternBlock = layer.pattern;
        let patternCulture = null;
        if (cultureScale && layer.pattern) {
          const mode = layer.pattern.mode;
          if (mode === 'TIDES') {
            const grid = patternGridNow();
            if (grid) patternCulture = { coupling: couplingNow, grid };
          } else if (mode === 'QUILT' || mode === 'GLYPH' || mode === 'PICTURE') {
            const dealt = Number(layer.pattern.drift) || 0;
            if (dealt > 0) {
              const mean = patternMeanNow();
              if (mean) {
                const eff = Math.min(1, Math.max(0, dealt * culturePatternDriftFactor(mean.activity, couplingNow)));
                if (eff !== dealt) patternBlock = { ...layer.pattern, drift: eff };
              }
            }
          }
        }
        out.push({
          id: layer.id,
          isPattern: true,
          layer,
          pattern: calmPattern(patternBlock, input.calm),
          ...(patternCulture ? { patternCulture } : {}),
          // #2038 — the stratum's rotation detent rides only while
          // non-zero: the renderer turns the pattern's field texture by
          // it; an unrotated pattern's entry is exactly what it was.
          ...(stratumRotationOf(layer) ? { rotation: stratumRotationOf(layer) } : {}),
          palette: resolvePalette(input.paletteId, input.paletteOverrides, input.userPalettes),
          t: ((input.loopTimeMs ?? 0) - lostMs) / 1000,
          layerBlendMode: layer.layerBlendMode || 'normal',
          layerOpacity: layer.layerOpacity ?? 1,
          layoutParams: {},
          items: [],
        });
        continue;
      }
      if (isFxLayer(layer) || isMathLayer(layer)) {
        // #1010 — MATH tracks ride the same adjustment-layer fold as FX.
        // soloGrade marks a soloed MATH track: the renderer seeds its wrap
        // with neutral mid-grey so Matt sees the grade's contribution only.
        const slice = sliceStepFor(layer, input, travelFrameMs); // #2466
        out.push({
          id: layer.id,
          isFx: true,
          ...(slice ? { slice } : {}),
          isMath: isMathLayer(layer),
          layer: input.season ? seasonFx(layer, input.season) : layer, // TL7.2 (#2750): a standing bloom leans
          layerOpacity: layer.layerOpacity ?? 1,
          // #2038 — the stratum's rotation detent rides only while
          // non-zero: the wrap turns its effect field by it (seeded in
          // the rotated frame, rotated back on composite).
          ...(stratumRotationOf(layer) ? { rotation: stratumRotationOf(layer) } : {}),
          soloGrade: isMathLayer(layer) && (input.soloStash?.id === layer.id || layer.soloMix > 0),
        });
        continue;
      }
      const basis = layerBasis(layer);
      const {
        isActive,
        snap,
        src,
        layoutParams,
        palette,
        activeAssets,
        assetSig,
        safeCount,
        pCaps,
        seasonLocks,
        safeParticles,
        seed,
        seedOffsets,
      } = basis;

      // CHOREO (#3060), garden law 13: on the stage BREATH, DRIFT and LIFE are the breeze's dials, not three more waves
      const idle =
        frameGarden >= IDLE_GARDEN_LAW && gardenBeats !== null && !isLiveSwarmMode(layoutParams.mode)
          ? idleDials(layoutParams, input, layer.id, frameStyleResponse)
          : null;
      let items;
      if (isLiveSwarmMode(layoutParams.mode)) {
        items = swarmItems(layer.id, {
          ...swarmCtx(basis),
          ...(swarmFrame
            ? {
                stepDue: swarmFrame.steps > 0,
                lead: swarmFrame.lead,
                dtSec: SWARM_STEP_SEC,
                loopTimeMs: swarmFrame.timeOf(swarmFrame.steps - 1),
              }
            : null),
        });
      } else {
        // #720 — advance the growth tick for dla/eden layers. A mode, seed,
        // or spatial-offset change restarts the organism from its zygote.
        // Frozen in slowRender: stills stay deterministic, like the warp pin.
        let growthTick = 0;
        if (layoutParams.mode === 'dla' || layoutParams.mode === 'eden') {
          const gKey = [layoutParams.mode, seed, seedOffsets?.spatial || 0].join('|');
          let gt = growthTickByLayer.get(layer.id);
          if (!gt || gt.key !== gKey) {
            gt = { tick: 0, key: gKey, gen: 0 };
            growthTickByLayer.set(layer.id, gt);
          }
          if (!input.slowRender) {
            gt.tick++;
            // #2924 — under layout law 1 the form grows once and stands. Its places come from growthSpread.js, so the old
            // aggregate below has no say in it: its regrow would snap a grown coral back to its first cells.
            if (layoutParams.layoutLaw) forgetLifecycleState(layer.id);
            else {
              // #793 — biology: the policy may end this generation. The decision
              // is pure over the aggregate's vital signs; the regrow goes
              // through GrowthHooks (clear + tick reset → the zygote blooms
              // again on the next sample, same seed, same organism reborn).
              const policy = getBiologyPolicy();
              const agg = ensureAggregate(seed, layoutParams.mode, gt.tick, {
                growthRate: layoutParams.growthRate,
                growthBranch: layoutParams.growthBranch,
                audioEnergy,
                seedOffsets,
              });
              const stats = assessAggregate(agg);
              const decision = decideLifecycle(stats, policy.growth, gt.tick);
              if (decision.action === 'regrow') {
                GrowthHooks.clearGrowth(seed, layoutParams.mode, seedOffsets);
                gt.tick = 0;
                gt.gen++;
              }
              recordLifecycleState(
                layer.id,
                {
                  mode: layoutParams.mode,
                  gen: gt.gen,
                  tick: gt.tick,
                  cellCount: stats.cellCount,
                  oldestAge: stats.oldestAge,
                  meanAge01: stats.meanAge01,
                  decision: decision.action,
                  reason: decision.reason,
                },
                input.loopTimeMs,
              );
            }
          }
          growthTick = gt.tick;
        }
        // #1469 — capture the frame's living-motion read as the placements consume it: the first
        // layer (stack order) whose floor is alive supplies the kineme; wind comes from the first
        // resolved layer. Published at the end of the resolve (getLastFrameMotion).
        const kineme = livingMotion(
          layoutParams,
          seed,
          motionSec, // BC2a (#2814)
          W,
          H,
          input.slowRender,
          input.beatDrive,
          input.assetStill,
          input.reducedMotion,
          cultureField,
          cultureScale, // #1923 Phase 2 slice B — the same seam object: the breath driver reads it as ctx.fieldBreath
          worldBoilFps, // #2104 step 4: the world's boil binds the mark clock
          frameStyleResponse, // #2104 Q1: the standing style pulls the dealt amounts
          input.markLaw >= MARK_MOTION_LAW,
          calmShare(input, layer.id),
          input.frameClock?.loop,
        );
        if (idle) {
          if (kineme) {
            kineme.folded = true;
            if (frameGarden >= IDLE_GARDEN_LAW) kineme.amounts.pulse *= choreoGains(input.choreo, stageBeats).beat; // PULSE is the beat's: it gives way with the hits
          }
          Object.assign(idle, fieldBreathAt(cultureScale));
        }
        if (frameWind === null && Number.isFinite(layoutParams.wind)) frameWind = layoutParams.wind;
        if (frameKineme === null && kineme !== null) frameKineme = kineme;
        // Casting C4 (#2599) — CAST on: the layer's stage-A points → castStage → the cast buildPlacements deals around.
        // Held per layer (the cast is a pure function of its inputs; the hold only saves the recompute). Off → null,
        // and buildPlacements runs today's pipeline exactly.
        const cast = castForLayer({
          castOn: input.castOn === true,
          layoutParams,
          seed,
          seedOffsets,
          activeAssets,
          uploads: input.customAssets, // #2980
          library: pool,
          caps,
          canvasW: W,
          canvasH: H,
          hold: cacheFor(layer.id).castHold || (cacheFor(layer.id).castHold = {}),
          stamp: input.casts && typeof input.casts === 'object' ? input.casts[layer.id] : null,
          epoch: input.castRecast ? input.castRecast.epoch : 0, // C9 (#2604) — the QUEEN's recast count
          deal: input.castDeal, // the deal-on-enable slice (2728) — the loop's turn-on deal count; folds into the cast seed
          lockSlots: Array.isArray(input.castLocks) ? input.castLocks : null, // C9 — heroes the hand pinned
          steps: input.castSteps && typeof input.castSteps === 'object' ? input.castSteps : null, // C10 — TASTE's recorded steps
          mute: Array.isArray(input.castMute) ? input.castMute : null, // C11 — the Cast list's muted kinds
          lean: input.castLean && typeof input.castLean === 'object' ? input.castLean : null, // #2691 — hero-style weights
        });
        if (cast) (frameCasts || (frameCasts = {}))[layer.id] = { sig: cacheFor(layer.id).castHold.sig, cast };
        // C9 — the BASE cast is what is stamped (above); the stage draws it eased over one beat after a QUEEN recast.
        const stageCast = cast
          ? castEaseStep(cacheFor(layer.id).castEase || (cacheFor(layer.id).castEase = {}), cast, {
              sig: cacheFor(layer.id).castHold.sig,
              recast: input.castRecast || null,
              nowMs: input.loopTimeMs,
            })
          : null;
        items = buildPlacements({
          drawLaw: frameDrawLaw, // WEAVE DO1 (#2895)
          easedTiers: input.markLaw >= MARK_MOTION_LAW, // sizes stay whole while the tier count travels
          phylloSec: input.reducedMotion ? null : slowMs / 1000, // #2931: PHYLLO's slow drift, in minutes and not in beats
          cast: stageCast,
          layoutParams,
          seed,
          seedOffsets,
          activeAssets,
          uploads: input.customAssets, // #2980
          library: pool,
          palette,
          caGrid: src.caGrid ?? null,
          caps,
          canvasW: W,
          canvasH: H,
          scale: input.effectiveScale,
          scaleY: input.effectiveScaleY,
          alpha: input.effectiveAlpha,
          cache: cacheFor(layer.id),
          growthTick,
          audioEnergy,
          layerId: layer.id, // #1245 — unknown-sampler diagnostic key
          kineme,
          cultureScale, // #1923 Phase 2 — the coupling's scale fold (null unless the dial is up and a field is published)
          fluidDrift, // one force seam slice 1 — the ferrofluid's lean on the marks (null unless a fluid runs with a magnet)
          // #1574 — the travel input: the resolver's store + this frame's
          // spine-A delta + the governor's shed. Mode/leash/strength ride
          // layoutParams (recipe data); buildPlacements gates on them, so
          // a 'still' scene never steps the sim.
          travel: travelBase ? { ...travelBase, sceneId: layer.id } : null,
          // #1576 — P3's inputs: the resolver's surge/drift stores + this
          // frame's delta + the travel shed (+ the inert-by-default surge
          // trigger signal). Amounts ride layoutParams (recipe data);
          // buildPlacements gates on them, so an off scene never steps
          // either store.
          surge: surgeBase ? { ...surgeBase, sceneId: layer.id } : null,
          parallaxDrift: parallaxBase ? { ...parallaxBase, sceneId: layer.id } : null,
          // #2008 — the Riso field Look's breath channel: this layer's
          // breath state, advanced by the frame's recorded delta (0 on a
          // slowRender frame — a held frame holds the breath, the growth
          // deal) and driven by the recorded beat drive; no beat reads as
          // 0, the floor, so the field keeps breathing gently in silence
          // (#721). Handed in only when the layer's resolved Look is the
          // Riso field Look; buildPlacements ignores it otherwise.
          risoBreath:
            getPreset(layoutParams.composition).id === RISO_FIELD_LOOK_ID
              ? {
                  state: risoBreathStateFor(layer.id),
                  dtSec: input.slowRender ? 0 : (travelFrameMs * movePace) / 1000,
                  driver: Number.isFinite(input.beatDrive) ? input.beatDrive : 0,
                }
              : null,
          // #1183 — the ground: { dish, lean } when this layer leans on a PATTERN below it, else nothing (byte-identical).
          ...groundArgs({
            dish,
            layers: input.layers,
            layerId: layer.id,
            lean: layoutParams.groundLean,
            nudge: layoutParams.groundNudge,
            snap: layoutParams.groundSnap,
            W,
            H,
            seed,
            getPalette: () => resolvePalette(input.paletteId, input.paletteOverrides, input.userPalettes),
            tSec: slowMs / 1000,
          }),
          // #1183 weather — the air: { dish, air, airVeil } when an FX layer above carries haze and this
          // layer's WEATHER dial is up, else nothing (byte-identical). Same dish, same frame time.
          ...weatherArgs({
            dish,
            layers: input.layers,
            layerId: layer.id,
            air: layoutParams.weatherAir,
            W,
            H,
            seed,
            seedOffsets,
            tSec: slowMs / 1000,
          }),
          // #1183 rift — { rift } when an FX layer above carries a tear and this layer's RIFT dial is up, else nothing.
          ...riftArgs({ layers: input.layers, layerId: layer.id, rift: layoutParams[RIFT_KEY], W, H }),
          // #2474 dishMath — { dishMath } when a MATH layer above carries a declared op and this layer's MATH dial is up, else nothing.
          ...mathArgs({ layers: input.layers, layerId: layer.id, math: layoutParams[MATH_KEY] }),
        }).items;
        // Casting C11 (#2606) — the Cast list's MARKS count: the ordinary marks this layer placed (heroes ride h-keys, never p-keys).
        if (cast) (frameMarks || (frameMarks = {}))[layer.id] = items.filter((i) => i && /^p\d+-/.test(i.key)).length;

        // Spine F (#392): Live placement warp offset pass (loop-time nt).
        // Stills/renderFinal and slowRender pin nt to the seed slice, so golden
        // hashes remain deterministic while the live canvas breathes.
        if (layoutParams.displacement > 0) {
          const nowMs = input.loopTimeMs ?? 0;
          let wp = warpPhase.get(layer.id);
          if (!wp) {
            wp = { base: 0, lastMs: nowMs };
            warpPhase.set(layer.id, wp);
          }
          if (input.slowRender) {
            // #474 — a governor cut6/watchdog freeze is NOT a true pause:
            // liveLoop.mjs only rolls loopTimeMs back for `paused` (!running);
            // slowRender leaves it advancing in real wall-clock time while
            // this whole block sits skipped. Left alone, wp.lastMs would
            // still read the pre-freeze instant once the freeze lifts, so
            // the resuming frame's dSec would lump-sum-credit the entire
            // frozen span as warp progress in one jump. Pinning lastMs to
            // "now" on every frozen frame keeps that next dSec small and
            // ordinary — the same guarantee a true pause gets for free from
            // its rollback, without spending the noise-sampling cost below
            // on frames nothing is presenting anyway.
            wp.lastMs = nowMs;
          } else {
            // #432 — nt0 is a FIXED per-seed reference (no longer noiseSpeed-
            // scaled: that let even the "pinned" baseline shift when speed
            // changed). The live phase is accumulated incrementally below
            // (integral of noiseSpeed over each frame's own dt) instead of
            // speed × absolute session time — the old form meant any speed
            // change (drift ticks it every 80ms, the slider, voice MIX)
            // jumped the phase by an amount that grew the longer the tab
            // stayed open, since the same small Δspeed multiplied an
            // ever-larger elapsed-time term. Accumulating means a speed
            // change only affects the phase's rate from that point on.
            const nt0 = (seed & 0xffff) * 0.02;
            const dSec = Math.max(0, nowMs - wp.lastMs) * 0.001;
            // Hitch fix — noiseSpeed drift is a smooth rate modulation,
            // not a quantized geometry param. Base noiseSpeed stays stable
            // for the cache; the drift adds to the warp phase rate.
            const driftNs = layoutParams.lifeDriftOffset?.ns ?? 0;
            wp.base += dSec * movePace * ((layoutParams.noiseSpeed ?? 0.5) + driftNs);
            // #460 — high-water mark, not a raw assignment: a backward jump
            // (a rejected/rolled-back frame, #421-style) must not walk
            // lastMs down to match. Without this, the clamp above correctly
            // refuses to rewind wp.base on THAT call, but lastMs still drops
            // to the lower value -- so once the clock climbs back past the
            // old high point, the next call's dSec is measured from the
            // lower dropped-to point instead of from where real progress
            // last actually happened, over-crediting elapsed time by the
            // size of the dip. A sustained pause re-ticks buildFrame every
            // frame with jittery clampedDtMs (liveLoop.mjs, [8,50]ms,
            // tracks real wall-clock frame timing), so this repeats every
            // tick the jitter dips below the high point -- a slow leak, not
            // a one-time bounded error.
            wp.lastMs = Math.max(wp.lastMs, nowMs);
            // A loop capture: the warp leaves from where it stood on the first frame, and comes back there.
            if (round) {
              const from = ((round.anchor.warp ??= {})[layer.id] ??= wp.base);
              wp.base = from + ((round.ms - round.anchor.ms) / 1000) * ((layoutParams.noiseSpeed ?? 0.5) + driftNs);
            }
            const noiseFreq = layoutParams.noiseFreq ?? 0.005;
            const displacement = layoutParams.displacement;
            const domainOffsetX = (seedOffsets?.noise || 0) * 100;
            const domainOffsetY = (seedOffsets?.noise || 0) * 100;
            const isLayersMode = layoutParams.mode === 'layers';

            items = items.map((it, k) => {
              const band = isLayersMode ? (it.index ?? k) % 5 : 0;
              // bandMult is time-invariant, so scaling the already-accumulated
              // phase by it is exactly the integral of (speed * bandMult) dt.
              const bandMult = isLayersMode ? 0.4 + band * 0.25 : 1;
              const ntLive = nt0 + nodePhase(wp.base * bandMult, it);
              const curDx =
                worldNoise.fBm3D(it.x * noiseFreq + domainOffsetX, it.y * noiseFreq + domainOffsetY, ntLive, 3) *
                displacement;
              const curDy =
                worldNoise.fBm3D(
                  it.x * noiseFreq + 200 + domainOffsetX,
                  it.y * noiseFreq + 200 + domainOffsetY,
                  ntLive + 100,
                  3,
                ) * displacement;
              const baseDx =
                worldNoise.fBm3D(it.x * noiseFreq + domainOffsetX, it.y * noiseFreq + domainOffsetY, nt0, 3) *
                displacement;
              const baseDy =
                worldNoise.fBm3D(
                  it.x * noiseFreq + 200 + domainOffsetX,
                  it.y * noiseFreq + 200 + domainOffsetY,
                  nt0 + 100,
                  3,
                ) * displacement;
              return {
                ...it,
                x: it.x + (curDx - baseDx),
                y: it.y + (curDy - baseDy),
              };
            });
          }

          // Hitch fix — apply life-drift as smooth post-geometry offsets.
          // The base jitter/displacement/noiseSpeed in layoutParams stay
          // stable (geometry cache holds); the drift wobble is continuous.
          const drift = layoutParams.lifeDriftOffset;
          if (!idle && drift && (drift.j || drift.d)) {
            items = items.map((it, k) => {
              let dx = 0,
                dy = 0;
              if (drift.j) {
                dx += (hash01(k) - 0.5) * drift.j;
                dy += (hash01(k + 7919) - 0.5) * drift.j;
              }
              if (drift.d) {
                // Subtle additional wobble; base displacement is in geometry.
                dx += (hash01(k + 104729) - 0.5) * drift.d * 0.3;
                dy += (hash01(k + 104729 + 7919) - 0.5) * drift.d * 0.3;
              }
              return dx || dy ? { ...it, x: it.x + dx, y: it.y + dy } : it;
            });
          }
        }
      }
      items = (items || []).filter((it) => it && it.assetId);
      // GARDEN GD1 (#2837) — the oscillators move the whole wearer, before constructs expand into pieces (G25: the gait
      // animates the parts inside the move). Off, before the fade-in, in a swarm (physics, C7) or with no style pool
      // moving: the very same array.
      if (gardenBeats !== null && !isLiveSwarmMode(layoutParams.mode)) {
        if (!gardenStyleOf) {
          const byId = new Map(pool.map((a) => [String(a.id), a]));
          gardenStyleOf = (it) => assetStyle(byId.get(String(it.assetId)));
        }
        const gardenCouplings = gardenCoupled
          ? gardenCouplingFrame(gardenCoupling, {
              t: gardenBeats,
              layerId: layer.id,
              items,
              W,
              H,
              law: frameLaw,
              secPerBeat: gardenSecPerBeat,
              waves: gardenWaves,
              lookBack: frameGarden >= WATER_GARDEN_LAW,
              water: frameGarden < WATER_GARDEN_LAW ? null : gardenWaterFromStamp(input.gardenWater), // #2986: read at the marks by the loop, so a take has its own
              lifecycle: lifecycleOn ? lifecycleStage.stateOf : null,
              ...(gardenRelaxMul !== 1 ? { amp: { relax: gardenRelaxMul } } : {}), // GARDEN GD8 (#2844)
            })
          : null;
        const gardenOpts = {
          t: gardenBeats,
          seed,
          W,
          H,
          styleOf: gardenStyleOf,
          secPerBeat: gardenSecPerBeat,
          law: frameLaw,
          judge: gardenJudged ? gardenJudged.layer(layer.id) : null, // GARDEN GD7 (#2843)
          gardenLaw: frameGarden, // GARDEN GD2 (#2838): law 2 adds follow; a law-1 take replays oscillators only
          taps: gardenTaps, // GARDEN GD4 (#2840)
          couplings: gardenCouplings, // GARDEN GD5 (#2841)
          layerKey: layer.id,
          choreo: input.choreo, // #3060: what was asked for (choreo/score.mjs)
          ...(idle ? { idle } : {}),
        };
        const gardenPlaced = items;
        const gardenPosed = moveStage(gardenPlaced, gardenOpts);
        // #3023: where FIT has brought marks together, the garden moves them less, or they would part again
        const gardenHeld = holdFitItems(gardenPlaced, gardenPosed, cacheFor(layer.id).fitted);
        if (gardenPosed !== gardenPlaced) gardenMoved = true; // GARDEN GD8
        if (frameGarden >= WATER_GARDEN_LAW && gardenCoupled && gardenPosed !== gardenPlaced) {
          // where the layer's own ROTATE (below) will stand it, and how far it turned: the push is turned back by it
          const turn = stratumRotationOf(layer);
          for (const it of gardenHeld) {
            const style = it.key === undefined || it.key === null ? null : gardenStyleOf(it);
            if (!style) continue;
            const at = turn ? rotatePoint(it.x, it.y, W / 2, H / 2, turn) : it;
            gardenMarks.push({ id: `${layer.id}|${it.key}`, x: at.x, y: at.y, style, ...(turn ? { turn } : {}) });
          }
        }
        // GARDEN GD6 (#2842): tag the moving marks (a trail, and bloom for the glow pass)
        items = tagGardenMotion(gardenPlaced, gardenHeld, {
          ...gardenOpts,
          trailsLaw: TRAILS_GARDEN_LAW,
          bloom: input.gardenShed?.bloom !== true,
          trails: gardenTrailsUp,
        });
        // WEAVE (#2903) — each mark's shift, read off the placed marks and carried on the item; the order itself is set at
        // the end of the resolve, so nothing that reads the list by index sees it. Multiply has no order: overprint skips.
        if (weaving && layoutParams.overlapMode !== 'overprint') {
          const cast = frameCasts?.[layer.id]?.cast;
          const ctx = {
            poemLeads:
              layoutParams.fieldForm?.register === 'plate' ||
              !!cast?.heroes?.some((h) => h.slot === cast.lead && h.kind === 'type'),
          };
          const shifts = weave.shifts(layer.id, gardenPlaced, {
            t: gardenBeats,
            seed,
            W,
            H,
            styleOf: gardenStyleOf,
            ctx,
          });
          if (shifts) {
            items = items.map((it, i) => (shifts[i] ? { ...it, weave: shifts[i] } : it));
            (weaveCtx || (weaveCtx = {}))[layer.id] = ctx;
            gardenMoved = true; // GARDEN GD8's sensor: a weave is garden work the governor can shed
          }
        }
      }
      if (input.season) {
        // TL7.2 (#2750): marks and swarm read the leaned swatch weights, mark by mark
        items = seasonItems(items, {
          season: composedSeason(input.season, input.stillness), // TL8.2 (#2756)
          palette,
          seed,
          swarm: isLiveSwarmMode(layoutParams.mode),
          bound: !!resolveColorTargets(
            getPreset(layoutParams.composition),
            activeAssets,
            palette.swatches?.length || 0,
          ),
          locks: seasonLocks,
        });
      }
      // #2010 P4 (D3, ruled 2026-11-06) — a HELD poem is terrain to the dish's culture, armed or not: the locked-element
      // law the culture already honours (isTerrain reads `held`). The flag is stamped on copies, only while the hold
      // stands (lockedParams.fieldForm, read exactly as this layer's own locks are above) — an unheld poem's items are
      // the buildPlacements objects untouched.
      const poemLock = (isActive ? input.lockedParams : snap ? snap.lockedParams : input.lockedParams)?.fieldForm;
      if (poemLock && src.layoutParams?.fieldForm)
        items = items.map((it) =>
          typeof it.key === 'string' && it.key.startsWith('field-') ? { ...it, held: true } : it,
        );
      // Item-morph trigger signature: the fields that used to drive
      // the pixel crossfade (mode/behave/asset-set; palette left it, #622), scoped per
      // layer. Deliberately excludes seed — a SHUFFLE re-roll has never
      // dissolved, chip clicks are the only trigger.
      //
      // #455 — also deliberately excludes paletteOverrides. During an auto
      // voice/preset MIX, resolveLiveRenderState() (voices.js) lerps bg/ink/
      // swatches at full per-frame precision for Spine D's live GPU tint, so
      // paletteOverrides differs on essentially every frame for the whole
      // MIX duration. Including it here meant morphState.set() re-fired
      // every frame: planMorph replanned O(n^2) per frame, and startMs
      // reset each time so raw stayed ~0 and items presented the from-pose
      // for the entire MIX, landing all at once when it finally stopped
      // changing. The continuously-lerped override values were never meant
      // to be a transition trigger in their own right.
      // #622 — and paletteId is out of the sig too. A palette press alters no
      // position, scale, asset or count, only colours; since #564 the morph
      // is a scale swap, so a palette press made every node shrink to zero
      // and regrow over the MIX. Palette changes must never touch scale.
      // Known interim: nothing else eases a BARE palette press (the lerp in
      // resolveLiveRenderState runs only inside a voice MIX, and the pixel
      // dissolve backs only manual scrub), so the colours now cut in one
      // frame. The colour transitions are the Sleight v2 modes (#624 WASH,
      // #625 INJECT); do not paper over the cut by putting paletteId back.
      // #471 — seed rides the sig too, per Matt's mechanism-A pick: EVOLVE's
      // seed target used to write `seed + 1` directly with no morph
      // anywhere (buildPlacements/liveResolve recompute on the spot, every
      // item's position AND asset-cell assignment re-rolling in one
      // frame). Folding seed into morphSig routes every seed change
      // through the same blendItems/morphEase glide the mode/behave/
      // palette/asset-set fields already get — one canonical transition
      // path instead of seed being the one pure-snap field. This also
      // means a manual seed edit or +1 now eases the same way; that's the
      // mechanism's own named tradeoff, not an oversight.
      // #564 — assetSig replaces the old enabled-id join: same trigger for
      // enable/disable (the pool is already filtered by enabledAssets), plus
      // the weight and SVG-content edits the id set alone could not see.
      // #564 — mirror / symmetry double or halve the presented item list (the
      // stamp pass that appends the mirrored copies), and the loop's slider springs pass
      // booleans + strings through raw, so a press used to pop half the nodes
      // in or out at full size. They ride the sig so it goes through the scale
      // swap instead. Read from src.layoutParams (what the player authored),
      // NOT the local layoutParams: that one is already clamped by the
      // governor (`perfTier1 && mirror -> false`, above), and a perf-tier
      // drop is the same class of change as an assetThin shed — it must not
      // spend a MIX-long swap wave on top of the load that caused it.
      // #1202 — mirror is a 4-state string now; a legacy boolean still reads
      // (true → 'x'), and an unset mirror hashes as 'off' like before.
      const srcMirror = src.layoutParams?.mirror;
      const [offSpatial, offNoise] = [seedOffsets?.spatial || 0, seedOffsets?.noise || 0];
      const morphSig = [
        layoutParams.mode,
        layoutParams.behave,
        seed,
        assetSig,
        srcMirror === true ? 'x' : typeof srcMirror === 'string' ? srcMirror : 'off',
        src.layoutParams?.symmetry ?? 'none',
        // #2927 — a tap on the lit tile (varyLayout) deals new places, and the marks glide there. It writes one value to both streams,
        // and that tells it apart from a re-roll of a single stream (#305), which snaps in old takes and replays that way.
        ...(layoutParams.layoutLaw || (offSpatial && offSpatial === offNoise) ? [`${offSpatial}:${offNoise}`] : []),
        // #2931 — another PHYLLO head, or its drift switched on or off, is another set of places: the marks glide there
        ...(layoutParams.phylloForm ? [layoutParams.phylloForm] : []),
        ...(layoutParams.mode === 'fill' && layoutParams.fillShape ? [layoutParams.fillShape] : []), // #2980: another shape, another set of places
        ...(layoutParams.mode === 'totem' ? [layoutParams.fillShape ?? '', layoutParams.totemSense ?? ''] : []), // #3022: and so does TOTEM
        ...(layoutParams.phylloDrift > 0 ? ['drift'] : []),
        // a Look dealt at once (gl/lookDeal.mjs): the same mode with other marks glides too. Older takes carry no number.
        ...(input.lookDeal?.[layer.id] ? [`look${input.lookDeal[layer.id]}`] : []),
      ].join('|');
      // #1411 — coalescence: the swarm system's composed merge fields
      // ride the resolved layer (key present only while pairs actually
      // merge, so an unmerged layer's contract is exactly what it was).
      const coalesce = isLiveSwarmMode(layoutParams.mode) ? coalescenceFields(swarmState.get(layer.id)?.system) : null;
      // #2038 — per-stratum rotation, applied LAST, over the stratum's
      // finished items: the whole stratum turns rigidly about the stage
      // centre (positions rotate; each mark's own angle advances by the
      // detent). Everything upstream — the deal, the dish, patches,
      // morphs — computes in the stratum's own frame exactly as before;
      // a rigid turn preserves every pairwise relation they settled.
      // The coalescence fields turn with the marks they fuse. At detent
      // 0 (the absence state) both pass through untouched — the same
      // array references, the same contract, the same hash.
      // #2327 — constructs as live pieces. Gated by `input.constructPieces` (absent = off = the SAME array, so today's
      // render is today's): a construct's flat tile deals as its pieces, parent-transformed, resting exactly where the
      // tile draws. Matt's ruling (2026-11-18): AT REST a construct stays its tile, so it deals pieces only for a `moving`
      // source — none is passed until gait M3/M4, so every construct draws as its tile. The rotation turns all alike.
      // #2329 — gait M3: a construct whose assigned gait moves (the recorded `input.gaits` stamp) deals as pieces and
      // its pieces wear the gait's drivers; no stamp, or only `still`, passes no `moving` (the same array as before).
      // #2330 — gait M4: where the ferrofluid is strong at a construct wearing a moving gait (fluidDrift: the recorded
      // field over the matter floor, a magnet standing, PULL up, under dishFluidMarks), its pieces release in the gait's
      // order and scatter; when the field leaves they rejoin by the gait's ease and path. Breaking or rejoining counts as
      // `moving`. No field and nothing breaking → the very same options as before (the hard gate).
      // #2329 follow-up — the gait each construct wears is the frame's eased one (gaitWorn); #2327 — the creatures'
      // items count against the same piece budget (`taken`).
      if (input.constructPieces) {
        const gaitStage = gaitWorn
          ? gaitStageOptionsFor(gaitWorn, {
              driverSec,
              beatPos: gaitBeatOf(input.frameClock), // BC0 (#2812) / BC2a (#2814): v1 motionBeats, v0 beatPos
              seed,
              canvasW: W,
              canvasH: H,
              feel: input.gaitFeel ?? 0, // #2827: absent (every take before it) = the gait alone
            })
          : null;
        let stageOpts = gaitStage || {};
        const breakPrefix = `${layer.id}|`;
        if (breakField || gaitBreak.size) {
          const keyOf = (it) => (it && it.key != null ? `${breakPrefix}${it.key}` : null);
          stageOpts = {
            moving: (it) => {
              const k = keyOf(it);
              if (k) breakSeen.add(k);
              return (
                !!(gaitStage && gaitStage.moving(it)) ||
                (k !== null && gaitBreak.has(k)) ||
                // Rebuild B4 (#2633, Matt's Option A) — a library mark with a committed rebuild breaks up while the
                // field signal stands at its centre (the same signal a construct's gait waits for); at rest it is its tile.
                rebuildSignalAt(REBUILD_SOURCE, breakField, it)
              );
            },
            pose: (marks, pieces, tile, slot) => {
              const posed = gaitStage ? gaitStage.pose(marks, pieces, tile, slot) || marks : marks;
              const k = keyOf(tile);
              if (!k) return posed;
              return gaitBreak.pose(k, {
                marks: posed,
                rest: marks,
                depths: pieces.map((p) => p.depth | 0),
                tile,
                field: breakField,
                gait:
                  gaitWorn && gaitWorn.has(tile.assetId)
                    ? gaitWorn.get(tile.assetId).gait
                    : rebuildGaitFor(REBUILD_SOURCE, tile.assetId), // Rebuild B4 — the one fixed default gait
                bpm: gaitWorn && gaitWorn.has(tile.assetId) ? gaitWorn.get(tile.assetId).bpm : null,
                driverSec: motionSec, // BC2a (#2814)
                seed,
              }).marks;
            },
          };
        }
        items = constructPieceItems(items, {
          enabled: true,
          recordOf: (id) => HOUSE_CONSTRUCT_RECORDS.get(id) || REBUILD_SOURCE.recordOf(id), // B4 (#2633): a rebuilt mark's pieces
          taken: creatureTaken,
          ...stageOpts,
        });
      } else if (gaitBreak.size) gaitBreak.reset(); // CONSTRUCTS off / collapsed: every construct is its tile again
      const rotation = stratumRotationOf(layer);
      out.push({
        id: layer.id,
        layoutParams,
        palette,
        items: rotation ? rotateItems(items, W, H, rotation) : items,
        safeCount,
        morphSig,
        morphSeed: seed,
        layerBlendMode: layer.layerBlendMode || 'normal',
        layerOpacity: layer.layerOpacity ?? 1,
        layer,
        ...(rotation ? { rotation } : {}),
        ...(coalesce && coalesce.length
          ? { coalesce: rotation ? rotateFields(coalesce, W, H, rotation) : coalesce }
          : {}),
      });
    }
    // #2330 follow-up — a break-up wearer that did not stand on stage this frame (its construct gone, its layer deleted
    // or hidden) leaves the fold, every frame, so the snapshot never carries a dead key
    if (gaitBreak.size) gaitBreak.sweep('', breakSeen);
    const content = out.filter((e) => !e.isFx);
    const toNorm = (it) => ({ x: (Number(it.x) || 0) / W, y: (Number(it.y) || 0) / H });
    // #343 / Spine F: MOD reads the source's motion (position + velocity).
    // Both cloud and organism tracks provide real vx/vy for motionMetrics.
    const toNormVel = (it) => ({ ...toNorm(it), vx: Number(it.vx) || 0, vy: Number(it.vy) || 0 });
    // `x || 0.16` would floor a real 0 (the slider's own "off" position) back
    // up to 0.16 — 0 is falsy, not just absent. Only fall back when the value
    // truly isn't a number.
    const patchStrength = (patch) => {
      const n = Number(patch.strength);
      return Number.isFinite(n) ? n : 0.16;
    };
    content.forEach((e) => {
      const patch = e.layer?.patch;
      // #509 phase 1 — steering only lives while a MOD patch points at a
      // live target: anything else (off/field/feed/unpointed) clears it so
      // no stale bend survives a mode change or hide.
      if (!patch || !patch.to || patch.mode !== 'mod') {
        modSteerByLayer.delete(e.id);
        if (!patch || !patch.to) return;
      }
      if (!patch || !patch.to) return;
      // #457 — patch.to is a stable layer id (layersSlice.js validates
      // it); resolve the source by id against THIS frame's content list,
      // not by ordinal. Hide/solo/reorder/remove of some OTHER layer
      // never changes which layer this patch targets.
      if (patch.mode === 'field' || patch.mode === 'feed') {
        // #822 — a missing or hidden partner is not a partner. Do not
        // slotFor() a ghost id (that invents a delay slot) and do not hop.
        const src = content.find((c) => c.id === patch.to && c.id !== e.id);
        if (!src) return;
      }
      if (patch.mode === 'field') {
        const src = content.find((c) => c.id === patch.to);
        // #1307 — column loop (was: toNorm maps ×2 + applyField map + item
        // map). Mutates e.items in place; e.items is reassigned to itself to
        // keep the old postcondition (always an array after this branch).
        const items = e.items || [];
        // #507 — mean presented hop (post-clamp px); the diagnostic line.
        const pullPx = resolveFieldItems(
          items,
          src?.items || [],
          { mode: 'field', from: slotFor(patch.to), to: slotFor(e.id), strength: patchStrength(patch) },
          W,
          H,
        );
        e.items = items;
        recordPatchSample(e.id, { mode: 'field', strength: patchStrength(patch), pullPx });
      } else if (patch.mode === 'feed') {
        const src = content.find((c) => c.id === patch.to);
        // #1307 — column loop (was: pts toNorm map + applyFeed map + item
        // map). Null field = no delay history, the old applyTo short-circuit.
        const items = e.items || [];
        const amt = patchStrength(patch) * 0.05;
        const from = slotFor(src.id);
        const field = feedLive.delay.hasHistory(from) ? feedLive.delay.field(from) : null;
        // #507 — same accumulation shape as FIELD (mean post-clamp hop px).
        const pullPx = resolveFeedItems(items, field, { mode: 'feed', from, to: slotFor(e.id), strength: amt }, W, H);
        e.items = items;
        recordPatchSample(e.id, { mode: 'feed', strength: patchStrength(patch), pullPx });
      } else if (patch.mode === 'mod') {
        const src = content.find((c) => c.id === patch.to);
        const metrics = motionMetrics((src?.items || []).map(toNormVel));
        const knobs = applyMod({ glow: 0, fade: 0, displace: 0 }, metrics, {
          mode: 'mod',
          from: slotFor(patch.to),
          to: slotFor(e.id),
          strength: patchStrength(patch),
        });
        // #509 phase 1 — steer the NEXT tick (see modSteerByLayer): the
        // force pass already ran this tick, so these multipliers land in the
        // following update spread — one frame of lag, same as FEED's delay.
        modSteerByLayer.set(e.id, { ali: knobs.ali, coh: knobs.coh, sep: knobs.sep });
        // #507 — MOD diagnostic rides the same knobs + metrics (no new math).
        recordPatchSample(e.id, {
          mode: 'mod',
          strength: patchStrength(patch),
          speed: metrics.speed,
          agitation: metrics.agitation,
          glow: knobs.glow,
          fade: knobs.fade,
          displace: knobs.displace,
        });
        e.items = (e.items || []).map((it) => ({
          ...it,
          scale: (Number(it.scale) || 1) * (1 + knobs.glow * 0.35),
          alpha: Math.max(0, Math.min(100, (Number(it.alpha) || 100) * (1 - knobs.fade * 0.4))),
          x: it.x + Math.min(HOP_MAX_PX, knobs.displace) * 0.15,
        }));
      }
    });
    // #1307 — rasterize straight from item x/y (was: a per-point toNorm map
    // per layer per frame). Bit-identical; see feedLive.pushSourceItems.
    content.forEach((e) => feedLive.pushSourceItems(slotFor(e.id), e.items || [], W, H));
    feedLive.commit();
    // Beat clock BC5 (#2817): the shared fields tick with the swarm's steps
    if (!swarmFrame || swarmFrame.steps > 0) tickSwarmFields();

    // Item-level morph: replaces the pixel crossfade for chip clicks (mode,
    // behave, palette, asset-set). Runs after FIELD/FEED/MOD so those patch
    // effects always see true simulated positions, never a blended
    // in-transition frame; only the final presented item list is swapped.
    const nowMs = input.loopTimeMs ?? 0;
    // teamLab TL1.2 (#2733) — the motion law floors the transition. Under v1 a MIX never plays shorter than
    // max(1 beat, 0.75 s) (input.beatMs is the BEAT clock's beat, stamped by the loop), so MIX 0, a fast BEAT and a
    // SHUFFLE (seed rides the morph sig, #471) all dissolve instead of cutting. Under v0 lawMixSeconds is today's
    // Math.max(0, mixSeconds) exactly, so a v0 take replays byte-identical.
    const law = frameLaw;
    // #2868 — a played take glides at the play timeline's one MIX (gl/playback.mjs sets it on the frames it plays, and only
    // for takes recorded since). The live stage, a verify and every older take run at the MIX the frame was recorded with.
    const mixSeconds = lawMixSeconds(law, input.playbackMorph?.mixSeconds ?? input.mixSeconds, input.beatMs);
    const stopCount = input.playbackMorph?.stops || 0; // #2980: only a played take's glides have stops
    for (const e of content) {
      const prevShown = lastShown.get(e.id);
      if (prevShown && prevShown.sig !== e.morphSig && mixSeconds > 0) {
        // New or retargeted transition: start from whatever was actually on
        // screen last frame (which may itself be mid-morph — a rapid
        // second chip click re-bases smoothly instead of snapping back).
        // #419: plan the pairing ONCE here. Targets breathe every frame
        // (life drift re-places, the warp slides); re-matching per frame
        // cost O(n^2) and flipped near-tied pairs mid-flight — items
        // darted across their group instead of gliding one straight line.
        // #951: rapid clicks accelerate — each retarget of an in-flight
        // transition squeezes the new duration (x0.65, floored at half the
        // MIX), so mashing chips rushes the choreography forward but it
        // always glides, never hard-cuts.
        // teamLab TL1.2 (#2733) — the squeeze factor and its relative floor are the law's rows (v0 and v1 alike), and
        // v1 adds an absolute floor: a mashed transition never plays shorter than squeezeFloorBeats (one beat).
        const inFlight = morphState.get(e.id);
        const squeeze = inFlight ? Math.max(law.squeeze.floor, (inFlight.squeeze || 1) * law.squeeze.factor) : 1;
        const leaving = inFlight?.via ? onStage(prevShown.items) : prevShown.items; // #2980
        morphState.set(e.id, {
          fromItems: leaving,
          startMs: nowMs,
          dur: lawSqueezedSeconds(law, mixSeconds * (1 + STOP_TIME * stopCount), squeeze, input.beatMs),
          squeeze,
          // #564 — the director's stagger is seeded off the layer seed, so a
          // given seed always replays the same wave across the canvas.
          plan: planMorph(
            leaving,
            e.items,
            e.morphSeed,
            input.stateWave === true ? { law, from: prevShown.sig, to: e.morphSig } : null,
          ),
          ...(stopCount > 0
            ? {
                via: {
                  stops: dealStops(
                    stopCount,
                    glideSeed(e.morphSeed, prevShown.sig, e.morphSig),
                    W,
                    H,
                    (e.items || []).some((it) => it._mirrored),
                  ),
                  w: W,
                  h: H,
                },
              }
            : {}),
        });
        // GARDEN GD5 (#2841) — a STATE wave from the stage centre re-phases the pools as it passes (one front: wave.mjs)
        if (gardenCoupled && input.stateWave === true && gardenSecPerBeat > 0)
          gardenWaves = pushGardenWave(
            gardenWaves,
            gardenBeats,
            (morphState.get(e.id).dur * law.wash.wave) / gardenSecPerBeat,
          );
      }
      const tr = morphState.get(e.id);
      let shown = e.items;
      if (tr) {
        const raw = tr.dur > 0 ? (nowMs - tr.startMs) / (tr.dur * 1000) : 1;
        if (raw >= 1) {
          morphState.delete(e.id);
        } else {
          shown = blendItems(
            tr.fromItems,
            e.items,
            morphEase(Math.max(0, raw)),
            tr.plan,
            input.markLaw,
            tr.via ? { ...tr.via, raw } : null,
            growsIn(input),
          );
        }
      }
      // #2006 slice 3 — the review channel below starts its settle from
      // what was ACTUALLY on screen before this frame's update: that is
      // prevShown, which this loop is about to overwrite (on a CUT frame
      // the form's exit pose lives only there). Stash it while a review
      // stamp rides this frame's input.
      if (input.reviewMorph) reviewMorphPrev.set(e.id, prevShown ? prevShown.items : null);
      lastShown.set(e.id, { sig: e.morphSig, items: shown });
      e.items = shown;
      // teamLab TL3.2 (#2740) — LIFECYCLE rides the SHOWN list (after the morph), so `lastShown` stays the dealt picture and the
      // lifecycle never feeds back into a later morph: deals grow in, a cut leaves a withering ghost, a touched citizen scatters.
      if (lifecycleOn) e.items = lifecycleStage.apply(e.id, e.items);
    }

    if (lifecycleOn) lifecycleStage.end(); // a layer that is gone drops its citizens

    // #2006 slice 3 — the REVIEW morph (Sleight-of-Hand): while the loop
    // stamps input.reviewMorph (a fresh landing the ladder just repaired
    // or cut), the poem's layer settles from the janky landing's pose to
    // the repaired state as ONE planned morph over the stamp's duration
    // of SIM time — the clock is this frame's loopTimeMs, so HELD
    // freezes the settle where it stands and DRAGGING crawls it,
    // bounded like every MIX dissolve (#1935). The pairing is keyed
    // (planMorphByKey): a form glyph pairs only with itself, so a
    // SHRINK/SHIFT settle glides the same glyphs home; a RE-DEAL's
    // glyphs arrive as joiners while the replaced poem's leave; a CUT
    // is leavers with no joiners. The from-pose of a transform repair
    // is the landing's own pose, recovered by inverting the review
    // transform on the standing glyphs (jankyPose below) — the commit
    // lands the repair atomically, so the janky pose was data, never a
    // rendered frame, and this is its one honest reconstruction. Every
    // other item starts from what the chip channel actually showed.
    // Slice 4: a QUIET repair moves no glyph — its settle is the room's:
    // the state carries the quieted zones and each frame aims the blend
    // at a room only as suppressed as the settle has run (the room term
    // below), so the marks deepen into the room instead of landing in it.
    // A landing's settle plays ONCE (the played set), however long its
    // record stands; no stamp — the record moved on — clears the
    // channel, and the next stamp is a new landing by construction.
    const rmStamp = input.reviewMorph;
    if (rmStamp && typeof rmStamp.key === 'string' && Number.isFinite(rmStamp.dur) && rmStamp.dur > 0) {
      for (const e of content) {
        const items = e.items || [];
        let st = reviewMorphState.get(e.id);
        if (st && st.key !== rmStamp.key) {
          reviewMorphState.delete(e.id); // a newer landing superseded this settle
          st = null;
        }
        if (reviewMorphPlayed.has(rmStamp.key)) continue;
        if (!st) {
          const prevItems = reviewMorphPrev.get(e.id) || lastShown.get(e.id)?.items || [];
          const formNow = items.some((it) => formKeyOf(it) !== null);
          if (!formNow && !prevItems.some((it) => formKeyOf(it) !== null)) continue; // not the poem's layer
          const fromItems =
            formNow && rmStamp.review ? jankyPose(prevItems, items, e, rmStamp.review, W, H) : prevItems;
          // #2006 slice 4 — a QUIET resolution carries the room term:
          // the zones the build quieted (the poem's own + its mirror
          // reflections, read off the standing form at settle start —
          // a pure function of the landing, like the from-pose), so
          // the settle below can deepen the suppression instead of
          // presenting it landed. Absent for every other resolution:
          // the state stays slice 3's shape.
          const roomZones = rmStamp.review?.quietZone === true ? reviewRoomZones(e, items, W, H) : null;
          st = {
            key: rmStamp.key,
            fromItems,
            startMs: nowMs,
            dur: rmStamp.dur,
            plan: planMorphByKey(fromItems, items, rmStamp.seed >>> 0, formKeyOf),
            ...(roomZones ? { roomZones } : {}),
          };
          reviewMorphState.set(e.id, st);
        }
        const raw = (nowMs - st.startMs) / st.dur;
        if (raw >= 1) {
          reviewMorphState.delete(e.id);
          reviewMorphPlayed.add(rmStamp.key);
          if (reviewMorphPlayed.size > 64) reviewMorphPlayed.delete(reviewMorphPlayed.values().next().value);
        } else {
          const eased = morphEase(Math.max(0, raw));
          let target = items;
          if (st.roomZones) {
            // The room settles: the blend aims at a room only as
            // quiet as the settle has run — a suppressed mark's target
            // alpha is un-suppressed by the settle's remaining fraction
            // (full voice at raw 0, the build's own suppressed alpha at
            // raw 1), so the marks inside the zones deepen from their
            // natural level to PLATE_ROOM_ALPHA across the same eased
            // progress as the glyphs' glide. The poem's own items are
            // never the room's targets. Pure per frame: the zones are
            // the settle state's, the factor is the frame's progress.
            const ramp = 1 + (1 / PLATE_ROOM_ALPHA - 1) * (1 - eased);
            if (ramp !== 1) {
              target = items.map((it) => {
                if (formKeyOf(it) !== null || !Number.isFinite(it.alpha)) return it;
                const hx = 50 * it.scale;
                const hy = 50 * (it.scaleY ?? it.scale);
                for (const z of st.roomZones) {
                  if (it.x + hx >= z[0] && it.x - hx <= z[2] && it.y + hy >= z[1] && it.y - hy <= z[3]) {
                    return { ...it, alpha: it.alpha * ramp };
                  }
                }
                return it;
              });
            }
          }
          e.items = blendItems(st.fromItems, target, eased, st.plan, input.markLaw, null, growsIn(input));
        }
      }
    } else if (reviewMorphState.size || reviewMorphPlayed.size || reviewMorphPrev.size) {
      reviewMorphState.clear();
      reviewMorphPlayed.clear();
      reviewMorphPrev.clear();
    }

    // #1923 DISH LIFE — after the morph blend, so a chip click never fights the culture: while the loop stamps
    // input.dishLife, the visible layers' marks are the culture (the scene dissolved into it, drawn on the top
    // layer; held terrain stays put). Display only: the feeds, scent and dish above read the scene as it was dealt.
    // No stamp = the stage drops its state and touches nothing.
    // #1923 Phase 2 — the field culture applies FIRST, so it seeds from the scene as dealt (before the
    // visual culture below can dissolve it), and it never touches a layer: publication is its whole
    // output, read by the coupling at the top of the next resolve. Only mode:'field' stamps are ever
    // fed to it — anything else on this slot of a recorded input reads as no stamp, so this stage can
    // never draw, dissolve or speck.
    // #2152 slice 2 — LIFE births, READ here: the copies are worked out from the publication the marks' fade read this
    // frame (before the field stage steps it below) and from the scene as dealt. They are seated further down, after the
    // cultures have applied, so the field culture never seeds from a copy. Gate: the LIFE dial up (shed-folded), the loop's
    // recorded marker (a take from before this slice lacks it and replays with fade-and-die only), the governor not
    // shedding (copies shed first: gone at the first shed step), and no Life picture dissolving the scene (the quiet read
    // the live loop stamps whenever DISH LIFE is on never dissolves it, so births run beside it).
    let lifeBornContent = null;
    let lifeBorn = null;
    if (
      lifeNow > 0 &&
      input.dishFieldBorn === 1 &&
      !(input.dishLife && input.dishLife.mode !== 'quiet') &&
      (input.dishField?.shed | 0) < 1
    ) {
      lifeBornContent = out.filter((e) => e && !e.isFx && !e.isPattern && Array.isArray(e.items));
      if (lifeBornContent.length)
        lifeBorn = lifeBornItems(dishFieldStage.publishedField, lifeBornContent, {
          W,
          H,
          life: lifeNow,
          lean: fluidDrift,
          ease: fieldEase,
        });
    }
    dishFieldStage.apply(input.dishField?.mode === 'field' ? input.dishField : null, out, W, H);
    // #1997 FERROFLUID — applies beside the culture at the bottom of the resolve (the dish's
    // standing place for stage state): it steps the grid kernel under this frame's stamp, reads
    // the culture publication captured at the top (one frame behind — never this frame's own
    // culture output), and publishes the density the culture's NEXT frame will read. The
    // attachment plan rides getLastDishFluidPlan(). No stamp = the stage drops its state,
    // touches nothing.
    dishFluid.apply(input.dishFluid ?? null, {
      seed: input.seed,
      magnets: input.dishFluidMagnets,
      dial: input.dishFluidDial,
      coupleField: fluidCoupleField,
      // K1 slice 3c — a host-owned (GPU) field, one or more frames behind: { step, density }. Absent = the JS kernel.
      external: externalFluid(input),
      W,
      H,
    });
    lastDishFluidPlan = dishFluid.plan;
    // The plan's annotation: the bedrock mask (the terrain's coverage at the dish grid — the fluid's copies never seat
    // on bedrock). The #2178 field-body descriptor is retired (the clumps, below). No plan (fluid off) = no annotation,
    // and the frame is byte-identical to a build without this block.
    dishFluid.plan.blocked = null;
    dishFluid.plan.fieldBody = null;
    if (dishFluid.plan.active) {
      const terrain = [];
      for (const e of out) {
        if (!e || e.isFx || e.isPattern || !Array.isArray(e.items)) continue;
        for (const it of e.items) if (it && isTerrain(it)) terrain.push(it);
      }
      if (terrain.length) {
        const cov = coverageField(terrain, { canvasW: W, canvasH: H, cols: FLUID_GRID_COLS, rows: FLUID_GRID_ROWS });
        const blocked = new Uint8Array(FLUID_GRID_COLS * FLUID_GRID_ROWS);
        for (let i = 0; i < blocked.length; i++) if (cov[i] > 0) blocked[i] = 1;
        dishFluid.plan.blocked = blocked;
      }
      // One force seam (Matt, 2026-11-16: "I don't want those clumps") — the ferrofluid no longer publishes a field-body
      // descriptor, so the renderer seats no clump body. The fluid shows only through the stage's own marks: their lean
      // and their copies (below). The channel itself (engine/dishFluidChannel.mjs) stays as the #2180 capability for
      // other field systems; plan.fieldBody stays null.
    }
    dishLife.apply(input.dishLife, out, W, H, { specks: !input.reducedMotion, external: externalCulture(input) }); // the tertiary specks hold still under reduced motion
    // #2152 slice 2 — LIFE births, SEATED: each copy joins its parent's own layer, after that layer's dealt marks.
    if (lifeBorn)
      for (let i = 0; i < lifeBornContent.length; i++)
        if (lifeBorn[i].length) lifeBornContent[i].items = lifeBornContent[i].items.concat(lifeBorn[i]);
    // One force seam slice 1b — the ferrofluid's dense look as COPIES OF THE STAGE'S OWN MARKS (Matt, 2026-11-16: one
    // system, no separate body): where the field is densest near a magnet, up to DUP_CAP copies of the nearest dealt mark
    // ride the TOP content layer, culture-faded then leaned like any mark. Same gate as the marks' lean (fluidDrift: a
    // stamped fluid with the recorded seam marker, a live plan, a magnet, PULL up), so a frame without it is untouched.
    if (fluidDrift) {
      const content = out.filter((e) => e && !e.isFx && !e.isPattern && Array.isArray(e.items));
      if (content.length) {
        const marks = [];
        for (const e of content)
          for (const it of e.items)
            if (it && !isTerrain(it) && !isFluidDuplicate(it) && !isLifeBorn(it) && !isPoemItem(it)) marks.push(it); // the poem and Life's copies are never copied
        const dups = fluidDuplicateItems(dishFluid.plan, marks, { W, H, culture: cultureScale });
        if (dups.length) {
          const top = content[content.length - 1];
          top.items = top.items.concat(dups);
        }
      }
    }
    prune(aliveIds, documentIds);
    // #1412 — publish the frame's contact-density field (engine/
    // dishDensity.mjs): the shared grid's per-cell body counts from
    // this frame's pass, stamped on the session by the pass itself.
    // A frame whose pass never ran (dish off, a single stratum, slow
    // render) publishes the empty field — never a stale one. The
    // shell bridges the holder to the bus (curator/dishDensityLive.js).
    // Beat clock BC5 (#2817): a frame between two swarm steps ran no pass because none was due, so the last field still stands,
    // and the ground below waits for the step too.
    const betweenSteps = !!swarmFrame && swarmFrame.steps === 0 && !input.slowRender;
    const frameDensity = dishSession.densityTick > densityTickSeen ? dishSession.density : EMPTY_DISH_DENSITY;
    if (!betweenSteps) publishDishDensity(frameDensity);
    densityTickSeen = dishSession.densityTick;
    // #1796 slice 2a — step the pattern's disturbance ledger on the same field: every presser on the shared grid
    // dents the ground under it; each track heals at its mode's rate; a phrase wrap resets it. No PATTERN track on
    // stage = an empty stage (nothing kept, nothing published).
    {
      const patterns = [];
      for (const e of out)
        if (e && e.isPattern) patterns.push({ id: e.id, pattern: e.pattern, rotation: e.rotation || 0 });
      // The ground is live only on frames stamped `patternGround` (liveLoop, every frame since #1796): a take recorded
      // before it carries no stamp and replays on clean ground, exactly as it was recorded.
      if (!input.patternGround) {
        if (patternDisturbance.size) patternDisturbance.reset();
      } else if (!betweenSteps && (patterns.length || patternDisturbance.size)) {
        // a held frame (slowRender) is a frozen picture: no contact pass, no time — the ledger neither dents nor heals
        // (a wrap still resets). Playback replays a held frame with its recorded dtSec, so this keeps takes exact.
        patternDisturbance.step(
          patterns,
          frameDensity,
          W,
          H,
          input.slowRender ? 0 : swarmFrame ? swarmFrame.steps * SWARM_STEP_SEC : (input.dtSec ?? 1 / 60),
          input.phraseWrapGen || 0,
          // #1796 slice 4 — the performer's hand (pointer / touch attractor) presses through the same door; a held
          // frame accounts no time, so its press is moot there
          handPoints(input.attractor),
        );
      }
      publishPatternDisturbance(patternDisturbance.size ? patternDisturbance.readout() : null);
      // #1796 slice 2b — each PATTERN entry carries its ground's quantized dents to the renderer, only while some
      // tile is dented: a clean-ground entry is exactly the pre-slice entry.
      if (patternDisturbance.size) {
        for (const e of out) {
          if (!e || !e.isPattern) continue;
          const d = quantizeDisturbance(patternDisturbance.ledgerFor(e.id));
          if (d) e.patternDisturbance = d;
        }
      }
    }
    // #1841 — publish the frame's dish-wet facts for the loop's
    // wet-frame request (getLastDishWet above): a dish is present
    // when an enrolled stratum with a contact radius sits in this
    // frame's stack order (the arm's visibility rule, at one stratum
    // — a lone stratum's per-system dish still reads the field). The
    // session's recorded contact stamps drain with the publish:
    // served or not, they were this frame's presses.
    {
      const inOrder = new Set(dishSession.order);
      lastDishWet = {
        present: dishSession.entries.some((e) => e.radius > 0 && inOrder.has(e.key)),
        stamps: dishSession.wetStamps.splice(0, dishSession.wetStamps.length),
      };
    }
    // CHOREO (#3060), garden law 14: the creatures hover in the stage's wind, and their wings go at MOTION's pace
    const creatureInput =
      frameGarden >= FLOCK_GARDEN_LAW && gardenBeats !== null
        ? { ...input, loopTimeMs: wingTimeMs(round, input.loopTimeMs, lostMs) }
        : input;
    const creatureMotion = (e, motion) => {
      const wind = motion && windOn(e.layoutParams || {}, e.id, e.morphSeed ?? input.seed ?? 0);
      return wind ? { ...motion, wind } : motion;
    };
    // #2828/#2829 CULTURE takeovers 1 & 2: step the shared deterministic CULTURE world once unconditionally
    // whenever `input.culture` is present so `born` stamps are never missed even if hosting gates toggle off→on mid-take.
    if (input.culture) cultureDishStage.stepClock(input.culture);
    let mothTookOver = false;
    // #1355: formed pins grow a moth (no pin formed: nothing happens). It hovers on the layer's own living-motion floor.
    // #1694 slice 2 — the citizen's switch + family option gate the append: citizen off (or family
    // set to dish-only) and no moth is born. The builders keep the full pool (their part lookups).
    if (mothsAllowed(input)) {
      const groundForMoth = (e) =>
        creatureGround({
          dish,
          layers: input.layers,
          layerId: e.id,
          layoutParams: e.layoutParams,
          getPalette: () => resolvePalette(input.paletteId, input.paletteOverrides, input.userPalettes),
          W,
          H,
          tSec: slowMs / 1000,
          seed: e.morphSeed,
        });
      mothTookOver = cultureMothStage.append(
        { ...creatureInput, culture: input.culture, drawLaw: frameDrawLaw },
        out,
        pool,
        groundForMoth,
        cultureDishStage.getWorld(),
      );
      if (!mothTookOver)
        creatures.append(
          creatureInput,
          out,
          pool,
          (e) =>
            creatureMotion(
              e,
              livingMotion(
                e.layoutParams || {},
                e.morphSeed,
                motionSec, // BC2a (#2814)
                W,
                H,
                input.slowRender,
                input.beatDrive,
                input.assetStill,
                input.reducedMotion,
                null,
                null,
                worldBoilFps, // #2104 step 4: the world's boil binds the creature floors too
                frameStyleResponse, // #2104 Q1: the standing style pulls the creature floors' amounts too
                false, // the body swells whole already (engine/creature.js hoverPose)
                calmShare(input, e.id),
                input.frameClock?.loop,
              ),
            ),
          groundForMoth,
        );
    }
    if (dishAllowed(input)) {
      const groundForDish = (e) =>
        creatureGround({
          dish,
          layers: input.layers,
          layerId: e.id,
          layoutParams: e.layoutParams,
          getPalette: () => resolvePalette(input.paletteId, input.paletteOverrides, input.userPalettes),
          W,
          H,
          tSec: slowMs / 1000,
          seed: e.morphSeed,
        });
      const cultureTookOver = cultureDishStage.append(
        { ...creatureInput, culture: input.culture, drawLaw: frameDrawLaw },
        out,
        pool,
        groundForDish,
      );
      if (!cultureTookOver)
        dishCreatures.append(
          creatureInput,
          out,
          pool,
          (e) =>
            creatureMotion(
              e,
              livingMotion(
                e.layoutParams || {},
                e.morphSeed,
                motionSec, // BC2a (#2814)
                W,
                H,
                input.slowRender,
                input.beatDrive,
                input.assetStill,
                input.reducedMotion,
                null,
                null,
                worldBoilFps, // #2104 step 4: the world's boil binds the creature floors too
                frameStyleResponse, // #2104 Q1: the standing style pulls the creature floors' amounts too
                false, // the body swells whole already (engine/creature.js hoverPose)
                calmShare(input, e.id),
                input.frameClock?.loop,
              ),
            ),
          groundForDish,
        );
    }
    // #2830 CULTURE takeover 3: replace placed legacy beast tiles with posed CULTURE strandbeests (shared world)
    if (input.culture) {
      const groundForBeast = (e) =>
        creatureGround({
          dish,
          layers: input.layers,
          layerId: e.id,
          layoutParams: e.layoutParams,
          getPalette: () => resolvePalette(input.paletteId, input.paletteOverrides, input.userPalettes),
          W,
          H,
          tSec: slowMs / 1000,
          seed: e.morphSeed,
        });
      cultureBeastStage.append(
        { ...creatureInput, culture: input.culture, drawLaw: frameDrawLaw },
        out,
        pool,
        groundForBeast,
        cultureDishStage.getWorld(),
      );
    }
    // #1469 — publish the frame's living-motion read (see getLastFrameMotion). Wind reads 0 on a
    // frozen frame (slowRender): nothing is carried then, and a stale strength would be a ghost.
    lastFrameMotion = {
      kineme: frameKineme,
      wind: input.slowRender ? 0 : frameWind,
      mothBeat: mothTookOver ? cultureMothStage.lastWingBeat() : creatures.lastWingBeat(),
    };
    lastSkeletons = mothTookOver ? [] : creatures.lastSkeletons(); // S1 — clear legacy skeletons while CULTURE poses moths (#2829)
    lastPoses = mothTookOver ? [] : creatures.lastPoses(); // S5 — clear legacy band poses while CULTURE poses moths (#2829)
    // #1694 slice 1 — the spawn channel observes the resolved frame (formation judges it, then spawn
    // reads the verdicts — App's tap order, the rules unchanged in curator/spawnState.js) and the
    // decisions are published for the loop to stamp on the next frame's input. On a replay this state
    // advances on the recorded inputs like every other resolver state, and cannot move the outputs:
    // the builders read the recorded decision fields, never this state.
    // #1796 slice 3 — the ground's dents tilt fertility and pressure: the sampler is handed over for THIS frame's
    // observe (null on clean ground: the pre-slice call)
    spawnState.setGround(patternDisturbance.size ? groundSampler(patternDisturbance.ledgers(), W, H) : null);
    lastSpawnDecisions = spawnState.observe(input, out);
    // #1923 Phase 2 slice D — publish this frame's background read beside the other frame facts.
    lastCouplingBackground = couplingBackgroundRead;
    lastCasts = frameCasts;
    lastCastMarks = frameMarks;
    // #2568 slice 5 — the birth-beat fold steps on the FINISHED frame (it reads the placed items and
    // never writes to them): the standing gated tiles are this frame's placed items whose pool
    // record carries the figure gate. Published for the loop's contract doc, like the fluid plan.
    {
      const gated = figureGateIdsOf(input.customAssets);
      const standing = new Set();
      if (gated.size) {
        for (const e of out) {
          if (!e || !Array.isArray(e.items)) continue;
          for (const it of e.items) {
            if (it && gated.has(String(it.assetId)) && typeof it.key === 'string' && it.key) standing.add(it.key);
          }
        }
      }
      lastFigureBirths = figureBirths.step(standing, driverSec);
    }
    // teamLab TL4.2 (#2743) — TRAILS reads the finished frame (creature and construct items are placed by now) and publishes each
    // layer's lines as an OPTIONAL `trails` key on its entry; liveLoop turns them into the renderer's instances AFTER WASH/INJECT/FADE
    // have rewritten the items' colours, so a line is tinted by the same per-instance ink as its mark.
    if (trailsOn) {
      for (const e of out)
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items)) trailStage.observe(e.id, e.items);
      trailStage.end();
      for (const e of out) {
        if (!e || e.isFx || e.isPattern) continue;
        const ls = trailStage.lines(e.id);
        if (ls.length) e.trails = ls;
      }
    }
    gardenTrails.apply(out); // GARDEN GD6 (#2842): after the TRAILS dial's lines, which win
    // WEAVE (#2903) — the paint order, last: a layer with a strand off home is sorted by its sliding keys
    lastWeave = weaving ? weave.readout() : null;
    if (weaveCtx)
      for (const e of out)
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items) && weaveCtx[e.id])
          e.items = weaveOrder(e.items, (it) => (it ? it.weave : 0), weaveCtx[e.id]);
    return out;
  }

  /**
   * #2950/#2957 — the test still rewinds the loop's clock: `at` maps the moment each item morph, review morph and cast
   * ease under way began. Left on the old clock they never finish.
   */
  function restamp(at) {
    for (const map of [morphState, reviewMorphState])
      for (const entry of map.values()) entry.startMs = at(entry.startMs);
    for (const cache of placementCaches.values()) castEaseRestamp(cache.castEase, at);
  }

  function dispose() {
    creatures.dispose();
    dishCreatures.dispose();
    cultureDishStage.dispose();
    cultureMothStage.dispose();
    cultureBeastStage.dispose();
    placementCaches.clear();
    swarmState.clear();
    lastShown.clear();
    morphState.clear();
    reviewMorphState.clear();
    reviewMorphPlayed.clear();
    reviewMorphPrev.clear();
    warpPhase.clear();
    risoBreathByLayer.clear(); // #2008
    sliceByLayer.clear(); // #2466
    feedLive.reset();
    worldNoise = null;
    worldNoiseSeed = null;
    dishLife.reset();
    dishFieldStage.reset(); // #1923 Phase 2
    dishFluid.reset(); // #1997
    gaitBreak.reset(); // #2330
    lifecycleStage.reset(); // teamLab TL3.2 (#2740)
    gardenCoupling = createGardenCouplingState(); // GARDEN GD5 (#2841)
    gardenWaves = [];
    trailStage.reset(); // teamLab TL4.2 (#2743)
    gardenTrails.reset(); // GARDEN GD6 (#2842)
    gardenRelaxP = 0; // GARDEN GD8 (#2844)
    gardenRelaxAt = null;
    weave.reset(); // WEAVE (#2903)
    gaitBlend.reset(); // #2329 follow-up
    figureBirths.reset(); // #2568 slice 5
    patternDisturbance.reset(); // #1796 slice 2a
  }

  // ── #1367 — mid-session state snapshot ─────────────────────────────────────
  // The whole accumulative state of this resolver as one JSON-safe object, so a take
  // can begin mid-session: snapshot at a frame boundary, restore into a fresh
  // resolver, and the continuation is bit-identical to the uninterrupted run (the
  // resolverSnapshot proof). The census behind this surface is recorded on #1367.
  // What is deliberately NOT here: placementCaches + the dish ground + growth
  // aggregates + the ecology ledger + coalesce fields (all derived — a cold cache /
  // refill / recount reproduces identical output), the module-level publications
  // (per-frame outputs), and any wall-clock or RNG stream (the resolve path has
  // none: time is a recorded input, RNG is index-addressed).
  function snapshotState() {
    const swarm = {};
    for (const [layerId, st] of swarmState) {
      swarm[layerId] = { initKey: st.initKey, phraseGen: st.phraseGen, system: st.system.snapshotState() };
    }
    const lastShownSnap = {};
    for (const [layerId, v] of lastShown) lastShownSnap[layerId] = { sig: v.sig, items: deepCopyData(v.items) };
    const morphSnap = {};
    for (const [layerId, v] of morphState) morphSnap[layerId] = snapshotMorphEntry(v);
    const reviewMorphSnap = {};
    for (const [layerId, v] of reviewMorphState) reviewMorphSnap[layerId] = snapshotMorphEntry(v);
    const dishLifeSnap = dishLife.snapshot();
    const dishFieldSnap = dishFieldStage.snapshot(); // #1923 Phase 2
    const dishFluidSnap = dishFluid.snapshot(); // #1997
    const gaitBreakSnap = gaitBreak.snapshot(); // #2330
    const lifecycleSnap = lifecycleStage.snapshotState(); // teamLab TL3.2 (#2740)
    const trailSnap = trailStage.snapshotState(); // teamLab TL4.2 (#2743)
    const gardenTrailSnap = gardenTrails.snapshotState(); // GARDEN GD6 (#2842)
    const gardenRelaxSnap = gardenRelaxP > 0 ? { p: gardenRelaxP, at: gardenRelaxAt } : null; // GARDEN GD8 (#2844)
    const gaitBlendSnap = gaitBlend.snapshot(); // #2329 follow-up
    const figureBirthsSnap = figureBirths.snapshot(); // #2568 slice 5
    const patternDisturbanceSnap = patternDisturbance.snapshot(); // #1796 slice 2a
    const gardenJudgeSnap = gardenJudge.snapshotState(); // GARDEN GD7 (#2843)
    const weaveSnap = weave.snapshotState(); // WEAVE (#2903)
    const gardenTapSnap = gardenTapper.snapshotState(); // GARDEN GD4 (#2840)
    const gardenCoupleSnap = snapshotGardenCouplings(gardenCoupling); // GARDEN GD5 (#2841)
    return {
      v: 1,
      W,
      H,
      worldNoiseSeed,
      driverClock: driverClock.snapshotState(),
      ...(swarmClock.snapshotState() !== 0 ? { swarmClock: swarmClock.snapshotState() } : {}), // BC5 (#2817): the step in progress
      swarm,
      feedDelay: feedLive.delay.snapshotState(),
      feedSlots: [...feedSlots.entries()],
      feedSlotFree: [...feedSlotFree],
      feedSlotNext,
      scent: sharedScent.snapshotCells(),
      dishSession: snapshotDishSession(dishSession),
      lastShown: lastShownSnap,
      morphState: morphSnap,
      modSteer: [...modSteerByLayer.entries()].map(([k, v]) => [k, { ...v }]),
      warpPhase: [...warpPhase.entries()].map(([k, v]) => [k, { ...v }]),
      growthTick: [...growthTickByLayer.entries()].map(([k, v]) => [k, { ...v }]),
      // #2008 — OPTIONAL key on the dishLife terms: present only while a
      // riso layer's breath state exists, so every other snapshot is
      // exactly what it was.
      ...(risoBreathByLayer.size
        ? { risoBreath: [...risoBreathByLayer.entries()].map(([k, v]) => [k, { ...v }]) }
        : {}),
      // #2466 — OPTIONAL on the same terms: a take opened mid-settle replays the same strips
      ...(sliceByLayer.size ? { slice: [...sliceByLayer.entries()].map(([k, v]) => [k, { ...v }]) } : {}),
      densityTickSeen, // kept for snapshot-shape compatibility; restore re-derives it from the session (#1796 slice 2a)
      creatures: creatures.snapshotState(),
      dishCreatures: dishCreatures.snapshotState(),
      ...((s) => (s ? { cultureDishStage: s } : {}))(cultureDishStage.snapshotState()), // #2828 — OPTIONAL key: present only while CULTURE dish runs
      ...((s) => (s ? { cultureMothStage: s } : {}))(cultureMothStage.snapshotState()), // #2829 — OPTIONAL key: present only while CULTURE moth runs
      ...((s) => (s ? { cultureBeastStage: s } : {}))(cultureBeastStage.snapshotState()), // #2830 — OPTIONAL key: present only while CULTURE strandbeest runs
      ...(dishLifeSnap ? { dishLife: dishLifeSnap } : {}), // #1923 — OPTIONAL key: present only while a culture runs, so every other snapshot is exactly what it was
      ...(dishFieldSnap ? { dishField: dishFieldSnap } : {}), // #1923 Phase 2 — OPTIONAL key on the same terms: present only while a field culture runs
      ...(dishFluidSnap ? { dishFluid: dishFluidSnap } : {}), // #1997 — OPTIONAL key on the same terms: present only while the ferrofluid runs
      ...(gaitBreakSnap ? { gaitBreak: gaitBreakSnap } : {}), // #2330 — OPTIONAL key on the same terms: present only while a construct is broken up
      ...(gardenRelaxSnap ? { gardenRelax: gardenRelaxSnap } : {}), // GARDEN GD8: OPTIONAL key, absent at full amplitude
      ...(gardenTrailSnap ? { gardenTrails: gardenTrailSnap } : {}), // GARDEN GD6: OPTIONAL key
      ...(trailSnap ? { trails: trailSnap } : {}), // teamLab TL4.2 (#2743) — OPTIONAL key, absent when TRAILS is off or nothing is held
      ...(lifecycleSnap ? { lifecycle: lifecycleSnap } : {}), // teamLab TL3.2 (#2740) — OPTIONAL key on the same terms: present only while LIFECYCLE holds a citizen
      ...(gaitBlendSnap ? { gaitBlend: gaitBlendSnap } : {}), // #2329 follow-up — OPTIONAL key on the same terms: present only while a construct wears a moving gait or eases
      ...(figureBirthsSnap ? { figureBirths: figureBirthsSnap } : {}), // #2568 slice 5 — OPTIONAL key on the same terms: present only while a figure-gated tile stands
      ...(patternDisturbanceSnap ? { patternDisturbance: patternDisturbanceSnap } : {}), // #1796 slice 2a — OPTIONAL key on the same terms: present only while some pattern ground is disturbed
      // #2006 slice 3 — OPTIONAL key on the same terms: present only while a
      // review settle is in flight or remembered, so every other snapshot
      // is exactly what it was. The settle is presentation state; a
      // restored take replays it from the recorded stamp + this state.
      ...(reviewMorphState.size || reviewMorphPlayed.size
        ? { reviewMorph: { state: reviewMorphSnap, played: [...reviewMorphPlayed] } }
        : {}),
      ...(gardenCoupleSnap || gardenWaves.length
        ? { gardenCouple: { state: gardenCoupleSnap, waves: gardenWaves } }
        : {}), // GD5: OPTIONAL
      ...(gardenTapSnap ? { gardenTaps: gardenTapSnap } : {}), // GARDEN GD4: an OPTIONAL key (absent until a tap clock runs)
      ...(weaveSnap ? { weave: weaveSnap } : {}), // WEAVE (#2903) — OPTIONAL key: absent until a phrase opens under law 9
      ...(gardenJudgeSnap ? { gardenJudge: gardenJudgeSnap } : {}), // GARDEN GD7 — OPTIONAL key: absent until the judge runs
      spawn: spawnState.snapshotState(), // #1694 slice 1 — the channel rides the snapshot (an OPTIONAL key: pre-repipe snapshots stay valid)
      // travel kinemes (#1574/#1575) — the roam is accumulative state: each mark's offset + velocity, each scene's
      // step bank, and the clock's last frame. OPTIONAL key: a pre-travel snapshot restores with every mark home.
      travel: {
        store: snapshotTravelStore(travelStore),
        lastMs: travelLastMs,
        surge: snapshotSurgeStore(surgeStore),
        parallax: snapshotParallaxStore(parallaxStore),
      },
    };
  }

  function restoreState(snap) {
    if (!checkResolverSnapshot(snap)) return false;
    // Phase 1 — validate every system payload against a THROWAWAY instance, so a
    // refused restore leaves this resolver exactly as it was (fail-closed, atomic).
    for (const layerId of Object.keys(snap.swarm)) {
      if (!new ParticleSystem().restoreState(snap.swarm[layerId].system)) return false;
    }
    if (!createFeedDelay(feedLive.w, feedLive.h).restoreState(snap.feedDelay)) return false;
    if (!createScentField().restoreCells(snap.scent)) return false;
    if (!checkDishSessionSnapshot(snap.dishSession)) return false;
    if (!createCreatureBuilder().restoreState(snap.creatures)) return false;
    if (!createDishCreatureBuilder().restoreState(snap.dishCreatures)) return false;
    if (snap.cultureDishStage !== undefined && !createCultureDishStage().restoreState(snap.cultureDishStage))
      return false; // #2828
    if (snap.cultureMothStage !== undefined && !createCultureMothStage().restoreState(snap.cultureMothStage))
      return false; // #2829
    if (snap.cultureBeastStage !== undefined && !createCultureBeastStage().restoreState(snap.cultureBeastStage))
      return false; // #2830
    if (snap.spawn !== undefined && !createCreatureSpawnState().restoreState(snap.spawn)) return false; // #1694 slice 1
    if (snap.travel !== undefined && !checkTravelSnapshot(snap.travel)) return false; // travel kinemes
    if (!createDriverClock().restoreState(snap.driverClock)) return false;
    // Phase 2 — apply (the same restores just validated; they cannot refuse now).
    W = snap.W;
    H = snap.H;
    worldNoiseSeed = snap.worldNoiseSeed;
    worldNoise = worldNoiseSeed == null ? null : createNoise(worldNoiseSeed || 444);
    driverClock.restoreState(snap.driverClock);
    swarmClock.restoreState(snap.swarmClock); // absent = between no steps
    for (const k of [...swarmState.keys()]) releaseDishBody(dishSession, swarmState.get(k).system);
    swarmState.clear();
    for (const [layerId, rec] of Object.entries(snap.swarm)) {
      const system = new ParticleSystem();
      system.restoreState(rec.system);
      swarmState.set(layerId, { system, initKey: rec.initKey, phraseGen: rec.phraseGen });
    }
    feedLive.delay.restoreState(snap.feedDelay);
    feedSlots.clear();
    for (const [k, v] of snap.feedSlots) feedSlots.set(k, v);
    feedSlotFree.length = 0;
    feedSlotFree.push(...snap.feedSlotFree);
    feedSlotNext = snap.feedSlotNext;
    sharedScent.restoreCells(snap.scent);
    restoreDishSession(dishSession, snap.dishSession);
    // #1367 — recreate the snapshot's enrolments: entry EXISTENCE is session state
    // (see snapshotDishSession). Without this, the first restored frame re-enrols
    // mid-frame and its cross-strata pass fires empty — the pass reads the entries
    // enrolled by previous frames. The next resolveLayers refreshes every record
    // from the live input, exactly as it refreshes a live session's entries.
    restoreDishEntries(dishSession, snap.dishSession.entries, (key) => {
      const st = swarmState.get(key);
      return st ? st.system : null;
    });
    lastShown.clear();
    for (const [k, v] of Object.entries(snap.lastShown)) lastShown.set(k, { sig: v.sig, items: deepCopyData(v.items) });
    morphState.clear();
    for (const [k, v] of Object.entries(snap.morphState)) morphState.set(k, restoreMorphEntry(v));
    // #2006 slice 3 — a pre-slice-3 snapshot carries no reviewMorph key:
    // the channel starts fresh, as a fresh resolver's would (the spawn
    // precedent). The recorded adjustment itself replays from the
    // store's commits, never from this state.
    reviewMorphState.clear();
    reviewMorphPlayed.clear();
    if (snap.reviewMorph !== undefined) {
      for (const [k, v] of Object.entries(snap.reviewMorph.state)) reviewMorphState.set(k, restoreMorphEntry(v));
      for (const k of snap.reviewMorph.played) reviewMorphPlayed.add(k);
    }
    modSteerByLayer.clear();
    for (const [k, v] of snap.modSteer) modSteerByLayer.set(k, { ...v });
    warpPhase.clear();
    for (const [k, v] of snap.warpPhase) warpPhase.set(k, { ...v });
    growthTickByLayer.clear();
    for (const [k, v] of snap.growthTick) growthTickByLayer.set(k, { ...v });
    // #2008 — a pre-wiring snapshot carries no risoBreath key: the breath
    // starts fresh, as a fresh resolver's would (the spawn precedent).
    risoBreathByLayer.clear();
    if (snap.risoBreath !== undefined) {
      for (const [k, v] of snap.risoBreath) risoBreathByLayer.set(k, { ...v });
    }
    sliceByLayer.clear(); // #2466
    for (const [k, v] of snap.slice ?? []) sliceByLayer.set(k, { ...v });
    // #1796 slice 2a — the seen mark is relative to THIS session's pass counter, which restoreDishSession does not
    // carry (a fresh resolver's starts at 0). Restoring the old absolute mark held the published density field empty
    // for that many frames after every restore; the snapshot's frame boundary means "this pass already seen".
    densityTickSeen = dishSession.densityTick;
    creatures.restoreState(snap.creatures);
    dishCreatures.restoreState(snap.dishCreatures);
    cultureDishStage.restoreState(snap.cultureDishStage ?? null); // #2828 — absent = pre-#2828 snapshot
    cultureMothStage.restoreState(snap.cultureMothStage ?? null); // #2829 — absent = pre-#2829 snapshot
    cultureBeastStage.restoreState(snap.cultureBeastStage ?? null); // #2830 — absent = pre-#2830 snapshot
    // #1694 slice 1 — a pre-repipe snapshot carries no spawn state: the channel starts fresh, as a fresh
    // resolver's would. Nothing is lost by it: a restored take replays its recorded decision fields.
    if (snap.spawn !== undefined) spawnState.restoreState(snap.spawn);
    else spawnState.reset();
    // #1997 — the fluid restores BEFORE the culture: its published density is what the culture's
    // first post-restore biased generation reads (and the fluid's own restore reads its snapshot's
    // coupling rider, never the culture), so this order keeps the pair consistent.
    dishFluid.restore(snap.dishFluid); // absent (every pre-#1997 snapshot) = no fluid, as a fresh resolver's
    dishLife.restore(snap.dishLife); // #1923 — absent (every pre-DISH-LIFE snapshot) = no culture, as a fresh resolver's
    dishFieldStage.restore(snap.dishField); // #1923 Phase 2 — absent (every pre-Phase-2 snapshot) = no field culture, as a fresh resolver's
    gaitBreak.restore(snap.gaitBreak); // #2330 — absent (every pre-M4 snapshot) = nothing broken up, as a fresh resolver's
    gardenRelaxP = Number.isFinite(snap.gardenRelax?.p) ? snap.gardenRelax.p : 0; // GARDEN GD8 (#2844) — absent = full
    gardenRelaxAt = Number.isFinite(snap.gardenRelax?.at) ? snap.gardenRelax.at : null;
    gardenTrails.restoreState(snap.gardenTrails); // GARDEN GD6 (#2842) — absent = empty
    trailStage.restoreState(snap.trails); // teamLab TL4.2 (#2743) — absent (every pre-TRAILS snapshot) restores empty
    lifecycleStage.restoreState(snap.lifecycle); // teamLab TL3.2 (#2740) — absent (every pre-LIFECYCLE snapshot) = no citizens in flight, as a fresh resolver's
    gaitBlend.restore(snap.gaitBlend); // #2329 follow-up — absent = nothing worn, nothing easing, as a fresh resolver's
    figureBirths.restore(snap.figureBirths); // #2568 slice 5 — absent (every pre-slice snapshot) = no births in flight, as a fresh resolver's
    gardenTapper.restoreState(snap.gardenTaps); // GARDEN GD4 (#2840) — absent = a fresh tap clock
    gardenCoupling = restoreGardenCouplings(snap.gardenCouple?.state); // GARDEN GD5 (#2841) — absent = fresh
    gardenWaves = Array.isArray(snap.gardenCouple?.waves) ? snap.gardenCouple.waves.slice() : [];
    weave.restoreState(snap.weave); // WEAVE (#2903) — absent = no phrase open yet
    gardenJudge.restoreState(snap.gardenJudge); // GARDEN GD7 (#2843) — absent = nothing judged yet
    patternDisturbance.restore(snap.patternDisturbance); // #1796 slice 2a — absent (every pre-slice snapshot, or clean ground) = clean ground, as a fresh resolver's
    // travel kinemes — a pre-travel snapshot carries no roam: every mark home, the clock unanchored (a fresh resolver's state)
    if (snap.travel !== undefined) {
      restoreTravelStore(travelStore, snap.travel.store);
      travelLastMs = snap.travel.lastMs;
      // #1576 — P3's envelope store and drift clock ride the same section (optional inside it: a P1/P2-era snapshot has neither)
      if (snap.travel.surge !== undefined) restoreSurgeStore(surgeStore, snap.travel.surge);
      else surgeStore.scenes.clear();
      if (snap.travel.parallax !== undefined) restoreParallaxStore(parallaxStore, snap.travel.parallax);
      else parallaxStore.scenes.clear();
    } else {
      travelStore.scenes.clear();
      surgeStore.scenes.clear();
      parallaxStore.scenes.clear();
      travelLastMs = null;
    }
    return true;
  }

  // GARDEN GD8 (#2844): the governor's sensor — the last resolve moved a GARDEN mark (no garden, no rung)
  const gardenAwake = () => gardenMoved;
  return { resolveLayers, dispose, snapshotState, restoreState, gardenAwake, gardenMarks: () => gardenMarks, restamp };
}

// Snapshot data copy. A plain JSON round-trip silently DROPS keys whose value
// is undefined — but the warm resolver carries such keys (buildPlacements
// stamps `matParams = undefined` on default items), and the checkpoint canon
// counts key presence. Normalizing undefined -> null keeps the key, and the
// canon reads null and undefined identically, so a restored continuation
// hashes exactly like the uninterrupted run.
const deepCopyData = (v) =>
  v === undefined ? undefined : JSON.parse(JSON.stringify(v, (_k, val) => (val === undefined ? null : val)));

// #1367 — the morph plan's pairings point INTO fromItems by object identity
// (blendItems ranks partners through an identity map over fromItems), and JSON
// cannot carry identity: a round-trip duplicates the shared items, every
// identity lookup misses, and the blend's depth order scrambles. The snapshot
// form therefore stores each pairing's from-item as its INDEX in fromItems
// (and onlyFrom as indices); restore re-links them to the restored copies.
/** #2006 slice 3 — a FIELD form item's ground-truth key, or null for
 * any other item. Form keys are `field-<poetId>-<pieceId>-<j>` with
 * mirror copies suffixed -mx / -my / -mxmy (buildPlacements). */
function formKeyOf(it) {
  const k = it?.key;
  return typeof k === 'string' && k.startsWith('field-') ? k : null;
}

/**
 * #2006 slice 3 — the janky landing's pose for a transform repair: the
 * standing (repaired) glyphs mapped back through the review transform
 * they carry. The transform scales the form's ink about its ink-bbox
 * centre by `scale` and shifts it by (dx, dy) form units — one form
 * unit is canvasH px on both axes (buildPlacements' own mapping) — so
 * a glyph's landed pose is centre + (shown − shift − centre) / scale,
 * at shown scale / scale. A mirror copy inverts about the mirrored
 * centre with the mirrored shift (mirrorItems reflects x as W − x,
 * y as H − y). Non-form items keep the pose actually shown before the
 * settle (prevItems, the chip channel's output); a previous poem's
 * glyphs ride along as themselves — keyed leavers in the plan.
 */
function jankyPose(prevItems, items, entry, review, canvasW, canvasH) {
  const form = sanitizeFieldForm(entry?.layoutParams?.fieldForm);
  const bb = form ? fieldFormInkBBox(form) : null;
  if (!bb || !(canvasH > 0) || !(review.scale > 0)) return prevItems;
  const dxPx = review.dx * canvasH;
  const dyPx = review.dy * canvasH;
  const inv = [];
  for (const it of items || []) {
    const k = formKeyOf(it);
    if (k === null) continue;
    const mx = k.endsWith('-mx') || k.endsWith('-mxmy');
    const my = k.endsWith('-my') || k.endsWith('-mxmy');
    const cx = (mx ? canvasW / canvasH - bb.cx : bb.cx) * canvasH;
    const cy = (my ? 1 - bb.cy : bb.cy) * canvasH;
    inv.push({
      ...it,
      x: cx + (it.x - (mx ? -dxPx : dxPx) - cx) / review.scale,
      y: cy + (it.y - (my ? -dyPx : dyPx) - cy) / review.scale,
      scale: (Number(it.scale) || 1) / review.scale,
      scaleY: (Number(it.scaleY) || Number(it.scale) || 1) / review.scale,
    });
  }
  return [...(prevItems || []).filter((it) => formKeyOf(it) === null), ...inv];
}

/**
 * #2006 slice 4 — the zones a QUIET resolution's room covers, in canvas
 * pixels: the standing form's own zone (fieldRoomZonePx over the
 * review-adjusted stamps — the build's one formula, at the placement
 * the build drew) plus its reflections, present exactly when the built
 * list carries the form's mirror copies (their key suffixes say which).
 * Read once, at settle start, off the entry's committed form — a pure
 * function of the landing, so the settle's room term re-derives with
 * the record and rides the snapshot as plain data. Null when the
 * standing form carries no quiet (or no zone can be measured).
 */
function reviewRoomZones(entry, items, canvasW, canvasH) {
  const form = sanitizeFieldForm(entry?.layoutParams?.fieldForm);
  if (!form || form.review?.quietZone !== true) return null;
  const zone = fieldRoomZonePx(reviewAdjustedForm(form).stamps, form.aspect, canvasW, canvasH);
  if (!zone) return null;
  let mx = false;
  let my = false;
  for (const it of items || []) {
    const k = formKeyOf(it);
    if (k === null) continue;
    if (k.endsWith('-mxmy')) {
      mx = true;
      my = true;
    } else if (k.endsWith('-mx')) mx = true;
    else if (k.endsWith('-my')) my = true;
  }
  const [zx0, zy0, zx1, zy1] = zone;
  const zones = [zone];
  if (mx) zones.push([canvasW - zx1, zy0, canvasW - zx0, zy1]);
  if (my) zones.push([zx0, canvasH - zy1, zx1, canvasH - zy0]);
  if (mx && my) zones.push([canvasW - zx1, canvasH - zy1, canvasW - zx0, canvasH - zy0]);
  return zones;
}

function snapshotMorphEntry(v) {
  if (!v || !v.plan || !Array.isArray(v.fromItems)) return deepCopyData(v);
  const out = deepCopyData(v);
  out.plan = {
    ...out.plan,
    pairs: v.plan.pairs.map((p) => ({ i: v.fromItems.indexOf(p.f), g: p.g, j: p.j })),
    onlyFrom: v.plan.onlyFrom.map((it) => v.fromItems.indexOf(it)),
  };
  return out;
}
function restoreMorphEntry(snap) {
  const v = deepCopyData(snap);
  if (!v || !v.plan || !Array.isArray(v.fromItems)) return v;
  v.plan = {
    ...v.plan,
    pairs: v.plan.pairs.map((p) => ({ f: v.fromItems[p.i], g: p.g, j: p.j })),
    onlyFrom: v.plan.onlyFrom.map((i) => v.fromItems[i]),
  };
  return v;
}

/**
 * #1367 — structural validation of a resolver snapshot (the deep decode validation
 * lives in restoreState's phase 1, which runs every system's own fail-closed
 * restore against a throwaway instance). Returns true only for a snapshot whose
 * shape snapshotState could have produced.
 */
/** Travel kinemes — the snapshot's travel section: the store plus the clock's last frame (null = unanchored). */
function checkTravelSnapshot(t) {
  return (
    !!t &&
    typeof t === 'object' &&
    !Array.isArray(t) &&
    (t.lastMs === null || Number.isFinite(t.lastMs)) &&
    checkTravelStoreSnapshot(t.store) &&
    (t.surge === undefined || checkSurgeStoreSnapshot(t.surge)) &&
    (t.parallax === undefined || checkParallaxStoreSnapshot(t.parallax))
  );
}

export function checkResolverSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return false;
  if (snap.v !== 1) return false;
  if (!Number.isFinite(snap.W) || !Number.isFinite(snap.H)) return false;
  if (!(snap.worldNoiseSeed === null || Number.isFinite(snap.worldNoiseSeed))) return false;
  if (!snap.driverClock || typeof snap.driverClock !== 'object') return false;
  if (snap.swarmClock !== undefined && !isSwarmClockSnapshot(snap.swarmClock)) return false; // BC5 (#2817)
  if (!snap.swarm || typeof snap.swarm !== 'object' || Array.isArray(snap.swarm)) return false;
  for (const rec of Object.values(snap.swarm)) {
    if (!rec || typeof rec !== 'object' || !rec.system || typeof rec.system !== 'object') return false;
    if (!Number.isInteger(rec.system.cap) || rec.system.cap < 0) return false;
  }
  if (!snap.feedDelay || typeof snap.feedDelay !== 'object') return false;
  if (!Array.isArray(snap.feedSlots) || !Array.isArray(snap.feedSlotFree) || !Number.isInteger(snap.feedSlotNext))
    return false;
  if (!snap.scent || typeof snap.scent !== 'object') return false;
  if (!snap.dishSession || typeof snap.dishSession !== 'object') return false;
  if (!snap.lastShown || typeof snap.lastShown !== 'object' || Array.isArray(snap.lastShown)) return false;
  if (!snap.morphState || typeof snap.morphState !== 'object' || Array.isArray(snap.morphState)) return false;
  for (const entry of Object.values(snap.morphState)) {
    if (!entry || typeof entry !== 'object' || !Array.isArray(entry.fromItems)) return false;
    if (!Number.isFinite(entry.startMs) || !Number.isFinite(entry.dur)) return false;
    const plan = entry.plan;
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.pairs) || !Array.isArray(plan.onlyFrom)) return false;
    if (!Number.isFinite(plan.seed)) return false;
    for (const p of plan.pairs) {
      if (!p || !Number.isInteger(p.i) || p.i < 0 || p.i >= entry.fromItems.length) return false;
      if (typeof p.g !== 'string' || !Number.isInteger(p.j) || p.j < 0) return false;
    }
    for (const i of plan.onlyFrom) {
      if (!Number.isInteger(i) || i < 0 || i >= entry.fromItems.length) return false;
    }
  }
  if (!Array.isArray(snap.modSteer) || !Array.isArray(snap.warpPhase) || !Array.isArray(snap.growthTick)) return false;
  if (!Number.isFinite(snap.densityTickSeen)) return false;
  if (!snap.creatures || typeof snap.creatures !== 'object') return false;
  if (!snap.dishCreatures || typeof snap.dishCreatures !== 'object') return false;
  // #2330 — `gaitBreak` is optional; when present it must be a well-formed break-up fold.
  if (snap.gaitBreak !== undefined && !checkBreakSnapshot(snap.gaitBreak)) return false;
  // #2329 follow-up — `gaitBlend` is optional; when present it must be a well-formed cross-fade fold.
  if (snap.gaitBlend !== undefined && !checkBlendSnapshot(snap.gaitBlend)) return false;
  // #2568 slice 5 — `figureBirths` is optional; when present it must be a well-formed births fold.
  if (snap.figureBirths !== undefined && !checkFigureBirthsSnapshot(snap.figureBirths)) return false;
  // #1796 slice 2a — `patternDisturbance` is optional; when present it must be a well-formed ledger snapshot.
  if (snap.patternDisturbance !== undefined && !checkPatternDisturbanceSnapshot(snap.patternDisturbance)) return false;
  // #1694 slice 1 — `spawn` is optional (absent in every pre-repipe snapshot); when present it must be an object.
  if (snap.spawn !== undefined && (!snap.spawn || typeof snap.spawn !== 'object' || Array.isArray(snap.spawn)))
    return false;
  // #2006 slice 3 — `reviewMorph` is optional on the same terms; when
  // present its entries must be snapshot-shaped morph entries (the
  // chip channel's own validation, entry for entry) with a string key.
  if (snap.reviewMorph !== undefined) {
    const rm = snap.reviewMorph;
    if (!rm || typeof rm !== 'object' || Array.isArray(rm)) return false;
    if (!rm.state || typeof rm.state !== 'object' || Array.isArray(rm.state)) return false;
    if (!Array.isArray(rm.played) || rm.played.some((k) => typeof k !== 'string')) return false;
    for (const entry of Object.values(rm.state)) {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.fromItems)) return false;
      if (typeof entry.key !== 'string' || !Number.isFinite(entry.startMs) || !Number.isFinite(entry.dur)) return false;
      const plan = entry.plan;
      if (!plan || typeof plan !== 'object' || !Array.isArray(plan.pairs) || !Array.isArray(plan.onlyFrom))
        return false;
      if (!Number.isFinite(plan.seed)) return false;
      for (const p of plan.pairs) {
        if (!p || !Number.isInteger(p.i) || p.i < 0 || p.i >= entry.fromItems.length) return false;
        if (typeof p.g !== 'string' || !Number.isInteger(p.j) || p.j < 0) return false;
      }
      for (const i of plan.onlyFrom) {
        if (!Number.isInteger(i) || i < 0 || i >= entry.fromItems.length) return false;
      }
    }
  }
  if (snap.travel !== undefined && !checkTravelSnapshot(snap.travel)) return false; // travel kinemes — optional, like spawn
  // #2008 — `risoBreath` is optional on the same terms; when present each
  // entry is a [layerId, { level, tSec }] pair of finite numbers.
  // #2466 — `slice` is optional; each entry is a [layerId, { level, phase, hit, peaked }] pair of finite numbers.
  if (snap.slice !== undefined) {
    if (!Array.isArray(snap.slice)) return false;
    for (const e of snap.slice) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e[1] || typeof e[1] !== 'object') return false;
      if (!['level', 'phase', 'hit', 'peaked'].every((k) => Number.isFinite(e[1][k]))) return false;
    }
  }
  if (snap.risoBreath !== undefined) {
    if (!Array.isArray(snap.risoBreath)) return false;
    for (const e of snap.risoBreath) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e[1] || typeof e[1] !== 'object') return false;
      if (!Number.isFinite(e[1].level) || !Number.isFinite(e[1].tSec)) return false;
    }
  }
  // #1923 — either stage's frozen seed is optional; when present it must carry its marks, canvas and generation
  if (snap.dishLife !== undefined && !checkDishLifeSnapshot(snap.dishLife)) return false;
  if (snap.dishField !== undefined && !checkDishLifeSnapshot(snap.dishField)) return false; // #1923 Phase 2
  if (snap.dishFluid !== undefined && !checkDishFluidSnapshot(snap.dishFluid)) return false; // #1997
  return true;
}

/** #1997 — the structural shape of a ferrofluid stage snapshot. */
function checkDishFluidSnapshot(d) {
  if (!d || typeof d !== 'object' || !Number.isFinite(d.wakeMs)) return false;
  if (!Number.isInteger(d.gridStep) || d.gridStep < 0) return false;
  if (!Array.isArray(d.magnets) || d.magnets.length > 8) return false;
  for (const m of d.magnets)
    if (!m || typeof m !== 'object' || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return false;
  if (d.dial !== undefined && (!d.dial || typeof d.dial !== 'object' || Array.isArray(d.dial))) return false;
  // the grid field itself rides the snapshot (the state rider): both phases, KERNEL-grid sized
  // (#2178 channel 3 — the sim runs at 192×108, decoupled from the dish grid; a pre-slice
  // snapshot's 96×54 state is refused by shape here, and the recorded-shape consequence was
  // settled at publish by the PERFORMANCE_VERSION 3 → 4 clean break in performanceFile.mjs)
  if (
    !d.state ||
    typeof d.state !== 'object' ||
    !Array.isArray(d.state.u) ||
    !Array.isArray(d.state.v) ||
    d.state.u.length !== FLUID_KERNEL_COLS * FLUID_KERNEL_ROWS ||
    d.state.v.length !== FLUID_KERNEL_COLS * FLUID_KERNEL_ROWS
  )
    return false;
  return true;
}

/** #1923 — the structural shape of a dishLife stage snapshot (the main culture's or the field culture's). */
function checkDishLifeSnapshot(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.marks) || !Number.isFinite(d.wakeMs)) return false;
  if (!Number.isFinite(d.W) || !Number.isFinite(d.H) || !Number.isInteger(d.gen) || d.gen < 0) return false;
  if (d.quiet !== undefined && (!d.quiet || typeof d.quiet !== 'object' || !Number.isFinite(d.quiet.strength)))
    return false;
  // #1994 — field mode's cycle rides the snapshot the same way; when present it must be an object whose
  // cycleGens, when given, is a finite number
  if (
    d.field !== undefined &&
    (!d.field ||
      typeof d.field !== 'object' ||
      Array.isArray(d.field) ||
      (d.field.cycleGens !== undefined && !Number.isFinite(d.field.cycleGens)))
  )
    return false;
  // #1923 Phase 3 — the terrain rider (the marks the seed was derived against, so a restore rebuilds
  // the same bedrock); when present it must be an array, like the marks list itself
  if (d.terrain !== undefined && !Array.isArray(d.terrain)) return false;
  // #1923 Phase 4 — the seed-epoch rider (which seed of the wake the snapshot's culture is); when
  // present it must be a non-negative integer
  if (d.seedEpoch !== undefined && (!Number.isInteger(d.seedEpoch) || d.seedEpoch < 0)) return false;
  // #1997 — the ferrofluid state riders (the culture's grid after biased generations + its
  // field's activity trace); when present the grid must be a dish-grid array of valid cell
  // states (0..7) and the activity a same-sized array of finite values in [0, 1]
  if (d.fluidGrid !== undefined) {
    if (!Array.isArray(d.fluidGrid) || d.fluidGrid.length !== 96 * 54) return false;
    for (const v of d.fluidGrid) if (!Number.isInteger(v) || v < 0 || v > 7) return false;
    if (
      !Array.isArray(d.fluidActivity) ||
      d.fluidActivity.length !== 96 * 54 ||
      d.fluidActivity.some((v) => !Number.isFinite(v) || v < 0 || v > 1)
    )
      return false;
  }
  return true;
}
