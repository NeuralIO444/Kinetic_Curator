// node src/state/kineticSweep.selfcheck.mjs
// #1772 (epic #1766, slice 6) — the KINETIC tap as a left-to-right filter: LOOK → VOICE → CURATOR (→ CHAOS on
// hammering). The param-diff audit per pass: from a cold start, three measured taps produce a look change only, then
// a voice change only, then a curator nudge within its cap. The curator never exceeds the cap and can pass. One undo
// per tap that changed something; locked params hold at every stage; the armed roll scope (#964) is the ceiling.
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import {
  lookPass,
  voicePass,
  curatorPass,
  paramDiff,
  nudgeWithinCap,
  nudgeFits,
  nudgeSpreadForHeat,
  NUDGE_MAX_KEYS,
  NUDGE_SPREAD,
  NUDGE_SPREAD_HOT,
  ACCUM_KEYS,
} from './kineticSweep.mjs';
import { KINETIC_CHAOS_HEAT } from '../panels/layout/kineticHeat.mjs';
import { MOTION_KEYS } from './rollScope.mjs';
import { RANDOMIZABLE_KEYS } from './paramUtils.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { STAMP_KEYS } from '../data/layout-modes.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { assetRecords } from '../data/assetStyle.js';
import { ASSETS } from '../data/assets/index.js';
import { kitsById, resolveKit } from '../data/kits.js';
import { kitDescriptors } from './rollPool.mjs';
import { mkRng } from '../engine/prng.js';
import { isCreatureTileId } from '../engine/creatureTileId.js'; // #2544: a dealt creature's tile id shape
import { isBeastTileId } from '../engine/beastTile.js'; // #2613: a dealt beast's tile id shape
import { isConstructTileId } from '../engine/constructAssembler.js'; // #2544: a dealt construct's tile id shape
import { pickCurated } from '../curator/curate.js';

const S = () => useStore.getState();
const lookIds = new Set(COMPOSITION_PRESETS.map((p) => p.id));
const records = assetRecords(ASSETS);
const recById = new Map(records.map((r) => [r.id, r]));
const STRUCT_OK = (k) => !MOTION_KEYS.includes(k); // a look moves structure, never motion
const VOICE_OK = (k) => MOTION_KEYS.includes(k) || ACCUM_KEYS.includes(k);
// #1918 re-pin (cause: ruling 1, Matt 2026-11-01 — every KINETIC press re-deals the FIELD poem): the
// poem (layoutParams.fieldForm) now moves on every tap, but it is no pass's axis — LOOK, VOICE and CURATOR
// own exactly what they owned before. The audit below diffs the axes without it; the poem's own deal,
// HOLD and undo are measured in poets/poemRow.selfcheck.mjs.
const axisDiff = (a, b) => paramDiff(a, b).filter((k) => k !== 'fieldForm');
const poemMoved = (a, b) => JSON.stringify(a.fieldForm ?? null) !== JSON.stringify(b.fieldForm ?? null);
const EPS = 1e-6;
const capOk = (m) => nudgeWithinCap(m.key, m.from, m.to);
const snap = () => {
  const s = S();
  return {
    lp: JSON.parse(JSON.stringify(s.layoutParams)),
    assets: JSON.stringify(s.enabledAssets),
    palette: JSON.stringify([s.paletteId, s.paletteOverrides]),
    seed: s.seed,
    undo: s.historyUndoStack.length,
  };
};

