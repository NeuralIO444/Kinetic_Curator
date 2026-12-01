// state/stageKineticDeal.mjs — #2544: the stage KINETIC press deals creatures and construct recipes.
//
// Until now the wide-deal engines (deal/kineticEngine.mjs) ran only in the WetLab strips; the stage's own
// KINETIC buttons kept their store actions (the engine's header said so, "until Matt orders a change").
// Matt's order is issue #2544 (2026-11-26), with two rulings the same day:
//   - the landing is (a) JOINS THE ROLL: a pool-dealing press (the LOOK pass, the CHAOS roll) re-rolls the
//     stage with the dealt creatures and construct recipes in the mix. Auto-apply and pick-strip landings
//     were declined, not deferred.
//   - ALWAYS IN THE MIX: the deal is not gated — not behind the CONSTRUCTS chip (which keeps its own
//     pool-leading behaviour, untouched) and not behind any other switch. Every pool-dealing press deals.
//
// This module is the pure core; state/slices/layoutSlice.js holds the store wrapper (landStageDeal,
// landBirth's sibling). Given the standing state, this press's number and the enabled map the press is
// about to commit, it runs the engines over the creature and construct adapters with the stage's own
// context and returns what landed — or null when nothing did, so the commit is exactly the press as it
// was (the empty-hand law: a library with no dealable creatures and no style in play deals assets exactly
// as before). No store, no clock, no Math.random, and it never touches the press's rng: a hand is a pure
// function of (standing seed, press number, context), like every KIN pass.
//
// What landing means, mechanically:
//   - a dealt creature stands as a STAGE BIRTH (state.stageBirths, #2037's channel): its tile is built the
//     bank's way (creatureTile over the founder skeleton of its kin) and enabled over the pool the press
//     dealt. It is NOT banked — banking stays the artist's keep, through the same door a born child's keep
//     uses (bankStageBirths; the wrapper notes each dealt creature to the standing take through
//     birthRecord's tap, via 'deal', so a kept take banks it with the take's other births).
//   - a dealt construct recipe is assembled and BANKED (state.constructRecords, through bankConstructRecord
//     — the construct bank's own door: its cap and drop-oldest law, constructs-spec §5), and its tile is
//     enabled over the pool: poolWithConstructs (engine/constructPool.js) draws banked tiles into the stage
//     pool, so a banked construct is a pool citizen the roll can place. A recipe already banked banks
//     nothing new; its tile still joins the roll.
//   - a creature already standing (banked, or stage-born from an earlier press) is never dealt twice.
//
//   - #2613 adds a third stratum, beasts (deal/beastAdapter.mjs): at most one per press, same laws — a stage
//     birth { beast, tile } (no creature record), never dealt twice, a banked beast re-enabled not re-dealt.
//
// The scope mapping (issue #2544 item 4 — deliberate, pinned in the selfcheck):
//   - creatures take the stage's own scope (state.startupMode): the creature adapter's ladder IS the
//     stage's ladder (OFF → WEAK → MED → KOZ, ruling Q1 in deal/creatureAdapter.mjs), sanitized through
//     the adapter, so an unknown stage scope falls to the adapter's default exactly as the WetLab's does.
//   - constructs take ANY at every stage scope: the construct ladder names STYLES and the stage pill names
//     widths — there is no honest width→style mapping, so the deal picks a style in play by its own
//     seeded hash, as the ANY scope does in the WetLab.
// #2551 (the T2 pattern, extended): a caller may hand in `orderScorers` — one earned-in XGBoost
// ordering head per stratum (curator/tasteHead.js makeKDealScorers, built from the loaded taste).
// A stratum with a scorer lands in the head's order: every landed candidate is scored over its
// own descriptors (curator/kDealFeatures.mjs), stamped with the T2 trio ({ xgbScore, tasteVersion,
// headKind } — the stamp rides the record into the take's birth log, and the banks' sanitize
// doors drop it when the record is banked in earnest), and the hand is re-ranked within its
// stratum only, ties falling to deal order. Ordering is advisory and pure: the same candidates
// land, with the same tiles — creature tiles are still BUILT in deal order, because a tile is
// derived from the kin standing when its creature lands; only the landed order changes. A
// stratum with no scorer (no head, or a head below the A2 earn-in bar — makeKDealScorers
// returns null whole when neither stratum earned in) lands exactly as it did before #2551,
// byte for byte.
import { press as kineticPress, sanitizeScope } from '../deal/kineticEngine.mjs';
import { creatureAdapter } from '../deal/creatureAdapter.mjs';
import { constructAdapter, assembleCandidate, CONSTRUCT_ANY } from '../deal/constructAdapter.mjs';
import { dealLibrary, sanitizePress } from '../panels/wetLabDeal.mjs';
import { ASSETS } from '../data/assets/index.js';
import { creatureTile, skeletonFounder } from '../engine/creatureAssembler.js';
import { capStageBirths } from '../engine/kineticBirths.mjs'; // #2615
import { isBirthTapLive, heldBirthIds } from '../curator/birthRecord.mjs'; // #2615
import { bankConstructRecord, constructTileId } from '../engine/constructAssembler.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { CONSTRUCT_STYLE_IDS, constructVocabularyIds } from '../engine/constructRules.js';
import { beastAdapter, BEAST_DEFAULT_SCOPE } from '../deal/beastAdapter.mjs';
import { beastTile } from '../engine/beastTile.js';
import { poolBeasts } from '../panels/beastDeal.mjs';
import { u01, pickIndex } from '../deal/dealKey.mjs';

