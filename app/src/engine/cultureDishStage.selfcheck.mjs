// cultureDishStage.selfcheck.mjs — #2828 (CULTURE takeover 1: dish creature).
// Pins: exact replay hash match, snapshot/restore (rewind + mid-take fresh restore),
// legacy take byte-identity without `input.culture`, `stepClock` surviving `dishAllowed` toggle,
// Davis multi-shape outfit deal, band-dimming `mixHex`, symmetric `'trimmed'` shed,
// WEAVE (#2903) limbs → body → head stacking + DO3 (#2897) `band: 'floor'` through buildSceneContract,
// 12-Principles smoothness (normalized soil wither, zero-pop), frame budget, and purity.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { bornCultureWorld, feedCultureFrame } from './cultureClock.mjs';
import { createCultureDishStage, cultureDishItemBound } from './cultureDishStage.mjs';
import { buildSceneContract, floorFirst } from '../gl/sceneContract.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  [ok] ${name}`);
};

const W = 1000;
const H = 700;
const baseLayer = () => ({
  id: 'layer-1',
  isFx: false,
  isPattern: false,
  palette: { bg: '#0b0d10', ink: '#f2f0e6', swatches: ['#e63946', '#457b9d', '#f1faee', '#a8dadc'] },
  items: [
    { assetId: 'geo_circle_01', x: 200, y: 200, scale: 1, rotation: 0, alpha: 100 },
    { assetId: 'geo_square_01', x: 500, y: 350, scale: 1, rotation: 0, alpha: 100 },
    { assetId: 'geo_bar_01', x: 700, y: 400, scale: 1, rotation: 0, alpha: 100 },
    { assetId: 'geo_star4_01', x: 300, y: 500, scale: 1, rotation: 0, alpha: 100 },
    { assetId: 'geo_ring_01', x: 600, y: 250, scale: 1, rotation: 0, alpha: 100 },
  ],
});

const hostedInput = (culture, extra = {}) => ({
  seed: 42,
  canvasW: W,
  canvasH: H,
  dishPins: [{ x: 450, y: 320 }],
  dishFormed: [true],
  dishHosted: [true],
  drawLaw: 1,
  culture,
  ...extra,
});

ok('legacy take gate & item bound: absent input.culture returns false and 0 bound', () => {
  const stage = createCultureDishStage();
  const out = [baseLayer()];
  const before = out[0].items;
  assert.equal(stage.append(hostedInput(null), out, []), false, 'no culture stamp → fallback to legacy');
  assert.equal(out[0].items, before, 'same array reference when inactive');
  assert.equal(cultureDishItemBound(hostedInput(null)), 0);
  assert.equal(cultureDishItemBound(hostedInput({ dtS: 1 / 60 })), 36);
});

ok('unhosted stage & dishAllowed toggle: stepClock catches born stamp on frame 0 even if dishAllowed is off', () => {
  const liveWorld = bornCultureWorld({ seed: 7 });
  const stage = createCultureDishStage();
  const s0 = feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: 0 }).culture;
  const s1 = feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: 16.667 }).culture;
  // Frame 0: dishAllowed is false, only stepClock runs
  assert.equal(stage.stepClock(s0), true);
  assert.ok(stage.lastWorldHash() !== 0);
  // Frame 1: dishAllowed turns on mid-take (s1 has no `born` stamp)
  stage.stepClock(s1);
  const out = [baseLayer()];
  assert.equal(stage.append(hostedInput(s1), out, []), true);
  assert.ok(
    out[0].items.some((it) => it._creature && String(it.key).startsWith('culture:dish:')),
    'mid-take enable poses CULTURE dish cleanly without missing born',
  );
});

