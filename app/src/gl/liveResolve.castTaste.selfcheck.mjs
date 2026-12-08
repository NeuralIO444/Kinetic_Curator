// node src/gl/liveResolve.castTaste.selfcheck.mjs
// #2605 (Casting C10) — through the resolver: TASTE's recorded steps move the effective count / room / contrast, the take
// replays frame-identical with them, and no steps is exactly the frame before C10.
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

const STEP_AT = 30;
const stepsAt = (f, steps) => (f >= STEP_AT ? steps : null);
function record(steps, over = {}) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  const casts = [];
  let stamp = null;
  for (let f = 0; f < FRAMES; f++) {
    const st = stepsAt(f, steps);
    const input = base(f, {
      castOn: true,
      ...(stamp ? { casts: stamp } : {}),
      ...(st ? { castSteps: st } : {}),
      ...over,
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
const lp = (castCount, castRoom) => ({ layoutParams: { ...base(0).layoutParams, castCount, castRoom } });

const none = record(null);
{
  const room = record({ count: 0, room: 2, contrast: 0 });
  assert.equal(room.casts[STEP_AT - 1].heroes[0].room, room.casts[0].heroes[0].room, 'nothing moves before the step');
  assert.ok(
    Math.abs(room.casts[STEP_AT + 2].heroes[0].room - (room.casts[0].heroes[0].room + 2)) < 1e-9 ||
      room.casts[STEP_AT + 2].heroes[0].room === 1,
    'LOIS room steps raise the effective room (capped at 1)',
  );
  assert.deepEqual(replay(room.inputs), room.hashes, 'a take with a room step replays frame-identical');
  ok('LOIS room step: the effective room moves; the take replays frame-identical');
}
{
  const c = record({ count: -1, room: 0, contrast: 0 }, lp(2, 0.35));
  assert.equal(c.casts[0].heroes.length, 2);
  assert.equal(c.casts[STEP_AT + 2].heroes.length, 1, 'LOIS count −1: one fewer hero');
  assert.deepEqual(replay(c.inputs), c.hashes, 'replay matches');
  ok('LOIS count step: one fewer hero; replay matches');
}
{
  const d = record({ count: 0, room: 0, contrast: 2 });
  const sup = (cast) => cast.heroes.filter((h) => h.slot !== cast.lead).map((h) => h.scale);
  const before = sup(d.casts[0]);
  const after = sup(d.casts[STEP_AT + 2]);
  assert.ok(
    before.length && after.every((x, i) => x < before[i]),
    'DAVIS contrast: supporting heroes step smaller against the lead',
  );
  assert.equal(
    d.casts[STEP_AT + 2].heroes.find((h) => h.slot === d.casts[STEP_AT + 2].lead).scale,
    d.casts[0].heroes.find((h) => h.slot === d.casts[0].lead).scale,
    'the lead holds',
  );
  assert.deepEqual(replay(d.inputs), d.hashes, 'replay matches');
  ok('DAVIS contrast step: supporting heroes smaller, the lead holds; replay matches');
}
{
  const zero = record({ count: 0, room: 0, contrast: 0 });
  assert.deepEqual(zero.hashes, none.hashes, 'all-zero steps are exactly the frame without them');
  const off = createLiveResolver();
  const a = JSON.stringify(off.resolveLayers(base(0, { castSteps: { count: 1, room: 1, contrast: 1 } })));
  off.dispose();
  const r2 = createLiveResolver();
  const b = JSON.stringify(r2.resolveLayers(base(0)));
  r2.dispose();
  assert.equal(a, b, 'CAST off: steps in the input change nothing');
  ok('no steps (or CAST off) is byte-identical to the frame before C10');
}
console.log(`liveResolve.castTaste.selfcheck: ${n} checks ok`);
