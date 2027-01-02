// cultureBeastStage.selfcheck.mjs — #2830 (CULTURE takeover 3: the strandbeest).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createCultureDishStage } from './cultureDishStage.mjs';
import {
  CULTURE_BEAST_ITEM_BOUND,
  CULTURE_BEAST_RENDER_CAP,
  CULTURE_BEAST_TAKEOVER_LAW,
  createCultureBeastStage,
  cultureBeastItemBound,
  poseCultureBeastCitizen,
} from './cultureBeastStage.mjs';
import { cultureCitizenAt } from './cultureWorld.mjs';
import { CULTURE_PLAN_STRANDBEEST } from './cultureBody.mjs';
import { isBeastTileId } from './beastTile.js';
import { buildSceneContract } from '../gl/sceneContract.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  [ok] ${name}`);
};

const BEAST_TILE_ID = 'user:beast-12345678';
const makeStamp = (born = null, dtS = 1 / 60) => ({
  ...(born ? { born } : {}),
  dtS,
  room: { energy: 'mid', silent: false, bpm: 120 },
  rock: null,
  trails: 0,
});

const makeOut = (withBeastTile = false) => [
  {
    id: 'layer-1',
    name: 'KC-1',
    visible: true,
    palette: { bg: '#0c0d10', ink: '#e8e6e0', swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab', '#ff847c'] },
    layoutParams: {},
    items: [
      { assetId: 'geo_circle_01', x: 100, y: 100, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#e84a5f' },
      { assetId: 'geo_rect_01', x: 200, y: 200, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#99b898' },
      { assetId: 'geo_line_01', x: 300, y: 300, scale: 0.5, scaleY: 0.5, rotation: 0, alpha: 100, color: '#ff847c' },
      ...(withBeastTile
        ? [
            {
              assetId: BEAST_TILE_ID,
              x: 500,
              y: 350,
              scale: 1,
              scaleY: 1,
              rotation: 0,
              alpha: 100,
              color: '#e84a5f',
            },
          ]
        : []),
    ],
  },
];

const groundFn = () => ({ shadow: 0.6, dx: 0, dy: 0, recolor: null });

console.log('cultureBeastStage.selfcheck (#2830 CULTURE takeover 3: the strandbeest):');

ok('legacy take gate & item bound: absent input.culture returns false, 0 bound, leaves beast tile untouched', () => {
  assert.equal(CULTURE_BEAST_TAKEOVER_LAW, 1);
  assert.equal(cultureBeastItemBound(null), 0);
  assert.equal(cultureBeastItemBound({ enabledAssets: { [BEAST_TILE_ID]: true } }), 0);

  const stage = createCultureBeastStage();
  const out = makeOut(true);
  const beforeLen = out[0].items.length;
  assert.equal(stage.append({ seed: 1 }, out, [], groundFn, null), false);
  assert.equal(out[0].items.length, beforeLen, 'legacy beast tile stays intact when culture is absent');
  assert.equal(stage.snapshotState(), null);
});

ok(
  'beast-tile replacement gate: no beast tile emits nothing; placed beast tile is replaced by CULTURE strandbeests',
  () => {
    const dish = createCultureDishStage();
    dish.stepClock(makeStamp({ seed: 77, motionLaw: 1 }));
    const beast = createCultureBeastStage();

    assert.equal(cultureBeastItemBound({ culture: makeStamp(), enabledAssets: { geo_circle_01: true } }), 0);
    assert.equal(
      cultureBeastItemBound({ culture: makeStamp(), enabledAssets: { [BEAST_TILE_ID]: true } }),
      CULTURE_BEAST_ITEM_BOUND,
    );
    assert.equal(cultureBeastItemBound({ culture: makeStamp(), cultureBeastForce: true }), CULTURE_BEAST_ITEM_BOUND);

    // Multi-layer layerSnapshots (#2327 construct-cap): inactive visible content layer with beast tile counts toward bound
    assert.equal(
      cultureBeastItemBound({
        culture: makeStamp(),
        enabledAssets: { geo_circle_01: true },
        layers: [
          { id: 'l1', visible: true, type: 'content' },
          { id: 'l2', visible: true, type: 'content' },
        ],
        layerSnapshots: {
          l1: { enabledAssets: { [BEAST_TILE_ID]: true } },
          l2: { enabledAssets: { geo_circle_01: true } },
        },
      }),
      CULTURE_BEAST_ITEM_BOUND,
      'inactive visible content layer with beast tile in layerSnapshots reserves CULTURE_BEAST_ITEM_BOUND',
    );
    assert.equal(
      cultureBeastItemBound({
        culture: makeStamp(),
        enabledAssets: { geo_circle_01: true },
        layers: [
          { id: 'l-hidden', visible: false, type: 'content' },
          { id: 'l-pat', visible: true, type: 'pattern' },
          { id: 'l-active', visible: true, type: 'content' },
        ],
        layerSnapshots: {
          'l-hidden': { enabledAssets: { [BEAST_TILE_ID]: true } },
          'l-pat': { enabledAssets: { [BEAST_TILE_ID]: true } },
          'l-active': { enabledAssets: { geo_circle_01: true } },
        },
      }),
      0,
      'hidden or pattern layers with beast tile in layerSnapshots return 0 bound',
    );

    const outNoTile = makeOut(false);
    const beforeNoTile = outNoTile[0].items.length;
    assert.equal(beast.append({ culture: makeStamp(), seed: 77 }, outNoTile, [], groundFn, dish.getWorld()), true);
    assert.equal(outNoTile[0].items.length, beforeNoTile, 'no beast tile and no force emits nothing');

    const outWithTile = makeOut(true);
    assert.equal(
      beast.append(
        { culture: makeStamp(), seed: 77, canvasW: 1000, canvasH: 700, drawLaw: 1 },
        outWithTile,
        [],
        groundFn,
        dish.getWorld(),
      ),
      true,
    );
    assert.equal(
      outWithTile[0].items.some((it) => isBeastTileId(it.assetId)),
      false,
      'legacy beast tile placeholder is stripped',
    );
    const beastItems = outWithTile[0].items.filter((it) => it._creature && String(it.key).startsWith('culture:beast:'));
    assert.ok(beastItems.length > 0, 'CULTURE strandbeest items appended');
  },
);

ok('shared-world parity: exact replay + snapshot/restore (rewind & mid-take restore)', () => {
  const stepRun = (frames, snapAt = -1) => {
    const dish = createCultureDishStage();
    const beast = createCultureBeastStage();
    let dishSnap = null;
    let beastSnap = null;
    let lastItems = null;
    for (let f = 0; f < frames; f++) {
      const stamp = makeStamp(f === 0 ? { seed: 4242, motionLaw: 1 } : null, 1 / 60);
      dish.stepClock(stamp);
      const out = makeOut(true);
      beast.append(
        { culture: stamp, seed: 4242, canvasW: 1000, canvasH: 700, drawLaw: 1 },
        out,
        [],
        groundFn,
        dish.getWorld(),
      );
      lastItems = out[0].items.filter((it) => it._creature);
      if (f === snapAt) {
        dishSnap = dish.snapshotState();
        beastSnap = beast.snapshotState();
      }
    }
    return { lastItems, dishSnap, beastSnap };
  };

  const full = stepRun(30, 14);
  const dish2 = createCultureDishStage();
  const beast2 = createCultureBeastStage();
  assert.equal(dish2.restoreState(full.dishSnap), true);
  assert.equal(beast2.restoreState(full.beastSnap), true);
  assert.deepEqual(beast2.snapshotState(), full.beastSnap, 'restored snapshot state matches exactly');
  assert.equal(beast2.restoreState({ frame: -1 }), false);
  assert.equal(beast2.restoreState(null), true);
  assert.equal(beast2.restoreState(full.beastSnap), true);

  let resumedItems = null;
  for (let f = 15; f < 30; f++) {
    const stamp = makeStamp(null, 1 / 60);
    dish2.stepClock(stamp);
    const out = makeOut(true);
    beast2.append(
      { culture: stamp, seed: 4242, canvasW: 1000, canvasH: 700, drawLaw: 1 },
      out,
      [],
      groundFn,
      dish2.getWorld(),
    );
    resumedItems = out[0].items.filter((it) => it._creature);
  }
  assert.deepEqual(resumedItems, full.lastItems, 'mid-take restore produces bit-identical strandbeest items');

  // New `born` stamp resets internal frame counter to 1 after the first frame of the new take
  const rebornStamp = makeStamp({ seed: 4243, motionLaw: 1 }, 1 / 60);
  dish2.stepClock(rebornStamp);
  beast2.append(
    { culture: rebornStamp, seed: 4243, canvasW: 1000, canvasH: 700, drawLaw: 1 },
    makeOut(true),
    [],
    groundFn,
    dish2.getWorld(),
  );
  assert.equal(beast2.snapshotState().frame, 1, 'mid-take born stamp resets frame counter');
});

ok('Governor sheds: trimmed drops rear leg pair symmetrically; frozen sheds legs; collapsed leaves beam only', () => {
  const dish = createCultureDishStage();
  dish.stepClock(makeStamp({ seed: 99, motionLaw: 1 }));
  const world = dish.getWorld();
  const idx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_STRANDBEEST);
  assert.ok(idx >= 0, 'CULTURE_TAKE_SHEET casts strandbeest citizens');
  const layout = {
    ...cultureCitizenAt(world, idx),
    trail: Array.from({ length: 3 }, (_, k) => ({
      x: 160 + k * 6,
      y: 160,
      heading: 0.15,
      bank: k % 2,
      ink: 0.85,
      curve: [],
    })),
  };
  const baseOpts = {
    W: 1000,
    H: 700,
    seed: 99,
    pile: ['geo_circle_01', 'geo_rect_01', 'geo_line_01'],
    swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab'],
    bg: '#0c0d10',
    ink: '#e8e6e0',
    ground: { shadow: 0.6, dx: 0, dy: 0 },
    drawLaw: 1,
    pileSig: 'p',
  };
  const full = poseCultureBeastCitizen(layout, idx, { ...baseOpts, shed: 'full' });
  const trimmed = poseCultureBeastCitizen(layout, idx, { ...baseOpts, shed: 'trimmed' });
  const frozen = poseCultureBeastCitizen(layout, idx, { ...baseOpts, shed: 'frozen' });
  const collapsed = poseCultureBeastCitizen(layout, idx, { ...baseOpts, shed: 'collapsed' });

  assert.ok(trimmed.length < full.length, 'trimmed drops rear leg pair');
  const trimLegs = trimmed
    .map((it) => String(it.key))
    .filter((k) => k.includes(':leg:'))
    .map((k) => Number(k.split(':leg:')[1].split(':')[0]));
  const bankA = trimLegs.filter((l) => l % 2 === 0).length;
  const bankB = trimLegs.filter((l) => l % 2 === 1).length;
  assert.ok(bankA > 0 && bankA === bankB, `trimmed keeps banks symmetric (A=${bankA}, B=${bankB})`);
  assert.ok(frozen.length < trimmed.length, 'frozen sheds legs');
  assert.equal(frozen.length, 4, 'frozen retains 3 trace stamps + 1 beam');
  assert.equal(frozen.filter((it) => String(it.key).includes(':trace:')).length, 3, 'frozen keeps trace stamps');
  assert.equal(collapsed.length, 1, 'collapsed leaves beam only');
  assert.ok(String(collapsed[0].key).endsWith(':beam'), 'collapsed item is the beam');
});

ok('breeding cap: CULTURE_BEAST_ITEM_BOUND holds even when extra strandbeest citizens are alive', () => {
  const dish = createCultureDishStage();
  dish.stepClock(makeStamp({ seed: 55, motionLaw: 1 }));
  const world = dish.getWorld();
  const baseIdx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_STRANDBEEST);
  assert.ok(baseIdx >= 0);
  const cloned = { ...world.citizens.list[baseIdx] };
  world.citizens.list.push(cloned, { ...cloned });
  assert.equal(CULTURE_BEAST_RENDER_CAP, 2);
  const beast = createCultureBeastStage();
  const out = makeOut(true);
  beast.append({ culture: makeStamp(), seed: 55, canvasW: 1000, canvasH: 700, drawLaw: 1 }, out, [], groundFn, world);
  const beastItems = out[0].items.filter((it) => it._creature && String(it.key).startsWith('culture:beast:'));
  assert.ok(
    beastItems.length > 0 && beastItems.length <= CULTURE_BEAST_ITEM_BOUND,
    `emitted ${beastItems.length} beast items (expected 1..${CULTURE_BEAST_ITEM_BOUND})`,
  );

  // Multi-layer stripping: beast tiles on layer 0 and layer 1 are both stripped, CULTURE beasts appended once to target
  const multiOut = [
    { ...makeOut(true)[0], id: 'layer-0' },
    { ...makeOut(true)[0], id: 'layer-1' },
  ];
  beast.append(
    { culture: makeStamp(), seed: 55, canvasW: 1000, canvasH: 700, drawLaw: 1 },
    multiOut,
    [],
    groundFn,
    world,
  );
  assert.equal(
    multiOut[0].items.some((it) => isBeastTileId(it.assetId)),
    false,
    'layer 0 legacy beast tile stripped',
  );
  assert.equal(
    multiOut[1].items.some((it) => isBeastTileId(it.assetId)),
    false,
    'layer 1 legacy beast tile stripped',
  );
  assert.equal(
    multiOut[0].items.some((it) => it._creature),
    false,
    'layer 0 receives no duplicate CULTURE beasts',
  );
  assert.ok(
    multiOut[1].items.filter((it) => String(it.key).endsWith(':beam')).length === 2,
    'target layer receives both CULTURE beams',
  );

  // Full-trail bound proof: 2 beasts × (12 trace + 72 leg bars + 1 beam) = 170 <= CULTURE_BEAST_ITEM_BOUND, both beams survive
  const beastIdxs = world.citizens.list
    .map((c, idx) => (c && c.alive === 1 && c.plan === CULTURE_PLAN_STRANDBEEST ? idx : -1))
    .filter((i) => i >= 0)
    .slice(0, 2);
  const fullTrail = Array.from({ length: 12 }, (_, k) => ({
    x: 150 + k * 4,
    y: 150,
    heading: 0.1,
    bank: k % 2,
    ink: 0.9,
    curve: [],
  }));
  const fullItems = beastIdxs.flatMap((idx) =>
    poseCultureBeastCitizen({ ...cultureCitizenAt(world, idx), trail: fullTrail }, idx, {
      W: 1000,
      H: 700,
      seed: 55,
      pile: ['geo_circle_01', 'geo_rect_01', 'geo_line_01'],
      swatches: ['#e84a5f', '#2a363b', '#99b898'],
      bg: '#0c0d10',
      ink: '#e8e6e0',
      drawLaw: 1,
      pileSig: 'p',
    }),
  );
  assert.equal(fullItems.length, 170, '2 beasts with 12 trail stamps each emit 170 items (12 + 72 + 1 each)');
  assert.ok(
    fullItems.length <= CULTURE_BEAST_ITEM_BOUND,
    'full-trail 2-beast output fits inside CULTURE_BEAST_ITEM_BOUND',
  );
  assert.equal(
    fullItems.filter((it) => String(it.key).endsWith(':beam')).length,
    2,
    'both strandbeest beams survive without truncation',
  );

  // Verify append() directly emits both beams and respects CULTURE_BEAST_ITEM_BOUND
  const directOut = makeOut(true);
  beast.append(
    { culture: makeStamp(), seed: 55, canvasW: 1000, canvasH: 700, drawLaw: 1 },
    directOut,
    [],
    groundFn,
    world,
  );
  const directBeasts = directOut[0].items.filter((it) => it._creature && String(it.key).startsWith('culture:beast:'));
  assert.ok(
    directBeasts.length > 0 && directBeasts.length <= CULTURE_BEAST_ITEM_BOUND,
    'append() stays within CULTURE_BEAST_ITEM_BOUND',
  );
  assert.equal(
    directBeasts.filter((it) => String(it.key).endsWith(':beam')).length,
    2,
    'append() keeps both strandbeest beams',
  );

  // Dead/extinct citizens: still strip legacy beast tiles across ALL content layers so expandBeast never resurrects
  for (const c of world.citizens.list) if (c && c.plan === CULTURE_PLAN_STRANDBEEST) c.alive = 0;
  const deadOut = [
    { ...makeOut(true)[0], id: 'dead-layer-0' },
    { ...makeOut(true)[0], id: 'dead-layer-1' },
  ];
  beast.append(
    { culture: makeStamp(), seed: 55, canvasW: 1000, canvasH: 700, drawLaw: 1 },
    deadOut,
    [],
    groundFn,
    world,
  );
  for (const [li, layer] of deadOut.entries()) {
    assert.equal(
      layer.items.some((it) => isBeastTileId(it.assetId)),
      false,
      `dead layer ${li} legacy beast tile stripped`,
    );
    assert.equal(layer.items.length, 3, `dead layer ${li} preserves all 3 non-beast items`);
    assert.equal(
      layer.items.some((it) => it._creature),
      false,
      `dead layer ${li} emits zero CULTURE items`,
    );
  }
});

ok(
  'WEAVE (#2903) & DO3 (#2897): trace (band:floor) → legs → beam stacking under drawLaw 1, omitted under drawLaw 0',
  () => {
    const dish = createCultureDishStage();
    dish.stepClock(makeStamp({ seed: 123, motionLaw: 1 }));
    const world = dish.getWorld();
    const idx = world.citizens.list.findIndex((c) => c && c.alive === 1 && c.plan === CULTURE_PLAN_STRANDBEEST);
    const layout = {
      ...cultureCitizenAt(world, idx),
      trail: [{ x: 180, y: 180, heading: 0.25, bank: 0, ink: 0.8, curve: [] }],
    };
    const baseOpts = {
      W: 1000,
      H: 700,
      seed: 123,
      pile: ['geo_circle_01', 'geo_rect_01', 'geo_line_01'],
      swatches: ['#e84a5f', '#2a363b', '#99b898', '#feceab'],
      bg: '#0c0d10',
      ink: '#e8e6e0',
      ground: { shadow: 0.7, dx: 0, dy: 0 },
      pileSig: 'p',
    };
    const law1 = poseCultureBeastCitizen(layout, idx, { ...baseOpts, drawLaw: 1 });
    const law0 = poseCultureBeastCitizen(layout, idx, { ...baseOpts, drawLaw: 0 });
    assert.equal(law1[0].band, 'floor', 'trace carries band: floor under drawLaw 1');
    assert.equal(law0[0].band, undefined, 'trace omits band under drawLaw 0');

    const keys = law1.map((it) => String(it.key));
    const traceIdx = keys.findIndex((k) => k.includes(':trace:'));
    const legIdxs = keys.map((k, i) => (k.includes(':leg:') ? i : -1)).filter((i) => i >= 0);
    const beamIdx = keys.findIndex((k) => k.endsWith(':beam'));
    assert.equal(traceIdx, 0, 'trace draws first');
    assert.equal(beamIdx, law1.length - 1, 'beam draws last (on top)');
    for (const li of legIdxs) {
      assert.ok(li > traceIdx && li < beamIdx, 'legs draw between trace and beam');
    }

    const contract = buildSceneContract({
      doc: { seed: 123, paletteId: 'praystation', drawLaw: 1, layoutParams: {} },
      resolvedLayers: [
        {
          id: 'layer-1',
          name: 'KC-1',
          visible: true,
          layoutParams: {},
          items: law1.map((it) => ({ ...it, asset: it.assetId })),
        },
      ],
    });
    assert.equal(contract.instances[0].band, 'floor', 'buildSceneContract lifts trace band: floor under drawLaw 1');
  },
);

ok('12-Principles smoothness: zero NaN/pop across 60 frames and <5ms/frame average', () => {
  const dish = createCultureDishStage();
  const beast = createCultureBeastStage();
  const t0 = performance.now();
  for (let f = 0; f < 60; f++) {
    const stamp = makeStamp(f === 0 ? { seed: 314, motionLaw: 1 } : null, 1 / 60);
    dish.stepClock(stamp);
    const out = makeOut(true);
    beast.append(
      { culture: stamp, seed: 314, canvasW: 1000, canvasH: 700, drawLaw: 1 },
      out,
      [],
      groundFn,
      dish.getWorld(),
    );
    for (const it of out[0].items) {
      if (!it._creature) continue;
      for (const n of [it.x, it.y, it.scale, it.scaleY, it.rotation, it.alpha]) {
        assert.ok(Number.isFinite(n), `non-finite beast item value on frame ${f}`);
      }
    }
  }
  const avgMs = (performance.now() - t0) / 60;
  assert.ok(avgMs < 5, `avg frame time ${avgMs.toFixed(2)}ms exceeded 5ms budget`);
});

ok('purity: no Math.random, Date.now, performance.now, or store imports in cultureBeastStage.mjs', () => {
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'cultureBeastStage.mjs'), 'utf8');
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const banned of ['Math.random', 'Date.now', 'performance.now', 'useStore', 'window.', 'document.']) {
    assert.ok(!code.includes(banned), `cultureBeastStage.mjs must not use ${banned}`);
  }
});

console.log(`cultureBeastStage.selfcheck: ${passed} checks passed`);
