// node src/gl/liveResolve.castTypeMute.selfcheck.mjs
// #2693 (C11 gap) — through the resolver: muting TYPE (or HEROES) drops an armed poem from the NEXT cast, un-muting brings it
// back, the take replays frame-identical, and a mute with no poem armed changes nothing. Test-only.
import assert from 'node:assert/strict';
import { createLiveResolver, getLastCasts, getLastCastMarks } from './liveResolve.mjs';
import { createHashChain } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';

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

const lcg = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const POEM = (() => {
  const p = GIBSON[0];
  const { stamps, layout } = placePiece(p, lcg(1), { aspect: W / H });
  return { poetId: 'gibson', pieceId: p.id, layout, aspect: W / H, stamps };
})();
const isType = (h) => h.kind === 'type';
const MUTE_AT = 20;
const UNMUTE_AT = 40;
function record(mute, { poem = true } = {}) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  const casts = [];
  let stamp = null;
  for (let f = 0; f < FRAMES; f++) {
    const lp = base(f).layoutParams;
    const input = base(f, {
      castOn: true,
      layoutParams: poem ? { ...lp, fieldForm: POEM } : lp,
      ...(stamp ? { casts: stamp } : {}),
      ...(mute && f >= MUTE_AT && f < UNMUTE_AT ? { castMute: mute } : {}),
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

const none = record(null);
{
  assert.ok(none.casts[0].heroes.some(isType), 'the armed poem is a TYPE hero in the cast');
  const m = record(['type']);
  assert.ok(m.casts[MUTE_AT - 1].heroes.some(isType), 'before the mute the poem stands');
  assert.ok(!m.casts[MUTE_AT + 3].heroes.some(isType), 'muting TYPE drops the poem from the next cast');
  assert.ok(m.casts[MUTE_AT + 3].heroes.length >= 1, 'the other heroes stand (only the poem left)');
  assert.ok(m.casts[UNMUTE_AT + 3].heroes.some(isType), 'un-muting brings the poem back');
  assert.deepEqual(replay(m.inputs), m.hashes, 'a TYPE-muted take replays frame-identical');
  ok('muting TYPE drops the armed poem from the next cast; un-muting restores it; the take replays frame-identical');
}
{
  const h = record(['heroes']);
  assert.equal(h.casts[MUTE_AT + 3].heroes.length, 0, 'muting HEROES drops every hero, the poem too');
  const c = record(['construct']);
  assert.ok(c.casts[MUTE_AT + 3].heroes.some(isType), 'muting CONSTRUCT leaves the poem standing');
  ok('HEROES drops the poem with the rest; a kind mute leaves it');
}
{
  const a = record(['type'], { poem: false });
  const b = record(null, { poem: false });
  assert.deepEqual(a.hashes, b.hashes, 'with no poem armed a TYPE mute changes nothing');
  ok('a TYPE mute with no poem armed is the frame without it');
}
console.log(`liveResolve.castTypeMute.selfcheck: ${n} checks ok`);
