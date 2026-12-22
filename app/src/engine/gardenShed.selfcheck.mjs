// gardenShed.selfcheck.mjs — GARDEN GD8 (#2844): governor shed rungs (pure; the hook waits its turn).
//
//   A order     the rungs run in the ruled order (G18): bloom, weave, trails, wakes, water, relax.
//   B cumulative level n sheds the first n rungs; clamps and junk levels read as 0 or the deepest level.
//   C report    every shed rung is named, in order; nothing is shed silently.
//   D weave     the rung (WV4 #2902) flips its own switch and leaves GD6's output alone.
//   E relax     the progress ramps over relaxBeats, the amplitude eases to the drift floor with no jump, and recovers.
//   F parity    level 0 is GD6 byte for byte: no input stamp, and GD6's own functions give the unshed answer.
//   G replay    deterministic, and the module reads no clock and no random.
import assert from 'node:assert/strict';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { withResolveTap } from '../gl/resolveTap.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { nextGovernorCut, shedSummary, GOVERNOR_RESTORE_CUTS, MIN_RENDER_SCALE } from '../hooks/governorCuts.js';
import { readFileSync } from 'node:fs';
import {
  GARDEN_SHED_RUNGS,
  GARDEN_SHED_MAX,
  gardenShedLevelOf,
  gardenShedNextLevel,
  gardenShedFor,
  gardenShedInput,
  gardenRelaxStep,
  gardenRelax,
} from './gardenShed.mjs';
import { tagGardenMotion, gardenShedReport } from './gardenTrails.mjs';
import { applyGarden } from './gardenOscillate.mjs';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const LAW = 3; // the garden law GD6 introduces (TRAILS_GARDEN_LAW is named at wiring)
const LIVE = lawFor(LIVE_MOTION_LAW);
const FLAGS = ['bloom', 'weave', 'trails', 'wakes', 'water', 'relax'];
const offSet = (s) => FLAGS.filter((f) => s[f]);

ok('A order: the ruled order, weave between bloom and trails', () => {
  assert.deepEqual(
    GARDEN_SHED_RUNGS.map((r) => r.id),
    ['bloom', 'weave', 'trails', 'wakes', 'water', 'relax'],
  );
  assert.equal(GARDEN_SHED_MAX, 6);
  assert.equal(GARDEN_SHED_RUNGS[1].inert, false);
  assert.equal(GARDEN_SHED_RUNGS[1].flag, 'weave');
});

ok('B cumulative: level n sheds exactly the first n rungs', () => {
  const expect = [
    [],
    ['bloom'],
    ['bloom', 'weave'],
    ['bloom', 'weave', 'trails'],
    ['bloom', 'weave', 'trails', 'wakes'],
    ['bloom', 'weave', 'trails', 'wakes', 'water'],
    FLAGS,
  ];
  for (let lv = 0; lv <= 6; lv++) assert.deepEqual(offSet(gardenShedFor(lv)), expect[lv], `level ${lv}`);
  let prev = [];
  for (let lv = 0; lv <= 6; lv++) {
    const cur = offSet(gardenShedFor(lv));
    assert.ok(
      prev.every((f) => cur.includes(f)),
      `level ${lv} keeps every earlier shed`,
    );
    prev = cur;
  }
});

ok('B clamps: junk reads as 0, over-deep as the deepest, fractions floor', () => {
  for (const junk of [undefined, null, NaN, Infinity, -Infinity, 'x', -3, 0])
    assert.equal(gardenShedLevelOf(junk), 0, String(junk));
  assert.equal(gardenShedLevelOf(99), 6);
  assert.equal(gardenShedLevelOf(2.7), 2);
  assert.equal(gardenShedFor(99).level, 6);
  assert.deepEqual(offSet(gardenShedFor(99)), FLAGS);
});

ok('C report: every shed rung is named, in order', () => {
  assert.deepEqual(gardenShedFor(0).report, []);
  assert.deepEqual(gardenShedFor(1).report, ['garden-bloom']);
  assert.deepEqual(gardenShedFor(2).report, ['garden-bloom', 'garden-weave']);
  assert.deepEqual(gardenShedFor(6).report, [
    'garden-bloom',
    'garden-weave',
    'garden-trails',
    'garden-wakes',
    'garden-water',
    'garden-relax',
  ]);
  for (let lv = 0; lv <= 6; lv++) {
    const s = gardenShedFor(lv);
    // one report line per rung shed, nothing extra, nothing missing
    assert.equal(s.report.length, Math.min(lv, 6), `level ${lv} count`);
    for (const r of GARDEN_SHED_RUNGS.slice(0, lv)) assert.ok(s.report.includes(r.report), `${r.id} named`);
  }
});

ok('C report: GD6 names match gardenTrails.gardenShedReport', () => {
  const g6 = gardenShedReport({ bloom: false, trails: false });
  const mine = gardenShedFor(3).report.filter((r) => g6.includes(r));
  assert.deepEqual(mine, g6);
});

