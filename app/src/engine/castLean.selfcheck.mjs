// node src/engine/castLean.selfcheck.mjs
// #2691 — castForLayer passes the hero-style weights through as castStage's `lean`: a weighted style is picked more often,
// deterministically under a fixed seed (no flake), and no lean is the pick as before.
import assert from 'node:assert/strict';
import { castForLayer } from './castLive.js';
import { heroStyleWeights, castForChapter } from '../data/castChapter.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);
const hex = (i) => i.toString(16).padStart(8, '0');
const SW = { id: `user:cn-${hex(1)}`, category: 'construct', weight: 'medium', style: 'swiss', svg: '' };
const MP = { id: `user:cn-${hex(2)}`, category: 'construct', weight: 'medium', style: 'memphis', svg: '' };
const MARK = { id: 'm', weight: 'medium' };
const POOL = [MARK, SW, MP];
const CAPS = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const LP = {
  composition: 'default',
  mode: 'grid',
  count: 120,
  scale: [0.4, 0.8],
  jitter: 10,
  density: 100,
  zTiers: 1,
  bleed: false,
  mirror: 'off',
  castCount: 1,
};
const deal = (seed, lean) =>
  castForLayer({
    castOn: true,
    layoutParams: LP,
    seed,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: 1000,
    canvasH: 700,
    lean,
  });
const tally = (lean, N = 300) => {
  const t = { swiss: 0, memphis: 0 };
  for (let s = 1; s <= N; s++) {
    const c = deal(s, lean);
    const id = c.heroes[0].assetId;
    if (id === SW.id) t.swiss++;
    else if (id === MP.id) t.memphis++;
  }
  return t;
};

{
  const none = tally(null);
  const swiss = tally({ swiss: 4 });
  const memphis = tally({ memphis: 4 });
  assert.equal(none.swiss + none.memphis, 300, 'one hero is dealt every time');
  assert.ok(swiss.swiss > none.swiss, `leaning swiss picks swiss more (${swiss.swiss} > ${none.swiss})`);
  assert.ok(
    memphis.memphis > none.memphis,
    `leaning memphis picks memphis more (${memphis.memphis} > ${none.memphis})`,
  );
  assert.ok(swiss.swiss > swiss.memphis, 'a weighted style is picked more often than the unweighted one');
  assert.deepEqual(tally({ swiss: 4 }), swiss, 'deterministic under the seed: the same tally every run');
  ok(
    'a weighted style is picked more often than an unweighted one over 300 fixed-seed deals; the tally is exact on a rerun',
  );
}
{
  for (let s = 1; s <= 40; s++) {
    const base = JSON.stringify(deal(s, null));
    for (const junk of [{}, undefined, [], 'x', { swiss: -1 }, { swiss: NaN }, { '': 2 }])
      assert.equal(JSON.stringify(deal(s, junk)), base, `junk / empty lean is no lean (seed ${s})`);
    assert.equal(JSON.stringify(deal(s, { swiss: 1, memphis: 1 })), base, 'an even lean is the same pick');
  }
  ok('no lean, an empty or junk one, or an even one is the pick as before');
}
{
  // the held cast does not serve a stale pick when the lean moves; the stamp records the dealt cast verbatim
  const mk = (lean, extra = {}) =>
    castForLayer({
      castOn: true,
      layoutParams: LP,
      seed: 7,
      activeAssets: POOL,
      caps: CAPS,
      canvasW: 1000,
      canvasH: 700,
      hold,
      lean,
      ...extra,
    });
  let flipSeed = null;
  for (let s = 1; s <= 200 && flipSeed === null; s++)
    if (deal(s, null).heroes[0].assetId !== deal(s, { memphis: 50 }).heroes[0].assetId) flipSeed = s;
  assert.ok(flipSeed !== null, 'a seed exists where the lean changes the pick');
  const h2 = {};
  const at = (lean) =>
    castForLayer({
      castOn: true,
      layoutParams: LP,
      seed: flipSeed,
      activeAssets: POOL,
      caps: CAPS,
      canvasW: 1000,
      canvasH: 700,
      hold: h2,
      lean,
    });
  const a = at(null);
  const b = at({ memphis: 50 });
  const sigB = h2.sig;
  assert.notEqual(a.heroes[0].assetId, b.heroes[0].assetId, 'the held cast is re-dealt when the lean moves');
  assert.equal(JSON.stringify(at(null)), JSON.stringify(a), 'and back');
  const stamp = { sig: sigB, cast: b };
  const h3 = {};
  const replayed = castForLayer({
    castOn: true,
    layoutParams: LP,
    seed: flipSeed,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: 1000,
    canvasH: 700,
    hold: h3,
    lean: { memphis: 50 },
    stamp,
  });
  assert.equal(h3.derived, undefined, 'a stamp whose signature matches is read, never re-derived');
  assert.equal(JSON.stringify(replayed), JSON.stringify(b));
  ok('the signature sees the lean (no stale held pick); a stamped cast replays verbatim');
}
{
  const w = heroStyleWeights(castForChapter('swiss'), ['op']);
  assert.deepEqual(
    { ...w },
    { swiss: 2, op: 1 },
    'the weights the chapter / Voice derivation computes are what is passed',
  );
  const lean = tally({ ...w, memphis: 1 }, 200);
  assert.ok(lean.swiss > lean.memphis, 'the derived weights bias the pick');
  ok('the chapter / Voice weights (heroStyleWeights) are the lean');
}
console.log(`castLean.selfcheck: ${n} checks ok`);
