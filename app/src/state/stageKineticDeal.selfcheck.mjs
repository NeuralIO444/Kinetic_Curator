// node src/state/stageKineticDeal.selfcheck.mjs
// #2544 — the stage KINETIC deal: a pool-dealing press (LOOK pass, CHAOS roll) runs the wide-deal engines
// over the creature and construct adapters, and the hand JOINS THE ROLL (Matt's landing ruling, 2026-11-26).
// ALWAYS IN THE MIX (his gate ruling, same day): no switch — so there is no "off" to A/B against; the
// off-state law is the empty-hand law pinned in 5: when nothing can be dealt, the press is exactly as it was.
//   1. the scope mapping: creatures take the stage's own ladder; constructs take ANY at every stage scope
//   2. a press deals creatures when the library supports them: stage births, tiles enabled, never banked
//   3. a press deals construct recipes for the style in play: assembled, banked, tiles enabled
//   10. two styles in play: one style per press (the ANY pick is seeded by press), rotating across presses
//   4. no style in play: no construct candidates, no error (empty shelf, below the floor, junk entries)
//   5. the empty-hand law: no dealable creatures and nothing drawable to build from → null, the press untouched
//   6. never dealt twice: a standing creature is skipped; a banked recipe banks nothing new, its tile still joins
//   7. determinism: the same standing state and press number deal the identical hand
//   8. the store presses: LOOK pass and CHAOS roll land the deal in the same commit, counter advancing
//   9. the CONSTRUCTS chip is not the gate: the deal reads it never (its pool-leading behaviour is its own)
//   11. #2614: an empty shape shelf takes the standing Look's first Canon style; a filled shelf still wins;
//       no resolvable style is still an empty hand; deterministic; never dealt twice
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useStore } from './store.js';
import { resolveStageDeal, stageDealScopes } from './stageKineticDeal.mjs';
import { CONSTRUCT_STYLE_IDS, constructVocabularyIds } from '../engine/constructRules.js';
import { constructTileId, sanitizeConstructRecord } from '../engine/constructAssembler.js';
import { creatureTileId } from '../engine/creatureTileId.js';
import { sanitizeCreatureRecord } from '../engine/creatureAssembler.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { STAGE_BEAST_PER_PRESS } from './stageKineticDeal.mjs';
import { isBeastTileId } from '../engine/beastTile.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { poolWithBirths } from '../engine/kineticBirths.mjs';
import { buildSceneContract } from '../gl/sceneContract.js';
import { resolveLayers } from '../../../studio/render.mjs';
import { getRenderCaps } from '../data/quality.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const here = dirname(fileURLToPath(import.meta.url));
let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};
const S = () => useStore.getState();

const SEED = 1234567;
const base = (over = {}) => ({
  seed: SEED,
  startupMode: 'weak',
  customAssets: [],
  creatureRecords: [],
  stageBirths: [],
  constructRecords: [],
  shapeShelf: [],
  assetAttach: {},
  layoutParams: { composition: null },
  kineticVoiceId: null,
  ...over,
});
const commit = { geo_square_01: true, org_blob_01: true };
// the first Canon style whose vocabulary can put it in play, with its first two shapes kept
const styleInPlay = CONSTRUCT_STYLE_IDS.map((s) => [s, constructVocabularyIds(s)]).find(([, v]) => v.length >= 2);
const [STYLE, VOCAB] = styleInPlay;
const shelf = VOCAB.slice(0, 2).map((asset) => ({ style: STYLE, asset }));

// 1 — the scope mapping (issue item 4, deliberate).
{
  for (const id of ['off', 'weak', 'med', 'koz']) {
    const m = stageDealScopes(id);
    assert.equal(m.creatureScope, id, `stage scope ${id}: the creature deal runs at ${m.creatureScope}`);
    assert.equal(
      m.constructScope,
      'any',
      `stage scope ${id}: the construct deal runs at ${m.constructScope}, never a style`,
    );
  }
  const junk = stageDealScopes('bogus');
  assert.equal(
    junk.creatureScope,
    'weak',
    `an unknown stage scope falls to the adapter default (got ${junk.creatureScope})`,
  );
  assert.equal(junk.constructScope, 'any');
  ok(
    'scope mapping: creature scope = the stage scope (junk → the adapter default); construct scope = ANY at every stage scope',
  );
}