ok('D weave: the rung flips its own switch and leaves GD6 output alone', () => {
  const { level: _l1, report: _r1, ...s1 } = gardenShedFor(1);
  const { level: _l2, report: _r2, ...s2 } = gardenShedFor(2);
  assert.deepEqual(s2, { ...s1, weave: true }, 'one switch between level 1 and 2');
  assert.deepEqual(gardenShedInput(2), { ...gardenShedInput(1), weave: true });
  const items = [
    { key: 'a', assetId: 'x', x: 150, y: 120, scale: 1, rotation: 0, alpha: 100, color: '#cc3322' },
    { key: 'b', assetId: 'x', x: 820, y: 640, scale: 1, rotation: 0, alpha: 100, color: '#2233cc' },
  ];
  const o = (t) => ({
    t,
    seed: 5,
    W: 1000,
    H: 700,
    styleOf: (it) => (it.assetId === 'x' ? CANON_STYLE_IDS[0] : null),
    secPerBeat: 0.5,
    law: LIVE,
    gardenLaw: LAW,
    trailsLaw: LAW,
  });
  const sh1 = gardenShedInput(1);
  const sh2 = gardenShedInput(2);
  for (const t of [3.1, 5.4, 9.7]) {
    const oo = o(t);
    const moved = applyGarden(items, oo);
    const a = tagGardenMotion(items, moved, { ...oo, bloom: !sh1.bloom, trails: !sh1.trails });
    const b = tagGardenMotion(items, moved, { ...oo, bloom: !sh2.bloom, trails: !sh2.trails });
    assert.deepEqual(a, b, `t=${t}`);
  }
});

ok('E relax: progress ramps over relaxBeats; the amplitude eases to the drift floor, never a jump', () => {
  assert.equal(LIVE.relaxBeats, 2);
  assert.equal(LIVE.driftFloor, 0.25);
  const step = 1 / 32;
  let p = 0;
  let prev = gardenRelax(1, { progress: p }, LIVE);
  assert.equal(prev, 1, 'starts at full amplitude');
  let maxJump = 0;
  let sawBetween = false;
  for (let b = step; b <= 3 + 1e-9; b += step) {
    p = gardenRelaxStep(p, true, step, LIVE);
    const m = gardenRelax(1, { progress: p }, LIVE);
    assert.ok(m <= prev + 1e-12, 'never rises while relaxing');
    maxJump = Math.max(maxJump, prev - m);
    if (m > LIVE.driftFloor + 1e-6 && m < 1 - 1e-6) sawBetween = true;
    prev = m;
  }
  assert.equal(p, 1, 'progress arrives');
  assert.equal(prev, LIVE.driftFloor, 'ends exactly at the drift floor');
  assert.ok(sawBetween, 'passes through intermediate amplitudes');
  assert.ok(maxJump < 0.05, `no jump: largest step ${maxJump}`);
  // half way through relaxBeats the ease is not yet at the floor and not at full
  const half = gardenRelax(1, { progress: 0.5 }, LIVE);
  assert.ok(half > LIVE.driftFloor && half < 1);
  // scales the amp it is given
  assert.equal(gardenRelax(2, { progress: 1 }, LIVE), 2 * LIVE.driftFloor);
  // recovery: falling progress climbs back to full, smoothly
  prev = gardenRelax(1, { progress: p }, LIVE);
  for (let b = step; b <= 3 + 1e-9; b += step) {
    p = gardenRelaxStep(p, false, step, LIVE);
    const m = gardenRelax(1, { progress: p }, LIVE);
    assert.ok(m >= prev - 1e-12, 'never falls while recovering');
    assert.ok(m - prev < 0.05, 'recovery has no jump');
    prev = m;
  }
  assert.equal(p, 0);
  assert.equal(prev, 1, 'back to full amplitude');
});

ok('E relax: a law that does not relax (v0) and absent progress change nothing', () => {
  const V0 = lawFor(0);
  assert.equal(gardenRelaxStep(0, true, 1, V0), 0);
  assert.equal(gardenRelax(1, { progress: 1 }, V0), 1);
  assert.equal(gardenRelax(0.7, undefined, LIVE), 0.7);
  assert.equal(gardenRelax(0.7, { progress: 0 }, LIVE), 0.7);
  assert.equal(gardenRelax(NaN, { progress: 1 }, LIVE), NaN);
  assert.equal(gardenRelaxStep(undefined, true, 0, LIVE), 0);
  assert.equal(gardenRelaxStep(0.5, true, -4, LIVE), 0.5, 'negative beats count as none');
});

ok('F parity: level 0 stamps nothing and GD6 reads it as unshed', () => {
  assert.equal(gardenShedInput(0), null);
  assert.equal(gardenShedInput(undefined), null);
  assert.equal(gardenShedFor(0).report.length, 0);
  // the wiring reads `input.gardenShed?.trails !== true` and `?.bloom !== true`: both must come out "up" at level 0
  const none = gardenShedInput(0);
  assert.equal(none?.trails !== true, true);
  assert.equal(none?.bloom !== true, true);
});