/** #2613 — the most beasts one press deals. A Choice for Matt: modest, one animal per press. */
export const STAGE_BEAST_PER_PRESS = 1;
/** #2613 — the beast stratum deals at the adapter's quietest stray (the ASSEMBLE A BEAST button's own). A Choice for Matt. */
export const STAGE_BEAST_SCOPE = BEAST_DEFAULT_SCOPE;
/** #2613 — when a banked beast stands, the press re-enables it instead of dealing fresh this often (seeded per press). A Choice for Matt. */
export const STAGE_BEAST_REENABLE_RATE = 0.5;

/** The adapters' scopes for one stage press, from the stage's width pill (see the header: the mapping). */
export function stageDealScopes(startupMode) {
  return { creatureScope: sanitizeScope(creatureAdapter, startupMode), constructScope: CONSTRUCT_ANY };
}

/**
 * #2614 — the construct stratum's fallback shelf (Matt's ruling, 2026-11-30): with the WetLab shape shelf
 * empty, the stage deals from the standing Look's first Canon style — the CONSTRUCTS chip's own style rule
 * (kineticSweep: `look.styles[0]`, engine/constructLead.js leadWithConstructs) — so a fresh session does not
 * deal an empty hand. The style's own Canon vocabulary stands in for the kept shapes (those the library can
 * draw). No Look, no style, or a style no construct can be built in: an empty shelf, hence the empty hand.
 */
function lookStyleShelf(lookId, findAsset) {
  const look = COMPOSITION_PRESETS.find((p) => p.id === lookId);
  const style = look && look.styles && look.styles[0];
  if (!CONSTRUCT_STYLE_IDS.includes(style)) return [];
  return constructVocabularyIds(style)
    .filter((id) => findAsset(id))
    .map((asset) => ({ style, asset }));
}

/**
 * #2551 — re-rank one stratum's landed hand by its ordering head: score every candidate, stamp
 * its record with the T2 trio, sort by score descending with ties in deal order (the explicit
 * index fallback — the dice's own last resort). No scorer: the hand is returned untouched, so
 * an unordered deal is the identical array the deal built. Pure re-ranking — nothing is
 * filtered, nothing is drawn, the landed set never changes.
 */
function orderStratum(items, scorer, recordOf) {
  if (!scorer || typeof scorer.score !== 'function') return items;
  const meta = scorer.meta && typeof scorer.meta === 'object' ? scorer.meta : {};
  const scored = items.map((item, i) => {
    const rec = recordOf(item);
    const s = scorer.score(rec);
    if (rec && typeof rec === 'object') {
      rec.xgbScore = s;
      rec.tasteVersion = Number.isInteger(meta.tasteVersion) ? meta.tasteVersion : null;
      rec.headKind = typeof meta.headKind === 'string' ? meta.headKind : null;
    }
    return { item, s, i };
  });
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return scored.map((x) => x.item);
}