// ── 1. three measured taps from a cold start ──────────────────────────────────────────────────────────────────────
{
  const a = snap();
  S().kineticLookPass();
  const b = snap();
  const dLook = axisDiff(a.lp, b.lp);
  assert.ok(lookIds.has(S().layoutParams.composition), 'LOOK lands on one of the dealt looks');
  assert.notEqual(b.lp.composition, a.lp.composition, 'LOOK deals a different look');
  assert.ok(dLook.every(STRUCT_OK), `LOOK moved motion keys: ${dLook.filter((k) => !STRUCT_OK(k))}`);
  assert.notEqual(b.assets, a.assets, 'LOOK re-deals the pool');
  assert.equal(b.palette, a.palette, 'LOOK leaves the palette (the voice owns colour)');
  assert.equal(b.seed, a.seed, 'LOOK keeps the seed');
  assert.equal(b.undo, a.undo + 1, 'LOOK = one undo step');
  const look = COMPOSITION_PRESETS.find((p) => p.id === b.lp.composition);
  const pool = Object.keys(S().enabledAssets).filter((k) => S().enabledAssets[k]);
  // #2544 re-pin (cause: the stage deal, Matt's ruling 2026-11-26 — the LOOK pass now also deals
  // creature and construct tiles into the mix): the ASSET part of the pool is coherent with the look's
  // pairing, exactly as before; anything else standing in the pool is a dealt tile, by id shape.
  const dealtTiles = pool.filter((id) => isCreatureTileId(id) || isConstructTileId(id) || isBeastTileId(id)); // #2613 — and the one dealt beast
  const assetPool = pool.filter((id) => !dealtTiles.includes(id));
  // #1944: a look that names kits deals from them, and a kit may hold marks of other categories (BOTANICA has radial and
  // linework ones). Its pairing is the kits; a look with none pairs by category.
  const kitIds = (l) =>
    new Set(kitsById(l.kits || []).flatMap((k) => resolveKit(k, kitDescriptors(records, { assets: ASSETS })).ids));
  const pairs = (l) => {
    const inKits = kitIds(l);
    return (id) => (inKits.size ? inKits.has(id) : l.categories.includes(recById.get(id).category));
  };
  assert.ok(
    assetPool.every(pairs(look)),
    `LOOK's pool is coherent with ${look.id}'s pairing (${assetPool.length} assets, ${dealtTiles.length} dealt tiles)`,
  );

  S().kineticVoicePass();
  const c = snap();
  const dVoice = axisDiff(b.lp, c.lp);
  const voice = VOICE_DECK.find((v) => v.id === S().kineticVoiceId);
  assert.ok(voice, 'VOICE deals one of the dealt voices');
  // #1856 re-pin (cause: D2 — LOIS's kill, Matt 2026-10-31): the voice-pass commit is also where the
  // round sits (BOOK S3). If LOIS spent his one cut, the look was killed and redealt inside the same
  // update, and the structure / pool / composition movement is the KILL's — the audit now proves the
  // attribution against the round record instead of charging it to the voice. When no cut was spent,
  // the original audit stands exactly as written.
  const round = S().kineticRound;
  if (round?.cut) {
    assert.equal(round.cut.before.lookId, b.lp.composition, 'the kill names the look the LOOK pass dealt');
    assert.equal(round.deal.lookId, c.lp.composition, 'the standing look is the redealt hand');
    assert.notEqual(c.lp.composition, b.lp.composition, 'the killed look does not stand');
    const newLook = COMPOSITION_PRESETS.find((p) => p.id === c.lp.composition);
    // #2924: the redealt look's mode brings its law stamp, or drops the killed look's.
    const killKeys = new Set([...Object.keys(newLook.params), 'composition', ...STAMP_KEYS]);
    assert.ok(
      dVoice.every((k) => VOICE_OK(k) || killKeys.has(k)),
      `VOICE+KILL moved an unnamed key: ${dVoice.filter((k) => !VOICE_OK(k) && !killKeys.has(k))}`,
    );
    const poolIds = Object.keys(S().enabledAssets).filter((k) => S().enabledAssets[k]);
    assert.ok(poolIds.every(pairs(newLook)), `the redealt pool is coherent with ${newLook.id}'s pairing`);
  } else {
    assert.ok(dVoice.every(VOICE_OK), `VOICE moved structure: ${dVoice.filter((k) => !VOICE_OK(k))}`);
    if (!voice.accumulation)
      assert.ok(!dVoice.some((k) => ACCUM_KEYS.includes(k)), 'a voice without ACCUM never deals the glow');
    assert.equal(c.assets, b.assets, 'VOICE keeps the pool (the look owns the shapes)');
    assert.equal(c.lp.composition, b.lp.composition, 'VOICE keeps the look');
  }
  assert.notEqual(c.palette, b.palette, 'VOICE deals a palette');
  assert.equal(c.undo, b.undo + 1, 'VOICE = one undo step');

  S().kineticCuratorPass();
  const d = snap();
  const nudge = S().kineticNudge;
  assert.ok(nudge && Array.isArray(nudge.moves), 'the CURATOR pass leaves its backstage record');
  const dCur = axisDiff(c.lp, d.lp);
  assert.deepEqual(dCur, nudge.moves.map((m) => m.key).sort(), 'the record names exactly what moved');
  assert.ok(dCur.length <= NUDGE_MAX_KEYS, `CURATOR moved ${dCur.length} keys`);
  assert.ok(
    dCur.every((k) => RANDOMIZABLE_KEYS.includes(k)),
    'CURATOR only nudges dice-rollable params',
  );
  assert.ok(nudge.moves.every(capOk), `CURATOR stayed within its cap: ${JSON.stringify(nudge.moves)}`);
  assert.equal(d.assets, c.assets, 'CURATOR keeps the pool');
  assert.equal(d.palette, c.palette, 'CURATOR keeps the palette');
  const curMoved = dCur.length > 0 || poemMoved(c.lp, d.lp); // #1918: a re-dealt poem is a change too
  assert.equal(d.undo, c.undo + (curMoved ? 1 : 0), 'CURATOR = one undo step, or none when it passed');

  // one undo per tap, all the way back
  if (curMoved) S().undo();
  assert.deepEqual(snap().lp, c.lp, 'undo takes the curator nudge back');
  S().undo();
  assert.deepEqual(snap().lp, b.lp, 'undo takes the voice back');
  assert.equal(snap().palette, b.palette);
  S().undo();
  assert.deepEqual(snap().lp, a.lp, 'undo takes the look back');
  assert.equal(snap().assets, a.assets);
}

