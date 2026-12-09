// colorTargets.selfcheck.mjs — #2416: per-tag colour targeting on the mark deal.
//   node src/engine/colorTargets.selfcheck.mjs
import assert from 'node:assert/strict';
import { resolveColorTargets, targetSlot } from './colorTargets.mjs';
import { buildPlacements } from './buildPlacements.js';
import { bakeSwarmItems } from './kernel/bake/index.js';
import { getPreset, COMPOSITION_PRESETS } from '../data/presets.js';
import { ASSETS } from '../data/assets/index.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { resolvePalette } from '../data/palettes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

const pick = (...ids) => ids.map((id) => ASSETS.find((a) => a.id === id));
const BLOBS = ['org_blob_01', 'org_blob_02'];
const OTHERS = ['geo_cross_01', 'line_arrow_01', 'geo_square_01'];
const pool = pick(...BLOBS, ...OTHERS);
// The Neo-Swiss palette from the #2408 proof: acid green at slots 1 and 5.
const GREEN = '#8aff00';
const palette = {
  bg: '#f4f4f2',
  swatches: ['#0a0a0a', GREEN, '#2a2a2a', '#6b6b6b', '#101010', GREEN, '#b8b8b8', '#4a4a4a'],
};
const lp = (over = {}) => ({ ...DEFAULT_LAYOUT_PARAMS, composition: 'raster', mode: 'grid', count: 160, ...over });
const place = (layoutParams, activeAssets = pool, extra = {}) =>
  buildPlacements({ layoutParams, seed: 240818, activeAssets, palette, canvasW: 1000, canvasH: 700, ...extra }).items;

const holds = (items) => {
  let blobs = 0;
  let others = 0;
  for (const it of items) {
    if (BLOBS.includes(it.assetId)) {
      assert.equal(it.color, GREEN, `${it.assetId} wears a bound slot`);
      assert.equal(it.accent, GREEN, `${it.assetId} accent stays in the bound slots`);
      blobs += 1;
    } else {
      assert.notEqual(it.color, GREEN, `${it.assetId} never wears the bound colour`);
      assert.notEqual(it.accent, GREEN, `${it.assetId} accent never takes the bound colour`);
      others += 1;
    }
  }
  assert.ok(blobs > 10 && others > 10, 'both groups were dealt');
};

ok('only RASTER declares bindings: blob on slots 1 and 5', () => {
  assert.deepEqual(
    COMPOSITION_PRESETS.filter((p) => p.colorTargets).map((p) => p.id),
    ['raster'],
  );
});

ok('two-way binding on the dealt marks, in every colour strategy', () => {
  for (const paletteShift of ['band', 'zone', 'split', 'random']) holds(place(lp({ paletteShift })));
});

ok('only colour moves: positions, asset picks, scale and rotation are what they were', () => {
  const look = getPreset('raster');
  const saved = look.colorTargets;
  const bound = place(lp());
  delete look.colorTargets;
  const plain = place(lp());
  look.colorTargets = saved;
  const shape = (items) => items.map((i) => [i.assetId, i.x, i.y, i.scale, i.rotation, i.alpha]);
  assert.deepEqual(shape(bound), shape(plain));
  assert.ok(
    plain.some((i) => !BLOBS.includes(i.assetId) && i.color === GREEN),
    'the leak this closes is real',
  );
});

ok('dormant with no tagged mark in the pool: the whole palette deals as before', () => {
  assert.equal(resolveColorTargets(getPreset('raster'), pick(...OTHERS), 8), null);
  assert.ok(place(lp(), pick(...OTHERS)).some((i) => i.color === GREEN));
});

ok('palette-breath shifts obey the bindings', () => {
  const kineme = {
    timeSec: 3.7,
    dtSec: 0.016,
    canvasW: 1000,
    canvasH: 700,
    amounts: { breath: 0, drift: 0, pulse: 0, brushWobble: 0, paletteBreath: 1 },
  };
  const cache = {};
  for (const timeSec of [0.4, 1.9, 3.7, 5.2]) holds(place(lp(), pool, { kineme: { ...kineme, timeSec }, cache }));
});

ok('same inputs, same colours (a take replays them)', () => {
  assert.deepEqual(place(lp()), place(lp()));
});

ok('the baked swarm obeys the same bindings', () => {
  const items = bakeSwarmItems({
    seed: 240818,
    count: 80,
    maxParticles: 80,
    layoutParams: lp({ mode: 'swarm' }),
    activeAssets: pool,
    palette,
    colorTargets: resolveColorTargets(getPreset('raster'), pool, 8),
    canvasW: 1000,
    canvasH: 700,
    steps: 0,
  });
  holds(items.filter((i) => !i.graze));
});

ok('many-to-many, out-of-range slots and a fully bound palette', () => {
  const look = {
    colorTargets: [
      { slot: 0, tag: 'blob' },
      { slot: 1, tag: 'blob' },
      { slot: 1, tag: 'cross' },
      { slot: 99, tag: 'arrow' },
    ],
  };
  const t = resolveColorTargets(look, pool, 4);
  assert.deepEqual(t.byAsset.get('org_blob_01'), [0, 1]);
  assert.deepEqual(t.byAsset.get('geo_cross_01'), [1]);
  assert.equal(t.byAsset.has('line_arrow_01'), false);
  assert.deepEqual(t.free, [2, 3]);
  assert.equal(targetSlot(t, 'geo_cross_01', 3), 1);
  const all = resolveColorTargets({ colorTargets: [{ slot: 0, tag: 'blob' }] }, pool, 1);
  assert.equal(targetSlot(all, 'geo_square_01', 0), 0);
});

ok('the live resolver: stills and the moving swarm both obey the bindings', () => {
  const enabledAssets = Object.fromEntries(pool.map((a) => [a.id, true]));
  const swatches = resolvePalette('bone', { swatches: palette.swatches }, []).swatches;
  assert.equal(swatches[1], GREEN);
  for (const mode of ['grid', 'swarm']) {
    const r = createLiveResolver();
    let items;
    for (let f = 0; f < 20; f++) {
      const out = r.resolveLayers({
        layers: [{ id: 'a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
        activeLayerId: 'a',
        layerSnapshots: {},
        seed: 240818,
        paletteId: 'bone',
        paletteOverrides: { swatches: palette.swatches },
        userPalettes: [],
        layoutParams: lp({ mode, particleCount: 80 }),
        enabledAssets,
        assetWeightOverrides: {},
        customAssets: [],
        quality: 'balanced',
        lockedParams: {},
        loopTimeMs: f * 16,
        dtSec: 0.016,
        scaleMul: 1,
        alphaBoost: 0,
        effectiveScale: [0.5, 0.8],
        effectiveAlpha: [80, 100],
        phraseWrapGen: 0,
        mixSeconds: 0,
      });
      items = out[0].items;
    }
    holds(items.filter((i) => BLOBS.includes(i.assetId) || OTHERS.includes(i.assetId)));
  }
});

console.log(`colorTargets selfcheck: ${n} passed`);