/**
 * One stage deal. `state` is the standing store state (read, never written); `pressN` this press's number
 * in the deal stream; `commitEnabledAssets` the enabled map the press is about to commit (the dealt pool).
 * `library` may be handed in by a caller that already built it (the selfcheck does, to deal from nothing);
 * by default it is the stage's own deal library — the library plus the artist's imports, dealt the
 * WetLab's way (panels/wetLabDeal.mjs dealLibrary).
 * `orderScorers` (#2551) is { creature, construct } — an earned-in ordering scorer per stratum, or
 * null per stratum / null whole (the default): an unordered stratum lands exactly as it always has.
 *
 * Returns null when nothing landed, else:
 *   { creatures, constructs, beasts, stageBirths?, constructRecords?, enabledAssets? }
 * creatures / constructs are the records that landed (the wrapper notes the creatures to the take);
 * the rest are store fields to spread into the press commit, present only when they changed.
 */
export function resolveStageDeal(
  state,
  pressN,
  commitEnabledAssets,
  { library: givenLibrary, orderScorers = null } = {},
) {
  const press = sanitizePress(pressN);
  const seed = (state && state.seed) >>> 0;
  const { creatureScope, constructScope } = stageDealScopes(state && state.startupMode);
  const library = givenLibrary || dealLibrary(ASSETS, (state && state.customAssets) || []);
  const byId = new Map(library.map((a) => [a.id, a]));
  const bank = (state && state.creatureRecords) || [];
  const births = (state && state.stageBirths) || [];
  const attach = (state && state.assetAttach) || {};
  const lookId = (state && state.layoutParams && state.layoutParams.composition) || null;
  const voiceId = (state && state.kineticVoiceId) || null;

  const enabled = { ...(commitEnabledAssets || {}) };
  let enabledChanged = false;
  const enable = (id) => {
    if (id && !enabled[id]) {
      enabled[id] = true;
      enabledChanged = true;
    }
  };

  // Creatures: the wide deal over the stage's library, bank and room. A candidate already standing —
  // banked, or stage-born from an earlier press — is skipped, never dealt twice; one whose tile cannot
  // be built is skipped whole (the bank's own rule: no record that cannot reach the stage).
  const standing = new Set();
  for (const r of bank) if (r && r.id) standing.add(r.id);
  for (const b of births) if (b && b.record && b.record.id) standing.add(b.record.id);
  const kin = [...bank, ...births.map((b) => b && b.record).filter(Boolean)];
  const landed = []; // { record, tile } in deal order — tiles are built in deal order (the header's #2551 note)
  const creatureHand = kineticPress(creatureAdapter, {
    scope: creatureScope,
    seed,
    press,
    ctx: { library, assetAttach: attach, bank, lookId, voiceId },
  }).hand;
  for (const rec of creatureHand) {
    if (!rec || standing.has(rec.id)) continue;
    const tile = creatureTile(rec, byId.get(rec.body) || null, skeletonFounder(rec, kin));
    if (!tile) continue;
    standing.add(rec.id);
    kin.push(rec);
    landed.push({ record: rec, tile });
    enable(tile.id);
  }
  const orderedLanded = orderStratum(landed, orderScorers && orderScorers.creature, (p) => p.record);
  const creatures = orderedLanded.map((p) => p.record);
  const newBirths = orderedLanded.map((p) => ({ record: p.record, tile: p.tile }));

  // Constructs: recipes from the SHAPE shelf's styles in play (the adapter's gate is the floor law —
  // no style in play is an empty hand, never an error). Each recipe is assembled and banked through the
  // construct bank's own door; its tile joins the roll whether the record is new or already banked.
  // #2614: a filled shelf wins; an empty one takes the standing Look's first style (lookStyleShelf).
  const findAsset = (id) => byId.get(id) || null;
  const keptShelf = (state && state.shapeShelf) || [];
  const shelf = keptShelf.length ? keptShelf : lookStyleShelf(lookId, findAsset);
  const constructCtx = { shelf, findAsset, assetAttach: attach };
  let constructRecords = (state && state.constructRecords) || [];
  let bankChanged = false;
  const constructs = [];
  const constructHand = kineticPress(constructAdapter, {
    scope: constructScope,
    seed,
    press,
    ctx: constructCtx,
  }).hand;
  // Assemble the whole hand first (deal order), then order the stratum (#2551), then bank in
  // landed order — assemble-then-bank in deal order is the identical bank sequence the
  // interleaved loop ran, so an unordered deal banks byte-identically.
  const assembled = [];
  for (const cand of constructHand) {
    const rec = assembleCandidate(cand, constructCtx);
    if (rec) assembled.push(rec);
  }
  for (const rec of orderStratum(assembled, orderScorers && orderScorers.construct, (r) => r)) {
    const next = bankConstructRecord(constructRecords, rec);
    if (next !== constructRecords) {
      constructRecords = next;
      bankChanged = true;
    }
    constructs.push(rec);
    enable(constructTileId(rec.id));
  }

  // Beasts (#2613): the third stratum, the same laws. A beast is a measure set dealt from the wild type by
  // deal/beastAdapter.mjs — it needs no library, no shelf, no WetLab context, only the standing seed and the
  // press. At most STAGE_BEAST_PER_PRESS lands per press. A BANKED beast (a WetLab keep, standing in the
  // overlay) is re-enabled rather than re-dealt, on a seeded coin per press; otherwise the first dealt
  // candidate not already standing (banked, or stage-born earlier) lands as a stage birth with its tile
  // enabled. A stage-born beast entry is { beast: { id, measures }, tile } — it carries no creature record,
  // so every record-reading consumer (bank, breeding, the take's births) passes it by.
  const overlay = (state && state.customAssets) || [];
  const beastStanding = new Set();
  for (const a of overlay) if (a && a.id) beastStanding.add(a.id);
  for (const b of births) if (b && b.tile && b.tile.id) beastStanding.add(b.tile.id);
  const bankedBeasts = poolBeasts(overlay);
  const beastLanded = []; // { record, tile, via }
  const reenabled = [];
  if (bankedBeasts.length && u01(`stage-beast|reenable|${seed}|${press}`) < STAGE_BEAST_REENABLE_RATE) {
    const b = bankedBeasts[pickIndex(`stage-beast|pick|${seed}|${press}`, bankedBeasts.length)];
    enable(b.id);
    reenabled.push({ id: b.id, measures: b.measures });
  } else {
    const beastHand = kineticPress(beastAdapter, {
      scope: STAGE_BEAST_SCOPE,
      seed,
      press,
      ctx: {},
    }).hand;
    const cands = [];
    for (const measures of beastHand) {
      const tile = beastTile(measures);
      if (!tile || beastStanding.has(tile.id)) continue;
      cands.push({ record: { kind: 'beast', id: tile.id, measures }, tile });
    }
    for (const c of orderStratum(cands, orderScorers && orderScorers.beast, (p) => p.record).slice(
      0,
      STAGE_BEAST_PER_PRESS,
    )) {
      beastLanded.push(c);
      enable(c.tile.id);
    }
  }
  const beasts = [...reenabled, ...beastLanded.map((c) => ({ id: c.tile.id, measures: c.record.measures }))];
  const newBeastBirths = beastLanded.map((c) => ({
    beast: { id: c.tile.id, measures: c.record.measures },
    tile: c.tile,
  }));

  if (!creatures.length && !constructs.length && !beasts.length) return null;
  const allNewBirths = [...newBirths, ...newBeastBirths];
  return {
    creatures,
    constructs,
    beasts,
    // #2615 — capped: the oldest unenabled births leave (never while a take records)
    ...(allNewBirths.length
      ? {
          stageBirths: capStageBirths([...births, ...allNewBirths], enabled, {
            recording: isBirthTapLive(),
            held: heldBirthIds(),
          }),
        }
      : {}),
    ...(bankChanged ? { constructRecords } : {}),
    ...(enabledChanged ? { enabledAssets: enabled } : {}),
  };
}
