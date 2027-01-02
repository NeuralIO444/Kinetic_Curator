// chromeBody.selfcheck.mjs — #2767 (Loot CH1, Refs #2413): shader-side chrome fill.
import assert from 'node:assert/strict';
import {
  CHROME_BODY_CODE,
  CHROME_DEFAULT_STOPS,
  CHROME_GLSL,
  CHROME_HORIZON_DEFAULT,
  CHROME_HORIZON_MAX,
  CHROME_HORIZON_MIN,
  CHROME_STOPS_COUNT,
  chromeHorizonFrom,
  chromeShade,
  chromeStopsFromPalette,
  hasChromeHorizon,
} from './chromeBody.mjs';
import { QUAD_FEATURES, QUAD_FEATURE_ALL, QUAD_FS, QUAD_VS, quadFsVariant } from '../gl/shaders.mjs';
import { INSTANCE_STRIDE, QUAD_LEAN_OFFSETS, packInstanceData, quadFeatureMask } from '../gl/renderer.mjs';
import { assertSceneContract, buildSceneContract } from '../gl/sceneContract.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  [ok] ${name}`);
};

const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

console.log('chromeBody.selfcheck (#2767 Loot CH1):');

ok('chromeHorizonFrom defaults to 0.52, rejects null/empty/false, and clamps to [0.1, 0.9]', () => {
  assert.equal(chromeHorizonFrom(null), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({}), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({ chromeHorizon: NaN }), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({ chromeHorizon: null }), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({ chromeHorizon: '' }), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({ chromeHorizon: '   ' }), CHROME_HORIZON_DEFAULT);
  assert.equal(chromeHorizonFrom({ chromeHorizon: false }), CHROME_HORIZON_DEFAULT);
  assert.equal(hasChromeHorizon({ chromeHorizon: null }), false);
  assert.equal(hasChromeHorizon({ chromeHorizon: '' }), false);
  assert.equal(hasChromeHorizon({ chromeHorizon: false }), false);
  assert.equal(hasChromeHorizon({ chromeHorizon: 0.4 }), true);
  assert.equal(chromeHorizonFrom({ chromeHorizon: 0.01 }), CHROME_HORIZON_MIN);
  assert.equal(chromeHorizonFrom({ chromeHorizon: 0.99 }), CHROME_HORIZON_MAX);
  assert.equal(chromeHorizonFrom({ chromeHorizon: 0.38 }), 0.38);
});

ok('chromeStopsFromPalette derives 5 luminance-ordered stops from the Look palette (no fixed silver)', () => {
  const warmPal = { swatches: ['#ff2200', '#1a0800', '#ffdd44', '#882200'] };
  const coolPal = { swatches: ['#0033ff', '#000a22', '#66eeff', '#114488'] };
  const warm = chromeStopsFromPalette(warmPal);
  const cool = chromeStopsFromPalette(coolPal);
  assert.equal(warm.length, CHROME_STOPS_COUNT);
  assert.equal(cool.length, CHROME_STOPS_COUNT);
  // Monotonically increasing luminance dark -> bright
  for (let i = 1; i < CHROME_STOPS_COUNT; i++) {
    assert.ok(luma(warm[i]) >= luma(warm[i - 1]) - 1e-6, `warm stop ${i} must not drop in luma`);
    assert.ok(luma(cool[i]) >= luma(cool[i - 1]) - 1e-6, `cool stop ${i} must not drop in luma`);
  }
  // Distinct palettes produce distinct chromatic chrome (red channel dominates warm, blue dominates cool)
  assert.ok(warm[2][0] > warm[2][2] + 0.2, 'warm chrome midtone should carry warm red hue');
  assert.ok(cool[2][2] > cool[2][0] + 0.2, 'cool chrome midtone should carry cool blue hue');
  // Deterministic
  assert.deepEqual(chromeStopsFromPalette(warmPal), warm);
  // Fallback when empty
  assert.deepEqual(
    chromeStopsFromPalette({ swatches: [] }),
    CHROME_DEFAULT_STOPS.map((c) => [...c]),
  );
});