// ── 2. the curator's cap holds over many passes, and it can pass ──────────────────────────────────────────────────
{
  const st = { layoutParams: { ...S().layoutParams }, lockedParams: {}, armedMode: null, armedMotion: null };
  let passes = 0;
  for (let i = 0; i < 300; i++) {
    const rng = mkRng(9000 + i);
    // a taste-free judge: picks uniformly, so index 0 (keep the piece) wins about 1 time in 6
    const r = curatorPass(st, null, rng, (c, _cur, g) => ({ index: Math.floor(g() * c.length) }));
    if (!r.layoutParams) {
      passes++;
      assert.deepEqual(r.moves, []);
      continue;
    }
    assert.ok(r.moves.length >= 1 && r.moves.length <= NUDGE_MAX_KEYS, `nudge ${i} moved ${r.moves.length}`);
    assert.ok(r.moves.every(capOk), `nudge ${i} over the cap: ${JSON.stringify(r.moves)}`);
    assert.deepEqual(paramDiff(st.layoutParams, r.layoutParams), r.moves.map((m) => m.key).sort());
  }
  assert.ok(passes > 10, `the curator passes when the piece already wins (${passes}/300)`);
  // a curator that keeps the piece: a store pass with no change and no undo entry
  const keep = curatorPass(st, null, mkRng(1), () => ({ index: 0 }));
  assert.equal(keep.layoutParams, null, 'index 0 is a pass');
  // #1918: HOLD needs a poem standing to hold (silence has no value to lock) — deal one first.
  // #1932 re-pin (cause: the genre gate, Matt's clarification 2026-11-03): a re-deal only lands
  // in a type-native room, and the store's standing room here is the default (classic) — silent
  // by design. Stand the room in a swiss look first, then deal.
  useStore.setState({ layoutParams: { ...S().layoutParams, composition: 'raster' } });
  for (let i = 0; i < 8 && !S().layoutParams.fieldForm; i++) S().redealPoem();
  assert.ok(S().layoutParams.fieldForm, 'a poem stands to hold');
  const depth = S().historyUndoStack.length;
  const before = JSON.stringify(S().layoutParams);
  // with every dice-rollable key locked there is nothing to nudge: the pass passes
  for (const k of RANDOMIZABLE_KEYS) if (!S().lockedParams[k]) S().toggleParamLock(k);
  // #1918 re-pin (cause: ruling 1 — every KINETIC press re-deals the poem): "everything locked" now
  // includes the poem's own lock, HOLD. Unheld, the poem re-deals even when Davis passes.
  const poemWasHeld = !!S().lockedParams.fieldForm;
  if (!poemWasHeld) S().togglePoemHold();
  S().kineticCuratorPass();
  assert.equal(JSON.stringify(S().layoutParams), before, 'everything locked: the curator changes nothing');
  assert.equal(S().historyUndoStack.length, depth, 'a pass pushes no undo entry');
  assert.deepEqual(S().kineticNudge.moves, []);
  for (const k of RANDOMIZABLE_KEYS) if (S().lockedParams[k]) S().toggleParamLock(k);
  if (!poemWasHeld && S().lockedParams.fieldForm) S().togglePoemHold();
}