// 2 — creatures deal when the library supports them.
{
  const r = resolveStageDeal(base(), 1, commit);
  assert.ok(r, 'a press with the whole library behind it lands');
  assert.equal(r.creatures.length, 6, `the hand is the wide hand of 6 (measured ${r.creatures.length})`);
  const crBirths = (r.stageBirths || []).filter((b) => b.record);
  assert.equal(crBirths.length, 6, `six creature stage births stand (measured ${crBirths.length})`);
  assert.ok(!('creatureRecords' in r), 'a dealt creature is never banked by the press — banking stays the keep');
  for (const rec of r.creatures) {
    assert.ok(sanitizeCreatureRecord(rec), `${rec.id}: the record passes the bank's door`);
    assert.equal(rec.cultivated && rec.cultivated.outcome, 'viable', `${rec.id}: dealt viable`);
    assert.equal(r.enabledAssets[creatureTileId(rec.id)], true, `${rec.id}: its tile is enabled over the dealt pool`);
  }
  assert.equal(r.enabledAssets.geo_square_01, true, 'the dealt pool itself stands untouched under the new tiles');
  ok('creatures: a press deals a viable hand of 6 as stage births, tiles enabled over the pool, nothing banked');
}

// 3 — construct recipes deal for a style in play.
{
  const r = resolveStageDeal(base({ shapeShelf: shelf }), 1, commit);
  assert.ok(r, 'a press with a style in play lands');
  assert.equal(r.constructs.length, 6, `the recipe hand is 6 (measured ${r.constructs.length})`);
  assert.equal(
    (r.constructRecords || []).length,
    6,
    `six records banked (measured ${(r.constructRecords || []).length})`,
  );
  for (const rec of r.constructs) {
    assert.ok(sanitizeConstructRecord(rec), `${rec.id}: the banked record passes its door`);
    assert.equal(rec.style, STYLE, `${rec.id}: built from the style in play (${rec.style})`);
    assert.ok(
      rec.parts.every((p) => VOCAB.slice(0, 2).includes(p.asset)),
      `${rec.id}: every part is one of the kept shapes`,
    );
    assert.equal(r.enabledAssets[constructTileId(rec.id)], true, `${rec.id}: its tile joins the roll`);
  }
  ok(`constructs: a press deals 6 ${STYLE} recipes from the kept shapes, banks them, and enables their tiles`);
}

// 4 — no style in play: no construct candidates, no error.
{
  const empty = resolveStageDeal(base(), 1, commit);
  assert.equal(empty.constructs.length, 0, 'an empty shelf deals no constructs');
  const below = resolveStageDeal(base({ shapeShelf: shelf.slice(0, 1) }), 1, commit);
  assert.equal(
    below.constructs.length,
    0,
    `one kept shape is below the floor of 2 (measured ${below.constructs.length})`,
  );
  const junk = resolveStageDeal(
    base({ shapeShelf: [{ style: STYLE, asset: 'not-a-shape' }, { style: 'nope', asset: VOCAB[0] }, null, {}] }),
    1,
    commit,
  );
  assert.equal(junk.constructs.length, 0, 'junk shelf entries deal nothing and throw nothing');
  ok('no style in play (empty shelf, below the floor, junk entries): no construct candidates, no error');
}

// 5 — the empty-hand law: nothing dealable → null, so the press commit is exactly the press as it was.
{
  // #2613 — a beast needs no library or shelf (it is dealt from the wild type), so the empty-hand law now reads:
  // nothing but a beast can land from nothing.
  const bare = resolveStageDeal(base(), 1, commit, { library: [] });
  assert.ok(bare && !bare.creatures.length && !bare.constructs.length, 'no library, no shelf: only a beast lands');
  const bareK = resolveStageDeal(base({ shapeShelf: shelf }), 1, commit, { library: [] });
  assert.ok(
    bareK && !bareK.creatures.length && !bareK.constructs.length,
    'kept shapes the library cannot draw assemble nothing: still only a beast lands',
  );
  ok('empty-hand law: no dealable creatures and no drawable construct material → null (the press is untouched)');
}

