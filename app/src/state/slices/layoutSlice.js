import { doctrineMode, isDoctrine } from '../../curator/doctrines.mjs';
import { notePersonaAction } from '../../personas/personaActionRecord.mjs'; // #2362 slice 1 — the attributed action record
import { hybridAxes } from '../../curator/hybrid.mjs'; // #2385 P5: HYBRID's call names its move in the record
import { layoutAxes } from '../../curator/doctrineLayout.mjs'; // #2386 P6: a doctrine's layout call (off by default)
import { doctrineLayoutOn, layoutStanceNow } from '../../curator/doctrineLayoutLive.js';
import {
  dropAbsentStamps,
  DEFAULT_LAYOUT_PARAMS,
  validateLayoutParams,
  BLEND_MODES,
  LAYOUT_MODES,
  SCANO_KEYS,
  OVERLAP_KEYS,
  DRIP_KEYS,
  withLayoutLaw,
  POLES_KEYS,
} from '../../data/layout-modes.js';
import { withLiveRig } from '../audioRig.js';
import { createGrid, stepGrid } from '../../engine/ca-engine.js';
import {
  pushToUndo,
  captureUndoEntry,
  entryApplies,
  editRestoreFields,
  layersRestoreFields,
  shelfRestoreFields,
  UNDO_KIND_SCENE,
  trimUndoStack,
  UNDO_KIND_LAYERS,
  UNDO_KIND_SHELF,
  settledForUndo,
} from '../history.js';
import { sceneRestoreFields, sceneSnapshotFor } from '../sceneApply.js'; // #2322
import { KEEPS_KEY, STAGE_KEY, SHELF_HISTORY_KEY, DISK_KEY } from './davisSlice.js';
import { RANDOMIZABLE_KEYS, randomizeKey } from '../paramUtils.js';
import { rollPoles } from '../polesRoll.mjs'; // POLES on the random doors
import { CURATE_CANDIDATES, getActiveCurator, pickCurated } from '../../curator/curate.js';
import { liveScene } from '../../curator/contentFeatures.mjs';
import { hasChain, markovPick } from '../../curator/transitions.js';
import { getCatalogPalette, normalizeHex, resolvePalette, paletteRollPoolIds } from '../../data/palettes.js';
import { COMPOSITION_PRESETS } from '../../data/presets.js';
import { isFxLayer, FX_MENU_KINDS, bloomBeforeHalo } from '../../fx/fxFilters.js';
import { rollFxKinds, rollFxParams, rollBlend, rollScale } from '../../fx/rollSafety.js';
import { isMathLayer } from '../../fx/mathFilters.js';
import { buildHarmony, applyWithLocks } from '../../engine/harmony.js';
import {
  SEED_OFFSET_GROUPS,
  CH,
  defaultSeedOffsets,
  normalizeSeedOffsets,
  rngForIndex,
} from '../../engine/kernel/rng.js';
import { lawStoredMixSeconds } from '../../gl/paletteMix.mjs';
import { LIVE_MOTION_LAW, lawFor, lawBeatHardCut } from '../../engine/motionLaw.mjs'; // teamLab TL1.2 (#2733)
import { BEAT_DEFAULT_BPM, sanitizeBeatBpm, beatSeconds } from '../../gl/beatClock.mjs';
import { MOTION_KEYS, armedMotionParams, pinRollScope } from '../rollScope.mjs';
import { fieldDealReport } from '../../poets/fieldForm.js'; // #1904 — FIELD: the shuffle deals a poet
import {
  POEM_PICK_BASE,
  POEM_PLACE_BASE,
  POEM_RAYGUN_BASE,
  POEM_DOCTRINE_BASE,
  POEM_DOCTRINE_PRESS_BASE,
  keepPoem as bankPoem,
  isPoemKept,
  poemFormKey,
} from '../../poets/poemRow.mjs'; // #1918
import { RAYGUN_MODES } from '../../poets/rayGunForm.js'; // #2003
import { FEEL_PRESETS } from '../../data/feels.js';
import {
  resolveVoiceState,
  captureLiveVoiceState,
  STUB_VOICES,
  MOTION_MODES,
  SHAPE_SETS,
  SHAPE_MIX_MAX,
  MIXABLE_SHAPE_IDS,
  liveShapeLevels,
  shapeMixIds,
} from '../../data/voices.js';
import { ASSETS } from '../../data/assets/index.js';
import { leadWithConstructs } from '../../engine/constructLead.js'; // #2108
import {
  reducedRecords,
  dealableRecords,
  dealMixedPool,
  dealKitTriad,
  kitDescriptors,
  leanById,
  poolToEnabled,
} from '../rollPool.mjs'; // #1767: the full-library deal; #1944: kits
import { kitsById } from '../../data/kits.js';
import { seasonDealLean } from '../../engine/seasonArc.mjs'; // teamLab TL7.2 (#2750): the content lean
import { rollTile } from '../tileRoll.mjs'; // #2927: a double-click on a layout tile
import { landLayout, standingLayout } from '../layoutKeep.mjs'; // #3022
import { lookPass, voicePass, curatorPass, ACCUM_KEYS } from '../kineticSweep.mjs'; // #1772: look → voice → curator
import { swapPass, swapLedger, crossInOneBeat } from '../effectSwap.mjs'; // #2707: a tap may swap an effect
import { getMusicalTime } from '../../composition/clockLive.js';
import { shownHeat } from '../../panels/layout/kineticHeat.mjs'; // #2452: the run's standing heat, published by the KINETIC button (the davisSlice keep-bands read the same holder)
import { scopeDecks, sanitizeScope, CURATED_SETS, SCOPE_CYCLE } from '../kineticScope.mjs'; // #1772: the START pill is the ceiling
import { dealLanding, chapterScopeDeck, effectiveChapterScope } from '../chapterWalk.mjs'; // #1855: the landing
import { openRound, openJudgement, passCut, spendCut, settle, absorbWarmTap, closeRound } from '../roundTable.mjs'; // #1856: the round (BOOK S3)
import { rankedCutLook } from '../cutRank.mjs'; // #2362 slice B — the ranker binding at the cut (null below the earn-in bar)
import { judgeDeal } from '../../curator/loisCut.mjs'; // #1856: LOIS judges the round's deal
import { reviewLanding, reviewExemption } from '../../curator/fieldReview.mjs'; // #2006 slice 1: the shadow review of a landed poem
import { pickRevisionDecision, FIELD_REVISION_KNOBS } from '../../curator/fieldRevision.mjs'; // #2151: the standing poem's critical pass
import { runReviewLadder } from '../../curator/fieldReviewLadder.mjs'; // #2006 slice 3: the ladder acts on a janky landing
import { sanitizeReviewVoice } from '../../curator/fieldReviewVoice.mjs'; // #2006 slice 2: the voice's extension shape
import { openNarrowing, narrow, poolFor } from '../chapterNarrow.mjs'; // #1857: the funnel (BOOK S4)
import { chapterById, chapterLooks } from '../../data/chapters.js'; // #1855: the Book's registry (S1)
import { sanitizeLight, LIGHT_DEFAULT } from '../../data/light.js';
import { HOUSE_WORLD, sanitizeWorld, worldForChapter } from '../../data/world.js';
import { castForChapter, clampLookCast } from '../../data/castChapter.js'; // Casting C7 (#2602)
import { loopClock } from '../../gl/loopClock.js';
import { isTapeFull } from '../tapeBudget.js';
import { rollPatternLayers } from '../../pattern/patternRoll.js'; // PATTERN is part of the KIN and CURATOR systems
import { rollMathLayers } from '../../fx/mathRoll.mjs'; // #2709: MATH tracks are dealt too (deal freely, 2026-12-09)
import { rollTrailsParams } from '../trailRoll.mjs'; // teamLab TL4.4 (#2745): KINETIC may deal the TRAILS amount (never from off)
import { rollCreatureFamily } from '../../curator/creatureFamilyRoll.mjs'; // #2709: a set creature family may be re-dealt
import { getDirector } from '../../curator/director.js'; // #1145: the room scales the candidate count
import { getPhase, PHASE_REFINE } from '../../curator/phase.js'; // #1144: refine mutates around what landed
import { mutateKey, DEFAULT_SPREAD } from '../../curator/refineMutate.js';
import { swayMagnitude, setSwayMagnitude } from '../../curator/swayView.mjs'; // #1258: publish sway for the presence mark (ephemeral, not store state)
import { loisActivity } from '../../curator/loisActivity.js'; // #1145: the honest feed
import { getTaste } from '../../curator/tasteStore.js'; // #1858: the imported taste, for its chapter memory
import { chapterLeanBiases } from '../../curator/chapterMemory.mjs'; // #1858: the walk's per-chapter lean
import { loisGrudge } from '../../curator/loisGrudge.mjs'; // #1858: LOIS's grudge tally (backstage record)
import { mkRng } from '../../engine/prng.js';
import { colorDeal, nudgeSwatches, anchorValid } from '../../curator/refineColor.js'; // #1365 Q2
import { resolveBirthPress, capStageBirths } from '../../engine/kineticBirths.mjs'; // #2037: KINETIC births — the deal can breed
import { birthPopulation, standingBirthHand } from '../../curator/birthLive.mjs'; // #2037: the standing population + the pre-made hand
import { noteBirth, isBirthTapLive, heldBirthIds } from '../../curator/birthRecord.mjs'; // #2037: a recording take hears every resolved birth
import { creatureTile, skeletonFounder } from '../../engine/creatureAssembler.js'; // #2037: a born child's stage tile, built like the bank's
import { resolveStageDeal } from '../stageKineticDeal.mjs'; // #2544: the stage deal — creatures + construct recipes join the roll
import { makeKDealScorers } from '../../curator/tasteHead.js'; // #2551: the loaded taste's earned-in K-deal ordering heads, if any

/** The dials a press leaves behind as the player's own: a persona's borrowed ones read as they were before it. */
const artistsOwn = (state, from) => (from === state.layoutParams ? settledForUndo(state).layoutParams : from);

/**
 * #1365 Q2 — an artist's edit builds on the live overrides minus refine's carried `weights`: the weights describe the
 * kept palette's colours, and an edit changes a colour, so they no longer do (#1049: derive them instead).
 */
const editableOverrides = (ov) => {
  if (!ov) return {};
  const { weights, ...rest } = ov; // eslint-disable-line no-unused-vars
  return rest;
};

/** A new master seed from a press. The press is the only random part: the seed it lands is stored, so a replay is exact. */
const freshSeed = (seed) => (seed ^ ((Math.random() * 0xffffffff) | 0)) >>> 0;

/** One honest die for #942's naive roll — every result lands in serialized state. */
const die = (n) => (Math.random() * n) | 0;
/** #1944 — the named note for a kit deal that came up short (what the panel shows beside the kit picker). */
function kitNoteText(notes, kits) {
  const name = (id) => kits.find((k) => k.id === id)?.name || id;
  const empties = notes.filter((n) => n.note === 'empty').map((n) => name(n.kit));
  if (empties.length)
    return `${empties.join(', ')}: nothing in the pool matches — dealt without ${empties.length > 1 ? 'them' : 'it'}`;
  return 'kits: nothing to deal — dealt the usual way';
}
/** #1944 — what the kit deal reads, built only when kits are in play (descriptors cost a pass over the library). */
// #2108 — the library cut: with the CONSTRUCTS gate on, every deal draws from the simple shapes (the constructs
// assemble the complex ones); off, exactly the dealable records as before.
const dealRecordsFor = (state) =>
  state.constructLead
    ? reducedRecords(dealableRecords(ASSETS, state.customAssets))
    : dealableRecords(ASSETS, state.customAssets);
const kitContextFor = (state) => () => ({
  artistKits: state.kits || [],
  descriptors: kitDescriptors(dealRecordsFor(state), {
    assets: ASSETS,
    customAssets: state.customAssets,
    assetTags: state.assetTags,
    weightOverrides: state.assetWeightOverrides,
  }),
});
/** #1772 — a look pass under the START pill's ceiling (kineticScope.mjs): its look deck and its pool kind. */
function scopedLook(state) {
  const d = scopeDecks(state.startupMode);
  return lookPass(state, dieRng, {
    looks: d.looks,
    pool: d.pool,
    sets: CURATED_SETS,
    records: dealRecordsFor(state),
    kitContext: kitContextFor(state),
  });
}

/**
 * #1855 — a COLD look pass lands in a chapter first (BOOK S2): the walk deals the landing (novelty-weighted,
 * state/chapterWalk.mjs), then the look pass deals inside the landed chapter's deck ∩ the scope deck, at the
 * nearest scope where the chapter has a deck. Returns the pass result plus the landing record and the
 * session's updated coverage ledger, so the action writes them in the same single undo step as the deal.
 */
function scopedChapterLook(state) {
  const records = dealRecordsFor(state);
  // #1858 — the lean rides in from the imported taste's chapter memory, read
  // fresh at the landing and never stored: no state key carries it, and a
  // taste without the extension (or below the keeps floor) leaves the walk
  // exactly S2's novelty.
  const lean = chapterLeanBiases(getTaste()?.chapters);
  const walk = dealLanding(dieRng, { fromId: state.kineticChapterId, visits: state.kineticChapterVisits, lean });
  const eff = effectiveChapterScope(walk.chapterId, state.startupMode, { records });
  const d = chapterScopeDeck(walk.chapterId, eff.scope, { records });
  const r = lookPass(state, dieRng, {
    looks: d.looks,
    pool: d.poolKind,
    sets: d.sets,
    records: d.records,
    kitContext: kitContextFor(state),
    dealLean: seasonDealLean(walk.chapterId), // teamLab TL7.2 (#2750): never which chapter, only what grows in it
  });
  const visits = {
    ...(state.kineticChapterVisits || {}),
    [walk.chapterId]: ((state.kineticChapterVisits || {})[walk.chapterId] || 0) + 1,
  };
  const landing = {
    chapterId: walk.chapterId,
    name: chapterById(walk.chapterId)?.name ?? walk.chapterId,
    path: walk.path,
    scope: sanitizeScope(state.startupMode),
    dealtScope: eff.scope,
    redealt: eff.redealt,
    seq: (state.kineticLanding?.seq || 0) + 1,
  };
  // #2104 step 2 — the landing deals the chapter's world in the same breath:
  // worldForChapter picks from the chapter's authored stock by a fixed
  // derivation from the chapter alone (never from dieRng), so the chapter
  // deals the same world on every landing and a replay re-derives it.
  const world = worldForChapter(walk.chapterId);
  // Casting C7 (#2602) — Book → Look: the Look's castCount / castRoom (when it carries them) clamp into the chapter's
  // ranges; a locked dial is untouched. The chapter cast is derived from the chapter alone — nothing stored.
  const clamped = clampLookCast(r.layoutParams, castForChapter(walk.chapterId), state.lockedParams);
  return { r: clamped === r.layoutParams ? r : { ...r, layoutParams: clamped }, landing, visits, world };
}

/**
 * #1855 — the voice deck for a warm pass: the standing chapter's voices ∩ the scope deck (at the scope the
 * chapter's deals are made), or the plain scope deck when no chapter stands (a voice pass before any cold
 * flip, or after CHAOS / a launch opener left the book).
 */
function scopedChapterVoices(state) {
  if (!state.kineticChapterId) return scopeDecks(state.startupMode).voices;
  const records = dealRecordsFor(state);
  const eff = effectiveChapterScope(state.kineticChapterId, state.startupMode, { records });
  return chapterScopeDeck(state.kineticChapterId, eff.scope, { records }).voices;
}

/** #1856 — close the standing round on its honest exit (a fresh flip, the CHAOS escape, the launch opener). */
function closeStandingRound(state, via) {
  const round = state.kineticRound;
  return round && round.phase !== 'closed' ? closeRound(round, via) : round;
}

/**
 * #1856 — the round at the voice-pass commit (BOOK S3): the deal is complete (look + voice, chapter-scoped),
 * so the table sits inside this one store update — open, LOIS's slot, his spend or his pass, and (D4, Matt
 * 2026-10-31) the automatic settle the moment the hand stands. Returns { kineticRound, layoutParams?,
 * enabledAssets?, cut } — the extra fields only when his kill redealt the hand, so the stage shows the
 * hand the record claims.
 *
 * D2 (Matt 2026-10-31) lives here, in the executor: kill only — the redeal is the sweep's own lookPass over
 * the chapter deck minus the killed look, at the scope the deal was made (walking S2's scope cycle wider
 * only when that smaller pool is empty there, and recording the scope actually used). The judge reads the
 * dealt look's own params against the deck's params (loisCut's battery form); when the standing composition
 * is not a deck member — an armed MODE or a locked composition held a foreign look — it reads the completed
 * deal's landed params against the same pile. Honesty guard: a cut whose executor cannot produce a
 * different hand (an empty smaller pool, a redeal held to the killed look) is not spent — the slot closes
 * as a pass rather than log a kill that changed nothing. A voice pass landing while an unclosed round
 * already stands is a warm tap on that round: absorbed, the record untouched.
 */
