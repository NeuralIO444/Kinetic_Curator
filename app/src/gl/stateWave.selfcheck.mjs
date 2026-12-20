// node src/gl/stateWave.selfcheck.mjs
// teamLab TL5.3 (#2751, epic #2717, slice #2722) — with WASH on, state changes start per item at the wave.
//
// Matt's ruling (2026-12-16, on #2751): a seed change is a deal and stays hero-first; every other morph trigger ripples,
// CURATOR presses on a settled board included (they change mode / mirror / symmetry and leave the seed).
//
//   A  the loop: `stateWave` is in the resolver input only while WASH is on
//   B  off is byte-identical: frame hashes pinned from the tree BEFORE this slice (a3794b6), under both laws
//   C  a seed change stays hero-first with the wave on, alone or with a mode change (the same pre-slice hashes)
//   D  every other trigger ripples: ranked from the stage centre (the centre leads, the hero waits its turn), spread over WASH's span, all closed by t=1
//   E  a take replays what it was played with; a snapshot taken mid-ripple restores onto the same frames
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from './liveResolve.mjs';
import { createHashChain, createPerformanceRecorder, verifyPerformance } from './performanceFile.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { lawFor } from '../engine/motionLaw.mjs';
import { ASSETS } from '../data/assets/index.js';
import { waveRanks, euclidRank } from '../engine/wave.mjs';
import {
  CHOREO_MAX_DELAY,
  WAVE_HERO_LEADS,
  choreoPlan,
  isDealChange,
  transitionPlan,
  waveWindow,
} from '../engine/kernel/beatChoreo.mjs';
import { blendItems, planMorph, planMorphByKey } from '../engine/kernel/itemMorph.mjs';

const V0 = lawFor(0);
const V1 = lawFor(1);
const FRAMES = 170;
const CHANGE = 30;

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('stateWave.selfcheck');

/** One resolver input: 24 still marks; at CHANGE the named params / seed land, MIX 2 s at 120 BPM. `extra` rides every frame. */
function inputAt(f, change, extra = {}) {
  const on = f >= CHANGE;
  return {
    layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed: on && change.seed !== undefined ? change.seed : 1234,
    paletteId: 'bone',
    paletteOverrides: null,
    userPalettes: [],
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      mode: 'scatter',
      count: 24,
      lifeDrift: 0,
      kinemeBreath: 0,
      kinemeDrift: 0,
      ...(on ? change.params : {}),
    },
    caGrid: null,
    enabledAssets: on && change.enabled ? change.enabled : null,
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    batchPaused: false,
    focusSwap: false,
    loopTimeMs: f * (1000 / 60),
    dtSec: 1 / 60,
    perfClampOverride: null,
    perfTier1: false,
    assetThin: false,
    slowRender: false,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.5, 1.5],
    effectiveAlpha: [20, 100],
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 2,
    beatMs: 500,
    ...extra,
  };
}

/** Run a change: the whole run's hash, and the standing morph's choreography one frame in. */
function run(change, extra, law = 1) {
  // drawLaw 0: the BEFORE hashes were taken in today's paint order (a3794b6); the wave, not the order, is under test —
  // WEAVE DO1 (#2895) moves a mirrored scene's copies beside their originals under the live draw law 1.
  const r = createLiveResolver({ motionLaw: law, drawLaw: 0 });
  const chain = createHashChain(null);
  let choreo = null;
  try {
    for (let f = 0; f < FRAMES; f++) {
      chain.push(r.resolveLayers(inputAt(f, change, extra)));
      if (f === CHANGE + 1) choreo = Object.values(r.snapshotState().morphState)[0]?.plan.choreo ?? null;
    }
  } finally {
    r.dispose();
  }
  return { hash: chain.value(), choreo };
}

