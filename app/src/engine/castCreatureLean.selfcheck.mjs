// node src/engine/castCreatureLean.selfcheck.mjs
// #2694 — the style lean reaches creature and beast heroes (ruling 2026-12-08), in castLean.selfcheck's shape: a weighted
// style is picked more often, deterministically under a fixed seed, and no lean is the pick as before. A creature's style
// is its body asset's; a beast's is the fixed beast style (engine/creatureGait.mjs creatureGaitStyle).
import assert from 'node:assert/strict';
import { castForLayer } from './castLive.js';
import { beastTile } from './beastTile.js';
import { creatureGaitStyle, LIVE_GAIT_FALLBACK_STYLES } from './creatureGait.mjs';
import { assetStyle } from '../data/assetStyle.js';
import { ASSETS_AUTHORED } from '../data/assets/index.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);

const bodyIn = (style) => ASSETS_AUTHORED.find((a) => assetStyle(a) === style);
const creature = (i, body) => ({
  id: `user:creature-cr-${i.toString(16).padStart(8, '0')}`,
  category: 'creature',
  source: 'wetlab',
  weight: 'medium',
  svg: '',
  rig: { body, bones: [{ id: 'b0', x: 50, y: 50, angle: 0, len: 20 }] },
});
const BH = creature(1, bodyIn('bauhaus').id);
const MP = creature(2, bodyIn('memphis').id);
const MARK = { id: 'm', weight: 'medium' };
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
const deal = (pool, seed, lean, extra = {}) =>
  castForLayer({
    castOn: true,
    layoutParams: LP,
    seed,
    activeAssets: pool,
    caps: CAPS,
    canvasW: 1000,
    canvasH: 700,
    lean,
    ...extra,
  });
/** How often each of `ids` is the one dealt hero over N fixed seeds. */
const tally = (pool, ids, lean, N = 300) => {
  const t = ids.map(() => 0);
  for (let s = 1; s <= N; s++) {
    const i = ids.indexOf(deal(pool, s, lean).heroes[0].assetId);
    if (i >= 0) t[i]++;
  }
  return t;
};

{
  const pool = [MARK, BH, MP];
  const ids = [BH.id, MP.id];
  const none = tally(pool, ids, null);
  const bauhaus = tally(pool, ids, { bauhaus: 4 });
  const memphis = tally(pool, ids, { memphis: 4 });
  assert.equal(none[0] + none[1], 300, 'one hero is dealt every time');
  assert.ok(
    bauhaus[0] > none[0],
    `leaning bauhaus picks the bauhaus-bodied creature more (${bauhaus[0]} > ${none[0]})`,
  );
  assert.ok(
    memphis[1] > none[1],
    `leaning memphis picks the memphis-bodied creature more (${memphis[1]} > ${none[1]})`,
  );
  assert.ok(bauhaus[0] > bauhaus[1], 'the weighted style is picked more often than the unweighted one');
  assert.deepEqual(tally(pool, ids, { bauhaus: 4 }), bauhaus, 'deterministic under the seed');
  ok("a creature is leaned by its body's style; the tally is exact on a rerun");
}

const BEAST = beastTile({
  a: 38,
  b: 41.5,
  c: 39.3,
  d: 40.1,
  e: 55.8,
  f: 39.4,
  g: 36.7,
  h: 65.7,
  i: 49,
  j: 50,
  k: 61.9,
  l: 7.8,
  m: 15,
  scale: 0.5,
});
{
  assert.ok(BEAST, 'the beast measures are not stillborn');
  assert.equal(creatureGaitStyle(BEAST), LIVE_GAIT_FALLBACK_STYLES.beast);
  assert.equal(LIVE_GAIT_FALLBACK_STYLES.beast, 'swiss');
  const pool = [MARK, BEAST, MP];
  const ids = [BEAST.id, MP.id];
  const none = tally(pool, ids, null);
  const swiss = tally(pool, ids, { swiss: 4 });
  const memphis = tally(pool, ids, { memphis: 4 });
  assert.equal(none[0] + none[1], 300);
  assert.ok(swiss[0] > none[0], `leaning swiss picks the beast more (${swiss[0]} > ${none[0]})`);
  assert.ok(memphis[0] < none[0], `leaning another style picks the beast less (${memphis[0]} < ${none[0]})`);
  assert.deepEqual(tally(pool, ids, { swiss: 4 }), swiss, 'deterministic under the seed');
  ok('a beast is leaned by the fixed beast style (swiss)');
}
{
  const pool = [MARK, BH, MP, BEAST];
  for (let s = 1; s <= 40; s++) {
    const base = JSON.stringify(deal(pool, s, null));
    for (const junk of [{}, undefined, [], 'x', { swiss: -1 }, { swiss: NaN }, { '': 2 }])
      assert.equal(JSON.stringify(deal(pool, s, junk)), base, `junk / empty lean is no lean (seed ${s})`);
    assert.equal(JSON.stringify(deal(pool, s, { swiss: 1, bauhaus: 1, memphis: 1 })), base, 'an even lean');
  }
  ok('no lean, an empty or junk one, or an even one is the pick as before');
}
{
  // a body the pool carries wins over the library; a body found nowhere reads the creature fallback style
  const own = { id: 'user:imp-body', category: bodyIn('memphis').category, tags: bodyIn('memphis').tags };
  const imported = creature(3, own.id);
  const ids = [imported.id, BH.id];
  const withBody = tally([own, imported, BH], ids, { [assetStyle(own)]: 4 });
  const bare = tally([own, imported, BH], ids, null);
  assert.ok(withBody[0] > bare[0], "an imported body's style is read from the pool");
  const orphan = creature(4, 'user:imp-gone');
  const gone = [orphan.id, BH.id];
  const fallback = tally([orphan, BH], gone, { [LIVE_GAIT_FALLBACK_STYLES.creature]: 4 });
  assert.ok(fallback[0] > tally([orphan, BH], gone, null)[0], 'a missing body leans as the creature fallback');
  ok('the body is looked up in the pool, then the library, then falls back');
}
{
  const pool = [MARK, BH, MP];
  let flipSeed = null;
  for (let s = 1; s <= 200 && flipSeed === null; s++)
    if (deal(pool, s, null).heroes[0].assetId !== deal(pool, s, { memphis: 50 }).heroes[0].assetId) flipSeed = s;
  assert.ok(flipSeed !== null, 'a seed exists where the lean changes the pick');
  const hold = {};
  const a = deal(pool, flipSeed, null, { hold });
  const b = deal(pool, flipSeed, { memphis: 50 }, { hold });
  const sig = hold.sig;
  assert.notEqual(a.heroes[0].assetId, b.heroes[0].assetId, 'the held cast is re-dealt when the lean moves');
  const h2 = {};
  const replayed = deal(pool, flipSeed, { memphis: 50 }, { hold: h2, stamp: { sig, cast: b } });
  assert.equal(h2.derived, undefined, 'a stamp whose signature matches is read, never re-derived');
  assert.equal(JSON.stringify(replayed), JSON.stringify(b));
  ok('a moved lean re-deals the held cast; a stamped cast replays verbatim');
}
console.log(`castCreatureLean.selfcheck: ${n} checks ok`);