ok('exact replay + snapshot/restore (same-resolver rewind & fresh mid-take restore)', () => {
  const liveWorld = bornCultureWorld({ seed: 19 });
  const stamps = [];
  for (let f = 0; f < 12; f += 1) {
    stamps.push(feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: f * 16.667 }).culture);
  }
  const ref = createCultureDishStage();
  const rew = createCultureDishStage();
  let snapAt4 = null;
  let refOut5 = null;
  for (let f = 0; f < 10; f += 1) {
    const outRef = [baseLayer()];
    const outRew = [baseLayer()];
    ref.stepClock(stamps[f]);
    ref.append(hostedInput(stamps[f]), outRef, []);
    rew.stepClock(stamps[f]);
    rew.append(hostedInput(stamps[f]), outRew, []);
    if (f === 4) snapAt4 = rew.snapshotState();
    if (f === 5) refOut5 = outRef[0].items;
  }
  // Rewind same resolver to f4, then step f5
  assert.equal(rew.restoreState(snapAt4), true);
  const rewOut5 = [baseLayer()];
  rew.stepClock(stamps[5]);
  rew.append(hostedInput(stamps[5]), rewOut5, []);
  assert.deepEqual(rewOut5[0].items, refOut5, 'same-resolver rewind matches reference bit-for-bit');

  // Fresh resolver restored mid-take at f4, then step f5 (no `born` stamp on f5)
  const fresh = createCultureDishStage();
  assert.equal(fresh.restoreState(snapAt4), true);
  const freshOut5 = [baseLayer()];
  fresh.stepClock(stamps[5]);
  fresh.append(hostedInput(stamps[5]), freshOut5, []);
  assert.deepEqual(freshOut5[0].items, refOut5, 'fresh-resolver mid-take restore matches reference bit-for-bit');
});

ok('Davis role deal variety, band-dimming mixHex, and symmetric trimmed Governor shed', () => {
  const liveWorld = bornCultureWorld({ seed: 23 });
  const stage = createCultureDishStage();
  const s = feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: 16 }).culture;
  stage.stepClock(s);
  const out = [baseLayer()];
  // Exercise band dimming (`mixHex` with 0 < dryT < 1) — must not crash
  stage.append(hostedInput(s, { band: 'relax', smoothed: 0.95 }), out, []);
  const parts = out[0].items.filter((it) => it._creature && it.band !== 'floor');
  const uniqueAssets = new Set(parts.map((it) => it.assetId));
  assert.ok(uniqueAssets.size >= 2, `Davis role deal picks varied shapes (got ${[...uniqueAssets].join(', ')})`);

  // Symmetric `'trimmed'` Governor shed keeps BOTH left and right proximal limbs
  const outTrim = [baseLayer()];
  stage.append(hostedInput(s, { governorLevel: 4, perfTier1: true, shed: 'trimmed' }), outTrim, []);
  const c0Limbs = outTrim[0].items
    .filter((it) => it._creature && String(it.key).startsWith('culture:dish:0:limb.'))
    .map((it) => it.key);
  if (c0Limbs.length > 0) {
    assert.ok(
      c0Limbs.some((k) => k.includes('limb.l.')),
      'trimmed keeps left limb proximal segments',
    );
    assert.ok(
      c0Limbs.some((k) => k.includes('limb.r.')),
      'trimmed keeps right limb proximal segments symmetrically',
    );
    assert.ok(
      c0Limbs.every((k) => !k.endsWith('.2')),
      'trimmed drops tip segments (.2) on both sides',
    );
  }
});