// ── 3. locked params hold at every stage ──────────────────────────────────────────────────────────────────────────
{
  for (const k of ['density', 'count', 'lifeDrift', 'accumulationOptics']) S().toggleParamLock(k);
  const held = { ...S().layoutParams };
  for (let i = 0; i < 12; i++) {
    S().kineticLookPass();
    S().kineticVoicePass();
    S().kineticCuratorPass();
    for (const k of ['density', 'count', 'lifeDrift', 'accumulationOptics'])
      assert.deepEqual(S().layoutParams[k], held[k], `locked ${k} holds through the sweep (round ${i})`);
  }
  for (const k of ['density', 'count', 'lifeDrift', 'accumulationOptics']) S().toggleParamLock(k);
}

// ── 4. the ceiling: the armed roll scope (#964) ───────────────────────────────────────────────────────────────────
{
  S().toggleArmMode('grid');
  S().toggleArmMotion('still');
  S().kineticLookPass();
  const comp = S().layoutParams.composition;
  const motion = MOTION_KEYS.map((k) => S().layoutParams[k]);
  assert.equal(S().layoutParams.mode, 'grid', 'an armed MODE pins the mode');
  for (let i = 0; i < 8; i++) {
    S().kineticLookPass();
    assert.equal(S().layoutParams.composition, comp, 'an armed MODE keeps the standing look');
    S().kineticVoicePass();
    S().kineticCuratorPass();
    assert.deepEqual(
      MOTION_KEYS.map((k) => S().layoutParams[k]),
      motion,
      'an armed MOTION pins the motion numbers through look, voice and curator',
    );
  }
  S().clearRollScope();
}

// ── 5. the voice pass and the glow (S2's law): only a voice that declares accumulation deals it ──────────────────
{
  const base = { ...S(), layoutParams: { ...S().layoutParams, accumulationOptics: 0.01, accumulation: false } };
  const quiet = VOICE_DECK.filter((v) => !v.accumulation);
  const loud = VOICE_DECK.filter((v) => v.accumulation);
  assert.ok(quiet.length && loud.length);
  for (const v of quiet.slice(0, 10)) {
    const r = voicePass(base, () => 0, { deck: [v] });
    assert.equal(r.layoutParams.accumulationOptics, 0.01, `${v.id}: no ACCUM declared, glow untouched`);
    assert.equal(r.layoutParams.accumulation, false);
  }
  for (const v of loud) {
    const r = voicePass(base, () => 0, { deck: [v] });
    assert.equal(r.layoutParams.accumulation, true, `${v.id}: declares ACCUM and deals it`);
    assert.ok(r.layoutParams.accumulationOptics <= 0.25, `${v.id}: the glow lands inside the slider's cap`);
  }
}

// ── 5b. #1768 through the store: across 20 voice passes the glow moves only when the dealt voice declares ACCUM ──
{
  S().setLayoutParam('accumulationOptics', 0.07);
  for (let i = 0; i < 20; i++) {
    const before = S().layoutParams.accumulationOptics;
    const roundBefore = S().kineticRound;
    S().kineticVoicePass();
    const v = VOICE_DECK.find((x) => x.id === S().kineticVoiceId);
    // #1856 (cause: D2, Matt 2026-10-31): if this pass sat a round and LOIS spent his cut, a glow move
    // is the redealt LOOK's (looks deal the glow under the same #1768 law), not the voice's — the
    // voice's own law is asserted on every pass where no cut was spent.
    const spentCut = S().kineticRound !== roundBefore && !!S().kineticRound?.cut;
    if (!v.accumulation && !spentCut)
      assert.equal(S().layoutParams.accumulationOptics, before, `${v.id}: no ACCUM, glow held`);
  }
}

// ── 6. look pass purity: a pool coherent with every look, structure only ─────────────────────────────────────────
{
  const st = { ...S(), armedMode: null, armedMotion: null, lockedParams: {} };
  for (const look of COMPOSITION_PRESETS) {
    const r = lookPass(st, mkRng(77), { looks: [look], records });
    assert.equal(r.lookId, look.id);
    assert.ok(r.coherent, `${look.id}: a coherent pool`);
    assert.ok(paramDiff(st.layoutParams, r.layoutParams).every(STRUCT_OK), `${look.id}: structure only`);
  }
}

// coarse keys sit out at the calm spread: their smallest move is already over the cap
assert.equal(nudgeFits('zTiers'), false, 'zTiers: one step is 11% of its range');
assert.equal(nudgeFits('damping'), false, 'damping: one rounding step is 12.5% of its range');
assert.ok(['count', 'scale', 'alpha', 'lifeDrift', 'noiseFreq'].every((k) => nudgeFits(k)));