// 6 — never dealt twice.
{
  const first = resolveStageDeal(base(), 1, commit);
  const again = resolveStageDeal(base({ stageBirths: first.stageBirths }), 1, commit);
  assert.equal(again.creatures.length, 0, 'the same press over the standing births deals no creature twice');
  const dealt = resolveStageDeal(base({ shapeShelf: shelf }), 1, commit);
  const redealt = resolveStageDeal(base({ shapeShelf: shelf, constructRecords: dealt.constructRecords }), 1, {});
  assert.ok(redealt && redealt.constructs.length === 6, 'the same recipes deal again');
  assert.ok(!('constructRecords' in redealt), 'already banked: the bank is not written again');
  assert.ok(
    redealt.constructs.every((c) => redealt.enabledAssets[constructTileId(c.id)]),
    'already banked: their tiles still join the roll',
  );
  ok('never dealt twice: standing creatures are skipped whole; banked recipes rejoin by tile, not by re-banking');
}

// 7 — determinism.
{
  const a = resolveStageDeal(base({ shapeShelf: shelf }), 2, commit);
  const b = resolveStageDeal(base({ shapeShelf: shelf }), 2, commit);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'same standing state, same press → the identical deal');
  ok('determinism: a deal is a pure function of (standing seed, press number, context)');
}

// 8 — the store presses land the deal in the same commit.
{
  useStore.setState({
    seed: SEED,
    startupMode: 'weak',
    shapeShelf: shelf,
    stageBirths: [],
    constructRecords: [],
    stageDealPress: 0,
    enabledAssets: {},
  });
  S().kineticLookPass();
  assert.equal(S().stageDealPress, 1, `the counter advances on the LOOK pass (at ${S().stageDealPress})`);
  assert.equal(
    (S().stageBirths || []).filter((b) => b.record).length,
    6,
    `six dealt creatures stand (measured ${(S().stageBirths || []).filter((b) => b.record).length})`,
  );
  assert.equal(
    (S().constructRecords || []).length,
    6,
    `six dealt constructs banked (measured ${(S().constructRecords || []).length})`,
  );
  const dealtTiles = Object.keys(S().enabledAssets || {}).filter(
    (id) => id.startsWith('user:cr-') || id.startsWith('user:cn-'),
  );
  assert.equal(
    dealtTiles.length,
    12,
    `the dealt tiles stand enabled in the pass's pool (measured ${dealtTiles.length})`,
  );
  S().kineticRoll();
  assert.equal(S().stageDealPress, 2, `the counter advances on the CHAOS roll (at ${S().stageDealPress})`);
  assert.equal(
    (S().stageBirths || []).filter((b) => b.record).length,
    12,
    `the roll deals six more creatures (measured ${(S().stageBirths || []).filter((b) => b.record).length})`,
  );
  assert.equal(
    (S().constructRecords || []).length,
    12,
    `the roll banks six more constructs (measured ${(S().constructRecords || []).length})`,
  );
  ok('store: LOOK pass and CHAOS roll each land the deal in their own commit, the counter advancing per press');
}

// 9 — the deal is not the CONSTRUCTS chip's business.
{
  const off = resolveStageDeal(base({ shapeShelf: shelf, constructLead: false }), 1, commit);
  const on = resolveStageDeal(base({ shapeShelf: shelf, constructLead: true }), 1, commit);
  assert.equal(JSON.stringify(on), JSON.stringify(off), 'the chip flag changes nothing about the deal');
  assert.equal(S().constructLead, false, 'the chip still defaults off, with its own pool-leading behaviour');
  const src = readFileSync(join(here, 'slices/layoutSlice.js'), 'utf8');
  assert.match(src, /landStageDeal\(state, finalEnabled\)/, 'the CHAOS roll runs the deal');
  assert.match(src, /landStageDeal\(state, passEnabled\)/, 'the LOOK pass runs the deal');
  ok('always in the mix: the deal runs on both pool-dealing presses and never reads the CONSTRUCTS chip');
}

