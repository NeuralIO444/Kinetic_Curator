/**
 * liveLoop.mjs — the live WebGL render loop (issue #224, PERFORM leg).
 *
 * One instrument: the visible canvas renders through the same WebGL2
 * pipeline as the exported stills (renderer.mjs renderFrameInto), so what
 * plays is what renders. The loop:
 *
 * 1. Resolves live layers each frame with the browser-safe resolver
 *    (liveResolve.mjs — same placements + real swarm physics as the app).
 * 2. Bakes + uploads texture resources (liveAtlas.mjs) whenever the needed
 *    asset/color combos or FX grain wraps change; the last frame holds while
 *    a bake is in flight. The atlas is resolution-independent — a governor
 *    renderScale step rebakes only the grain LUTs, never the atlas (#265).
 * 3. Builds a v1 scene contract (sceneContract.js), applies the viewport
 *    (zoom/pan) and breath transforms to instance coordinates, and renders
 *    at the governor's renderScale into persistent GPU targets.
 * 4. Runs the GPU ACCUM recipe (accum.mjs) with per-frame recipe params
 *    (fade/optics/tunnel/prism + audio envelope), or presents the content
 *    frame directly. FREEZE holds the feedback image; CLEAR re-seeds it.
 * 5. Exposes captureFrame() — real GPU pixels for PNG stills and batch —
 *    and the canvas itself for captureStream() recording.
 *
 * The loop never touches React state per frame (no re-render storm): it
 * reads the zustand store directly and reports node count through the
 * store's setNodeCount.
 */

import { createGovernorRelax } from '../engine/governorRelax.mjs'; // TL1.4 (#2735): cut 6 relaxes under the v1 law
import { getCastEpoch } from '../curator/castRecastLive.js'; // Casting C9 (#2604)
import { muteKeysOf } from '../engine/castHand.js'; // Casting C11 (#2606)
import { castForChapter, heroStyleWeights } from '../data/castChapter.js'; // #2691 — the chapter / Voice style lean
import { voiceStyles } from '../data/voices.js';
import { getCastSteps, setCastBase } from '../curator/castTasteLive.js'; // Casting C10 (#2605)
import { REBUILD_SOURCE } from '../engine/rebuildSource.js'; // Rebuild B4 (#2633) — the rebuilt marks' piece tiles for the atlas
import { beastDocFields } from '../engine/beastSettings.mjs';
import { createLiveRenderer, accumFeedSelection } from './renderer.mjs';
import { feelNow } from '../engine/feel.mjs'; // #2827
import { gaitInputStamp } from '../engine/gaitAssign.js'; // #2329: the gaits the constructs wear, stamped on the input
import { halfLifeToKeep } from '../components/taper.js'; // #274: fade stored as half-life frames
import {
  createLiveResolver,
  withoutStageType,
  getLastSpawnDecisions,
  getLastDishWet,
  getLastDishFluidPlan,
  getLastFigureBirths,
  getLastDishCultureField,
  getLastDishHostSeed,
  getLastCouplingBackground,
  getLastCasts,
  getLastCastMarks,
  setLiveWetSampler,
  setLiveSwarmShadowGL,
  getLastDishContactTable,
} from './liveResolve.mjs';
import { cultureBackgroundShift, cultureBackgroundHex } from '../engine/dishLifeCouple.mjs'; // #1923 Phase 2 slice D: the background fold's law (the seam)
import { sanitizeWorld } from '../data/world.js'; // #2104: the standing Canon world, read through its door
import { withResolveTap } from './resolveTap.mjs'; // #1353: the frame inputs are the performance
import { resolveNextAside } from './resolveTap.mjs'; // an export mid-fade is not a frame of the stage
import { lastResolvedInput } from './resolveTap.mjs'; // #1949: the frame's effective input (a take's own, while one plays)
import { takeFrame } from './resolveTap.mjs'; // #2795: the played take frame (the bag's frame, while a take plays)
import { isRecordingPerformance, performanceFrames } from './performanceCapture.mjs'; // #2795: the recording seat's counters
import { audioRoutes, effectiveRoutes, metroBreath } from './audioRoutes.mjs'; // #613: shared with the STIMULI matrix
import { createBandFeed, BAND_KEYS } from './bandFeed.mjs'; // #790 PR3: the 7 meter bands as route inputs
import { readSourceFeed, muteSourceFeed, mixLevels } from './sourceFeed.mjs'; // #1475: a synthetic source adds to the same feed
import { getStressState } from '../curator/stressLive.js'; // Phase 2 S5: the band reader's latest filtered reading, stamped on the frame input below
import { poolWithConstructs } from '../engine/constructPool.js'; // #2337: banked constructs' tiles ride the stage pool, drawn from their records
import { poolWithBirths } from '../engine/kineticBirths.mjs'; // #2037: stage-born children's tiles ride the resolver pool beside the overlay
import { noteBirthPopulation } from '../curator/birthLive.mjs'; // #2037: the pre-made hand re-derives when the parent population changes
import { nextSurgeStamp } from '../curator/director.js'; // #1576 Q3: the Queen's surge stamp decision, hosted with the pull — read at the frame input below; the stamp is recorded input data, never a surface
import { spectrumMarksShed, trailsShed } from './sceneContract.js';
import { trailInstances } from './trailLines.mjs'; // teamLab TL4.2 (#2743): the resolver's lines -> the renderer's instances
import { spectrumMarksFor } from './spectrumMarks.mjs'; // #1482 P3: the dials -> the renderer's spectrum key
import { createSpectrumWarp, feedbackWarpAmount, applySpectrumWarp } from './spectrumWarp.mjs'; // #1490 P4: the FX feedback warp
import { readSpectrum } from './spectrumLive.mjs'; // #1490: the warp reads the same recorded-input spectrum the marks read
import { noteLifeBreath, LIFE_FULL } from '../hooks/motionMeterTap.js'; // #1469: the loop notes its LIFE reading for the STIMULI readout

import { readMeterBandLevels } from '../hooks/audioMeterTap.js';
import { createDishLifePhase } from '../engine/dishLifePhase.mjs'; // #1923: the idle clock (loop clock; the wake is stamped on the input)
import { createGpuFluidHost } from './gpuFluidHost.mjs'; // K1 slice 4c: the GPU fluid, render-side; OFF unless window.__KC_GPU_FLUID
import { gpuSwarmLiveWanted } from './gpuSwarmHost.mjs'; // K3 swarm takeover marker (OFF unless asked for)
import { createGpuContactsHost, gpuContactsWanted } from './gpuContactsHost.mjs'; // K3 contacts producer (OFF unless asked for)
import { packFluidCells } from '../engine/dishFluidCells.mjs';
import { createGpuCultureHost } from './gpuCultureHost.mjs'; // K2 slice 2b: the GPU culture, render-side; OFF unless window.__KC_GPU_CULTURE
import { packCultureCells } from '../engine/dishCultureCells.mjs';
import { STAGE_COLS, STAGE_ROWS } from '../engine/dishLifeStage.mjs';
import { fluidStamp } from '../engine/dishFluid.mjs'; // #1997: the ferrofluid's cycle stamp (the loop only stamps; since #2178 the resolver publishes the plan and the renderer seats the body)
import { installDishFluidMagnets } from './dishFluidMagnetsDom.mjs'; // #1997: the magnet placement gesture (armed by the chip)
import { consumeTouch, clearTouch, noteTouch } from '../engine/dishLifeTouch.mjs';
import { consumeHandSample, clearHandSample } from '../engine/handBus.mjs'; // #2153: the performer's hand (camera), consumed per frame like the touch
import { HAND_WET_AMOUNT } from '../engine/handTrack.mjs'; // #2153: one wet stamp's amount, on the field's own scale
import { quietStamp, DEFAULT_STRENGTH } from '../engine/dishLifeQuiet.mjs'; // #1923: the secondary read's cycle stamp
import { fieldStamp, clampCycleGens } from '../engine/dishLifeField.mjs'; // #1923 Phase 2: the field culture's cycle stamp (produced while the coupling dial is up); Phase 4: the re-seed interval's detent clamp
import { installDishLifeTouch } from './dishLifeTouchDom.mjs';
import { createPhraseClock } from '../data/kinemePhrases.js'; // #2118: kineme phrases read the musical position
import { createBreakTrigger, shiftBreak } from '../engine/motionCore/breakTrigger.js'; // #2116: the assemble trigger fold
import { WATER_SAMPLE_MS, gardenWakePools, gardenWaterStamp } from '../engine/gardenCouplings.mjs'; // #2986
import { assetStyle } from '../data/assetStyle.js';
import { gardenShedInput } from '../engine/gardenShed.mjs'; // GARDEN GD8 (#2844): the governor's GARDEN rungs
import { MOTION_AS_MADE, createMotionFollow } from '../engine/choreo/motionDial.mjs'; // MOTION: still, breeze, wild
import { choreoGains, gaitsAt, shareOfSize } from '../engine/choreo/gains.mjs'; // and what it leaves of a hit and a gait
import { choreoInput, withLift, withBeatLift } from '../engine/choreo/score.mjs'; // CHOREO (#3060): the levels and moves asked for, recorded
import { gardenStillInput } from '../engine/gardenStill.mjs'; // GARDEN GD7 (#2843): the room's "still", recorded
import { LIVE_MARK_LAW } from './markSeed.mjs';
import { waveNow, createGrowHits, growFrame, GROW_LAW, HIT_BEATS } from './growLaw.mjs'; // GROW and WAVE
import { countFrame } from './countLaw.mjs'; // COUNT
import { COUNT_LAW } from '../data/countMarks.mjs';
import {
  calmKeeps,
  calmStep,
  coastStep,
  clearHitAndCoast,
  beatStep,
  metroStep,
  windCoast,
  windStep,
} from './stageBreath.mjs'; // a hit settles past its place; silence coasts; a big moment calms the rest; loudness lifts the wind
import { BEAT_GARDEN_LAW, FLOCK_GARDEN_LAW, IDLE_GARDEN_LAW, LIVE_GARDEN_LAW } from '../engine/garden.js'; // CHOREO (#3060): LIFE is the breeze's dial from law 13; per-mark beat from law 15
import { bigMoveOn } from '../curator/stageDoorway.mjs';
import { createLayerEase } from './layerEase.mjs';
import { crossSeconds } from '../state/effectSwap.mjs';
import { createSwitchEase } from './switchEase.mjs';
import { createLookDeal } from './lookDeal.mjs';
import { createGlowWeight, comeOn } from './glowWeight.mjs';
import { WEIGHTED_DIALS, WEIGHT_SPEED_BIG, createDialWeight } from './dialWeight.mjs';
import { choreoBeatsOf, markClockOf, MOTION_SEC_PER_BEAT } from '../engine/clockLaw.mjs';
import { createFrameClock, loopedLife, loopedPulse, loopedRecord, phraseViewOf } from './frameClock.mjs'; // Beat clock BC1 (#2813): the one frame clock; BC2b (#2814): the phrases' view
import { standingCultureWorld } from '../engine/cultureWorld.mjs'; // Beat clock BC6 (#2818)
import { feedCultureFrame } from '../engine/cultureClock.mjs'; // Beat clock BC6 (#2818)
import { seasonInput } from '../engine/seasonArc.mjs'; // teamLab TL7.2 (#2750)
import { stillnessInput } from '../engine/stillnessInput.mjs'; // teamLab TL8.2 (#2756)
import { gateWeaveOffset } from './gateWeave.mjs';
import { createPaletteMix } from './paletteMix.mjs'; // #278: VJ MIX crossfade state machine
import { createTintWash, applyWash, paletteIdentity } from './tintWash.mjs'; // #624: WASH tint adoption state machine
import { grazersOnGround } from './grazerGround.mjs'; // #2951
import { createTintInject, applyInject } from './tintInject.mjs'; // #625: INJECT field-first propagation
import { bakeLiveAtlas, comboKey } from './liveAtlas.mjs';
import { buildSceneContract } from './sceneContract.js';
import { regionBudgetForDevice } from '../data/quality.js'; // #1433: the device-class region budget ceiling
import { applyParallax } from './parallax.mjs';
import { hushRoutes } from './soundHush.mjs';
import { CLEAR_FOLLOW, createStageClearing } from './stageClearing.mjs'; // persona plan step 6: LOIS's cut
import { resolvePalette } from '../data/palettes.js';
import { resolveLiveRenderState } from '../data/voices.js';
import { isLiveSwarmMode, swarmsOnly } from '../data/layout-modes.js';
import { authoredCanvas } from '../data/canvasPresets.js';
import { ASSETS } from '../data/assets/index.js';
import { mergePool } from '../assets/overlay.js';
import { isLeave, isRibbon, isComet } from './trailMode.mjs';
import { buildFlowField } from './flowField.mjs';
import { createNoise } from '../engine/noise.js';
import { accumRecipeParams, applyAudioEnvelope } from './accum.mjs';
import { createDripField, marksFromInstances } from './dripField.mjs'; // #2765 DR2: per-Look drip deposit into ACCUM
import { scanoKnobsFromLayout } from './scanography.mjs'; // #2252: the slit-scan's recipe boundary
import { DEBUG_AGE, setAgeReader } from './ageLive.mjs'; // #1805: the ?debug=age readout's wire
import {
  DEBUG_TRAILGRID,
  setTrailGridReader,
  updateTrailSteerGrid,
  getTrailSteerGrid,
  clearTrailSteerGrid,
} from './trailGridLive.mjs'; // #1808 slice 1: the ?debug=trailgrid readout's wire · #1837: the ember steering feed's wire
import { trailEmberWeight, trailFreshWeight } from '../data/presets.js'; // #1837: the current look's declared ember weight (look data, not a param) · #1838: its signed fresh weight
import { clearStatsSnapshot, publishStatsSnapshot, statsWanted } from './statsLive.mjs'; // #1807: the buffer statistics' wire
import { clearWetMode, publishWetMode } from './wetLive.mjs'; // #1841: the wet mode's wire (the show block's shed line)
import { applyHueAudio } from './hueAudio.mjs'; // #790: color.hue route → layer hueRotate
import { applyKinemeRateAudio } from './kinemeRateAudio.mjs'; // #790: clock.kinemeRate route → kineme clock rate
import { readRoomCodes, roomContractFields } from '../curator/roomCodes.js'; // #1949
import { applyPatternAudio } from './patternAudio.mjs'; // #1110: pattern.* routes → pattern track params
import { applyLightAudio } from './lightAudio.mjs'; // #790: light.intensity route → sun intensity
import { squashWithAudio } from './squashAudio.mjs'; // #790: render.squash route → scene squash
import { attachVelocities } from './velocitySmear.mjs';
import { motionAmount } from './vortex.mjs';
import { createWetFrameService, WET_REGIMES } from './wetFrame.mjs';
import { wetGroundFromCss } from './wetLook.mjs';
import { createGpuTimer } from './debug/gpuTimer.mjs';
import { reportStage } from '../hooks/useFpsMeter.js';
import { LIVE_BALLISTICS, createBallisticsState, processBallistics, resetBallistics } from './audioBallistics.mjs';
import { createRenderFaultTracker, RENDER_FAULT_FAILS, frameFaultReason, bakeFaultReason } from './renderFault.mjs';
import { constructPiecesDealtTotal } from '../engine/constructStage.js'; // #2327: arms the collapse rung only while pieces are on stage

/**
 * #265 — the atlas is resolution-independent (asset/color combos only), so
 * render-size changes must NOT rebake it. #1079: the grain LUT bake is gone
 * (grain is procedural), so there is no second bake key anymore.
 */
function atlasKeyFor(combos, fxLayerIds, regionAssets = []) {
  const ck = combos
    .map((c) => comboKey(c.asset, c.ink, c.accent))
    .sort()
    .join(';');
  // #1433: region cells are baked on demand (only for assets the
  // contract expands), so the demand set is part of the bake key.
  return `${[...fxLayerIds].sort().join(',')}|${[...regionAssets].sort().join(',')}|${ck}`;
}

/**
 * #1433 — the device class the region budget reads: iPad-class hardware
 * gets the tighter budget (data/quality.js REGION_BUDGETS). Same sniff
 * as useMediaExport (an iPad UA, or an iPad reporting as a Mac with a
 * touch screen). Computed per frame with the other budget inputs; the
 * value is stable for a session in practice.
 */
function isIpadClassDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad/.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}

/**
 * @param {HTMLCanvasElement} canvas — the visible canvas.
 * @param {object} opts
 *   getState: () => zustand store state (live read, no subscriptions)
 *   viewRef: { current: { zoom, pan: {x, y} } }
 *   wrapEl: element receiving the audio glow (box-shadow), optional
 */
/** #268 SWELL duration: the envelope breathes out and back over 2000 ms. */
export const SWELL_DURATION_MS = 2000;

/**
 * #1935 — per-frame cap on the presented-wall credit (presentedMs). Real
 * frame deltas at 4 fps or better pass through whole; a longer gap (GC
 * stall, tab restore, debugger) credits at most this much, so one stall
 * cannot masquerade as minutes of presented time. Exported so the seam
 * can be pinned headlessly, like the swell envelope above.
 */
export const PRESENTED_FRAME_MAX_MS = 250;

/**
 * The pure #268 swell envelope — a function of LOOP time only (audit
 * fix 5, #1680): 0 when no gesture is in flight (null start), rising
 * as sin(pi * p) to a peak of 1 at the midpoint, back to 0 at
 * SWELL_DURATION_MS. Exported so the seam can be pinned headlessly;
 * the live closure below owns the start stamp and the reset.
 */
export function swellProgress(loopTimeMs, swellStartMs) {
  if (swellStartMs === null || swellStartMs === undefined) return 0;
  const p = (loopTimeMs - swellStartMs) / SWELL_DURATION_MS;
  if (p <= 0 || p >= 1) return 0;
  return Math.sin(Math.PI * p);
}

// #2329 — one stamp object per (assignments, tempo): the input log sees the same object while nothing changes.
let gaitStampMemo = { a: undefined, bpm: undefined, stamp: null };
function gaitStampOf(assignments, bpm) {
  if (gaitStampMemo.a !== assignments || gaitStampMemo.bpm !== bpm)
    gaitStampMemo = { a: assignments, bpm, stamp: gaitInputStamp(assignments, bpm) };
  return gaitStampMemo.stamp;
}

/** #2691 — the hero-style weights for this frame: the standing chapter's cast style plus the active Voice's styles; null when none lean. */
function castLeanOf(s) {
  const w = heroStyleWeights(castForChapter(s.kineticChapterId), voiceStyles(s.activeVoiceId));
  return Object.keys(w).length ? w : null;
}

