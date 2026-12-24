import { swapLedger } from '../effectSwap.mjs';
import { ASSETS, ASSETS_CONSTRUCTS } from '../../data/assets/index.js';
import { REDRAWN } from '../../data/assets/assets-redrawn.js';
import { applyGaitAssign, restGaitIdFor } from '../../engine/gaitAssign.js'; // #2329: who wears which gait
import { creatureGaitStyleOf } from '../../engine/creatureGait.mjs'; // #2475: creature and beast wearers' styles
import { poolWithBirths } from '../../engine/kineticBirths.mjs'; // #2475: the stage-born creatures lock like the banked ones
import { noteGaitAssign } from '../../curator/gaitRecord.mjs'; // #2329: a landed assignment rides the take
import { getQualityCaps } from '../../data/quality.js';
import { clampRestageLevel } from '../restageLadder.mjs'; // #2536: the ladder owns its lawful range
import {
  initialEnabledAssets,
  rigFieldsFromDoc,
  sceneFieldsFromDoc,
  sceneFieldsFor,
  sceneRuntimeResets,
  pushSceneUndo,
} from '../sceneApply.js'; // #2322 — the scene half of a document, shared with recipes and undo
import { MOTION_BREEZE, sanitizeMotion } from '../../engine/choreo/motionDial.mjs'; // CHOREO (#3060)
import { SET_MINUTES, sanitizeSet } from '../../engine/seasons.mjs'; // teamLab TL7.2 (#2750)
import { restartSeason } from '../../engine/seasonArc.mjs'; // teamLab TL7.2 (#2750)
import { assetStyle } from '../../data/assetStyle.js'; // #2339 — PAINT: a body's Canon style
import {
  sanitizeOverlay,
  OVERLAY_CAP, // #1850
  duplicateIntoOverlay,
  ingestIntoOverlay,
  removeFromOverlay,
  renameOverlayAsset,
  replaceOverlayAsset,
} from '../../assets/overlay.js';
import {} from '../projectNormalize.js';
import { clampCycleGens, FIELD_CYCLE_GENS } from '../../engine/dishLifeField.mjs'; // #1923 Phase 4: the re-seed interval's detents
import {
  sanitizeMagnets,
  clampFluidDial,
  clampFluidRung,
  MAX_MAGNETS,
  MAGNET_STARTERS,
} from '../../engine/dishFluid.mjs'; // #1997: the ferrofluid's stamped-state sanitizers
import { emit, Events } from '../../composition/eventBus.js';
import { watchdogGraceDeadline, faultWatchdogReading } from '../watchdogLaw.mjs'; // #2481: resume grace + trip readings
import { clampShedFps, clampRecoverFps, reconcileThresholdPair } from '../governorThresholds.mjs'; // #2482: the threshold pair's law
import { importTaste as keepTaste, clearTaste as dropTaste, getTaste } from '../../curator/tasteStore.js';
import { tasteSummary, loisSummary } from '../../curator/tasteHead.js';
import { chapterMemorySummary } from '../../curator/chapterMemory.mjs'; // #1858: the book-memory line
import { experimentalOn, setExperimental } from '../../curator/tasteGate.js';
import { getKineme, getAssetKineme, getKinemePhrase, DEFAULT_ASSET_KINEME } from '../../data/kinemes.js';
import { sanitizeAssetTags, editTags, suggestTags } from '../../data/assetFacets.js';
import { libraryTraits } from '../../data/assetDescriptor.js';
import { sanitizeKit, sanitizeKitTriad, SEED_KITS, KITS_MAX } from '../../data/kits.js';
import { tagImportedRegions } from '../../data/regionDefaults.js';
import { normalizeRegionSlots, assignRegionSlot, REGION_SLOTS } from '../../assets/regionSlots.js';
import { queueRegionDetect } from '../../assets/regionRaster.js';
import { sanitizePins } from '../../curator/dishPins.js';
import { clickAttach, sanitizeAttachPoints } from '../../engine/assetAttach.js';
import {
  assembleCreature,
  sanitizeCreatureRecord,
  MAX_CREATURE_RECORDS,
  creatureTile,
  creatureTileId,
  isCreatureTile,
  isWetlabTile,
  WETLAB_TILE_CATEGORIES,
  recordIdOfTile,
  skeletonFounder,
  withCultivation,
} from '../../engine/creatureAssembler.js'; // #1849 / #1850, cultivation notes #1872
import { bankConstructRecord, constructTileId } from '../../engine/constructAssembler.js'; // #2108
import { findBodyAsset } from '../../engine/constructPool.js'; // spec §14 — a banked construct can be a creature body
import { dealBeastMeasures, beastTile } from '../../engine/beastTile.js'; // #1962
import { keepShape, dropShape } from '../../panels/shapeShelf.mjs'; // #2280
import { sourceRecord, breedCreature, handEditRecord, BREED_PARENTS } from '../../engine/creatureBreed.js'; // #1852, hand edits #1870
import { autoAttachPoints } from '../../engine/autoAttach.js'; // #1870 — a skeleton replace reads the body shape's points
import { sanitizeScope, DEFAULT_SCOPE } from '../kineticScope.mjs'; // #1772: the START cycle
import { BEAST_SETTING_DEFAULTS, sanitizeBeastSettings } from '../../engine/beastSettings.mjs';
import { EMPTY_HAND, toggleMute, toggleSlots } from '../../engine/castHand.js'; // Casting C11 (#2606)
import { snapExposureStops } from '../../gl/exposureModel.mjs'; // #1830: the resolve exposure detents

const WEIGHT_CYCLE = ['light', 'medium', 'heavy'];
import { gardenShedLevelOf } from '../../engine/gardenShed.mjs'; // GARDEN GD8 (#2844)

// #310: GRID/LIST is a remembered preference, not a live toggle. The last
// choice survives sessions in its own localStorage key.
const POOL_VIEW_KEY = 'kc:pool-view:v1';
function readPoolView() {
  try {
    const v = localStorage.getItem(POOL_VIEW_KEY);
    return v === 'grid' || v === 'list' ? v : 'grid';
  } catch {
    return 'grid';
  }
}
function persistPoolView(view) {
  try {
    localStorage.setItem(POOL_VIEW_KEY, view);
  } catch {
    // private window / quota — the session value still works, it just won't
    // be remembered. Deliberately silent.
  }
}

// #740: FXAA in the resolve pass is a per-machine display preference (like the
// pool view), not project content — it lives in its own localStorage key and
// never enters the project document. Default ON.
const FXAA_KEY = 'kc:fxaa:v1';
export function readFxaa() {
  try {
    return localStorage.getItem(FXAA_KEY) !== '0';
  } catch {
    return true;
  }
}
function persistFxaa(on) {
  try {
    localStorage.setItem(FXAA_KEY, on ? '1' : '0');
  } catch {
    // private window / quota — the session value still works. Deliberately silent.
  }
}

// #741: gate weave — the other per-machine display pref. Default OFF (a finish you opt into).
const WEAVE_KEY = 'kc:weave:v1';
export function readWeave() {
  try {
    return localStorage.getItem(WEAVE_KEY) === '1';
  } catch {
    return false;
  }
}
function persistWeave(on) {
  try {
    localStorage.setItem(WEAVE_KEY, on ? '1' : '0');
  } catch {
    // private window / quota — the session value still works. Deliberately silent.
  }
}

// #1830: resolve exposure in stops — the same kind of per-machine display
// pref (the exposure model's detents, gl/exposureModel.mjs), never project
// content. Default 0 EV = gain exactly 1 = the frame as it always resolved.
const EXPOSURE_KEY = 'kc:exposure:v1';
export function readExposureStops() {
  try {
    return snapExposureStops(Number.parseFloat(localStorage.getItem(EXPOSURE_KEY)));
  } catch {
    return 0;
  }
}
function persistExposureStops(stops) {
  try {
    localStorage.setItem(EXPOSURE_KEY, String(stops));
  } catch {
    // private window / quota — the session value still works. Deliberately silent.
  }
}

// #946: START mode — what a cold launch opens on. #1772: now a four-state cycle
// OFF → WEAK → MED → KOZ that also sets the KINETIC ceiling (state/kineticScope.mjs);
// #946's 'fixed' reads as OFF and its 'chaos' as KOZ. A per-machine
// preference like the pool view, not project content — its own
// localStorage key, never enters the project document.
const STARTUP_MODE_KEY = 'kc:startup-mode:v1';
function readStartupMode() {
  try {
    return sanitizeScope(localStorage.getItem(STARTUP_MODE_KEY));
  } catch {
    return DEFAULT_SCOPE;
  }
}
function persistStartupMode(mode) {
  try {
    localStorage.setItem(STARTUP_MODE_KEY, mode);
  } catch {
    // private window / quota — the session value still works. Deliberately silent.
  }
}

function findAsset(id, overlay) {
  return overlay.find((a) => a.id === id) || ASSETS.find((a) => a.id === id) || null;
}

/** #1850 — the pool refuses to rename, duplicate or swap a creature tile: it is one creature, made in the wet lab. */
const CREATURE_TILE_LOCKED = 'A creature tile is its creature — change it in the wet lab (assemble or remove)';

/**
 * #1850 — remove one creature, whole: its record, its tile, and every id-keyed map that names the tile (the pool
 * switch, the weight override, pin-still and tile options — the #134 law: no dead id survives into a saved document).
 * Both doors that can remove a creature — the wet lab's ✕ and the pool panel's delete — come through here, so the
 * record and its tile can never part.
 */
function dropCreature(state, recordId) {
  const tileId = creatureTileId(recordId);
  const strip = (map) => {
    if (!map || !(tileId in map)) return map;
    const next = { ...map };
    delete next[tileId];
    return next;
  };
  return {
    creatureRecords: (state.creatureRecords || []).filter((r) => r.id !== recordId),
    customAssets: (state.customAssets || []).filter((a) => a && a.id !== tileId),
    enabledAssets: strip(state.enabledAssets || {}),
    assetWeightOverrides: strip(state.assetWeightOverrides || {}),
    assetStill: strip(state.assetStill || {}),
    assetOptions: strip(state.assetOptions || {}),
  };
}

/**
 * #1434 — an import's regions land: cap at the tag cap and apply the family
 * defaults (tagImportedRegions — the same pipeline the library gets at
 * bake), so a newly arrived asset is first-class immediately, never
 * raw/inert. Defaults are recomputed from the CURRENT geometry (a redraw
 * re-tags); the artist's doc-level overrides are separate data and always
 * win at resolve time, so recomputing defaults never clobbers an edit.
 */
function withTaggedRegions(asset, regions) {
  const tagged = tagImportedRegions(asset, regions);
  const rest = { ...asset };
  delete rest.regionKinemes; // stale defaults off — the fresh tag below replaces them
  return {
    ...rest,
    regions: tagged.regions,
    ...(tagged.regionKinemes ? { regionKinemes: tagged.regionKinemes } : {}),
  };
}

/**
 * #1849 / #1850 / #1852 — bank one creature record with its pool tile, or say why not (the lab's note). Shared by
 * ASSEMBLE and BREED: a bred child enters the bank and the pool by exactly the doors an assembled creature does.
 */
