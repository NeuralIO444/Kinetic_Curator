// castPlacement.selfcheck.mjs — Casting C3 (#2598; spec docs/design/casting-spec.md §4): the placement seam. One check
// per behaviour: CAST off is byte-identical (the golden hash lives in goldenPlacement.selfcheck), keep-out rejection is
// index-stable and no mark centre stands in a zone, hero assets leave the ordinary pool, exactly the cast's heroes
// join after the marks under `h<n>-…` keys, mirror reflects marks only (count = marks × mult + heroes), OVERLAP's sort
// runs over the full list, and the caches stay honest.
import assert from 'node:assert/strict';
import { buildPlacements, castKeepOutZones, CAST_HERO_INDEX_BASE } from './buildPlacements.js';
import { computeGeometrySoA, geometrySignature, castZonesKey } from './placement.js';
import { castStage } from './castStage.js';
import { heroRoleOf } from './cast.js';
import { mirrorMultiplier } from '../data/layout-modes.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const SEED = 0x1a4f;
const hex = (i) => i.toString(16).padStart(8, '0');
const construct = (i) => ({ id: `user:cn-${hex(i)}`, category: 'construct', weight: 'medium', svg: '' });
const creature = (i) => ({
  id: `user:cr-${hex(i)}`,
  category: 'creature',
  source: 'wetlab',
  weight: 'medium',
  svg: '',
});
const mark = (id, weight) => ({ id, weight });
const POOL = [mark('a', 'heavy'), construct(1), mark('b', 'medium'), creature(2), construct(3), mark('c', 'light')];
const HERO_IDS = new Set(POOL.filter((a) => heroRoleOf(a) === 'hero').map((a) => a.id));
const PALETTE = { swatches: ['#111111', '#222222', '#333333', '#444444'] };
const CAPS = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const LAYOUT = {
  composition: 'default',
  mode: 'grid',
  count: 120,
  scale: [0.4, 0.8],
  rotate: [0, 45],
  alpha: [60, 100],
  jitter: 10,
  density: 100,
  zTiers: 1,
  bleed: false,
  mirror: 'off',
  overlap: true,
  displacement: 0,
  noiseFreq: 0.005,
  noiseSpeed: 0.5,
};
const build = (over = {}, layout = {}) =>
  buildPlacements({
    layoutParams: { ...LAYOUT, ...layout },
    seed: SEED,
    activeAssets: POOL,
    palette: PALETTE,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    ...over,
  });
// The fixture cast: castStage over the layout's own (zone-free) grid points, as C4 will call it.
const castFor = (layout = {}, over = {}) => {
  const lp = { ...LAYOUT, ...layout };
  const pts = computeGeometrySoA({ ...lp, seed: SEED, count: lp.count, canvasW: W, canvasH: H });
  return castStage({
    points: pts,
    pool: POOL,
    count: 3,
    room: 0.35,
    scaleRange: [0.4, 0.8],
    seed: SEED,
    canvasW: W,
    canvasH: H,
    ...over,
  });
};
const CAST = castFor();
assert.ok(CAST.heroes.length >= 2 && CAST.zones.length === CAST.heroes.length, 'the fixture casts heroes');
const isHero = (it) => it.castSlot !== undefined;
const strictlyInside = (it, zones) => zones.some((z) => Math.hypot(it.x - z.x, it.y - z.y) < z.r - 1e-9);

// 1 — CAST off: null, undefined, absent and a non-record are byte-identical (cached and uncached).
{
  const ref = JSON.stringify(build());
  for (const cast of [null, undefined, {}, { v: 99 }, 'cast', 7])
    assert.equal(JSON.stringify(build({ cast })), ref, `cast ${JSON.stringify(cast)} reads as off`);
  const cache = {};
  build({ cache });
  assert.equal(JSON.stringify(build({ cache, cast: null })), ref, 'cached path, cast null');
  const sigOff = geometrySignature({ mode: 'grid', count: 10 });
  assert.deepEqual(geometrySignature({ mode: 'grid', count: 10, castZones: null }), sigOff, 'null zones sign as off');
  assert.equal(castZonesKey(null), 0);
  ok('CAST off is byte-identical (null / undefined / non-record; cached; geometry signature)');
}