ok('WEAVE (#2903) & DO3 (#2897): limbs → body → head stacking and band:floor lifted by buildSceneContract', () => {
  const liveWorld = bornCultureWorld({ seed: 23 });
  const stage = createCultureDishStage();
  let out = [baseLayer()];
  for (let f = 0; f < 10; f += 1) {
    const s = feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: f * 16.667 }).culture;
    stage.stepClock(s);
    out = [baseLayer()];
    stage.append(hostedInput(s), out, [], () => ({ dish: true, lean: 0, nudge: 0, snap: 0, shadow: 0.6 }));
  }
  const creatureItems = out[0].items.filter((it) => it._creature);
  const floorItems = creatureItems.filter((it) => it.band === 'floor');
  assert.ok(floorItems.length > 0, 'figure ground carries band:floor when ground.shadow > 0');

  const byCitizen = new Map();
  for (const it of creatureItems) {
    if (it.band === 'floor') continue;
    const m = /^culture:dish:(\d+):(.+)$/.exec(it.key);
    assert.ok(m, `key format matches culture:dish:<idx>:<partId> (${it.key})`);
    if (!byCitizen.has(m[1])) byCitizen.set(m[1], []);
    byCitizen.get(m[1]).push(m[2]);
  }
  for (const [cid, ids] of byCitizen) {
    assert.equal(ids.indexOf('head'), ids.length - 1, `citizen ${cid}: head is drawn last`);
    const firstSpine = ids.findIndex((id) => id.startsWith('spine'));
    const lastLimb = ids.findLastIndex((id) => id.startsWith('limb'));
    if (lastLimb >= 0 && firstSpine >= 0) assert.ok(lastLimb < firstSpine, `citizen ${cid}: limbs before spine`);
  }

  // Verify buildSceneContract preserves `band: 'floor'` and lifts all floor shadows under drawLaw 1
  const contract = buildSceneContract({
    doc: {
      canvasW: W,
      canvasH: H,
      bg: '#0b0d10',
      drawLaw: 1,
      palette: { bg: '#0b0d10', ink: '#f2f0e6', swatches: [] },
    },
    resolvedLayers: [
      { id: 'layer-1', type: 'content', visible: true, opacity: 100, blend: 'normal', items: out[0].items },
    ],
  });
  const firstNonFloor = contract.instances.findIndex((it) => it.band !== 'floor');
  assert.equal(firstNonFloor, floorItems.length, 'buildSceneContract lifts all band:floor items to FLOOR band');
  assert.equal(
    floorFirst(out[0].items, 1).findIndex((it) => it.band !== 'floor'),
    floorItems.length,
  );
});

ok('12-Principles smoothness, zero alpha-wither pop, and frame budget (<5ms/frame)', () => {
  const liveWorld = bornCultureWorld({ seed: 31 });
  const stage = createCultureDishStage();
  let prevHead = null;
  let maxStepPx = 0;
  let maxAlphaJump = 0;
  let sawAniso = false;
  const t0 = performance.now();
  const N = 120;
  for (let f = 0; f < N; f += 1) {
    const s = feedCultureFrame(liveWorld, { dtSec: 1 / 60, nowMs: f * 16.667 }).culture;
    stage.stepClock(s);
    const out = [baseLayer()];
    stage.append(hostedInput(s), out, []);
    const head = out[0].items.find((it) => it.key === 'culture:dish:0:head');
    if (head) {
      if (Math.abs(head.scale - head.scaleY) > 1e-5) sawAniso = true;
      if (prevHead && head.alpha >= 40 && prevHead.alpha >= 40) {
        maxStepPx = Math.max(maxStepPx, Math.hypot(head.x - prevHead.x, head.y - prevHead.y));
        maxAlphaJump = Math.max(maxAlphaJump, Math.abs(head.alpha - prevHead.alpha));
      }
      prevHead = head;
    }
  }
  const avgMs = (performance.now() - t0) / N;
  assert.ok(maxStepPx < 25, `smooth per-frame head motion without pops (max ${maxStepPx.toFixed(2)} px/frame)`);
  assert.ok(maxAlphaJump < 15, `no ±50 soil-wither alpha pops (max ${maxAlphaJump} /frame)`);
  assert.ok(avgMs < 5, `holds frame budget (avg ${avgMs.toFixed(3)} ms/frame)`);
  assert.ok(sawAniso, 'active 12-Principles anisotropic squash & stretch verified');
});

ok('purity: no Math.random, Date.now, performance.now, or store imports in cultureDishStage.mjs', () => {
  const src = readFileSync(new URL('./cultureDishStage.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random|Date\.now|performance\.now|useStore/.test(src));
});

console.log(`cultureDishStage.selfcheck: ${n} checks passed`);