function bankCreature(state, rec, noteKey = 'creatureAssembleNote') {
  const note = (status) => ({ [noteKey]: { id: rec.id, status } });
  const cur = state.creatureRecords || [];
  const overlay = state.customAssets || [];
  const tileId = creatureTileId(rec.id);
  const standing = overlay.find((a) => a && a.id === tileId);
  // #1850 — an import that merely shares the tile's id (an SVG named cr-xxxxxxxx.svg) is never evicted
  if (standing && !isCreatureTile(standing)) return note('id-taken');
  // #2037 — a stage-born child banks through this same door when the take it was born in is kept:
  // its tile already stands (beside the overlay, in stageBirths), so banking moves the standing tile
  // into the overlay and the record into the bank, together, and the stage-birth entry leaves. The
  // standing tile is the one the stage showed — it banks even if the child's body has since left
  // the pool — and it must pass the overlay's own door like any tile.
  const stageEntry = (state.stageBirths || []).find((b) => b && b.record && b.record.id === rec.id);
  if (stageEntry && !cur.some((r) => r.id === rec.id)) {
    if (sanitizeOverlay([stageEntry.tile]).length !== 1) return note('nobody');
    if (cur.length >= MAX_CREATURE_RECORDS) return note('full');
    if (overlay.length >= OVERLAY_CAP) return note('pool-full');
    return {
      creatureRecords: [...cur, rec],
      customAssets: [...overlay, stageEntry.tile],
      stageBirths: (state.stageBirths || []).filter((b) => b !== stageEntry),
      ...note('banked'),
    };
  }
  // #1850 — the creature joins the pool as an ordinary tile (the overlay, where imports live): placed by the same
  // asset path as every shape once the artist turns it on. The tile must pass the overlay's own door (the one
  // every load re-runs): a body the door refuses — the one library stamp drawn with a character entity — cannot
  // become a tile, so it is refused here rather than lost on reload.
  // #1947 — the tile knows its family (the founder its skeleton descends from), so kin resemble and shimmer together
  // a body may be a construct the artist banked: drawn from its record (constructPool.js), never saved as a tile
  const body = findBodyAsset(rec.body, {
    overlay: sanitizeOverlay(overlay),
    catalogue: ASSETS,
    constructRecords: state.constructRecords,
  });
  const tile = creatureTile(rec, body, skeletonFounder(rec, cur));
  if (!tile || sanitizeOverlay([tile]).length !== 1) return note('nobody');
  if (cur.some((r) => r.id === rec.id)) {
    // already banked: heal a missing tile (an older document, or a one-file bundle from before #1850)
    if (standing && sameTile(standing, tile)) return note('already');
    // #1851 — a tile drawn before the rig (limbs painted on, no bones) is redrawn: the body alone plus its
    // invisible bones. The pool switch, weight, still pin and options stay (same id).
    if (standing) {
      return {
        customAssets: overlay.map((a) => (a.id === tileId ? tile : a)),
        ...note('redrawn'),
      };
    }
    if (overlay.length >= OVERLAY_CAP) return note('pool-full');
    return { customAssets: [...overlay, tile], ...note('restored') };
  }
  // the lab says what the press did (session-only, never saved); a full bank or a full pool refuses rather than
  // silently evicting anything, and record and tile are one — never a record that cannot reach the stage
  if (cur.length >= MAX_CREATURE_RECORDS) return note('full');
  if (overlay.length >= OVERLAY_CAP) return note('pool-full');
  return {
    creatureRecords: [...cur, rec],
    customAssets: [...overlay, tile],
    ...note('banked'),
  };
}

/** #1851 — the same tile: the same drawing and the same bones. */
const sameTile = (a, b) =>
  a.svg === b.svg &&
  JSON.stringify(a.rig || null) === JSON.stringify(b.rig || null) &&
  (a.kin || null) === (b.kin || null);

