// cultureMothStage.selfcheck.mjs — #2829 (CULTURE takeover 2: the moth).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createCultureDishStage } from './cultureDishStage.mjs';
import {
  CULTURE_MOTH_ITEM_BOUND,
  CULTURE_MOTH_TAKEOVER_LAW,
  createCultureMothStage,
  cultureMothItemBound,
  poseCultureMothCitizen,
} from './cultureMothStage.mjs';
import { cultureCitizenAt } from './cultureWorld.mjs';
import { CULTURE_PLAN_MOTH } from './cultureBody.mjs';
import { buildSceneContract } from '../gl/sceneContract.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  [ok] ${name}`);
};

const makeStamp = (born = null, dtS = 1 / 60) => ({
  ...(born ? { born } : {}),
  dtS,
  room: { energy: 'mid', silent: false, bpm: 120 },
  rock: null,
  trails: 0,
});

const makeOut = () => [
  {
    id: 'layer-1',
    name: 'KC-1',
    visible: true,
    palette: { bg: '#0c0d10', ink: '#e8e6e0', swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab', '#ff847c'] },
    layoutParams: {},
    items: [
      { assetId: 'geo_circle_01', x: 100, y: 100, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#e84a5f' },
      { assetId: 'org_leaf_02', x: 200, y: 200, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#99b898' },
      { assetId: 'geo_rect_01', x: 300, y: 300, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#ff847c' },
      { assetId: 'org_pod_02', x: 400, y: 400, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#feceab' },
    ],
  },
];

const groundFn = () => ({ shadow: 0.6, dx: 0, dy: 0, recolor: null });

console.log('cultureMothStage.selfcheck (#2829 CULTURE takeover 2: the moth):');

ok('legacy take gate & item bound: absent input.culture returns false and 0 bound', () => {
  assert.equal(CULTURE_MOTH_TAKEOVER_LAW, 1);
  assert.equal(cultureMothItemBound(null), 0);
  assert.equal(cultureMothItemBound({ dishPins: [{ x: 100, y: 100 }], dishFormed: [true], dishHosted: [false] }), 0);

  const stage = createCultureMothStage();
  const out = makeOut();
  assert.equal(stage.append({ dishPins: [{ x: 100, y: 100 }], dishFormed: [true] }, out, [], groundFn, null), false);
  assert.equal(stage.lastWingBeat(), null);
  assert.equal(stage.snapshotState(), null);
});

ok('non-hosted formed pin gating: hosted-only pins emit nothing; non-hosted or force emits moths', () => {
  const dish = createCultureDishStage();
  dish.stepClock(makeStamp({ seed: 77, motionLaw: 1 }));
  const moth = createCultureMothStage();

  // Hosted-only pin should NOT trigger moth append
  const hostedOnly = {
    culture: makeStamp(),
    dishPins: [{ x: 200, y: 200 }],
    dishFormed: [true],
    dishHosted: [true],
  };
  assert.equal(cultureMothItemBound(hostedOnly), 0);
  const out1 = makeOut();
  const beforeLen = out1[0].items.length;
  assert.equal(moth.append(hostedOnly, out1, [], groundFn, dish.getWorld()), true);
  assert.equal(out1[0].items.length, beforeLen, 'hosted-only pins produce no moth items');
  assert.equal(moth.lastWingBeat(), null);

  // Non-hosted formed pin triggers moth append
  const active = {
    culture: makeStamp(),
    dishPins: [{ x: 200, y: 200 }],
    dishFormed: [true],
    dishHosted: [false],
    seed: 77,
    canvasW: 1000,
    canvasH: 700,
    drawLaw: 1,
  };
  assert.equal(cultureMothItemBound(active), CULTURE_MOTH_ITEM_BOUND);
  assert.equal(cultureMothItemBound({ culture: makeStamp(), cultureMothForce: true }), CULTURE_MOTH_ITEM_BOUND);
  const out2 = makeOut();
  assert.equal(moth.append(active, out2, [], groundFn, dish.getWorld()), true);
  const mothItems = out2[0].items.filter((it) => it._creature && String(it.key).startsWith('culture:moth:'));
  assert.ok(mothItems.length > 0, 'non-hosted formed pin poses CULTURE moths');
  const beat = moth.lastWingBeat();
  assert.ok(Number.isFinite(beat) && beat >= 0 && beat <= 1, 'wing beat is finite in [0, 1]');
});

ok('shared-world parity: exact replay + snapshot/restore (rewind & mid-take restore)', () => {
  const stepRun = (frames, snapAt = -1) => {
    const dish = createCultureDishStage();
    const moth = createCultureMothStage();
    let dishSnap = null;
    let mothSnap = null;
    let lastItems = null;
    let lastBeat = null;
    for (let f = 0; f < frames; f++) {
      const stamp = makeStamp(f === 0 ? { seed: 4242, motionLaw: 1 } : null, 1 / 60);
      dish.stepClock(stamp);
      const out = makeOut();
      moth.append(
        { culture: stamp, cultureMothForce: true, seed: 4242, canvasW: 1000, canvasH: 700, drawLaw: 1 },
        out,
        [],
        groundFn,
        dish.getWorld(),
      );
      lastItems = out[0].items.filter((it) => it._creature);
      lastBeat = moth.lastWingBeat();
      if (f === snapAt) {
        dishSnap = dish.snapshotState();
        mothSnap = moth.snapshotState();
      }
    }
    return { lastItems, lastBeat, dishSnap, mothSnap, dish, moth };
  };

  const full = stepRun(30, 14);
  const dish2 = createCultureDishStage();
  const moth2 = createCultureMothStage();
  assert.equal(dish2.restoreState(full.dishSnap), true);
  assert.equal(moth2.restoreState(full.mothSnap), true);
  // Invalid snapshots refused cleanly
  assert.equal(moth2.restoreState({ frame: -1, lastBeat: 0.5 }), false);
  assert.equal(moth2.restoreState({ frame: 5, lastBeat: 2 }), false);
  assert.equal(moth2.restoreState(null), true);
  assert.equal(moth2.restoreState(full.mothSnap), true);

  let resumedItems = null;
  let resumedBeat = null;
  for (let f = 15; f < 30; f++) {
    const stamp = makeStamp(null, 1 / 60);
    dish2.stepClock(stamp);
    const out = makeOut();
    moth2.append(
      { culture: stamp, cultureMothForce: true, seed: 4242, canvasW: 1000, canvasH: 700, drawLaw: 1 },
      out,
      [],
      groundFn,
      dish2.getWorld(),
    );
    resumedItems = out[0].items.filter((it) => it._creature);
    resumedBeat = moth2.lastWingBeat();
  }
  assert.deepEqual(resumedItems, full.lastItems, 'mid-take restore produces bit-identical moth items');
  assert.equal(resumedBeat, full.lastBeat, 'mid-take restore produces bit-identical wing beat');
});

ok('Governor sheds: trimmed trims limb tips symmetrically; collapsed keeps head only with no floor disc', () => {
  const dish = createCultureDishStage();
  dish.stepClock(makeStamp({ seed: 99, motionLaw: 1 }));
  const world = dish.getWorld();
  const idx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_MOTH);
  assert.ok(idx >= 0, 'CULTURE_TAKE_SHEET casts moth citizens');
  const layout = cultureCitizenAt(world, idx);
  const baseOpts = {
    W: 1000,
    H: 700,
    seed: 99,
    pile: ['geo_circle_01', 'org_leaf_02', 'geo_rect_01', 'org_pod_02'],
    swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab'],
    bg: '#0c0d10',
    ink: '#e8e6e0',
    ground: { shadow: 0.6, dx: 0, dy: 0 },
    drawLaw: 1,
    pileSig: 'p',
  };
  const full = poseCultureMothCitizen(layout, idx, { ...baseOpts, shed: 'full' });
  const trimmed = poseCultureMothCitizen(layout, idx, { ...baseOpts, shed: 'trimmed' });
  const frozen = poseCultureMothCitizen(layout, idx, { ...baseOpts, shed: 'frozen' });
  const collapsed = poseCultureMothCitizen(layout, idx, { ...baseOpts, shed: 'collapsed' });

  assert.ok(trimmed.length < full.length, 'trimmed sheds limb tips');
  const trimKeys = trimmed.map((it) => String(it.key));
  const wingL = trimKeys.filter((k) => k.includes(':wing.l.')).length;
  const wingR = trimKeys.filter((k) => k.includes(':wing.r.')).length;
  const antL = trimKeys.filter((k) => k.includes(':antenna.l.')).length;
  const antR = trimKeys.filter((k) => k.includes(':antenna.r.')).length;
  assert.equal(wingL, wingR, 'trimmed keeps left and right wings symmetric');
  assert.equal(antL, antR, 'trimmed keeps left and right antennae symmetric');
  assert.ok(frozen.length < trimmed.length, 'frozen sheds limbs');
  assert.equal(collapsed.length, 1, 'collapsed leaves head only');
  assert.equal(
    collapsed.some((it) => it.band === 'floor'),
    false,
    'collapsed omits floor disc',
  );
});

ok('breeding cap: CULTURE_MOTH_ITEM_BOUND holds even when extra moth citizens are alive', () => {
  const dish = createCultureDishStage();
  dish.stepClock(makeStamp({ seed: 55, motionLaw: 1 }));
  const world = dish.getWorld();
  const baseIdx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_MOTH);
  assert.ok(baseIdx >= 0);
  // Clone two extra living moth citizens to simulate breeding past the initial 2
  const cloned = { ...world.citizens.list[baseIdx] };
  world.citizens.list.push(cloned, { ...cloned });
  const moth = createCultureMothStage();
  const out = makeOut();
  moth.append(
    { culture: makeStamp(), cultureMothForce: true, seed: 55, canvasW: 1000, canvasH: 700, drawLaw: 1 },
    out,
    [],
    groundFn,
    world,
  );
  const mothItems = out[0].items.filter((it) => it._creature && String(it.key).startsWith('culture:moth:'));
  assert.ok(
    mothItems.length <= CULTURE_MOTH_ITEM_BOUND,
    `emitted ${mothItems.length} moth items > bound ${CULTURE_MOTH_ITEM_BOUND}`,
  );
});

ok(
  'WEAVE (#2903) & DO3 (#2897): floor → limbs → body → head stacking and band:floor lifted by buildSceneContract',
  () => {
    const dish = createCultureDishStage();
    dish.stepClock(makeStamp({ seed: 123, motionLaw: 1 }));
    const world = dish.getWorld();
    const idx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_MOTH);
    const layout = cultureCitizenAt(world, idx);
    const items = poseCultureMothCitizen(layout, idx, {
      W: 1000,
      H: 700,
      seed: 123,
      pile: ['geo_circle_01', 'org_leaf_02', 'geo_rect_01', 'org_pod_02'],
      swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab'],
      bg: '#0c0d10',
      ink: '#e8e6e0',
      ground: { shadow: 0.7, dx: 0, dy: 0 },
      drawLaw: 1,
      pileSig: 'p',
    });
    assert.equal(items[0].band, 'floor', 'floor shadow is emitted first with band: floor');
    const keys = items.map((it) => String(it.key));
    const headIdx = keys.findIndex((k) => k.endsWith(':head'));
    const spineIdxs = keys.map((k, i) => (k.includes(':spine.') ? i : -1)).filter((i) => i >= 0);
    const limbIdxs = keys
      .map((k, i) =>
        k.includes(':limb.') ||
        k.includes(':wing.') ||
        k.includes(':antenna.') ||
        k.includes(':head.l') ||
        k.includes(':head.r') ||
        k.includes(':spine.0.')
          ? i
          : -1,
      )
      .filter((i) => i >= 0);
    assert.equal(headIdx, items.length - 1, 'head is always drawn last (on top)');
    for (const si of spineIdxs) assert.ok(si < headIdx, 'spine draws beneath head');
    for (const li of limbIdxs) {
      assert.ok(li > 0, 'limbs draw above floor disc');
      assert.ok(li < headIdx, 'limbs draw beneath head');
      for (const si of spineIdxs) assert.ok(li < si, 'limbs draw beneath spine body');
    }

    const contract = buildSceneContract({
      doc: { seed: 123, paletteId: 'praystation', drawLaw: 1, layoutParams: {} },
      resolvedLayers: [
        {
          id: 'layer-1',
          name: 'KC-1',
          visible: true,
          layoutParams: {},
          items: items.map((it) => ({ ...it, asset: it.assetId })),
        },
      ],
    });
    assert.equal(contract.instances[0].band, 'floor', 'buildSceneContract preserves band: floor under drawLaw 1');
  },
);

ok('12-Principles smoothness: zero NaN/pop across 60 frames and <5ms/frame average', () => {
  const dish = createCultureDishStage();
  const moth = createCultureMothStage();
  let prevBeat = null;
  const t0 = performance.now();
  for (let f = 0; f < 60; f++) {
    const stamp = makeStamp(f === 0 ? { seed: 314, motionLaw: 1 } : null, 1 / 60);
    dish.stepClock(stamp);
    const out = makeOut();
    moth.append(
      { culture: stamp, cultureMothForce: true, seed: 314, canvasW: 1000, canvasH: 700, drawLaw: 1 },
      out,
      [],
      groundFn,
      dish.getWorld(),
    );
    const beat = moth.lastWingBeat();
    assert.ok(Number.isFinite(beat) && beat >= 0 && beat <= 1);
    if (prevBeat !== null) {
      assert.ok(Math.abs(beat - prevBeat) < 0.2, `wing beat jumped ${prevBeat} -> ${beat} on frame ${f}`);
    }
    prevBeat = beat;
    for (const it of out[0].items) {
      if (!it._creature) continue;
      for (const n of [it.x, it.y, it.scale, it.scaleY, it.rotation, it.alpha]) {
        assert.ok(Number.isFinite(n), `non-finite moth item value on frame ${f}`);
      }
    }
  }
  const avgMs = (performance.now() - t0) / 60;
  assert.ok(avgMs < 5, `avg frame time ${avgMs.toFixed(2)}ms exceeded 5ms budget`);
});

ok('purity: no Math.random, Date.now, performance.now, or store imports in cultureMothStage.mjs', () => {
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'cultureMothStage.mjs'), 'utf8');
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const banned of ['Math.random', 'Date.now', 'performance.now', 'useStore', 'window.', 'document.']) {
    assert.ok(!code.includes(banned), `cultureMothStage.mjs must not use ${banned}`);
  }
});

console.log(`cultureMothStage.selfcheck: ${passed} checks passed`);