function runRound(state, r) {
  const standing = state.kineticRound;
  if (standing && standing.phase !== 'closed') return { kineticRound: absorbWarmTap(standing), cut: false };
  const landing = state.kineticLanding;
  if (!landing?.chapterId) return { kineticRound: standing ?? null, cut: false };
  const records = dealRecordsFor(state);
  const deck = chapterScopeDeck(landing.chapterId, landing.dealtScope, { records });
  const lookId = state.layoutParams?.composition ?? null;
  const dealtLook = deck.looks.find((l) => l.id === lookId) || null;
  const deal = {
    chapterId: landing.chapterId,
    lookId,
    voiceId: r.voiceId,
    dealtScope: landing.dealtScope,
    redealt: landing.redealt,
    pool: deck.looks.map((l) => l.id),
  };
  let round = openJudgement(openRound({ seq: landing.seq, chapterId: landing.chapterId, deal }));
  const verdict = judgeDeal(
    dealtLook ? dealtLook.params : r.layoutParams,
    deck.looks.map((l) => l.params),
  );
  if (verdict.cut) {
    let scope = landing.dealtScope;
    let scopeDeck = deck;
    let pool = deck.looks.filter((l) => l.id !== lookId);
    for (let i = SCOPE_CYCLE.indexOf(scope) + 1; pool.length === 0 && i < SCOPE_CYCLE.length; i++) {
      scope = SCOPE_CYCLE[i];
      scopeDeck = chapterScopeDeck(landing.chapterId, scope, { records });
      pool = scopeDeck.looks.filter((l) => l.id !== lookId);
    }
    // #2362 slice B — the ranker binding at the cut (shape 1, Matt's ruling 2026-12-11):
    // with LOIS's adjust head earned in, the cut enumerates its candidate re-deals and
    // deals the one carrying the head's top-ranked move (state/cutRank.mjs). Below the
    // earn-in bar rankedCutLook returns null before generating anything — no extra die
    // is drawn and the pick below is today's single draw, byte for byte.
    const ranked = pool.length
      ? rankedCutLook(getTaste(), { state, dealtParams: r.layoutParams, pool, deck: scopeDeck })
      : null;
    const redeal = pool.length
      ? lookPass({ ...state, layoutParams: r.layoutParams }, dieRng, {
          looks: ranked ? [ranked.look] : pool,
          pool: scopeDeck.poolKind,
          sets: scopeDeck.sets,
          records: scopeDeck.records,
          dealLean: seasonDealLean(landing.chapterId), // teamLab TL7.2 (#2750)
        })
      : null;
    if (redeal && redeal.lookId && redeal.lookId !== lookId) {
      const after = {
        chapterId: landing.chapterId,
        lookId: redeal.lookId,
        voiceId: r.voiceId,
        dealtScope: scope,
        redealt: true,
        pool: pool.map((l) => l.id),
      };
      round = settle(
        spendCut(round, {
          verdict: {
            reason: verdict.reason,
            gate: verdict.gate.key,
            value: verdict.gate.value,
            limit: verdict.gate.limit,
          },
          deal: after,
        }),
      );
      // #2362 slice 1 — the cut's re-deal moves the layout parameters key by key: each scalar that
      // actually changed is LOIS's adjustment, noted with the dealt hand's value → the re-dealt value.
      for (const k of new Set([...Object.keys(r.layoutParams ?? {}), ...Object.keys(redeal.layoutParams)])) {
        notePersonaAction({
          persona: 'lois',
          parameter: k,
          before: r.layoutParams?.[k] ?? null,
          after: redeal.layoutParams[k] ?? null,
        });
      }
      return {
        kineticRound: round,
        layoutParams: redeal.layoutParams,
        enabledAssets: Object.keys(redeal.enabledAssets).length ? redeal.enabledAssets : null,
        cut: !!round.cut,
      };
    }
    // the executor could not produce a different hand: the cut is not spent (see the honesty guard above)
  }
  return { kineticRound: settle(passCut(round)), cut: false };
}

/** The same honest die as a [0,1) stream, for the pure dealers (#1767) — replay comes from the stored result (#710). */
const dieRng = () => die(0x40000000) / 0x40000000;

/**
 * #2003 / #2010 — the ray-gun record's one write (cyclePoemRaygun and
 * setPoemRaygun both land through here). `mode` is a RAYGUN_MODES name
 * to arm, or null to clear. Returns the store patch, or {} when nothing
 * would change (no poem standing, a plate, an unknown mode, the mode
 * already armed, clearing a plain form).
 */
function raygunWrite(state, mode) {
  const form = state.layoutParams?.fieldForm;
  if (!form) return {};
  if (form.plate) return {}; // #2005 — a plate is never treated (nor touched by the gun at all)
  if (mode === null) {
    if (!form.raygun) return {};
    const next = { ...form };
    delete next.raygun;
    return {
      ...pushToUndo(state, true),
      layoutParams: { ...state.layoutParams, fieldForm: next },
    };
  }
  if (!RAYGUN_MODES.includes(mode)) return {};
  if (form.raygun && form.raygun.mode === mode) return {};
  const tap = state.raygunTap | 0;
  const rng = rngForIndex(state.seed, CH.curate, POEM_RAYGUN_BASE + tap, state.seedOffsets);
  const seed = Math.floor(rng() * 0x100000000) >>> 0;
  // #2010 P1 — every arm from here on names the wear axis (torn / xerox letters at draw time); a record armed
  // before P1 carries no `wear` and keeps drawing geometry-only, so its takes replay exactly.
  // #2010 P3 — and the distortion axis (glyphs that lean, drip and tear in their own quads).
  // #2010 P4 — the poem's armed meeting with the dish's culture is the performer's standing choice about THIS poem:
  // it rides across a mode change (carson → shot keeps the coastline) and leaves with the treatment (disarm drops it).
  const next = {
    ...form,
    raygun: { mode, seed, wear: 1, distort: 1, ...(form.raygun?.life ? { life: form.raygun.life } : {}) },
  };
  // #2006 slice 3 — arming the gun supersedes the review loop's
  // repair: the performer's touch takes the poem over, and the two
  // records never compose (the form door refuses review + raygun
  // whole). The banked fieldReview record keeps what the loop did;
  // the form's transform record leaves with the gesture. Cycling
  // back to plain does not restore it — the repair belonged to the
  // landing the performer has since taken over.
  delete next.review;
  return {
    ...pushToUndo(state, true),
    layoutParams: { ...state.layoutParams, fieldForm: next },
    raygunTap: tap + 1,
  };
}

/** #2386 — a keep names the standing poem: the form a kept look carries is this very object, and the artist's keep wins. */
const poemKept = (state) =>
  !!state.layoutParams?.fieldForm &&
  [...(state.keeps || []), ...(state.favorites || [])].some(
    (k) => k?.config?.layout?.fieldForm === state.layoutParams.fieldForm,
  );

/** #2386 P6 — the layout axes a doctrine call names (none unless the per-machine switch is on; the artist's hold/keep win). */
const doctrineLayoutAxes = (state, id, seed, kept) =>
  layoutAxes(id, seed, {
    on: doctrineLayoutOn(),
    held: poemHeld(state),
    kept,
    stance: layoutStanceNow(id),
    standing: state.layoutParams?.fieldForm?.raygun ?? null,
  });

/** #1918 — HOLD: the standing poem is locked against re-deals (lockedParams.fieldForm, and a poem stands). */
const poemHeld = (state) => !!state.lockedParams?.fieldForm && !!state.layoutParams?.fieldForm;

/**
 * #1932 — the genre gate's read: the family (a data/styleLooks group id) of a
 * composition id, or null when the look carries no style family (the core
 * presets group outside the style families, and an unknown id has none).
 * The Director hears this family at pick time; only TYPE_NATIVE_FAMILIES
 * rooms (curator/fieldDirector.js) may hold a poem.
 */
const lookFamilyOf = (compositionId) => {
  const preset = COMPOSITION_PRESETS.find((p) => p.id === compositionId);
  return preset && typeof preset.group === 'string' ? preset.group : null;
};

/** The dish aspect a form is placed for (FIELD S3's own read). */
const fieldAspect = (state) =>
  Number.isFinite(state.canvasW / state.canvasH) ? { aspect: state.canvasW / state.canvasH } : {};

/**
 * #1918 — the poem's write site for every deal outside the CURATOR press (KINETIC passes, the
 * identity chip). Returns { layoutParams, poemDeal, fieldGateRefusal } to spread into the same
 * commit as the rest of the press, so the form, its HOLD flag and the deal counter can never disagree.
 *  - HOLD passes the deal by: the standing form is carried onto `layoutParams` untouched (Resolume's
 *    Ignore Column Trigger — the value is locked, not the generator), and the counter does not move.
 *  - Otherwise the Director deals a poet without ticking the room (dealPoet), off the seeded varying
 *    stream at poemDeal; the form is placed off its sibling stream. Silence clears the standing form.
 * `avoidPieceId` (the dislike path) asks for a different piece than the one standing.
 */
/**
 * #2006 — the shadow review, fail-closed. The review measures and banks;
 * it never acts, so it must never be able to break the deal it rides on:
 * ANY failure inside it (a poisoned asset pool, a builder edge) banks
 * null — no record — and the landing proceeds exactly as it would have
 * without the review. The wrap lives here, at the call sites, because
 * the risky work (reviewLanding → buildPlacements) runs while the deal
 * commit is being constructed, before any downstream guard can run.
 */
function bankReview(state, landingParams, opts) {
  try {
    return reviewLanding(state, landingParams, opts);
  } catch {
    return null;
  }
}

/**
 * #2006 slice 3 — the ladder, fail-closed on the same discipline: the
 * loop may act on a janky landing, but a failure inside the acting
 * (a trial build that throws, a re-deal path that faults) must never
 * break or half-apply the deal it rides on. ANY failure returns null
 * and the commit proceeds with the slice-1/2 record and the landing
 * exactly as dealt — unacted, unadjusted.
 */
function bankLadder(state, landingParams, record, opts) {
  try {
    return runReviewLadder(state, landingParams, record, opts);
  } catch {
    return null;
  }
}

/**
 * #2362 slice 1 — the ladder's acts, noted to the take's attributed action record as LOIS's
 * adjustments: each review-transform step diffed field by field against the transform standing
 * before it (a fresh landing stands at the identity transform), a re-deal as the standing piece
 * changing, a cut as the standing piece removed. Records only — the note never feeds the act.
 */
const REVIEW_TRANSFORM_KEYS = ['scale', 'dx', 'dy', 'quietZone'];
function noteLadderActions(form, acted) {
  const adjustment = acted?.record?.adjustment;
  if (!adjustment) return;
  const standingOf = (t) => ({
    scale: t?.scale ?? 1,
    dx: t?.dx ?? 0,
    dy: t?.dy ?? 0,
    quietZone: t?.quietZone === true,
  });
  let prev = standingOf(form?.review);
  for (const step of adjustment.steps ?? []) {
    if (!step?.review) {
      prev = standingOf(null); // across a re-deal or the cut, no transform stands
      continue;
    }
    const cur = standingOf(step.review);
    for (const k of REVIEW_TRANSFORM_KEYS) {
      if (cur[k] !== prev[k]) {
        notePersonaAction({ persona: 'lois', parameter: `review.${k}`, before: prev[k], after: cur[k] });
      }
    }
    prev = cur;
  }
  if (acted.redealt) {
    notePersonaAction({
      persona: 'lois',
      parameter: 'fieldForm.piece',
      before: form?.pieceId ?? null,
      after: acted.form?.pieceId ?? null,
    });
  }
  if (acted.cut) {
    notePersonaAction({
      persona: 'lois',
      parameter: 'fieldForm.piece',
      before: form?.pieceId ?? null,
      after: null,
    });
  }
}

/**
 * #2010 P5 — the Director's call: a standing DOCTRINE (state.poemDoctrine: 'carson' | 'ashworth' | null) arms the
 * ray gun on a fresh landing at deal time. Returns the armed form, or null when the doctrine stands down: none
 * standing, a plate (never treated), or the treated landing fails the SAME shadow review the plain landing faces
 * (LOIS's veto, read on the plain landing since treated forms are exempt — a doctrine never takes a janky landing; the plain form lands and the review ladder runs on it
 * unchanged). The draw (mode + seed) comes off its own stream (POEM_DOCTRINE_BASE + the deal index), so a doctrine
 * handed stage replays with the deal and never advances the performer's ray-gun tap counter. Fail-closed: any
 * failure returns null — the plain landing proceeds.
 */
function doctrineArm(state, lp, form, streamIndex, reviewOpts) {
  const id = state.poemDoctrine;
  if (!form || form.plate || !isDoctrine(id)) return null;
  try {
    const rng = rngForIndex(state.seed, CH.curate, streamIndex, state.seedOffsets);
    const mode = doctrineMode(id, rng(), null);
    if (!mode) return null;
    const seed = Math.floor(rng() * 0x100000000) >>> 0;
    // #2385 P5 — HYBRID's call names its move (bitmap / planes / spectrum, or the float) off the record's own seed; the
    // wear and distortion axes are the hot and process-first poles' material and HYBRID is the clean digital pole.
    const armed = {
      ...form,
      raygun:
        id === 'greiman'
          ? { mode, seed, doctrine: id, ...hybridAxes(seed), ...doctrineLayoutAxes(state, id, seed, false) }
          : { mode, seed, wear: 1, distort: 1, doctrine: id, ...doctrineLayoutAxes(state, id, seed, false) },
    };
    delete armed.review;
    // A raygun-treated form is exempt from the review (Matt, 2026-11-06), so the veto reads the PLAIN landing: a
    // landing the review would call janky is not handed to a doctrine — it lands plain and the ladder repairs it.
    const verdict = reviewLanding(state, { ...lp, fieldForm: form }, reviewOpts);
    return verdict?.verdict === 'janky' ? null : armed;
  } catch {
    return null;
  }
}

function landPoem(
  state,
  layoutParams,
  { avoidPieceId = null, review = true, buildSeed = null, buildEnabledAssets = null, decision = null } = {},
) {
  const lp = { ...layoutParams };
  const n = state.poemDeal | 0;
  if (poemHeld(state)) {
    lp.fieldForm = state.layoutParams.fieldForm;
    // HOLD passes the gate record by too: no deal happened, so no new verdict.
    // #2006: the review record passes by on the same terms — no landing, no review.
    return {
      layoutParams: lp,
      poemDeal: n,
      fieldGateRefusal: state.fieldGateRefusal ?? null,
      fieldReview: state.fieldReview ?? null,
    };
  }
  // #2151 — variety is the store's tempo flag (the pressure law's hot
  // mode, written by the revision driver off the honest feed): while it
  // stands, the Director's pick ranges across the register line.
  const variety = state.fieldVariety === true;
  // #2151 — a caller may name the deal outright (the revision answer:
  // the poem system's own re-deal toward the other pole). The named
  // deal goes through every seam below exactly as a Director deal does —
  // the gate, the doctrine arm, the review, the ladder, the counter.
  const poet =
    decision ??
    getDirector().dealPoet({
      fieldRng: rngForIndex(state.seed, CH.curate, POEM_PICK_BASE + n, state.seedOffsets),
      avoidPieceId,
      // #1932 — the poem will stand with THESE params: their look's family is the gate's read.
      lookFamily: lookFamilyOf(layoutParams.composition ?? state.layoutParams.composition),
      variety,
    });
  // #1905 (S4) — the deal reports its stillborn-gate verdict: a refused deal
  // lands as silence AND banks the refusal on the commit (fieldGateRefusal),
  // so the gate's decision is in the record, never a silent clear.
  const { form, gate } = fieldDealReport(
    poet,
    rngForIndex(state.seed, CH.curate, POEM_PLACE_BASE + n, state.seedOffsets),
    fieldAspect(state),
  );
  if (form) lp.fieldForm = form;
  else delete lp.fieldForm;
  // #2010 P5 — a standing doctrine arms the fresh landing (review-vetoed; see doctrineArm). A re-deal (review:false)
  // is still a deal the Director made, so the doctrine arms it too — the veto is the doctrine's own, not the ladder's.
  if (form) {
    const armed = doctrineArm(state, lp, form, POEM_DOCTRINE_BASE + n, {
      seed: buildSeed ?? state.seed,
      enabledAssets: buildEnabledAssets ?? state.enabledAssets,
      stream: `poem:${n}`,
    });
    if (armed) lp.fieldForm = armed;
  }
  // #2006 slice 1 — the shadow review banks on the same commit: the landed
  // form, measured on its built item list, judged by the rules table alone.
  // A refusal or plain silence banks nothing (no landing happened). The
  // re-deal path passes review:false (Matt's ruling: re-deals are never
  // reviewed) and its caller clears the standing record itself. Callers
  // whose commit changes the seed or the pool in the same breath as the
  // deal (the KINETIC roll) pass the commit's own values as buildSeed /
  // buildEnabledAssets, so the review measures the build that lands.
  let fieldReview =
    form && review
      ? bankReview(state, lp, {
          seed: buildSeed ?? state.seed,
          enabledAssets: buildEnabledAssets ?? state.enabledAssets,
          stream: `poem:${n}`,
        })
      : null;
  let poemDealNext = n + 1;
  // #2006 slice 3 — the ladder acts on a JANKY fresh landing, inside this
  // same commit: the record gains its adjustment, the form gains the
  // repair (a review transform, a re-dealt form, or silence on a cut),
  // and a re-deal consumes the NEXT poem stream index, so the commit's
  // counter advances past it — the deal counter is part of the take log
  // (§3.8), and the re-deal is a real deal on a real stream. The
  // ladder's re-deal draws at index n+1 avoiding the replaced piece,
  // through the same dealPoet/fieldDealReport path as the landing
  // itself. HOLD and review:false never reach here (returned above /
  // no record), and a ladder failure leaves the landing unacted.
  if (form && review && fieldReview?.verdict === 'janky') {
    const acted = bankLadder(state, lp, fieldReview, {
      seed: buildSeed ?? state.seed,
      enabledAssets: buildEnabledAssets ?? state.enabledAssets,
      redeal: () => {
        const poet2 = getDirector().dealPoet({
          fieldRng: rngForIndex(state.seed, CH.curate, POEM_PICK_BASE + n + 1, state.seedOffsets),
          avoidPieceId: form.pieceId,
          lookFamily: lookFamilyOf(layoutParams.composition ?? state.layoutParams.composition),
          variety,
        });
        if (!poet2) return null;
        const rep2 = fieldDealReport(
          poet2,
          rngForIndex(state.seed, CH.curate, POEM_PLACE_BASE + n + 1, state.seedOffsets),
          fieldAspect(state),
        );
        return rep2.form ? { form: rep2.form, stream: `poem:${n + 1}` } : null;
      },
    });
    if (acted) {
      fieldReview = acted.record;
      noteLadderActions(form, acted); // #2362 slice 1 — LOIS's ladder acts, into the take's action record
      // A landed re-deal advances the counter WHATEVER the outcome —
      // even a cut one: the deal happened, and its stream is named in
      // the record; leaving the counter behind would let the next deal
      // draw the same stream and name it again.
      if (acted.redealt) poemDealNext = n + 2;
      if (acted.cut) delete lp.fieldForm;
      else if (acted.form) {
        lp.fieldForm = acted.review ? { ...acted.form, review: acted.review } : acted.form;
      } else if (acted.review) lp.fieldForm = { ...form, review: acted.review };
    }
  }
  return {
    layoutParams: lp,
    poemDeal: poemDealNext,
    fieldGateRefusal: gate ? { reason: gate.reason, poetId: poet.poetId, pieceId: poet.pieceId } : null,
    fieldReview,
  };
}