export const createGlobalSlice = (set, get) => ({
  running: true,
  fps: 60,
  nodeCount: 0,
  quality: 'balanced',
  /**
   * The performer's budget ceiling (#2483): the tier the performer chose
   * on the BudgetKnob. `quality` above is the LIVE tier — the governor
   * sheds it downward under pressure and restores it on recovery — so
   * when the knob read `quality` as the chosen ceiling, a governor shed
   * silently moved the pressed button (FULL became SHOW with no click),
   * contradicting the knob's own tooltip. This field is performer-only
   * by construction: its only writers are the SET_QUALITY dispatch (the
   * knob and the agent-UI bridge funnel through it) and a rig load (the
   * performer's own saved document, whose `quality` key carries this
   * value). The governor never writes it, and a document saved mid-shed
   * serializes this field, never the shed live tier.
   */
  qualityCeiling: 'balanced',
  autoQuality: true,
  isFullscreen: false,
  curatorConfidence: 0,
  curatorActive: false,
  curatorLatencyMs: 0,
  setCuratorConfidence: (confidence, active = true, latencyMs = 0) =>
    set({ curatorConfidence: confidence, curatorActive: active, curatorLatencyMs: latencyMs }),
  /**
   * Set by usePerformanceGovernor when FPS is sustained near zero (#107 §4).
   * Quality/count steps only shrink what gets drawn; at ~0 FPS the cost is
   * often evolve/ambient-drift/ACCUM/swarm still doing full-rate work
   * underneath whatever quality is set, so those pause outright on this flag
   * until FPS recovers. MasterBar surfaces it so the operator knows why the
   * composition suddenly stopped breathing.
   */
  slowRender: false,
  /**
   * Which mechanism set slowRender — the honest-pill discriminator (#259).
   *   null       — motion not frozen
   *   'cut6'     — governor cut 6: motion frozen to protect frame rate,
   *                auto-clears when FPS recovers
   *   'watchdog' — cut 7 hard stop (tripWatchdog): needs manual resume
   * MasterBar used to show "PERF PAUSED / Watchdog tripped" for both; cut 6
   * gets its own auto-clearing indicator now.
   */
  slowRenderSource: null,
  /**
   * The quality tier the governor's cut 2 stepped DOWN from (#264). null
   * when quality was not governor-shed — a user-chosen tier is never
   * "restored" over. The governor records this on its first quality shed
   * of an episode and restores to it on recovery; a manual quality change
   * (SET_QUALITY) or a fresh project load clears it. Session-only, never
   * serialized — like slowRenderSource, it is live governor overlay state.
   */
  qualityShedFrom: null,
  /**
   * Set for the duration of a batch export (#107 §5). Deliberately separate
   * from slowRender/perfTier1 above — those are owned by usePerformanceGovernor
   * and auto-clear on live FPS, which would fight a pause that must hold for
   * the whole batch regardless of momentary FPS readings.
   */
  batchPaused: false,
  /**
   * Tier 1 of the watchdog (#107 §4): FPS < 16 sustained 2s. Shedding, not
   * stopping — ACCUM, gloss and mirror render-off across every visible
   * layer, not just the active one, since a bad layer or a heavy inactive
   * snapshot can be the one costing the frame. Auto-clears the instant FPS
   * recovers; tripWatchdog (tier 2) also sets it, since a full trip should
   * shed everything tier 1 sheds too.
   */
  perfTier1: false,
  /** #740 — governor cut 0: FXAA shed. Render-only overlay: never serialized, auto-clears on recovery. The user's own `fxaa` choice is never overwritten. */
  fxaaShed: false,
  /**
   * Showrunner patrol snapshot (§4): per-stage rolling-average timings in
   * ms, synced ~4Hz by useFpsMeter. Keys are stage names ('kernel', …);
   * `__frame` carries { avg, worst } RAF-delta stats. Read-only signal for
   * the operator and for future governor stages — the governor currently
   * acts on FPS only. Never serialized (live-only, like fps itself).
   */
  stageTimings: {},
  /**
   * Showrunner cut 1: dynamic resolution scaling (#192), render-only overlay.
   *   1    — full resolution
   *   0.75 — first shed step
   *   0.5  — second shed step
   *   0.33 — deepest shed step before quality tiers move
   * Render scale drops before anything visible is cut: GPU FX compositing
   * has 10–50x headroom, so the old FX cut ladder (fxShedLevel) is retired
   * and FX layers are never culled. Auto-clears to 1 on recovery.
   * Never serialized. The live app surfaces it via TapeCounter (the merged
   * readout — #295 built it, #483 confirms it); the GL render paths scale width/height by it.
   */
  renderScale: 1,
  /**
   * Showrunner cut 5: cost-aware asset thinning, render-only overlay.
   * When on, layers drop highest-cost-score assets first instead of
   * thinning uniformly. Never serialized.
   */
  assetThin: false,
  /**
   * Governor hysteresis thresholds (#259 — the permanent-shed-trap fix).
   * Shed when effective FPS < governorShedFps; recover when >=
   * governorRecoverFps. These MUST stay apart: the trap was one shared
   * threshold (32) sitting above a machine's sustainable rate (29.9 on a
   * 30Hz-locked loop), so the governor walked the whole ladder and could
   * never recover. The setters enforce shed < recover — and, since
   * #2482, recover <= the measured display max (displayMaxFps below):
   * a recover the screen can never reach is the same trap through the
   * other door. Both laws live in governorThresholds.mjs.
   * Session-only, never serialized (machine-specific, like displayMaxFps).
   * Live-overridable from the dev-only GOV TUNE panel.
   */
  governorShedFps: 28,
  governorRecoverFps: 30,
  /**
   * The display's reachable frame rate (#2482), measured from the fps
   * meter's rAF delta window (fpsMath.estimateRefreshFps) and published
   * by useFpsMeter. Recover may never be set above it — the governor's
   * effective rate is vsync-bound, so an unreachable recover made shed
   * cuts un-clearable for the session. Null until the first measurement
   * lands; until then only the pair's absolute cap (120) binds.
   * Raise-only within a session (setDisplayMaxFps): load can stretch
   * frame deltas to multiples of the refresh interval but never below
   * it, so the best measurement is the truthful one. Session-only,
   * never serialized — it is this tab's hardware, not the project.
   */
  displayMaxFps: null,
  /**
   * Live-GL context health (#263): 'ok' | 'lost' | 'restoring'.
   *   'lost'      — the GPU context went down (webglcontextlost); the live
   *                 loop holds frames instead of drawing black forever.
   *   'restoring' — the context came back; the renderer is being
   *                 cold-restarted and textures are rebaking.
   * Clears to 'ok' when the post-restore rebake lands. MasterBar shows a
   * fault pill for either non-ok state so the outage is never silent.
   * Session-only, never serialized — it describes this tab's GPU session.
   */
  glContext: 'ok',
  /** Bumped by every tripWatchdog() call — lets a subscriber (PipelinePanel's
   * in-flight export restore) react to a NEW trip instead of a boolean it
   * has already seen. */
  watchdogTripGen: 0,
  /** Last string passed to tripWatchdog(reason) — surfaced for debugging why
   * the session is paused (e.g. 'fps-critical' vs a render-error label). */
  lastWatchdogReason: null,
  /**
   * #2481 (ruling 3) — the watchdog's OWN measurement at the current
   * trip: a state/watchdogLaw.mjs reading in the terms the trip acted
   * on (effective fps vs its floor, loop-time ratio, frame silence, or
   * the fault label). The PERF PAUSED pill and the governor log show
   * this — never a display fps that contradicts it. Set by tripWatchdog,
   * cleared on manual resume alongside the reason. Session-only.
   */
  lastWatchdogReading: null,
  /**
   * #2481 (ruling 1) — the grace deadline (wall-clock ms) a manual
   * resume arms: until it passes, the governor's perf trip paths may
   * not re-trip, so a resume lands and the loop gets a few seconds to
   * settle instead of re-pausing within a frame. 0 = no grace armed.
   * Session-only, like the rest of the watchdog state.
   */
  watchdogGraceUntil: 0,
  /**
   * #2536 — the never-pause restage level (state/restageLadder.mjs):
   * 0 = no restage; 1 governor shed complete, 2 nodes thinned,
   * 3 directors simplified, 4 the skeleton floor. Perf pressure
   * escalates this INSTEAD of tripping the watchdog — running, evolve
   * and the Look are never written by a restage. Session-only, never
   * serialized (a render-only overlay in the governor cuts' class).
   * restageReason names the perf path that last escalated it
   * ('fps-critical' | 'fps-crawl' | 'fps-stalled'), for the badge
   * tooltip and the governor log — debugging, not a stop reason.
   */
  restageLevel: 0,
  restageReason: null,
  /**
   * RENDER FAULT (#266): a deterministic per-frame fault in the live loop
   * (frame building / rendering / presenting throwing on consecutive ticks)
   * or a deterministic atlas-bake failure. The loop sets this sticky — the
   * canvas keeps the last good frame, so without the pill the app would
   * look alive while silently stopped presenting. It clears only on an
   * honest recovery (RENDER_FAULT_RECOVERY consecutive clean frames) or a
   * reload — never on a single good frame.
   * renderFaultReason carries a one-line diagnosis for the pill tooltip.
   * Never serialized (session-only, like fps).
   */
  renderFault: false,
  renderFaultReason: null,
  webcamEnabled: false,

  enabledAssets: initialEnabledAssets,
  assetWeightOverrides: {},
  /** #781 KINEME — { assetId: kinemeId }: which assets move, and how. Assets stay static sources. */
  // #2116 assemble: the recorded trigger counters — `out` a strong audio hit (scatter), `in` a landing or a downbeat after a scatter
  // (settle). Monotone and never persisted: event handlers (curator/breakLive.js) only bump them; the loop's fold turns a
  // change into a kineme-clock stamp (engine/motionCore/breakTrigger.js), so no handler ever reads a clock.
  breakSeq: { out: 0, in: 0 },
  // persona plan step 6: how far LOIS has cleared the stage, 0..1. Session only, never in a document, a hit or an undo entry;
  // only curator/loisCutLive.js writes it, and a take records it per frame.
  stageClear: 0,
  // persona plan step 7: how far every sound reaction but the lead's has fallen back, 0..1, and which part of the music
  // leads. Session only, like the cut; a take records both per frame.
  soundHush: 0,
  soundLead: null,
  assetKineme: { ...DEFAULT_ASSET_KINEME }, // #705 — micro-HUD ornaments move out of the box
  /** #1434 — { assetId: { regionId: kinemeId | null } }: the artist's per-region overrides over the family
   * defaults. null is a tombstone: that region is still on purpose. Rides the document. */
  regionKinemes: {},
  /** #1942 — { libraryAssetId: { add, drop } }: the artist's tag edits over the computed suggestions. Rides the document. */
  assetTags: {},
  /** #1944 — the artist's own kits (named weighted recipes), and the standing triad of up to three kit ids a roll deals from. Both ride the document. */
  kits: [],
  kitTriad: [],
  /** #1944 — why the last deal was short a kit (never persisted): a named note, never a silent mixed deal. */
  kitNote: null,
  /** #1128 — { assetId: true }: assets pinned still. The living-motion floor (breath, drift) leaves their marks where they were placed. */
  assetStill: {},
  /** #1694 S2 — { assetId: { key: choice } }: tile options a record declares (the creature citizen's
   * `family`). Generic like assetKineme: written only when set (cycling back to the declared
   * default removes the key), ridden by the document, read by the resolver off the input. */
  assetOptions: {},
  assetAttach: {}, // #1355 — { assetId: [{x, y}] } attach points set in the wet lab
  creatureRecords: [], // #1849 — creature records assembled in the wet lab; #1850: each one's pool tile lives in customAssets
  constructLead: false, // #2108 — the CONSTRUCTS gate: on, KIN/CHAOS pools are led by the house constructs (default off = every roll as before)
  setConstructLead: (on) => set({ constructLead: !!on }),
  // teamLab TL3.2 (#2740) — the LIFECYCLE gate: on, deals grow in, cuts wither and a touch scatters (engine/lifecycleStage.mjs);
  // default off = every frame, take and project as before. Scene class: one undo step; no argument = toggle; a non-boolean is ignored.
  lifecycle: false,
  setLifecycle: (on) =>
    set((state) => {
      if (on !== undefined && on !== null && typeof on !== 'boolean') return {};
      const next = typeof on === 'boolean' ? on : state.lifecycle !== true;
      if (next === (state.lifecycle === true)) return {};
      return { ...pushSceneUndo(state), lifecycle: next };
    }),
  // teamLab TL7.2 (#2750) — the SET dial: how long a set's season runs, in minutes; 0 = off (the default: no season, every frame as
  // before). Scene class: one undo step; a value that is not one of the dial's stops is ignored. The arc itself: engine/seasonArc.mjs.
  seasonMinutes: 0,
  setSeasonMinutes: (minutes) =>
    set((state) => {
      if (!SET_MINUTES.includes(minutes) || minutes === sanitizeSet(state.seasonMinutes)) return {};
      return { ...pushSceneUndo(state), seasonMinutes: minutes };
    }),
  // CHOREO (#3060) — MOTION, the one dial over everything that moves by itself: 0 still, a third the breeze (as made), 1 wild.
  // Scene class: a deal never turns it. A press is one undo step; a drag or a fader's ride (`drag`) is grouped as every slider's is. Junk is ignored.
  stageMotion: MOTION_BREEZE,
  setStageMotion: (v, { drag = false } = {}) =>
    set((state) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return {};
      const next = sanitizeMotion(v);
      if (next === sanitizeMotion(state.stageMotion)) return {};
      return { ...pushSceneUndo(state, !drag), stageMotion: next };
    }),
  castOn: false, // Casting C1 (#2596) — the CAST gate: on, the cast is placed (C2+); default off = every roll, take and placement as before. Scene class, so it rides a recipe
  // One undo step (a scene entry, like every scene edit); flipping to the value it already has is a no-op. No argument = toggle; anything but a boolean is ignored.
  setCastOn: (on) =>
    set((state) => {
      if (on !== undefined && on !== null && typeof on !== 'boolean') return {};
      const next = typeof on === 'boolean' ? on : state.castOn !== true;
      if (next === (state.castOn === true)) return {};
      return { ...pushSceneUndo(state), castOn: next };
    }),
  /**
   * Casting C11 (#2606) — the hand on the cast: `{ mute: { kind: true }, locks: ['h1'] }`. Scene class (a project and a
   * recipe carry it, like the gait locks), written to a document only when non-empty; the cast itself stays take-only.
   * One undo step each, and a no-op (a row with no mute, slots that are junk) is no step.
   */
  castHand: EMPTY_HAND,
  toggleCastMute: (row) =>
    set((state) => {
      const next = toggleMute(state.castHand, row);
      return next === state.castHand ? {} : { ...pushSceneUndo(state), castHand: next };
    }),
  toggleCastLock: (slots) =>
    set((state) => {
      const next = toggleSlots(state.castHand, slots);
      return next === state.castHand ? {} : { ...pushSceneUndo(state), castHand: next };
    }),
  cultureDish: false, // CULTURE Phase 0 — the dish gate: on, the shell runs the CULTURE world behind the gate (default off = the stage exactly as before; engine/cultureWorld.mjs)
  setCultureDish: (on) => set({ cultureDish: !!on }),
  film: true, // #2794 FILM — linear light + filmic curve. On for a fresh project (Matt, 2026-12-22); a project, recipe or take without the field was made without it and stays off. Scene class, so it rides a recipe
  // One undo step (a scene entry, like setCastOn); flipping to the value it already has is a no-op. No argument = toggle.
  setFilm: (on) =>
    set((state) => {
      if (on !== undefined && on !== null && typeof on !== 'boolean') return {};
      const next = typeof on === 'boolean' ? on : state.film !== true;
      if (next === (state.film === true)) return {};
      return { ...pushSceneUndo(state), film: next };
    }),
  dither: 'stbn', // #2795 — the resolve's dither: 'bayer' (the 4x4 ordered matrix) or 'stbn' (the spatiotemporal blue-noise TPDF). 'stbn' for a fresh project (Matt, 2026-12-22); a saved document without the field stays 'bayer'. Scene class, so it rides a recipe. FILM on selects 'stbn' at the resolve regardless (resolveFs/renderer)
  // One undo step (a scene entry, like setFilm); setting the mode it already has is a no-op.
  // No argument (or null) = flip; any other value is a hostile payload and is ignored, like setFilm.
  setDither: (mode) =>
    set((state) => {
      const cur = state.dither === 'stbn' ? 'stbn' : 'bayer';
      if (mode !== undefined && mode !== null && mode !== 'stbn' && mode !== 'bayer') return {};
      const next = mode === 'stbn' || mode === 'bayer' ? mode : cur === 'stbn' ? 'bayer' : 'stbn';
      if (next === cur) return {};
      return { ...pushSceneUndo(state), dither: next };
    }),
  constructRecords: [], // #2108 — construct records (recipes); their tiles are drawn from them, never saved
  gaitRecords: [], // #2328 — gait records (kc-gait/1); assigned only by a test until M3
  /** #2329 (gait M3) — { target: { gaitId, by, locked } }: the gait each construct wears now. Session-only (not in the
   * document); stamped on the frame input by the loop, so a take replays it. Empty = every construct rests as its tile. */
  gaitAssignments: {},
  /**
   * #2329 — apply one GAIT_ASSIGN { target, gaitId, by: 'queen'|'davis'|'user', locked }. A locked target refuses
   * every assignment that is not the user's. Returns { applied, reason } (engine/gaitAssign.js applyGaitAssign).
   * An applied one is published (gait:assign) and handed to a recording take.
   */
  assignGait: (event) => {
    const { assignments, applied, reason } = applyGaitAssign(get().gaitAssignments, event);
    if (!applied) return { applied, reason };
    set({ gaitAssignments: assignments });
    const e = { target: event.target, ...assignments[event.target] };
    noteGaitAssign(e);
    emit(Events.GAIT_ASSIGN, e, { cause: e.by });
    return { applied, reason };
  },
  /**
   * #2329 — the user's lock (the micro-HUD's control, when it lands): locks the target on what it wears now (its style's
   * `still` when nothing is assigned), or frees it with locked = false. A locked gait is never re-picked.
   */
  lockGait: (target, locked = true) => {
    const cur = get().gaitAssignments[target];
    const st = get();
    // #2475 — a creature or beast tile locks on its own Canon style's `still` too (the user lock wins for every wearer)
    const style =
      ASSETS_CONSTRUCTS.find((a) => a.id === target)?.style ??
      creatureGaitStyleOf(poolWithBirths(st.customAssets, st.stageBirths), ASSETS)(target);
    const gaitId = cur ? cur.gaitId : restGaitIdFor(style);
    if (!gaitId) return { applied: false, reason: 'invalid' };
    return get().assignGait({ target, gaitId, by: 'user', locked: !!locked });
  },
  creatureBreedNote: null, // #1852 — what the last BREED did (the same statuses, plus need-three). Session-only.
  creatureBirthNote: null, // #2037 — what the last kept-take banking did: { id: null, status: 'banked', count }. Session-only.
  beastAssembleNote: null, // #1962 — what the last ASSEMBLE A BEAST did: { id, status: banked | pool-full | nobody }. Session-only.
  creatureDealNote: null, // #2232 — what the last KIN tap did: { id, status: banked | already | full | … }. Session-only.
  shapeShelf: [], // #2280 — the WetLab SHAPE rung's kept shapes, [{ style, asset }]; saved with the project
  shapeShelfNote: null, // #2280 — what the last SHAPE keep did: { key, status: kept | already | shelf-full | nobody }. Session-only.
  beastDealNote: null, // #2232 — what the last beast KIN / CUR tap did: { id, status: banked | already | pool-full | nobody }. Session-only.
  creatureAssembleNote: null, // #1849 — what the last ASSEMBLE did: { id, status: banked | already | full }. Session-only.
  creatureGeneNote: null, // #1870 — what the last hand edit did: { id, status: mutated | replaced | refused, why? }. Session-only.
  creatureCultivateNote: null, // #1872 — what the last CULTIVATE did: { id, status: viable | stillborn | refused | no-record }. Session-only.
  customAssets: [],
  ingestError: null,
  /**
   * Whether the session is actually being persisted (#107 §6).
   *   'ok'          last autosave written
   *   'unsaved'     localStorage refused the write (quota, or a private window)
   *   'quarantined' boot found a document it could not parse; defaults were
   *                 loaded and the bad blob moved to kc:project:quarantine
   *
   * Surfaced in MasterBar because the failure this guards against is an
   * operator believing a long set is being saved when nothing is.
   */
  persistStatus: 'ok',
  // #1641 — latched by state/store.js when a small tuning surface's
  // persist is refused (sessionOnly.mjs): the tuning holds for this
  // session only. MasterBar renders it beside the persistStatus pill.
  tuningSessionOnly: false,
  search: '',
  catFilter: 'user', // the pool opens on the player's own marks (Matt, 2026-12-22); 'all' brings the starters in
  poolView: readPoolView(),
  // #762 — the imported taste (kept per machine in curator/tasteStore.js). The
  // store mirrors a status line + a revision so the curator bar re-renders.
  tasteStatus: tasteSummary(getTaste(), { experimental: experimentalOn() }),
  // #997 — the Lois boldness line mirrors the taste line: three honest states
  // (not trained / fidelity too low / boldness live). Never picks, never scores.
  loisStatus: loisSummary(getTaste(), { experimental: experimentalOn() }),
  // #1858 — the book-memory line mirrors the taste lines: which memory the
  // chapter lean plays from (recency + half-life, or canon), or none.
  bookStatus: chapterMemorySummary(getTaste()),
  tasteRev: 0,
  // #762 — the artist's experimental switch (curator/tasteGate.js): a below-bar taste may steer, and says so.
  tasteExperimental: experimentalOn(),
  setTasteExperimental: (value) => {
    const experimental = setExperimental(value);
    set((s) => ({
      tasteExperimental: experimental,
      tasteStatus: tasteSummary(getTaste(), { experimental }),
      loisStatus: loisSummary(getTaste(), { experimental }),
      bookStatus: chapterMemorySummary(getTaste()),
      tasteRev: (s.tasteRev || 0) + 1,
    }));
  },
  importTaste: (raw) => {
    const r = keepTaste(raw);
    if (r.ok)
      set((s) => ({
        tasteStatus: tasteSummary(r.taste, { experimental: experimentalOn() }),
        loisStatus: loisSummary(r.taste, { experimental: experimentalOn() }),
        bookStatus: chapterMemorySummary(r.taste),
        tasteRev: (s.tasteRev || 0) + 1,
      }));
    return r;
  },
  clearTaste: () => {
    dropTaste();
    set((s) => ({
      tasteStatus: tasteSummary(null),
      loisStatus: loisSummary(null),
      bookStatus: chapterMemorySummary(null),
      tasteRev: (s.tasteRev || 0) + 1,
    }));
  },
  fxaa: readFxaa(),
  weave: readWeave(),
  exposureStops: readExposureStops(),
  setExposureStops: (stops) => {
    const snapped = snapExposureStops(stops);
    persistExposureStops(snapped);
    set({ exposureStops: snapped });
  },
  setWeave: (on) => {
    persistWeave(!!on);
    set({ weave: !!on });
  },
  setFxaa: (on) => {
    persistFxaa(!!on);
    set({ fxaa: !!on });
  },
  // #946 / #1772 — START: OFF · WEAK · MED · KOZ. Read by the boot sequence in useProjectAutosave and by every KINETIC
  // pass (its ceiling); the pill lives next to the KIN button in the CuratorBar and cycles. Junk sanitizes to KOZ.
  startupMode: readStartupMode(),
  setStartupMode: (mode) => {
    const next = sanitizeScope(mode);
    persistStartupMode(next);
    set({ startupMode: next });
  },
  /**
   * #310: the canvas background cycle moved from the CanvasPanel header to
   * OUTPUT. The state lives here (not panel-local) so both panels share it;
   * the live loop picks it up via the CanvasPanel effect below.
   */
  canvasBg: 'palette',
  cycleCanvasBg: () =>
    set((state) => ({
      canvasBg: state.canvasBg === 'palette' ? 'transparent' : state.canvasBg === 'transparent' ? 'white' : 'palette',
    })),

  setPersistStatus: (persistStatus) => set({ persistStatus }),
  /**
   * #534 — transient boot note (share-link applied, bad link, palette
   * fallback). Set once at boot; MasterBar shows it as a pill and clears
   * it after a few seconds. Never persisted, never blocks boot.
   */
  bootNotice: null,
  setBootNotice: (msg) => set({ bootNotice: typeof msg === 'string' && msg ? msg : null }),
  setRunning: (running) =>
    set((state) => {
      // #264 — manual resume contract: anything that sets running=true
      // (Space, the RUN button) after a watchdog hard stop clears the stop
      // outright — slowRender, its source, and the badge's reason. The cut-6
      // soft freeze is NOT cleared here; it auto-clears on FPS recovery in
      // the governor hook.
      // #2481 — the same resume arms the grace deadline (ruling 1): the
      // governor's perf trips hold off until it passes, so this resume
      // cannot be undone by a sustain window that matured during the stop.
      const resumeWatchdog = !!running && state.slowRenderSource === 'watchdog';
      return {
        running,
        ...(resumeWatchdog
          ? {
              slowRender: false,
              slowRenderSource: null,
              lastWatchdogReason: null,
              lastWatchdogReading: null,
              watchdogGraceUntil: watchdogGraceDeadline(Date.now()),
            }
          : {}),
      };
    }),
  setFps: (fps) => set({ fps }),
  setNodeCount: (count) => set({ nodeCount: count }),
  setQuality: (quality) =>
    set((state) => {
      const caps = getQualityCaps(quality);
      const next = { quality };
      if (!caps.allowMirror && state.layoutParams.mirror) {
        next.layoutParams = { ...state.layoutParams, mirror: false };
      }
      return next;
    }),
  setAutoQuality: (auto) => set({ autoQuality: !!auto }),
  toggleFullscreen: () => set((state) => ({ isFullscreen: !state.isFullscreen })),
  // #1355 AUTO SPAWN homes are published here as `dishPins`, which the resolver reads (so a
  // take records them). Not set by hand. (#1694 S3 — the artist's creature COUNT left this
  // slice with the fold-in: it is the BUILD layout param `creatures` now, set from BUILD's
  // hype/moth block; the DIRECTORS stepper and this field retired together.)
  /** #1694 S2 — the governor's creature shed: how many of the artist's creatures the governor is
   * currently holding back. A render-only overlay in the perfClampOverride class — never
   * serialized into a document; liveLoop stamps the `creatures` param − creatureShed on the
   * resolver input. Restores whole when pressure clears (governorCuts' restore table). */
  creatureShed: 0,
  setCreatureShed: (n) => set({ creatureShed: Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0 }),
  /** The beast's roam / trace and Davis's role deal, reachable (engine/beastSettings.mjs). Runtime only for now; the
   * defaults build the exact contract an untouched instrument always built. */
  beastSettings: { ...BEAST_SETTING_DEFAULTS },
  setBeastSetting: (key, value) =>
    set((st) => ({ beastSettings: sanitizeBeastSettings({ ...st.beastSettings, [key]: value }) })),
  resetBeastSettings: () => set({ beastSettings: { ...BEAST_SETTING_DEFAULTS } }),
  /** #1923 DISH LIFE — the idle-only Game-of-Life culture is opt-in (off by default until the feel gate). Never
   * serialized into a document; window.__KC_DISH_LIFE is the runtime switch. */
  dishLife: false,
  setDishLife: (on) => set({ dishLife: !!on }),
  /** #1923 — the governor's culture shed: 0 catch up, 1 trickle, 2 hold (the stage's SHED_STEPS). A render-only
   * overlay in the creatureShed class — never serialized; stamped on the resolver input with the wake. */
  dishLifeShed: 0,
  /** #1923 — a culture is awake right now. The live loop publishes the transitions; it is the governor's sensor for
   * its rung, so the ladder never spends a cut on a dish that is asleep. Runtime only, never serialized. */
  dishLifeAwake: false,
  setDishLifeAwake: (on) => set({ dishLifeAwake: !!on }),
  /** #1923 — the ONE dial for the secondary read (0 off .. 1 full; full is still a quiet layer). Runtime only for now. */
  dishLifeStrength: 0.35,
  setDishLifeStrength: (v) =>
    set({ dishLifeStrength: Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0.35 }),
  /** #1923 Phase 2 — the coupling dial: how hard the invisible FIELD culture drives the assets (Matt's
   * ruling: coupling above zero is the on-switch — no chip, no toggle; the dial starts at 0 and he
   * raises it). 0 = the field may publish but nothing reads it. Runtime only, never serialized, in
   * the dishLifeStrength class; junk reads as 0, the off direction. */
  dishLifeCoupling: 0,
  setDishLifeCoupling: (v) =>
    set({ dishLifeCoupling: Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0 }),
  /** #2152 slice 1 — the LIFE dial: how hard the culture's life and death plays on the assets themselves (marks over decaying
   * cells fade, over dead cells vanish). Its own dial, separate from the coupling dial (Matt, 2026-11-16); 0 = off. Runtime only,
   * never serialized (the coupling dial's class); junk reads as 0. */
  dishLifeAssets: 0,
  setDishLifeAssets: (v) =>
    set({ dishLifeAssets: Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0 }),
  setDishLifeShed: (n) => set({ dishLifeShed: Number.isFinite(n) ? Math.max(0, Math.min(2, Math.round(n))) : 0 }),
  /** #1923 Phase 4 — the "seed from stage" press, as a counter the live loop consumes once per frame
   * (the chip's other controls reach the resolver the same way: store → loop → stamp). The loop
   * stamps `seed` on the field stamp of the frame it consumes the press on; a press consumed on a
   * frame that produces no field stamp (family off, dial at 0) is spent and has no field effect —
   * the press is an act, never a preference, so it is not part of the chip's stored pref either.
   * Runtime only, never serialized. */
  dishLifeSeedPulse: 0,
  pulseDishLifeSeed: () => set((st) => ({ dishLifeSeedPulse: (st.dishLifeSeedPulse | 0) + 1 })),
  /** #1923 Phase 4 — the re-seed interval: generations per field cycle, on the detent set
   * (24 / 48 / 96; the clock's clampCycleGens owns the set). It rides every field stamp as
   * cycleGens, so a take records the interval it ran at; the default is the Phase 1 length, so
   * an untouched instrument stamps exactly what it always stamped. A per-viewer preference like
   * the dials (the chip's pref carries it), never serialized into a document. */
  dishLifeCycleGens: FIELD_CYCLE_GENS,
  setDishLifeCycleGens: (n) => set({ dishLifeCycleGens: clampCycleGens(n) }),
  /** #1997 FERROFLUID — the dish's second mode, sibling of the culture: a Gray-Scott field in the
   * dish (engine/dishFluid.mjs), stepped in the resolver at the dish grid; the system is
   * invisible and the stage's shapes attach to it as its body (engine/dishFluidRender.mjs). The
   * on/off: while true the live loop stamps input.dishFluid (+ magnets + dials) every frame and
   * the resolver grows the field; the stamp's absence is the off state, so a take recorded
   * without the fluid replays byte-identically. Runtime only, never serialized (the dishLife
   * class) — the chip's pref carries the performer's own default. */
  dishFluid: false,
  setDishFluid: (on) => set({ dishFluid: !!on }),
  /** #1997 — the FLOW dial: the field's feed pressure (0..1 → feed ×0.5..×1.5). Runtime only. */
  dishFluidFlow: 0.5,
  setDishFluidFlow: (v) => set({ dishFluidFlow: clampFluidDial(v === undefined ? 0.5 : v) }),
  /** #1997 — the PULL dial: how hard the magnets bias the field (0 = magnets are inert markers). */
  dishFluidPull: 0.7,
  setDishFluidPull: (v) => set({ dishFluidPull: clampFluidDial(v === undefined ? 0.7 : v) }),
  /** #1997 — the COUPLE dial: the two-way coupling's strength — the culture's level biasing the
   * fluid's feed, and the fluid's density biasing the culture's births (one dial, both
   * directions, like the field coupling's). 0 = the two dish modes coexist uncoupled. */
  dishFluidCouple: 0.5,
  setDishFluidCouple: (v) => set({ dishFluidCouple: clampFluidDial(v === undefined ? 0.5 : v) }),
  /** #1997 — the magnets: placed objects that stay on the dish ({x, y} dish-normalized, y down),
   * placed / dragged / removed as recorded performer acts while the mode is armed (the stage
   * gesture, gl/dishFluidMagnetsDom.mjs). They ride the frame beside the stamp, so a take
   * records them exactly; runtime only, never serialized. The list is identity-stable across
   * frames unless an action changes it (the input stream records diffs). */
  dishFluidMagnets: [],
  setDishFluidMagnets: (list) => set({ dishFluidMagnets: sanitizeMagnets(list) }),
  placeDishFluidMagnet: (x, y) =>
    set((st) =>
      st.dishFluidMagnets.length >= MAX_MAGNETS
        ? {}
        : { dishFluidMagnets: sanitizeMagnets([...st.dishFluidMagnets, { x, y }]) },
    ),
  moveDishFluidMagnet: (index, x, y) =>
    set((st) => {
      const i = index | 0;
      if (i < 0 || i >= st.dishFluidMagnets.length) return {};
      const next = st.dishFluidMagnets.slice();
      next[i] = { x, y };
      return { dishFluidMagnets: sanitizeMagnets(next) };
    }),
  removeDishFluidMagnet: (index) =>
    set((st) => {
      const i = index | 0;
      if (i < 0 || i >= st.dishFluidMagnets.length) return {};
      return { dishFluidMagnets: st.dishFluidMagnets.filter((_, j) => j !== i) };
    }),
  /** #1997 — while true, canvas presses place / drag / remove magnets (the chip's MAGNETS arm).
   * A transient hand state, never stamped — the acts are what the take records. Runtime only.
   * #2791 — the off→on flip on an EMPTY dish drops the starter set (MAGNET_STARTERS) through
   * placeDishFluidMagnet itself, so the drop is recorded exactly like tapped magnets; a dish
   * that already holds magnets is the performer's layout and is never stomped. The rule lives
   * here, in the action, so every arming path (chip, bridge, any future surface) gets it. */
  dishFluidMagnetArm: false,
  setDishFluidMagnetArm: (on) => {
    const flip = !!on && !get().dishFluidMagnetArm;
    set({ dishFluidMagnetArm: !!on });
    if (flip && get().dishFluidMagnets.length === 0)
      for (const m of MAGNET_STARTERS) get().placeDishFluidMagnet(m.x, m.y);
  },
  /** #1997 — the governor's shed over the fluid, index into FLUID_SHED_RUNGS (0 full .. 7 held;
   * steps shed before resolution). The live loop reads it onto every fluid stamp; a render-only
   * overlay in the dishLifeShed class — never serialized. */
  dishFluidShed: 0,
  setDishFluidShed: (n) => set({ dishFluidShed: clampFluidRung(n) }),
  /** #1997 — a fluid is awake right now (the live loop publishes the transitions). The governor's
   * sensor for its ferrofluid rung, dishLifeAwake's twin. Runtime only, never serialized. */
  dishFluidAwake: false,
  setDishFluidAwake: (on) => set({ dishFluidAwake: !!on }),
  /** #1574 — the governor's travel shed: while true, liveLoop stamps
   * travelShed on the resolver input and FLOW marks settle home. A
   * render-only overlay in the creatureShed class — never serialized
   * into a document; the artist's transport params never move. Restores
   * whole when pressure clears (governorCuts' restore table). */
  travelShed: false,
  setTravelShed: (on) => set({ travelShed: !!on }),
  /** GARDEN GD8 (#2844) — the governor's GARDEN shed: a level 0..GARDEN_SHED_MAX, cumulative in the ruled order (bloom,
   * weave slot, trails, wakes, water, relax — engine/gardenShed.mjs). A render-only overlay in the travelShed class —
   * never serialized; liveLoop stamps it on the resolver input, so a take records the shed it ran with. */
  gardenShedLevel: 0,
  setGardenShedLevel: (n) => set({ gardenShedLevel: gardenShedLevelOf(n) }),
  /** GARDEN GD8 — the garden moved a mark on the last resolve (the live loop publishes the transitions). The governor's
   * sensor for the GARDEN rung: no garden moving, no rung spent. Runtime only, never serialized. */
  gardenAwake: false,
  setGardenAwake: (on) => set({ gardenAwake: !!on }),
  /** #1627 S1 — the governor's mark-weather shed: while true, the mote
   * store clears and nothing spawns (engine/markWeather.mjs reads the
   * shed through its frame input). A render-only overlay in the
   * travelShed class — never serialized into a document; weather is
   * derived state and no recipe ever carried it. Restores whole when
   * pressure clears (governorCuts' restore table, cut 1.4). */
  weatherShed: false,
  setWeatherShed: (on) => set({ weatherShed: !!on }),
  /** #1490 — the governor's spectral feedback warp shed (cut 1.45): while
   * true, liveLoop reads the FX strata's feedbackWarp amount as 0 and the
   * ACCUM trails run straight. A render-only overlay in the travelShed
   * class — never serialized into a document; the artist's FX item amount
   * never moves. Restores whole when pressure clears (governorCuts'
   * restore table). */
  feedbackWarpShed: false,
  setFeedbackWarpShed: (on) => set({ feedbackWarpShed: !!on }),
  /** #1806 slice 2 — the governor's accum-feed shed (cut 1.47): while
   * true, liveLoop feeds the ACCUM buffer the full composite instead of
   * the subset render, so every stratum trails again. A render-only
   * overlay in the travelShed class — never serialized into a document;
   * the strata's FEEDS ACCUM flags never move. Restores whole when
   * pressure clears (governorCuts' restore table). */
  accumFeedShed: false,
  setAccumFeedShed: (on) => set({ accumFeedShed: !!on }),
  /** #1837 — the governor's ember-steering shed (cut 1.48): while true,
   * liveLoop stamps trailSteerShed on the resolver input and stops
   * deriving the trail grid, so the moths fall back to today's drives.
   * A render-only overlay in the travelShed class — never serialized
   * into a document; the look's declared ember weight never moves.
   * Restores whole when pressure clears (governorCuts' restore table). */
  trailSteerShed: false,
  setTrailSteerShed: (on) => set({ trailSteerShed: !!on }),
  /** #2327 — the governor's construct collapse (cut 6.5): constructs draw as their flat tiles instead of live pieces.
   * A render-only overlay in the creatureShed class — never serialized; liveLoop reads it beside the CONSTRUCTS gate. */
  constructCollapse: false,
  setConstructCollapse: (on) => set({ constructCollapse: !!on }),
  constructPiecesLive: false, // #2327 review: the live loop says when constructs are on stage as pieces (arms cut 6.5)
  setConstructPiecesLive: (on) => set({ constructPiecesLive: !!on }),
  dishPins: [],
  setDishPins: (pins) => set({ dishPins: sanitizePins(pins) }),
  setSlowRender: (slow, source) =>
    set({
      slowRender: slow,
      slowRenderSource: slow ? source || 'cut6' : null,
    }),
  /** #264 — the governor records the tier its quality shed stepped from. */
  setQualityShedFrom: (tier) => set({ qualityShedFrom: tier }),
  /** #2483 — the performer's ceiling. Called only by the SET_QUALITY
   * dispatch; a rig load writes the field directly from the document.
   * The governor sheds `quality` underneath this and never calls this. */
  setQualityCeiling: (tier) => set({ qualityCeiling: tier }),
  /** #264 — lets the badge return to clean once a watchdog stop is gone.
   * #2481 — the trip's reading goes with the reason: both are the badge's. */
  clearWatchdogReason: () => set({ lastWatchdogReason: null, lastWatchdogReading: null }),
  /** #2536 — set the restage level (clamped here to the ladder's
   * lawful range via restageLadder.clampRestageLevel; junk reads as
   * 0, the off direction). Never touches running, slowRender,
   * or any authored field — the restage's overlays are applied by the
   * governor hook through the existing cut setters. */
  setRestageLevel: (level, reason) =>
    set((state) => {
      const next = clampRestageLevel(level);
      return {
        restageLevel: next,
        restageReason: next > 0 ? reason || state.restageReason : null,
      };
    }),
  setBatchPaused: (paused) => set({ batchPaused: !!paused }),
  setPerfTier1: (on) => set({ perfTier1: !!on }),
  setFxaaShed: (on) => set({ fxaaShed: !!on }),
  setStageTimings: (stages) => set({ stageTimings: { ...stages } }),
  setRenderScale: (scale) => {
    const s = Number(scale);
    set({ renderScale: Number.isFinite(s) && s > 0 ? Math.min(1, s) : 1 });
  },
  setAssetThin: (on) => set({ assetThin: !!on }),
  /**
   * The measured display ceiling (#2482). Raise-only: a later window
   * under load reads low because frames stretched, not because the
   * screen slowed — the session's best measurement stands. Non-numbers
   * and non-positive values are ignored (no measurement, no fiction).
   */
  setDisplayMaxFps: (v) =>
    set((state) => {
      const n = Math.floor(Number(v));
      if (!Number.isFinite(n) || n < 1) return {};
      if (state.displayMaxFps != null && n <= state.displayMaxFps) return {};
      return { displayMaxFps: n };
    }),
  /**
   * Live governor threshold overrides (GOV TUNE panel + the agent-UI
   * bridge — the only two writers, both through here). The pair's law
   * lives in governorThresholds.mjs: shed strictly below recover (#259),
   * and recover never above the measured display max (#2482), or the
   * permanent-shed trap returns wearing a new disguise.
   */
  setGovernorShedFps: (v) =>
    set((state) => ({
      governorShedFps: clampShedFps(v, {
        recoverFps: state.governorRecoverFps,
        displayMaxFps: state.displayMaxFps,
        current: state.governorShedFps,
      }).value,
    })),
  setGovernorRecoverFps: (v) =>
    set((state) => ({
      governorRecoverFps: clampRecoverFps(v, {
        shedFps: state.governorShedFps,
        displayMaxFps: state.displayMaxFps,
        current: state.governorRecoverFps,
      }).value,
    })),
  /**
   * Re-derive the stored pair under the current display measurement
   * (#2482). The governor calls this when the measurement lands: a
   * recover written in the first moments of a session — before the
   * meter's first estimate, when only the absolute cap bound it — is
   * corrected by the measurement itself instead of trapping the
   * session. A no-op once the pair is lawful.
   */
  reconcileGovernorThresholds: () =>
    set((state) => {
      const pair = reconcileThresholdPair(
        { shedFps: state.governorShedFps, recoverFps: state.governorRecoverFps },
        state.displayMaxFps,
      );
      if (pair.shedFps === state.governorShedFps && pair.recoverFps === state.governorRecoverFps) return {};
      return { governorShedFps: pair.shedFps, governorRecoverFps: pair.recoverFps };
    }),
  /** Live-GL context health signal (#263) — one of 'ok' | 'lost' | 'restoring'. */
  setGlContext: (v) => set({ glContext: v === 'lost' ? 'lost' : v === 'restoring' ? 'restoring' : 'ok' }),
  /**
   * Tier 2 of the watchdog (#107 §4): a critical render-error (top-level
   * Shell boundary only) or a correctness fault (accum-nan). Unlike tier 1,
   * this is a hard stop that does not undo itself on recovery — matches the
   * Escape panic-key precedent, where a panic action pauses but never resumes.
   * #2536 — this is now the FAULT stop only: perf pressure (fps-critical,
   * crawl, stall) no longer calls here; it escalates the restage ladder
   * (state/restageLadder.mjs) and the show keeps moving.
   * Cross-slice write (evolveMode lives in davisSlice): already precedented
   * by setQuality reaching into layoutParams above.
   */
  tripWatchdog: (reason, reading) =>
    set((state) => ({
      slowRender: true,
      slowRenderSource: 'watchdog',
      running: false,
      evolveMode: false,
      perfTier1: true,
      watchdogTripGen: state.watchdogTripGen + 1,
      lastWatchdogReason: reason,
      // #2481 (ruling 3) — the measurement this trip acted on, in its own
      // terms (state/watchdogLaw.mjs). Callers that measure pass theirs;
      // the correctness trips (accum-nan, render-error) pass none, and
      // their reading is the fault label itself.
      lastWatchdogReading: reading !== undefined ? reading : faultWatchdogReading(reason),
    })),
  setWebcamEnabled: (enabled) => set({ webcamEnabled: enabled }),
  /**
   * RENDER FAULT setter (#266). Written only on transitions by the live
   * loop (never per frame — no re-render storm). Setting `on` while the
   * fault is already active updates the diagnosis; clearing requires an
   * explicit `false`, which also drops the reason so a stale diagnosis
   * can't linger after recovery.
   */
  setRenderFault: (on, reason) =>
    set({
      renderFault: !!on,
      renderFaultReason: on ? reason || 'render-error' : null,
    }),

  toggleAsset: (id) =>
    set((state) => ({
      enabledAssets: { ...state.enabledAssets, [id]: !state.enabledAssets[id] },
    })),
  soloAsset: (id) =>
    set((state) => {
      const next = {};
      ASSETS.forEach((a) => {
        next[a.id] = a.id === id;
      });
      sanitizeOverlay(state.customAssets).forEach((a) => {
        next[a.id] = a.id === id;
      });
      return { enabledAssets: next };
    }),
  toggleAllAssets: (enabled) =>
    set((state) => {
      const next = { ...state.enabledAssets };
      const userOnly = state.catFilter === 'user';
      // On the USER chip, ALL ON lights only what the artist made (it must not switch the whole library on), but ALL OFF
      // clears the stage of everything — the library too — so the artist can then turn on just their own and view them.
      // With nothing of their own yet, ALL ON is the way back from ALL OFF: it lights the starters.
      const own = sanitizeOverlay(state.customAssets);
      ASSETS.forEach((a) => {
        if (userOnly && enabled && own.length) return;
        if (enabled && Object.hasOwn(REDRAWN, a.id)) return; // its redraw goes on instead
        if (userOnly || state.catFilter === 'all' || a.category === state.catFilter) next[a.id] = enabled;
      });
      own.forEach((a) => {
        if (state.catFilter === 'all' || state.catFilter === 'user' || a.category === state.catFilter)
          next[a.id] = enabled;
      });
      return { enabledAssets: next };
    }),
  setEnabledAssets: (map) => set({ enabledAssets: { ...map } }),
  setSearch: (search) => set({ search }),
  setCatFilter: (filter) => set({ catFilter: filter }),
  setPoolView: (view) => {
    persistPoolView(view);
    return set({ poolView: view });
  },

  duplicateAsset: (id) =>
    set((state) => {
      const src = findAsset(id, sanitizeOverlay(state.customAssets));
      if (!src) return {};
      if (isWetlabTile(src)) return { ingestError: CREATURE_TILE_LOCKED }; // #1850 (#2709: a beast tile too)
      const result = duplicateIntoOverlay(src, state.customAssets);
      if (!result.ok) return { ingestError: result.hint || result.error };
      // #1434 — a duplicate is a new arrival: it inherits its source's
      // regions + defaults through the record spread; if the source had
      // none yet, tag it on arrival like any import.
      if (!Array.isArray(result.asset.regions) || !result.asset.regions.length) {
        queueRegionDetect(result.asset.id, result.asset.svg, (rid, regions, traits) => {
          set((st) => {
            const cur = findAsset(rid, sanitizeOverlay(st.customAssets));
            if (!cur || cur.svg !== result.asset.svg) return {};
            return {
              customAssets: st.customAssets.map((a) =>
                a.id === rid ? { ...withTaggedRegions(a, regions), ...(traits ? { traits } : {}) } : a,
              ),
            };
          });
        });
      }
      return {
        customAssets: result.overlay,
        enabledAssets: { ...state.enabledAssets, [result.asset.id]: false },
        ingestError: null,
      };
    }),

  ingestAsset: (svg, hint, opts = {}) =>
    set((state) => {
      const result = ingestIntoOverlay(svg, state.customAssets, hint, opts);
      if (!result.ok) return { ingestError: result.hint || result.error || 'ingest failed' };
      // #725: region detection needs a rasterize (async) — the asset lands
      // now, its regions follow. Stale-guarded: a replace in between wins.
      // #1434: when they land they are capped + family-defaulted
      // (withTaggedRegions) — no raw/inert import state.
      queueRegionDetect(result.asset.id, result.asset.svg, (id, regions, traits) => {
        set((st) => {
          const cur = findAsset(id, sanitizeOverlay(st.customAssets));
          if (!cur || cur.svg !== result.asset.svg) return {};
          return {
            customAssets: st.customAssets.map((a) =>
              a.id === id ? { ...withTaggedRegions(a, regions), ...(traits ? { traits } : {}) } : a,
            ),
          };
        });
      });
      return {
        customAssets: result.overlay,
        enabledAssets: { ...state.enabledAssets, [result.asset.id]: false },
        ingestError: null,
      };
    }),

  removeCustomAsset: (id) =>
    set((state) => {
      // #1850 — deleting a creature tile from the pool removes the creature (record and tile together)
      const own = (state.customAssets || []).find((a) => a && a.id === id);
      if (isCreatureTile(own) && recordIdOfTile(id))
        return { ...dropCreature(state, recordIdOfTile(id)), ingestError: null };
      const result = removeFromOverlay(id, state.customAssets);
      if (!result.ok) return { ingestError: result.hint || result.error };
      const enabled = { ...state.enabledAssets };
      const overrides = { ...(state.assetWeightOverrides || {}) };
      delete enabled[id];
      delete overrides[id];
      return {
        customAssets: result.overlay,
        enabledAssets: enabled,
        assetWeightOverrides: overrides,
        ingestError: null,
      };
    }),

  renameCustomAsset: (id, name) =>
    set((state) => {
      if (isWetlabTile((state.customAssets || []).find((a) => a && a.id === id)))
        return { ingestError: CREATURE_TILE_LOCKED }; // #1850
      const result = renameOverlayAsset(id, name, state.customAssets);
      if (!result.ok) return { ingestError: result.hint || result.error };
      const enabled = { ...state.enabledAssets };
      const overrides = { ...(state.assetWeightOverrides || {}) };
      if (result.from !== result.to) {
        // Propagate the rename to every id-keyed map so no stale reference
        // to the old id survives (#134: overrides used to be left behind,
        // silently resetting the renamed asset's weight and persisting the
        // dead id into saved project documents).
        if (result.from in enabled) {
          enabled[result.to] = enabled[result.from];
          delete enabled[result.from];
        }
        if (result.from in overrides) {
          overrides[result.to] = overrides[result.from];
          delete overrides[result.from];
        }
      }
      return {
        customAssets: result.overlay,
        enabledAssets: enabled,
        assetWeightOverrides: overrides,
        ingestError: null,
      };
    }),

  replaceCustomAsset: (id, svg) =>
    set((state) => {
      if (isWetlabTile((state.customAssets || []).find((a) => a && a.id === id)))
        return { ingestError: CREATURE_TILE_LOCKED }; // #1850
      const result = replaceOverlayAsset(id, svg, state.customAssets);
      if (!result.ok) return { ingestError: result.hint || result.error };
      // #725: re-detect regions for the new artwork; stale-guard as above.
      // #1434: the new geometry re-tags (cap + family defaults) on arrival.
      const nextSvg = result.overlay.find((a) => a.id === id)?.svg;
      if (nextSvg) {
        queueRegionDetect(id, nextSvg, (rid, regions, traits) => {
          set((st) => {
            const cur = findAsset(rid, sanitizeOverlay(st.customAssets));
            if (!cur || cur.svg !== nextSvg) return {};
            return {
              customAssets: st.customAssets.map((a) =>
                a.id === rid ? { ...withTaggedRegions(a, regions), ...(traits ? { traits } : {}) } : a,
              ),
            };
          });
        });
      }
      return { customAssets: result.overlay, ingestError: null };
    }),

  /**
   * #725 — set an asset's detected regions (from the async rasterize) or
   * assign a region to a named slot (A/B/C/D). Slot keys are stable region
   * IDs: redraw-same-color survives, recolor breaks (new ID).
   */
  setAssetRegions: (id, regions) =>
    set((state) => {
      const asset = findAsset(id, sanitizeOverlay(state.customAssets));
      if (!asset) return {};
      // #1434 — regions landing through here get the import pipeline too:
      // the tag cap + family defaults, recomputed from the new geometry.
      const tagged = tagImportedRegions(asset, regions);
      const clean = tagged.regions;
      // #725: prune slot assignments whose IDs died with the recolor — a slot
      // pointing at a missing region is a broken promise, not a kept one.
      const alive = new Set(clean.map((r) => r.id));
      const slots = normalizeRegionSlots(asset.regionSlots);
      let pruned = false;
      for (const s of REGION_SLOTS) {
        if (slots[s] && !alive.has(slots[s])) {
          slots[s] = null;
          pruned = true;
        }
      }
      const prevSlots = normalizeRegionSlots(asset.regionSlots);
      const slotsChanged = pruned || REGION_SLOTS.some((s) => slots[s] !== prevSlots[s]);
      return {
        customAssets: state.customAssets.map((a) => {
          if (a.id !== id) return a;
          const rest = { ...a };
          delete rest.regionKinemes; // stale defaults off — the fresh tag below replaces them
          return {
            ...rest,
            regions: clean,
            ...(slotsChanged ? { regionSlots: slots } : {}),
            ...(tagged.regionKinemes ? { regionKinemes: tagged.regionKinemes } : {}),
          };
        }),
      };
    }),
  setAssetRegionSlot: (id, slot, regionId) =>
    set((state) => {
      if (!REGION_SLOTS.includes(slot)) return {};
      const asset = findAsset(id, sanitizeOverlay(state.customAssets));
      if (!asset) return {};
      const next = assignRegionSlot(asset.regionSlots, slot, regionId);
      const prev = normalizeRegionSlots(asset.regionSlots);
      if (REGION_SLOTS.every((s) => next[s] === prev[s])) return {};
      return {
        customAssets: state.customAssets.map((a) => (a.id === id ? { ...a, regionSlots: next } : a)),
      };
    }),

  /**
   * #781 KINEME — give an asset a motion (kinemeId) or make it still (null).
   * Unknown kineme ids are ignored. The UI arrives with the DAVIS perform
   * surface; until then this is the store/test entry point.
   */
  /** #1128 — pin an asset still, or let it move again. The artist's own choice, so it rides the document. */
  toggleAssetStill: (assetId) =>
    set((state) => {
      if (!assetId || typeof assetId !== 'string') return {};
      const cur = state.assetStill || {};
      if (cur[assetId]) {
        const next = { ...cur };
        delete next[assetId];
        return { assetStill: next };
      }
      return { assetStill: { ...cur, [assetId]: true } };
    }),
  /**
   * #1355 — a wet-lab click on an asset: add an attach point, or step the clicked one's role (#1634: plain →
   * H → L → gone). `shown` is what the lab is
   * showing (the asset's own points, or the ones worked out from its shape): the first hand edit starts from those
   * and from then on the asset uses the artist's. Rides the document.
   */
  clickAssetAttach: (assetId, pt, shown) =>
    set((state) => {
      if (!assetId || typeof assetId !== 'string') return {};
      const cur = state.assetAttach || {};
      const before = Array.isArray(cur[assetId]) ? cur[assetId] : sanitizeAttachPoints(shown);
      const after = clickAttach(before, pt);
      if (after === before) return {};
      return { assetAttach: { ...cur, [assetId]: after } };
    }),
  /** No points on this asset: an explicit empty list, the artist's choice (not the same as "auto"). */
  clearAssetAttach: (assetId) =>
    set((state) =>
      assetId && typeof assetId === 'string' ? { assetAttach: { ...(state.assetAttach || {}), [assetId]: [] } } : {},
    ),
  /** Back to the points worked out from the shape: the hand edit is dropped. */
  autoAssetAttach: (assetId) =>
    set((state) => {
      if (!state.assetAttach || !(assetId in state.assetAttach)) return {};
      const next = { ...state.assetAttach };
      delete next[assetId];
      return { assetAttach: next };
    }),
  /**
   * #1849 — the wet lab's assembler: build a creature record from this asset and the points the lab is showing (its
   * own, or the shape's AUTO ones), dealt off the project seed. Reassembling the same asset + points + seed lands the
   * identical record, so it is never banked twice. Rides the document like attach edits; #1850: its pool tile is how it reaches the stage.
   */
  assembleCreature: (assetId, shown, picks = {}) =>
    set((state) => {
      // #1871 — the Strand Bank's picks ride along: named look/voice strands (null = dealt from the seed,
      // exactly as before) and the warnings the performer kept. Callers passing nothing get today's deal.
      const rec = assembleCreature({
        assetId,
        points: shown,
        seed: state.seed,
        lookId: picks && picks.lookId ? picks.lookId : null,
        voiceId: picks && picks.voiceId ? picks.voiceId : null,
        kept: picks ? picks.kept : undefined,
        styleId: picks && picks.styleId ? picks.styleId : null, // #2339 — the body's Canon style
      });
      return rec ? bankCreature(state, rec) : {};
    }),
  /**
   * #2108 — bank one construct record through its door. A dishonest record or one already banked changes
   * nothing (no write); at the cap the oldest drops off.
   */
  bankConstruct: (record) =>
    set((state) => {
      const next = bankConstructRecord(state.constructRecords, record);
      return next === state.constructRecords ? {} : { constructRecords: next };
    }),
  /**
   * #2232 — a creature dealt by the wet lab's KIN strip, banked on tap. The record comes from the deal engines, so it
   * goes back through the door (sanitizeCreatureRecord) and must read viable; then it banks exactly as an assembled
   * one does (bankCreature: the pool tile, the cap, the same statuses). A dishonest or stillborn record is 'nobody'.
   */
  bankDealtCreature: (record) =>
    set((state) => {
      const rec = sanitizeCreatureRecord(record);
      if (!rec || !rec.cultivated || rec.cultivated.outcome !== 'viable')
        return { creatureDealNote: { id: null, status: 'nobody' } };
      return bankCreature(state, rec, 'creatureDealNote');
    }),
  /**
   * #2232 — a beast KIN / CUR tap: bank a dealt measure set as a pool tile, through the same door ASSEMBLE A BEAST uses
   * (beastTile: the S2 gate runs there, so a stillbirth is 'nobody'). The same animal twice is 'already' (its tile stands);
   * a full pool refuses rather than evicting. Never touches the creature bank.
   */
  bankDealtBeast: (measures) =>
    set((state) => {
      const tile = beastTile(measures);
      if (!tile || sanitizeOverlay([tile]).length !== 1) return { beastDealNote: { id: null, status: 'nobody' } };
      const overlay = state.customAssets || [];
      if (overlay.some((a) => a && a.id === tile.id)) return { beastDealNote: { id: tile.id, status: 'already' } };
      if (overlay.length >= OVERLAY_CAP) return { beastDealNote: { id: tile.id, status: 'pool-full' } };
      return { customAssets: [...overlay, tile], beastDealNote: { id: tile.id, status: 'banked' } };
    }),
  /**
   * #2280 — keep one shape on the WetLab SHAPE rung's shelf (spec §12.6). The same shape twice is 'already'; a full
   * shelf refuses rather than evicting; anything that is not a shape of a known style is 'nobody'. The shelf only —
   * keeping never turns the shape on for the stage.
   */
  keepDealtShape: (shape) =>
    set((state) => {
      const { shelf, note } = keepShape(state.shapeShelf, shape);
      return shelf === state.shapeShelf ? { shapeShelfNote: note } : { shapeShelf: shelf, shapeShelfNote: note };
    }),
  /** #2280 — take one shape off the SHAPE shelf by its key (`shape:<style>:<asset>`). */
  dropShelfShape: (key) =>
    set((state) => {
      const next = dropShape(state.shapeShelf, key);
      return next === state.shapeShelf ? {} : { shapeShelf: next };
    }),
  /**
   * #1962 — ASSEMBLE A BEAST: deal the next Strandbeest off the project seed (inside the S2 gate — never a stillbirth)
   * and bank it as a pool tile carrying its linkage. The nth press on a seed is the nth animal, so it is never banked
   * twice; a full pool refuses rather than evicting. It reaches the stage like every tile: turn it on, place it.
   */
  assembleBeast: () =>
    set((state) => {
      const overlay = state.customAssets || [];
      const taken = new Set(overlay.map((a) => a && a.id));
      let tile = null;
      for (let n = 0; n < 256 && !tile; n++) {
        const t = beastTile(dealBeastMeasures(state.seed, n));
        if (t && !taken.has(t.id)) tile = t;
      }
      if (!tile || sanitizeOverlay([tile]).length !== 1) return { beastAssembleNote: { id: null, status: 'nobody' } };
      if (overlay.length >= OVERLAY_CAP) return { beastAssembleNote: { id: tile.id, status: 'pool-full' } };
      return { customAssets: [...overlay, tile], beastAssembleNote: { id: tile.id, status: 'banked' } };
    }),
  /**
   * #1852 — BREED: three sources (banked creatures, or this shape + a Look + a Voice) → one child, banked with its tile
   * like any creature. sources: [{ kind: 'creature', id } | { kind: 'assembly', assetId, points, lookId, voiceId }].
   * A trio that is not three legal, distinct sources is refused with a note, never half-bred.
   */
  breedCreature: (sources) =>
    set((state) => {
      const bank = state.creatureRecords || [];
      const list = Array.isArray(sources) ? sources : [];
      const parents = list.map((src) =>
        src && src.kind === 'creature'
          ? sourceRecord({ kind: 'creature', record: bank.find((r) => r.id === src.id) }, state.seed)
          : sourceRecord(src, state.seed),
      );
      if (parents.length !== BREED_PARENTS || parents.some((p) => !p))
        return { creatureBreedNote: { id: null, status: 'need-three' } };
      // three slots, but two of them the same creature (this shape, as a parent, IS that banked creature): refused
      if (new Set(parents.map((p) => p.id)).size !== BREED_PARENTS)
        return { creatureBreedNote: { id: null, status: 'same-parent' } };
      const child = breedCreature(parents, state.seed);
      if (!child) return { creatureBreedNote: { id: null, status: 'need-three' } };
      return bankCreature(state, child, 'creatureBreedNote');
    }),
  /**
   * #1870 — the Genome Timeline's hand edit: mutate or replace ONE gene of a banked record, IN PLACE (Matt's
   * ruling: no fork, no child record, no generation bump; the edited gene's source records the hand act). The
   * write goes through handEditRecord and the assembler's door; the record's pool tile is then rebuilt from the
   * edited record exactly as bankCreature builds it, and if the edited creature cannot be drawn the whole edit
   * refuses — record and tile never disagree. A refusal changes nothing but the note.
   */
  editCreatureGene: (recordId, edit) =>
    set((state) => {
      const refuse = (why) => ({ creatureGeneNote: { id: recordId, status: 'refused', why } });
      const bank = state.creatureRecords || [];
      const at = bank.findIndex((r) => r.id === recordId);
      if (at < 0) return refuse('no-record');
      const rec = bank[at];
      const overlay = state.customAssets || [];
      const cleanOverlay = sanitizeOverlay(overlay);
      const bodyOf = (id) =>
        findBodyAsset(id, { overlay: cleanOverlay, catalogue: ASSETS, constructRecords: state.constructRecords });
      const bodyAsset = bodyOf(rec.body);
      const legalBodies = [
        ...[...ASSETS, ...cleanOverlay]
          .filter((a) => a && !WETLAB_TILE_CATEGORIES.includes(a.category) && typeof a.id === 'string')
          .map((a) => a.id),
        // a construct the artist banked is a lawful body too (spec §14)
        ...(state.constructRecords || []).map((r) => r && constructTileId(r.id)).filter(Boolean),
      ];
      const own = state.assetAttach?.[rec.body];
      const bodyAttachPoints = Array.isArray(own) ? own : bodyAsset ? autoAttachPoints(bodyAsset.svg) : undefined;
      const { record: edited, refusal } = handEditRecord(rec, edit, {
        seed: state.seed,
        legalBodies,
        donors: bank.filter((r) => r.id !== rec.id),
        bodyAttachPoints,
        bodyStyle: bodyAsset ? assetStyle(bodyAsset) : null, // #2339 — a first material for a pre-PAINT creature
      });
      if (!edited) return refuse(refusal);
      const tileId = creatureTileId(edited.id);
      const standing = overlay.find((a) => a && a.id === tileId);
      if (standing && !isCreatureTile(standing)) return refuse('id-taken');
      if (!standing && overlay.length >= OVERLAY_CAP) return refuse('pool-full');
      const tile = creatureTile(edited, bodyOf(edited.body), skeletonFounder(edited, bank));
      if (!tile || sanitizeOverlay([tile]).length !== 1) return refuse('nobody');
      return {
        creatureRecords: bank.map((r, i) => (i === at ? edited : r)),
        customAssets: standing ? overlay.map((a) => (a.id === tileId ? tile : a)) : [...overlay, tile],
        creatureGeneNote: { id: rec.id, status: edit && edit.action === 'mutate' ? 'mutated' : 'replaced' },
      };
    }),
  /**
   * #1872 — CULTIVATE: the wet lab's dry-run of one banked record, recorded on the record itself. The lab
   * derives the note (components/cultivate.model.mjs — the registry's cost read, the bank's warnings, the
   * integrity verdict, stamped with the project seed); this action only writes it, through the engine's
   * withCultivation and the one door — a dishonest note refuses and changes nothing but the session note.
   * The write touches the record alone: no tile is built, rebuilt or removed, nothing is enabled or placed
   * — cultivate never injects, and the stage stays the real gate.
   */
  cultivateCreature: (recordId, note) =>
    set((state) => {
      const bank = state.creatureRecords || [];
      const at = bank.findIndex((r) => r.id === recordId);
      if (at < 0) return { creatureCultivateNote: { id: recordId, status: 'no-record' } };
      const written = withCultivation(bank[at], note);
      if (!written) return { creatureCultivateNote: { id: recordId, status: 'refused' } };
      return {
        creatureRecords: bank.map((r, i) => (i === at ? written : r)),
        creatureCultivateNote: { id: recordId, status: written.cultivated.outcome },
      };
    }),
  /**
   * #2037 — bank the stage-born children a KEPT take names (ruling 5): each record the take's births
   * section carries is banked through the one door (bankCreature's stage-birth branch above), which
   * moves the child's standing tile into the overlay as the record enters the bank and clears the
   * stage-birth entry. Records the take names that no longer stand as stage births (already banked,
   * or the performance moved on) are skipped, and a child the bank refuses (full bank, full pool)
   * stays stage-born — nothing is silently evicted and nothing banks twice. Called only from the
   * take-keep path (components/PerformanceButton.jsx): an unkept take never reaches here, and its
   * children leave with the performance.
   */
  bankStageBirths: (records) =>
    set((state) => {
      let work = state;
      let banked = 0;
      for (const raw of Array.isArray(records) ? records : []) {
        const rec = sanitizeCreatureRecord(raw);
        if (!rec) continue;
        if (!(work.stageBirths || []).some((b) => b && b.record && b.record.id === rec.id)) continue;
        const out = bankCreature(work, rec, 'creatureBirthNote');
        if (out.stageBirths && out.stageBirths !== work.stageBirths) {
          const { creatureBirthNote: _note, ...fields } = out; // eslint-disable-line no-unused-vars
          work = { ...work, ...fields };
          banked++;
        }
      }
      if (!banked) return {};
      return {
        creatureRecords: work.creatureRecords,
        customAssets: work.customAssets,
        stageBirths: work.stageBirths,
        creatureBirthNote: { id: null, status: 'banked', count: banked },
      };
    }),
  /** #1849 — drop one assembled creature: its record and (#1850) its pool tile, together (dropCreature). */
  removeCreatureRecord: (id) =>
    set((state) => ((state.creatureRecords || []).some((r) => r.id === id) ? dropCreature(state, id) : {})),
  setAssetKineme: (assetId, kinemeId) =>
    set((state) => {
      const cur = state.assetKineme || {};
      if (!assetId) return {};
      if (kinemeId == null) {
        if (!(assetId in cur)) return {};
        const next = { ...cur };
        delete next[assetId];
        return { assetKineme: next };
      }
      if (!getAssetKineme(kinemeId) || cur[assetId] === kinemeId) return {}; // #2117: a stack id is allowed on a whole mark
      return { assetKineme: { ...cur, [assetId]: kinemeId } };
    }),
  /**
   * #1434 — the artist's per-region kineme override, from the asset tools.
   * value: a kineme id (override), 'still' (tombstone — the region rests
   * on purpose, the default does not come back), or 'default' (clear the
   * override; the family default rules again). Rides the document; beats
   * the baked/auto-tagged defaults at resolve time, and a re-bake or
   * re-tag never touches this map.
   */
  /** #2116 — bump a break-up trigger counter: 'out' (an audio hit scatters the pieces) or 'in' (a landing / downbeat settles them). */
  bumpBreak: (which) =>
    set((state) => {
      if (which !== 'out' && which !== 'in') return {};
      const cur = state.breakSeq || { out: 0, in: 0 };
      return { breakSeq: { ...cur, [which]: (cur[which] || 0) + 1 } };
    }),
  // a little past either end is the lean and the swing of his move (curator/stageDoorway.mjs easeWithWeight)
  setSoundHush: (v, lead) =>
    set((state) => ({
      soundHush: Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0,
      soundLead: lead === undefined ? state.soundLead : lead,
    })),
  setStageClear: (v) => set({ stageClear: Number.isFinite(v) ? Math.min(1.1, Math.max(-0.1, v)) : 0 }),
  setRegionKineme: (assetId, regionId, value) =>
    set((state) => {
      if (!assetId || typeof assetId !== 'string' || !regionId || typeof regionId !== 'string') return {};
      const cur = state.regionKinemes || {};
      const per = { ...(cur[assetId] || {}) };
      if (value === 'default') {
        if (!(regionId in per)) return {};
        delete per[regionId];
      } else if (value === 'still') {
        if (per[regionId] === null) return {};
        per[regionId] = null;
      } else if (typeof value === 'string' && (getKineme(value) || getKinemePhrase(value))) {
        // #2118: a region may be assigned a phrase id as well as a single kineme
        if (per[regionId] === value) return {};
        per[regionId] = value;
      } else return {};
      const next = { ...cur };
      if (Object.keys(per).length) next[assetId] = per;
      else delete next[assetId];
      return { regionKinemes: next };
    }),
  /** #1942 — set an asset's tag edits ({ add, drop } or null to clear). A library asset's ride the document; an
   * import's ride its overlay record (so a rename or swap keeps them). */
  setAssetTagEdits: (id, edits) =>
    set((state) => {
      if (!id || typeof id !== 'string') return {};
      const clean = sanitizeAssetTags(edits);
      if (id.startsWith('user:')) {
        if (!state.customAssets.some((a) => a.id === id)) return {};
        return {
          customAssets: state.customAssets.map((a) => {
            if (a.id !== id) return a;
            const rest = { ...a };
            delete rest.tagEdits;
            return clean ? { ...rest, tagEdits: clean } : rest;
          }),
        };
      }
      const next = { ...(state.assetTags || {}) };
      if (clean) next[id] = clean;
      else delete next[id];
      return { assetTags: next };
    }),
  /**
   * #1943 — apply one tag edit (data/assetFacets.js editTags) to every id in `ids`, in a single write: the inspector's
   * confirm / reject / free-tag actions and its bulk edit are this one action. Unknown ids are skipped.
   */
  editAssetTags: (ids, edit) =>
    set((state) => {
      const list = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'))];
      if (!list.length || !edit || typeof edit !== 'object') return {};
      const overlay = sanitizeOverlay(state.customAssets);
      const tags = { ...(state.assetTags || {}) };
      let custom = state.customAssets;
      let touched = false;
      for (const id of list) {
        if (id.startsWith('user:')) {
          const a = overlay.find((x) => x.id === id);
          if (!a) continue;
          const next = editTags(a.tagEdits, edit, suggestTags(a, a.traits || null));
          custom = custom.map((c) => {
            if (c.id !== id) return c;
            const rest = { ...c };
            delete rest.tagEdits;
            return next ? { ...rest, tagEdits: next } : rest;
          });
          touched = true;
        } else {
          const a = ASSETS.find((x) => x.id === id);
          if (!a) continue;
          const next = editTags(tags[id], edit, suggestTags(a, libraryTraits(id)));
          if (next) tags[id] = next;
          else delete tags[id];
          touched = true;
        }
      }
      return touched ? { assetTags: tags, customAssets: custom } : {};
    }),

  /** #1944 — the standing kit triad: up to three distinct kit ids (seed or the artist's) a KINETIC / CHAOS roll deals from. [] clears it. */
  setKitTriad: (ids) =>
    set((state) => ({ kitTriad: sanitizeKitTriad(ids, [...SEED_KITS, ...(state.kits || [])]), kitNote: null })),

  /** #1944 — save an artist kit (replacing the one with its id); the record crosses sanitizeKit. Refused past the cap or onto a seed id. */
  saveKit: (kit) =>
    set((state) => {
      const clean = sanitizeKit(kit);
      if (!clean || SEED_KITS.some((k) => k.id === clean.id)) return {};
      const rest = (state.kits || []).filter((k) => k.id !== clean.id);
      if (rest.length >= KITS_MAX) return {};
      return { kits: [...rest, clean] };
    }),

  /** #1944 — remove an artist kit; a triad slot that held it empties. */
  removeKit: (id) =>
    set((state) => {
      if (!(state.kits || []).some((k) => k.id === id)) return {};
      const kits = state.kits.filter((k) => k.id !== id);
      return { kits, kitTriad: state.kitTriad.filter((k) => k !== id) };
    }),

  /** #1943 — set the weight of several assets at once (the inspector's bulk H/M/L). */
  setAssetsWeight: (ids, weight) =>
    set((state) => {
      if (!WEIGHT_CYCLE.includes(weight)) return {};
      const overlay = sanitizeOverlay(state.customAssets);
      const next = { ...state.assetWeightOverrides };
      for (const id of new Set(Array.isArray(ids) ? ids : [])) {
        const asset = findAsset(id, overlay);
        if (!asset) continue;
        if (asset.weight === weight) delete next[id];
        else next[id] = weight;
      }
      return { assetWeightOverrides: next };
    }),

  /** #1943 — switch several assets on or off at once (the inspector's bulk on/off). */
  setAssetsEnabled: (ids, on) =>
    set((state) => {
      const overlay = sanitizeOverlay(state.customAssets);
      const next = { ...state.enabledAssets };
      for (const id of new Set(Array.isArray(ids) ? ids : [])) if (findAsset(id, overlay)) next[id] = !!on;
      return { enabledAssets: next };
    }),

  setAssetWeight: (id, weight) =>
    set((state) => {
      if (!WEIGHT_CYCLE.includes(weight)) return {};
      const asset = findAsset(id, sanitizeOverlay(state.customAssets));
      if (!asset) return {};
      if (asset.weight === weight) {
        if (!(id in state.assetWeightOverrides)) return {};
        const next = { ...state.assetWeightOverrides };
        delete next[id];
        return { assetWeightOverrides: next };
      }
      return { assetWeightOverrides: { ...state.assetWeightOverrides, [id]: weight } };
    }),

  cycleAssetWeight: (id) =>
    set((state) => {
      const asset = findAsset(id, sanitizeOverlay(state.customAssets));
      if (!asset) return {};
      const current = state.assetWeightOverrides[id] || asset.weight || 'medium';
      const idx = WEIGHT_CYCLE.indexOf(current);
      const nextW = WEIGHT_CYCLE[(idx + 1) % WEIGHT_CYCLE.length];
      if (nextW === asset.weight) {
        const next = { ...state.assetWeightOverrides };
        delete next[id];
        return { assetWeightOverrides: next };
      }
      return { assetWeightOverrides: { ...state.assetWeightOverrides, [id]: nextW } };
    }),

  /**
   * #1694 S2 — cycle one declared tile option on an asset (the citizen's family). Fully generic,
   * the assetKineme pattern: the record declares its options ({ key, choices, default }); this
   * walks the choices and REMOVES the key when the cycle lands back on the default, so the map
   * only ever holds what the artist actually set. Unknown assets, undeclared keys and
   * single-choice options are no-ops.
   */
  cycleAssetOption: (assetId, key) =>
    set((state) => {
      const asset = findAsset(assetId, sanitizeOverlay(state.customAssets));
      const opt = (asset && Array.isArray(asset.options) ? asset.options : []).find((o) => o && o.key === key);
      if (!opt || !Array.isArray(opt.choices) || opt.choices.length < 2) return {};
      const dflt = opt.default !== undefined ? opt.default : opt.choices[0];
      const cur = (state.assetOptions && state.assetOptions[assetId] && state.assetOptions[assetId][key]) ?? dflt;
      const idx = opt.choices.indexOf(cur);
      const nextV = opt.choices[((idx < 0 ? 0 : idx) + 1) % opt.choices.length];
      const forAsset = { ...(state.assetOptions && state.assetOptions[assetId] ? state.assetOptions[assetId] : {}) };
      if (nextV === dflt) delete forAsset[key];
      else forAsset[key] = nextV;
      const assetOptions = { ...(state.assetOptions || {}) };
      if (Object.keys(forAsset).length) assetOptions[assetId] = forAsset;
      else delete assetOptions[assetId];
      return { assetOptions };
    }),

  setCategoryWeight: (category, weight) =>
    set((state) => {
      if (!WEIGHT_CYCLE.includes(weight)) return {};
      const next = { ...state.assetWeightOverrides };
      // #1943: imports count too (was the canon library only)
      [...ASSETS, ...sanitizeOverlay(state.customAssets)].forEach((a) => {
        if (a.category !== category) return;
        if (a.weight === weight) delete next[a.id];
        else next[a.id] = weight;
      });
      return { assetWeightOverrides: next };
    }),

  clearWeightOverrides: () => set({ assetWeightOverrides: {} }),

  applyProject: (doc) => {
    // #2095 — every load path funnels through this action (the EXPORT_LOAD_PROJECT dispatch, a project-folder
    // open, the boot restore). Announce the load action itself BEFORE the state lands: the Trio hears it, resets
    // its books, and knows the table change arriving with this set is the document's — a load is hooked as an
    // action, never inferred from a diff of the table.
    emit(Events.PROJECT_LOADED);
    swapLedger.reset(); // #2707 — whose effect it was belonged to the scene that left
    restartSeason(); // teamLab TL7.2 (#2750) — the dial is saved, the place in the set is not
    set((state) => {
      // #2322 — a document load is the rig half + the scene half + the resets. The scene half lives in
      // state/sceneApply.js so a recipe (applyScene) and undo read the very same sanitizers.
      const rig = rigFieldsFromDoc(doc, state);
      const sceneFields = sceneFieldsFromDoc(doc, state, { kits: rig.kits });
      return {
        ...rig,
        ...sceneFields,
        ...sceneRuntimeResets(),
        // #264 — a fresh document owns its quality; any governor shed claim ends here.
        qualityShedFrom: null,
        kitNote: null,
        mathLearnArmed: null, // #724 — learn never survives a load; it is a gesture
        // #639 — an import is a new document: undo must never resurrect the
        // pre-import composition. This runs for every import, not just ones with
        // layers (a layerless doc used to leave stale undo history behind).
        historyUndoStack: [],
        historyRedoStack: [],
        // #2522 — a saved all-off scene is a genuine state (sceneApply keeps it), but it must not open to a silent
        // blank stage: say so. Never changes the loaded scene, never blocks the load.
        ...allOffLoadNotice(sceneFields.enabledAssets),
      };
    });
  },

  /**
   * #2322 (recipes-v3-spec §3.2) — a recipe is an EDIT of the stage, not a new document. Replaces the scene keys
   * the recipe speaks for, never touches a rig key (title, audio routes, MIDI, macros, locks, kit library, quality,
   * fps), and lands as ONE undo step instead of clearing history.
   *   opts.replaceAll  true: the recipe carries the whole scene (kc-r/3), so a scene key it omits is cleared.
   *                    false (default): an old-format recipe touches only what it carries.
   *   opts.undo        false for the boot path, where there is nothing to go back to.
   */
  applyScene: (doc, opts = {}) => {
    emit(Events.PROJECT_LOADED); // #2095 — the Trio resets its books, as for any load
    set((state) => {
      const fields = sceneFieldsFor(doc, state, opts);
      const undoPush = opts.undo === false ? {} : pushSceneUndo(state);
      return { ...undoPush, ...fields, ...sceneRuntimeResets() };
    });
  },
});

/** #2522 — the boot notice for the asset map a load LANDS (after the layer snapshot has had its say) turns nothing on; `{}` (no notice) otherwise. */
export function allOffLoadNotice(m) {
  const ids = m && typeof m === 'object' ? Object.keys(m) : [];
  return ids.length > 0 && !ids.some((id) => m[id] === true)
    ? { bootNotice: 'All assets are off in this project — the stage is empty. Turn some on in ASSETS.' }
    : {};
}

export { WEIGHT_CYCLE, initialEnabledAssets };