const MODE = { params: { mode: 'grid' } };
const SEED = { seed: 777 };
const BOTH = { seed: 777, params: { mode: 'grid' } };
const MIRROR = { params: { mirror: 'x' } };
/** Frame-chain hashes of these runs on a3794b6, the tree before this slice. Never re-pin these to land a wave change. */
const BEFORE = [
  ['mode', MODE, 'e2da2b91ebaf7b5d'],
  ['seed', SEED, 'a9ae306bc706b5db'],
  ['seed + mode', BOTH, 'eb017fafa400bea4'],
  ['mirror', MIRROR, '4564960951a9d49e'],
];

// ── A ──
const LOOP = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
ok('A the loop stamps stateWave on the resolver input only while WASH is on', () => {
  const uses = LOOP.split('\n').filter((l) => l.includes('stateWave'));
  assert.equal(uses.length, 1, 'one line in the loop');
  const at = LOOP.indexOf('stateWave');
  const call = LOOP.lastIndexOf('resolver.resolveLayers({', at);
  assert.ok(call > 0 && LOOP.indexOf('\n    });', call) > at, 'the line sits inside the resolveLayers call');
  // run the loop's own expression, not a copy of it
  const expr = uses[0].trim().match(/^\.\.\.(\(.*\)),/)[1];
  const stamp = new Function('s', `return { ...${expr} };`);
  assert.deepEqual(stamp({ colorMode: 'WASH' }), { stateWave: true });
  for (const colorMode of ['FADE', 'INJECT', undefined, null, 'wash'])
    assert.deepEqual(stamp({ colorMode }), {}, `${colorMode}: no key at all`);
});

// ── B ──
ok('B1 WASH off: every transition hashes exactly as it did before this slice, under both laws', () => {
  for (const [name, change, hash] of BEFORE)
    for (const law of [0, 1]) assert.equal(run(change, {}, law).hash, hash, `${name}, law v${law}`);
});
ok('B2 only a literal true turns the wave on', () => {
  for (const stateWave of [false, null, undefined, 1, 'WASH'])
    assert.equal(run(MODE, { stateWave }).hash, BEFORE[0][2], String(stateWave));
});
ok('B3 with no wave the plan is the hero-first plan, same keys and all', () => {
  const items = scatterItems(20);
  assert.deepEqual(transitionPlan(items), choreoPlan(items));
  assert.deepEqual(planMorph(items, items, 7), planMorph(items, items, 7, null));
  assert.ok(!('delays' in planMorph(items, items, 7).choreo));
  assert.ok(!('delays' in planMorphByKey(items, items, 7, () => null).choreo), 'the poem review morph keeps its law');
});