// 2 — keep-out: no ordinary mark centre inside a zone, and the rejection is index-stable.
{
  const { items } = build({ cast: CAST });
  const marks = items.filter((it) => !isHero(it));
  assert.ok(marks.length > 0);
  for (const it of marks) assert.ok(!strictlyInside(it, CAST.zones), `mark ${it.key} stands in a zone`);
  const p = { ...LAYOUT, seed: SEED, count: LAYOUT.count, canvasW: W, canvasH: H };
  const free = computeGeometrySoA(p);
  const kept = computeGeometrySoA({ ...p, castZones: CAST.zones });
  const byIndex = new Map();
  for (let k = 0; k < free.n; k++) byIndex.set(free.index[k], k);
  let rejected = 0;
  for (let k = 0; k < free.n; k++) if (strictlyInside({ x: free.x[k], y: free.y[k] }, CAST.zones)) rejected++;
  assert.ok(rejected > 0, 'the fixture zones reject something');
  assert.equal(kept.n, free.n - rejected, 'exactly the points inside a zone leave');
  for (let k = 0; k < kept.n; k++) {
    const f = byIndex.get(kept.index[k]);
    for (const lane of ['x', 'y', 't', 'uScale', 'uScaleY', 'uRot', 'uAlpha', 'depth'])
      assert.equal(kept[lane][k], free[lane][f], `index ${kept.index[k]} keeps its ${lane}`);
  }
  ok(`keep-out: no mark centre in a zone; ${rejected} points rejected, every survivor index-stable`);
}

// 3 — hero-role assets leave the ordinary pool while a cast stands (and only then).
{
  const off = build().items;
  assert.ok(
    off.some((it) => HERO_IDS.has(it.assetId)),
    'CAST off: hero assets deal as ordinary marks',
  );
  const on = build({ cast: CAST }).items.filter((it) => !isHero(it));
  for (const it of on) assert.ok(!HERO_IDS.has(it.assetId), `mark ${it.key} drew a hero asset`);
  // An empty cast record still stands (CAST on, nobody cast): the pool is marks only, nothing rejected.
  const empty = build({ cast: { v: 1, lead: null, heroes: [], zones: [] } }).items;
  assert.equal(empty.length, build().items.length, 'an empty cast rejects nothing');
  for (const it of empty) assert.ok(!HERO_IDS.has(it.assetId));
  // A pool of heroes only: no ordinary marks, the heroes alone.
  const heroesOnly = POOL.filter((a) => HERO_IDS.has(a.id));
  const solo = build({ cast: CAST, activeAssets: heroesOnly }).items;
  assert.equal(solo.length, CAST.heroes.length);
  assert.ok(solo.every(isHero));
  ok('hero assets leave the ordinary pool while a cast stands; a heroes-only pool deals heroes alone');
}

// 4 — exactly the cast's heroes, after the marks, keyed h<n>-<assetId>, at the cast's spot and size.
{
  const { items } = build({ cast: CAST });
  const heroes = items.filter(isHero);
  assert.equal(heroes.length, CAST.heroes.length, 'one item per cast hero');
  const firstHero = items.findIndex(isHero);
  assert.ok(items.slice(firstHero).every(isHero), 'heroes come after every mark');
  for (const h of CAST.heroes) {
    const it = heroes.find((x) => x.castSlot === h.slot);
    assert.ok(it, `hero ${h.slot} present`);
    assert.equal(it.key, `${h.slot}-${h.assetId}`);
    assert.match(it.key, /^h\d+-/);
    assert.equal(it.assetId, h.assetId);
    assert.equal(it.x, h.x);
    assert.equal(it.y, h.y);
    assert.equal(it.scale, h.scale);
    assert.equal(it.scaleY, h.scale);
    assert.equal(it.index, CAST_HERO_INDEX_BASE + Number(h.slot.slice(1)));
    assert.equal(it.castLead === true, CAST.lead === h.slot, `lead flag on ${h.slot}`);
  }
  for (const it of items.filter((x) => !isHero(x))) assert.match(it.key, /^p\d+-/, 'marks keep their p keys');
  // A hero whose asset left the layer's pool cannot be drawn.
  const gone = build({ cast: CAST, activeAssets: POOL.filter((a) => a.id !== CAST.heroes[0].assetId) }).items;
  assert.equal(gone.filter(isHero).length, CAST.heroes.length - 1);
  ok('exactly the cast heroes, after the marks, h<n>-<assetId> keys, cast spot + size, lead flagged');
}