ok('chromeShade produces a compressed dark-bright-dark band with a sharp horizon line at chromeHorizon', () => {
  const stops = chromeStopsFromPalette({ swatches: ['#0a0c18', '#2c4068', '#7898c8', '#eef6ff'] });
  for (const h of [0.35, 0.52, 0.7]) {
    const justAbove = chromeShade(h - 0.025, h, stops);
    const justBelow = chromeShade(h + 0.025, h, stops);
    const topSky = chromeShade(0.05, h, stops);
    const lAbove = luma(justAbove);
    const lBelow = luma(justBelow);
    const lTop = luma(topSky);
    // Bright band right above the horizon is markedly brighter than top sky AND sharply drops into dark trough below
    assert.ok(
      lAbove > lTop + 0.2,
      `horizon=${h}: above (${lAbove.toFixed(3)}) must gleam brighter than top (${lTop.toFixed(3)})`,
    );
    assert.ok(
      lAbove - lBelow > 0.45,
      `horizon=${h}: sharp drop across horizon (${lAbove.toFixed(3)} -> ${lBelow.toFixed(3)})`,
    );
    // All channels finite in [0, 1]
    for (const y of [0, 0.1, h - 0.02, h, h + 0.02, 0.75, 1]) {
      const c = chromeShade(y, h, stops);
      for (const ch of c) assert.ok(Number.isFinite(ch) && ch >= 0 && ch <= 1, `channel out of [0,1] at y=${y}: ${ch}`);
    }
  }
});

ok('QUAD_VS / QUAD_FS / quadFsVariant wire chrome and compile it out when absent', () => {
  assert.ok(QUAD_VS.includes('v_chrome = a_plate == 4.0 ? 1.0 : 0.0;'), 'QUAD_VS decodes code 4 -> v_chrome');
  assert.ok(QUAD_FS.includes('chromeShade('), 'QUAD_FS invokes chromeShade');
  assert.ok(QUAD_FS.includes(CHROME_GLSL), 'QUAD_FS injects CHROME_GLSL');
  assert.ok(QUAD_FEATURES.includes('chrome'), 'QUAD_FEATURES registers chrome');
  assert.deepEqual(
    QUAD_FEATURES.slice(0, 7),
    ['dist', 'hands', 'plate', 'wash', 'stipple', 'eng', 'sun'],
    'earlier QUAD_FEATURES bit positions stay unchanged (filmLean lock)',
  );
  assert.equal(QUAD_FEATURES.at(-1), 'film', 'film stays the last QUAD_FEATURES bit');
  const lean0 = quadFsVariant(0);
  assert.ok(!lean0.includes('v_chrome > 0.5'), 'mask 0 compiles out chrome branch');
  assert.equal(quadFsVariant(QUAD_FEATURE_ALL), QUAD_FS);
});

ok(
  'packInstanceData encodes chrome as body code 4, composes with glass, and keeps unflagged marks byte-identical',
  () => {
    const cells = { a: { u0: 0, v0: 0, u1: 0.5, v1: 0.5 } };
    const baseInst = {
      asset: 'a',
      x: 100,
      y: 200,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      tint: '#112233',
      accent: '#ddeeff',
    };
    const flatA = packInstanceData([baseInst], cells);
    const flatB = packInstanceData([{ ...baseInst, chrome: false }], cells);
    assert.deepEqual(flatA, flatB, 'chrome: false is byte-identical to unflagged');
    assert.equal(quadFeatureMask(flatA, null, null), 0, 'unflagged draw has chrome bit clear');

    const chromeGlass = packInstanceData([{ ...baseInst, chrome: true, glass: true }], cells);
    assert.equal(chromeGlass[20], 1, 'a_glass stays 1 when chrome composes with glass');
    assert.equal(chromeGlass[QUAD_LEAN_OFFSETS.plate], CHROME_BODY_CODE, 'a_plate encodes CHROME_BODY_CODE (4)');
    assert.equal(
      quadFeatureMask(chromeGlass, null, null),
      1 << QUAD_FEATURES.indexOf('chrome'),
      'chrome draw sets chrome bit',
    );
    assert.equal(chromeGlass.length, INSTANCE_STRIDE);
  },
);

