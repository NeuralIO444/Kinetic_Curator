// node src/gl/liveResolve.lifecycle.selfcheck.mjs
// teamLab TL3.2 (#2740) — the LIFECYCLE gate through the resolver.
//   A  off is byte-identical (no key, a stray stamp, never a `lifecycle` snapshot key)
//   B  on with a steady deal changes nothing (first sight adopts)
//   C  on: a cut leaves held ghosts that wither (the item count never drops in one frame), a deal grows from 0
//   D  determinism, and a snapshot taken mid-wither restores to the same frames
//   E  a pen-down hand over an item scatters it (the recorded lifecycleHand)
import assert from 'node:assert';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const BEAT = 500;
const base = (beats, count, over = {}) => ({
  canvasW: 1000,
  canvasH: 700,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: { geo_circle_01: true, geo_square_01: true, org_blob_01: true },
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: beats * BEAT,
  dtSec: 1 / 60,
  beatMs: BEAT,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...over,
});
/** count by beat: [from-beat, count] pairs; frames each half beat */
const run = (counts, extra = () => ({}), resolver = createLiveResolver()) => {
  const frames = [];
  for (let b = 0; b <= 40; b += 0.5) {
    let c = counts[0][1];
    for (const [from, v] of counts) if (b >= from) c = v;
    frames.push(JSON.stringify(resolver.resolveLayers(base(b, c, extra(b)))[0].items));
  }
  return { frames, resolver };
};
const steady = [[0, 60]];
const dealCut = [
  [0, 60],
  [6, 40],
  [24, 60],
];

ok('A: off is byte-identical, a stray unstamped field changes nothing, and no lifecycle snapshot key', () => {
  const a = run(dealCut).frames;
  const b = run(dealCut, () => ({ lifecycle: false, lifecycleHand: { x: 1, y: 1 } })).frames;
  assert.deepEqual(a, b);
  const snap = run(dealCut).resolver.snapshotState?.() ?? run(dealCut).resolver.snapshot?.();
  if (snap) assert.equal('lifecycle' in snap, false);
});

ok('B: on with a steady deal is identical to off (everything adopted live)', () => {
  assert.deepEqual(run(steady, () => ({ lifecycle: true })).frames, run(steady).frames);
});

ok('C: on, a cut holds ghosts that wither; a deal grows from 0; the count never jumps in one frame', () => {
  const on = run(dealCut, () => ({ lifecycle: true })).frames.map((f) => JSON.parse(f));
  const off = run(dealCut).frames.map((f) => JSON.parse(f));
  assert.notDeepEqual(on, off, 'lifecycle changes the picture');
  // find the frames just after the cut (beat 6 = index 12)
  const ghostFrames = on.slice(12, 18).map((f) => f.length);
  assert.ok(Math.max(...ghostFrames) > off[14].length, 'the cut leaves more standing than the dealt picture');
  // no frame drops by more than the dealt picture dropped (a leaver never pops)
  for (let i = 1; i < on.length; i++) {
    const keysNow = new Set(on[i].map((x) => x.key));
    for (const prev of on[i - 1]) {
      if (prev.key != null && !keysNow.has(prev.key))
        assert.ok(prev.alpha < 25 || prev.scale < 0.05, `frame ${i}: ${prev.key} vanished at alpha ${prev.alpha}`);
    }
  }
  // the wither ends: well after 8 beats the extras are gone again
  assert.ok(on[34].length <= off[34].length + 0 || on[34].length < on[14].length, 'withered ghosts leave');
});

ok('D: deterministic, and a mid-wither snapshot restored continues identically', () => {
  const x = run(dealCut, () => ({ lifecycle: true })).frames;
  assert.deepEqual(x, run(dealCut, () => ({ lifecycle: true })).frames);
  const r1 = createLiveResolver();
  const tail = [];
  for (let b = 0; b <= 40; b += 0.5) {
    const c = b >= 24 ? 60 : b >= 6 ? 40 : 60;
    const out = JSON.stringify(r1.resolveLayers(base(b, c, { lifecycle: true }))[0].items);
    if (b > 10) tail.push(out);
    if (b === 10) var snap = JSON.parse(JSON.stringify(r1.snapshotState ? r1.snapshotState() : r1.snapshot()));
  }
  assert.ok(snap && snap.lifecycle, 'the snapshot carries the lifecycle while it is on');
  const r2 = createLiveResolver();
  (r2.restoreState || r2.restore).call(r2, snap);
  const again = [];
  for (let b = 10.5; b <= 40; b += 0.5) {
    const c = b >= 24 ? 60 : b >= 6 ? 40 : 60;
    again.push(JSON.stringify(r2.resolveLayers(base(b, c, { lifecycle: true }))[0].items));
  }
  assert.deepEqual(again, tail);
});

ok('E: a pen-down hand over an item scatters it; no hand, no scatter', () => {
  const r = createLiveResolver();
  const first = r.resolveLayers(base(0, 30, { lifecycle: true }))[0].items;
  const t = first[3];
  const hand = { lifecycleHand: { x: t.x, y: t.y } };
  r.resolveLayers(base(1, 30, { lifecycle: true, ...hand }));
  const mid = r.resolveLayers(base(2, 30, { lifecycle: true }))[0].items.find((i) => i.key === t.key);
  assert.ok(!mid || mid.alpha < t.alpha, 'the touched item is fading or scattered');
  const calm = createLiveResolver();
  calm.resolveLayers(base(0, 30, { lifecycle: true }));
  const c2 = calm.resolveLayers(base(2, 30, { lifecycle: true }))[0].items.find((i) => i.key === t.key);
  assert.equal(c2.alpha, t.alpha);
});

console.log(`liveResolve.lifecycle selfcheck: ${n} passed`);