export function createLiveLoop(
  canvas,
  { getState, viewRef, wrapEl = null, wantSkeletons = false, wantEngraving = true } = {},
) {
  // #1734-#1738 — the ALife creature is opt-in while it is young: ?alife=1 turns the channel on (stamped on every
  // input as creatureAlife, so a take records whether it ran). Read once: the page's URL does not change mid-run.
  const alifeOn =
    typeof window !== 'undefined' &&
    !!window.location &&
    new URLSearchParams(window.location.search || '').get('alife') === '1';
  if (!canvas) throw new Error('[gl-live] no canvas');
  if (typeof getState !== 'function') throw new Error('[gl-live] getState required');

  let live = createLiveRenderer(canvas);
  const resolver = withResolveTap(createLiveResolver); // #1353: same resolver; observable, and restartable for a take
  // Beat clock BC1 (#2813) — the ONE frame clock (gl/frameClock.mjs): the anchored kinemeRate clock (#781) and the
  // musical clock (#2118, the bus's — composition/clockLive.js reads this record) in one record, ticked once per built
  // frame before the resolve. It rides the resolver input; under law v0 every value is today's.
  const frameClock = createFrameClock();
  const phraseClock = createPhraseClock();
  const breakTrigger = createBreakTrigger(); // #2116 assemble: breakSeq -> trigger stamps on the kineme clock
  // #278 — VJ MIX: palette crossfade state machine (pure) + the last
  // presented frame's target (the outgoing deck snapshot source).
  const paletteMix = createPaletteMix();
  const clearStage = createStageClearing();
  let lastFrameTarget = null;
  // #624 WASH + #625 INJECT: per-instance tint adoption state machines
  // (pure). Both run every frame and each activates only in its own color
  // mode — the machines are independent, so keeping them side by side
  // preserves both feels. lastResolved is the previous frame's resolved
  // layers — the re-base source when palette taps come faster than one
  // soak/propagation.
  const tintWash = createTintWash();
  const tintInject = createTintInject();
  let lastResolved = null;

  // Spine C (#389): GL-loop owned life clock, audio ballistics follower, and layered breath springs
  const ballisticsState = createBallisticsState();
  // #1010 — flux (transient punch) for MATH per-knob MOD: previous frame's
  // shaped rms; flux is the positive delta. Render-only, never the store.
  let lastModRms = 0;
  const bandFeed = createBandFeed(); // #790 PR3
  let loopLifeT = 0;
  const lastHush = {}; // the hushed table in use (gl/soundHush.mjs)
  let breathScaleSmoothed = 1;
  let breathRotSmoothed = 0;
  let metroLiftSmoothed = 0; // smooth 420ms fade-in/out for PULSE so beatPulse.mjs never pops or chops at 120 BPM
  // Spine E: loop-clock slider springs (exp damp)
  const smoothedLayoutParams = {};
  const dialWeight = createDialWeight();
  const layerEase = createLayerEase();
  const switchEase = createSwitchEase(); // the light, and FILM
  const motionFollow = createMotionFollow(); // the MOTION dial, as the stage follows it
  const growHits = createGrowHits(); // GROW: the beat of the last big moment
  const lookDeal = createLookDeal(); // a Look's marks are dealt once
  const glowWeight = createGlowWeight();
  /** The audio envelopes and the breath, back to rest: a new GPU session, or a test still (#2976). */
  function restBreath() {
    resetBallistics(ballisticsState);
    bandFeed.read({ routes: [] }); // no route reads a band: its follower rests too
    glowWeight.clear();
    breathScaleSmoothed = 1;
    breathRotSmoothed = 0;
    metroLiftSmoothed = 0;
  }

  // #263 — WebGL context loss. The browser fires webglcontextlost when the
  // GPU session dies (tab backgrounded too long, driver hiccup, GPU reset);
  // every GL object in the session is dead from that moment, and drawing
  // with the stale handles wedges the canvas black forever. While the
  // context is down the loop holds frames (rAF keeps spinning so the
  // restore is picked up immediately) and the store's glContext flag
  // drives the MasterBar fault pill — no more silent black.
  //
  // On webglcontextrestored the whole renderer is cold-restarted through
  // the single init path (base programs + VBOs, bridge, targets,
  // textures): surgically restoring each handle would need a parallel
  // restore path per resource that drifts out of sync with init. The
  // static resources are then rebaked, which re-uploads the atlas and
  // grain textures onto the new session; targets reallocate lazily via
  // ensureTargets and the loop resumes presenting without a reload.
  let contextDown = false;
  let restoringSession = false;
  const setGlContextSafe = (v) => {
    try {
      const s = getState();
      if (s && typeof s.setGlContext === 'function') s.setGlContext(v);
    } catch {
      /* store gone */
    }
  };
  const restartGlSession = () => {
    // Detach the dead session's bridge listeners. Do NOT call live.dispose():
    // the context loss already invalidated every GL handle, and deleting
    // those dead handles on the restored context crashes SwiftShader's GPU
    // process (observed as a spontaneous second webglcontextlost). The JS
    // wrappers are garbage-collected; the browser reclaims the dead GL
    // objects with the lost context.
    try {
      live.getBridge().dispose();
    } catch {
      /* best-effort */
    }
    live = createLiveRenderer(canvas);
    // Orphan any bake in flight against the dead session — its token
    // checkpoints bail at the next await boundary; nulling the bake keys
    // below makes the next tick start a fresh bake onto the new session.
    buildToken++;
    building = false;
    cells = null;
    atlasKey = null;
    accumObj = null;
    accumActive = false;
    accumRetryAt = 0;
    scanoObj = null;
    scanoActive = false;
    scanoRetryAt = 0;
    lastScanoOn = false;
    gpuTimer = null;
    // #278 — the old GPU session is dead, including any held dissolve deck:
    // cancel the mix so the next palette update hard-cuts instead of
    // compositing against a dead target.
    lastFrameTarget = null;
    paletteMix.cancel();
    restBreath();
    for (const k of Object.keys(smoothedLayoutParams)) delete smoothedLayoutParams[k];
    // #266: a fresh GPU session — don't carry the dead session's bake
    // failure streak / retry backoff into the rebake.
    bakeConsecFails = 0;
    bakeRetryAt = 0;
    contextDown = false;
    restoringSession = true;
    // Spine A (#387): reset the dt clock so the first frame after
    // restore doesn't spike from the gap during context loss.
    prevTime = 0;
    setGlContextSafe('restoring');
    // A fresh GPU session — don't carry the dead session's watchdog hard
    // stop into the rebake. The pause belonged to the old session's
    // performance; without a resume the tick's paused early-return would
    // wedge the restore forever (the "GL RESTORING" pill never clears).
    // setRunning(true) clears the watchdog stop per the #264 manual-resume
    // contract; the governor re-evaluates the new session and re-trips
    // honestly if it's still slow. A deliberate user pause (running=false
    // with no watchdog stop) is left alone.
    try {
      const st = getState();
      if (st && st.slowRenderSource === 'watchdog' && typeof st.setRunning === 'function') {
        st.setRunning(true);
      }
    } catch {
      /* store gone */
    }
  };
  // Synchronous half of the loss path: webglcontextlost is dispatched
  // asynchronously, so a tick can land in the gap between the loss and
  // the event — drawing into the dead session then throws (e.g.
  // "framebuffer incomplete" from the target completeness check).
  // Poll isContextLost() in the tick and flag it immediately; the real
  // event still arrives afterwards and preventDefaults normally.
  const flagContextLost = () => {
    if (contextDown) return;
    contextDown = true;
    setGlContextSafe('lost');
  };
  const onCtxLost = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    flagContextLost();
  };
  const onCtxRestored = () => {
    // The bridge recompiles its own programs via its own listener; the
    // cold restart below rebuilds everything else. Guard against a stray
    // restore with no preceding loss (e.g. listener attached mid-session).
    if (!contextDown && !restoringSession) return;
    try {
      restartGlSession();
    } catch (e) {
      console.error('[gl-live] context restore failed:', e);
      contextDown = true;
      restoringSession = false;
      setGlContextSafe('lost');
    }
  };
  canvas.addEventListener('webglcontextlost', onCtxLost);
  canvas.addEventListener('webglcontextrestored', onCtxRestored);

  // #103 Track A — per-tick GPU frame timing for the governor. Timer query
  // when EXT_disjoint_timer_query_webgl2 exists, CPU-wall fallback otherwise
  // (see gl/debug/gpuTimer.mjs). Reported through the Showrunner patrol
  // channel; the governor reads the rolling average from stageTimings and
  // treats sustained GPU saturation like sustained low FPS.
  let gpuTimer = null;
  const ensureGpuTimer = () => {
    if (!gpuTimer) gpuTimer = createGpuTimer(live.getGL());
    return gpuTimer;
  };

  let rafId = 0;
  let running = false;
  let bgMode = 'palette'; // palette | transparent | white
  let frameCount = 0;
  let ditherFrom = 0; // the frame free play's STBN slices count from; only the still hook below moves it

  // Layer-select focus swap: activeLayerId decides which layer's config
  // lives in the top-level seed/layoutParams/paletteId fields (layersSlice
  // setActiveLayer). Clicking a different layer to edit its blend/opacity
  // is a UI focus change, not a mode/palette edit — the composite is
  // unchanged (the layer left behind keeps rendering from its own snapshot
  // with the same values). Track it so paletteMix can be told "this is a
  // focus swap", not have it read as a mode/palette cut or dissolve.
  let lastActiveLayerId = null;

  // Spine A (#387) — dt clock. prevTime tracks the last frame's timestamp;
  // loopTimeMs is the accumulated simulation time in ms (replaces Date.now()
  // as the noise/sim clock so tab-switches don't jump the field).
  // dtSec is clamped to [8, 50] ms → [0.008, 0.05] s.
  let prevTime = 0;
  let loopTimeMs = 0;
  // #1935 — presentedMs is loopTimeMs's wall-clock sibling: the real time
  // between presented frames (rawDtMs), credited per frame up to
  // PRESENTED_FRAME_MAX_MS. It advances only inside tick(), so it freezes
  // exactly when the audience's clock freezes — engine HELD (tick does not
  // run) or tab hidden (no rAF) — and rejected frames roll it back with
  // loopTimeMs, so a frame the audience never got credits nothing. The gap
  // between presentedMs and loopTimeMs is the DRAGGING measure: how far
  // behind real time the simulation has fallen. The MIX driver's bounded
  // crawl (#1935) reads it via loopClock; nothing else consumes it yet.
  let presentedMs = 0;
  // TL1.4 (#2735) — the cut-6 relax: under the v1 law the freeze eases to a drift (engine/governorRelax.mjs). relaxOn is
  // true on every tick the relax runs (live or held): a relaxed frame is never the slowRender frame (that path pins static
  // layouts to their seed pose, so alternating it with live ticks would flicker). frozenOf is the one place a frame asks
  // "is the sim held?". Under v0 the relax is off and frozenOf is exactly `s.slowRender`.
  const relax = createGovernorRelax();
  let relaxOn = false;
  const frozenOf = (st) => !!st.slowRender && !relaxOn;

  // Static resources (atlas), uploaded once per combo set.
  // cells is a plain object: "asset|tint|accent" -> {u0,v0,u1,v1}, exactly
  // what renderFrameInto's instanceData reads.
  let cells = null;
  let atlasKey = null;
  let atlasPool = null; // #2645: the svg pool Map the landed atlas was baked from
  let building = false;
  let buildToken = 0;
  let svgPool = null; // Map asset id -> svg fragment, rebuilt on customAssets change
  let gradientPool = null; // #701 — Map asset id -> TE gradient, same lifetime
  let regionsPool = null; // #1433 — Map asset id -> region records, same lifetime
  let svgPoolRef = null;

  // ACCUM session state.
  let accumObj = null;
  let accumActive = false;
  let accumFrozen = false;
  // #2252 — scanography session state, the ACCUM shape: while a Look
  // carrying the slit-scan knobs is up, this chain owns frame memory
  // and ACCUM stands down (buildFrame's accumOn already excludes it).
  let scanoObj = null;
  let scanoActive = false;
  let lastScanoOn = false;
  // #2480: a buffer begin() that lands while frozen (CLEAR, the enable
  // path, a dpr rebuild) leaves the held buffer flat, and the frozen
  // branch would present that flat background forever while the resolver
  // count stays high. This flag asks the tick for exactly one render +
  // step frame to re-seed the buffer with the current scene; the hold
  // then resumes.
  let accumReseedPending = false;
  // #2486: the identity of the scene the last presented frame was built
  // from (sceneSignature below), recorded at every present. While paused
  // the tick compares the current frame's signature against it: a
  // mismatch means a scene write landed during the hold (a hit recall
  // above all), and the paused branch presents exactly one held still of
  // the new scene instead of leaving the stale frame on the canvas
  // until RUN.
  let lastPresentedSig = null;
  // #2486: the previous tick's paused fold. The first paused tick ADOPTS
  // the scene as it stands (see the paused branch): writes that landed
  // at or before the stop — the watchdog trip's own tier shed flips
  // perfTier1, which is a signature field — belong to the running loop's
  // last frame, not to the hold, so they must not fire a still.
  let prevTickPaused = false;
  // #2638: the paused still's coalescing state (pausedStillDue below) —
  // the change that has not been presented yet, when it was first seen,
  // and when its signature last moved.
  let pausedPendingSig = null;
  let pausedPendingSince = 0;
  let pausedPendingMovedAt = 0;
  let lastAccumOn = false;
  // #1490 — the spectral feedback warp's driver: its per-bin attenuated state lives here, private to
  // the feedback pass (the spectrum core is never smoothed for anyone else's sake).
  const warpDriver = createSpectrumWarp();
  // #309 velocity smear: per-instance position history (layer|key) for the
  // frame-to-frame displacement attached as vx/vy. Cleared whenever the
  // ACCUM session ends so re-enabling starts at zero velocity.
  let velPrev = new Map();
  // #1809: the wet field is owned by the wet-frame service — session
  // lifetime, need-based gate. Consumers (slice A: ACCUM) request it per
  // frame; it survives ACCUM toggles and faults (service.dispose() at
  // loop teardown is the only destroy).
  const wetFrame = createWetFrameService();
  const dripField = createDripField(); // #2765 DR2: zero-cost when unarmed or under scanography
  // #1841 (slice B): the dish's read of this service, registered for
  // the resolver's dish session (a module channel, not a frame input —
  // see setLiveWetSampler in liveResolve.mjs). The resolver is created
  // above this point and reads the registration per frame; cleared at
  // teardown below, beside the service's dispose.
  setLiveWetSampler((x, y) => wetFrame.sampleWet(x, y));
  setLiveSwarmShadowGL(() => live.getGL()); // K3 wiring: the GPU swarm shadow's context (lazy; OFF unless a layer asks)
  // #1923 DISH LIFE: the idle clock. Off unless the flag is set (state.dishLife or window.__KC_DISH_LIFE); the
  // touch listeners only note a pending touch — this loop consumes it per frame on the loop clock.
  const dishLifePhase = createDishLifePhase({ enabled: false });
  let dishLifeWasAwake = false;
  let gardenWasAwake = false; // GARDEN GD8 (#2844): the governor's sensor, published on transitions
  let dishLifeBoost = 0; // the idle boost, eased on the loop's dt (the eased value is what gets stamped)
  let lastSeedPulse = null; // #1923 Phase 4 — the last consumed "seed from stage" pulse (null adopts the store's value on the first frame, so a press never fires late or on load)
  const disposeDishLifeTouch = typeof window !== 'undefined' ? installDishLifeTouch(window) : () => {};
  // #1997 FERROFLUID: the magnet gesture (place / drag / remove while the chip's MAGNETS arm is
  // on) and the governor's awake sensor state. The gesture writes only store magnet actions;
  // the loop stamps the list beside the fluid stamp every frame the mode is on.
  let dishFluidWasAwake = false;
  // K1 slice 4c — the GPU fluid (backend gpu.gs.v1). OFF by default: only while the fluid runs AND window.__KC_GPU_FLUID is set.
  // The host runs the kernel on the GPU and reads back late; the loop hands the field to the resolver as the RECORDED input
  // input.dishFluidCells (sparse 8-bit, above the 0.25 floor), so births and bone pull read exactly what a replay reads.
  let gpuFluidHost = null;
  let gpuHostField = null; // the host's last handed field object, so an unchanged readback keeps its identity
  let gpuCells = null;
  // K2 slice 2b — the GPU culture (backend gpu.life.v1). OFF by default: only while a culture stands AND window.__KC_GPU_CULTURE is
  // set, and — because its births read the fluid in shader space — never while the fluid runs on the JS kernel (a GPU culture
  // beside a CPU fluid would silently drop the coupling; the JS culture runs instead). The host follows the JS stage's culture
  // on the GPU; its grid rides the resolver as the RECORDED input.dishCultureCells, so live == replay on any device.
  let gpuCultureHost = null;
  let gpuCultureField = null; // the host's last handed field object, so an unchanged readback keeps its identity
  let gpuCultureCells = null;
  // K3 contacts producer (#2188) — the GPU dish-contact detection (backend gpu.contacts.v1). OFF by default: only while the layout
  // param gpuContacts, window.__KC_GPU_CONTACTS or ?gpuContacts=1 asks. The host detects on the end-of-step body table and reads back
  // late; the list rides the NEXT resolve as the RECORDED input.dishContactStamps, so live == replay on any device.
  let gpuContactsHost = null;
  let castStamp = null; // Casting C6 (#2601) — the casts the last resolve stood on, stamped on the next input
  let castWasOn = false; // the deal-on-enable slice (2728) — the CAST gate as the last built frame saw it
  let castDealCount = 0; // 2728 — the deals turning CAST on has dealt this session: each off→on deals one fresh cast
  let lastConstructDealt = constructPiecesDealtTotal(); // #2327 review: pieces on stage = the counter moved this frame
  let gpuContactsDead = false;
  const disposeDishFluidMagnets = installDishFluidMagnets(canvas, getState);
  // FLOW wire: one curl table per project seed, shared with the swarm.
  let flowField = null;
  let flowFieldSeed = null;
  const flowFor = (seed) => {
    const key = seed >>> 0 || 444;
    if (!flowField || flowFieldSeed !== key) {
      flowField = buildFlowField(createNoise(key));
      flowFieldSeed = key;
    }
    return flowField;
  };

  // #268 SWELL: breathe the trail length out and back over ~2s. A timestamp,
  // not a flag — the envelope derives from the timestamp in buildFrame, so
  // the gesture can't stick if a frame is dropped mid-swell. Audit fix 5
  // (#1680): the timestamp is LOOP time, like everything else in this
  // loop — it read the wall clock, so the same gesture rendered against
  // time the sim never sees. Loop time advances monotonically while
  // frames render (and dropped frames stretch the envelope by the
  // clamped drop instead of skipping it), so it still cannot stick.
  // The null sentinel: 0 is a legitimate loop time.
  let swellStart = null;
  const swellEnvelope = () => {
    if (swellStart === null) return 0;
    const v = swellProgress(loopTimeMs, swellStart);
    if (loopTimeMs - swellStart >= SWELL_DURATION_MS) swellStart = null;
    return v;
  };
  // Fault isolation: a persistent ACCUM failure must never freeze the live
  // canvas. On fault the session is torn down, the frame falls back to plain
  // rendering, and re-enable is deferred by a short cooldown (avoids a
  // per-frame shader-recompile storm when enable itself is what throws).
  let accumRetryAt = 0;
  let lastAccumErrTs = 0;
  // #2252 — scanography's fault isolation, the same shape as ACCUM's:
  // tear down, fall back to plain rendering, cool down before retry.
  let scanoRetryAt = 0;
  let lastScanoErrTs = 0;
  const noteScanoFault = (e) => {
    try {
      live.dropScanography();
    } catch {
      /* already torn down */
    }
    scanoObj = null;
    scanoActive = false;
    scanoRetryAt = performance.now() + 2000;
    const now = performance.now();
    if (now - lastScanoErrTs > 5000) {
      console.error('[gl-live] scanography fault — falling back to plain render:', e);
      lastScanoErrTs = now;
    }
  };
  // #763 — a non-finite recipe means poisoned params, not a transient GL
  // hiccup: three in a row trip the watchdog rather than retrying forever.
  let accumPoisonRun = 0;
  const noteAccumFault = (e) => {
    if (e?.name === 'AccumRecipeError' && ++accumPoisonRun >= 3) {
      try {
        getState().tripWatchdog('accum-nan');
      } catch {
        /* store gone */
      }
      accumPoisonRun = 0;
    }
    try {
      live.dropAccum();
    } catch {
      /* already torn down */
    }
    accumObj = null;
    accumActive = false;
    velPrev.clear(); // #309: the retry starts at zero velocity
    // #1809: the wet field is NOT torn down — the wet-frame service owns
    // it for the session, so a fault in the ACCUM chain leaves it standing.
    accumRetryAt = performance.now() + 2000;
    const now = performance.now();
    if (now - lastAccumErrTs > 5000) {
      console.error('[gl-live] ACCUM fault — falling back to plain render:', e);
      lastAccumErrTs = now;
    }
  };

  let lastErrTs = 0;
  let lastNodeCount = -1;

  // #1576 Q3 — the counted keeps the Queen's surge stamp has evaluated
  // (director.nextSurgeStamp holds the decision; this loop holds only the
  // scalar). -1 = not yet observed: the ledger found on the first frame is
  // history, and history does not call.
  let queenSeenKeeps = -1;

  // #266 — deterministic render-fault tracking. A single transient throw is
  // not a fault: the RENDER FAULT pill trips only after consecutive failed
  // ticks, and clears only after a sustained run of clean presents (or a
  // reload). The store write happens only on transitions — the loop never
  // re-renders React per frame.
  const renderFault = createRenderFaultTracker((on, reason) => {
    try {
      getState().setRenderFault(on, reason);
    } catch {
      /* store gone */
    }
  });

  // #266 — atlas-bake failure state. A deterministic bake failure (e.g. an
  // unrasterizable custom asset) used to retry on the very next tick with a
  // bare console.error: an infinite rebuild loop with unthrottled spam and a
  // permanent blank canvas. Now the log is throttled, retries back off
  // exponentially, and after RENDER_FAULT_FAILS consecutive failures the
  // fault surfaces as a sticky RENDER FAULT pill.
  let bakeConsecFails = 0;
  let bakeRetryAt = 0;
  let lastBakeErrTs = 0;

  function setBgMode(m) {
    bgMode = m === 'transparent' ? 'transparent' : m === 'white' ? 'white' : 'palette';
  }

  // #2337 — the pool the stage places from AND bakes: the overlay, the stage-born tiles (#2037), then a tile for each
  // banked construct drawn from its record (never saved). `catalogueSvg` reads a primitive's drawing from ASSETS.
  let catalogueSvgMap = null;
  const catalogueSvg = (id) => {
    if (!catalogueSvgMap) catalogueSvgMap = new Map(ASSETS.map((a) => [a.id, a.svg]));
    return catalogueSvgMap.get(id);
  };
  function stagePool(s) {
    return poolWithConstructs(poolWithBirths(s.customAssets, s.stageBirths), s.constructRecords, catalogueSvg);
  }
  // Test hook (the `__KC_EXPOSE_STORE` convention; inert in production): the ids of the pool THIS loop hands its
  // resolver and baker right now, so the e2e proves the running instrument's call chain, not a unit.
  if (typeof window !== 'undefined' && window.__KC_EXPOSE_STORE === true) {
    window.__kcStagePoolIds = () => stagePool(getState()).map((a) => a.id);
  }

  // #2986 — GARDEN's water: the stamp the next input carries, and the loop time it was read at.
  let gardenWater = null;
  let gardenWaterAt = null;
  let styleOfAsset = new Map();
  let styleOfAssetRef = null;
  function tagGardenWakes(instances, customAssets) {
    if (customAssets !== styleOfAssetRef) {
      styleOfAsset = new Map(mergePool(ASSETS, customAssets || []).map((a) => [String(a.id), assetStyle(a)]));
      styleOfAssetRef = customAssets;
    }
    const styles = instances.map((it) => styleOfAsset.get(String(it.asset).replace(/^rb:(.+)#\d+$/, '$1')));
    const tags = gardenWakePools(styles.map((style) => ({ style })));
    instances.forEach((it, i) => {
      if (tags.has(styles[i])) it.wakeTag = tags.get(styles[i]);
    });
  }

  function getPool(customAssets) {
    if (customAssets !== svgPoolRef) {
      const pool = mergePool(ASSETS, customAssets || []);
      // Canon + custom (overlay) assets both carry `.svg` fragments — the
      // same field the offline baker rasterizes (gl/atlas.mjs bakeCombo).
      svgPool = new Map(pool.map((a) => [a.id, a.svg]));
      // Rebuild B4 (#2633) — the pieces of every rebuilt library mark are atlas cells too (rb:<id>#<k>), drawn from the
      // committed records. Baker-side only: they never enter the overlay, the take, or the resolver's pool.
      for (const [id, svg] of REBUILD_SOURCE.svgEntries()) svgPool.set(id, svg);
      // #701 — per-asset TE gradient declarations, keyed the same way. Built
      // here so the baker never has to reach back into the asset catalogue
      // (overlay assets come from the store, not from ASSETS).
      gradientPool = new Map(pool.filter((a) => a.gradient).map((a) => [a.id, a.gradient]));
      // #1433 — per-asset region records for the live baker's region
      // cells, keyed the same way (canon + overlay assets both carry
      // `.regions`: R1's bake for built-ins, #725 for imports).
      regionsPool = new Map(
        pool.filter((a) => Array.isArray(a.regions) && a.regions.length).map((a) => [a.id, a.regions]),
      );
      svgPoolRef = customAssets;
    }
    return svgPool;
  }

  /**
   * Resolve layers -> contract -> transformed payload, and ensure static
   * resources. Returns null when a bake is in flight (hold last frame);
   * throws on real errors (the tick catches and throttles).
   *
   * Spine A (#387): dtSec and loopTimeMs drive the particle physics clock.
   */
  function buildFrame(dtSec = 1 / 60, loopTimeMs = 0, { chosen = false, round = null } = {}) {
    const s = getState();
    // #2037 — the births' pre-made hand tracks the standing parent population: noted here, where
    // the frame's state is read; the derivation itself is fingerprint-gated, so a steady stage
    // costs one population read and no breeding.
    noteBirthPopulation(s);
    const { w: canvasW, h: canvasH } = authoredCanvas(s);
    const CX = canvasW / 2;
    const CY = canvasH / 2;
    // #280: during a voice MIX the loop renders the interpolated blend,
    // not the raw committed state — no hard jumps on voice switches.
    const voiceState = resolveLiveRenderState(s);
    const rawParams = voiceState.layoutParams || {};
    // A loop capture goes round only where the picture is a reading of the clock: not a playing take (its own recorded
    // frames), a paused stage (it holds still), a running MIX (it ends elsewhere), or a swarm (it remembers where it was).
    // Decided on the first frame and kept, so the file has no cut in it; a swarm that comes up meanwhile still ends it.
    if (round) round.anchor.goes ??= takeFrame() === null && s.running !== false && !s.voiceMix;
    const swarming =
      isLiveSwarmMode(rawParams.mode) ||
      isLiveSwarmMode(s.layoutParams?.mode) ||
      (s.layers || []).some((l) => isLiveSwarmMode(s.layerSnapshots?.[l.id]?.layoutParams?.mode));
    const looped = round?.anchor.goes && takeFrame() === null && !swarming ? round : null;
    const layoutParams = { ...rawParams };
    // Layers and effects come on and leave smoothly (gl/layerEase.mjs). As they are: a played take (it holds the drawn
    // ones), a test still, smoothing off, and a paused stage once its list has changed.
    const asIs = s.markLaw !== undefined || !!stillRun || s.motionSmoothing === false;
    // An export is what was chosen, not a moment half way to it, and leaves the stage's own fades alone (`chosen`).
    // While a fade is under way that frame is not the stage's, so it is resolved aside (resolveTap.mjs).
    const aside = chosen && (looped !== null || (takeFrame() === null && !layerEase.atRest(s.layers)));
    const drawnLayers = chosen
      ? s.layers
      : layerEase.view(
          s.layers,
          asIs || (s.running === false && !layerEase.knows(s.layers)),
          s.soloStash?.id ?? null,
          crossSeconds(s.layers), // a CURATE swap crosses in one beat
        );
    // The scene's own switches do the same (gl/switchEase.mjs). FILM has no half-way: the old picture melts into the new.
    const drawnLight = chosen
      ? s.light
      : switchEase.light(s.light, asIs || (s.running === false && !switchEase.knows(s.light)));
    if (!chosen && switchEase.filmTurned(s.film === true, asIs || s.running === false)) live.holdPresented();
    if (!chosen) live.setHeld(switchEase.held());

    // #417 — layer-focus swap: wipe the slider-spring cache BEFORE the
    // springs run so this frame seeds cold from the new layer's raw
    // values. Detecting the swap after the springs (first version of this
    // fix) let them ease one blended frame off the previous layer's cache
    // first — a one-frame pop of scale/alpha/count on every click.
    // First frame (lastActiveLayerId === null) skips this: the cache is
    // cold anyway. A genuine identity change keeps its cache and springs.
    // #425 also rides this flag into the resolver (adopt-only weather).
    const focusSwap = lastActiveLayerId !== null && s.activeLayerId !== lastActiveLayerId;
    if (focusSwap) {
      for (const k of Object.keys(smoothedLayoutParams)) delete smoothedLayoutParams[k];
      dialWeight.clear();
    }

    const riding = s.markLaw === undefined && s.running !== false;
    // Spine E: Sliders: current → target exp damp on the loop clock.
    // Float count; fade spawn/death. Round only when the gesture ends.
    if (s.motionSmoothing !== false) {
      const lambdaScale = typeof s.motionSmoothing === 'number' ? Math.max(0.1, s.motionSmoothing) : 1.0;
      const sliderDampFactor = 1 - Math.exp(-14 * lambdaScale * dtSec);
      for (const [k, val] of Object.entries(rawParams)) {
        if (typeof val === 'number' && s.markLaw !== 0 && WEIGHTED_DIALS.includes(k)) {
          // the dial travels with weight (gl/dialWeight.mjs); a played take already holds the drawn value, and a paused
          // stage holds the ride where it stood until the choice changes, then shows the choice
          smoothedLayoutParams[k] = riding
            ? dialWeight.step(k, val, dtSec * lambdaScale)
            : s.markLaw === undefined
              ? dialWeight.still(k, val)
              : val;
          layoutParams[k] = smoothedLayoutParams[k];
        } else if (typeof val === 'number') {
          const cur = smoothedLayoutParams[k];
          if (typeof cur !== 'number') {
            smoothedLayoutParams[k] = val;
          } else {
            const next = cur + (val - cur) * sliderDampFactor;
            smoothedLayoutParams[k] = Math.abs(val - next) < 0.005 ? val : next;
          }
          layoutParams[k] = smoothedLayoutParams[k];
        } else if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'number') {
          const cur = smoothedLayoutParams[k];
          if (!Array.isArray(cur) || cur.length !== val.length) {
            smoothedLayoutParams[k] = [...val];
          } else {
            const next = new Array(val.length);
            for (let i = 0; i < val.length; i++) {
              const nv = cur[i] + (val[i] - cur[i]) * sliderDampFactor;
              next[i] = Math.abs(val[i] - nv) < 0.005 ? val[i] : nv;
            }
            smoothedLayoutParams[k] = next;
          }
          layoutParams[k] = smoothedLayoutParams[k];
        } else {
          smoothedLayoutParams[k] = val;
        }
      }
    } else {
      for (const [k, val] of Object.entries(rawParams)) {
        smoothedLayoutParams[k] = val;
      }
    }

    // A Look is dealt once and the marks glide there (gl/lookDeal.mjs): these dials do not travel through a MIX.
    const easy = s.markLaw === undefined && s.motionSmoothing !== false;
    const dealt = easy ? lookDeal.step(s.voiceMix, rawParams, s.activeLayerId) : null;
    if (dealt) for (const [k, val] of Object.entries(dealt)) smoothedLayoutParams[k] = layoutParams[k] = val;

    // FEEL has no default either (#2827): absent is the style's own, 1, and the dial travels there and back like any other.
    let feelDial = layoutParams.feel ?? 1;
    if (typeof rawParams.feel !== 'number') {
      const cur = s.motionSmoothing !== false ? (smoothedLayoutParams.feel ?? 1) : 1;
      const pace = typeof s.motionSmoothing === 'number' ? Math.max(0.1, s.motionSmoothing) : 1;
      const next = 1 + (cur - 1) * Math.exp(-14 * pace * dtSec);
      feelDial = Math.abs(next - 1) < 0.005 ? 1 : next;
      smoothedLayoutParams.feel = feelDial;
    }

    // GROW and WAVE (gl/growLaw.mjs): the same, absent is 1.
    const restDial = (k) => {
      if (typeof rawParams[k] === 'number') return layoutParams[k];
      const cur = s.motionSmoothing !== false ? (smoothedLayoutParams[k] ?? 1) : 1;
      const pace = typeof s.motionSmoothing === 'number' ? Math.max(0.1, s.motionSmoothing) : 1;
      const next = 1 + (cur - 1) * Math.exp(-14 * pace * dtSec);
      return (smoothedLayoutParams[k] = Math.abs(next - 1) < 0.005 ? 1 : next);
    };
    const markGrow = restDial('markGrow');
    const markWave = restDial('markWave');
    const markCount = restDial('markCount');

    // CLEAR, FIT and ARRANGE have no default: a document without one is at 0, and gets there with the same weight.
    if (riding && s.motionSmoothing !== false)
      for (const k of ['clearing', 'interlock', 'arrange']) {
        if (typeof rawParams[k] === 'number') continue;
        const pace = typeof s.motionSmoothing === 'number' ? Math.max(0.1, s.motionSmoothing) : 1;
        const left = dialWeight.step(k, 0, dtSec * pace);
        if (left > 0) layoutParams[k] = left;
      }

    // Size is weight: the big marks ride the same dial slower. Absent once both have settled.
    let crookedLate = s.crookedLate; // a played take's own
    const drawnCrooked = Number(layoutParams.crooked) || 0;
    if (riding && s.motionSmoothing !== false) {
      const pace = typeof s.motionSmoothing === 'number' ? Math.max(0.1, s.motionSmoothing) : 1;
      const late = dialWeight.step('crooked:big', Number(rawParams.crooked) || 0, dtSec * pace, WEIGHT_SPEED_BIG);
      crookedLate = late === drawnCrooked ? undefined : late;
    } else if (s.markLaw === undefined && s.motionSmoothing !== false) {
      const late = dialWeight.still('crooked:big', Number(rawParams.crooked) || 0);
      crookedLate = late === drawnCrooked ? undefined : late;
    } else if (s.running !== false) {
      // a take, or smoothing off, moved the picture: when the hand is back, the dials ride on from what is on stage
      for (const k of WEIGHTED_DIALS) dialWeight.hold(k, Number(layoutParams[k]) || 0);
      dialWeight.hold('crooked:big', crookedLate ?? drawnCrooked);
    }

    // Persona plan step 6: LOIS's move is written ten times a second; the picture follows it closely, frame by frame.
    const clearNow = Number(s.stageClear) || 0;
    let stageClear = clearNow;
    if (riding) stageClear = dialWeight.step('stageClear', clearNow, dtSec, CLEAR_FOLLOW, -1);
    else if (s.markLaw === undefined) stageClear = dialWeight.still('stageClear', clearNow, -1);
    else if (s.running !== false) dialWeight.hold('stageClear', clearNow);
    // Step 7: his hush on the sound, followed the same way.
    const hushNow = Number(s.soundHush) || 0;
    let soundHush = hushNow;
    if (riding) soundHush = dialWeight.step('soundHush', hushNow, dtSec, CLEAR_FOLLOW, -1);
    else if (s.markLaw === undefined) soundHush = dialWeight.still('soundHush', hushNow, -1);
    else if (s.running !== false) dialWeight.hold('soundHush', hushNow);
    if (s.batchPaused) soundHush = 0;
    if (s.batchPaused) stageClear = 0; // a batch edition is the scene as it was rolled, never LOIS's phrase
    const stageKept = s.stageKept ?? clearStage.held(); // a played take's own

    // Spine C (#389): Advance life clock and audio ballistics on the GL loop clock

    // Process raw audio bands + beatPulse through audioBallistics
    const audioReal = !!s.audioEnabled;
    // #1475 — her set, when it is playing (null otherwise, and the frame is exactly what it was): it adds to the same
    // feed real audio uses, crossfaded by its own weight, so routes, kinemes and patterns react the same way.
    // #2976 — a test still reads neither her set nor the metro's pulse: both run on wall time, so they carry history into it.
    const synth = stillRun ? muteSourceFeed() : readSourceFeed(loopTimeMs);
    const audioOn = audioReal || !!synth;
    const realAudio = {
      rms: audioReal ? s.audioBands?.rms || 0 : 0,
      bass: audioReal ? s.audioBands?.bass || 0 : 0,
      mid: audioReal ? s.audioBands?.mid || 0 : 0,
      treble: audioReal ? s.audioBands?.treble || 0 : 0,
      beatPulse: audioReal ? s.beatPulse || 0 : 0,
    };
    const rawAudio = synth
      ? mixLevels(realAudio, synth.coarse, synth.mix, ['rms', 'bass', 'mid', 'treble', 'beatPulse'])
      : realAudio;
    // #503 — two-stage envelope, DELIBERATE (documented, pinned by
    // audioPipeline.selfcheck.mjs). Stage 1 (useAudioInput) shapes the mic
    // bands with the user's attack/decay/response knobs on the rAF clock;
    // this stage re-shapes those store bands with LIVE_BALLISTICS on the
    // GL clock: quick in, slow to settle (Matt, 2026-12-22), dt-correct.
    // Neither stage is redundant: removing one changes the response
    // character (feel) — that call is Matt's, not a cleanup. The old
    // voice/state ballistics lookup is gone (neither field ever existed).
    const ballisticsParams = LIVE_BALLISTICS;
    const shapedAudio = processBallistics(ballisticsState, rawAudio, dtSec * 1000, ballisticsParams);
    // #1010 — flux (transient punch) for MATH per-knob MOD: the positive
    // frame-to-frame delta of shaped rms. Render-only overlay, no store.
    const rmsNow = shapedAudio.rms || 0;
    const fluxNow = Math.max(0, rmsNow - lastModRms);
    lastModRms = rmsNow;

    const depth = layoutParams.audioModDepth ?? 0.65;
    const scaleModAmt = layoutParams.audioScaleMod ?? 0.45;
    const alphaModAmt = layoutParams.audioAlphaMod ?? 0.25;
    const lifeDrift = layoutParams.lifeDrift ?? 0.35;

    // Ballistics on scaleMul / alphaBoost / glow (keep silence-is-zero contract).
    // #613: the routes live in audioRoutes.mjs, shared with the STIMULI matrix.
    // #790: the scene's route table (null = default) and, only if a route reads one, the 7 meter bands.
    // #1477 — a fresh project has no routes ([]). Her set (#1475) would then drive nothing, so while it plays and the
    // artist has no routes of their own it uses the default routing; real audio never does (AUTO builds the table).
    const effRoutes = hushRoutes(effectiveRoutes(s.audioRoutes, !!synth), soundHush, s.soundLead, lastHush);
    const shapedBands = bandFeed.read({
      routes: effRoutes,
      enabled: audioOn,
      sidecar: !!(s.audioSidecar && s.audioSource?.type === 'file'),
      readBands: synth
        ? () => mixLevels(audioReal ? readMeterBandLevels() : null, synth.bands, synth.mix, BAND_KEYS)
        : readMeterBandLevels,
      dtMs: dtSec * 1000,
      params: LIVE_BALLISTICS,
    });
    const routes = audioRoutes(
      shapedAudio,
      { depth, scaleMod: scaleModAmt, alphaMod: alphaModAmt },
      effRoutes,
      shapedBands,
    );
    // The music stopped: the movers coast to a slow breath, and wake with the sound (gl/stageBreath.mjs). A played take
    // carries its own; a test still has no sound to miss.
    // MOTION, the dial over all of it: the movers slow down below BREEZE and stand at STILL. A take carries its own.
    const motion =
      stillRun || s.markLaw !== undefined
        ? MOTION_AS_MADE
        : motionFollow.step(s.stageMotion, { nowMs: loopTimeMs, dtMs: dtSec * 1000 });
    const soundCoast =
      s.coast ??
      (stillRun
        ? 1
        : coastStep(ballisticsState, {
            audioOn,
            level: Math.max(rawAudio.rms, rawAudio.bass, rawAudio.mid, rawAudio.treble, rawAudio.beatPulse),
            lost: motion.pace < 1 ? 0 : frameClock.coastLost(), // the way back to the bar waits for the full pace
            dtMs: dtSec * 1000,
          }));
    const coast = soundCoast * motion.pace;
    loopLifeT += dtSec * soundCoast;
    const calm =
      s.calm ??
      (stillRun || s.markLaw !== undefined
        ? 0
        : calmStep(ballisticsState, { move: bigMoveOn(), audioOn, level: rawAudio.rms, dtMs: dtSec * 1000 }));
    // Beat clock BC1 (#2813) — the frame's clock record: the same (loop time, kinemeRate after its audio route, BEAT)
    // the contract's kineme clock and phrase clock read, once per built frame.
    const stageRec = frameClock.tick({
      loopTimeMs,
      bpm: s.beatBpm,
      kinemeRate: applyKinemeRateAudio(layoutParams.kinemeRate ?? 1, routes.kinemeRate),
      windRate: applyKinemeRateAudio(layoutParams.kinemeRate ?? 1), // CHOREO (#3060): louder is further, never faster
      law: s.clockLaw, // Beat clock BC2c (#2814): a replayed take's law, laid over the view; live: undefined = the live law
      tempo: { by: s.beatBpmBy, tap: s.beatTap }, // Beat clock BC4 (#2816): who set the tempo, and the last tap
      coast,
      // a played take, and a test still, run every clock at the one rate they were given
      windCoast:
        s.coast !== undefined || stillRun ? soundCoast : windCoast(ballisticsState, soundCoast, frameClock.windLost()), // the breeze has its own size; the persona moves are counted on its clock and always end
    });
    const clockRec = loopedRecord(stageRec, looped && { ...looped, pace: motion.pace, lostMs: motion.lostMs }); // a loop capture reads the stage's record round its loop
    const windLoud =
      stillRun || s.markLaw !== undefined
        ? 0 // a played take carries its own (input.choreo.loud)
        : windStep(ballisticsState, { audioOn, level: rawAudio.rms, dtMs: dtSec * 1000 });

    // CHOREO (#3060): what was asked of it this frame, once, and how much of the beat and the breeze that leaves. A played
    // take has its own.
    const choreoNow = choreoInput(choreoBeatsOf(stageRec), clockRec.loop?.anchor, windLoud, stageRec.beatPos, motion);
    const gains =
      s.markLaw === undefined
        ? choreoGains(choreoNow.choreo, choreoBeatsOf(stageRec))
        : choreoGains((s.gardenLaw ?? 0) >= IDLE_GARDEN_LAW ? s.choreo : undefined, s.motionBeats); // an older take: as painted
    // #1477 — the metro's own breath: an empty table is not inert. With no audio and no set, the BEAT's pulse (the
    // dialed BPM) breathes the stage a little, exactly while the artist has no routes. Routing the beat anywhere, or
    // real audio, replaces it. (The default routes never did this with audio off: the loop reads beatPulse only
    // through the routes, and only while audio is on.)
    const metroPulse = stillRun ? 0 : clockRec.loop ? loopedPulse(clockRec) : s.beatPulse;
    routes.breathAudio = Math.min(
      0.2,
      (routes.breathAudio || 0) +
        metroStep(
          ballisticsState,
          metroBreath({ routes: s.audioRoutes, audioOn, metro: s.beatMetro, beatPulse: metroPulse }),
          clockRec.loop || s.markLaw !== undefined ? Infinity : dtSec * 1000, // a loop capture and a take: as it is
        ),
    );
    const { alphaBoost } = routes;
    if (s.markLaw !== undefined) clearHitAndCoast(ballisticsState);
    // One beat response (CHOREO #3060): the marks' swell and the whole picture's breath are one hit, softened as one.
    const beat =
      s.markLaw === undefined
        ? beatStep(ballisticsState, { size: routes.scaleMul, breath: routes.breathAudio, dtMs: dtSec * 1000 })
        : { size: routes.scaleMul, breath: 0 };
    const scaleMul = shareOfSize(beat.size, gains.beat);
    // a take carries the breath it was drawn with; one from before garden law 13 follows its routes, a little late, as it did
    const lift = s.markLaw === undefined ? beat.breath * gains.beat : (s.choreo?.lift ?? 0);
    const carries = s.markLaw === undefined || (s.gardenLaw ?? 0) >= IDLE_GARDEN_LAW;
    const followed = carries ? 0 : routes.breathAudio * gains.beat;

    // LIFE is the breeze's dial (CHOREO #3060, garden law 13). The whole picture still sways in a take from before it, and
    // on a stage of nothing but swarms before law 14, which no wind reached: never on top of the breeze.
    const played = s.markLaw === undefined ? choreoNow.choreo : s.choreo;
    const movePace = played?.pace ?? 1; // MOTION's: how fast the movers go
    const stageLaw = s.gardenLaw ?? LIVE_GARDEN_LAW;
    const lifeInWind = stageLaw >= FLOCK_GARDEN_LAW || (stageLaw >= IDLE_GARDEN_LAW && !swarmsOnly(s, layoutParams));
    const lifeNow =
      (s.gardenLaw ?? LIVE_GARDEN_LAW) >= IDLE_GARDEN_LAW ? lifeDrift * (played?.levels?.breeze ?? 1) : lifeDrift;
    const lifeSway = lifeInWind ? 0 : lifeNow;
    // Layered life LFO (incommensurate sines) from the GL loop
    const t = clockRec.loop ? loopedLife(loopLifeT, looped) : loopLifeT;
    const rawBreath = 0.55 * Math.sin(t * 0.73) + 0.3 * Math.sin(t * 1.19 + 1.7) + 0.15 * Math.sin(t * 0.29 + 4.1);

    const sway = rawBreath * calmKeeps(calm); // the whole picture's own idle sway quiets under a big moment
    const targetBreathScale = 1 + sway * 0.012 * lifeSway + followed;
    const targetBreathRot = sway * 0.6 * lifeSway;

    // Critically damp breathScale / breathRot (omega ≈ 8)
    const dampFactor = 1 - Math.exp(-8 * dtSec);
    breathScaleSmoothed += (targetBreathScale - breathScaleSmoothed) * dampFactor;
    breathRotSmoothed += (targetBreathRot - breathRotSmoothed) * dampFactor;
    // A loop capture takes no time (dtSec 0), so its breath is read, not followed, and the stage keeps its own.
    // Under law 15 (BEAT_GARDEN_LAW) on live non-loop, non-swarm-only stages, choreo/beatPulse.mjs carries raw
    // `beat.breath` per mark (staggered scale, tilt, micro-nudge) instead of zooming the whole canvas uniformly.
    // Loop captures, legacy takes (< law 15), and swarm-only stages keep `+ lift` unchanged.
    const targetMetroLift = metroBreath({
      routes: s.audioRoutes,
      audioOn,
      metro: s.beatMetro,
      beatPulse: stillRun ? 0 : 1,
    });
    if (clockRec.loop || s.markLaw !== undefined) metroLiftSmoothed = 0;
    else metroLiftSmoothed += (targetMetroLift - metroLiftSmoothed) * (1 - Math.exp(-dtSec / 0.42));
    if (metroLiftSmoothed < 1e-5) metroLiftSmoothed = 0;
    const perMarkBeat = !clockRec.loop && stageLaw >= BEAT_GARDEN_LAW && !swarmsOnly(s, layoutParams);
    const wholeStageLift = perMarkBeat ? 0 : lift;
    const breathScale = (clockRec.loop ? targetBreathScale : breathScaleSmoothed) + wholeStageLift;
    const breathRot = clockRec.loop ? targetBreathRot : breathRotSmoothed;
    // #1469 — note the frame's LIFE reading for the STIMULI readout: |breathScale − 1| over its
    // span, honest zero while the governor has motion frozen or the artist has paused — never a
    // ghost of the last live frame. The breath scale is applied here, after the resolve, so the
    // loop is its only honest source; the resolver's amounts ride the frame tap on their own
    // path (composition/motionLive folds this note into the strip's levels). Read-only: a note,
    // not a route.
    noteLifeBreath(
      frozenOf(s) || !s.running ? 0 : Math.max(Math.min(1, lifeNow - lifeSway), Math.abs(breathScale - 1) / LIFE_FULL),
    );

    const glow = routes.glow;

    // #1202 — the breath swells the whole mark: X and Y ranges get the same
    // multiplier. A legacy array scale reads as linked (Y = X).
    const sc = layoutParams.scale;
    const scX = Array.isArray(sc) ? sc : (sc?.x ?? [0.4, 1.6]);
    const scY = Array.isArray(sc) ? sc : (sc?.y ?? scX);
    const effectiveScale = [(scX[0] ?? 0.4) * scaleMul, (scX[1] ?? 1.6) * scaleMul];
    const effectiveScaleY = [(scY[0] ?? 0.4) * scaleMul, (scY[1] ?? 1.6) * scaleMul];
    const effectiveAlpha = [
      Math.min(100, (layoutParams.alpha?.[0] ?? 40) + alphaBoost * 0.4),
      Math.min(100, (layoutParams.alpha?.[1] ?? 100) + alphaBoost),
    ];

    // #278 — VJ MIX: detect palette, mode, behave, and asset changes once
    // per frame and drive the crossfade state machine.
    // Spine E: Stub chips and mode enums ride the paletteMix state machine
    // (hold pixels of A, live B). Duration = MIX slider or voice blendSeconds.
    const voiceMixSec = s.voiceMix?.durationMs ? s.voiceMix.durationMs / 1000 : null;
    const mixSeconds = voiceMixSec ?? s.paletteMixSeconds;
    const assetsKey = Array.isArray(voiceState.assets)
      ? voiceState.assets.join(',')
      : s.enabledAssets
        ? Object.keys(s.enabledAssets)
            .filter((k) => s.enabledAssets[k])
            .sort()
            .join(',')
        : '';

    if (s.activeLayerId !== lastActiveLayerId) {
      // The active layer's own id/mode/behave/assets just swapped in from
      // layersSlice's setActiveLayer — not a mode/palette edit. Re-baseline
      // before update() sees "changed" and fires a cut/dissolve for a
      // composite that never actually moved.
      if (lastActiveLayerId !== null) {
        paletteMix.resync({
          id: s.paletteId,
          overrides: s.paletteOverrides,
          userPalettes: s.userPalettes,
          mode: layoutParams.mode,
          behave: layoutParams.behave,
          assetsKey,
        });
        // #417: the slider-spring cache was already wiped at the top of
        // this frame (focus-swap check before the springs), so
        // layoutParams seeded cold from the new layer's raw values —
        // identity re-baselined here, numerics re-baselined there.
      }
      lastActiveLayerId = s.activeLayerId;
    }

    const mixEv = paletteMix.update({
      id: s.paletteId,
      overrides: s.paletteOverrides,
      userPalettes: s.userPalettes,
      mode: layoutParams.mode,
      behave: layoutParams.behave,
      assetsKey,
      mixSeconds,
      // #453: tick on the SAME accumulator the item morph reads
      // (liveResolve, input.loopTimeMs) — pause/hold rollbacks then freeze
      // both animations together and their tails land on the same frame.
      now: loopTimeMs,
      canDissolve: frameCount > 0 && !!lastFrameTarget && !contextDown,
      bakeReady: !building && !!cells,
      scrubT: s.voiceMix && !s.voiceMix.auto ? s.voiceMix.t : null,
    });
    if (mixEv.kind === 'start' && !mixEv.retarget) {
      if (!live.snapshotHoldFrame(lastFrameTarget)) paletteMix.cancel();
    }

    // #1694 slice 1 — the spawn channel's decisions from the last resolved frame, published by the
    // resolver itself (they ride this frame's input below, like every recorded decision).
    const spawnDecisions = getLastSpawnDecisions();
    // #1576 Q3 — the Queen's surge stamp: when a new counted keep has landed
    // since the last presented frame, her call is stamped on this frame's
    // input as surgeTrigger (director.nextSurgeStamp → the curation layer's
    // M9 mechanic: the new keep judged against her kept-taste anchor). The
    // stamp is data in the recorded input stream, never a surface (KC-1 DS
    // rule 10). Only presented frames evaluate it: a paused or travel-shed
    // frame must not consume a call the resolver would never see (its
    // surgeBase is null under slowRender), so the keep stays pending until
    // the instrument is alive. No growth — the overwhelming majority of
    // frames — stamps 0, and the resolver reads the frame exactly as it
    // did before Q3.
    let surgeTrigger = 0;
    if (!frozenOf(s) && s.running) {
      const nx = nextSurgeStamp(queenSeenKeeps, s.keeps);
      surgeTrigger = nx.stamp;
      queenSeenKeeps = nx.seen;
    }
    // #1837 — the trail steering feed (ACCUM rung 2 slice 2): live only while the current look
    // declares a trail weight (data/presets.js reads the `composition` param's look — look
    // data, never a layout param), the frame's creature count net of the governor's shed is
    // above zero, and the governor's steering shed (cut 1.48) is off. The grid is derived
    // after the ACCUM step (below) and held by trailGridLive; here it is only read and
    // stamped, in the alife channel's shape: the keys ride the input only while the feed is
    // live, so a take recorded without steering carries exactly the older input shape, and a
    // steering take records the grid it steered on — it replays its steering exactly.
    // #1838 — either pole makes the feed live: the ember weight, or the signed fresh weight
    // (nonzero in either direction — a fleeing look steers too).
    const trailEmberW = trailEmberWeight(layoutParams.composition);
    const trailFreshW = trailFreshWeight(layoutParams.composition);
    const trailSteerLive =
      (trailEmberW > 0 || trailFreshW !== 0) &&
      Math.max(0, ((layoutParams.creatures ?? 0) | 0) - (s.creatureShed | 0)) > 0 &&
      !s.trailSteerShed;
    const trailGridNow = trailSteerLive ? getTrailSteerGrid() : null;
    // #1923 Phase 4 — the "seed from stage" pulse is consumed EVERY frame, stamped or not: a press
    // consumed on a frame that produces no field stamp (family off, dial at 0 — Matt's ruling: the
    // field runs only while the family is on and the dial is up) is spent with no field effect, and
    // never fires late when the dial rises. The first frame adopts the store's value silently.
    const seedPulseNow = Number.isFinite(Number(s.dishLifeSeedPulse)) ? s.dishLifeSeedPulse | 0 : 0;
    const seedPressed = lastSeedPulse !== null && seedPulseNow !== lastSeedPulse;
    lastSeedPulse = seedPulseNow;
    // #1923: the idle clock ticks on the loop clock; the stamp rides the input only while a culture is awake,
    // so a take recorded with the flag off (or never idle) carries exactly the older input shape.
    const dishLifeOn = !!s.dishLife || (typeof window !== 'undefined' && !!window.__KC_DISH_LIFE);
    dishLifePhase.setEnabled(dishLifeOn);
    let dishLifeStamp = null;
    let dishFieldStamp = null; // #1923 Phase 2 — set below, only while the coupling dial is up
    let dishFieldCoupling = 0;
    let dishFieldLife = 0; // #2152 slice 1
    if (dishLifeOn) {
      const touched = consumeTouch();
      if (touched) dishLifePhase.touch(loopTimeMs, touched.source, touched.level);
      const bands = readMeterBandLevels();
      if (bands) {
        let top = 0;
        for (const k in bands) if (bands[k] > top) top = bands[k];
        dishLifePhase.touch(loopTimeMs, 'audio', top);
      }
      const tk = dishLifePhase.tick(loopTimeMs, { hasMarks: !!s.running });
      // #1923 (rebalanced): DISH LIFE is a SECONDARY read — a quiet layer the marks' Kineme culture source reads,
      // never a takeover. It runs all the time at the dial's strength; hands off long enough (the idle clock) and
      // it breathes a little more, eased — a touch eases it back down but never ends it.
      const toward = tk.status !== 'asleep' ? 1 : 0;
      const tau = toward > dishLifeBoost ? 2.5 : 0.6;
      dishLifeBoost += (toward - dishLifeBoost) * (1 - Math.exp(-Math.max(0, dtSec) / tau));
      dishLifeStamp = quietStamp(loopTimeMs, {
        strength: Number.isFinite(s.dishLifeStrength) ? s.dishLifeStrength : DEFAULT_STRENGTH,
        boost: dishLifeBoost,
        shed: s.dishLifeShed | 0,
      });
      // #1923 Phase 2 slice A — the field culture: stamped only while the coupling dial is up (the
      // ruled on-switch), on the same loop clock, the governor's shed riding it like every culture
      // stamp. The dial rides beside it (dishFieldCoupling) so the take's input log accounts for
      // the exact strength that acted, frame by frame — no dial, no keys, the older input shape.
      const couplingDial = Number.isFinite(s.dishLifeCoupling) ? s.dishLifeCoupling : 0;
      // #2152 slice 1 — the LIFE dial (assets fade and die) is its own dial; either dial alone wakes the field culture. Each rides
      // the input beside the stamp (dishFieldCoupling / dishFieldLife) so a take's log accounts for what acted.
      const lifeDial = Number.isFinite(s.dishLifeAssets) ? s.dishLifeAssets : 0;
      if (couplingDial > 0 || lifeDial > 0) {
        // #1923 Phase 4 — the re-seed interval detent rides the stamp as cycleGens (it has ridden
        // every field stamp since Phase 1; the control only chooses its value), and a consumed
        // seed press rides THIS frame's stamp as `seed` — an early boundary in the recorded
        // stream, so a take that contains a press replays it exactly. The cycle clock itself is
        // untouched: the stamp stays fieldStamp's pure derivation of loop time.
        dishFieldStamp = fieldStamp(loopTimeMs, {
          shed: s.dishLifeShed | 0,
          cycleGens: clampCycleGens(s.dishLifeCycleGens),
        });
        if (seedPressed) dishFieldStamp = { ...dishFieldStamp, seed: true };
        dishFieldCoupling = couplingDial;
        dishFieldLife = lifeDial;
      }
    } else {
      clearTouch();
    }
    if ((dishLifeStamp !== null) !== dishLifeWasAwake) {
      dishLifeWasAwake = dishLifeStamp !== null;
      s.setDishLifeAwake?.(dishLifeWasAwake); // the governor's sensor — published on transitions only
    }
    // #1997 FERROFLUID — the dish's second mode, the culture's sibling: while the mode is on
    // (the chip, or the headless flag), the loop stamps the fluid's cycle clock on the input,
    // with the magnets and the three dials riding beside it — the stamp is a pure function of
    // the loop clock (simulation time: PERF PAUSED and hidden tabs still the fluid with
    // everything else), the shed rung rides it, and the take records the whole conversation.
    // Off: no keys at all — a take recorded with the fluid off carries exactly the older shape.
    const dishFluidOn = !!s.dishFluid || (typeof window !== 'undefined' && !!window.__KC_FERROFLUID);
    const dishFluidStamp = dishFluidOn ? fluidStamp(loopTimeMs, { shed: s.dishFluidShed | 0 }) : null;
    const dishFluidDial = dishFluidOn
      ? {
          flow: Number.isFinite(s.dishFluidFlow) ? s.dishFluidFlow : 0.5,
          pull: Number.isFinite(s.dishFluidPull) ? s.dishFluidPull : 0.7,
          couple: Number.isFinite(s.dishFluidCouple) ? s.dishFluidCouple : 0.5,
        }
      : null;
    if ((dishFluidStamp !== null) !== dishFluidWasAwake) {
      dishFluidWasAwake = dishFluidStamp !== null;
      s.setDishFluidAwake?.(dishFluidWasAwake); // the governor's sensor — published on transitions only
    }
    // K1 slice 4c — the GPU fluid's field for this frame, as the recorded input (null = the JS kernel runs, as always).
    let dishFluidCells = null;
    if (dishFluidStamp && typeof window !== 'undefined' && window.__KC_GPU_FLUID) {
      try {
        if (!gpuFluidHost && !live.getGL().isContextLost()) gpuFluidHost = createGpuFluidHost(live.getGL());
        const field = gpuFluidHost
          ? gpuFluidHost.frame({
              stamp: dishFluidStamp,
              seed: s.seed,
              magnets: s.dishFluidMagnets || [],
              dial: dishFluidDial,
              aspectHW: canvasW > 0 && canvasH > 0 ? canvasH / canvasW : 0.7,
              coupleField: getLastDishCultureField(),
            })
          : null;
        if (field) {
          if (field !== gpuHostField) {
            gpuHostField = field;
            gpuCells = packFluidCells(field.density, field.step);
          }
          dishFluidCells = gpuCells;
        }
      } catch (e) {
        console.warn('[gpuFluid] disabled for this session:', e && e.message ? e.message : e);
        window.__KC_GPU_FLUID = false; // fail soft: the JS kernel is the reference backend (K0 R4)
      }
    } else if (gpuFluidHost) {
      gpuFluidHost.dispose();
      gpuFluidHost = null;
      gpuHostField = null;
      gpuCells = null;
    }
    // K2 slice 2b — the GPU culture's grid for this frame, as the recorded input (null = the JS culture runs, as always).
    let dishCultureCells = null;
    const fluidTexNow = gpuFluidHost && dishFluidCells ? gpuFluidHost.fluidTexture() : null;
    if (dishLifeStamp && typeof window !== 'undefined' && window.__KC_GPU_CULTURE && (!dishFluidStamp || fluidTexNow)) {
      try {
        if (!gpuCultureHost && !live.getGL().isContextLost())
          gpuCultureHost = createGpuCultureHost(live.getGL(), STAGE_COLS, STAGE_ROWS);
        const seedState = getLastDishHostSeed();
        const couple = dishFluidDial ? Math.min(1, Number(dishFluidDial.couple) || 0) : 0;
        const field = gpuCultureHost
          ? gpuCultureHost.frame({
              stamp: dishLifeStamp,
              seedState,
              fluid:
                fluidTexNow && couple > 0
                  ? { tex: fluidTexNow, strength: couple, seed: seedState ? seedState.biasSeed : 0 }
                  : null,
            })
          : null;
        if (field) {
          if (field !== gpuCultureField) {
            gpuCultureField = field;
            gpuCultureCells = packCultureCells(field.grid, field.gen);
          }
          dishCultureCells = gpuCultureCells;
        }
      } catch (e) {
        console.warn('[gpuCulture] disabled for this session:', e && e.message ? e.message : e);
        window.__KC_GPU_CULTURE = false; // fail soft: the JS kernel is the reference backend (K0 R4)
      }
    } else if (gpuCultureHost) {
      gpuCultureHost.dispose();
      gpuCultureHost = null;
      gpuCultureField = null;
      gpuCultureCells = null;
    }
    // #2006 slice 3 — the review morph stamp: while the standing review
    // record carries a ladder adjustment, the resolver settles the repair
    // as one planned morph (gl/liveResolve's review channel). The stamp
    // is a pure function of the banked record — its key names the landing
    // (seed|stream), its seed and duration are the adjustment's own, and
    // `review` is the transform standing on the form (null for a re-deal
    // or a cut, whose settles ride the keyed joiner/leaver pairing). It
    // rides the input only while such a record stands, so a take recorded
    // without one carries exactly the older input shape, and a take that
    // records it replays the settle from the stamp + the resolver's
    // snapshotted channel state — the loop never re-runs on a replay.
    const reviewRec = s.fieldReview?.adjustment ? s.fieldReview : null;
    const reviewMorphStamp = reviewRec
      ? {
          key: `${reviewRec.seed}|${reviewRec.stream}`,
          seed: reviewRec.adjustment.morph.seed,
          dur: reviewRec.adjustment.morph.dur,
          review: reviewRec.adjustment.final ?? null,
        }
      : null;
    // #2104 — the frame's standing world, through the door once (the store's value, or the
    // playing take's via the overlaid store view). It rides the resolve input only while a
    // world stands, so a world-less frame's input — and any take recorded from it — carries
    // exactly the older input shape.
    const worldNow = sanitizeWorld(s.world);
    // K3 contacts producer — the fresh GPU contact list for this frame's pass, as the recorded input (null = the grid pass, as always).
    let dishContactStamps = null;
    const wantContacts =
      !gpuContactsDead && gpuContactsWanted(layoutParams, typeof window !== 'undefined' ? window : null);
    if (wantContacts) {
      try {
        if (!gpuContactsHost && !live.getGL().isContextLost()) gpuContactsHost = createGpuContactsHost(live.getGL());
        dishContactStamps = gpuContactsHost ? gpuContactsHost.take() : null;
      } catch (e) {
        gpuContactsDead = true; // fail soft: the grid pass is the reference (K0 R4)
        console.warn('[gpuContacts] disabled for this session:', e && e.message ? e.message : e);
      }
    } else if (gpuContactsHost) {
      gpuContactsHost.dispose();
      gpuContactsHost = null;
    }
    // #2153 — the performer's hand, consumed once per frame like the touch bus:
    // the camera hook publishes samples to the hand bus and the loop stamps the
    // recorded input from the latest one, so the log stays the authority. A
    // present hand IS the frame's attractor — it conducts, a hand in the room
    // with LOIS and DAVIS, and the pointer hover yields while it is in the
    // room. Pen down (pinch lifts the pen), it paints in the dial's mode
    // (state.handMode): a scent deposit and a marks press ride the input into
    // the resolver; a wet stamp rides it too and joins the wet-frame request
    // from the frame's effective input below — the same path live and
    // replayed, so a take renders its painting exactly. Every hand key rides
    // only on a frame the hand actually paints, so a hand-less frame — and
    // any take recorded without a hand — carries exactly the older input
    // shape. HAND off, nothing is consumed and nothing changes.
    const handSample = s.handEnabled ? consumeHandSample() : null;
    const handPresent = !!(handSample && handSample.present);
    const handX = handPresent ? handSample.nx * canvasW : 0;
    const handY = handPresent ? handSample.ny * canvasH : 0;
    const handPen = handPresent && handSample.penDown;
    if (handPen) noteTouch('hand', 1); // the performer touched the instrument (#1923's bus, the pointer's parity)
    const handMode = handPen ? s.handMode : null;
    const pressPoint = (() => {
      const p = viewRef.current?.press?.current;
      return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
    })();
    // the deal-on-enable slice (2728) — turning CAST on deals a cast: an off→on transition bumps the deal count,
    // which rides the input below (and so the take) and folds into the cast's seed, as a press's reseed would.
    // Seen here, where every frame's gate is read, so a toggle, a recipe, an undo — any path that turns CAST
    // on — deals exactly once.
    if (s.castOn === true && !castWasOn) castDealCount += 1;
    castWasOn = s.castOn === true;
    // Beat clock BC6 (#2818): the dish eats the loop's delta (0 while held); its stamp rides the input below.
    const culture = feedCultureFrame(standingCultureWorld(), {
      dtSec,
      held: !cells || frozenOf(s) || !s.running, // no atlas yet: this frame is rejected and its loop time rolled back
      nowMs: loopTimeMs,
      takeStarts: isRecordingPerformance() && performanceFrames() === 0, // #2959: a take casts its dish fresh
    });
    if (aside) resolveNextAside();
    // GROW: beats since the last big moment, while its redraw lasts. Recorded: a take knows it wherever it is entered.
    const markClock =
      !clockRec.loop && Number.isFinite(s.markClock) ? s.markClock : markClockOf(clockRec, choreoNow.choreo); // a take's own
    const growBeats = markClock / MOTION_SEC_PER_BEAT;
    const growHit = s.markLaw === undefined && !stillRun && !chosen ? growHits.step(calm, growBeats) : null;
    const liveSince =
      growHit !== null && growBeats - growHit < HIT_BEATS ? Math.max(0, growBeats - growHit) : undefined;
    const growSince = s.markLaw === undefined ? liveSince : s.growSince;
    let resolved = resolver.resolveLayers({
      sleight: 1, // #2868: the play timeline may re-time this take's glides (an older take lacks it and plays as recorded)
      frameClock: clockRec, // Beat clock BC1 (#2813): the record rides the input (the bus reads it; law v0: nothing else)
      ...(growSince !== undefined ? { growSince } : {}),
      ...(calm > 0 ? { calm } : {}), // how far a big moment calms the layers not in hand; recorded
      ...(coast !== 1 ? { coast } : {}), // recorded, so a take slows where the stage did; absent = full speed
      ...(lookDeal.ids() ? { lookDeal: lookDeal.ids() } : {}), // a layer's number goes up when a Look is dealt to it
      ...(crookedLate !== undefined ? { crookedLate } : {}), // only while the big marks are still on their way
      markLaw: s.markLaw ?? LIVE_MARK_LAW, // recorded, so the take is drawn under the law it was painted under
      ...culture, // Beat clock BC6 (#2818): the dish's frame stamp; gate off or an older law adds no key
      ...(worldNow ? { world: worldNow } : {}),
      ...(stageClear !== 0 ? { stageClear } : {}), // LOIS's cut, as it was drawn: recorded, so a take replays it; the resolver ignores it
      ...(soundHush > 0 && s.soundLead ? { soundHush, soundLead: s.soundLead } : {}), // step 7: recorded too, the resolver ignores it
      ...(stageKept.length ? { stageKept } : {}), // and the marks that stay, so a take joined halfway keeps the same ones
      ...(dishLifeStamp ? { dishLife: dishLifeStamp, ...(dishCultureCells ? { dishCultureCells } : {}) } : {}),
      ...(dishFieldStamp
        ? {
            dishField: dishFieldStamp,
            dishFieldCoupling,
            // #2152 slice 3 — dishFieldEase marks that the field's consumers ease across a cycle roll. A take recorded
            // before the slice lacks it and replays with the roll as recorded.
            dishFieldEase: 1,
            // #2152 slice 2 — dishFieldBorn marks that Life births copies of the marks. A take recorded before the slice
            // lacks it and replays exactly as recorded (fade and die only).
            ...(dishFieldLife > 0 ? { dishFieldLife, dishFieldBorn: 1 } : {}),
          }
        : {}), // #1923 Phase 2 (+ #2152 LIFE dial, only when up)
      ...(dishFluidStamp
        ? {
            dishFluid: dishFluidStamp,
            dishFluidMagnets: s.dishFluidMagnets || [],
            dishFluidDial,
            ...(dishFluidCells ? { dishFluidCells } : {}),
            // one force seam (Matt, 2026-11-16): the marker that the fluid moves the stage's own marks. A take recorded
            // before the seam lacks it and replays exactly as it was recorded (no format break).
            dishFluidMarks: 1,
          }
        : {}), // #1997 (+ K1 4c: the GPU field, when that backend runs) — stamp + magnets + dials, only while the mode is on
      ...(dishContactStamps ? { dishContactStamps } : {}),
      ...(gpuSwarmLiveWanted(layoutParams, typeof window !== 'undefined' ? window : null) ? { swarmGpu: 1 } : {}), // K3 takeover: the recorded switch
      ...(reviewMorphStamp ? { reviewMorph: reviewMorphStamp } : {}),
      canvasW,
      canvasH,
      layers: drawnLayers,
      activeLayerId: s.activeLayerId,
      layerSnapshots: s.layerSnapshots,
      soloStash: s.soloStash, // #1010 — MATH solo: renderer seeds mid-grey
      seed: s.seed,
      seedOffsets: s.seedOffsets,
      paletteId: voiceState.paletteId,
      paletteOverrides: voiceState.paletteOverrides,
      userPalettes: s.userPalettes,
      layoutParams,
      caGrid: s.caGrid,
      enabledAssets: s.enabledAssets,
      shapeLevels: s.shapeLevels, // #733
      assetWeightOverrides: s.assetWeightOverrides,
      // #2037 — the pool the resolver places from carries the stage-born children's tiles beside
      // the overlay; the merged list is what the take records, so a kept take replays its births.
      customAssets: stagePool(s),
      quality: s.quality,
      // #425 — resolver-side life drift: per-layer locks + batch gate;
      // slowRender below already folds !running. focusSwap tells the
      // resolver to adopt the swapped-in seed without reseeding weather.
      lockedParams: s.lockedParams,
      batchPaused: s.batchPaused,
      focusSwap,
      wantSkeletons, // Phase 2 S1 — a skeleton consumer is live (the ?debug=skeleton overlay); the creature builder builds bones only then
      wantEngraving, // Phase 2 S4 — the engraved body finish is a shipped look (default on in createLiveLoop); the builder binds spine joints to body items only when asked. A future governor shed rung flips this input, the way perfTier1 sheds passes
      room: readRoomCodes(), // #1949 — Lois's face + Davis's state for the creature rigs; recorded with the take, replayed from it
      band: getStressState().band, // Phase 2 S5 — the band reader's filtered band for this frame (null until it runs); recorded with the take, so a take replays its creatures' postures exactly
      smoothed: getStressState().smoothed, // Phase 2 S5 — the reader's smoothed stress; the pose blend rides it, never the raw value

      perfClampOverride: s.perfClampOverride,
      perfTier1: s.perfTier1,
      assetThin: s.assetThin,
      // Pausing freezes the instrument: swarm physics halts (same slot the
      // governor's slowRender uses) and the tick holds the last frame.
      slowRender: frozenOf(s) || !s.running,
      // #1151 — OS reduced-motion damps palette-breath to zero (DS rule 7).
      // Read per frame: the preference can change at runtime.
      reducedMotion: typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      beatDrive: audioOn ? shapedAudio.beatPulse : null, // #1128 THUMP: a real beat or nothing
      assetStill: s.assetStill, // #1128: assets the artist pinned still
      creatureCount: Math.max(0, ((layoutParams.creatures ?? 0) | 0) - (s.creatureShed | 0)), // #1694 slice 1: the artist's number rides the input now — the resolver's spawn state reads it there · slice 2: net of the governor's creature shed (the overlay never writes the artist's count; a take records the count the frame actually ran with, so a shed frame replays shed) · slice 3: the artist's number is the BUILD param `creatures` — the same spring-damped layoutParams every slider rides (| 0 keeps the stamp the integer the spawn channel has always read); the retired store field and DIRECTORS stepper are gone
      travelShed: !!s.travelShed, // #1574: the governor's travel shed (cut 1.6) rides the input like the creature shed — a take records the shed the frame actually ran with, so a shed frame replays shed (marks settled home)
      travelIpadClass: isIpadClassDevice(), // #1574 Q2: the device class the governor's traveler budget (data/quality.js TRAVEL_BUDGETS) reads — a machine key, stamped from the device like the region budget's class; a take records the class it ran on, so it replays with the same traveler selection
      surgeTrigger, // #1576 Q3: the Queen's surge call — 0 on every frame but the one a counted keep lands on (see the stamp above buildFrame's resolver call); a taste call stamped from the recorded keeps ledger, recorded with the take like every input, so a take that surged replays the surge exactly
      assetOptions: s.assetOptions, // #1694 slice 2: tile options (the citizen's family) ride the input like assetStill — recorded in takes, replayed from takes
      dishPins: s.dishPins, // #1355: wet-lab pins (scene coords), recorded with the take
      dishTraits: spawnDecisions ? spawnDecisions.dishTraits : [], // #1356 step 2: each moth's traits, shifted once at birth by Davis; recorded with the take
      dishLimbs: spawnDecisions ? spawnDecisions.dishLimbs : [], // #1355 step 5: pairs of wings per pin (the crowd decides); recorded with the take
      dishFormed: spawnDecisions ? spawnDecisions.dishFormed : [], // #1355: which pins formed (decided from the previous frame); recorded, so a take replays its creatures
      dishHosted: spawnDecisions ? spawnDecisions.dishHosted : [], // #1634 slice 2: which pin hosts the dish creature (the first formed); recorded like the rest
      dishPressure: spawnDecisions ? spawnDecisions.dishPressure : [], // #1634 slice 3: each pin's dish pressure (0..1); the limb grows by it; recorded like the rest
      creatureFacing: true, // #1732: the dish creature's heading leans with the field's flow and the attractor (absent on older takes = the older heading)
      creatureBounds: true, // #1731: the dish creature's discs reflect off the stage edge (absent on older takes = no bounds)
      patternGround: true, // #1796: the PATTERN ground feels what presses it (absent on older takes = clean ground, the older frames)
      // #1734-#1738: the ALife channel (genome, chemistry, learning, dreaming, breeding) — ?alife=1. Keys present only
      // when on, so a take recorded without it carries exactly the older input shape. dishGenomes: each pin's genome
      // (bred from keeps or wild), decided by the spawn channel and recorded, so a take replays the animal without the
      // pool; creatureKeeps: the keep serial — a rise consolidates what the creatures learned.
      ...(alifeOn
        ? {
            creatureAlife: true,
            dishGenomes: (spawnDecisions && spawnDecisions.dishGenomes) || [],
            creatureKeeps: (spawnDecisions && spawnDecisions.creatureKeeps) || 0,
          }
        : {}),
      // #1837 — the trail steering channel (see the stamp above buildFrame's resolver call):
      // the look's weights and the held grid, present only while the feed is live; each pole's
      // key rides only when that pole is declared, so an ember-only take carries exactly the
      // slice-2 shape and a pre-slice take carries neither. The governor's shed rides on its
      // own key whenever it stands, so a shed frame replays shed and its moths walk home on
      // the recorded word. #1838: trailFresh is the signed fresh weight.
      ...(trailSteerLive
        ? {
            ...(trailEmberW > 0 ? { trailEmber: trailEmberW } : {}),
            ...(trailFreshW !== 0 ? { trailFresh: trailFreshW } : {}),
            ...(trailGridNow ? { trailGrid: trailGridNow } : {}),
          }
        : {}),
      ...(s.trailSteerShed ? { trailSteerShed: true } : {}),
      // #2327 (gait ruling 5) — constructs draw as live pieces while the CONSTRUCTS gate is on and the governor has not
      // collapsed them (cut 6.5). Stamped only when on, so a frame without it carries exactly the older input shape and a
      // take replays what the frame ran with.
      ...(s.constructLead === true && !s.constructCollapse ? { constructPieces: true } : {}),
      // Casting C4 (#2599) — the CAST gate, stamped only when on, so a frame without it carries exactly the older input shape.
      ...(s.castOn === true ? { castOn: true } : {}),
      // teamLab TL3.2 (#2740) — the LIFECYCLE gate, stamped only when on (a frame without it carries exactly the older input
      // shape), and the performer's contact: a pen-down hand while it is on scatters the citizen under it. Both ride the input,
      // so a take replays the lifecycle it ran with and never re-derives a touch.
      // TL4.2 (#2743): the TRAILS dial (layoutParams.trails, 0..1) rides the resolver input only while > 0, and the governor's rung
      // with it, so a take records both and TRAILS 0 is the input exactly as it was.
      ...(layoutParams.trails > 0 ? { trails: layoutParams.trails } : {}),
      ...(layoutParams.trails > 0 && trailsShed({ perfTier1: s.perfTier1, quality: s.quality })
        ? { trailsShed: true }
        : {}),
      // GARDEN GD8 (#2844): the governor's GARDEN shed level as the rungs it sheds (null at level 0: no key), recorded
      ...(() => {
        const g = gardenShedInput(s.gardenShedLevel);
        return g ? { gardenShed: g } : {};
      })(),
      // #2986 — what the water does at the GARDEN marks, read after the last field step (one frame behind, G17). No key
      // without live water. The carry never reads the field itself, so a take replays the water it was drawn with.
      ...(gardenWater ? { gardenWater } : {}),
      ...(s.lifecycle === true ? { lifecycle: true } : {}),
      // TL3.3 (#2741): the pointer's press (mouse / touch, viewRef.press from the canvas) is the same contact — a pen-down hand
      // wins when both are down. Recorded in the input like the hand, so replay reproduces the touch.
      ...(s.lifecycle === true && handPen ? { lifecycleHand: { x: handX, y: handY } } : {}),
      ...(s.lifecycle === true && !handPen && pressPoint
        ? { lifecycleHand: { x: pressPoint.x, y: pressPoint.y } }
        : {}),
      // Casting C6 (#2601) — the standing casts ({ sig, cast } by layer), recorded in the input so a take replays the cast
      // it ran with and never re-derives it. Only while CAST is on and a cast stands; a recast stamps the frame after.
      ...(s.castOn === true && castStamp ? { casts: castStamp } : {}),
      // Casting C9 (#2604) — the QUEEN's recast epoch and the beat that eases it, and the hero slots the hand pinned. Stamped
      // only when they stand, so a frame without them carries the older input shape; a take replays them.
      // BC4 (#2816): the clock's BPM, not the store's: while the QUEEN's glide runs, the store already holds its target
      ...(s.castOn === true && getCastEpoch() > 0 && clockRec.bpm > 0
        ? { castRecast: { epoch: getCastEpoch(), beatMs: 60000 / clockRec.bpm } }
        : {}),
      // Casting C10 (#2605) — TASTE's steps ({ count, room, contrast }), only once something has stepped; a take records them.
      ...(s.castOn === true && getCastSteps() ? { castSteps: getCastSteps() } : {}),
      // Casting C11 (#2606) — the Cast list's hand: the pinned hero slots and the muted kinds, only while CAST is on and the hand
      // holds something; a take replays them.
      ...(s.castOn === true && s.castHand && s.castHand.locks && s.castHand.locks.length
        ? { castLocks: s.castHand.locks }
        : {}),
      // #2691 — the hero-style lean (the standing chapter's style, the active Voice's styles): a recorded input, only while CAST
      // is on and something leans, so a take replays the weights the pick used.
      ...(s.castOn === true && castLeanOf(s) ? { castLean: castLeanOf(s) } : {}),
      ...(s.castOn === true && muteKeysOf(s.castHand).length ? { castMute: muteKeysOf(s.castHand) } : {}),
      // the deal-on-enable slice (2728) — the turn-on deal count, only while CAST is on and a deal stands, so a
      // frame without it carries exactly the older input shape; a take records the deal it ran with and replays it.
      ...(s.castOn === true && castDealCount > 0 ? { castDeal: castDealCount } : {}),
      // #2329 (gait M3) — the moving gaits the constructs wear, with the tempo: stamped only while pieces may deal and
      // some gait moves, so a frame without it carries the older input shape. A take replays the stamp; nothing re-picks.
      ...(s.constructLead === true && !s.constructCollapse && gaitStampOf(s.gaitAssignments, s.beatBpm)
        ? {
            gaits: gaitStampOf(s.gaitAssignments, s.beatBpm),
            // #2827: the FEEL dial, halved while LOIS's cut stands; a dial the artist locked is theirs, cut or not
            gaitFeel: feelNow(feelDial, s.lockedParams?.feel ? 0 : stageClear),
          }
        : {}),
      assetAttach: s.assetAttach, // #1355: the artist's attach points (where the wings join)
      scaleMul,
      alphaBoost,
      effectiveScale,
      effectiveScaleY, // #1202
      effectiveAlpha,
      motionSmoothing: s.motionSmoothing,
      phraseWrapGen: s.phraseWrapGen || 0,
      attractor: handPresent ? { x: handX, y: handY } : (viewRef.current?.attractor?.current ?? null), // #2153: the hand conducts while it is in the room
      // #2153 — the stroke's writing, one key per mode, only on a painted frame (see the hand block above).
      ...(handMode === 'scent' ? { handScent: { x: handSample.nx, y: handSample.ny } } : {}),
      ...(handMode === 'marks'
        ? { handPress: { x: handX, y: handY, vx: handSample.vx * canvasW, vy: handSample.vy * canvasH } }
        : {}),
      // #2759 — the moving hand stirs the wet field. A take recorded before it lacks the mark and paints as it did.
      ...(layoutParams.accumulationWetness > 0 ? { handStirs: 1 } : {}),
      ...(handMode === 'wet' ? { handWet: [{ x: handX, y: handY, amount: HAND_WET_AMOUNT }] } : {}),
      // Spine A (#387): dt clock — loop-owned time, not Date.now().
      dtSec,
      loopTimeMs,
      // Item-morph (chip clicks): same duration the pixel dissolve used to
      // use. mixSeconds<=0 means "instant", same as before.
      mixSeconds,
      ...(s.colorMode === 'WASH' ? { stateWave: true } : {}), // teamLab TL5.3 (#2751, Matt's 1-line grant): state changes ride the wave
      ...seasonInput(s, loopTimeMs), // teamLab TL7.2 (#2750): the season's phase and leans; SET off adds no key
      ...(clockRec.loop
        ? choreoNow
        : withBeatLift(withLift(choreoNow, lift), perMarkBeat ? Math.max(0, beat.breath, metroLiftSmoothed) : 0)), // CHOREO (#3060): {} unless a level or a move was asked for; a loop holds its first frame's levels
      ...gardenStillInput(choreoBeatsOf(clockRec)), // GARDEN GD7 (#2843, G28): {} unless the room said "still"
      // teamLab TL8.2 (#2756): the stillness leans and the moving hand's line; LIFECYCLE off adds no key
      ...stillnessInput(s, loopTimeMs, {
        hand: handPresent ? { x: handX, y: handY } : (viewRef.current?.attractor?.current ?? null),
        pressed: handPen || !!pressPoint,
      }),
      beatMs: clockRec.bpm > 0 ? 60000 / clockRec.bpm : null, // teamLab TL1.2 (#2733, Matt's 1-line unfence): the BEAT clock's beat, so the motion law's floors bind in beats
    });
    castStamp = s.castOn === true ? getLastCasts() : null; // Casting C6 — the stamp for the next frame's input
    setCastBase(castStamp, getLastCastMarks()); // Casting C10 — TASTE judges the base cast the stamp carries
    // #2675 — TYPE OFF: the display mute, applied HERE, on the presentation side of the
    // resolver's output, live stage only. The frame input above carries no trace of it:
    // that input is exactly what the input log / performance file records (resolveTap),
    // and the issue's scope keeps the mute out of every take — a take recorded while
    // muted replays with its type standing, as the poem record stands. The resolver's
    // own output (what the taps hash into the take's checkpoints) is likewise the
    // unmuted frame; only what this loop goes on to present is filtered.
    if (s.typeMuted) resolved = withoutStageType(resolved);
    const gardenNow = resolver.gardenAwake(); // GARDEN GD8 (#2844): the governor's sensor (no garden moving, no rung spent)
    if (gardenNow !== gardenWasAwake) {
      gardenWasAwake = gardenNow;
      s.setGardenAwake?.(gardenWasAwake);
    }
    // #2327 review — the governor's construct collapse rung arms only while constructs are actually dealt as pieces
    // (today none moves, so it never does). The store is written only when the answer changes.
    {
      const dealtNow = constructPiecesDealtTotal();
      const piecesLive = dealtNow !== lastConstructDealt;
      lastConstructDealt = dealtNow;
      if (piecesLive !== (s.constructPiecesLive === true)) getState().setConstructPiecesLive(piecesLive);
    }
    // K3 contacts producer — queue detection on this frame's end-of-step body table (never waits; the list lands on a later frame).
    if (gpuContactsHost) {
      try {
        gpuContactsHost.submit(getLastDishContactTable());
      } catch (e) {
        gpuContactsDead = true;
        gpuContactsHost.dispose();
        gpuContactsHost = null;
        console.warn('[gpuContacts] disabled for this session:', e && e.message ? e.message : e);
      }
    }

    // #1694 slice 1 — the homes write-back: the resolver's spawn state moved the standing homes on
    // this frame (homesChanged — the exact condition App's frame tap used to write on), so the store's
    // dishPins follow them and the next frame's input carries the new homes.
    const spawnNow = getLastSpawnDecisions();
    if (spawnNow && spawnNow.homesChanged) {
      try {
        s.setDishPins(spawnNow.dishPins);
      } catch {
        /* store gone */
      }
    }

    // Node-count instrumentation (footer readout), store-owned.
    let nodes = 0;
    for (const r of resolved) if (!r.isFx) nodes += r.items?.length || 0;
    if (nodes !== lastNodeCount) {
      lastNodeCount = nodes;
      try {
        s.setNodeCount(nodes);
      } catch {
        /* store gone */
      }
    }

    // #624 WASH / #625 INJECT color modes: on a palette change each item
    // adopts the new ink/accent on its own seeded schedule — WASH soaks on a
    // center-out wavefront, INJECT dyes the field first and the agents catch
    // up. No dissolve, no scale — color never touches the item morph.
    // Mutates the frame-temporary items in place, so the contract below
    // carries the tints to the live GPU tint shader (u_liveTint).
    const activePalette = resolvePalette(voiceState.paletteId, voiceState.paletteOverrides, s.userPalettes);
    const tintArgs = {
      identity: paletteIdentity(s.paletteId, s.paletteOverrides, s.userPalettes),
      mode: s.colorMode,
      // teamLab TL5.2 (#2747) — the motion law the wash runs under: the take being replayed (its own, laid over the view), else the
      // live law (undefined → tintWash's default), so a v0 take washes Euclidean on replay.
      law: s.motionLaw,
      mixSeconds,
      now: loopTimeMs,
      seed: s.seed,
      // #2104 step 4 — the world's GROUND is the stage's ground: while a world stands, the
      // tint machines soak toward the world's ground instead of the palette's bg (the wash /
      // inject events, the frame clear and the ACCUM fade all follow this one value, the
      // #1923 fold's own seam). White / transparent stay the performer's overrides, upstream.
      bg: worldNow ? worldNow.ground : activePalette.bg,
      lastResolved,
    };
    const washEv = tintWash.update(tintArgs);
    const injectEv = tintInject.update(tintArgs);
    if (washEv.washing) applyWash(resolved, washEv);
    if (injectEv.injecting) applyInject(resolved, injectEv);

    // #624/#625 — in WASH the field soaks with the wave, in INJECT the
    // field dyes first on the fast envelope. The event's bg is the lerped
    // field color while a soak/propagation runs, the plain palette bg
    // otherwise.
    let bgCss =
      bgMode === 'white'
        ? '#ffffff'
        : bgMode === 'transparent'
          ? null
          : s.colorMode === 'INJECT'
            ? injectEv.bg
            : washEv.bg;
    // #1923 Phase 2 slice D — the coupling's background fold: the resolver just published this
    // frame's coupling read (the dish-mean level of the publication the frame's other consumers
    // read, shed-folded, one frame behind); the loop owns the background, so it folds the hex it
    // dealt — a bounded mix toward white (alive dish) or black (dead), centred exact. PALETTE
    // PATH ONLY: white and transparent are the performer's explicit backdrop overrides, not the
    // scene's background, and are never tinted by the culture. At dial 0 the resolver publishes
    // no read and bgCss is the dealt value, byte for byte; a centred field folds to the dealt
    // hex untouched (cultureBackgroundHex returns its input at shift 0). Everything downstream
    // of bgCss — the renderer's clear, ACCUM's begin and fade target, the wet ground, the
    // recorded take — follows the one folded value.
    if (bgMode === 'palette' && bgCss) {
      const couplingBg = getLastCouplingBackground();
      if (couplingBg) {
        bgCss = cultureBackgroundHex(bgCss, cultureBackgroundShift(couplingBg.meanLevel, couplingBg.coupling));
      }
    }
    lastResolved = resolved;
    // #2951 — the grazers erase to the background this frame shows. On copies, after the resolver and the tints: a take records
    // and hashes what it always did, and played over another background it erases to that one.
    resolved = grazersOnGround(resolved, bgCss);
    // TL4.2 (#2743) — the TRAILS lines, read AFTER WASH/INJECT/FADE so a line carries its mark's current ink. Out of band, like the
    // field body's density: they ride the payload, never the contract or the take hash. Null (no key) when TRAILS is off.
    const trailData = trailInstances(resolved);
    applyPatternAudio(resolved, routes.pattern); // #1110: audio moves a pattern track's params, per frame, never the stored block

    // #2178 — the ferrofluid's channel facts, published by the resolver with this frame
    // (getLastDishFluidPlan, the getLastDishWet pattern): the body's descriptor rides the
    // contract doc below; the pull read rides it too (the creature expansion consumes it
    // there — it never lands on the contract); the density itself rides the payload, out
    // of band. No fluid this frame → no keys anywhere, and the frame is byte-identical.
    const fluidPlan = getLastDishFluidPlan();

    // #2568 slice 5 — the birth-beat channel, published by the resolver with this frame
    // (getLastFigureBirths, the getLastDishFluidPlan pattern): the births map rides the contract
    // doc below, consumed by the creature expansion there — it never lands on the contract.
    // No gated tile standing → no key, and the frame is byte-identical.
    const figureBirths = getLastFigureBirths();

    // #790 (render.squash): the assignable squash route's output, in [0,1],
    // rides on top of the layout squash dial (the #594 squash-and-stretch
    // amount, u_smear.z). 0 on the default table (routes.squash undefined)
    // → the contract is exactly as built, today's render bit-identical.
    const kinemeNow = clockRec.kinemeTime; // Beat clock BC1 (#2813): the frame clock's (v0: the anchored kinemeRate clock)
    // GROW and WAVE: line marks draw themselves on the big moments and carry a slow wave. A still shows every mark whole.
    let growNow = null;
    if ((s.markLaw ?? LIVE_MARK_LAW) >= GROW_LAW && !stillRun && !lastResolvedInput()?.reducedMotion) {
      growNow = growFrame({
        law: s.markLaw ?? LIVE_MARK_LAW,
        kinemeTime: markClock,
        grow: markGrow,
        // LOIS's cut settles the few marks that stay, as it does FEEL
        wave: movePace * waveNow(markWave, s.lockedParams?.markWave ? 0 : stageClear, s.markLaw ?? LIVE_MARK_LAW),
        hit: growSince === undefined ? null : growBeats - growSince,
        loop: clockRec.loop,
        whole: chosen && !clockRec.loop && takeFrame() === null,
        idle: movePace,
      });
    }
    // COUNT: the stamps read the bar.
    let countNow = null;
    if ((s.markLaw ?? LIVE_MARK_LAW) >= COUNT_LAW && !stillRun) {
      countNow = countFrame({
        law: s.markLaw ?? LIVE_MARK_LAW,
        kinemeTime: markClock,
        amount: markCount,
        loop: clockRec.loop,
        whole: (chosen && !clockRec.loop && takeFrame() === null) || !!lastResolvedInput()?.reducedMotion,
      });
    }
    const contract = buildSceneContract({
      doc: {
        seed: s.seed,
        seedOffsets: s.seedOffsets,
        quality: s.quality,
        perfTier1: !!s.perfTier1,
        layers: drawnLayers,
        light: drawnLight,
        film: s.film === true, // #2794 — the render law rides the contract doc
        dither: s.dither === 'stbn' ? 'stbn' : 'bayer', // #2795 — the dither rides the contract doc
        drawLaw: s.drawLaw, // WEAVE DO3 (#2897): a replayed take's draw law, laid over the view; live: absent = the live law
        world: worldNow, // #2104: the standing world (the contract omits the key when none stands)
        squash: squashWithAudio(layoutParams.squash, (routes.squash ?? 0) * gains.beat),
        assetKineme: s.assetKineme,
        kinemeTime: kinemeNow,
        musical: clockRec.loop ? phraseViewOf(clockRec) : phraseClock.at(phraseViewOf(stageRec)), // #2118: read by the contract only when a phrase is assigned; BC2b (#2814): v1 counts motionBeats
        kinemeBreak: shiftBreak(breakTrigger.at(s.breakSeq, stageRec.kinemeTime), kinemeNow - stageRec.kinemeTime), // #2116: null unless a trigger is live; read by the contract only for an assemble region
        palette: activePalette,
        // #1433 — the governor state the region shed ladder reads
        // (sceneContract.regionKinemesFrozen / regionCollapseShed /
        // regionAnimBudget): deeper cuts, the OS reduced-motion
        // preference (regions hold rest), and the device-class region
        // budget ceiling (data/quality.js REGION_BUDGETS).
        // #1434 — the region data itself: the artist's per-region
        // overrides (doc map) and the custom-asset records the contract
        // resolves regions/defaults from.
        regionKinemes: s.regionKinemes,
        selfDraw: growNow ? growNow.law : 0, // these marks move whole now, unless the artist gave their pieces motions
        counting: countNow ? countNow.law : 0, // and these count
        // #2612 — the contract reads the SAME pool the resolver placed from (stagePool: the overlay + the
        // stage-born tiles + banked constructs), so a stage-dealt creature's rig is found and its figure
        // expands. With the overlay alone the rig expansion never saw a stage birth, and every dealt creature
        // drew as its flat body tile. No birth and no banked construct → stagePool is the overlay itself.
        customAssets: stagePool(s),
        assetThin: s.assetThin,
        perfClamp: !!s.perfClampOverride,
        slowRender: frozenOf(s) || !s.running,
        reducedMotion:
          typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
        regionBudget: regionBudgetForDevice(isIpadClassDevice()),
        ...beastDocFields(s.beastSettings), // the beast's roam/trace and Davis's role deal; default settings add no key
        ...roomContractFields(lastResolvedInput()), // #1949 — the rigs' gait (Lois) and deal (Davis), from the frame's effective input
        // #2568 slice 5 — the birth-beat channel, only while a figure-gated tile stands
        ...(figureBirths ? { figureBirths } : {}),
        // #2178 — the field-body descriptor + the pull read, only while a fluid runs
        ...(fluidPlan && fluidPlan.fieldBody ? { fieldBody: fluidPlan.fieldBody } : {}),
        ...(fluidPlan && fluidPlan.active
          ? {
              fluidPull: {
                density: fluidPlan.density,
                magnets: fluidPlan.magnets,
                pull: fluidPlan.dial ? fluidPlan.dial.pull : 0,
                aspectHW: fluidPlan.aspectHW,
                W: canvasW,
                H: canvasH,
              },
            }
          : {}),
      },
      resolvedLayers: resolved,
      caps: null,
      accum: null, // ACCUM is loop-owned (begin/step below), not contract-owned
    });
    // Test hook (the `__KC_EXPOSE_STORE` convention; inert in production): how many stage-dealt creature tiles the
    // contract carries and how many figure parts they expanded into (part keys are `<tile key>#<part>`), so the
    // #2612 e2e proves a rolled creature draws as a figure through the running instrument's own call chain.
    if (typeof window !== 'undefined' && window.__KC_EXPOSE_STORE === true) {
      let creatureTiles = 0;
      let creatureParts = 0;
      for (const inst of contract.instances) {
        const key = String(inst.key || '');
        if (!key.includes('user:cr-')) continue;
        if (key.includes('#')) creatureParts++;
        else creatureTiles++;
      }
      window.__kcContractCreatures = { creatureTiles, creatureParts };
    }

    contract.markLaw = s.markLaw ?? LIVE_MARK_LAW; // a played take names its own
    // CHOREO (#3060): the gaits are drawn by the graphics card, and give way there as the breeze does here
    if (contract.kinemes) contract.kinemes = gaitsAt(contract.kinemes, gains.breeze, movePace);
    if (growNow) contract.grow = growNow;
    if (countNow) contract.count = countNow;
    contract.hands = { crooked: Number(layoutParams.crooked) || 0, open: Number(layoutParams.open) || 0 };
    if (crookedLate !== undefined) contract.hands.crookedLate = crookedLate;
    // #1482 P3 — spectrum marks: only while a dial is up and the governor has not made its first cut. Off leaves the key
    // absent, so the frame is exactly what it was. The texture bytes are the live spectrum (gl/spectrumLive), packed once.
    const spectrumMarks = spectrumMarksFor(
      layoutParams,
      spectrumMarksShed({ perfTier1: s.perfTier1, quality: s.quality }),
    );
    if (spectrumMarks) contract.spectrum = spectrumMarks;
    // #1490 — the FX feedback warp's amount, read off the FX strata's feedbackWarp items (the existing
    // { kind, params } surface: no layout key, no contract key, nothing serialized when the item is
    // absent). 0 — no item, amount 0, or the governor's cut 1.45 — leaves the ACCUM step below running
    // exactly today's recipe, and no warp state is stepped.
    const feedbackWarp = feedbackWarpAmount(drawnLayers, !!s.feedbackWarpShed);
    // #790 (color.hue): the assignable hue-rotation route's output, in
    // degrees. Rides on top of each layer's layout hueRotate (the #262
    // uniform path — never the palette). 0 on the default table (routes.hue
    // undefined) → the contract is exactly as built, today's render
    // bit-identical.
    applyHueAudio(contract.layers, routes.hue ?? 0);
    // #790 (light.intensity): the assignable light route's output, in sun
    // units (0..1). Multiplies the contract sun's base intensity up to 2.5x.
    // 0 on the default table (routes.sun undefined) → today's intensity
    // exactly. A sun that is OFF stays off — audio never conjures one.
    applyLightAudio(contract, routes.sun ?? 0);
    applyParallax(contract.instances, {
      zTiers: layoutParams.zTiers,
      parallax: layoutParams.parallax,
      seed: s.seed,
      loopTimeMs,
    });
    // the artist's CLEAR dial and LOIS's cut are one move: the further of the two
    const clearing =
      (Number(layoutParams.clearing) || 0) > stageClear && layoutParams.clearing > 0
        ? layoutParams.clearing
        : stageClear;
    clearStage(contract.instances, {
      amount: clearing,
      layers: contract.layers,
      w: canvasW,
      h: canvasH,
      kept: s.stageKept,
    });

    // Apply viewport (zoom/pan) + breath transforms to instance coordinates
    // so the GL frame matches what the live canvas shows — this is the
    // "what you play is what renders" step. Contract instances use
    // scaleX/scaleY (mirrored instances negate scaleX — preserve the sign).
    const view = viewRef?.current || { zoom: 1, pan: { x: 0, y: 0 } };
    const z = view.zoom || 1;
    const px = view.pan?.x || 0;
    const py = view.pan?.y || 0;
    const bs = breathScale;
    const br = (breathRot * Math.PI) / 180;
    const cos = Math.cos(br);
    const sin = Math.sin(br);
    const sizeMul = bs * z;
    const toCanvas = (sx, sy) => {
      const x = z * (sx - CX) + CX + px;
      const y = z * (sy - CY) + CY + py;
      const dx = bs * (x - CX);
      const dy = bs * (y - CY);
      return [CX + dx * cos - dy * sin, CY + dx * sin + dy * cos];
    };
    for (const it of contract.instances) {
      [it.x, it.y] = toCanvas(it.x, it.y);

      // Spine C (#389): per-agent phase offset from seedOffset so field does not inhale as one object
      if (it.seedOffset && lifeSway > 0) {
        const p = it.seedOffset * 0.001;
        const agentRaw =
          0.55 * Math.sin(t * 0.73 + p) +
          0.3 * Math.sin(t * 1.19 + 1.7 + p * 1.3) +
          0.15 * Math.sin(t * 0.29 + 4.1 + p * 0.7);
        const agentScaleMul = 1 + (agentRaw - rawBreath) * 0.008 * lifeSway;
        const agentRotOffset = (agentRaw - rawBreath) * 0.3 * lifeSway;
        it.scaleX *= sizeMul * agentScaleMul;
        it.scaleY *= sizeMul * agentScaleMul;
        it.rotation += breathRot + agentRotOffset;
      } else {
        it.scaleX *= sizeMul;
        it.scaleY *= sizeMul;
        it.rotation += breathRot;
      }
    }

    // #309 velocity smear: per-frame displacement in final rendered scene
    // units, attached as vx/vy for the trail system (QUAD_VS stretches each
    // quad along its own motion). Only while an ACCUM session is active —
    // plain rendering never sees vx/vy and is unchanged. Gated on
    // accumActive (not just accumOn) so the enable tick starts at zero
    // velocity instead of diffing against a stale session's history.
    if (!!layoutParams.accumulation && !s.perfTier1 && accumActive) {
      attachVelocities(contract.instances, velPrev);
    }
    // #970 step, #1809 service: ACCUM requests the wet field per frame
    // and the wet-frame service owns and steps it. Freeze holds the last
    // field. Wetness 0 does not step and does not bind a texture. At the
    // tier-1 shed ACCUM is stood down as a unit and the result names the
    // shed instead of going silent.
    // #1814: a stratum in WET interaction mode is a consumer family —
    // the need-based gate (WET_ENGINE §4) steps the field for a
    // soak-only scene too, which is also what makes a soaking
    // stratum's marks stamp and wet their own ground. degradedOk stays
    // false for the soak as well: its perfTier1 answer is the shed
    // itself — mask absent → static blend in the composite, and the
    // row's WET indicator dims in BUILD (the issue's acceptance), never
    // a silent half-field (a degraded serve carries no velocity pack,
    // so the smear term could not run honestly anyway).
    // #1841 (slice B): the dish is the first degraded consumer. The
    // resolver just published this frame's dish-wet facts
    // (getLastDishWet): a dish on stage requests the field beside
    // ACCUM and the soak, and it accepts degraded service — under the
    // tier-1 shed the field degrades to stamps-only for the dish
    // instead of dying (ACCUM's own reads stay gated off at tier 1,
    // as they were). The contact stamps the dish's passes recorded
    // this frame ride the request and land in the field the dish
    // reads next frame. The served mode is published on the wet wire
    // for the show block's shed line.
    const anyWetSoak = contract.layers.some((l) => l.type === 'content' && l.wetSoak === true);
    const dishWet = getLastDishWet();
    // #2986 — GARDEN's water: marks ride the wet field that ACCUM (or a soak, or the dish) already pays for. Each of the
    // largest pools sheds a wake under its own tag, so the water never pushes a pool with its own wake (G16).
    const shedNow = gardenShedInput(s.gardenShedLevel);
    const waterMarks = resolver.gardenMarks();
    const wantsWater =
      gardenNow &&
      waterMarks.length > 0 && // none under a played take's older law
      !!layoutParams.accumulation &&
      layoutParams.accumulationWetness > 0 &&
      !s.perfTier1 &&
      !shedNow?.water;
    if (wantsWater && !shedNow?.wakes) tagGardenWakes(contract.instances, getState().customAssets);
    const fieldFrozen = accumFrozen || s.running === false || frozenOf(s);
    const wet = wetFrame.frame({
      consumers: { accum: !!layoutParams.accumulation, soak: anyWetSoak, dish: dishWet.present },
      shed: s.perfTier1 ? 'perfTier1' : null,
      degradedOk: dishWet.present,
      wetness: layoutParams.accumulationWetness,
      freeze: fieldFrozen,
      seed: s.seed,
      width: canvasW,
      height: canvasH,
      instances: contract.instances,
      behave: layoutParams.behave,
      motion: motionAmount(layoutParams),
      // #2153 — the hand's wet stamps join the dish's own contact stamps on the
      // same request, read from the frame's EFFECTIVE input (lastResolvedInput,
      // the #1949 seam): live, that is the input just stamped above; while a
      // take plays, it is the take's own — one path, so the painting replays.
      stamps: [...dishWet.stamps, ...(lastResolvedInput()?.handWet ?? [])],
      hand: lastResolvedInput()?.handStirs === 1 ? (lastResolvedInput().attractor ?? null) : null,
      loopMs: lastResolvedInput()?.loopTimeMs ?? loopTimeMs, // the take's own time, so a stroke is as fast as it was drawn
    });
    publishWetMode(wet.wetMode, wet.wetShed);
    if (!wantsWater || wet.wetMode !== 'live') {
      gardenWater = null;
      gardenWaterAt = null;
    } else if (gardenWaterAt === null || Math.abs(loopTimeMs - gardenWaterAt) >= WATER_SAMPLE_MS) {
      gardenWaterAt = loopTimeMs;
      gardenWater = gardenWaterStamp(wetFrame.field(), waterMarks, wet.wetAmount, {
        toCanvas,
        scale: sizeMul,
        cos,
        sin,
      });
    }

    // Static resource: the atlas, keyed by the combos the transformed instances use.
    const combos = contract.instances.map((it) => ({ asset: it.asset, ink: it.tint, accent: it.accent }));
    // #2178 — the field body's vocabulary bakes like any other combo: each pool asset in the
    // descriptor's ink for both tints, plus — while a world stands — in the world's ink for
    // the tint, the cell the renderer's world-ink rule looks up for stroke-only pieces.
    if (contract.fieldBody) {
      const fbInk = contract.fieldBody.ink;
      for (const id of contract.fieldBody.vocab) combos.push({ asset: id, ink: fbInk, accent: fbInk });
      if (contract.world) {
        for (const id of contract.fieldBody.vocab) {
          combos.push({ asset: id, ink: contract.world.ink, accent: fbInk });
        }
      }
    }
    const fxLayerIds = new Set((contract.fxWraps || []).map((w) => w.fxLayerId));

    const renderScale = Math.min(1, Math.max(0.1, s.renderScale || 1));
    const rw = Math.max(2, Math.round(canvasW * renderScale));
    const rh = Math.max(2, Math.round(canvasH * renderScale));

    // #1433: region cells only for assets this frame's contract
    // actually expands (none under the collapse shed — the pack reads
    // no region cells there).
    const regionAssets =
      contract.regionAnim && !contract.regionAnim.shed ? Object.keys(contract.regionAnim.assets || {}) : [];
    const aKey = atlasKeyFor(combos, fxLayerIds, regionAssets);
    if (
      aKey !== atlasKey &&
      !building &&
      performance.now() >= bakeRetryAt &&
      !(s.running === false && pausedAtlasCovers(combos, fxLayerIds, regionAssets)) // #2638
    ) {
      startStaticBuild(combos, aKey, regionAssets);
    }
    // Spine B (#388): never return null just because a bake is in flight.
    // Keep resolving + simulating + presenting last-good atlas cells.
    // New combos simply do not draw until baked (renderer.mjs skips them).
    // Only return null on initial boot before ANY atlas has finished baking.
    if (!cells) return null;

    // #2252 — the slit-scan's knobs, read at the recipe boundary from
    // the frame's own layout params: armed only when the standing
    // Look's recipe carries them (scanoKnobsFromLayout decides).
    const scanoKnobs = scanoKnobsFromLayout(layoutParams);
    const accumLive = !!layoutParams.accumulation && !s.perfTier1 && !scanoKnobs.armed;
    // #2765 DR2: deterministic drip trail deposits into ACCUM — strictly gated on dripArmed
    // so unarmed ACCUM Looks do zero work and zero allocations.
    const dripArmed = accumLive && layoutParams.dripArmed === true;
    const drip = dripArmed
      ? dripField.step({
          layoutParams,
          marks: fieldFrozen || !(layoutParams.accumulationWetness > 0) ? [] : marksFromInstances(contract.instances),
          wetness: layoutParams.accumulationWetness,
          seed: s.seed,
          width: canvasW,
          height: canvasH,
          freeze: fieldFrozen,
          linear: !!contract.film,
        })
      : { dripStep: 0, dripDep: null };
    if (!dripArmed) dripField.reset();

    return {
      payload: {
        width: rw,
        height: rh,
        sceneW: canvasW,
        sceneH: canvasH,
        bg: bgCss || '#000000',
        contract,
        cells,
        // #1010 — per-knob audio modulation for MATH ops (none/rms/flux/
        // beatPulse). Shaped envelope, 0..1; null when audio is off so the
        // knobs pass through untouched.
        audio: audioOn
          ? {
              rms: rmsNow,
              flux: fluxNow,
              beatPulse: shapedAudio.beatPulse || 0,
            }
          : null,
        // #1814 — the soak field rides the payload (the same keys the
        // warm-up export ferry carries) whenever a stratum soaks and
        // the service served a field; renderFrameInto normalises it
        // for the composite. No soak rows, or no field (shed, dry):
        // null — the composite runs the dry path, byte-identical.
        wet:
          anyWetSoak && wet.wetMask
            ? {
                wetStep: wet.wetStep,
                wetMask: wet.wetMask,
                wetVel: wet.wetVel,
                wetAmount: wet.wetAmount,
                pigDep: wet.pigDep,
              }
            : null,
        // #2178 — the ferrofluid's published density, out of band (the accumInput
        // precedent): the renderer uploads it as the channel's texture on step change.
        // The descriptor it pairs with rides the contract; neither enters the take hash.
        // TL4.2 (#2743) — the TRAILS instances, keyed by layer id (out of band); absent when no layer has a line.
        ...(trailData ? { trails: trailData } : {}),
        fieldBody:
          fluidPlan && fluidPlan.fieldBody
            ? { density: fluidPlan.density, blocked: fluidPlan.blocked, step: fluidPlan.step }
            : null,
      },
      transparent: !bgCss,
      bgCss: bgCss || activePalette.bg,
      rw,
      rh,
      // #2252 — scanography owns frame memory while its Look is up
      // (ruling 4): ACCUM stands down, so accumOn excludes the armed
      // state outright rather than the two chains racing one memory.
      scanoKnobs,
      scanoOn: scanoKnobs.armed && !s.perfTier1,
      accumOn: !!layoutParams.accumulation && !s.perfTier1 && !scanoKnobs.armed,
      accumShed: !!s.perfTier1 || scanoKnobs.armed,
      glowRides: s.markLaw === undefined && !stillRun, // a played take and a test still are drawn as they are
      accumFrozen,
      // #1914: tick() reads the steering flag off the frame — the
      // buildFrame-local const of the same name is invisible in tick's
      // scope, and the bare read there threw on every accum frame
      // (ReferenceError → silent plain-render fallback, live since #1878).
      trailSteerLive,
      // #1809: how the wet field was served this frame ('live' |
      // 'degraded' | 'shed' | 'off') and the shed that stood it down, if
      // any — the show path reads the mode, never a silent gate.
      wetMode: wet.wetMode,
      wetShed: wet.wetShed,
      accumParams: {
        // #274: fade is trail half-life in frames — convert to keep at the
        // boundary. #268: SWELL breathes the half-life toward 40 frames and
        // back on a timestamped envelope, so it can't stick at full swell.
        fade: halfLifeToKeep(
          (layoutParams.accumulationFade ?? 5.4) + swellEnvelope() * (40 - (layoutParams.accumulationFade ?? 5.4)),
        ),
        optics: layoutParams.accumulationOptics,
        // #1803: the halation tint derives from the active palette's
        // swatches (the same palette the frame renders with) — derived in
        // accumRecipeParams, never stored, never a panel field.
        palette: activePalette.swatches,
        tunnel: layoutParams.accumulationTunnel,
        prism: layoutParams.accumulationPrism,
        flow: layoutParams.accumulationFlow, // #284: exposed via the FLOW slider
        flowField: layoutParams.accumulationFlow > 0 ? flowFor(s.seed) : null,
        wetStep: wet.wetStep,
        wetGain: wet.wetGain,
        wetAmount: wet.wetAmount,
        wetVel: wet.wetVel,
        wetMask: wet.wetMask,
        // #1811: the deposited layer's KM reflectance pack rides the wet
        // result into the recipe (pigStep 0 / null until pigment is live).
        pigStep: wet.pigStep,
        pigDep: wet.pigDep,
        dripStep: drip.dripStep,
        dripDep: drip.dripDep,
        leave: isLeave(layoutParams.trail),
        ribbon: isRibbon(layoutParams.trail),
        comet: isComet(layoutParams.trail),
        leaveFade: layoutParams.leaveFade, // 0 holds, higher fades
        echoes: layoutParams.echoes,
        // #1804: slit-scan rides the same recipe params (share-or-refuse:
        // live and stills select from the same delay ramp derivation).
        scan: layoutParams.accumScan ?? 0,
        scanDirection: layoutParams.accumScanFlip ? -1 : 1,
        tunnelFade: layoutParams.tunnelFade,
        prismFade: layoutParams.prismFade,
        flowFade: layoutParams.flowFade,
      },
      audioBands: shapedAudio,
      audioOn,
      // #306: the audio→glow fader (STIMULI panel) — scales only the glow
      // gesture of the envelope mapping, so loud passages can't wash out
      // the render at high optics. The headroom-relative form (#303) is
      // untouched.
      audioSwell: s.layoutParams.audioSwell ?? 1,
      glow,
      // #790 PR5: the assignable render.accum route's output (0..40, hundredths
      // of trail keep). Undefined on the default table → 0 → today's gesture exactly.
      accumAudio: routes.accum ?? 0,
      // #1490 — the feedback warp amount for this frame (0 = off; see buildFrame's read).
      feedbackWarp,
      paused: !s.running,
      // what the weighted dials were drawn at, for a still made while paused
      weighted: {
        ...Object.fromEntries(WEIGHTED_DIALS.map((k) => [k, Number(layoutParams[k]) || 0])),
        'crooked:big': crookedLate ?? drawnCrooked,
        stageClear,
      },
      // #278 — the pixel dissolve now backs only manual voice-MIX
      // scrubbing (dragging the MIX control by hand). Auto chip-triggered
      // transitions (mode/behave/palette/asset-set) morph at the item
      // level instead — every particle tweens position/scale/color toward
      // its new layout rather than two frames cross-fading (liveResolve.mjs
      // itemMorph). paletteMix.update() above still runs unconditionally
      // (scrub bookkeeping, isDissolving()/cancel() for other callers); we
      // just stop reading its dissolve factor for the non-scrub case.
      mix: !(s.voiceMix && !s.voiceMix.auto)
        ? null
        : mixEv.kind === 'mix'
          ? mixEv.t
          : mixEv.kind === 'start' || mixEv.kind === 'arming'
            ? 0
            : null,
    };
  }

  // #2638 — the atlas key is the frame's combo MULTISET (one entry per
  // instance), so a population that changes size rebakes it even when no
  // new asset appears. While paused that churned: the held tick's
  // population alternated (336 <-> ~270 instances on the factory boot,
  // the same assets) and every tick started a full bake — ~100 ms of
  // main thread, a 12 MB atlas upload with mips, and a signature move the
  // paused still then presented. Paused, a bake that adds nothing is
  // skipped: when the landed atlas already holds a cell for every combo
  // and was baked for the same FX/region demand, the bake would produce
  // the same cells. RUN rebakes on the first live tick exactly as before;
  // the live path never reaches this test (it is gated on running false).
  function pausedAtlasCovers(combos, fxLayerIds, regionAssets) {
    if (!cells || atlasKey === null) return false;
    // #2645 (QA NIT on #2644): a same-id asset swap rides the pool, not the
    // combo keys — the cells would read as covering while holding the old
    // drawing. Live, the population change rebakes and picks the swap up;
    // paused must too. The landed atlas covers only for the very pool it was
    // baked from (getPool returns the same Map until the pool changes).
    if (getPool(stagePool(getState())) !== atlasPool) return false;
    if (!atlasKey.startsWith(atlasKeyFor([], fxLayerIds, regionAssets))) return false;
    for (const c of combos) if (!cells[comboKey(c.asset, c.ink, c.accent)]) return false;
    return true;
  }

  async function startStaticBuild(combos, aKey, regionAssets = []) {
    building = true;
    const token = ++buildToken;
    try {
      const st = getState();
      const svgById = getPool(stagePool(st)); // #2037 + #2337: the baker's pool carries the stage-born and banked-construct tiles too
      // #265 — rebake only what changed: the atlas is resolution-
      // independent, so a renderScale step skips the heavy sequential-SVG
      // bake entirely (#1079: the grain LUT bake is gone).
      if (aKey !== atlasKey) {
        // #1433: hand the live baker only the demanded assets' records.
        const demandedRegions = regionAssets.length
          ? new Map(regionAssets.filter((id) => regionsPool?.has(id)).map((id) => [id, regionsPool.get(id)]))
          : null;
        const atlas = await bakeLiveAtlas(combos, svgById, gradientPool, demandedRegions);
        if (token !== buildToken) return; // superseded
        live.setAtlas(atlas.pixels, atlas.width, atlas.height, atlas.mipmaps);
        cells = Object.fromEntries(atlas.cells);
        atlasKey = aKey;
        atlasPool = svgById; // #2645: the pool these cells were drawn from (pausedAtlasCovers)
      }
      if (token !== buildToken) return;
      bakeConsecFails = 0; // #266 — a good bake resets the failure streak
    } catch (e) {
      // #266 — the failure is deterministic until the inputs change, so
      // retrying every tick just floods the console: throttle the log,
      // back off exponentially, and surface it as a sticky RENDER FAULT
      // pill after a few consecutive failures instead of a permanent blank
      // canvas with no signal.
      bakeConsecFails++;
      bakeRetryAt = performance.now() + Math.min(8000, 250 * 2 ** (bakeConsecFails - 1));
      const now = performance.now();
      if (now - lastBakeErrTs > 5000) {
        console.error('[gl-live] static build failed:', e);
        lastBakeErrTs = now;
      }
      if (bakeConsecFails >= RENDER_FAULT_FAILS) {
        renderFault.noteExternalFault(bakeFaultReason(e));
      }
    } finally {
      if (token === buildToken) building = false;
    }
  }

  // #278 — VJ MIX render helper. Renders the incoming palette, then
  // dissolves it over the held outgoing deck while a palette crossfade
  // runs. The mixed frame feeds ACCUM / present exactly like a normal
  // frame, so trails stay coherent and the governor sees honest per-frame
  // cost. Defined once per loop (not per tick): no per-frame allocation.
  function renderMixedFrame(payload, useTransparent, mix) {
    const toTarget = live.renderFrame(payload, { transparent: useTransparent });
    let outTarget = toTarget;
    if (typeof mix === 'number') {
      const { target: mixed, resized } = live.mixWithHold(toTarget, mix);
      if (resized) {
        // Deck targets reallocated mid-dissolve (render size changed) —
        // the held frame is blank; cancel rather than dissolve black.
        paletteMix.cancel();
      } else {
        outTarget = mixed;
      }
    }
    lastFrameTarget = outTarget;
    // #520 Phase 2: propagate grain-family finish chains (from renderFrameInto)
    // so the accum path can apply them post-step.
    return { target: outTarget, fxFinishChains: toTarget.fxFinishChains || [] };
  }

  let lastPresentedBg = null; // read by the test hook __kcStillState
  let stillRun = null; // { left, done } — set only by the test hook below

  // #2486 — the identity of a scene, for the paused present-on-change
  // seam: everything buildFrame renders from, read as the store's own
  // references (zustand writes replace them wholesale, never mutate in
  // place) or scalars, plus the frame's presented facts (size, ground,
  // ACCUM posture, dissolve factor, atlas generation). Two deliberate
  // exclusions: audio — a motion input the pause holds by its own law,
  // whose bands rewrite every frame and would still every tick — and
  // wall-clock dressing (the weave offset, the glow gesture), held for
  // the same reason. The voice mix rides by value (from / to / t): its
  // driver rewrites the mix object every rAF even at a held t, so the
  // reference alone would read as perpetual change.
  function sceneSignature(s, f) {
    const mix = s.voiceMix;
    return [
      s.seed,
      s.seedOffsets,
      s.layoutParams,
      s.paletteId,
      s.paletteOverrides,
      s.userPalettes,
      s.enabledAssets,
      s.assetWeightOverrides,
      s.assetStill,
      s.caGrid,
      s.dishFluidMagnets,
      s.layers,
      s.activeLayerId,
      s.light,
      s.world,
      s.customAssets,
      s.stageBirths, // #2612 — the contract's pool carries the stage births and banked constructs
      s.constructRecords,
      s.regionKinemes,
      s.assetKineme,
      s.colorMode,
      s.film, // #2794 — toggling FILM while paused re-presents on the new render law
      s.stageClear, // LOIS's cut: an undo while paused brings the marks back on screen
      s.dither, // #2795 — toggling DITHER while paused re-presents on the new dither
      s.quality,
      s.perfTier1,
      s.exposureStops,
      mix ? mix.from : null,
      mix ? mix.to : null,
      mix ? (mix.t ?? 0) : null,
      s.morphing,
      s.morphFrom,
      s.morphTo,
      f.rw,
      f.rh,
      f.bgCss,
      f.transparent,
      f.accumOn,
      f.accumFrozen,
      f.mix,
      atlasKey,
    ];
  }
  function sameSceneSignature(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // #2638 — one paused still per change, not one per sub-commit. A scene
  // write while paused rarely lands as one signature move: APPLY and a
  // CURATOR roll commit in steps, and each atlas bake that lands moves
  // the signature again (a roll chained five bakes in ~1.5 s). #2486
  // presented a full frame at every move. Under software GL a paused
  // stage still holds its boot population (the life clock is held; a
  // live stage has thinned it by the time anyone pauses), so each of
  // those frames cost ~2.7 s of GPU against ~0.25 s live; the stack of
  // them queued ~13 s of GPU work, rAF starved, and the next atlas
  // upload blocked the main thread for 5+ s inside texImage2D. The
  // still now waits until the change has stood unchanged for
  // PAUSED_STILL_QUIET_MS with no atlas bake in flight (presenting
  // mid-bake draws without the new cells, and the landing moves the
  // signature again anyway), then presents once. PAUSED_STILL_MAX_WAIT_MS
  // bounds the wait from the first unpresented change, so a scene that
  // never settles (a paused slider drag) or a bake that never lands still
  // shows. Paused ticks only — the live path never calls this.
  const PAUSED_STILL_QUIET_MS = 100;
  const PAUSED_STILL_MAX_WAIT_MS = 2000;
  function pausedStillDue(sig, now) {
    if (!sameSceneSignature(sig, pausedPendingSig)) {
      if (!pausedPendingSig) pausedPendingSince = now;
      pausedPendingSig = sig;
      pausedPendingMovedAt = now;
    }
    const due =
      now - pausedPendingSince >= PAUSED_STILL_MAX_WAIT_MS ||
      (!building && now - pausedPendingMovedAt >= PAUSED_STILL_QUIET_MS);
    if (due) pausedPendingSig = null;
    return due;
  }

  function tick() {
    if (!running) return;
    rafId = requestAnimationFrame(tick);
    // #263: GPU session down — hold frames (and keep rAF spinning so the
    // restore is picked up immediately). The glContext flag drives the
    // MasterBar fault pill while we hold. isContextLost() is polled
    // synchronously to cover the gap before webglcontextlost is dispatched.
    if (contextDown || live.getGL().isContextLost()) {
      flagContextLost();
      return;
    }
    // Test-only settle (Matt's 2026-11-30 ruling on the never-pause
    // branch): while a spec holds window.__KC_TEST_SETTLE, the loop
    // keeps its rAF cadence but does no frame work — the last presented
    // frame holds, the sim clock stands still, and the main thread
    // belongs to the spec. The never-pause law stands for every real
    // session: the loop renders through collapse and never pauses. On
    // the saturated CI runner that perpetual motion starved Playwright's
    // clicks and evaluates in the governor-sensitive specs (fx-editor-
    // size failed every attempt at this head while its pinned assertion
    // never mismatched a value). The flag follows the #655 shape — set
    // only by an e2e init script before boot, read here each tick,
    // never exposed on any user surface — and wired specs pair it with
    // __KC_GOVERNOR_OFF so the governor cannot shed or restage against
    // a loop that is deliberately held.
    if (typeof window !== 'undefined' && window.__KC_TEST_SETTLE === true) return;
    // Spine A (#387) — dt clock. Compute dtSec from the real frame delta,
    // clamped to [8, 50] ms so a tab-switch or GC stall can't spike the
    // physics into a single huge step. Accumulate loopTimeMs so the noise
    // field progresses in simulation time, not wall time — a tab that was
    // backgrounded for 30 s resumes where it left off instead of jumping.
    // Test-only still (#2477): while a `__kcStill` run is active the clock is a fixed 1/60 step and the loop freezes
    // after the requested frame count — so the frame is a function of (scene, count), not of wall pacing.
    if (stillRun && stillRun.left <= 0) return;
    if (stillRun && !getState().running) getState().setRunning(true); // the FPS watchdog may trip mid-still in headless GL
    // #2703/#2781 — a still frame that needs a bake waits for it: while a
    // bake is in flight this tick does no frame work at all (no clock
    // advance, no present, no countdown), so the counted frames stay a
    // function of (scene, count) alone. The same rule the export path
    // already lives by — waitForReady/waitForSettled resolve only once
    // !building and captureFrame refuses while building. Without the
    // hold, a bake landing a frame earlier or later on wall-clock time
    // changes which atlas generation the last counted frame draws from
    // (~1 load in 3–4 in the #2703 bench scene). Live play never sets
    // stillRun, so the running loop is untouched.
    if (stillRun && building) return;
    const now = performance.now();
    if (prevTime === 0) prevTime = now; // first frame after start/restore
    const rawDtMs = stillRun ? 1000 / 60 : now - prevTime;
    prevTime = now;
    const clampedDtMs = Math.max(8, Math.min(50, rawDtMs));
    // TL1.4 (#2735): under the v1 law a cut-6 tick is HELD (nothing advances, nothing is presented) or LIVE (the sim
    // steps by the relax's dt). Off (v0, watchdog, pause, no cut): advMs is the whole clamped dt and nothing differs.
    const relaxSt = getState();
    const rx = relax.step({
      slowRender: !!relaxSt.slowRender,
      source: relaxSt.slowRenderSource,
      running: relaxSt.running !== false,
      beatMs: relaxSt.beatBpm > 0 ? 60000 / relaxSt.beatBpm : null,
      dtMs: clampedDtMs,
    });
    relaxOn = rx.active;
    const relaxHeld = rx.active && !rx.live;
    // A HELD relaxed tick advances nothing (dt 0, the loop clock stands) and presents nothing: the canvas keeps the last
    // frame, the way a paused tick does, so the picture is exactly the last live one and the tick costs no render.
    const advMs = rx.active ? (rx.live ? rx.dtMs : 0) : clampedDtMs;
    const dtSec = advMs / 1000;
    loopTimeMs += advMs;
    // #1935: credit the presented-wall sibling (see the declaration). The
    // per-frame cap keeps one stall (GC, tab restore) from counting as
    // minutes of audience time; at any presentation rate of 4 fps or
    // better the credit is exact.
    // A live relaxed tick credits the wall sibling what it credited the loop clock, so the DRAGGING measure does not
    // read the intended drift as lag (a held tick rolls both back, as the freeze always did).
    const presentedDtMs = relaxOn ? advMs : Math.min(rawDtMs, PRESENTED_FRAME_MAX_MS);
    presentedMs += presentedDtMs;

    // #421 — buildFrame unconditionally advances loopLifeT, ballistics, and
    // the breath springs before either rejection path below is known. Both
    // paths already roll loopTimeMs back on reject; snapshot these three so
    // a rejected frame rolls back exactly as cleanly, instead of the life
    // clock jumping through a pause and ballistics integrating audio while
    // "frozen."
    // #441 — disclosed sibling of #421: the slider-spring cache
    // (smoothedLayoutParams) has the exact same "advances unconditionally"
    // shape (both its focus-swap reset and its per-frame exp-damp ease run
    // before either rejection path is known) and wasn't named in #421.
    // Triaged: real — while paused, the spring keeps easing toward the
    // live slider value every rejected tick (rAF keeps ticking; only the
    // clock/presentation roll back), so a slider dragged during even a
    // quarter-second pause has already fully "caught up" by the time you
    // resume — the whole point of the ease (a smooth ramp, not a snap) is
    // silently skipped. Same shallow-copy-and-restore shape as
    // ballisticsState below (array-valued params are reassigned to a new
    // array on change, never mutated in place, so a shallow copy is safe).
    const preLoopLifeT = loopLifeT;
    const preBreathScale = breathScaleSmoothed;
    const preBreathRot = breathRotSmoothed;
    const preMetroLift = metroLiftSmoothed;
    const preBallisticsKeys = new Set(Object.keys(ballisticsState));
    const preBallistics = { ...ballisticsState };
    const preSmoothedKeys = new Set(Object.keys(smoothedLayoutParams));
    const preSmoothed = { ...smoothedLayoutParams };
    const preWeight = dialWeight.save();
    const rollBackLifeClocks = () => {
      loopLifeT = preLoopLifeT;
      breathScaleSmoothed = preBreathScale;
      breathRotSmoothed = preBreathRot;
      metroLiftSmoothed = preMetroLift;
      for (const k of Object.keys(ballisticsState)) if (!preBallisticsKeys.has(k)) delete ballisticsState[k];
      Object.assign(ballisticsState, preBallistics);
      for (const k of Object.keys(smoothedLayoutParams)) if (!preSmoothedKeys.has(k)) delete smoothedLayoutParams[k];
      Object.assign(smoothedLayoutParams, preSmoothed);
      dialWeight.restore(preWeight);
    };

    try {
      const frame = buildFrame(dtSec, loopTimeMs);
      if (frame && relaxHeld) return; // TL1.4: a held relaxed tick — recorded as an honest dt-0 frame, never presented
      if (!frame) {
        // Cold boot: atlas not baked yet (!cells). Roll back loopTimeMs since frame did not simulate/present.
        loopTimeMs -= advMs;
        presentedMs -= presentedDtMs;
        rollBackLifeClocks();
        return;
      }

      const {
        payload,
        transparent,
        bgCss,
        accumOn,
        scanoOn,
        scanoKnobs,
        accumFrozen: frozen,
        accumShed,
        glowRides,
        accumParams,
        audioBands,
        audioOn,
        audioSwell,
        accumAudio,
        glow,
        paused,
        mix,
        feedbackWarp,
      } = frame;

      // #2486: what the canvas currently shows, in identity terms — the
      // paused branch below compares, and the present site records.
      const sig = sceneSignature(getState(), frame);
      const pauseEntry = paused && !prevTickPaused;
      prevTickPaused = paused;

      if (paused) {
        // Spine B (#388): paused holds the last presented frame; roll back loopTimeMs since physics did not step.
        loopTimeMs -= advMs;
        presentedMs -= presentedDtMs;
        rollBackLifeClocks();
        // #2486 — present-on-change: the hold stands, but a scene write
        // that landed during it (a hit recall above all — the store and
        // the resolver already hold the hit; only the canvas was gated)
        // presents exactly one held still of the new scene, then the
        // hold resumes. The clocks stay rolled back above: the still is
        // a peek at the frame buildFrame just computed at the held
        // clock, never a physics step, and the stop itself is untouched
        // (running / slowRender / badges all stand). An unchanged scene
        // returns here as before — at most one still per distinct
        // change, so the stop's cost bound holds. Pause entry adopts
        // the scene as it stands: the signature is re-baselined without
        // a present, so only writes made DURING the hold fire a still.
        if (pauseEntry) {
          lastPresentedSig = sig;
          pausedPendingSig = null; // #2638: no change carries across a pause entry
          return;
        }
        if (sameSceneSignature(sig, lastPresentedSig)) {
          // #2645 (QA NIT on #2644): a change that came back to the presented
          // scene before its still was due owes nothing — drop it, so its
          // pending clock cannot shorten the wait of the next real change.
          pausedPendingSig = null;
          return;
        }
        if (!pausedStillDue(sig, now)) return; // #2638: one still per change, once it settles
        for (const [k, v] of Object.entries(frame.weighted)) dialWeight.shown(k, v); // play goes on from what is shown
        // Paused AND frozen with ACCUM on, the frozen branch would
        // present the buffer's pre-change texture — the recall could
        // never show. Ask A2's reseed law for the one render + step
        // frame instead: the branch below falls through to it, seeds
        // the buffer with the current scene, and the hold resumes.
        // (Paused, not frozen, the same fall-through takes the normal
        // render + step path once — picture and buffer advance together,
        // exactly A2's behaviour.)
        if (frozen && accumOn) accumReseedPending = true;
      }

      // #823 — a governor cut6/watchdog freeze holds the loop clock: roll
      // the tick's advance back exactly like the paused path, so every
      // loopTimeMs reader (kineme, palette mix, wash/inject, parallax,
      // noise, the App.jsx mirror) sees a held clock and nothing lump-sums
      // on thaw. The per-consumer pins (#474 warp, #808 accumulator re-arm)
      // stay as defense in depth; the clock simply never walks under them
      // now. Life clocks (loopLifeT, ballistics, breath) keep integrating —
      // they step continuously in small dtSec increments, so there is no
      // thaw jump to defend against there, and audio keeps flowing through
      // a GPU freeze.
      // #2486: the freeze rollback is skipped on a paused tick — the
      // paused branch above already rolled both clocks back, and a
      // paused fall-through (the one-still present) must not walk the
      // clock backwards a second step. (The inner block keeps its #823
      // shape verbatim; clock.freeze pins it.)
      if (!paused) layerEase.advance(dtSec);
      if (!paused) switchEase.advance(dtSec);
      if (!paused) {
        if (frozenOf(getState())) {
          loopTimeMs -= advMs;
          presentedMs -= presentedDtMs;
        }
      }

      if (wrapEl) {
        wrapEl.style.boxShadow =
          glow > 0.02
            ? `0 0 ${Math.round(90 * glow)}px ${Math.round(18 * glow)}px rgba(255,255,255,${(0.1 * glow).toFixed(3)})`
            : '';
      }

      // #103 Track A — time the GPU work itself: content render, ACCUM step,
      // and present. Timer query when the extension exists; CPU-wall
      // fallback (submission time) otherwise. Reported through the patrol
      // channel; disjoint or still-pending queries skip this round.
      // #740: global FXAA (Pipeline panel). Re-pushed every frame so a recreated
      // live renderer (context loss) never loses it.
      {
        const st = getState();
        live.setResolveOptions({
          fxaa: st.fxaa !== false && !st.fxaaShed,
          // #741: gate weave — live canvas (and so WebM recording) only; stills stay exact.
          weave: st.weave ? gateWeaveOffset(performance.now(), frameCount) : null,
          // #1830: resolve exposure in stops — the exposure model's
          // countable, hand-played quantity; resolveBind turns stops
          // into the linear gain the resolve shader applies pre-curve.
          exposureStops: st.exposureStops ?? 0,
          // #2795: the take/performance frame — the STBN slice follows it
          // (a playing take's played index, read through the resolve tap;
          // recording: frames since the take's fresh-resolver start;
          // free play: this loop's own frame count).
          frame: takeFrame() ?? (isRecordingPerformance() ? performanceFrames() - 1 : frameCount - ditherFrom),
        });
        // #1813: arm the wet-look display pass with the field the
        // service just served (the same wetStep/wetMask/wetAmount the
        // recipe consumed), the regime thresholds from the service's
        // own table, and the frame's ground parsed the fade's way.
        // Anything less than a served field disarms it — the pass does
        // not run and presentation stays byte-identical.
        live.setWetLook(
          accumOn && accumParams && accumParams.wetStep === 1 && accumParams.wetMask
            ? {
                mask: accumParams.wetMask,
                amount: accumParams.wetAmount,
                bg: wetGroundFromCss(bgCss),
                damp: WET_REGIMES[0].at,
                full: WET_REGIMES[2].at,
              }
            : null,
        );
        // #1997: no render arm for the FIELD — the ferrofluid system is invisible (Matt's
        // ruling, 2026-11-08): the field itself is never drawn, here or anywhere. Its body
        // is another matter: #2178 seats it in the renderer from the plan the resolver
        // published (the descriptor on the contract, the density on the payload — both
        // ride the frame built above), so the loop's whole part remains the stamp. (The
        // first #1997 build armed a fullscreen floor pass here from the plan; that
        // visible-texture path — and the palette derivation it needed — was removed with
        // the ruling, and #2178 does not revive it.)
      }
      const timer = ensureGpuTimer();
      const cpuFallback = !timer.isHardware;
      const cpuT0 = cpuFallback ? performance.now() : 0;
      if (!cpuFallback) timer.begin('frame');
      // The trails come on and leave smoothly (gl/glowWeight.mjs). A shed, a scan or a freeze takes them off at once. The
      // buffer's slow sound is followed on every shown frame, so trails that come on later meet the sound of now.
      const trails = !glowRides || paused ? (accumOn ? 1 : 0) : glowWeight.come(accumOn, dtSec);
      const drawTrails = accumOn || (trails > 0 && accumActive && !accumShed && !frozen);
      const bands = audioBands || { rms: 0, beatPulse: 0 };
      const sound = {
        rms: audioOn ? bands.rms || 0 : 0,
        flux: 0,
        beatPulse: audioOn ? bands.beatPulse || 0 : 0,
      };
      const heard = glowRides ? glowWeight.hear(sound, paused ? 0 : dtSec) : sound;
      try {
        if (scanoOn) {
          // #2252 — scanography owns the frame's memory (ruling 4):
          // ACCUM's session, if one was standing, ends before the ring
          // takes over — one memory, one mechanism.
          if (lastAccumOn) {
            live.dropAccum();
            accumObj = null;
            accumActive = false;
            if (DEBUG_AGE) setAgeReader(null);
            if (DEBUG_TRAILGRID) setTrailGridReader(null);
            clearStatsSnapshot();
            clearTrailSteerGrid();
            velPrev.clear();
            accumFrozen = false;
            accumReseedPending = false;
            lastAccumOn = false;
          }
          if (!scanoActive) {
            // Enable can fail (GL error during compile/begin). A
            // persistent scanography fault must never freeze the live
            // canvas: tear down, fall back to plain rendering, retry
            // after the cooldown (noteScanoFault owns the teardown).
            if (performance.now() >= scanoRetryAt) {
              try {
                scanoObj = live.ensureScanography(payload.width, payload.height);
                scanoObj.begin();
                scanoActive = true;
              } catch (e) {
                noteScanoFault(e);
              }
            }
          }
          lastScanoOn = true;
          if (frozen && scanoObj && scanoObj.filled() > 0) {
            // FREEZE: hold the composite, push nothing. An empty ring
            // (a begin landed while frozen) falls through to one step
            // frame instead of holding the cleared output — the #2480
            // reseed trap, answered with the filled count.
            live.presentUpscaled(scanoObj.texture());
          } else if (scanoObj) {
            try {
              const fresh = live.ensureScanography(payload.width, payload.height);
              if (fresh !== scanoObj) {
                scanoObj = fresh;
                scanoObj.begin();
              }
              // #2957 — the ring keeps whole pictures, ground and all: nothing paints the paper behind it later, as ACCUM does.
              const { target, fxFinishChains } = renderMixedFrame(payload, transparent, mix);
              const out = scanoObj.step(target.tex, scanoKnobs, { width: target.w, height: target.h });
              live.presentUpscaled(live.applyFinishChains(out, fxFinishChains));
            } catch (e) {
              noteScanoFault(e);
              // Fall back to plain rendering so the canvas keeps moving.
              const { target, fxFinishChains: fin } = renderMixedFrame(payload, transparent, mix);
              live.present(live.applyFinishChains(target, fin)); // #1069
            }
          } else {
            // Scanography unavailable this frame (enable failed or cooling down).
            const { target, fxFinishChains: fin } = renderMixedFrame(payload, transparent, mix);
            live.present(live.applyFinishChains(target, fin)); // #1069
          }
        } else if (drawTrails) {
          if (lastScanoOn) {
            // #2252: the scanography Look left — its chain ends here.
            live.dropScanography();
            scanoObj = null;
            scanoActive = false;
            lastScanoOn = false;
          }
          if (!accumActive) {
            // Enable can fail (GL error during compile/begin). A persistent
            // ACCUM fault must never freeze the live canvas: tear down, fall
            // back to plain rendering, and retry after a short cooldown so a
            // hard failure can't turn into a per-frame recompile storm.
            if (performance.now() >= accumRetryAt) {
              try {
                accumObj = live.ensureAccum(payload.width, payload.height);
                accumObj.begin(bgCss);
                accumActive = true;
                // #2480: a freeze already standing (set via MIDI with
                // ACCUM off — the panel disables its button then, the
                // MIDI target does not check) would hold this fresh flat
                // buffer forever; ask for one reseed frame instead.
                if (frozen) accumReseedPending = true;
              } catch (e) {
                noteAccumFault(e);
              }
            }
          }
          lastAccumOn = true;
          if (frozen && accumObj && !accumReseedPending) {
            // FREEZE: hold the feedback image, skip render + step.
            // #309: the pair is half-res — present upscaled.
            // #2480: a pending reseed (a begin landed while frozen)
            // falls through to the render + step branch for one frame.
            live.presentUpscaled(accumObj.texture());
          } else if (accumObj) {
            try {
              // #309: a dprScale change rebuilds the feedback pair at the
              // new ratio — re-begin it so trails restart cleanly.
              const fresh = live.ensureAccum(payload.width, payload.height);
              if (fresh !== accumObj) {
                accumObj = fresh;
                accumObj.begin(bgCss);
                // #2480: the same trap as CLEAR if a freeze is standing
                // (a reseed frame itself can land here) — this frame
                // steps anyway, and the flag is cleared below.
                if (frozen) accumReseedPending = true;
              }
              const { target, fxFinishChains } = renderMixedFrame(payload, true, mix);
              // Silence is a true no-op: the envelope passes params through at 0.
              // #306: the bands are already shaped by the ballistics follower
              // (useAudioInput); swell scales the glow gesture only.
              // #287 fade-to-paper: the fade target follows the scene bg.
              let rp = applyAudioEnvelope(
                accumRecipeParams({
                  ...comeOn(accumParams, trails, !accumOn),
                  background: bgCss,
                  // #1805: the age buffer's clock is the loop's own
                  // clamped show-time step; the buffer itself is
                  // requested only by its consumers — the backstage
                  // readouts (?debug=age, #1805; ?debug=trailgrid, whose
                  // grid ages ride it, #1808 slice 1) and, since #1837,
                  // the ember steering feed while it is live: the grid
                  // the moths steer on carries true ages, not just the
                  // channel-ratio proxy. No consumer, no allocation.
                  dt: dtSec,
                  ageBuffer: DEBUG_AGE || DEBUG_TRAILGRID || frame.trailSteerLive,
                  // #1807: the buffer statistics ride the same request
                  // discipline — requested only while a consumer (the
                  // show block's sampler, the governor, the ?debug=stats
                  // readout) wants them; unrequested, nothing allocates.
                  stats: statsWanted(),
                }),
                trails < 1 ? { rms: heard.rms * trails, flux: 0, beatPulse: heard.beatPulse * trails } : heard,
                { swell: audioSwell ?? 1, accumAudio: (accumAudio || 0) * trails },
              );
              // #1490 — the spectral feedback warp rides the same recipe, after the band envelope:
              // the spectrum state the core analysed (during a take, the recorded rows — the same
              // recorded-input path the marks hear, so a replay warps identically) bends the
              // feedback's zoom/spin/decay/prism/grain through the driver's own per-bin attenuated
              // state. Amount 0 never reaches here: no step, no state, today's recipe exactly.
              if (feedbackWarp > 0) {
                rp = applySpectrumWarp(rp, warpDriver.step(readSpectrum(), clampedDtMs), feedbackWarp);
              }
              if (accumParams.flowField) rp.flowField = accumParams.flowField;
              // #1806 slice 2 — selective feed: when the scene flags any
              // stratum off (accumFeedSelection reads the frame contract's
              // own flags), the buffer eats the SUBSET render — the
              // feeding strata's light alone — instead of the composite.
              // The composite render above still ran: it owns the pattern
              // sweep, the finish chains applied below, and the stage's
              // pixels are never the buffer's business. Three honest
              // fallbacks feed the composite instead, all visible in the
              // open: the governor's accum-feed shed (cut 1.47 — the show
              // block reports it), a palette dissolve in flight (the mix
              // target IS the dissolved composite; a subset of it does
              // not exist, so dissolve frames feed whole and selection
              // resumes when the dissolve ends), and a subset render
              // fault (logged, never silent — the buffer degrades to
              // all-strata trails rather than dying with the seam).
              let feedTarget = target;
              const feedIds = accumFeedSelection(payload.contract);
              if (feedIds && !getState().accumFeedShed && typeof mix !== 'number') {
                try {
                  feedTarget = live.renderAccumInputFrame(payload, feedIds);
                } catch (e) {
                  console.error('[gl-live] selective accum feed failed — feeding the composite this frame:', e);
                  feedTarget = target;
                }
              }
              // #309: the frame is backing-store sized; the pair is logical.
              accumObj.step(feedTarget.tex, rp, { width: feedTarget.w, height: feedTarget.h });
              accumPoisonRun = 0;
              // #1805: keep the backstage AGE readout's wire pointed at
              // the live accum object (it reads the age field back).
              if (DEBUG_AGE) setAgeReader(accumObj);
              // #1808 slice 1: same wire for the TRAILGRID readout (it
              // derives its grid from this object's readTrail()).
              if (DEBUG_TRAILGRID) setTrailGridReader(accumObj);
              // #1807: publish the statistics snapshot for its consumers
              // (cheap closure reads; the reduction itself is throttled
              // inside the accum object).
              if (rp.stats) publishStatsSnapshot(accumObj);
              // #1837: the ember steering feed derives its grid at
              // cadence from the buffer this step just landed; the moths
              // steer on it from the NEXT frame's input (the spawn
              // decisions' one-frame rhythm). Not live: no readback, no
              // derivation — the feed costs nothing while it is off.
              if (frame.trailSteerLive) updateTrailSteerGrid(accumObj);
              // #520 Phase 2: apply grain-family finish chain post-accum.
              // #2038 — routed through the renderer's applyFinishChains
              // (the same seam every other presenter uses) so a rotated
              // stratum's finish turns there too; unrotated chains run
              // the identical runChain calls as before.
              live.presentUpscaled(live.applyFinishChains(accumObj.texture(), fxFinishChains));
            } catch (e) {
              noteAccumFault(e);
              // Fall back to plain rendering so the canvas keeps moving.
              const { target, fxFinishChains: fin } = renderMixedFrame(payload, transparent, mix);
              live.present(live.applyFinishChains(target, fin)); // #1069
            }
            // #2480: the reseed frame has stepped (or faulted into the
            // plain fallback above, which presents the live scene
            // directly) — the frozen hold resumes from the next frame.
            accumReseedPending = false;
          } else {
            // ACCUM unavailable this frame (enable failed or cooling down).
            const { target, fxFinishChains: fin } = renderMixedFrame(payload, transparent, mix);
            live.present(live.applyFinishChains(target, fin)); // #1069
          }
        } else {
          if (lastScanoOn) {
            // #2252: the scanography Look left — its chain ends here.
            live.dropScanography();
            scanoObj = null;
            scanoActive = false;
            lastScanoOn = false;
          }
          if (lastAccumOn) {
            live.dropAccum();
            accumObj = null;
            accumActive = false;
            if (DEBUG_AGE) setAgeReader(null); // #1805: the readout's wire ends with the session
            if (DEBUG_TRAILGRID) setTrailGridReader(null); // #1808: same, for the grid readout
            clearStatsSnapshot(); // #1807: the statistics wire ends with the session too
            clearTrailSteerGrid(); // #1837: the steering wire ends with the session too
            velPrev.clear(); // #309: the next session starts at zero velocity
            // #1809: the wet field survives the toggle — the wet-frame
            // service owns it for the session; only ACCUM state resets.
            // #268: the session ended — reset the loop's own frozen flag
            // (not the frame's read-only copy), or re-enabling ACCUM shows
            // no trails while the panel reads inactive (two-press FREEZE trap).
            accumFrozen = false;
            accumReseedPending = false; // #2480: no reseed outlives its session
          }
          lastAccumOn = false;
          // #1069 — with ACCUM off there is no feedback loop for grain to
          // compound in, so the finish chain runs on the plain frame. It used
          // to be read only on the accum path, so grain did nothing by default.
          const { target, fxFinishChains: fin } = renderMixedFrame(payload, transparent, mix);
          live.present(live.applyFinishChains(target, fin));
        }
      } finally {
        if (cpuFallback) {
          reportStage('gpuFrame', performance.now() - cpuT0);
        } else {
          timer.end('frame');
          const r = timer.poll();
          if (r.done && !r.disjoint) {
            const ms = r.timings.get('frame');
            if (typeof ms === 'number') reportStage('gpuFrame', ms);
          }
        }
      }
      lastPresentedSig = sig; // #2486: the canvas now shows this scene
      lastPresentedBg = bgCss;
      frameCount++;
      // #2703/#2781 — the frame whose own buildFrame STARTED a bake
      // presents with the pre-bake atlas (spine B: new combos do not draw
      // until baked), so it must not count toward the still. With the
      // tick-top hold above, every counted frame is presented with no
      // bake in flight and draws from a landed atlas.
      if (stillRun && !building && --stillRun.left <= 0) stillRun.done(frameCount); // test-only still (#2477)
      // #266 — the tick presented cleanly; counts toward honest recovery.
      // Ticks that return early (bake in flight / paused with an unchanged
      // scene) never reach here, so they neither trip nor clear the fault —
      // only real presents count. A #2486 paused still reaches here because
      // it IS a real present.
      renderFault.noteCleanPresent();
      // #263: the first clean present after a context restore proves the
      // new session is actually drawing — only now does the scene count as
      // back, so the GL RESTORING pill clears here, not at bake completion.
      // (If the context dropped again mid-restore, hold the pill for the
      // new outage.)
      if (restoringSession && !contextDown) {
        restoringSession = false;
        setGlContextSafe('ok');
      }
    } catch (e) {
      // Never let a bad frame kill the loop; throttle the noise.
      // #266 — track consecutive failures so a deterministic fault surfaces
      // as a RENDER FAULT pill instead of a silently frozen canvas.
      renderFault.noteFrameFailure(frameFaultReason(e));
      const now = performance.now();
      if (now - lastErrTs > 1000) {
        console.error('[gl-live] frame error:', e);
        lastErrTs = now;
      }
    }
  }

  /**
   * Render the current frame offscreen and return real GPU pixels.
   * Used by PNG stills, batch export, and the print desk. The render size is
   * independent of the live renderScale (1x/2x/4x stills).
   */
  function captureFrame(opts = {}) {
    const spec = authoredCanvas(getState());
    const width = opts.width ?? spec.w;
    const height = opts.height ?? spec.h;
    // #263: never hand back black pixels from a dead GPU session — the
    // caller surfaces this instead of a silently blank export.
    // isContextLost() covers the gap before webglcontextlost dispatches.
    if (contextDown || live.getGL().isContextLost()) {
      flagContextLost();
      throw new Error('[gl-live] GPU context lost — capture unavailable until the context is restored');
    }
    if (building) throw new Error('[gl-live] textures baking — wait a moment and retry');
    // #452 — buildFrame() with no args defaulted BOTH dtSec (1/60) and
    // loopTimeMs (0). The loopTimeMs=0 default is a non-monotonic time
    // sample: the resolver's warpPhase accumulator stores lastMs from real
    // frames, so a 0 reads as a large NEGATIVE elapsed delta (clamped to 0,
    // but only after the phase has effectively rewound relative to what's
    // on screen); an in-flight chip-morph's raw = (nowMs - startMs) / dur
    // goes negative too, clamping to 0 and presenting the morph's START
    // pose instead of wherever it actually is. Both fire even while
    // paused, since capture doesn't require the loop to be running.
    // Passing the CURRENT loopTimeMs fixes both. dtSec: 0 (not the
    // default 1/60) makes this a true peek at present state rather than
    // an extra, uncounted physics/spring/ballistics step outside the
    // normal tick() cadence — every per-frame accumulator in this file
    // (breath springs, ballistics, the slider-spring cache) is driven
    // proportionally to dtSec, so 0 is an exact no-op for all of them,
    // and the resolver's own warpPhase no-ops the same way when nowMs
    // exactly equals its own lastMs (dSec = max(0, nowMs - lastMs) * 0.001
    // -- proven in #442's own regression test). No snapshot/rollback
    // needed: nothing here has anything left to roll back.
    const frame = buildFrame(0, loopTimeMs, { chosen: true, round: opts.loop ?? null });
    if (!frame) throw new Error('[gl-live] textures baking — wait a moment and retry');
    const { payload, transparent, accumOn, accumParams, bgCss } = frame;

    if (accumOn && accumActive && accumObj) {
      // Capture the actual feedback image at live size, then upscale in 2D.
      // #267: the trail buffer only exists at the live render size, so this
      // upscale is disclosed to the caller (upscaledFrom) instead of being
      // sold as a true 2× — the print desk labels it honestly.
      const tex = accumObj.texture();
      const livePixels = live.readback(tex, payload.width, payload.height);
      const up = upscaleIfNeeded(livePixels, payload.width, payload.height, width, height);
      const upscaled = up.width !== payload.width || up.height !== payload.height;
      return { ...up, upscaledFrom: upscaled ? { width: payload.width, height: payload.height } : null };
    }
    // #1815 — the offscreen render gets this frame's wet display state
    // (the same assembly the tick arms via setWetLook, from THIS frame's
    // served field): without it the capture silently drops the wet look
    // the audience is seeing. No field served → no display state → the
    // capture is byte-identical to before.
    // #1814 — the display state nests under .display of the ONE wet
    // shape: the capture frame's payload already carries the soak field
    // (buildFrame put it there), and renderFrameOffscreen's renderer
    // soaks from those packs while it finishes with the display pass.
    // Merging — never replacing — keeps the soak packs alive.
    const wetDisplay =
      accumParams && accumParams.wetStep === 1 && accumParams.wetMask
        ? {
            mask: accumParams.wetMask,
            amount: accumParams.wetAmount,
            bg: wetGroundFromCss(bgCss),
            damp: WET_REGIMES[0].at,
            full: WET_REGIMES[2].at,
          }
        : null;
    const wet =
      payload.wet || wetDisplay ? { ...(payload.wet || {}), ...(wetDisplay ? { display: wetDisplay } : {}) } : null;
    // #267: offscreen targets at the capture size — the live canvas is never
    // resized, so no flash and no mid-stream resolution jump for recordings.
    // #270: export resolution is exact — no display-DPR multiplier here.
    const pixels = live.renderFrameOffscreen({ ...payload, width, height, ...(wet ? { wet } : {}) }, { transparent });
    return { pixels, width, height, upscaledFrom: null };
  }

  function upscaleIfNeeded(pixels, sw, sh, dw, dh) {
    if (sw === dw && sh === dh) return { pixels, width: dw, height: dh };
    const src = document.createElement('canvas');
    src.width = sw;
    src.height = sh;
    src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), sw, sh), 0, 0);
    const out = document.createElement('canvas');
    out.width = dw;
    out.height = dh;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, dw, dh);
    const img = ctx.getImageData(0, 0, dw, dh);
    return { pixels: new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: dw, height: dh };
  }

  /**
   * #607 — grab the last presented frame for the stage mirror. Reads back
   * the already-composited target (no re-render), so the mirror costs one
   * readPixels per stage frame instead of a second scene render. Returns
   * null when the GPU session is down or nothing has presented yet — the
   * mirror skips the frame instead of failing.
   */
  function grabPresentedFrame() {
    if (contextDown) return null;
    try {
      if (live.getGL().isContextLost()) return null;
    } catch {
      return null;
    }
    try {
      return live.readPresented();
    } catch {
      return null;
    }
  }

  // Test hook (the `__KC_EXPOSE_STORE` convention; inert in production): the last PRESENTED frame as a coarse grid of
  // mean colours, read through the same readback the loop mirror uses (no screenshot, no rAF wait, so it works under
  // a held clock). The e2e compares two contexts' stages by this; `n` is the presented-frame count.
  if (typeof window !== 'undefined' && window.__KC_EXPOSE_STORE === true) {
    const restampTransitions = (at) => {
      for (const moving of [paletteMix, tintWash, tintInject, resolver]) moving.restamp(at);
    };
    // #2950 — end the transitions a frame has already seen begin: the next frame shows where they land. A palette or scene
    // change needs one still first (the frame that notices it), then this, then the still that is read.
    window.__kcSettle = () => restampTransitions(() => -3600000);
    window.__kcStill = (frames = 30) =>
      new Promise((resolve) => {
        // Headless software GL is slow enough that the FPS watchdog (tripWatchdog) pauses the run flag a few frames after
        // boot, which is why a free-running test canvas stops repainting. The still resumes it (setRunning clears the
        // stop) and the fixed-step frame count, not wall pacing, decides when it is done.
        getState().setRunning(true);
        // #2976 — the breath and the envelopes run on the loop's own clocks, not on loopTimeMs: left alone, they turned and
        // swelled the marks by wherever the session had got to. The slider springs stay: an edit still easing in is the scene.
        loopLifeT = 0;
        lastModRms = 0;
        restBreath();
        gardenWater = null; // #2986: nor the water the last scene left at the marks
        gardenWaterAt = null;
        live.dropAccum(); // no feedback-trail history: the frame is a function of (scene, count)
        // The slit-scan's ring is the same kind of history: its rows kept showing the scene before. The loop lets go of it too,
        // or a frozen still would present the picture that was just deleted.
        live.dropScanography();
        scanoObj = null;
        scanoActive = false;
        // #2950/#2957 — a transition under way (palette dissolve, WASH or INJECT tint, item morph) is stamped on the clock this
        // rewinds. Left behind, it sat before its own start and held the outgoing picture for as long as stills kept
        // rewinding. It begins again at 0, so a still stays a function of (scene, count); a settled one stays settled.
        restampTransitions((startMs) => Math.min(startMs, 0));
        loopTimeMs = 0;
        prevTime = 0;
        // The STBN dither picks its slice by frame, so its count is history too: a still starts it from its first slice.
        ditherFrom = frameCount;
        stillRun = { left: frames, done: resolve };
      });
    // #2957 — what a still that went wrong was standing on: a black field on CI has not been seen here, so the suite prints this.
    window.__kcStillState = () => {
      const gl = live.getGL();
      return {
        loopTimeMs,
        frameCount,
        building,
        baked: !!cells,
        bakeConsecFails,
        dissolving: paletteMix.isDissolving(),
        accum: lastAccumOn,
        bg: lastPresentedBg,
        contextDown,
        contextLost: gl.isContextLost(),
        glError: gl.getError(),
      };
    };
    window.__kcPresentedGrid = (cells = 4) => {
      const f = grabPresentedFrame();
      if (!f || !f.pixels) return null;
      const { pixels, width, height } = f;
      const grid = [];
      for (let cy = 0; cy < cells; cy++) {
        for (let cx = 0; cx < cells; cx++) {
          const x0 = Math.floor((cx * width) / cells);
          const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / cells));
          const y0 = Math.floor((cy * height) / cells);
          const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / cells));
          let r = 0;
          let g = 0;
          let b = 0;
          let k = 0;
          for (let y = y0; y < y1; y += 2) {
            for (let x = x0; x < x1; x += 2) {
              const o = (y * width + x) * 4;
              r += pixels[o];
              g += pixels[o + 1];
              b += pixels[o + 2];
              k++;
            }
          }
          grid.push(r / k, g / k, b / k);
        }
      }
      return { n: f.n, width, height, grid };
    };
  }

  function start() {
    if (running) return;
    running = true;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function dispose() {
    stop();
    canvas.removeEventListener('webglcontextlost', onCtxLost);
    canvas.removeEventListener('webglcontextrestored', onCtxRestored);
    paletteMix.cancel();
    lastFrameTarget = null;
    wetFrame.dispose(); // #1809: the field's only sanctioned destroy — session end
    disposeDishLifeTouch(); // #1923
    disposeDishFluidMagnets(); // #1997
    clearTouch();
    clearHandSample(); // #2153: a pending hand sample dies with the loop that would have stamped it
    setLiveWetSampler(null); // #1841: the dish's read dies with the loop that served it
    if (gpuContactsHost) {
      gpuContactsHost.dispose();
      gpuContactsHost = null;
    }
    setLiveSwarmShadowGL(null); // K3 wiring: the shadow dies with the loop that served it
    clearWetMode(); // #1841: the show block's shed line clears with the session
    resolver.dispose();
    live.dispose();
  }

  /**
   * Batch export support: resolve when no static build is in flight and at
   * least two frames have rendered since the call (covers the seed-change
   * -> resolve -> rebake -> render pipeline).
   */
  /**
   * Resolve when the static resources are ready for capture: no bake in
   * flight and atlas cells present. Nudges the resource pipeline first so a
   * loop that has never ticked (or one whose combos changed while paused)
   * starts its bake instead of hanging. Uses setTimeout, not rAF, so it
   * resolves even while the loop is paused or the tab is backgrounded.
   * captureFrame() renders on demand, so no frame advancement is needed —
   * unlike waitForSettled, which requires the loop to be running.
   */
  function waitForReady(timeoutMs = 60000) {
    try {
      buildFrame();
    } catch {
      /* real errors surface from captureFrame */
    }
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      const check = () => {
        if (performance.now() - t0 > timeoutMs) {
          reject(new Error('[gl-live] ready timeout — textures never finished baking'));
          return;
        }
        if (!building && cells) {
          resolve();
          return;
        }
        setTimeout(check, 100);
      };
      check();
    });
  }

  function waitForSettled(timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      const startFrame = frameCount;
      const check = () => {
        if (performance.now() - t0 > timeoutMs) {
          reject(new Error('[gl-live] settle timeout — textures never finished baking'));
          return;
        }
        if (!building && cells && frameCount > startFrame + 1) {
          resolve();
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
  }

  return {
    start,
    stop,
    dispose,
    getLoopTimeMs: () => loopTimeMs,
    // #1935: the presented-wall sibling of getLoopTimeMs (see the
    // declaration at the dt clock). Read-only, like the loop clock.
    getPresentedMs: () => presentedMs,
    // #1802: the take recorder reads the frozen state the take begins in from the loop itself (the one truth —
    // the bus carries changes, not state). Read-only; the setter below is the only way the state moves.
    getAccumFrozen: () => accumFrozen,
    setBgMode,
    setAccumFrozen: (f) => {
      accumFrozen = !!f;
    },
    swellAccum: () => {
      swellStart = loopTimeMs;
    },
    captureFrame,
    grabPresentedFrame,
    waitForSettled,
    waitForReady,
    getCanvas: () => canvas,
    isBuilding: () => building,
    clearAccum() {
      if (accumObj && accumActive) {
        const s = getState();
        const voiceState = resolveLiveRenderState(s);
        const activePalette = resolvePalette(voiceState.paletteId, voiceState.paletteOverrides, s.userPalettes);
        // #2104 step 4 — a clear re-begins the buffer from the SHOWN background: the standing
        // world's ground while one stands (the buildFrame ground seam above), else the palette's.
        const beginWorld = sanitizeWorld(s.world);
        let beginBg = bgMode === 'white' ? '#ffffff' : beginWorld ? beginWorld.ground : activePalette.bg;
        // #1923 Phase 2 slice D — a clear re-begins the buffer from the SHOWN background (the
        // buildFrame fold above), never from a second, dealt-only truth the frames would then
        // drift away from over the fade. Same gate, same law, the last published read.
        if (bgMode === 'palette') {
          const couplingBg = getLastCouplingBackground();
          if (couplingBg) {
            beginBg = cultureBackgroundHex(beginBg, cultureBackgroundShift(couplingBg.meanLevel, couplingBg.coupling));
          }
        }
        accumObj.begin(beginBg);
        dripField.reset();
        // #2480: while frozen, no later frame would step the scene back
        // into this freshly flat buffer — the hold would present the
        // flat background while the count stays high. Ask the tick for
        // one reseed frame; the hold resumes right after it.
        if (accumFrozen) accumReseedPending = true;
      }
    },
  };
}