// 5 — MIRROR reflects ordinary marks only: count = marks × mult + heroes, no copy in a zone.
for (const mirror of ['x', 'y', 'xy']) {
  const cast = castFor({ mirror }, { symmetry: mirror });
  const { items } = build({ cast }, { mirror });
  const heroes = items.filter(isHero);
  const originals = items.filter((it) => !isHero(it) && !/-m[xy]{1,2}$/.test(it.key));
  const mult = mirrorMultiplier(mirror);
  assert.equal(heroes.length, cast.heroes.length, `${mirror}: heroes once`);
  assert.equal(items.length, originals.length * mult + heroes.length, `${mirror}: marks × ${mult} + heroes`);
  assert.ok(!heroes.some((it) => /-m/.test(it.key)), `${mirror}: no hero copy`);
  for (const it of items.filter((x) => !isHero(x)))
    assert.ok(!strictlyInside(it, cast.zones), `${mirror}: ${it.key} stands in a zone`);
  const zs = castKeepOutZones(cast.zones, mirror, W, H);
  assert.equal(zs.length, cast.zones.length * mult);
}
ok('MIRROR x / y / xy: marks × mult + heroes, heroes never copied, no reflected mark in a zone');

// 6 — OVERLAP off sorts the full list (heroes included) small-first, as today.
{
  const { items } = build({ cast: CAST }, { overlap: false });
  assert.equal(items.filter(isHero).length, CAST.heroes.length);
  for (let k = 1; k < items.length; k++) assert.ok(items[k - 1].scale <= items[k].scale, 'small-first over all');
  ok('OVERLAP off: one small-first sort over marks and heroes');
}

// 7 — caches: a fresh cast with the same zones keeps the geometry; new zones bust it; the pool stays SoA-indexed.
{
  const cache = {};
  const a = build({ cache, cast: CAST });
  const sig = cache.geoSig;
  const b = build({ cache, cast: JSON.parse(JSON.stringify(CAST)) });
  assert.deepEqual(cache.geoSig, sig, 'a fresh record with the same zones signs the same (a hit)');
  assert.equal(cache.itemPool.length, cache.soa.n, 'heroes never enter the item pool');
  assert.equal(JSON.stringify(b.items), JSON.stringify(a.items), 'a pooled rebuild matches');
  const moved = { ...CAST, zones: CAST.zones.map((z) => ({ ...z, x: z.x + 5 })) };
  build({ cache, cast: moved });
  assert.notDeepEqual(cache.geoSig, sig, 'moved zones bust the geometry');
  // Back to CAST off on the same cache: the build is today's, exactly.
  assert.equal(JSON.stringify(build({ cache, cast: null })), JSON.stringify(build()), 'cache returns to off');
  ok('caches honest: stable zones hit, moved zones bust, the pool never holds heroes, back-to-off exact');
}

// 8 — the type hero: its zone keeps the marks out, but it is drawn by its own FIELD block, never as a hero item.
{
  const lcg = (x) => () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296;
  const piece = GIBSON[0];
  const { stamps, layout } = placePiece(piece, lcg(1), { aspect: W / H });
  const poem = { poetId: 'gibson', pieceId: piece.id, layout, aspect: W / H, stamps };
  const cast = castFor({}, { poem });
  const type = cast.heroes.find((h) => h.kind === 'type');
  assert.ok(type, 'the fixture poem is cast');
  const { items } = build({ cast });
  const heroes = items.filter(isHero);
  assert.equal(heroes.length, cast.heroes.length - 1, 'every hero but the type hero');
  assert.ok(!heroes.some((it) => it.castSlot === type.slot));
  const tz = cast.zones[cast.heroes.indexOf(type)];
  for (const it of items.filter((x) => !isHero(x))) assert.ok(!strictlyInside(it, [tz]), `${it.key} in the poem zone`);
  ok('type hero: its zone keeps marks out; it is not drawn as a hero item (FIELD draws it)');
}

console.log(`castPlacement selfcheck: ${n} ok`);