ok('G replay: deterministic, and no clock or random in the module', () => {
  const a = JSON.stringify([gardenShedFor(4), gardenShedInput(5), gardenRelaxStep(0.3, true, 0.2, LIVE)]);
  const b = JSON.stringify([gardenShedFor(4), gardenShedInput(5), gardenRelaxStep(0.3, true, 0.2, LIVE)]);
  assert.equal(a, b);
  const src = readFileSync(new URL('./gardenShed.mjs', import.meta.url), 'utf8');
  assert.ok(!/Date\.now|Math\.random|performance\.now/.test(src), 'no clock, no random');
});

const liveInput = (mb) => ({
  layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'scatter', count: 24, lifeDrift: 0, kinemeBreath: 0, kinemeDrift: 0 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: mb * 500,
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
  lifecycle: true,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
// Wired (2026-12-21, garden law 8).
ok('H governor: GARDEN sheds after travel, before the tier, stepping over the rungs that draw nothing yet', () => {
  const walk = (extra) => {
    const st = { renderScale: MIN_RENDER_SCALE, quality: 'high', travelActive: true, travelShed: false, ...extra };
    const kinds = [];
    for (let i = 0; i < 12; i++) {
      const c = nextGovernorCut(st);
      if (!c) break;
      kinds.push(c.kind === 'gardenShed' ? `garden:${c.gardenShedLevel}` : c.kind);
      const { kind, label, ...rest } = c;
      Object.assign(st, rest);
      if (kind === 'quality') break;
    }
    return kinds;
  };
  assert.deepEqual(walk({ gardenShedActive: true, gardenShedLevel: 0 }), [
    'travel',
    'garden:1',
    'garden:2',
    'garden:3',
    'garden:6',
    'quality',
  ]);
  assert.deepEqual(walk({}), ['travel', 'quality'], 'no garden moving (or an older caller): the pre-GD8 ladder');
  assert.deepEqual(
    gardenShedNextLevel(
      0,
      GARDEN_SHED_RUNGS.map((r) => r.id),
    ),
    1,
    'with every rung fed, one per step',
  );
  assert.deepEqual(shedSummary({ renderScale: 1, gardenShedLevel: 3 }), [
    'garden-bloom',
    'garden-weave',
    'garden-trails',
  ]);
  const back = GOVERNOR_RESTORE_CUTS.find((c) => c.kind === 'gardenShed');
  assert.equal(back.needsRestore({ gardenShedLevel: 3 }, { healthy: true }), true);
  assert.equal(back.needsRestore({ gardenShedLevel: 3 }, { healthy: false }), false);
  assert.equal(back.needsRestore({ gardenShedLevel: 0 }, { healthy: true }), false);
  const kinds = GOVERNOR_RESTORE_CUTS.map((c) => c.kind);
  assert.ok(
    kinds.indexOf('travel') < kinds.indexOf('gardenShed') && kinds.indexOf('gardenShed') < kinds.indexOf('quality'),
  );
});

ok('I resolver: the relax rung eases the swing down by motion beats and back; the sensor; the snapshot key', () => {
  const run = (garden, shedFrom, frames = 240) => {
    const r = createLiveResolver({ garden });
    const out = [];
    let awake = false;
    let snap = null;
    for (let f = 0; f < frames; f++) {
      const extra = f >= shedFrom ? { gardenShed: gardenShedInput(GARDEN_SHED_MAX) } : {};
      const res = r.resolveLayers({ ...liveInput(6 + f / 30), ...extra });
      out.push((Array.isArray(res) ? res : res.layers)[0].items.map((it) => [it.x, it.y]));
      awake = awake || r.gardenAwake();
      if (f === frames - 1) snap = r.snapshotState();
    }
    return { out, awake, snap, r };
  };
  const placed = run(0, Infinity);
  const off = (a, from) =>
    a
      .slice(from)
      .reduce(
        (n, fr, f) =>
          n +
          fr.reduce(
            (m, [x, y], k) => m + Math.hypot(x - placed.out[from + f][k][0], y - placed.out[from + f][k][1]),
            0,
          ),
        0,
      );
  const full = run(8, Infinity);
  const relaxed = run(8, 0);
  const old = run(7, 0);
  assert.equal(full.awake, true, 'a moving garden wakes the sensor');
  assert.equal(placed.awake, false, 'no garden, no rung');
  assert.ok(off(relaxed.out, 180) < off(full.out, 180), 'relaxed marks swing less once the ramp has run');
  assert.deepEqual(old.out, run(7, Infinity).out, 'a law-7 take ignores the relax rung');
  assert.ok(relaxed.snap.gardenRelax && relaxed.snap.gardenRelax.p > 0, 'the ramp rides an OPTIONAL snapshot key');
  assert.ok(!('gardenRelax' in full.snap), 'absent at full amplitude');
  // the live loop reads the sensor through its tapped resolver: the wrapper must carry it, or the rung never wakes
  const tapped = withResolveTap(() => createLiveResolver({ garden: 8 }));
  let seen = false;
  for (let f = 0; f < 60; f++) {
    tapped.resolveLayers(liveInput(6 + f / 30));
    seen = seen || tapped.gardenAwake() === true;
  }
  assert.ok(seen, 'the loop’s wrapped resolver reports a moving garden');
});

console.log(`gardenShed.selfcheck: ${n} checks ok`);
