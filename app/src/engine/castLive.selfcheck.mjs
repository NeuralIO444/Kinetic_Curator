// castLive.selfcheck.mjs — Casting C4 (#2599): the live seam. CAST off is the old pipeline exactly, CAST on holds a cast
// per layer, the cast's heroes land at their spots and sizes, the held cast equals a fresh one, and the key predicate
// that stops a second hero scale is the key buildPlacements gives a hero.
import assert from 'node:assert/strict';
import { castForLayer, isCastHeroKey } from './castLive.js';
import { buildPlacements } from './buildPlacements.js';
import { heroRoleOf } from './cast.js';
import { heroFootprintPx } from './castStage.js';
import { createHash } from 'node:crypto';

const CAST_PIN = 'cdb6639096d663902ff5f51f5ed8ee84494b69b423e3358519d95bac56b45dfd';
let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const SEED = 0x1a4f;
const hex = (i) => i.toString(16).padStart(8, '0');
const POOL = [
  { id: 'a', weight: 'heavy' },
  { id: `user:cn-${hex(1)}`, category: 'construct', weight: 'medium', svg: '' },
  { id: 'b', weight: 'medium' },
  { id: `user:cr-${hex(2)}`, category: 'creature', source: 'wetlab', weight: 'medium', svg: '' },
  { id: `user:cn-${hex(3)}`, category: 'construct', weight: 'medium', svg: '' },
  { id: 'c', weight: 'light' },
];
const MARKS_ONLY = POOL.filter((a) => heroRoleOf(a) !== 'hero');
const CAPS = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const LP = {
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
const PALETTE = { swatches: ['#111111', '#222222', '#333333', '#444444'] };
const cast = (over = {}) =>
  castForLayer({
    castOn: true,
    layoutParams: LP,
    seed: SEED,
    activeAssets: POOL,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    ...over,
  });
const build = (c, over = {}) =>
  buildPlacements({
    cast: c,
    layoutParams: LP,
    seed: SEED,
    activeAssets: POOL,
    palette: PALETTE,
    caps: CAPS,
    canvasW: W,
    canvasH: H,
    ...over,
  });

// 1 — CAST off / nothing to cast: null, and null deals today's pipeline byte for byte.
{
  for (const castOn of [false, undefined, null, 'yes', 1]) assert.equal(cast({ castOn }), null, `castOn ${castOn}`);
  assert.equal(cast({ activeAssets: MARKS_ONLY }), null, 'a pool with no hero casts nobody');
  assert.equal(cast({ layoutParams: null }), null);
  assert.equal(JSON.stringify(build(null)), JSON.stringify(build(cast({ castOn: false }))), 'off = the old deal');
  ok('CAST off (and a pool without heroes) gives null — the deal is byte-identical');
}

// 2 — CAST on: a standing cast, deterministic, defaults honoured; castCount/castRoom ride the layout params.
{
  const c = cast();
  assert.ok(c && c.heroes.length >= 2 && c.zones.length === c.heroes.length, 'heroes stand');
  assert.equal(JSON.stringify(cast()), JSON.stringify(c), 'the same inputs cast the same');
  assert.equal(cast({ layoutParams: { ...LP, castCount: 1 } }).heroes.length, 1, 'castCount 1 → one hero');
  assert.equal(cast({ layoutParams: { ...LP, castCount: 0 } }).heroes.length, 0, 'castCount 0 → an empty cast stands');
  const roomy = cast({ layoutParams: { ...LP, castRoom: 1 } });
  const tight = cast({ layoutParams: { ...LP, castRoom: 0 } });
  assert.ok(roomy.zones[0].r > tight.zones[0].r, 'castRoom widens the keep-out');
  ok('CAST on: a deterministic cast; castCount and castRoom ride the layout params');
}

// 3 — the hold: a steady layer reuses the very cast; any input the cast reads recasts.
{
  const hold = {};
  const a = cast({ hold });
  assert.equal(cast({ hold }), a, 'held: the same object back');
  const b = cast({ hold, seed: SEED + 1 });
  assert.notEqual(b, a, 'a new seed recasts');
  assert.equal(JSON.stringify(b), JSON.stringify(cast({ seed: SEED + 1 })), 'the held recast equals a fresh one');
  const c = cast({ hold, canvasW: 1200 });
  assert.equal(JSON.stringify(c), JSON.stringify(cast({ canvasW: 1200 })), 'canvas change recasts');
  const pool2 = POOL.filter((x) => x.id !== POOL[1].id);
  assert.equal(
    JSON.stringify(cast({ hold, activeAssets: pool2 })),
    JSON.stringify(cast({ activeAssets: pool2 })),
    'a pool change recasts',
  );
  assert.equal(cast({ hold, castOn: false }), null, 'switching CAST off drops the cast at once');
  ok('the hold reuses a steady cast; seed, canvas and pool changes recast; held = fresh');
}

// 4 — first frame: every cast hero is dealt at its spot and size, upright, keyed h<slot>-… (so the rig skips its scale).
{
  const c = cast();
  const items = build(c).items;
  const heroes = items.filter((it) => it.castSlot !== undefined);
  assert.equal(heroes.length, c.heroes.length, 'one item per hero');
  for (const h of c.heroes) {
    const it = heroes.find((x) => x.castSlot === h.slot);
    assert.ok(it, `${h.slot} dealt`);
    assert.equal(it.x, h.x, `${h.slot} x`);
    assert.equal(it.y, h.y, `${h.slot} y`);
    assert.equal(it.scale, h.scale, `${h.slot} size`);
    assert.equal(it.assetId, h.assetId);
    assert.ok(isCastHeroKey(it.key), `${it.key} is a cast-hero key`);
  }
  for (const it of items.filter((x) => x.castSlot === undefined))
    assert.ok(!isCastHeroKey(it.key), `${it.key} is a mark`);
  ok('first frame: the heroes stand at the cast’s spots and sizes under h<slot>-… keys; marks keep p… keys');
}

// 5 — the key predicate is exact.
{
  for (const k of ['h0-user:cr-00000002', 'h11-x']) assert.ok(isCastHeroKey(k), k);
  for (const k of ['p0-a', 'h-x', 'hx-a', 'h123-a', '', null, undefined, 4, 'xh0-a', 'p3-h0-a'])
    assert.ok(!isCastHeroKey(k), String(k));
  ok('isCastHeroKey: h<slot>- only');
}

// 6 — the footprint ruling (2026-12-07): a cast hero's keep-out is its DRAWN size (no HERO_CREATURE_SCALE), and the
// cast the fixture deals is pinned, so any later move of a cast deal is a deliberate re-pin.
{
  const c = cast();
  const byId = new Map(POOL.map((a) => [a.id, a]));
  for (const h of c.heroes) {
    const z = c.zones.find((q) => q.x === h.x && q.y === h.y);
    const want = heroFootprintPx(byId.get(h.assetId), h.scale) * (1 + h.room);
    assert.ok(z && Math.abs(z.r - want) < 0.01, `${h.slot}: zone r ${z && z.r} vs ${want}`);
  }
  assert.equal(
    createHash('sha256').update(JSON.stringify(c)).digest('hex'),
    CAST_PIN,
    'the fixture cast moved: re-pin on purpose',
  );
  ok('footprint = drawn size (no creature factor); the fixture cast is pinned');
}

console.log(`castLive.selfcheck: ${n} checks passed`);