/**
 * #2037 — the birth site of every KINETIC press, landPoem's sibling: called with the standing state
 * and the press commit's own enabled map, it returns { kineticBirthPress } to spread into the same
 * commit — plus, when a child is born, { stageBirths, enabledAssets } carrying the child onto the
 * commit's stage (its tile enabled over whatever pool the press dealt, so a re-deal never sweeps a
 * newborn off). The press counter advances on EVERY press of the button, eligible or not — it is
 * the birth stream's place in the recorded conversation, session-only like poemDeal.
 *
 * The resolution itself is the pure core's (engine/kineticBirths.mjs): the population is read from
 * the standing state as the press begins, the die is a function of the standing seed and this
 * press's number, and the child comes from the pre-made hand when it stands fresh, else from a
 * spot breed under the same cultivate gate. Fail-closed on the review's discipline: any failure
 * inside the birth leaves the press exactly as it would have been without one.
 */
function landBirth(state, commitEnabledAssets) {
  const press = (state.kineticBirthPress | 0) + 1;
  const base = { kineticBirthPress: press };
  try {
    const pop = birthPopulation(state);
    const res = resolveBirthPress({ pop, press, hand: standingBirthHand() });
    if (!res.rolled) return base;
    noteBirth({ press, via: res.via, outcome: res.outcome, record: res.record || null });
    if (res.outcome !== 'born' || !res.record) return base;
    const record = res.record;
    const bodyAsset = pop.assetsById.get(record.body) || null;
    const kin = [...(state.creatureRecords || []), ...(state.stageBirths || []).map((b) => b.record).filter(Boolean)];
    const tile = creatureTile(record, bodyAsset, skeletonFounder(record, kin));
    if (!tile) return base; // the gate read the child drawable on this same body — a tile that still cannot build is a no-birth
    const enabledAssets = { ...(commitEnabledAssets || state.enabledAssets || {}), [tile.id]: true };
    return {
      ...base,
      // #2615 — capped: the oldest unenabled births leave (never while a take records)
      stageBirths: capStageBirths([...(state.stageBirths || []), { record, tile }], enabledAssets, {
        recording: isBirthTapLive(),
        held: heldBirthIds(),
      }),
      enabledAssets,
    };
  } catch {
    return base;
  }
}

/**
 * #2544 — the deal site of the pool-dealing KINETIC presses (the LOOK pass, the CHAOS roll), landBirth's
 * sibling: called with the standing state and the press commit's own enabled map, it returns
 * { stageDealPress } to spread into the same commit — plus, when the deal landed, the dealt creatures as
 * stage births, the banked construct records and the enabled map carrying their tiles over the pool the
 * press dealt (Matt's landing ruling, 2026-11-26: the hand joins the roll). ALWAYS IN THE MIX (his
 * second ruling, same day): there is no gate — every pool-dealing press deals, and the CONSTRUCTS chip
 * keeps its own pool-leading behaviour, untouched. The counter advances on every such press, landed or
 * not — it is the deal stream's place in the recorded conversation, session-only like the birth counter.
 * The pure core (state/stageKineticDeal.mjs) reads the standing stage as the press begins; each dealt
 * creature is noted to the standing take through birthRecord's tap (via 'deal'), so a kept take banks it
 * with the take's other births. Fail-closed on the birth site's discipline: any failure inside the deal
 * leaves the press exactly as it would have been without one.
 */
function landStageDeal(state, commitEnabledAssets) {
  const press = (state.stageDealPress | 0) + 1;
  const base = { stageDealPress: press };
  try {
    // #2551: the taste's earned-in K-deal heads order the strata as they land (null when no head
    // has earned in — the deal then runs unordered, exactly as before). Built per press from the
    // loaded taste, the useDiceRoll pattern; the deal's fail-closed try wraps this too.
    const r = resolveStageDeal(state, press, commitEnabledAssets, { orderScorers: makeKDealScorers(getTaste()) });
    if (!r) return base;
    for (const rec of r.creatures) noteBirth({ press, via: 'deal', outcome: 'born', record: rec });
    // #2613 — a dealt beast is noted to the take too (no creature record: banking a kept take skips it)
    for (const b of r.beasts || []) noteBirth({ press, via: 'deal', outcome: 'born', record: { kind: 'beast', ...b } });
    const { creatures: _creatures, constructs: _constructs, beasts: _beasts, ...fields } = r; // eslint-disable-line no-unused-vars
    return { ...base, ...fields };
  } catch {
    return base;
  }
}

/**
 * #1857 — the narrowing a round's settle opens: the funnel standing at notch 0 (the chapter pool),
 * anchored on the look the round settled with. Null when the settled look is not a chapter member —
 * the dealt look always is (it was dealt from the chapter deck), so null is the honest impossible,
 * never a funnel anchored on air.
 */
function notchForRound(round) {
  if (!round || !round.settled || round.phase !== 'settled') return null;
  return openNarrowing(round.chapterId, round.deal?.lookId);
}

/**
 * #1857 — the settled board's funnel for one CURATOR press (D3, Matt 2026-10-31): the standing
 * narrowing advanced one notch (the machine refuses at the floor and returns the same state — the
 * press then rolls inside the floor pool), and the look records the press's candidates may be based
 * on: poolFor intersected with the chapter deck at the scope the round's deal was made, the same
 * deck runRound dealt from — S2's scope honesty composes, it is not re-derived. A stored narrowing
 * that does not match the standing round (chapter or anchor moved) is re-opened from the round
 * rather than trusted. Null when no settled board stands — the press is then today's whole-book
 * roll, unchanged — or when the anchor is not a chapter member (see notchForRound).
 */
function settledFunnel(state) {
  const round = state.kineticRound;
  if (!round || !round.settled || round.phase !== 'settled') return null;
  const standing = state.kineticNotch;
  const base =
    standing && standing.chapterId === round.chapterId && standing.anchorLookId === round.deal?.lookId
      ? standing
      : openNarrowing(round.chapterId, round.deal?.lookId);
  if (!base) return null;
  const records = dealRecordsFor(state);
  const deck = chapterScopeDeck(round.chapterId, round.deal.dealtScope, { records });
  const advanced = narrow(base);
  const ids = poolFor(
    advanced,
    deck.looks.map((l) => l.id),
  );
  if (!ids.length) return null;
  const idSet = new Set(ids);
  return { notch: advanced, looks: chapterLooks(round.chapterId).filter((l) => idSet.has(l.id)) };
}

/** Pick a random id from `ids`, preferring one that differs from `current`. */
function pickOtherId(ids, current) {
  if (!ids.length) return current;
  if (ids.length === 1) return ids[0];
  let next = current;
  for (let i = 0; i < 8 && next === current; i++) next = ids[die(ids.length)];
  return next;
}