// ── C ──
ok('C a seed change stays hero-first with the wave on, alone or with a mode change', () => {
  for (const [name, change, hash] of BEFORE.filter(([, c]) => c.seed !== undefined)) {
    const r = run(change, { stateWave: true });
    assert.ok(r.choreo && !r.choreo.delays, `${name}: hero-first slots`);
    assert.equal(r.hash, hash, `${name}: the pre-slice frames`);
  }
});
ok('C2 the deal test reads the seed field of the resolver’s own signature', () => {
  const src = readFileSync(new URL('./liveResolve.mjs', import.meta.url), 'utf8');
  assert.match(src, /const morphSig = \[\s*layoutParams\.mode,\s*layoutParams\.behave,\s*seed,\s*assetSig,/);
  assert.equal(isDealChange('a|b|1|x|off|none', 'c|d|1|y|x|quad'), false);
  assert.equal(isDealChange('a|b|1|x|off|none', 'a|b|2|x|off|none'), true);
  for (const bad of [undefined, null, 5, '', 'a|b']) assert.equal(isDealChange(bad, 'a|b|1|x|off|none'), true);
  assert.equal(isDealChange('a|b|1|x|off|none', undefined), true);
});

// ── D ──
/** Marks on a loose grid round the centre, far enough apart that each pairs with its own shifted self. */
function scatterItems(n, shift = 0) {
  return Array.from({ length: n }, (_, i) => ({
    assetId: 'a',
    n: i,
    x: 120 + (i % 5) * 180 + ((i * 37) % 23) + shift,
    y: 80 + Math.floor(i / 5) * 160 + ((i * 53) % 19),
    scale: i === 0 ? 3 : 1, // the hero stands in the corner, so centre-first and hero-first cannot be confused
    rotation: 0,
    alpha: 100,
  }));
}
const SIG = { from: 'scatter|still|1|x|off|none', to: 'grid|still|1|x|off|none' };

ok('D1 every non-seed trigger ripples on the stage: mode, behave, asset set, mirror, symmetry', () => {
  const triggers = [
    ['mode', MODE],
    ['behave', { params: { behave: 'orbit' } }],
    ['asset set', { enabled: Object.fromEntries(ASSETS.slice(0, 3).map((a) => [a.id, true])) }],
    ['mirror', MIRROR],
    ['symmetry', { params: { symmetry: 'quad' } }],
    [
      'a settled-board CURATOR press (mode + mirror + symmetry, same seed)',
      { params: { mode: 'grid', mirror: 'x', symmetry: 'quad' } },
    ],
  ];
  for (const [name, change] of triggers) {
    const off = run(change, {});
    assert.ok(off.choreo, `${name}: starts a morph`);
    const on = run(change, { stateWave: true });
    assert.ok(Array.isArray(on.choreo.delays), `${name}: ripples`);
    assert.notEqual(on.hash, off.hash, `${name}: the frames change`);
  }
});
ok('D2 the centre leads: starts are the wave rank from the stage centre × WASH’s span, the hero’s included', () => {
  const items = scatterItems(20);
  const plan = transitionPlan(items, { law: V1, ...SIG });
  const { rank, source } = waveRanks(items);
  assert.equal(source, 'hop');
  assert.equal(WAVE_HERO_LEADS, false, 'Matt’s ruling, 2026-12-16');
  const fromCentre = items.map((it) => euclidRank(it.x, it.y));
  const centre = fromCentre.indexOf(Math.min(...fromCentre));
  assert.equal(plan.hero, 0);
  assert.notEqual(centre, plan.hero, 'the fixture keeps the hero off the centre');
  assert.equal(plan.delays[centre], 0, 'the mark nearest the centre starts first');
  assert.equal(plan.delays.filter((d) => d === 0).length, 1, 'and it starts alone');
  assert.ok(plan.delays[plan.hero] > 0, 'the hero waits for the wave');
  for (let i = 0; i < items.length; i++) assert.equal(plan.delays[i], rank[i] * V1.wash.wave, `item ${i}`);
  assert.equal(Math.max(...plan.delays), V1.wash.wave, 'the last hop starts at the span');
  assert.ok(V1.wash.wave > CHOREO_MAX_DELAY, 'a wider spread than the hero-first 3/8');
  const v0 = transitionPlan(items, { law: V0, ...SIG });
  for (let i = 0; i < items.length; i++)
    assert.equal(v0.delays[i], fromCentre[i] * V0.wash.wave, `v0 ranks by distance, item ${i}`);
});
ok('D3 drawn: each mark holds still until its arrival and moves after it', () => {
  const from = scatterItems(20, -10);
  const to = scatterItems(20);
  const plan = planMorph(from, to, 99, { law: V1, ...SIG });
  const starts = new Array(20).fill(null);
  for (let k = 1; k < 1000; k++) {
    for (const it of blendItems(from, to, k / 1000, plan))
      if (starts[it.n] === null && Math.abs(it.x - from[it.n].x) > 1e-9) starts[it.n] = k / 1000;
  }
  plan.choreo.delays.forEach((d, i) => {
    assert.ok(starts[i] > d, `mark ${i} never moves before its arrival`);
    assert.ok(starts[i] - d < 0.01, `mark ${i} starts at ${starts[i]}, arrival ${d}`);
  });
});
ok('D4 arrivals ride the same front: no joiner shows before the wave reaches it', () => {
  const to = scatterItems(20);
  const plan = planMorph([], to, 5, { law: V1, ...SIG });
  for (const t of [0.1, 0.3, 0.5])
    for (const it of blendItems([], to, t, plan))
      if (t <= plan.choreo.delays[it.n]) assert.ok(it.scale === 0 || it.alpha === 0, `joiner ${it.n} at ${t}`);
});
ok('D5 every window closes by t=1, and empty or junk lists are safe', () => {
  for (let i = 0; i < 200; i++) {
    const { delay, dur } = waveWindow((i / 199) * V1.wash.wave, i, 11);
    assert.ok(delay + dur <= 1 + 1e-9 && dur >= 0.45 - 1e-9, `delay ${delay}, dur ${dur}`);
  }
  assert.deepEqual(transitionPlan([], { law: V1, ...SIG }), { hero: -1, slots: [], delays: [] });
  assert.deepEqual(transitionPlan(null, { law: V1, ...SIG }), { hero: -1, slots: [], delays: [] });
  const junk = transitionPlan([{ x: NaN, y: 1 }, {}, null], { law: V1, ...SIG }).delays;
  assert.ok(junk.every((d) => Number.isFinite(d) && d >= 0 && d <= V1.wash.wave));
});
ok('D6 the ripple is deterministic and lands on the same stage, on the same frame, as hero-first', () => {
  assert.equal(run(MODE, { stateWave: true }).hash, run(MODE, { stateWave: true }).hash);
  const a = createLiveResolver({ motionLaw: 1 });
  const b = createLiveResolver({ motionLaw: 1 });
  const landed = [];
  try {
    for (let f = 0; f < FRAMES; f++) {
      const x = JSON.stringify(a.resolveLayers(inputAt(f, MODE)));
      const y = JSON.stringify(b.resolveLayers(inputAt(f, MODE, { stateWave: true })));
      landed.push(x === y);
    }
  } finally {
    a.dispose();
    b.dispose();
  }
  assert.ok(landed.slice(0, CHANGE + 1).every(Boolean), 'identical up to the change');
  assert.ok(
    landed.slice(CHANGE + 10, CHANGE + 100).every((same) => !same),
    'different mid-flight',
  );
  assert.ok(landed.slice(CHANGE + 120).every(Boolean), 'identical once MIX is over');
});

// ── E ──
function record(extra) {
  const r = createLiveResolver({ motionLaw: 1 });
  const rec = createPerformanceRecorder({ motionLaw: 1 });
  try {
    for (let f = 0; f < FRAMES; f++) {
      const input = inputAt(f, MODE, extra);
      rec.onInput(input);
      rec.onOutput(r.resolveLayers(input));
    }
  } finally {
    r.dispose();
  }
  return rec.finish();
}
ok(
  'E1 a take replays as played: the flag is in a WASH take’s inputs, absent from any other, and decides the frames',
  () => {
    const wave = record({ stateWave: true });
    const plain = record({});
    assert.ok(JSON.stringify(wave.inputs).includes('stateWave'));
    assert.ok(!JSON.stringify(plain).includes('stateWave'), 'no trace in a take played without WASH');
    assert.ok(verifyPerformance(wave).ok);
    assert.ok(verifyPerformance(plain).ok);
    assert.equal(verifyPerformance({ ...wave, inputs: plain.inputs }).ok, false, 'without the flag it is another take');
  },
);
ok('E2 a snapshot taken mid-ripple restores onto the same frames', () => {
  const a = createLiveResolver({ motionLaw: 1 });
  const b = createLiveResolver({ motionLaw: 1 });
  try {
    const at = CHANGE + 50;
    const ha = createHashChain(null);
    const hb = createHashChain(null);
    for (let f = 0; f <= at; f++) a.resolveLayers(inputAt(f, MODE, { stateWave: true }));
    b.restoreState(JSON.parse(JSON.stringify(a.snapshotState())));
    for (let f = at + 1; f < FRAMES; f++) {
      const input = inputAt(f, MODE, { stateWave: true });
      hb.push(b.resolveLayers(input)); // the frame hash reads a snapshot's null and the live undefined alike (#1367)
      ha.push(a.resolveLayers(input));
      assert.equal(hb.value(), ha.value(), `frame ${f}`);
    }
  } finally {
    a.dispose();
    b.dispose();
  }
});

console.log(`stateWave.selfcheck: ${passed} checks passed`);