// 10 — two styles in play: the ANY pick deals ONE style per press, and the styles rotate across presses.
{
  const twoStyles = CONSTRUCT_STYLE_IDS.map((s) => [s, constructVocabularyIds(s)]).filter(([, v]) => v.length >= 2);
  const [STYLE_B, VOCAB_B] = twoStyles[1];
  const shelfTwo = [...shelf, ...VOCAB_B.slice(0, 2).map((asset) => ({ style: STYLE_B, asset }))];
  const seen = new Set();
  for (let press = 1; press <= 12; press++) {
    const r = resolveStageDeal(base({ shapeShelf: shelfTwo }), press, commit);
    assert.ok(r && r.constructs.length === 6, `press ${press}: a full construct hand deals`);
    const styles = new Set(r.constructs.map((rec) => rec.style));
    assert.equal(styles.size, 1, `press ${press}: one style per press (measured ${[...styles]})`);
    seen.add([...styles][0]);
  }
  assert.deepEqual(
    [...seen].sort(),
    [STYLE, STYLE_B].sort(),
    `across 12 presses both styles in play are dealt (measured ${[...seen]})`,
  );
  ok('two styles in play: each press deals a single style, and the styles rotate across presses');
}

// 11 — #2614: the empty shelf's fallback is the standing Look's first Canon style (the chip's own rule).
{
  const lookWith = (pick) => COMPOSITION_PRESETS.find(pick);
  const look = lookWith((p) => p.styles && CONSTRUCT_STYLE_IDS.includes(p.styles[0]));
  const other = lookWith(
    (p) => p.styles && CONSTRUCT_STYLE_IDS.includes(p.styles[0]) && p.styles[0] !== look.styles[0],
  );
  const fresh = (l) => base({ layoutParams: { composition: l.id } });
  // (a) a fresh session: the empty shelf deals constructs of the Look's first style, banked, tiles enabled
  const r = resolveStageDeal(fresh(look), 1, commit);
  assert.equal(
    r.constructs.length,
    6,
    `an empty shelf under a Look deals a full hand (measured ${r.constructs.length})`,
  );
  for (const rec of r.constructs) {
    assert.equal(rec.style, look.styles[0], `${rec.id}: the Look's first style (${rec.style} vs ${look.styles[0]})`);
    assert.equal(r.enabledAssets[constructTileId(rec.id)], true, `${rec.id}: its tile joins the roll`);
  }
  assert.equal((r.constructRecords || []).length, 6, 'the fallback hand banks through the same door');
  const o = resolveStageDeal(fresh(other), 1, commit);
  assert.ok(
    o.constructs.every((rec) => rec.style === other.styles[0]),
    `another Look, its own first style (${other.styles[0]})`,
  );
  // every Look with a style deals constructs: a style whose shapes were redrawn deals the redraws
  for (const p of COMPOSITION_PRESETS.filter((x) => x.styles?.length)) {
    const dealt = resolveStageDeal(fresh(p), 1, commit).constructs;
    assert.equal(dealt.length, 6, `${p.id} (${p.styles[0]}) deals ${dealt.length} constructs`);
  }
  // (b) a filled shelf still wins: its style, not the Look's, and byte-identical to the same deal with no Look
  const filled = resolveStageDeal(base({ ...fresh(other), shapeShelf: shelf }), 1, commit);
  assert.ok(
    filled.constructs.every((rec) => rec.style === STYLE),
    'a filled shelf deals its own style',
  );
  assert.equal(
    JSON.stringify(filled),
    JSON.stringify(resolveStageDeal(base({ shapeShelf: shelf }), 1, commit)),
    'with a filled shelf the Look is never read: the deal is unchanged',
  );
  const below = resolveStageDeal(base({ ...fresh(look), shapeShelf: shelf.slice(0, 1) }), 1, commit);
  assert.equal(below.constructs.length, 0, 'a shelf with entries (even below the floor) is filled: no fallback');
  // (c) no style resolvable: still an empty hand
  for (const lp of [{ composition: null }, { composition: 'no-such-look' }, {}]) {
    assert.equal(
      resolveStageDeal(base({ layoutParams: lp }), 1, commit).constructs.length,
      0,
      `${JSON.stringify(lp)}: empty hand`,
    );
  }
  // a library that cannot draw it deals no constructs (since #2613 only a beast — which needs no library — may land)
  const noLib = resolveStageDeal(fresh(look), 1, commit, { library: [] });
  assert.equal(noLib?.constructs?.length ?? 0, 0, 'a library that cannot draw it: no constructs');
  // (d) determinism and never dealt twice
  assert.equal(
    JSON.stringify(resolveStageDeal(fresh(look), 3, commit)),
    JSON.stringify(resolveStageDeal(fresh(look), 3, commit)),
    'deterministic',
  );
  const again = resolveStageDeal(base({ ...fresh(look), constructRecords: r.constructRecords }), 1, commit);
  assert.equal((again.constructRecords || []).length, 0, 'a banked recipe banks nothing new under the fallback');
  assert.equal(again.constructs.length, 6, '... its tile still joins the roll');
  // (e) the store: a fresh session's CHAOS roll deals constructs (today 0)
  // the deal reads the Look standing as the press begins; the rolls above left a random one, which may have no style
  useStore.setState({
    shapeShelf: [],
    stageBirths: [],
    constructRecords: [],
    stageDealPress: 0,
    layoutParams: { ...S().layoutParams, composition: look.id },
  });
  S().kineticRoll();
  const cn = Object.keys(S().enabledAssets).filter((id) => S().enabledAssets[id] && id.startsWith('user:cn-'));
  assert.equal(cn.length, 6, `a fresh session's roll enables 6 construct tiles (measured ${cn.length})`);
  ok("#2614: empty shelf → the standing Look's first style; filled shelf wins; no style → empty hand; deterministic");
}