/** Pick a random composition preset, preferring a different composition id. */
function pickOtherPreset(presets, currentComposition) {
  const ids = presets.map((p) => p.id);
  const id = pickOtherId(ids, currentComposition);
  return presets.find((p) => p.id === id) || presets[0];
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = die(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(arr) {
  return arr[die(arr.length)];
}

/**
 * Open a MIX toward `merged` layout params (#284 morph-don't-cut). Live state
 * stays untouched until commitVoiceMix lands it in one undo step. Shared by
 * applyPreset and loadStubMode (#517).
 */
/** An undo or redo outranks a persona's Look still fading in: left running, it would land on what was just restored. */
const dropPersonaMix = (state) => (state.voiceMix?.skipUndo ? { voiceMix: null } : {});

function openParamsMix(state, merged, { name, skipUndo = false }) {
  // Layout chips are single-axis: they morph layout params only. The current
  // palette and asset pool ride along untouched (`to.paletteId === null` makes
  // commitVoiceMix leave color state alone), so a layout chip can never swap
  // shapes or colors mid-blend. Color and shape chips are their own axes.
  const paletteSrc = resolvePalette(state.paletteId, state.paletteOverrides, state.userPalettes);
  const enabled = state.enabledAssets || {};
  const ids = Object.keys(enabled);
  const allOn = ids.length > 0 && ids.every((id) => !!enabled[id]);
  const to = {
    ...resolveVoiceState({
      params: merged,
      palette: paletteSrc,
      assets: allOn ? 'all' : { ...enabled },
      blendSeconds: 2,
    }),
    paletteId: null,
  };
  return {
    voiceMix: {
      from: captureLiveVoiceState(state),
      to,
      t: 0,
      durationMs: Math.max(200, (to.blendSeconds || 2) * 1000),
      auto: true,
      // #806: MIX dissolve is a must-loop performer — stamp in loop ms
      // (useVoiceMixDriver reads loopClock.ms), never wall clock.
      startedAt: loopClock.ms,
      // #1935: the bounded-crawl ceiling's stamp — presented wall ms
      // (loopClock.presentedMs), the sibling of startedAt.
      presentedAt: loopClock.presentedMs,
      targetVoiceId: null,
      targetName: name,
      ...(skipUndo ? { skipUndo: true } : {}),
    },
  };
}

// #1590: a shelf undo/redo restores the shelf's three storage keys
// alongside the state (davisSlice owns the keys; its persist helpers
// are slice-local, so the restore writes them here, same JSON shape).
function persistShelfRestore(shelfBack) {
  try {
    localStorage.setItem(KEEPS_KEY, JSON.stringify(shelfBack.keeps || []));
    localStorage.setItem(STAGE_KEY, JSON.stringify(shelfBack.keepStage || []));
    localStorage.setItem(SHELF_HISTORY_KEY, JSON.stringify(shelfBack.shelfHistory || []));
    // #1591 — the disk index follows the shelf restore, so an undo
    // that returns a record to the disk tier reads consistently
    // after a reload too.
    if (shelfBack.shelfDiskStubs !== undefined) {
      localStorage.setItem(
        DISK_KEY,
        JSON.stringify({
          v: 1,
          root: shelfBack.shelfDiskRoot ?? null,
          stubs: shelfBack.shelfDiskStubs,
        }),
      );
    }
  } catch {
    /* storage full/blocked — state still restores */
  }
}

export const createLayoutSlice = (set) => ({
  seed: 0xa17e9b21,
  /**
   * Sub-seed stream offsets (#305): { spatial, color, asset, noise }, each a
   * uint32 delta mixed into its stream's channel hash. A performer re-rolls
   * one stream while the master seed's other channels stay locked. Zero is
   * the identity — saved and restored exactly like the seed itself.
   */
  seedOffsets: defaultSeedOffsets(),
  /** CURATE press counter (#518) — session-only, never serialized. */
  curatePress: 0,
  /** #1772 — the deck voice the last KINETIC voice pass dealt (so the next deals a different one). Session-only. */
  kineticVoiceId: null,
  /** #1855 — the chapter the last cold KINETIC flip landed in (BOOK S2). Session-only, never serialized. */
  kineticChapterId: null,
  /**
   * #1855 — the session coverage ledger: chapter id → landings this session. The walk's novelty term reads
   * it (state/chapterWalk.mjs); backstage-inspectable like every honest record. Session-only, never serialized.
   */
  kineticChapterVisits: {},
  /**
   * #1855 — the last landing, backstage and honest: { chapterId, name, path, scope, dealtScope, redealt, seq }.
   * `scope` is the performer's START state; `dealtScope` is where the deal was actually made — `redealt`
   * says they differ (the chapter had no deck at the performer's scope). Session-only, never serialized.
   */
  kineticLanding: null,
  /**
   * #1856 — the standing round (BOOK S3): the roundTable record { seq, chapterId, phase, deal, cut, settled,
   * log } — opened at the voice-pass commit and settled in the same update (D4); closed by the next fresh
   * flip, CHAOS roll or launch opener. S4's CURATOR pass reads this settled board. Session-only, never serialized.
   */
  kineticRound: null,
  /**
   * #1857 — the standing narrowing (BOOK S4): the chapterNarrow state of the settled board — opened
   * fresh at notch 0 when a round settles, advanced one notch per settled CURATOR press (D3, Matt
   * 2026-10-31), and cleared when the board ends: a fresh flip, a CHAOS roll or the launch opener
   * (widening is implicit in the exits — there is no widen gesture). S5 reads this record; its
   * shape is chapterNarrow's, not this file's. Session-only, never serialized.
   */
  kineticNotch: null,
  /**
   * #1772 — the last KINETIC curator pass, backstage and honest: { curator, index, moves: [{ key, from, to }] }.
   * `moves: []` means the curator passed (kept the piece as it stood). Session-only, never serialized.
   */
  kineticNudge: null,
  // #592 — did the last CURATE press fall back to an unconditioned roll?
  curateChainFallback: false,
  /**
   * #1905 (FIELD S4) — the stillborn gate's last word: null, or
   * { reason: 'charset'|'fit'|'overlap', poetId, pieceId } when the last
   * poem deal was refused because the form would have spawned unreadable.
   * Written by every deal commit (landPoem / the CURATOR press) in the same
   * commit as the deal itself; a deal that spawns or is plain silence
   * clears it. Session-only, never serialized — the gate's decision is a
   * record, never a silent clear.
   */
  fieldGateRefusal: null,
  /**
   * #2006 (slice 1, the shadow review) — the review loop's last word on the
   * last FRESH poem landing: null, or the verdict record fieldReview banks
   * ({ verdict, gate, exempt, measures, gates, backend, rung, seed, stream }).
   * Written by every fresh-landing commit (landPoem / the CURATOR press) in
   * the same commit as the deal itself, in fieldGateRefusal's discipline:
   * session-only, never serialized, never undo-managed. A refusal or plain
   * silence clears it (no landing, no review — spec §3.9); HOLD carries it
   * by with the standing form; a re-deal NEVER writes it (re-deals are the
   * performer's own correction move, unreviewed by Matt's ruling — a
   * re-deal that moves the form clears the record instead). Slice 1 only
   * measured, judged and banked; slice 2's voice (curator/
   * fieldReviewVoiceLive) reads the record and may extend it with a
   * `voice` provenance block via amendFieldReviewVoice — the record's
   * own fields are never rewritten by the voice.
   */
  fieldReview: null,
  /**
   * #2151 — the standing poem's critical pass, last word: null, or the
   * revision record the pass banks ({ status: 'pending' | 'answered' |
   * 'silenced', formKey, poetId, pieceId, register, read, doctrine,
   * deal, knobs, outcome?, answerPoetId?, answerPieceId? }). A request
   * fires only in the watching tempo (the pressure law), names the
   * standing form by its materialization key, and is answered by the
   * poem system alone — a re-deal toward the other pole through
   * landPoem. A user change silences a pending request (the record
   * keeps the outcome: the tempo that took the wheel, a moved form, an
   * exemption, a hold). One bite per form: a record whose formKey still
   * names the standing form is never judged again. Session-only, never
   * serialized, never undo-managed — in fieldReview's discipline.
   */
  fieldRevision: null,
  /**
   * #2151 — the pressure law's hot flag: true while the user's tempo is
   * HOT (smashing KINETIC), written by the revision driver off the
   * honest feed and read by landPoem — while it stands, poem deals
   * range across the register line for variety and no revision request
   * fires. Session-only, never serialized.
   */
  fieldVariety: false,
  /**
   * #2675 — TYPE OFF: the performer's display mute for stage type. True
   * while the poem row's TYPE OFF chip is engaged: the live resolver
   * stamps it on the frame input (only while it stands) and
   * buildPlacements produces no field items, so no poem text renders —
   * in any mode — while the poem system underneath runs exactly as
   * before (deals, HOLD, KEEP, WHISPER, the review loop: none of them
   * read this flag, and the standing form is never touched by it).
   * Session-only, never serialized, never undo-managed — in
   * fieldVariety's discipline. It is a display state, not a document
   * edit: it rides no take, preset or poem record (the take format
   * carries no display-mute precedent for type).
   */
  typeMuted: false,
  paletteId: 'praystation',
  /** null | { swatches?: string[], bg?: string, ink?: string } — never mutates catalog */
  paletteOverrides: null,
  /** Swatch slots the operator pinned; harmony/shuffle leave these alone (#56). */
  paletteLocks: {},
  /**
   * #1365 — has the ARTIST picked or edited the palette (strip/wing chip, swatch, bg/ink, harmony, reset)? Set only on
   * the artist's dispatch path, never by CURATOR or a voice. While true, a CURATOR press leaves the palette alone even
   * in explore. Cleared when a KINETIC roll or a project load replaces the palette. Session state: not saved, not undone.
   */
  paletteChosen: false,
  /**
   * #1365 Q2 — the palette refine varies colour around: { paletteId, overrides, keepCount, lastOverrides } or null.
   * Session state: not saved. Re-anchored whenever something other than refine changed the palette, or a keep landed.
   */
  refinePaletteAnchor: null,
  // Fresh launches start with TRAVEL: flow on by default (Matt, 2026-12-31).
  // DEFAULT_LAYOUT_PARAMS.transport stays 'still' so saved pre-#1574 docs & epoch-1 recipes keep opening 'still'.
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, transport: 'flow' },
  lockedParams: {},
  /**
   * #1918 — FIELD poem deals made outside the CURATOR press (KINETIC passes, the identity chip): the
   * index of the seeded stream the next one draws from. The dealt form itself is document data
   * (layoutParams.fieldForm), so replay never re-derives a poem from this. Session-only.
   */
  poemDeal: 0,
  /**
   * #2003 — RAY GUN taps made this session: the index of the dedicated
   * ray-gun stream (poemRow.POEM_RAYGUN_BASE) the next treatment draws its
   * seed from. The seed itself rides the form's raygun record (document
   * data), so replay never re-derives a blast from this counter.
   * Session-only, like poemDeal.
   */
  raygunTap: 0,
  // #2010 P5 — the standing doctrine ('carson' | 'ashworth' | null): the Director's call at deal time. Session state.
  poemDoctrine: null,
  /**
   * #2037 — KINETIC presses made this session: the birth die for press n is a pure function of the
   * standing seed and n (engine/kineticBirths.mjs), so the counter is the birth stream's place in
   * the recorded conversation. The births themselves land in state (stageBirths below), so replay
   * never re-derives a birth from this. Session-only, like poemDeal.
   */
  kineticBirthPress: 0,
  /**
   * #2544 — pool-dealing KINETIC presses (the LOOK pass, the CHAOS roll) made this session: the stage
   * deal's stream place, the sibling of kineticBirthPress above. The dealt creatures land in
   * stageBirths and the dealt constructs in the construct bank, so replay never re-derives a deal from
   * this either. Session-only, like the birth counter.
   */
  stageDealPress: 0,
  /**
   * #2037 — children born on stage by a KINETIC birth and not yet banked: [{ record, tile }].
   * #2544 — creatures dealt to the stage by a pool-dealing press stand here the same way (noted to the
   * take via 'deal'), under the same law. A
   * stage-born child lives here and only here — its tile rides the resolver pool beside the overlay
   * (gl/liveLoop.mjs, poolWithBirths) for exactly as long as the entry stands — until a kept take
   * banks it through the bank's own door (state/slices/globalSlice.js bankStageBirths), which moves
   * record and tile into the bank and the overlay together. Never serialized, never undo-managed:
   * a child whose take is not kept leaves with the performance. Session-only.
   */
  stageBirths: [],
  /**
   * Render-only overlay for the performance governor's last-resort density
   * cut (#107 §5): null, or a partial { count?, mirror? } merged over
   * layoutParams for display, never touching undo or autosave. The
   * governor used to call setLayoutParam('count', ...) directly, which
   * permanently shrank the authored value — so a "FINAL · UNCAPPED" export
   * restoring "what count was before the render" restored the *degraded*
   * number, not what the operator actually set. Keeping this out of
   * layoutParams means every snapshot/export path keeps reading the true
   * authored count regardless of what the live canvas is drawing.
   */
  perfClampOverride: null,
  /** #3022 — the settings of TOTEM and LIVING as the player left them, by mode (state/layoutKeep.mjs). Session only. */
  layoutOwn: null,
  /** #594 — the ONE scene sun (never per layer, never a list). null = off. */
  light: null,
  /**
   * #2104 — the standing world (Canon world record, steps 1–3: the record,
   * its door, the landing deal, and the recording). A fresh stage stands
   * in the hand-authored house world (data/world.js); a chapter landing
   * deals that chapter's world into this field in the same store update
   * (kineticLookPass), and CHAOS / the launch opener clear it with the
   * chapter — null is world-less, today exactly. Step 3 records it: the
   * standing world saves in the project document and stamps each take,
   * and a load stands the document's world back up (applyProject) — a
   * document without one stands world-less, never the house default.
   * Nothing reads the record to render yet, so it changes no behaviour.
   */
  world: sanitizeWorld(HOUSE_WORLD),
  motionSmoothing: true,
  /**
   * VJ MIX (#278): palette-switch crossfade duration in seconds, 0–8.
   * 0 = hard cut (the old behavior). A feel preference like
   * motionSmoothing — deliberately outside the project document.
   */
  paletteMixSeconds: 2,
  /**
   * BEAT master clock (#950): the top-bar BEAT button's BPM. The transition
   * clock derives from it — morphs are 2 beats (120 BPM → 1s). The setter
   * writes paletteMixSeconds too, so every existing consumer (liveLoop)
   * follows the master clock through the same channel; the
   * glitch ceiling maps sub-0.75s beat times to 0 (hard cut), which the
   * engine already honors as "cut".
   */
  beatBpm: BEAT_DEFAULT_BPM,
  /** BC4 (#2816) — who set the BPM in force ('hand' jumps, 'queen' glides) and the last tap ({ n, atMs on the loop
   *  clock }). Session only: the loop hands both to the frame clock as its recorded tempo input. */
  beatBpmBy: 'hand',
  beatTap: null,
  /** #1144 — the metro pulse: the dialed BPM as a real beatPulse when audio is off. Off by default (Matt, 2027-01-01):
   *  fresh launch opens calm (TRAVEL: flow + CHOREO breeze); artist enables PULSE when desired. Audio on always wins. */
  beatMetro: false,
  setBeatMetro: (on) => set({ beatMetro: !!on }),
  /**
   * Roll scope (#964): the ModeStrip MODE/MOTION chips arm a scope for the
   * next KINETIC roll instead of selecting outright. `armedMode` pins the
   * layout mode (and keeps the composition too); `armedMotion` pins the
   * motion numbers. Arms persist until disarmed — the fast,
   * performance-friendly version of the Build panel's locks.
   */
  armedMode: null,
  armedMotion: null,
  toggleArmMode: (id) => set((state) => ({ armedMode: state.armedMode === id ? null : id })),
  toggleArmMotion: (id) => set((state) => ({ armedMotion: state.armedMotion === id ? null : id })),
  clearRollScope: () => set({ armedMode: null, armedMotion: null }),
  /**
   * Sleight-of-hand v2 (#624, #625): how a palette change travels. FADE melts
   * the whole picture (two-deck dissolve); WASH soaks the new tints through
   * the marks on a center-out wavefront; INJECT dyes the field first and the
   * agents catch up. A feel preference like paletteMixSeconds —
   * deliberately outside the project document.
   */
  colorMode: 'FADE',
  shapeLevels: {}, // #733 shape mixer intensities { chipId: 1|2|3 } — live only while the pool matches (liveShapeLevels)
  shapeMixRefusal: null, // #2495 — the last cap-refused shape chip { id }, banked by cycleShapeLevel; the shelf names it while the mix stands full. Session-only.
  caGrid: null,
  historyUndoStack: [],
  historyRedoStack: [],

  setSeed: (seed) => set((state) => ({ ...pushToUndo(state, true), seed })),
  bumpSeed: () =>
    set((state) => ({
      ...pushToUndo(state, true),
      seed: freshSeed(state.seed),
    })),
  /**
   * Re-roll one sub-seed stream (#305): the named stream gets a fresh random
   * offset while the master seed and the other three streams stay locked.
   * Undoable, like every other seed edit.
   */
  mutateSeedOffset: (group) =>
    set((state) => {
      if (!SEED_OFFSET_GROUPS.includes(group)) return {};
      return {
        ...pushToUndo(state, true),
        seedOffsets: {
          ...normalizeSeedOffsets(state.seedOffsets),
          [group]: ((Math.random() * 0xffffffff) | 0) >>> 0,
        },
      };
    }),
  /** Set one stream's offset explicitly (project load, recipe recall). */
  setSeedOffset: (group, value) =>
    set((state) => {
      if (!SEED_OFFSET_GROUPS.includes(group)) return {};
      const v = Number(value);
      if (!Number.isFinite(v)) return {};
      const cur = normalizeSeedOffsets(state.seedOffsets);
      if (v >>> 0 === cur[group]) return {};
      return {
        ...pushToUndo(state, true),
        seedOffsets: { ...cur, [group]: v >>> 0 },
      };
    }),
  /** Lock every stream back to the master seed (all offsets zero). */
  resetSeedOffsets: () =>
    set((state) => {
      const cur = normalizeSeedOffsets(state.seedOffsets);
      if (SEED_OFFSET_GROUPS.every((g) => cur[g] === 0)) return {};
      return { ...pushToUndo(state, true), seedOffsets: defaultSeedOffsets() };
    }),
  /** #1365 — the artist picked or edited the palette (called on the artist's dispatch path only). */
  markPaletteChosen: () => set((state) => (state.paletteChosen ? {} : { paletteChosen: true })),
  // Switching catalog id clears overrides (AC6)
  setPaletteId: (id, opts = null) =>
    set((state) => ({
      ...(opts?.skipUndo ? {} : pushToUndo(state, true)), // a persona's recolor: never the artist's undo step (#2095)
      paletteId: id,
      voiceMix: null,
      ...(opts?.skipUndo ? {} : { activeVoiceId: null }), // his recolor goes home again: the artist's voice stays lit
      paletteOverrides: null,
      /** Swatch slots the operator pinned; harmony/shuffle leave these alone (#56). */
      paletteLocks: {},
    })),

  setPaletteSwatch: (index, hex) =>
    set((state) => {
      const n = normalizeHex(hex);
      if (n == null) return {};
      const base = getCatalogPalette(state.paletteId, state.userPalettes);
      if (index < 0 || index >= base.swatches.length) return {};
      const prev = state.paletteOverrides?.swatches ? [...state.paletteOverrides.swatches] : [...base.swatches];
      // Ensure length
      while (prev.length < base.swatches.length) prev.push(base.swatches[prev.length]);
      prev[index] = n;
      // If identical to catalog, collapse that slot conceptually but keep array
      const nextOverrides = {
        ...editableOverrides(state.paletteOverrides),
        swatches: prev,
      };
      // Drop if fully matches catalog
      const matches =
        prev.every((s, i) => s === base.swatches[i]) &&
        (!nextOverrides.bg || nextOverrides.bg === base.bg) &&
        (!nextOverrides.ink || nextOverrides.ink === base.ink);
      return {
        ...pushToUndo(state, true),
        paletteOverrides: matches ? null : nextOverrides,
        voiceMix: null,
        activeVoiceId: null,
      };
    }),

  setPaletteBg: (hex) =>
    set((state) => {
      const n = normalizeHex(hex);
      if (n == null) return {};
      const base = getCatalogPalette(state.paletteId, state.userPalettes);
      const next = { ...editableOverrides(state.paletteOverrides), bg: n };
      if (n === base.bg) delete next.bg;
      const empty = !next.swatches && !next.bg && !next.ink;
      return {
        ...pushToUndo(state, true),
        paletteOverrides: empty ? null : next,
        voiceMix: null,
        activeVoiceId: null,
      };
    }),

  setPaletteInk: (hex) =>
    set((state) => {
      const n = normalizeHex(hex);
      if (n == null) return {};
      const base = getCatalogPalette(state.paletteId, state.userPalettes);
      const next = { ...editableOverrides(state.paletteOverrides), ink: n };
      if (n === base.ink) delete next.ink;
      const empty = !next.swatches && !next.bg && !next.ink;
      return {
        ...pushToUndo(state, true),
        paletteOverrides: empty ? null : next,
        voiceMix: null,
        activeVoiceId: null,
      };
    }),

  clearPaletteOverrides: () =>
    set((state) => {
      if (!state.paletteOverrides) return {};
      return { ...pushToUndo(state, true), paletteOverrides: null, voiceMix: null, activeVoiceId: null };
    }),

  setPaletteOverrides: (overrides) =>
    set((state) => ({
      ...pushToUndo(state, true),
      paletteOverrides: overrides,
      voiceMix: null,
      activeVoiceId: null,
    })),

  togglePaletteLock: (index) =>
    set((state) => ({
      paletteLocks: { ...state.paletteLocks, [index]: !state.paletteLocks[index] },
    })),

  clearPaletteLocks: () => set({ paletteLocks: {} }),

  /**
   * Regenerate unlocked swatches from a harmony scheme (#56).
   * Base colour is the first locked swatch if there is one — so locking a
   * colour you like and shuffling builds around it — else swatch 0.
   */
  applyHarmony: (scheme) =>
    set((state) => {
      const base = getCatalogPalette(state.paletteId, state.userPalettes);
      const current = base.swatches.map((sw, i) => state.paletteOverrides?.swatches?.[i] || sw);
      const lockedIdx = Object.keys(state.paletteLocks).find((k) => state.paletteLocks[k]);
      const anchor = current[lockedIdx != null ? Number(lockedIdx) : 0] || current[0];
      const generated = buildHarmony(anchor, scheme, current.length);
      const swatches = applyWithLocks(current, generated, state.paletteLocks);
      if (swatches.every((c, i) => c === current[i])) return {};
      return {
        ...pushToUndo(state, true),
        paletteOverrides: { ...editableOverrides(state.paletteOverrides), swatches },
      };
    }),

  setPerfClampOverride: (overlay) => set({ perfClampOverride: overlay }),

  // ── State firewall (#107 §1) ─────────────────────────────────────────────
  // Every layoutParams write in the app funnels through these two setters —
  // sliders, presets, randomize, the governor, morph lerps and evolve
  // targets. (Ambient drift used to be a seventh writer here; #107 §2 moved
  // it out to an overlay slot and #425 moved it into the layer resolver —
  // it is a pure function of each layer's own state now, with no store
  // slot left that could ever touch this state.)
  // Validating here rather than at each call site is both the smaller diff
  // and the one that cannot be forgotten by the next writer.
  //
  // Out-of-range but well-formed values clamp; structurally invalid ones
  // (NaN, null, wrong type, unknown mode) are rejected and the previous value
  // is kept. See validateLayoutParams for why those are treated differently.
  //
  // #280 — a manual edit during a voice MIX ends the mix and the voice chip
  // lets go: the performer's hands have it now. (commitVoiceMix writes the
  // keys directly, so landing a voice never trips this.)
  /**
   * #594 — turn the sun on/off or move it. `true` = on at the defaults (or where
   * it was), `false`/`null` = off, an object = patch. Undoable; a slider drag
   * coalesces through pushToUndo's debounce like any other param.
   */
  setLight: (patch) =>
    set((state) => {
      let next;
      if (patch === false || patch === null) next = null;
      else if (patch === true) next = sanitizeLight(state.light || LIGHT_DEFAULT);
      else next = sanitizeLight({ ...(state.light || LIGHT_DEFAULT), ...(patch || {}) });
      if (JSON.stringify(next) === JSON.stringify(state.light ?? null)) return {};
      return { ...pushToUndo(state), light: next };
    }),
  // #2095: `opts.skipUndo` is a persona's programmatic write (Davis's marks dials): the dial moves, no undo entry is pushed.
  setLayoutParam: (key, value, opts = null) =>
    set((state) => {
      if (state.layoutParams[key] === value) return {};
      const { params, rejected } = validateLayoutParams(
        key === 'mode'
          ? withLayoutLaw({ ...state.layoutParams, mode: value })
          : key === 'phylloForm' && state.layoutParams.mode === 'phyllotaxis' // #2931: the heads are drawn under law 1
            ? withLayoutLaw({ ...state.layoutParams, [key]: value }, state.lockedParams)
            : { ...state.layoutParams, [key]: value },
      );
      if (rejected.includes(key)) {
        // Keep previous state entirely: do not push an undo entry for a write
        // that did not happen, or Ctrl-Z stops lining up with what the operator
        // actually did.
        if (import.meta.env?.DEV) {
          console.warn(`[state] rejected setLayoutParam(${key}):`, value);
        }
        return {};
      }
      // A value that clamps to what is already there is not an edit. Without
      // this, holding a slider past its maximum pushes an undo entry per event
      // while the composition never changes, and Ctrl-Z then has to be pressed
      // twenty times to get anywhere.
      const cur = state.layoutParams[key];
      const nextVal = params[key];
      const unchanged =
        Array.isArray(nextVal) && Array.isArray(cur)
          ? nextVal.length === cur.length && nextVal.every((v, i) => Object.is(v, cur[i]))
          : Object.is(nextVal, cur);
      if (unchanged) return {};

      const undoUpdate = opts && opts.skipUndo === true ? {} : pushToUndo(state, false);
      // persona plan step 5: `opts.keepVoice` is DAVIS easing one control: the artist's chosen voice stays chosen
      const voice = opts && opts.keepVoice === true ? {} : { voiceMix: null, activeVoiceId: null };
      const next = { ...undoUpdate, layoutParams: params, ...voice };
      if (key === 'mode' && value === 'ca' && !state.caGrid) {
        next.caGrid = createGrid(40, 28, state.seed);
      }
      return next;
    }),

  /**
   * STIMULI FEEL (#615): set the 8 reactivity params to a Gentle / Punchy /
   * Violent macro in ONE undo step. Locked params are left alone (a lock is
   * the performer's taste), same as applyPreset. Unknown id is a no-op.
   */
  applyFeel: (id) =>
    set((state) => {
      const feel = FEEL_PRESETS.find((f) => f.id === id);
      if (!feel) return {};
      const merged = { ...state.layoutParams };
      let changed = false;
      for (const [k, v] of Object.entries(feel.params)) {
        if (!state.lockedParams[k] && !Object.is(merged[k], v)) {
          merged[k] = v;
          changed = true;
        }
      }
      if (!changed) return {};
      const { params, rejected } = validateLayoutParams(merged);
      if (rejected.length) return {};
      return { ...pushToUndo(state, true), layoutParams: params, voiceMix: null, activeVoiceId: null };
    }),

  setLayoutParams: (params) =>
    set((state) => {
      const { params: safe, rejected } = validateLayoutParams({ ...state.layoutParams, ...params });
      if (rejected.length === 0) return { layoutParams: safe, voiceMix: null, activeVoiceId: null };
      // Partial accept: a bad key in a machine-generated batch (a morph lerp
      // that produced NaN, an evolve target off the end of a range) must not
      // discard the good keys alongside it.
      const kept = { ...safe };
      for (const key of rejected) kept[key] = state.layoutParams[key];
      if (import.meta.env?.DEV) {
        console.warn('[state] rejected setLayoutParams keys:', rejected);
      }
      return { layoutParams: kept, voiceMix: null, activeVoiceId: null };
    }),

  setMotionSmoothing: (smoothing) => set({ motionSmoothing: smoothing }),
  /** VJ MIX (#278): palette-switch crossfade seconds, clamped 0–8. */
  setPaletteMixSeconds: (seconds) => set((st) => ({ paletteMixSeconds: lawStoredMixSeconds(seconds, st.beatBpm) })), // TL1.2 (#2733): the law's floor
  /**
   * BEAT master clock (#950): set the BPM. Drives paletteMixSeconds (the
   * transition clock) as 2 beats. Under motion law v0, past ~160 BPM the beat
   * time fell through the glitch ceiling and transitions hard-cut; teamLab
   * TL1.2 (#2733, R1) retires that zone under v1: a fast BEAT gives the law's
   * shortest dissolve, max(1 beat, 0.75 s), never a cut.
   */
  setBeatBpm: (bpm, { by = 'hand', tapAgeMs } = {}) => {
    const clean = sanitizeBeatBpm(bpm);
    const secs = beatSeconds(clean);
    const law = lawFor(LIVE_MOTION_LAW);
    set((st) => ({
      beatBpm: clean,
      beatBpmBy: by === 'queen' ? 'queen' : 'hand',
      ...(Number.isFinite(tapAgeMs) ? { beatTap: { n: (st.beatTap?.n ?? 0) + 1, atMs: loopClock.ms - tapAgeMs } } : {}),
      paletteMixSeconds: lawBeatHardCut(law, secs) ? 0 : lawStoredMixSeconds(secs, clean, law),
    }));
  },
  /** Sleight-of-hand v2 (#624, #625): FADE | WASH | INJECT. Unknown values fall back to FADE. */
  setColorMode: (mode) =>
    set({
      colorMode: mode === 'WASH' || mode === 'INJECT' ? mode : 'FADE',
    }),
  stepCaGrid: () =>
    set((state) => ({
      caGrid: state.caGrid ? stepGrid(state.caGrid) : createGrid(40, 28, state.seed),
    })),
  resetCaGrid: () => set((state) => ({ caGrid: createGrid(40, 28, state.seed) })),

  applyPreset: (preset, opts = null) =>
    set((state) => {
      // #2102: a Look resets the trail — ACCUM_KEYS it does not declare return to defaults.
      // Locked dials still win below (the same lock check as every other key).
      const incoming = { ...preset.params, composition: preset.id };
      for (const k of ACCUM_KEYS) if (!(k in incoming)) incoming[k] = DEFAULT_LAYOUT_PARAMS[k];
      const merged = { ...state.layoutParams };
      // #964: LOOKS applies inside armed motion — a Look never stomps the
      // pinned motion numbers.
      const motionSkip = new Set(armedMotionParams(state.armedMotion) ? MOTION_KEYS : []);
      let changed = false;
      for (const [k, v] of Object.entries(incoming)) {
        if (motionSkip.has(k)) continue;
        if (!state.lockedParams[k] && merged[k] !== v) {
          merged[k] = v;
          changed = true;
        }
      }
      // #2252: the same reset for scanography — keys the Look does not declare are removed
      // (they hold no default; absent is the unarmed state), so a Look that follows SLIT SCAN
      // never inherits its ring. A locked key survives, as with the trail above.
      for (const k of SCANO_KEYS) {
        if (!(k in incoming) && !state.lockedParams[k] && k in merged) {
          delete merged[k];
          changed = true;
        }
      }
      // #2770 OV1: the same reset for the overlap mode — overprint is the
      // standing Look's alone (NEO BRUTALISM arms it, #2771); a Look that
      // follows it must not inherit the multiply print. A locked key survives.
      for (const k of [...OVERLAP_KEYS, ...POLES_KEYS, ...DRIP_KEYS]) {
        if (!(k in incoming) && !state.lockedParams[k] && k in merged) {
          delete merged[k];
          changed = true;
        }
      }
      // Presets are layout-only: their palette / asset pairings (#284) are ignored
      // so color and shapes stay on their own chip axes.
      if (!changed && state.layoutParams.composition === preset.id) return {};
      return openParamsMix(state, withLayoutLaw(merged, state.lockedParams), {
        name: preset.name || preset.id,
        skipUndo: opts?.skipUndo === true,
      });
    }),

  /** Persona plan step 7: the artist's own layout again after a persona's cover of it, by the same crossfade. Locked dials stay. */
  returnToLook: (params) =>
    set((state) => {
      if (!params || typeof params !== 'object') return {};
      const merged = { ...params };
      for (const k of Object.keys(state.lockedParams))
        if (state.lockedParams[k] && k in state.layoutParams) merged[k] = state.layoutParams[k];
      return openParamsMix(state, merged, { name: 'your Look', skipUndo: true });
    }),

  /** Persona plan step 7: the picture a persona turns to (seed and stream offsets). Never the artist's undo step (#2095). */
  wearPicture: ({ seed, seedOffsets }) =>
    set(Number.isFinite(seed) ? { seed, seedOffsets: normalizeSeedOffsets(seedOffsets) } : {}),

  /** Persona plan step 7: a keep's layout under the colours and marks on stage, by the MIX crossfade. The audio setup and
   *  every locked dial stay as they are. */
  wearKeepLayout: (layout) =>
    set((state) => {
      if (!layout || typeof layout !== 'object') return {};
      const merged = { ...dropAbsentStamps(state.layoutParams, layout), ...withLiveRig(layout, state.layoutParams) };
      for (const k of Object.keys(state.lockedParams))
        if (state.lockedParams[k] && k in state.layoutParams) merged[k] = state.layoutParams[k];
      return openParamsMix(state, merged, { name: 'your keep', skipUndo: true });
    }),

  /** #517 — a stub chip (a layout mode) rides the same MIX road as a preset. Layout axis only (#555): never touches motion, assets or palette.
   *  #2608 — the MORE ▸ matrix's modes (LAYOUT_MODES beyond the 15 tiles) ride the same road; an id that is neither a
   *  tile nor a layout mode is still refused. */
  loadStubMode: (id) =>
    set((state) => {
      const stub = STUB_VOICES.find((v) => v.id === id) || LAYOUT_MODES.find((m) => m.id === id);
      if (!stub) return {};
      if (state.lockedParams.mode) return {};
      const from = standingLayout(state.layoutParams, state.voiceMix); // #3022
      const landed = landLayout(from, stub.id, state.layoutOwn, state.lockedParams, artistsOwn(state, from));
      const merged = withLayoutLaw({ ...landed.params, mode: stub.id });
      // Pressing the standing mode does nothing, unless the scene was made under an older layout law (#2924).
      if (merged.mode === from.mode && merged.layoutLaw === from.layoutLaw) return {};
      return { ...openParamsMix(state, merged, { name: stub.name }), layoutOwn: landed.own };
    }),

  /**
   * #2927 — a double-click on a layout tile: a new seed and new values for that mode's own dials (tileRoll.mjs), in one undo step.
   * It lands at once, and the picture glides there: the seed is part of the resolver's morph signature (#471), so every mark
   * travels to its new place over the MIX time (2 s unless the player set it). The first click of the pair may have opened a MIX
   * toward this mode; the roll takes its place, and the glide starts from what is on screen.
   */
  rerollStubMode: (id) =>
    set((state) => {
      const known = STUB_VOICES.some((v) => v.id === id) || LAYOUT_MODES.some((m) => m.id === id);
      if (!known || (state.lockedParams.mode && id !== state.layoutParams.mode)) return {};
      const seed = freshSeed(state.seed);
      const from = standingLayout(state.layoutParams, state.voiceMix); // #3022
      const landed = landLayout(from, id, state.layoutOwn, state.lockedParams, artistsOwn(state, from));
      const rolled = withLayoutLaw(rollTile(id, landed.params, state.lockedParams, mkRng(seed)), state.lockedParams);
      return {
        ...pushToUndo(state, true),
        seed,
        layoutParams: validateLayoutParams(rolled).params,
        ...(id === 'ca' ? { caGrid: createGrid(40, 28, seed) } : null),
        voiceMix: null,
        activeVoiceId: null,
        layoutOwn: landed.own,
      };
    }),

  /**
   * #2927 — a press on the layout tile that is already lit: another arrangement of the same layout. The spatial and noise streams are dealt
   * again (#305): where the marks stand, and each mark's own size and turn inside the dials. The master seed, every dial, the palette and
   * the cast stay. A scene made under an older layout law takes the current one, as loadStubMode does.
   */
  varyLayout: () =>
    set((state) => {
      const spatial = freshSeed(normalizeSeedOffsets(state.seedOffsets).spatial);
      return {
        ...pushToUndo(state, true),
        seedOffsets: { ...normalizeSeedOffsets(state.seedOffsets), spatial, noise: spatial },
        layoutParams: withLayoutLaw(state.layoutParams, state.lockedParams),
        ...(state.layoutParams.mode === 'ca' ? { caGrid: createGrid(40, 28, spatial) } : null),
      };
    }),

  /** Motion axis (#555): a `behave` chip plus motion numbers, on the MIX road. Never touches layout, assets or palette. */
  loadMotion: (id) =>
    set((state) => {
      const motion = MOTION_MODES.find((m) => m.id === id);
      if (!motion) return {};
      const merged = { ...state.layoutParams };
      let changed = false;
      for (const [k, v] of Object.entries(motion.params)) {
        if (!state.lockedParams[k] && merged[k] !== v) {
          merged[k] = v;
          changed = true;
        }
      }
      if (!changed) return {};
      return openParamsMix(state, merged, { name: motion.name });
    }),

  /**
   * Shapes axis (#555): swap the asset pool to a curated set, once, at the press.
   * The live loop's item-morph pairs nodes across the two pools, so there is no
   * MIX and no end-of-blend pop. Never touches layout, motion or color.
   */
  loadShapeSet: (id) =>
    set((state) => {
      const def = SHAPE_SETS.find((x) => x.id === id);
      if (!def) return {};
      const known = new Set(ASSETS.map((a) => a.id));
      for (const c of state.customAssets || []) known.add(c.id);
      const map = {};
      for (const assetId of def.ids) if (known.has(assetId)) map[assetId] = true;
      if (!Object.keys(map).length) return {};
      const cur = state.enabledAssets || {};
      const curOn = Object.keys(cur).filter((k) => cur[k]);
      if (curOn.length === Object.keys(map).length && curOn.every((k) => map[k])) return {};
      return { ...pushToUndo(state, true), enabledAssets: map };
    }),

  /**
   * Tasteful dice — crown a finalist's cast. Same single-axis contract as
   * loadShapeSet: shapes only (the dice calls loadStubMode for the layout
   * axis separately), undoable, unknown ids refused, custom assets honored.
   */
  loadDiceCast: (assetIds) =>
    set((state) => {
      if (!Array.isArray(assetIds) || !assetIds.length) return {};
      const known = new Set(ASSETS.map((a) => a.id));
      for (const c of state.customAssets || []) known.add(c.id);
      const map = {};
      for (const assetId of assetIds) if (known.has(assetId)) map[assetId] = true;
      if (!Object.keys(map).length) return {};
      const cur = state.enabledAssets || {};
      const curOn = Object.keys(cur).filter((k) => cur[k]);
      if (curOn.length === Object.keys(map).length && curOn.every((k) => map[k])) return {};
      return { ...pushToUndo(state, true), enabledAssets: map };
    }),

  /**
   * Shape mixer (#733): tap a shape chip → off → 1 → 2 → 3 → off. Up to
   * SHAPE_MIX_MAX chips on; a fifth is refused (no-op, never evicts). The pool
   * becomes the union of the on-chips' sets and `shapeLevels` carries the
   * intensities the placer weights by. The last chip cannot go off — an empty
   * pool renders nothing — so at 3 it stays 3. Same single-axis contract as
   * loadShapeSet: shapes only, no MIX, never touches layout/motion/colour.
   * #2495: a cap refusal banks `shapeMixRefusal` ({ id }) on the same press,
   * so the shelf can name what was refused — the mix itself is untouched and
   * no undo entry is made. Any cycle that lands clears the record.
   */
  cycleShapeLevel: (id) =>
    set((state) => {
      if (!MIXABLE_SHAPE_IDS.includes(id)) return {};
      const cur = liveShapeLevels(state.shapeLevels, state.enabledAssets);
      const at = cur[id] || 0;
      const on = Object.keys(cur).filter((k) => cur[k] > 0).length;
      if (at === 0 && on >= SHAPE_MIX_MAX) return { shapeMixRefusal: { id } }; // refused — and named (#2495), never evicts
      const next = { ...cur };
      const level = (at + 1) % 4;
      if (level === 0) delete next[id];
      else next[id] = level;
      if (!Object.keys(next).length) return {}; // never empty the pool
      const known = new Set(ASSETS.map((a) => a.id));
      for (const c of state.customAssets || []) known.add(c.id);
      const map = {};
      for (const assetId of shapeMixIds(next)) if (known.has(assetId)) map[assetId] = true;
      if (!Object.keys(map).length) return {};
      return { ...pushToUndo(state, true), enabledAssets: map, shapeLevels: next, shapeMixRefusal: null };
    }),

  toggleParamLock: (key) =>
    set((state) => ({
      lockedParams: { ...state.lockedParams, [key]: !state.lockedParams[key] },
    })),

  /**
   * #1918 — the identity chip: a poem-only re-deal. Look, voice and everything else stand; only the
   * poem moves (the dislike path). Inert while held. One undo step.
   */
  redealPoem: () =>
    set((state) => {
      if (poemHeld(state)) return {};
      const standing = state.layoutParams.fieldForm || null;
      // #2006 — a re-deal is the performer's own correction move and is NEVER
      // reviewed (Matt's ruling): landPoem runs with review off, and a re-deal
      // that moves or clears the form clears the standing review record with
      // it (the record described the form that stood, not this one). The
      // identical-form return below leaves the record standing, as it leaves
      // the form.
      const poem = landPoem(state, state.layoutParams, {
        avoidPieceId: standing ? standing.pieceId : null,
        review: false,
      });
      if (Object.is(poem.layoutParams.fieldForm ?? null, standing))
        return { poemDeal: poem.poemDeal, fieldGateRefusal: poem.fieldGateRefusal };
      return {
        ...pushToUndo(state, true),
        layoutParams: poem.layoutParams,
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: null,
      };
    }),

  /**
   * #2151 — the revision driver writes the pressure law's hot flag (see
   * fieldVariety in the state). A flag flip is a machine note, not an
   * artist action: no undo step, no record.
   */
  setFieldVariety: (hot) => set((state) => (state.fieldVariety === !!hot ? {} : { fieldVariety: !!hot })),

  /**
   * #2151 — a revision request lands (the driver's judgment, re-validated
   * here against the standing form itself): the named form must still
   * stand, unheld, and must not already have had its bite — a form the
   * standing record names is never requested twice. The record is a
   * session note, never an undo step: nothing on stage has moved yet.
   */
  requestFieldRevision: (req) =>
    set((state) => {
      const form = state.layoutParams.fieldForm;
      if (!form || poemHeld(state)) return {};
      if (!req || typeof req !== 'object') return {};
      if (req.read !== 'empty' && req.read !== 'crowded') return {};
      if (typeof req.formKey !== 'string' || req.formKey !== poemFormKey(form)) return {};
      const standing = state.fieldRevision;
      if (standing && standing.formKey === req.formKey) return {};
      return {
        fieldRevision: {
          status: 'pending',
          formKey: req.formKey,
          poetId: form.poetId,
          pieceId: form.pieceId,
          register: typeof req.register === 'string' ? req.register : null,
          read: req.read,
          doctrine: typeof req.doctrine === 'string' ? req.doctrine : null,
          deal: state.poemDeal | 0,
          knobs: FIELD_REVISION_KNOBS,
        },
      };
    }),

  /**
   * #2151 — a pending request is silenced: the user's hand (a tempo
   * change, a moved form, a hold, an exemption) overrode it before the
   * poem answered. The record keeps the outcome; the form it named is
   * done being judged (one bite per form).
   */
  cancelFieldRevision: (outcome) =>
    set((state) => {
      const rec = state.fieldRevision;
      if (!rec || rec.status !== 'pending') return {};
      return {
        fieldRevision: {
          ...rec,
          status: 'silenced',
          outcome: typeof outcome === 'string' ? outcome : 'overridden',
        },
      };
    }),

  /**
   * #2151 — the poem answers its request: a re-deal toward the other
   * pole from the standing poet's register stock, through landPoem
   * itself — the same gate, doctrine arm, shadow review, ladder and
   * seeded streams as any deal, one undo step like the performer's own
   * re-deal. Everything is re-validated at the commit: no pending
   * request, a moved form, a hold, or an exemption landed since the
   * request silences it instead (the user's change overrides). The
   * answer's pick draws off the deal index's own pick stream, so the
   * commit's place in the take log is the whole of its provenance.
   */
  answerFieldRevision: () =>
    set((state) => {
      const rec = state.fieldRevision;
      if (!rec || rec.status !== 'pending') return {};
      const form = state.layoutParams.fieldForm;
      const silenced = (outcome) => ({ fieldRevision: { ...rec, status: 'silenced', outcome } });
      if (!form) return silenced('form-moved');
      if (poemHeld(state)) return silenced('held');
      if (poemFormKey(form) !== rec.formKey) return silenced('form-moved');
      if (reviewExemption(form, state.layoutParams.poemKeeps)) return silenced('exempt');
      const n = state.poemDeal | 0;
      const decision = pickRevisionDecision(
        form,
        rngForIndex(state.seed, CH.curate, POEM_PICK_BASE + n, state.seedOffsets),
      );
      if (!decision) return silenced('no-stock');
      const poem = landPoem(state, state.layoutParams, { decision });
      const landed = poem.layoutParams.fieldForm ?? null;
      const answered = {
        ...rec,
        status: 'answered',
        outcome: landed ? 'redealt' : 'silence',
        answerPoetId: landed ? landed.poetId : null,
        answerPieceId: landed ? landed.pieceId : null,
        deal: poem.poemDeal,
      };
      if (Object.is(landed, form ?? null))
        return { poemDeal: poem.poemDeal, fieldGateRefusal: poem.fieldGateRefusal, fieldRevision: answered };
      return {
        ...pushToUndo(state, true),
        layoutParams: poem.layoutParams,
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: poem.fieldReview,
        fieldRevision: answered,
      };
    }),

  /**
   * #2006 (slice 2, the voice) — the review loop speaks: the voice driver
   * (curator/fieldReviewVoiceLive) extends the STANDING verdict record
   * with its spoken line's provenance ({ persona, line, bar, backend,
   * seed, rungOrder? }). The voice may only ever describe the record that
   * stands: the caller names it by (seed, stream), and the extension is
   * re-validated here against the record itself (fieldReviewVoice's
   * sanitizeReviewVoice — fail-closed: a malformed extension, a stale
   * record, or a rules line trying to overwrite a model's line changes
   * nothing). The record itself is untouched — verdicts are slice 1's
   * and are never rewritten by a voice. Session-only like the record;
   * when no voice speaks, the extension is absent, never null, and the
   * record is exactly slice 1's.
   */
  amendFieldReviewVoice: (voice, key) =>
    set((state) => {
      const rec = state.fieldReview;
      if (!rec || !key || rec.seed !== key.seed || rec.stream !== key.stream) return {};
      const clean = sanitizeReviewVoice(voice, rec);
      if (!clean) return {};
      if (rec.voice && rec.voice.backend !== 'rules' && clean.backend === 'rules') return {};
      return { fieldReview: { ...rec, voice: clean } };
    }),

  /**
   * #1918 — HOLD: lock the materialized poem against KINETIC and CURATOR re-deals (lockedParams.fieldForm,
   * the house lock idiom). Document-long — chapter changes do not clear it. Refused with no poem standing:
   * there is no value to hold. Releasing always works.
   */
  togglePoemHold: () =>
    set((state) => {
      const held = !!state.lockedParams?.fieldForm;
      if (!held && !state.layoutParams?.fieldForm) return {};
      return { lockedParams: { ...state.lockedParams, fieldForm: !held } };
    }),

  /**
   * #1906 (FIELD S5) — WHISPER: flip the standing poem's presentation register, on the form itself
   * (layoutParams.fieldForm.register). The poet, the piece and the placement stand exactly — no
   * re-deal, no placement change, no draw from the poem stream — and the flip is independent of
   * HOLD and KEEP (a held poem keeps its register through every pass, because HOLD carries the
   * standing form untouched). Refused with no poem standing: there is no form to quiet. One undo
   * step, like every other write to layoutParams. The deal never sets the register — this toggle
   * is the only write site.
   */
  togglePoemWhisper: () =>
    set((state) => {
      const form = state.layoutParams?.fieldForm;
      if (!form) return {};
      const next = { ...form };
      if (form.register === 'whisper') delete next.register;
      else next.register = 'whisper';
      return {
        ...pushToUndo(state, true),
        layoutParams: { ...state.layoutParams, fieldForm: next },
      };
    }),

  /**
   * #2675 — TYPE OFF: flip the display mute for stage type (state.typeMuted).
   * Unlike WHISPER this is NOT a register on the form: it writes no
   * layoutParams, pushes no undo step, and lands whether or not a poem
   * stands (the mute is the stage's, not one poem's — a poem dealt while
   * muted stands ready, unseen, and shows the moment the mute lifts).
   * The gate itself is on the presentation side of the resolver's output
   * (gl/liveResolve.mjs withoutStageType, applied by the live loop): the
   * flag never rides the recorded frame input, so no take carries it.
   */
  toggleTypeMute: () => set((state) => ({ typeMuted: !state.typeMuted })),

  /** #2675 — TYPE OFF, aimed: set the mute to a named state; a write that changes nothing does not land. */
  setTypeMuted: (muted) =>
    set((state) => {
      const next = !!muted;
      if (!!state.typeMuted === next) return {};
      return { typeMuted: next };
    }),

  /**
   * #2003 — RAY GUN: cycle the standing poem's type treatment (plain →
   * carson → greiman → grit → shot → plain), on the form itself
   * (layoutParams.fieldForm.raygun = { mode, seed }), on the whisper
   * toggle's pattern. The form's stamps NEVER move here — they stay the
   * plain dealt list; the blast is drawn from the record at render
   * (buildPlacements → poets/rayGunForm.js), recomputed from plain on
   * every draw, so the full cycle returns the exact original form. Each
   * armed tap draws a fresh uint32 seed from the dedicated ray-gun stream
   * (POEM_RAYGUN_BASE + the session tap counter) — never from the
   * poem-deal streams, so deals replay bit-identically whether or not the
   * gun was fired. The gesture is independent of HOLD and KEEP, like the
   * register: a held poem keeps its record through every pass (HOLD
   * carries the standing form untouched), and KEEP banks the form with
   * its record, which re-renders treated. A re-deal deals a plain form —
   * the record simply isn't on it. Refused with no poem standing. One
   * undo step per tap, like every other write to layoutParams. The deal
   * never sets the record — this cycle is the only write site.
   *
   * #2005 — the poles never mix: the gun does not arm on a plate. A plate
   * is the clean pole standing; blasting it would claim plate + raygun on
   * one form, which the document door refuses whole — so the gesture
   * simply does not land on a plate form, the way every refused poem
   * gesture does not land.
   */
  cyclePoemRaygun: () =>
    set((state) => {
      const form = state.layoutParams?.fieldForm;
      if (!form) return {};
      const cur = form.raygun && RAYGUN_MODES.includes(form.raygun.mode) ? RAYGUN_MODES.indexOf(form.raygun.mode) : -1;
      return raygunWrite(state, cur === RAYGUN_MODES.length - 1 ? null : RAYGUN_MODES[cur + 1]);
    }),

  /**
   * #2010 (treatment bus records) — the same write as the cycle, aimed:
   * arm a named mode, or disarm with null. The treatments surface
   * (curator/treatmentsLive.mjs) calls this for arm/disarm so a caller
   * that knows the mode it wants (a doctrine, DAVIS — RAY GUN P5) lands
   * it in ONE tap: one undo step, one seed drawn from the same ray-gun
   * stream, the same plate refusal, the same review supersession. A
   * write that would change nothing (the mode already armed; disarming
   * a plain form; an unknown mode) does not land — no undo entry, no
   * seed drawn. The cycle and this are the record's only write sites.
   */
  setPoemRaygun: (mode) => set((state) => raygunWrite(state, mode)),

  /**
   * #2010 P4 (POEM ↔ LIFE) — arm the standing treatment's meeting with the dish's culture: 'bedrock' (life flows
   * around the words), 'seed' (the garden blooms from them and eats them), or null (none — the poem is a bystander).
   * A record edit on the standing treatment, so it needs one (the family: life is a member of the raygun record);
   * it draws no seed and moves no stamp — the form re-derives exactly. One undo step; a write that changes nothing
   * (no treatment standing, a plate, an unknown value, the value already standing) does not land.
   */
  /**
   * #2010 P5 — hand the stage to a doctrine ('carson' | 'ashworth') or take it back (null). Standing state only —
   * it arms the NEXT deals (landPoem / the CURATOR press); the poem already standing is untouched. No undo step
   * (it is not a document edit), and a write that changes nothing does not land.
   */
  setPoemDoctrine: (id) =>
    set((state) => {
      if (id !== null && !isDoctrine(id)) return {};
      if ((state.poemDoctrine ?? null) === id) return {};
      return { poemDoctrine: id };
    }),

  /**
   * #2010 P5 — call the standing doctrine on the poem standing NOW: arms it (treated, doctrine named in the record).
   * Refuses without a doctrine named, with no poem, a plate, or a HOLD (the callers above this gate decide that);
   * the treated form must pass the same review veto as a deal. One undo step; draws off the tap stream like a tap.
   */
  callPoemDoctrine: (id) =>
    set((state) => {
      const form = state.layoutParams?.fieldForm;
      const which = id ?? state.poemDoctrine;
      if (!form || form.plate || !isDoctrine(which)) return {};
      const tap = state.raygunTap | 0;
      const rng = rngForIndex(state.seed, CH.curate, POEM_RAYGUN_BASE + tap, state.seedOffsets);
      const mode = doctrineMode(which, rng(), form.raygun?.mode ?? null);
      const seed = Math.floor(rng() * 0x100000000) >>> 0;
      const next = {
        ...form,
        raygun: {
          mode,
          seed,
          // #2385 P5 — HYBRID names her move, not the hot/process-first material axes (see doctrineArm).
          ...(which === 'greiman' ? hybridAxes(seed) : { wear: 1, distort: 1 }),
          doctrine: which,
          ...doctrineLayoutAxes(state, which, seed, poemKept(state)), // #2386 P6
          ...(form.raygun?.life ? { life: form.raygun.life } : {}),
        },
      };
      delete next.review;
      try {
        const plainForm = { ...form };
        delete plainForm.raygun;
        const v = reviewLanding(state, { ...state.layoutParams, fieldForm: plainForm }, { stream: `doctrine:${tap}` });
        if (v?.verdict === 'janky') return {};
      } catch {
        return {};
      }
      return {
        ...pushToUndo(state, true),
        layoutParams: { ...state.layoutParams, fieldForm: next },
        raygunTap: tap + 1,
      };
    }),

  setPoemLife: (life) =>
    set((state) => {
      const form = state.layoutParams?.fieldForm;
      if (!form || form.plate || !form.raygun) return {};
      if (life !== null && life !== 'bedrock' && life !== 'seed') return {};
      if ((form.raygun.life ?? null) === life) return {};
      const rest = { ...form.raygun };
      delete rest.life;
      return {
        ...pushToUndo(state, true),
        layoutParams: {
          ...state.layoutParams,
          fieldForm: { ...form, raygun: life ? { ...rest, life } : rest },
        },
      };
    }),

  /** #1918 — KEEP: bank this exact materialized poem into the take. KEEP twice is one keeper. */
  // The bank is document data beside the poem itself (layoutParams.poemKeeps): a take records it (layoutParams
  // is a scene key), the project saves it, and it is re-validated on every read (poemRow.sanitizePoemKeeps).
  // One undo step, like every other write to layoutParams.
  keepPoem: () =>
    set((state) => {
      const form = state.layoutParams?.fieldForm;
      const keeps = state.layoutParams?.poemKeeps;
      if (!form || isPoemKept(keeps, form)) return {};
      return {
        ...pushToUndo(state, true),
        layoutParams: { ...state.layoutParams, poemKeeps: bankPoem(keeps, form) },
      };
    }),

  randomizeParam: (key) =>
    set((state) => {
      const rolled = randomizeKey(key);
      if (rolled === undefined) return {}; // not a randomizable key: refuse, like every other door
      // #1550: the roll lands through the same validating door as every
      // other write — clamped to the document spec and pair-migrated by
      // validateLayoutParams, never written raw. (Before this, a density
      // of 101–120 — legal dice output, illegal document value — sat in
      // layoutParams until some later validated write happened to heal it.)
      const { params } = validateLayoutParams({ [key]: rolled });
      return {
        ...pushToUndo(state, true),
        layoutParams: { ...state.layoutParams, [key]: params[key] },
        voiceMix: null,
        activeVoiceId: null,
      };
    }),

  randomizeUnlocked: () =>
    set((state) => {
      const rp = { ...state.layoutParams };
      let changed = false;
      for (const key of RANDOMIZABLE_KEYS) {
        if (!state.lockedParams[key]) {
          rp[key] = randomizeKey(key);
          changed = true;
        }
      }
      if (!changed) return {};
      // #1550: same law as randomizeParam — the batch lands normalized.
      const { params: rolled } = validateLayoutParams(rp);
      const params = rollPoles(rolled, dieRng, { locked: state.lockedParams });
      return { ...pushToUndo(state, true), layoutParams: params, voiceMix: null, activeVoiceId: null };
    }),

  curateUnlocked: () =>
    set((state) => {
      // The Curator: roll CURATE_CANDIDATES scenes over the unlocked params and
      // keep the engine's pick. No trained engine on file yet -> honest dice
      // roll; the bar says so (see curator/curate.js). Locked params are never
      // touched, same as randomizeUnlocked.
      const curator = getActiveCurator();
      const unlocked = RANDOMIZABLE_KEYS.filter((key) => !state.lockedParams[key]);
      // Everything locked: no-op — no candidate differs from current state, so
      // push no undo entry (same guard as randomizeUnlocked).
      if (unlocked.length === 0) return {};
      // #1857 — D3 (Matt 2026-10-31): the board says which job this press does. On a SETTLED board
      // the press narrows: the funnel advances one notch and the candidates are dealt from inside
      // the narrowed pool (settledFunnel). On any other board the press is today's whole-book roll,
      // exactly as before. The funnel state advances even when the candidates cannot be re-based —
      // REFINE (it mutates the standing piece, whose composition is the anchor, a member of every
      // pool by construction) or a HELD look (a MODE armed, or the composition locked: the same hold
      // lookPass honours — a lock is never stomped) — because the funnel describes the board, and
      // the next free press deals from where it stands.
      const funnel = settledFunnel(state);
      const held = !!state.armedMode || !!state.lockedParams?.composition;
      // #518: every roll comes off one seeded stream keyed by (seed, press #), so presses differ.
      // The stream is deterministic; the PICK is not guaranteed to replay: it also reads the board (the funnel,
      // locks) and anything wall-clock-derived upstream, so a re-press on another machine or session can differ.
      // A take must record the result of a press (Tier D), never re-derive it from (seed, offsets, press #).
      // See docs/K0_TAKE_SEMANTICS.md (wall-clock law, R6).
      const press = state.curatePress | 0;
      const rng = rngForIndex(state.seed, CH.curate, press, state.seedOffsets);
      const candidates = [];
      // #1145 — Davis's primaries: the room's kin_weight scales how many
      // candidates each CURATOR press rolls (unleashed rooms roll more,
      // settled rooms roll fewer). Silence → 1 → yesterday's 8. Deterministic
      // given the same room; a different room is a different deal.
      // #1932 — the tick hears the CURRENT dealt look's family (the look standing as the press
      // begins): the FIELD genre gate decides this press's poem from the room as dealt.
      const tickResult = getDirector().tick({
        feed: loisActivity.snapshot(),
        lookFamily: lookFamilyOf(state.layoutParams.composition),
      });
      const kinWeight = tickResult.gains.kinWeight;
      const candidateCount = Math.max(2, Math.min(16, Math.round(CURATE_CANDIDATES * kinWeight)));
      // #592 — the discrete choices are drawn from a transition chain
      // conditioned on the value that LAST LANDED (the live layoutParams), so
      // presses relate to each other instead of being strangers. Everything
      // else still rolls uniform. Same rng, so the whole press stays one
      // seeded stream and (seed, offsets, press #) still replays exactly.
      let chainFellBack = false;
      // #1144 — REFINE: the artist just kept something and is settling it, so the pool is local mutations of the
      // live values (spread 0.10, locked by Matt 2026-10-11), not fresh dice. Only keys the dice already rolls move; composition
      // and the modifiers are never touched, so a landing cannot leave refine by changing the room. Explore and no
      // phase (null) keep yesterday's whole-range roll exactly.
      const refining = getPhase() === PHASE_REFINE;
      const refineSpread = refining ? DEFAULT_SPREAD : 0;
      for (let n = 0; n < candidateCount; n++) {
        const rp = { ...state.layoutParams };
        // #1857 — settled, exploring, look not held: the candidate is BASED on a look inside the
        // narrowed pool, drawn off the press's own seeded stream. The base deals the composition
        // (membership of a dealt candidate IS its composition — chapterNarrow) and the params the
        // look declares, locked keys excepted; the dice then roll every unlocked key the look does
        // NOT declare. Motion keys always roll: motion is the voice's axis, never taken from a look
        // (the same discipline as lookPass's merge). The taste head still only ranks the finished
        // candidates — it never filters the pool.
        const base = funnel && !refining && !held ? funnel.looks[Math.floor(rng() * funnel.looks.length)] : null;
        if (base) {
          rp.composition = base.id;
          for (const [k, v] of Object.entries(base.params || {})) {
            if (MOTION_KEYS.includes(k) || state.lockedParams[k]) continue;
            rp[k] = v;
          }
        }
        for (const key of unlocked) {
          // #1857 — a key the base look declares (and may speak for: non-motion) keeps the look's word.
          if (base && !MOTION_KEYS.includes(key) && base.params && key in base.params) continue;
          if (refining) {
            rp[key] = mutateKey(key, state.layoutParams[key], rng, refineSpread);
          } else if (hasChain(key)) {
            const step = markovPick(key, state.layoutParams[key], rng);
            if (step.fellBack) chainFellBack = true;
            rp[key] = step.value;
          } else {
            rp[key] = randomizeKey(key, rng);
          }
        }
        candidates.push(rp);
      }
      // #2046 — the standing chapter rides into the pick: taste reads the Book back (curator/curate.js).
      const { index } = pickCurated(candidates, curator, rng, {
        refine: refining,
        chapterId: state.kineticChapterId,
        layers: state.layers,
        scene: liveScene(state), // #2709: taste sees the standing scene, stack and pool
      });
      if (index < 0) return {};
      // #1258: publish the sway from the latest Director tick (the persona
      // picks above ticked during pickCurated) for the top-bar presence mark.
      // Ephemeral module signal, NOT store state (deniability law: she must
      // not appear in state). Written synchronously before the store commit
      // below, so the mark's re-render reads it fresh.
      setSwayMagnitude(swayMagnitude(getDirector().lastSway));
      // PATTERN tracks are curated too, on their own seeded stream keyed by the same (seed, press #): the same press
      // deals the same patterns again. (The taste engine scores layout params, not patterns: this is seeded dice.)
      const pat = rollPatternLayers(
        state.layers,
        'curate',
        rngForIndex(state.seed, CH.curate, press + 0x10000, state.seedOffsets),
        { owner: state.poemDoctrine === 'greiman' ? 'greiman' : null }, // #2385 P5: a standing HYBRID owns GLYPH and TIDES
      );
      // #2709 — MATH tracks are curated too, on their own seeded stream (press + 0x40000): a standing
      // track's chain is dealt fresh from the shared op list. CURATOR never adds one — adding is the
      // chaos roll's, under the deal-freely ruling's one-per-roll cap.
      const mat = rollMathLayers(
        pat.layers,
        'curate',
        rngForIndex(state.seed, CH.curate, press + 0x40000, state.seedOffsets),
      );
      // #1365 Q2 — REFINE varies colour gently around the palette that was kept: a fresh small hue + warmth deal from
      // the ANCHOR on every press (never a walk), on the colour channel keyed by (seed, press #), locked swatches held.
      // Same store update as the layout pick, so one press is still one undo step. Explore never touches it here.
      let colour = {};
      if (refining) {
        const keepCount = (state.keeps?.length ?? 0) + (state.favorites?.length ?? 0);
        const anchor = anchorValid(state.refinePaletteAnchor, state, keepCount)
          ? state.refinePaletteAnchor
          : { paletteId: state.paletteId, overrides: state.paletteOverrides, keepCount };
        const base = resolvePalette(anchor.paletteId, anchor.overrides, state.userPalettes);
        const deal = colorDeal(rngForIndex(state.seed, CH.color, press + 0x20000, state.seedOffsets), refineSpread);
        // The kept palette's swatch weights ride along (#1049 would otherwise drop them for any swatch override and
        // re-derive, which shifts WHICH colours the marks get: a bigger change than the drift itself).
        const overrides = {
          ...(anchor.overrides || {}),
          swatches: nudgeSwatches(base.swatches, deal, state.paletteLocks),
          ...(Array.isArray(base.weights) ? { weights: [...base.weights] } : {}),
        };
        colour = {
          paletteOverrides: overrides,
          refinePaletteAnchor: {
            paletteId: anchor.paletteId,
            overrides: anchor.overrides,
            keepCount,
            lastOverrides: overrides,
          },
        };
      }
      // #1550: the pick lands through the validating door, like every other
      // write of rolled values — candidates are scored as rolled, but what
      // lands is clamped to the document spec and pair-migrated.
      const { params: landedParams } = validateLayoutParams(candidates[index]);
      // #1904 — FIELD: this press is a kinetic book shuffle deal, and the
      // Director tick above already dealt (or declined) a poet. The form is
      // placed off the press's own seeded stream (the colour deal's sub-deal
      // pattern, +0x30000) and rides the landed params in this same commit;
      // a silent deal clears the standing form. #1918: KINETIC presses
      // and the poem row re-deal it too (landPoem); HOLD passes every deal
      // by, this press included.
      // #1905 (S4): the deal reports its stillborn-gate verdict alongside
      // the form; a refusal banks on this commit as fieldGateRefusal (a
      // HOLD pass leaves the record standing, as it leaves the form).
      const { form: fieldDeal, gate: fieldGate } = fieldDealReport(
        tickResult.poet,
        rngForIndex(state.seed, CH.curate, press + 0x30000, state.seedOffsets),
        fieldAspect(state),
      );
      // POLES rides the press on its own seeded stream (+0x50000), so no other draw moves. REFINE keeps what stands.
      const landed = refining
        ? { ...landedParams }
        : {
            ...rollPoles(landedParams, rngForIndex(state.seed, CH.curate, press + 0x50000, state.seedOffsets), {
              locked: state.lockedParams,
            }),
          };
      // #1918 — HOLD: the CURATOR press passes a held poem by (the Director still dealt; the value stands).
      if (poemHeld(state)) landed.fieldForm = state.layoutParams.fieldForm;
      else if (fieldDeal) {
        landed.fieldForm = fieldDeal;
        // #2010 P5 — a standing doctrine arms the press's landing (review-vetoed; see doctrineArm).
        const armed = doctrineArm(state, landed, fieldDeal, POEM_DOCTRINE_PRESS_BASE + press, {
          stream: `press:${press}`,
        });
        if (armed) landed.fieldForm = armed;
      } else delete landed.fieldForm;
      // #2006 slice 1 — the press's landing is shadow-reviewed on this
      // commit (see the fieldReview entry below); slice 3 — a janky
      // press landing is acted on by the ladder in the same commit, on
      // landPoem's terms. The press itself deals off its own stream and
      // does not advance poemDeal — but the ladder's RE-DEAL is a real
      // deal on the poem stream, so when one lands, this commit carries
      // the advanced counter with it (the counter is part of the log).
      let pressReview = poemHeld(state)
        ? (state.fieldReview ?? null)
        : fieldDeal
          ? bankReview(state, landed, { stream: `press:${press}` })
          : null;
      let pressPoemDeal = null;
      if (!poemHeld(state) && fieldDeal && pressReview?.verdict === 'janky') {
        const acted = bankLadder(state, landed, pressReview, {
          redeal: () => {
            const idx = state.poemDeal | 0;
            const poet2 = getDirector().dealPoet({
              fieldRng: rngForIndex(state.seed, CH.curate, POEM_PICK_BASE + idx, state.seedOffsets),
              avoidPieceId: fieldDeal.pieceId,
              lookFamily: lookFamilyOf(landed.composition ?? state.layoutParams.composition),
            });
            if (!poet2) return null;
            const rep2 = fieldDealReport(
              poet2,
              rngForIndex(state.seed, CH.curate, POEM_PLACE_BASE + idx, state.seedOffsets),
              fieldAspect(state),
            );
            return rep2.form ? { form: rep2.form, stream: `poem:${idx}` } : null;
          },
        });
        if (acted) {
          pressReview = acted.record;
          noteLadderActions(fieldDeal, acted); // #2362 slice 1 — LOIS's ladder acts, into the take's action record
          if (acted.redealt) pressPoemDeal = (state.poemDeal | 0) + 1; // a landed re-deal counts, even a cut one
          if (acted.cut) delete landed.fieldForm;
          else if (acted.form) {
            landed.fieldForm = acted.review ? { ...acted.form, review: acted.review } : acted.form;
          } else if (acted.review) landed.fieldForm = { ...landed.fieldForm, review: acted.review };
        }
      }
      return {
        ...(pat.changed || mat.changed ? pushToUndo(state, true, UNDO_KIND_LAYERS) : pushToUndo(state, true)),
        ...(pat.changed || mat.changed ? { layers: mat.changed ? mat.layers : pat.layers } : {}),
        ...colour,
        // #1857 — the advanced funnel commits with the press that advanced it (one undo step, like
        // everything else this press does). No settled board, no field: the press leaves the
        // narrowing record alone.
        ...(funnel ? { kineticNotch: funnel.notch } : {}),
        layoutParams: landed,
        curatePress: press + 1,
        // #2006 slice 3 — present only when the ladder's re-deal landed a
        // form on this press: the poem counter advances with the deal.
        ...(pressPoemDeal != null ? { poemDeal: pressPoemDeal } : {}),
        // Honest flag: if any chain had no row for the current value this press
        // had no memory behind it, and the bar says so.
        curateChainFallback: chainFellBack,
        // #1905 — the gate's last word for this press (HOLD: the record stands).
        fieldGateRefusal: poemHeld(state)
          ? (state.fieldGateRefusal ?? null)
          : fieldGate
            ? { reason: fieldGate.reason, poetId: tickResult.poet.poetId, pieceId: tickResult.poet.pieceId }
            : null,
        // #2006 slice 1 — the press's landing is a fresh stage landing and is
        // shadow-reviewed on this same commit (HOLD: the record stands with
        // the form; a refusal or plain silence banks nothing). The press
        // deals off its own stream (press + 0x30000) and does not advance
        // poemDeal, so the record's stream names the press, not a deal index.
        // Slice 3: pressReview above is that record, ladder-acted when janky.
        fieldReview: pressReview,
      };
    }),

  /**
   * KINETIC button (#942) — naive full re-roll of the recipe. Placeholder
   * until the RULES/WEATHER/HEAT layers land (#943–#945): every tap rolls a
   * fresh seed, palette, composition preset (composition + mode + behave +
   * density/count + the designer's brief), asset pool, FX chain and blend
   * modes, in one atomic store update = one undo entry.
   *
   * Reuses the existing axes rather than inventing new ones: the preset
   * merge respects lockedParams exactly like applyPreset, the pool swap maps
   * through known ids like loadShapeSet, palette overrides clear like
   * setPaletteId (the palette crossfade rides paletteMixSeconds). Behave
   * easing (#722) and the seed phase restart (#710) live in the engine and
   * apply automatically — no special-casing here.
   *
   * UNDO_KIND_LAYERS because the roll touches layer structure (FX effects,
   * blend modes) as well as edit fields; 'layers' entries hold the whole
   * document and always apply on undo (#223).
   */
  kineticRoll: () =>
    set((state) => {
      const undo = pushToUndo(state, true, UNDO_KIND_LAYERS);

      // 1. seed — nonzero uint32. The worker rebuilds placements from it (#710:
      // same seed in → same picture out; the footer shows seed:{hex}).
      let seed = (Math.random() * 0xffffffff) >>> 0;
      if (seed === 0) seed = 1;

      // 2. palette — random id from the full roll pool (#952: all 37 system
      // palettes + saved user palettes), preferably not the current one.
      const paletteId = pickOtherId(paletteRollPoolIds(state.userPalettes), state.paletteId);

      // 3. composition — random preset (carries composition + mode + behave +
      // density/count), preferably a different composition; locked params hold.
      // #964: an armed MODE keeps the composition and pins the mode instead of
      // dealing a fresh preset — the roll reworks everything else.
      let merged;
      if (state.armedMode) {
        merged = { ...state.layoutParams };
      } else {
        const preset = pickOtherPreset(COMPOSITION_PRESETS, state.layoutParams.composition);
        merged = { ...state.layoutParams, composition: preset.id };
        for (const [k, v] of Object.entries(preset.params)) {
          if (!state.lockedParams[k] && merged[k] !== v) merged[k] = v;
        }
        // #2770 OV1: overprint is the dealt Look's alone — a roll that deals
        // past NEO BRUTALISM removes the mode it left standing, or the
        // multiply print lands on whatever ground this roll dealt and a
        // dark palette comes out a dead frame (#1107). A locked key survives.
        for (const k of [...OVERLAP_KEYS, ...POLES_KEYS, ...DRIP_KEYS]) {
          if (!(k in preset.params) && !state.lockedParams[k]) delete merged[k];
        }
        // The same reset law, completed on the roll road: scanography keys
        // the dealt preset does not declare are removed (#2252 — applyPreset
        // and lookPass already do this), and accumulation keys it does not
        // declare return to defaults (#2102). A roll that deals past a Look
        // that armed them must not inherit them. Locked keys survive.
        for (const k of SCANO_KEYS) {
          if (!(k in preset.params) && !state.lockedParams[k]) delete merged[k];
        }
        for (const k of ACCUM_KEYS) {
          if (!(k in preset.params) && !state.lockedParams[k]) merged[k] = DEFAULT_LAYOUT_PARAMS[k];
        }
      }
      // #1107: a tiny dealt scale deals marks too small to carry a frame —
      // the roll lifts it (fx/rollSafety.js, cause 4). A locked scale wins,
      // and an armed mode keeps the standing params untouched.
      if (!state.armedMode && !state.lockedParams.scale) merged.scale = rollScale(merged.scale);
      // #964: pin the armed roll scope over whatever the roll dealt.
      merged = withLayoutLaw(pinRollScope(merged, state.armedMode, state.armedMotion), state.lockedParams);

      // 4. assets — #1767: a mixed-family pool dealt from the WHOLE library (+ the artist's imports), not one of the
      // 19 shape sets (49 of 295 assets). Same size as a set, so density/count behave as before (state/rollPool.mjs).
      // #1944 — a standing kit triad deals the pool when one is set (a kit that deals nothing falls back to today's deal,
      // and the reason lands in `kitNote`); with no triad this line is exactly as before.
      let kitNote = null;
      const chaosRecords = dealRecordsFor(state);
      // teamLab TL7.2 (#2750) — a press made while a chapter stands leans its deal toward that chapter's material, by the season; else null
      const dealLean = seasonDealLean(state.kineticChapterId);
      const triad = kitsById(state.kitTriad, state.kits);
      let chaosIds = null;
      if (triad.length) {
        const deal = dealKitTriad(triad, Math.floor(dieRng() * 0x100000000), {
          records: kitContextFor(state)().descriptors,
          lean: dealLean && leanById(chaosRecords, dealLean),
        });
        if (deal.ids.length) chaosIds = deal.ids;
        kitNote = deal.notes.length ? kitNoteText(deal.notes, triad) : null;
      }
      const chaosPool = chaosIds || dealMixedPool(chaosRecords, dieRng, dealLean).ids;
      // #2108 — the CONSTRUCTS gate: on, a pool dealt from the whole library is led by a style's house constructs.
      const enabledAssets = poolToEnabled(state.constructLead ? leadWithConstructs(chaosPool) : chaosPool);

      // 5. FX + blend — one FX layer, 0–3 random menu effects with default
      // params; content layers get a random blend mode. Never strands the
      // project: an empty shape-set mapping keeps the current pool.
      let layers = state.layers;
      let fxLayer = layers.find(isFxLayer);
      let selectedFxLayerId = state.selectedFxLayerId;
      if (!fxLayer && !isTapeFull(state)) {
        // Layer id derives from the roll's own seed — unique per roll, no wall
        // clock (layoutSlice is a must-loop performer per #806).
        fxLayer = {
          id: `fx-${seed.toString(36)}`,
          name: `FX ${layers.filter(isFxLayer).length + 1}`,
          type: 'fx',
          visible: true,
          effects: [],
          layerBlendMode: 'normal',
          layerOpacity: 1,
        };
        layers = [...layers, fxLayer];
        selectedFxLayerId = fxLayer.id;
      }
      const fxKinds = shuffle(rollFxKinds(FX_MENU_KINDS)).slice(0, die(4)); // #1107: never INVERT in a roll
      const effects = bloomBeforeHalo(fxKinds.map((kind) => ({ kind, params: rollFxParams(kind) }))); // #2737: bloom before halo; ... and a gentle HAZE
      // The LOWEST content layer composites over the bare canvas background, so it has nothing to blend
      // with and stays normal (fx/rollSafety.js says why, with the measurements).
      const bottomContent = layers.find((l) => !isFxLayer(l) && !isMathLayer(l));
      layers = layers.map((l) => {
        if (fxLayer && l.id === fxLayer.id) return { ...l, effects };
        if (!isFxLayer(l)) return { ...l, layerBlendMode: rollBlend(l === bottomContent, () => pick(BLEND_MODES)) };
        return l;
      });

      // PATTERN tracks are dealt too, from a stream derived from this roll's seed (so a roll stays one seeded event),
      // and with none on the page a chaos roll may add one (patternRoll.js).
      layers = rollPatternLayers(layers, 'chaos', mkRng((seed ^ 0x51ed270b) >>> 0 || 1), {
        canAdd: !isTapeFull({ ...state, layers }),
        makeId: () => `pt-${seed.toString(36)}`,
        owner: state.poemDoctrine === 'greiman' ? 'greiman' : null, // #2385 P5: a standing HYBRID owns GLYPH and TIDES
      }).layers;

      // #2709 — MATH tracks are dealt too, from their own stream off this roll's seed (deal freely,
      // Matt's ruling 2026-12-09): a standing track's chain is dealt fresh, and on some rolls one is
      // added when none stands (fx/mathRoll.mjs holds the chance and the caps).
      layers = rollMathLayers(layers, 'chaos', mkRng((seed ^ 0x27d4eb2f) >>> 0 || 1), {
        canAdd: !isTapeFull({ ...state, layers }),
        makeId: () => `mt-${seed.toString(36)}`,
      }).layers;

      // #2709 — the creature citizen's family, when the artist set one, is re-dealt with the pool
      // (its own stream off the roll's seed). Enablement is never written here: creatures are never
      // turned on by a roll.
      const fam = rollCreatureFamily(state, mkRng((seed ^ 0x85ebca6b) >>> 0 || 1));

      // #1918 ruling 1 — every KINETIC press re-deals the poem (HOLD passes it by).
      // #2006 — the roll commits a fresh seed and pool in this same commit, so
      // the shadow review measures the landing under the commit's own seed and
      // pool, not the standing state's.
      const poem = landPoem(state, merged, {
        buildSeed: seed,
        buildEnabledAssets: Object.keys(enabledAssets).length ? enabledAssets : state.enabledAssets,
      });
      // #2037 — the press rolls for a birth too, read from the standing stage as the press began;
      // a born child's tile stands enabled over the pool this roll dealt.
      const finalEnabled = Object.keys(enabledAssets).length ? enabledAssets : state.enabledAssets;
      // #2544 — the roll deals creatures and construct recipes into the mix too (always in the mix):
      // their tiles stand enabled over the pool this roll dealt, and the birth below reads the stage
      // with the dealt creatures already standing, so its child is kin to them, never their duplicate.
      const deal = landStageDeal(state, finalEnabled);
      const birth = landBirth(
        deal.stageBirths ? { ...state, stageBirths: deal.stageBirths } : state,
        deal.enabledAssets || finalEnabled,
      );
      // teamLab TL4.4 (#2745) — a standing TRAILS amount is re-dealt, on its own stream off this roll's seed (it draws
      // no die). TRAILS off / locked is returned untouched, so every old roll is byte-identical (state/trailRoll.mjs).
      const trail = rollTrailsParams(poem.layoutParams, 'chaos', mkRng((seed ^ 0x7a3f1c5d) >>> 0 || 1), {
        locked: state.lockedParams,
      });
      return {
        ...undo,
        seed,
        paletteId,
        paletteOverrides: null,
        paletteLocks: {},
        paletteChosen: false, // #1365 — the roll picked this palette, not the artist
        // POLES: its own stream off this roll's seed, like the trails above, so no other draw moves.
        layoutParams: rollPoles(trail.layoutParams, mkRng((seed ^ 0x3c6ef372) >>> 0 || 1), {
          locked: state.lockedParams,
        }),
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: poem.fieldReview,
        enabledAssets: deal.enabledAssets || finalEnabled,
        ...(fam ? { assetOptions: fam.assetOptions } : {}),
        stageDealPress: deal.stageDealPress,
        ...(deal.constructRecords ? { constructRecords: deal.constructRecords } : {}),
        ...(deal.stageBirths ? { stageBirths: deal.stageBirths } : {}),
        kineticBirthPress: birth.kineticBirthPress,
        ...(birth.stageBirths ? { stageBirths: birth.stageBirths, enabledAssets: birth.enabledAssets } : {}),
        kitNote, // #1944 — a kit that dealt nothing is named, never a silent mixed deal
        layers,
        selectedFxLayerId,
        voiceMix: null,
        activeVoiceId: null,
        // #1855 — CHAOS is the escape hatch out of the book: the standing piece after a chaos roll was
        // dealt from no chapter, so no chapter stands (the session coverage ledger keeps its history).
        kineticChapterId: null,
        kineticLanding: null,
        // #2104 — CHAOS clears the world with the chapter (ruling 7): the stage stands world-less
        // (today exactly) until the next landing deals one.
        world: null,
        // #1856 — and the escape closes the standing round, unsettled if it never settled (roundTable).
        kineticRound: closeStandingRound(state, 'chaos'),
        // #1857 — CHAOS leaves the book, so the narrowing leaves with it (D3's implicit widening).
        kineticNotch: null,
      };
    }),

  /**
   * #1772 — KINETIC LOOK pass (tap 1 of the sweep): a fresh Look from the 64 + a pool coherent with its pairing.
   * Structure and shapes move; motion, palette and seed hold. One undo step. Pure logic: state/kineticSweep.mjs.
   * #1855 — the pass is a chapter landing (BOOK S2): the look and its pool come from the one chapter the
   * flip walked to, inside the scope ceiling — never from the whole library at once.
   */
  kineticLookPass: () =>
    set((state) => {
      // #1855 — a cold tap is a landing: the flip walks the spine and this pass deals inside the one
      // chapter it lands in (scopedChapterLook). The chapter state rides in the same store update, so a
      // tap stays one undo step (#1772's law) and the record can never disagree with the deal.
      const { r, landing, visits, world } = scopedChapterLook(state);
      // PATTERN tracks are structure too: a new tessellation of the same kind (what the retired RULES pass dealt).
      // The entry is a whole-document one when a track moved, an edit one otherwise.
      const pat = rollPatternLayers(state.layers, 'rules', mkRng(die(0x7fffffff) || 1));
      // #2709 — MATH tracks are structure too: the standing chain's settings are re-stepped (the
      // rules deal in fx/mathRoll.mjs). Adding is the chaos roll's alone. The stream is a pure
      // function of (seed, stageDealPress) — the #2037 birth-die pattern — so it consumes none of
      // this pass's dice: the poem landing and the stage deal below draw exactly what they drew
      // before this wiring.
      const mat = rollMathLayers(
        pat.layers,
        'rules',
        mkRng(((state.seed ^ 0x3c6ef372) + Math.imul(state.stageDealPress + 1, 0x9e3779b9)) >>> 0 || 1),
      );
      // #2709 — the creature citizen's family, when the artist set one, is re-dealt with the pool
      // this pass deals. Enablement is never written here. Same stream law as the math deal above.
      const fam = rollCreatureFamily(
        state,
        mkRng(((state.seed ^ 0xda3e7b19) + Math.imul(state.stageDealPress + 1, 0x9e3779b9)) >>> 0 || 1),
      );
      // #2006 — the flip commits the chapter's pool in this same commit; the
      // shadow review measures the landing in that pool, not the standing one.
      const poem = landPoem(state, r.layoutParams, {
        buildEnabledAssets: Object.keys(r.enabledAssets).length ? r.enabledAssets : state.enabledAssets,
      }); // #1918 ruling 1 — the press re-deals the poem
      const next = {
        ...(pat.changed || mat.changed ? pushToUndo(state, true, UNDO_KIND_LAYERS) : pushToUndo(state, true)),
        ...(pat.changed || mat.changed ? { layers: mat.changed ? mat.layers : pat.layers } : {}),
        ...(fam ? { assetOptions: fam.assetOptions } : {}),
        layoutParams: poem.layoutParams,
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: poem.fieldReview,
        enabledAssets: Object.keys(r.enabledAssets).length ? r.enabledAssets : state.enabledAssets,
        kitNote: r.kitNotes ? kitNoteText(r.kitNotes, kitsById(state.kitTriad, state.kits)) : null, // #1944
        voiceMix: null,
        activeVoiceId: null,
        kineticChapterId: landing.chapterId,
        kineticChapterVisits: visits,
        kineticLanding: landing,
        // #2104 step 2 — the world the landing dealt stands with the chapter.
        world,
        // #1856 — a fresh flip is the settled round's only honest exit: it closes (via 'flip') in the
        // same update, and the closed record stays inspectable until the next voice pass opens a round.
        kineticRound: closeStandingRound(state, 'flip'),
        // #1857 — the flip ends the settled board, so its narrowing ends with it (D3: widening is
        // implicit in the exits; the next settled round opens a fresh funnel at notch 0).
        kineticNotch: null,
      };
      // #2544 — the pass deals creatures and construct recipes into the mix too (always in the mix):
      // their tiles stand enabled over the pool this pass dealt.
      const passEnabled = Object.keys(r.enabledAssets).length ? r.enabledAssets : state.enabledAssets;
      const deal = landStageDeal(state, passEnabled);
      next.stageDealPress = deal.stageDealPress;
      if (deal.constructRecords) next.constructRecords = deal.constructRecords;
      if (deal.stageBirths) next.stageBirths = deal.stageBirths;
      if (deal.enabledAssets) next.enabledAssets = deal.enabledAssets;
      // #2037 — the press rolls for a birth too, read from the standing stage as the press began;
      // a born child's tile stands enabled over the pool this pass dealt (the dealt creatures above
      // already stand in that reading, so the child is kin to them, never their duplicate).
      const birth = landBirth(
        deal.stageBirths ? { ...state, stageBirths: deal.stageBirths } : state,
        deal.enabledAssets || passEnabled,
      );
      next.kineticBirthPress = birth.kineticBirthPress;
      if (birth.stageBirths) {
        next.stageBirths = birth.stageBirths;
        next.enabledAssets = birth.enabledAssets;
      }
      if (poem.layoutParams.mode === 'ca' && !state.caGrid) next.caGrid = createGrid(40, 28, state.seed);
      return next;
    }),

  /**
   * #1772 — KINETIC VOICE pass (tap 2): a fresh voice from the 64-voice deck over the standing look. Motion + palette
   * move, and the glow only when the voice declares accumulation (#1768). Structure and the pool hold. One undo step.
   */
  kineticVoicePass: () => {
    // #1856 — if LOIS spends his cut at this commit, the feed notes it AFTER the store update lands:
    // the kill's own redeal changes the composition, and the feed's seed watcher would clear a flag
    // set inside the updater as if a fresh frame had arrived. Post-commit, the CUT flag stands until
    // the next roll or seed change (loisActivity.noteCut, frameKept's lifecycle).
    let spentCut = false;
    let spentCutInfo = null; // #1858: the cut's chapter + killed look, for the grudge tally's genre
    set((state) => {
      // #1855 — a warm tap stays inside the standing chapter: its voices ∩ the scope deck (scopedChapterVoices).
      const r = voicePass(state, dieRng, { deck: scopedChapterVoices(state) });
      // The air moves with the costume (what the retired WEATHER pass dealt): PATTERN tracks drift and mix over the
      // same picture, and the chiaroscuro sun, if it is out, moves to a new position and intensity. Off stays off.
      const pat = rollPatternLayers(state.layers, 'weather', mkRng(die(0x7fffffff) || 1));
      const light = state.light
        ? sanitizeLight({
            ...state.light,
            x: -500 + die(2001),
            y: -500 + die(1701),
            intensity: 0.3 + dieRng() * 0.7,
            ambient: 0.2 + dieRng() * 0.5,
          })
        : state.light;
      // #2709 — MATH tracks breathe with the weather too: the standing chain's settings drift a
      // little (the weather deal in fx/mathRoll.mjs). The stream is a pure function of (seed,
      // kineticBirthPress) — the #2037 birth-die pattern — so it consumes none of this pass's
      // dice: the round and the poem landing below draw exactly what they drew before this wiring.
      const mat = rollMathLayers(
        pat.layers,
        'weather',
        mkRng(((state.seed ^ 0x51ed270b) + Math.imul(state.kineticBirthPress + 1, 0x9e3779b9)) >>> 0 || 1),
      );
      // #1856 — the deal is complete, so the table sits in this same update (runRound): open, LOIS's
      // slot, his spend (D2: kill, redeal from the chapter deck minus the killed look) or his pass,
      // and the automatic settle (D4). A kill's redeal overrides the layout and pool below.
      const round = runRound(state, r);
      spentCut = round.cut;
      if (round.kineticRound?.cut)
        spentCutInfo = {
          chapterId: round.kineticRound.chapterId,
          lookId: round.kineticRound.cut.before?.lookId ?? null,
        };
      // #1857 — the narrowing rides beside the round: a NEW settled round opens a fresh narrowing at
      // notch 0; an absorbed warm tap (runRound returned the standing record itself) or no round at
      // all leaves the standing narrowing exactly as it was — narrowing reads the settled board, it
      // never reopens a round (S3's absorb law, unchanged).
      const kineticNotch =
        round.kineticRound && round.kineticRound !== state.kineticRound
          ? notchForRound(round.kineticRound)
          : state.kineticNotch;
      // #2006 — a LOIS cut's redeal commits its own pool in this same commit;
      // the shadow review measures the landing in the pool that lands.
      const poem = landPoem(state, round.layoutParams ?? r.layoutParams, {
        buildEnabledAssets: round.enabledAssets ?? state.enabledAssets,
      }); // #1918 ruling 1
      // #2037 — the press rolls for a birth too, read from the standing stage as the press began;
      // a born child's tile stands enabled over the pool that lands (the cut's redeal pool when
      // LOIS spent, else the standing pool this pass holds).
      const birth = landBirth(state, round.enabledAssets ?? state.enabledAssets);
      // teamLab TL4.4 (#2745) — the costume drifts a standing TRAILS amount a little (state/trailRoll.mjs); off / locked
      // is returned untouched. The stream is a pure function of (seed, kineticBirthPress): this pass's dice are not drawn.
      const trail = rollTrailsParams(
        poem.layoutParams,
        'weather',
        mkRng(((state.seed ^ 0x7a3f1c5d) + Math.imul(state.kineticBirthPress + 1, 0x9e3779b9)) >>> 0 || 1),
        { locked: state.lockedParams },
      );
      return {
        ...(pat.changed || mat.changed ? pushToUndo(state, true, UNDO_KIND_LAYERS) : pushToUndo(state, true)),
        ...(pat.changed || mat.changed ? { layers: mat.changed ? mat.layers : pat.layers } : {}),
        light,
        layoutParams: trail.layoutParams,
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: poem.fieldReview,
        paletteId: r.paletteId,
        paletteOverrides: r.paletteOverrides,
        paletteLocks: {},
        paletteChosen: false, // #1365 — the roll picked this palette, not the artist
        ...(round.enabledAssets ? { enabledAssets: round.enabledAssets } : {}),
        kineticBirthPress: birth.kineticBirthPress,
        ...(birth.stageBirths ? { stageBirths: birth.stageBirths, enabledAssets: birth.enabledAssets } : {}),
        kineticVoiceId: r.voiceId,
        kineticRound: round.kineticRound,
        kineticNotch,
        voiceMix: null,
        activeVoiceId: null,
      };
    });
    if (spentCut) {
      loisActivity.noteCut();
      // #1858 — the grudge tallies the same spend, by the killed look's
      // genre. Post-commit like the flag: the tally is a record of the
      // spend, and the redeal's own churn must not rewrite it.
      if (spentCutInfo) loisGrudge.noteCut(spentCutInfo);
    }
  },

  /**
   * #1772 — the START pill's WEAK / MED launch opener: one look pass and one voice pass under that state's decks, in
   * ONE store update — one undo entry, so a restored project stays one Ctrl+Z away (#33, #946).
   */
  kineticOpenPass: () =>
    set((state) => {
      const look = scopedLook(state);
      const mid = { ...state, layoutParams: look.layoutParams };
      const voice = voicePass(mid, dieRng, { deck: scopeDecks(state.startupMode).voices });
      return {
        ...pushToUndo(state, true),
        layoutParams: voice.layoutParams,
        enabledAssets: Object.keys(look.enabledAssets).length ? look.enabledAssets : state.enabledAssets,
        kitNote: look.kitNotes ? kitNoteText(look.kitNotes, kitsById(state.kitTriad, state.kits)) : null, // #1944
        paletteId: voice.paletteId,
        paletteOverrides: voice.paletteOverrides,
        paletteLocks: {},
        paletteChosen: false,
        kineticVoiceId: voice.voiceId,
        voiceMix: null,
        activeVoiceId: null,
        // #1855 — the launch opener deals the whole book, not a chapter: no chapter stands after it
        // (the first cold KINETIC tap walks and lands). The coverage ledger keeps its session history.
        kineticChapterId: null,
        kineticLanding: null,
        // #2104 — the opener clears the world with the chapter (ruling 7), like CHAOS.
        world: null,
        // #1856 — leaving the book through the opener closes the standing round (via 'opener').
        kineticRound: closeStandingRound(state, 'opener'),
        // #1857 — the opener deals the whole book: no board stands, so no narrowing stands (D3).
        kineticNotch: null,
      };
    }),

  /**
   * #1772 — KINETIC CURATOR pass (tap 3+): Davis weighs the piece as it stands against a few capped nudges
   * (≤ NUDGE_MAX_KEYS params, each ≤ the spread of its dice range) and keeps one. Keeping the standing piece is a
   * real outcome: no change, no undo entry, and `kineticNudge.moves` reads empty. The record is the backstage signal.
   * #2452 — the cap scales with the run's standing heat (shownHeat: the button published this tap's post-route
   * heat before dispatching the pass), and at/above the CHAOS line the curator may not keep.
   */
  kineticCuratorPass: () =>
    set((state) => {
      const curator = getActiveCurator();
      const r = curatorPass(state, curator, dieRng, pickCurated, { heat: shownHeat() });
      // #2707 — then the stack, with that layout: one effect may give way to one this taste scores clearly higher.
      const { bar, bpm } = getMusicalTime();
      const mine = swapLedger.read(bar);
      const swapped = mine.open
        ? swapPass({
            layers: state.layers,
            layoutParams: r.layoutParams ?? state.layoutParams,
            scene: liveScene(state),
            curator,
            isTheirs: mine.isTheirs,
            isRefused: mine.isRefused,
          })
        : null;
      if (swapped) {
        swapLedger.swapped(swapped.swap, bar);
        crossInOneBeat(swapped.layers, bpm);
      }
      const kineticNudge = {
        curator: curator?.name ?? null,
        index: r.index,
        moves: r.moves,
        ...(swapped ? { swap: swapped.swap } : {}),
      };
      // #1856 — a warm tap lands on the table and is absorbed (roundTable.absorbWarmTap): the settled
      // round is the board this pass plays on, and the record provably does not move.
      const kineticRound = state.kineticRound ? absorbWarmTap(state.kineticRound) : state.kineticRound;
      // #1918 ruling 1 — the poem re-deals even when Davis keeps the piece. A held poem stands, and a
      // kept piece under a held poem is still a true pass: no change, no undo entry (#1772).
      const poem = landPoem(state, r.layoutParams ?? state.layoutParams);
      const poemMoved = !Object.is(poem.layoutParams.fieldForm, state.layoutParams.fieldForm);
      // #2037 — the press rolls for a birth too, read from the standing stage as the press began.
      // A birth is a real change to the stage, so a press that would otherwise be a true pass
      // takes the full commit below when one lands.
      const birth = landBirth(state, state.enabledAssets);
      if (!r.layoutParams && !poemMoved && !birth.stageBirths && !swapped)
        return {
          kineticNudge,
          kineticRound,
          poemDeal: poem.poemDeal,
          fieldGateRefusal: poem.fieldGateRefusal,
          fieldReview: poem.fieldReview,
          kineticBirthPress: birth.kineticBirthPress,
        };
      return {
        ...(swapped ? pushToUndo(state, true, UNDO_KIND_LAYERS) : pushToUndo(state, true)),
        ...(swapped ? { layers: swapped.layers } : {}),
        layoutParams: poem.layoutParams,
        poemDeal: poem.poemDeal,
        fieldGateRefusal: poem.fieldGateRefusal,
        fieldReview: poem.fieldReview,
        kineticNudge,
        kineticRound,
        kineticBirthPress: birth.kineticBirthPress,
        ...(birth.stageBirths ? { stageBirths: birth.stageBirths, enabledAssets: birth.enabledAssets } : {}),
        // only a real nudge ends the running voice MIX — a poem-only re-deal is no voice axis
        ...(r.layoutParams ? { voiceMix: null, activeVoiceId: null } : {}),
      };
    }),

  // Entries are tagged with the layerId they were captured for (#92) and the
  // stack is shared across layers (never reset on switch). An 'edit' entry
  // only ever applies when its layer is active — otherwise it would restore
  // one layer's values onto a different layer, which is the exact corruption
  // this is guarding against. A mismatched top entry means "nothing to
  // undo/redo for this layer right now" — no-op, no pop. 'layers' entries
  // (layer structure actions, #223) always apply: they hold the whole
  // pre-action document, so every layer's content lands back on its own
  // layer and the structure comes with it.
  undo: () =>
    set((state) => {
      if (state.historyUndoStack.length === 0) return {};
      const previous = state.historyUndoStack[state.historyUndoStack.length - 1];
      if (!entryApplies(previous, state.activeLayerId)) return {};
      const current = captureUndoEntry(state, previous.kind, sceneSnapshotFor(state, previous.kind));
      // #1590: a 'shelf' entry restores the shelf only (a fill touched
      // nothing else) and re-persists its three storage keys.
      if (previous.kind === UNDO_KIND_SHELF) {
        const shelfBack = shelfRestoreFields(previous);
        persistShelfRestore(shelfBack);
        return {
          ...shelfBack,
          historyUndoStack: state.historyUndoStack.slice(0, -1),
          historyRedoStack: trimUndoStack([...state.historyRedoStack, current]),
        };
      }
      // #2322 — a 'scene' entry (a recipe applied) restores the whole scene it saved, never the rig.
      const restore =
        previous.kind === UNDO_KIND_SCENE
          ? sceneRestoreFields(previous, state)
          : previous.kind === UNDO_KIND_LAYERS
            ? { ...editRestoreFields(previous), ...layersRestoreFields(previous) }
            : editRestoreFields(previous);
      // #2707 — undoing a swap is the artist's word on it, unless the dead-frame guard did the undoing
      if (restore.layers)
        swapLedger.undid(state.layers, restore.layers, getMusicalTime().bar, loisActivity.isMachine());
      return {
        ...restore,
        historyUndoStack: state.historyUndoStack.slice(0, -1),
        historyRedoStack: trimUndoStack([...state.historyRedoStack, current]),
        // #107 §7: an in-flight morph's rAF loop calls setLayoutParams every
        // frame from its own morphFrom/morphTo/morphStart — left running, it
        // would overwrite what undo just restored within one frame. Cancel it.
        morphing: false,
        morphFrom: null,
        morphTo: null,
        ...dropPersonaMix(state),
      };
    }),

  redo: () =>
    set((state) => {
      if (state.historyRedoStack.length === 0) return {};
      const next = state.historyRedoStack[state.historyRedoStack.length - 1];
      if (!entryApplies(next, state.activeLayerId)) return {};
      const current = captureUndoEntry(state, next.kind, sceneSnapshotFor(state, next.kind));
      // #1590: the shelf half of undo, mirrored.
      if (next.kind === UNDO_KIND_SHELF) {
        const shelfFwd = shelfRestoreFields(next);
        persistShelfRestore(shelfFwd);
        return {
          ...shelfFwd,
          historyUndoStack: trimUndoStack([...state.historyUndoStack, current]),
          historyRedoStack: state.historyRedoStack.slice(0, -1),
        };
      }
      const restore =
        next.kind === UNDO_KIND_SCENE
          ? sceneRestoreFields(next, state)
          : next.kind === UNDO_KIND_LAYERS
            ? { ...editRestoreFields(next), ...layersRestoreFields(next) }
            : editRestoreFields(next);
      return {
        ...restore,
        historyUndoStack: trimUndoStack([...state.historyUndoStack, current]),
        historyRedoStack: state.historyRedoStack.slice(0, -1),
        // #107 §7: same in-flight-morph cancellation as undo() above.
        morphing: false,
        morphFrom: null,
        morphTo: null,
        ...dropPersonaMix(state),
      };
    }),
});