ok(
  'buildSceneContract carries chrome + horizon + stops only when flagged; unflagged contracts are byte-identical and replay exact',
  () => {
    const makeItem = (extra = {}) => ({
      asset: 'dot',
      x: 500,
      y: 350,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      ink: '#223344',
      accent: '#ff8800',
      ...extra,
    });
    const baseDoc = {
      seed: 42,
      paletteId: 'praystation',
      layoutParams: { chromeHorizon: 0.44 },
    };
    // Resolver-shaped fixtures (no `type: 'content'`, matching liveResolve.mjs / studio/render.mjs)
    const resolvedPlain = [
      {
        id: 'layer-1',
        name: 'KC-1',
        visible: true,
        layoutParams: baseDoc.layoutParams,
        items: [makeItem()],
      },
    ];
    const resolvedChrome = [
      {
        id: 'layer-1',
        name: 'KC-1',
        visible: true,
        layoutParams: baseDoc.layoutParams,
        items: [makeItem({ chrome: true, glass: true })],
      },
    ];

    const cPlain1 = buildSceneContract({ doc: baseDoc, resolvedLayers: resolvedPlain });
    const cPlain2 = buildSceneContract({
      doc: { seed: 42, paletteId: 'praystation', layoutParams: {} },
      resolvedLayers: [{ id: 'layer-1', name: 'KC-1', visible: true, layoutParams: {}, items: [makeItem()] }],
    });
    assert.equal(cPlain1.chrome, undefined, 'unflagged contract omits scene.chrome');
    assert.equal(cPlain1.instances[0].chrome, undefined, 'unflagged instance omits chrome');
    assert.equal(JSON.stringify(cPlain1), JSON.stringify(cPlain2), 'unflagged contract is byte-identical');

    const cChrome1 = buildSceneContract({ doc: baseDoc, resolvedLayers: resolvedChrome });
    const cChrome2 = buildSceneContract({ doc: baseDoc, resolvedLayers: resolvedChrome });
    assert.equal(cChrome1.instances[0].chrome, true, 'flagged instance carries chrome: true');
    assert.equal(cChrome1.instances[0].glass, true, 'chrome composes with glass in contract');
    assert.equal(cChrome1.chrome.horizon, 0.44, 'contract carries per-Look chromeHorizon');
    assert.equal(cChrome1.chrome.stops.length, 5, 'contract carries 5 palette stops');
    assert.equal(JSON.stringify(cChrome1), JSON.stringify(cChrome2), 'chrome contract replays identically');

    // Multi-layer: prefers the content layer containing chrome items over an earlier non-chrome layer
    const cMulti = buildSceneContract({
      doc: { seed: 42, paletteId: 'praystation', layoutParams: {} },
      resolvedLayers: [
        { id: 'layer-1', name: 'BG', visible: true, layoutParams: { chromeHorizon: 0.25 }, items: [makeItem()] },
        {
          id: 'layer-2',
          name: 'FG',
          visible: true,
          layoutParams: { chromeHorizon: 0.72 },
          items: [makeItem({ chrome: true })],
        },
      ],
    });
    assert.equal(cMulti.chrome.horizon, 0.72, 'prefers chrome-carrying content layer chromeHorizon');

    // Validation rejects out-of-range horizon or malformed stops
    assert.throws(() => assertSceneContract({ ...cChrome1, chrome: { horizon: 0.02, stops: cChrome1.chrome.stops } }));
    assert.throws(() => assertSceneContract({ ...cChrome1, chrome: { horizon: 0.5, stops: [[0, 0, 0]] } }));
  },
);

console.log(`chromeBody.selfcheck: ${passed}/${passed} checks passed`);
