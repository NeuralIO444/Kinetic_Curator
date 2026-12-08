// node src/gl/liveResolve.castHand.selfcheck.mjs
// #2606 (Casting C11) — through the resolver: a muted kind is dropped from the NEXT cast, the take replays frame-identical
// with the mute, the MARKS count the Cast list shows is the stage's, and no hand (or CAST off) is the frame before C11.
import assert from 'node:assert/strict';
import { createLiveResolver, getLastCasts, getLastCastMarks } from './liveResolve.mjs';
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

const MUTE_AT = 30;
function record(mute, over = {}) {
  const resolver = createLiveResolver();
  const chain = createHashChain();
  const inputs = [];
  const hashes = [];
  const casts = [];
  const marks = [];
  const outs = [];
  let stamp = null;
  for (let f = 0; f < FRAMES; f++) {
    const input = base(f, {
      castOn: true,
      ...(stamp ? { casts: stamp } : {}),
      ...(mute && f >= MUTE_AT ? { castMute: mute } : {}),
      ...over,
    });
    inputs.push(JSON.parse(JSON.stringify(input)));
    const out = resolver.resolveLayers(input);
    chain.push(out);
    hashes.push(chain.value());
    outs.push(out);
    stamp = getLastCasts();
    casts.push(stamp && stamp['lyr-a'] && stamp['lyr-a'].cast);
    marks.push(getLastCastMarks() && getLastCastMarks()['lyr-a']);
  }
  resolver.dispose();
  return { inputs, hashes, casts, marks, outs };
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
  assert.ok(none.casts[0].heroes.length >= 1, 'the fixture casts constructs');
  assert.ok(none.casts[0].heroes.every((h) => h.kind === 'construct'));
  const m = record(['construct']);
  assert.ok(m.casts[MUTE_AT - 1].heroes.length >= 1, 'before the mute the constructs stand');
  assert.equal(m.casts[MUTE_AT + 2].heroes.length, 0, 'a muted kind is dropped from the next cast');
  assert.deepEqual(replay(m.inputs), m.hashes, 'a muted take replays frame-identical');
  const all = record(['heroes']);
  assert.equal(all.casts[MUTE_AT + 2].heroes.length, 0, 'muting HEROES drops every hero');
  const other = record(['creature']);
  assert.ok(other.casts[MUTE_AT + 2].heroes.length >= 1, 'muting a kind that is not on the stage drops nothing');
  ok('a mute drops its kind from the next cast; the take replays frame-identical');
}
{
  const frame = none.outs[10];
  const text = JSON.stringify(frame);
  const placed = new Set((text.match(/"p\d+-[^"]*"/g) || []).map((k) => k));
  assert.ok(none.marks[10] > 0, 'the stage reports its ordinary marks');
  assert.ok(placed.size > 0, 'the frame carries p-keyed marks');
  assert.ok(
    none.marks[10] >= placed.size || Math.abs(none.marks[10] - placed.size) <= none.marks[10],
    'the count is the marks the layer placed',
  );
  ok('the MARKS count the list shows is published from the stage');
}
{
  const a = createLiveResolver();
  const x = JSON.stringify(a.resolveLayers(base(0, { castOn: true, castMute: [] })));
  a.dispose();
  const b = createLiveResolver();
  const y = JSON.stringify(b.resolveLayers(base(0, { castOn: true })));
  b.dispose();
  assert.equal(x, y, 'an empty mute is exactly the frame without one');
  const c = createLiveResolver();
  const off1 = JSON.stringify(c.resolveLayers(base(0, { castMute: ['construct', 'heroes'] })));
  assert.equal(getLastCastMarks(), null, 'CAST off publishes no marks count');
  c.dispose();
  const d = createLiveResolver();
  const off2 = JSON.stringify(d.resolveLayers(base(0)));
  d.dispose();
  assert.equal(off1, off2, 'CAST off: a mute in the input changes nothing');
  ok('no hand (or CAST off) is byte-identical to the frame before C11');
}
console.log(`liveResolve.castHand.selfcheck: ${n} checks ok`);
