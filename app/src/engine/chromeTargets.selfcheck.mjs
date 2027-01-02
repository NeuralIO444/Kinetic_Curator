// chromeTargets.selfcheck.mjs — #2768 (Loot CH2, Refs #2413): Look chrome assignment via tag/role binding.
import assert from 'node:assert/strict';
import { resolveChromeTargets, isChromeTarget } from './chromeTargets.mjs';
import { buildPlacements } from './buildPlacements.js';
import { buildSceneContract } from '../gl/sceneContract.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { getPreset } from '../data/presets.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  [ok] ${name}`);
};

const POOL = [
  { id: 'metal_a', tags: ['metal', 'geo'], width: 100, height: 100 },
  { id: 'organic_b', tags: ['leaf', 'organic'], width: 100, height: 100 },
];

console.log('chromeTargets.selfcheck (#2768 Loot CH2):');

ok('resolveChromeTargets returns null when absent, empty, or dormant', () => {
  assert.equal(resolveChromeTargets(null, POOL), null);
  assert.equal(resolveChromeTargets({}, POOL), null);
  assert.equal(resolveChromeTargets({ chromeTargets: [] }, POOL), null);
  assert.equal(resolveChromeTargets({ chromeTargets: ['nonexistent-tag'] }, POOL), null);
  assert.equal(resolveChromeTargets({ chromeTargets: [{ tag: 'nonexistent-tag' }] }, POOL), null);
});

ok('tag, role, wildcard, and material:chrome bindings match accurately', () => {
  const byTag = resolveChromeTargets({ chromeTargets: ['metal'] }, POOL);
  assert.equal(isChromeTarget(byTag, { assetId: 'metal_a' }), true);
  assert.equal(isChromeTarget(byTag, { assetId: 'organic_b' }), false);

  const byObj = resolveChromeTargets({ chromeTargets: [{ tag: 'leaf' }, { role: 'hero' }, { role: 'lead' }] }, POOL);
  assert.equal(isChromeTarget(byObj, { assetId: 'metal_a' }), false);
  assert.equal(isChromeTarget(byObj, { assetId: 'organic_b' }), true);
  assert.equal(isChromeTarget(byObj, { assetId: 'metal_a', role: 'hero' }), true);
  assert.equal(isChromeTarget(byObj, { assetId: 'metal_a', castSlot: 'h0' }), true);
  assert.equal(isChromeTarget(byObj, { assetId: 'metal_a', castLead: true }), true);
  assert.equal(isChromeTarget(byObj, { asset: { id: 'organic_b' } }), true);

  const byWild = resolveChromeTargets({ chromeTargets: '*' }, POOL);
  assert.equal(isChromeTarget(byWild, { assetId: 'anything' }), true);

  const byMat = resolveChromeTargets({}, POOL, { material: 'chrome' });
  assert.equal(isChromeTarget(byMat, { assetId: 'anything' }), true);
});

ok(
  'buildPlacements binds chrome unconditionally, composes with glass, suppresses conflicting ramps, and keeps unflagged byte-identical',
  () => {
    const palette = { bg: '#0a0c14', swatches: ['#101420', '#406090', '#90b0e0', '#eef4ff'] };
    const look = getPreset('raster');
    const savedChrome = look.chromeTargets;
    const run = (layoutOver, chromeTargets) => {
      if (chromeTargets === undefined) delete look.chromeTargets;
      else look.chromeTargets = chromeTargets;
      try {
        return buildPlacements({
          seed: 101,
          activeAssets: POOL,
          palette,
          layoutParams: { ...DEFAULT_LAYOUT_PARAMS, composition: 'raster', mode: 'grid', count: 20, ...layoutOver },
          canvasW: 1000,
          canvasH: 700,
        }).items;
      } finally {
        if (savedChrome === undefined) delete look.chromeTargets;
        else look.chromeTargets = savedChrome;
      }
    };

    const plainA = run({ material: 'plate', glass: true }, undefined);
    const plainB = run({ material: 'plate', glass: true }, ['dormant']);
    assert.deepEqual(plainA, plainB, 'unflagged and dormant chromeTargets builds are byte-identical');
    assert.ok(
      plainA.every((it) => !('chrome' in it)),
      'unflagged items omit the chrome own key (preserves frameHash byte-identity)',
    );

    const bound = run({ material: 'plate', glass: false }, ['metal']);
    const metalItems = bound.filter((it) => it.assetId === 'metal_a');
    const leafItems = bound.filter((it) => it.assetId === 'organic_b');
    assert.ok(metalItems.length > 0 && leafItems.length > 0, 'pool produces both metal and organic items');
    assert.ok(
      metalItems.every((it) => it.chrome === true && it.plate === false && it.wash === false && it.stipple === false),
      'chrome marks suppress conflicting ramps',
    );
    assert.ok(
      leafItems.every((it) => !('chrome' in it) && it.plate === true),
      'non-matching marks omit chrome and keep plate material',
    );

    // Real cast-hero role binding via buildPlacements (`castSlot` -> 'hero', `castLead` -> 'lead')
    const heroCast = {
      v: 1,
      lead: 'h0',
      heroes: [
        { slot: 'h0', kind: 'construct', assetId: 'metal_a', x: 500, y: 350, scale: 1.5, room: 90 },
        { slot: 'h1', kind: 'construct', assetId: 'organic_b', x: 250, y: 200, scale: 1.2, room: 70 },
      ],
      zones: [],
    };
    let heroItems;
    let leadItems;
    try {
      look.chromeTargets = [{ role: 'hero' }];
      heroItems = buildPlacements({
        seed: 101,
        activeAssets: POOL,
        palette,
        layoutParams: { ...DEFAULT_LAYOUT_PARAMS, composition: 'raster', mode: 'grid', count: 12, material: 'plate' },
        canvasW: 1000,
        canvasH: 700,
        cast: heroCast,
      }).items;
      look.chromeTargets = [{ role: 'lead' }];
      leadItems = buildPlacements({
        seed: 101,
        activeAssets: POOL,
        palette,
        layoutParams: { ...DEFAULT_LAYOUT_PARAMS, composition: 'raster', mode: 'grid', count: 12, material: 'plate' },
        canvasW: 1000,
        canvasH: 700,
        cast: heroCast,
      }).items;
    } finally {
      if (savedChrome === undefined) delete look.chromeTargets;
      else look.chromeTargets = savedChrome;
    }
    const castHeroes = heroItems.filter((it) => it.castSlot !== undefined);
    assert.equal(castHeroes.length, 2, 'buildPlacements emitted both cast heroes');
    assert.ok(
      castHeroes.every((it) => it.chrome === true),
      '{ role: hero } chrome-flags cast heroes',
    );
    assert.ok(
      heroItems.filter((it) => it.castSlot === undefined).every((it) => !('chrome' in it)),
      '{ role: hero } leaves ordinary marks unflagged',
    );
    const castLeads = leadItems.filter((it) => it.castLead === true);
    assert.equal(castLeads.length, 1);
    assert.equal(castLeads[0].chrome, true, '{ role: lead } chrome-flags the lead hero');
    assert.ok(
      leadItems.filter((it) => it.castLead !== true).every((it) => !('chrome' in it)),
      '{ role: lead } leaves non-lead heroes and ordinary marks unflagged',
    );

    // Composes with glass: both chrome and glass stay true
    const chromeGlass = run({ material: 'plate', glass: true }, ['metal']);
    const cgMetal = chromeGlass.filter((it) => it.assetId === 'metal_a');
    assert.ok(cgMetal.length > 0);
    assert.ok(
      cgMetal.every((it) => it.chrome === true && it.glass === true),
      'chrome composes cleanly with glass',
    );
  },
);

ok('end-to-end buildSceneContract replay parity with chromeTargets and chromeHorizon', () => {
  const look = getPreset('raster');
  const savedChrome = look.chromeTargets;
  let items;
  try {
    look.chromeTargets = [{ tag: 'metal' }];
    items = buildPlacements({
      seed: 202,
      activeAssets: POOL,
      palette: { bg: '#05070e', swatches: ['#080a12', '#305080', '#80b0f0', '#ffffff'] },
      layoutParams: {
        ...DEFAULT_LAYOUT_PARAMS,
        composition: 'raster',
        mode: 'grid',
        count: 16,
        material: 'plate',
        chromeHorizon: 0.42,
      },
      canvasW: 1000,
      canvasH: 700,
    }).items;
  } finally {
    if (savedChrome === undefined) delete look.chromeTargets;
    else look.chromeTargets = savedChrome;
  }
  const doc = {
    seed: 202,
    paletteId: 'praystation',
    layoutParams: { chromeHorizon: 0.42 },
  };
  const resolvedLayers = [{ id: 'layer-1', name: 'KC-1', visible: true, layoutParams: { chromeHorizon: 0.42 }, items }];
  const c1 = buildSceneContract({ doc, resolvedLayers });
  const c2 = buildSceneContract({ doc, resolvedLayers });
  assert.equal(JSON.stringify(c1), JSON.stringify(c2), 'chrome-bound contract replays byte-identically');
  assert.equal(c1.chrome.horizon, 0.42, 'contract carries Look chromeHorizon');
  assert.ok(
    c1.instances.some((it) => it.chrome === true),
    'contract carries flagged chrome instances',
  );
  assert.ok(
    c1.instances.some((it) => !it.chrome),
    'contract leaves non-matching instances unflagged',
  );
});

console.log(`chromeTargets.selfcheck: ${passed} checks passed`);