// ── 7. the real taste-weighted pick is what the store uses ────────────────────────────────────────────────────────
assert.equal(typeof pickCurated, 'function');
assert.ok(Math.abs(NUDGE_SPREAD - 0.08) < EPS && NUDGE_MAX_KEYS === 3, 'the calm cap is 3 params × 8% of range');

// ── 8. #2452 — the curator escalates with the run's heat ──────────────────────────────────────────────────────────
// Matt's law: hit it a lot, it changes more, not less. The spread scales calm → hot; at/above the CHAOS
// line the curator may not keep the piece — a hot press always moves something real.
{
  assert.equal(nudgeSpreadForHeat(0), NUDGE_SPREAD, 'a cool run nudges at the calm spread');
  assert.equal(nudgeSpreadForHeat(1), NUDGE_SPREAD_HOT, 'a pegged run nudges at the hot spread');
  assert.ok(
    Math.abs(NUDGE_SPREAD_HOT - 0.2) < EPS,
    "the hot spread is 20% of range — the mutation door's own MAX_SPREAD (#1144 lock), the widest it can deliver",
  );
  assert.ok(
    nudgeSpreadForHeat(0.25) < nudgeSpreadForHeat(0.5) && nudgeSpreadForHeat(0.5) < nudgeSpreadForHeat(0.75),
    'the spread climbs with heat',
  );
  assert.equal(nudgeSpreadForHeat(7), NUDGE_SPREAD_HOT, 'heat clamps at 1');
  assert.equal(nudgeSpreadForHeat(-2), NUDGE_SPREAD, 'heat clamps at 0');
  // the wider spread admits the coarse keys it fits: their smallest move is inside a hot nudge
  assert.equal(nudgeFits('zTiers', NUDGE_SPREAD_HOT), true, 'zTiers fits at the hot spread (11% ≤ 20%)');
  assert.equal(nudgeFits('damping', NUDGE_SPREAD_HOT), true, 'damping fits at the hot spread (12.5% ≤ 20%)');

  const st = { layoutParams: { ...S().layoutParams }, lockedParams: {}, armedMode: null, armedMotion: null };
  const hotCapOk = (m) => nudgeWithinCap(m.key, m.from, m.to, NUDGE_SPREAD_HOT);
  // a judge that always keeps: calm, the keep stands; hot, it is not on the table
  const calmKeep = curatorPass(st, null, mkRng(5), () => ({ index: 0 }), { heat: 0 });
  assert.equal(calmKeep.layoutParams, null, 'calm: the curator may still keep the piece');
  for (let i = 0; i < 40; i++) {
    const r = curatorPass(st, null, mkRng(31000 + i), () => ({ index: 0 }), { heat: 1 });
    assert.ok(r.layoutParams, `hot ${i}: a keep-demanding judge still lands a nudge`);
    assert.ok(r.moves.length >= 1 && r.moves.length <= NUDGE_MAX_KEYS, `hot ${i}: the nudge is real and capped`);
    assert.ok(r.moves.every(hotCapOk), `hot ${i}: within the hot cap: ${JSON.stringify(r.moves)}`);
    assert.deepEqual(paramDiff(st.layoutParams, r.layoutParams), r.moves.map((m) => m.key).sort());
  }
  // at exactly the CHAOS line, a uniform judge never lands a keep either
  for (let i = 0; i < 100; i++) {
    const rng = mkRng(41000 + i);
    const r = curatorPass(st, null, rng, (c, _cur, g) => ({ index: Math.floor(g() * c.length) }), {
      heat: KINETIC_CHAOS_HEAT,
    });
    assert.ok(r.layoutParams && r.moves.length >= 1, `at the line ${i}: no keep`);
  }
  // and the escalation is real, not just relabeled: hot nudges break the calm cap, inside the hot one
  let brokeCalm = 0;
  for (let i = 0; i < 200; i++) {
    const rng = mkRng(51000 + i);
    const r = curatorPass(st, null, rng, (c, _cur, g) => ({ index: Math.floor(g() * c.length) }), { heat: 1 });
    assert.ok(r.moves.every(hotCapOk), `hot nudge ${i} within the hot cap`);
    if (r.moves.some((m) => !nudgeWithinCap(m.key, m.from, m.to))) brokeCalm++;
  }
  assert.ok(brokeCalm > 20, `hot nudges move further than a calm nudge may (${brokeCalm}/200 broke the calm cap)`);
}

console.log(
  'kineticSweep.selfcheck: ok (#1772 — look → voice → curator, param-diff audit, cap, locks, armed scope; #2452 — heat-scaled curator)',
);