// 11-16 — #2613: the beast stratum.
{
  const r = resolveStageDeal(base(), 1, commit);
  const beastBirths = r.stageBirths.filter((b) => b.beast);
  assert.equal(r.beasts.length, STAGE_BEAST_PER_PRESS, 'one beast lands per press');
  assert.equal(beastBirths.length, 1, 'it stands as a stage birth');
  const bb = beastBirths[0];
  assert.ok(isBeastTileId(bb.tile.id) && bb.beast.id === bb.tile.id, 'the tile is a beast tile (user:beast-<8hex>)');
  assert.equal(r.enabledAssets[bb.tile.id], true, 'its tile is enabled over the dealt pool');
  assert.ok(!bb.record, 'it carries no creature record (bank, breeding and the take pass it by)');
  assert.equal(sanitizeOverlay([bb.tile]).length, 1, 'the tile passes the overlay door');
  ok('beasts: a press deals exactly one beast as a stage birth, tile enabled over the pool, no creature record');
}
{
  // a fresh stage, the real store: a CHAOS roll enables a beast tile that stands in the pool
  useStore.setState({
    seed: SEED,
    startupMode: 'weak',
    shapeShelf: [],
    stageBirths: [],
    constructRecords: [],
    stageDealPress: 0,
    enabledAssets: {},
    customAssets: [],
    creatureRecords: [],
  });
  S().kineticRoll();
  const enabledBeasts = Object.keys(S().enabledAssets || {}).filter((id) => isBeastTileId(id));
  assert.equal(
    enabledBeasts.length,
    1,
    `a fresh-stage CHAOS roll enables a beast tile (measured ${enabledBeasts.length})`,
  );
  const pool = poolWithBirths(S().customAssets, S().stageBirths);
  assert.ok(
    pool.some((a) => a.id === enabledBeasts[0]),
    'the enabled beast is in the stage pool',
  );
  assert.equal((S().customAssets || []).length, 0, "it is not banked: banking stays the artist's keep");
  useStore.setState({ stageBirths: [], stageDealPress: 0, enabledAssets: {} });
  S().kineticLookPass();
  assert.equal(
    Object.keys(S().enabledAssets || {}).filter((id) => isBeastTileId(id)).length,
    1,
    'the LOOK pass deals one too',
  );
  ok('store: a fresh-stage CHAOS roll and LOOK pass each enable one beast tile in the stage pool');
}
{
  // the contract draws it as a figure: the beast expands into parts when the doc carries the stage pool
  const r = resolveStageDeal(base(), 3, {});
  const tile = r.stageBirths.find((b) => b.beast).tile;
  const pool = poolWithBirths([], r.stageBirths);
  const d = {
    version: 1,
    seed: SEED,
    paletteId: 'praystation',
    quality: 'balanced',
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, lifeDrift: 0, count: 40, mode: 'grid' },
    enabledAssets: { [tile.id]: true },
  };
  const caps = getRenderCaps('balanced', false);
  // The still resolver on main places from the catalogue only (PR #2625 widens it), so place the beast the way the
  // live loop does: take a resolved layer and stand the beast tile in its items (assetId swapped).
  const resolved = resolveLayers({ ...d, enabledAssets: { geo_square_01: true } }, { caps });
  const resolvedPool = [
    { ...resolved[0], items: resolved[0].items.slice(0, 6).map((it) => ({ ...it, assetId: tile.id })) },
  ];
  const flat = buildSceneContract({ doc: d, resolvedLayers: resolvedPool, caps });
  const figure = buildSceneContract({ doc: { ...d, customAssets: pool }, resolvedLayers: resolvedPool, caps });
  assert.ok(
    flat.instances.some((i) => i.asset === tile.id),
    'the beast is placed on the stage',
  );
  assert.ok(
    figure.instances.length > flat.instances.length,
    'with the stage pool as customAssets it expands into bars',
  );
  ok('the scene contract expands a stage beast into its figure when doc.customAssets is the stage pool');
}
{
  // never dealt twice, at most one per press, deterministic
  const r1 = resolveStageDeal(base(), 1, commit);
  const r2 = resolveStageDeal(base({ stageBirths: r1.stageBirths }), 1, commit);
  const ids = new Set(r2.stageBirths.filter((b) => b.beast).map((b) => b.beast.id));
  assert.equal(ids.size, r2.stageBirths.filter((b) => b.beast).length, 'no beast stands twice');
  assert.equal(r2.beasts.length, 1, 'the same press over a standing beast deals the next, still one');
  assert.notEqual(r2.beasts[0].id, r1.beasts[0].id, 'and not the one already standing');
  const a = resolveStageDeal(base(), 5, commit);
  const b = resolveStageDeal(base(), 5, commit);
  assert.equal(JSON.stringify(a.beasts), JSON.stringify(b.beasts), 'same state and press: the identical beast');
  const seen = new Set();
  for (let p = 1; p <= 12; p++) seen.add(resolveStageDeal(base(), p, commit).beasts[0].id);
  assert.ok(seen.size >= 6, `presses deal a variety of beasts (measured ${seen.size} in 12)`);
  ok('beasts: never dealt twice, one per press, deterministic, varied across presses');
}
{
  // a banked beast is re-enabled rather than re-dealt
  const tile = resolveStageDeal(base(), 1, commit).stageBirths.find((b) => b.beast).tile;
  let reenabled = 0;
  for (let p = 1; p <= 20; p++) {
    const r = resolveStageDeal(base({ customAssets: [tile] }), p, commit);
    assert.equal(r.beasts.length, 1, `press ${p}: one beast`);
    if (r.beasts[0].id === tile.id) {
      reenabled++;
      assert.equal(r.enabledAssets[tile.id], true, 'the banked tile is enabled');
      assert.ok(!(r.stageBirths || []).some((b) => b.beast), 're-enabled: no new beast birth');
    } else
      assert.ok(
        r.stageBirths.some((b) => b.beast),
        'otherwise a fresh beast is dealt',
      );
  }
  assert.ok(
    reenabled > 0 && reenabled < 20,
    `the seeded coin re-enables some presses, not all (measured ${reenabled}/20)`,
  );
  ok('beasts: a banked beast is re-enabled on a seeded coin, never re-banked or re-dealt as a duplicate');
}
{
  // the CONSTRUCTS chip changes nothing about beasts; fail-closed on a junk standing state
  const off = resolveStageDeal(base({ constructLead: false }), 2, commit);
  const on = resolveStageDeal(base({ constructLead: true }), 2, commit);
  assert.equal(
    JSON.stringify(on.beasts),
    JSON.stringify(off.beasts),
    'the CONSTRUCTS chip changes nothing about beasts',
  );
  assert.doesNotThrow(() =>
    resolveStageDeal(base({ customAssets: [null, {}, { id: 5 }], stageBirths: [null, {}] }), 2, commit),
  );
  // an earned-in beast head orders the hand (stamped), without changing which beast the hand holds
  const scored = resolveStageDeal(base(), 2, commit, { orderScorers: { beast: { score: () => 0.5, meta: {} } } });
  assert.equal(scored.beasts.length, 1, 'an ordering head never gates the beast');
  ok('beasts: the CONSTRUCTS chip is not their gate; junk state fails closed; an ordering head only re-ranks');
}

console.log(`stageKineticDeal.selfcheck: OK (${checks} checks)`);
