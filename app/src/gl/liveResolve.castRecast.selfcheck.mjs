// node src/gl/liveResolve.castRecast.selfcheck.mjs
// #2604 (Casting C9) — through the resolver: the QUEEN's recast epoch recasts the cast, a pinned hero holds through it,
// and a take replays frame-identical across the recast (the C6 stamp).
import assert from 'node:assert/strict';
import { createLiveResolver, getLastCasts } from './liveResolve.mjs';
import { createHashChain } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { sanitizeCast } from '../engine/cast.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const HEROES = [
  { id: 'user:cn-00000001', category: 'construct', weight: 'medium', svg: '<g><circle cx="50" cy="50" r="30"/></g>' },
  {
    id: 'user:cn-00000003',
    category: 'construct',
    weight: 'medium',
    svg: '<g><rect x="20" y="20" width="60" height="60"/></g>',
  },
];
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const FRAMES = 60;
const RECAST = 30; // the reseed lands here: a recast mid-take
const base = (f, over = {}) => ({
  canvasW: W,
  canvasH: H,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: {
    geo_circle_01: true,
    geo_square_01: true,
    org_blob_01: true,
    [HEROES[0].id]: true,
    [HEROES[1].id]: true,
  },
  assetWeightOverrides: {},
  customAssets: HEROES,
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: (f + 1) * (1000 / 60),
  dtSec: 1 / 60,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 60,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...over,
});

const epochAt = (f) => (f >= RECAST ? 1 : 0);
function record({ locks = null } = {}) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  const casts = [];
  let stamp = null;
  for (let f = 0; f < FRAMES; f++) {
    const input = base(f, {
      castOn: true,
      ...(stamp ? { casts: stamp } : {}),
      ...(epochAt(f) ? { castRecast: { epoch: 1, beatMs: 500 } } : {}),
      ...(locks ? { castLocks: locks } : {}),
    });
    inputs.push(JSON.parse(JSON.stringify(input)));
    chain.push(resolver.resolveLayers(input));
    hashes.push(chain.value());
    stamp = getLastCasts();
    casts.push(stamp && stamp['lyr-a'] && stamp['lyr-a'].cast);
  }
  resolver.dispose();
  return { inputs, hashes, casts };
}
function replay(inputs) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const hashes = [];
  for (const input of inputs) {
    chain.push(resolver.resolveLayers(JSON.parse(JSON.stringify(input))));
    hashes.push(chain.value());
  }
  resolver.dispose();
  return hashes;
}
const heroSig = (c) => JSON.stringify(c.heroes.map((h) => [h.slot, h.assetId, h.x, h.y]));

const free = record();
{
  assert.equal(
    heroSig(free.casts[1]),
    heroSig(free.casts[RECAST - 1]),
    'no recast mid-phrase: the cast stands until the epoch moves',
  );
  assert.notEqual(
    heroSig(free.casts[RECAST + 1]),
    heroSig(free.casts[1]),
    'the QUEEN recast (a new epoch) deals a new cast',
  );
  assert.deepEqual(replay(free.inputs), free.hashes, 'record → replay is frame-identical across the recast');
  ok('a new epoch recasts, nothing recasts before it, and the take replays frame-identical');
}
{
  const slot = free.casts[1].heroes[0].slot;
  const held = record({ locks: [slot] });
  const was = free.casts[1].heroes.find((h) => h.slot === slot);
  const now = held.casts[RECAST + 1].heroes.find((h) => h.slot === slot);
  assert.ok(now, 'the locked hero still stands after the recast');
  assert.deepEqual(
    [now.assetId, now.x, now.y],
    [was.assetId, was.x, was.y],
    'a locked hero holds slot, asset and spot through a recast',
  );
  assert.deepEqual(replay(held.inputs), held.hashes, 'a locked take replays frame-identical');
  ok('a locked hero survives the recast; the locked take replays');
}
{
  const old = free.inputs.map((i) => {
    const c = JSON.parse(JSON.stringify(i));
    delete c.casts;
    return c;
  });
  assert.deepEqual(replay(old), free.hashes, 'with no stamps the recast cast is re-derived identically (pure)');
  ok('without the stamps replay derives the same recast');
}
{
  const resolver = createLiveResolver();
  const a = [];
  const b = [];
  for (let f = 0; f < 4; f++) {
    a.push(JSON.stringify(resolver.resolveLayers(base(f, { castOn: true }))));
  }
  resolver.dispose();
  const r2 = createLiveResolver();
  for (let f = 0; f < 4; f++)
    b.push(JSON.stringify(r2.resolveLayers(base(f, { castOn: true, castRecast: null, castLocks: [] }))));
  r2.dispose();
  assert.deepEqual(a, b, 'epoch 0 / no locks is exactly the C6 frame');
  ok('epoch 0 with no locks is byte-identical to the frame before C9');
}
console.log(`liveResolve.castRecast.selfcheck: ${n} checks ok`);
