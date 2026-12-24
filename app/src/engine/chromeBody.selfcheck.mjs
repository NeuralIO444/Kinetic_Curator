// chromeBody.selfcheck.mjs — CHROME (#2767): metal in the palette's own colours, a hard line, nothing on a mark without it.
import assert from 'node:assert/strict';
import {
  CHROME_GLSL,
  CHROME_GROUND,
  CHROME_HORIZON,
  CHROME_SKY,
  chromeAt,
  chromeCode,
  chromeGradientDef,
  chromeStops,
} from './chromeBody.mjs';
import { buildPlacements } from './buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../data/layout-modes.js';
import { PALETTES } from '../data/palettes.js';
import { ASSETS } from '../data/assets/index.js';
import { buildSceneContract } from '../gl/sceneContract.js';
import { INSTANCE_STRIDE, QUAD_LEAN_OFFSETS, packInstanceData, quadFeatureMask } from '../gl/renderer.mjs';
import { QUAD_FEATURES } from '../gl/shaders.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

ok('the stops are the palette’s own, dark to light, with room between the ends in every palette', () => {
  for (const p of PALETTES) {
    const stops = chromeStops(p);
    assert.equal(stops.length, 5);
    for (let i = 1; i < 5; i++) assert.ok(light(stops[i]) >= light(stops[i - 1]) - 1e-9, p.id);
    assert.ok(light(stops[4]) - light(stops[0]) > 0.3, `${p.id} ${light(stops[4]) - light(stops[0])}`);
  }
  assert.equal(chromeStops({ swatches: ['#nope'] }).length, 5);
});
ok('a hard line: the sky is light at it, the ground is the darkest stop, and there is no other jump', () => {
  for (const p of PALETTES) {
    const stops = chromeStops(p);
    const at = (y) => light(chromeAt(y, stops));
    assert.deepEqual(chromeAt(CHROME_HORIZON, stops), stops[0]);
    assert.ok(at(CHROME_HORIZON - 1e-6) > at(CHROME_HORIZON), p.id);
    for (let y = 0.002; y <= 1; y += 0.002)
      if (Math.abs(y - CHROME_HORIZON) > 0.003) assert.ok(Math.abs(at(y) - at(y - 0.002)) < 0.03, `${p.id} ${y}`);
  }
});
ok('the shader and the still walk the same table', () => {
  for (const table of [CHROME_SKY, CHROME_GROUND])
    for (const [, k] of table) assert.ok(CHROME_GLSL.includes(`u_chrome[${k}]`));
  const def = chromeGradientDef('x', '#ff0000', chromeStops(PALETTES[0]), {});
  assert.equal(def.match(/<stop /g).length, CHROME_SKY.length + CHROME_GROUND.length);
  assert.equal(def.split(`offset="${CHROME_HORIZON.toFixed(4)}"`).length - 1, 2, 'two colours at one height: the line');
});
ok('the code keeps the body under it, and nothing at all is the old code', () => {
  for (let body = 0; body < 4; body++) {
    assert.equal(chromeCode(body, 0, 0.5), body);
    const code = Math.fround(chromeCode(body, 0.5, 0.54));
    assert.equal(code % 4, body);
    const metal = Math.floor(code / 4);
    assert.ok(Math.abs((metal % 128) / 127 - 0.5) < 0.005 && Math.abs(Math.floor(metal / 128) / 127 - 0.54) < 0.005);
  }
});

const pool = ASSETS.filter((a) => a.category === ASSETS[0].category).slice(0, 5);
const place = (extra) =>
  buildPlacements({
    layoutParams: normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 20, ...extra }),
    seed: 5,
    activeAssets: pool,
    palette: PALETTES[0],
    canvasW: 1000,
    canvasH: 700,
  }).items;
ok('the dial marks every mark, glass ones too; at zero the marks are what they were', () => {
  const strip = (items) => items.map(({ chrome, ...it }) => (assert.equal(chrome, undefined), it));
  assert.deepEqual(strip(place({ chrome: 0 })), strip(place({})));
  for (const it of place({ chrome: 0.7 })) assert.deepEqual(it.chrome, [0.7, CHROME_HORIZON]);
  for (const it of place({ chrome: 1, chromeHorizon: 0.4, glass: true })) {
    assert.deepEqual(it.chrome, [1, 0.4]);
    assert.equal(it.glass, true);
  }
});
ok('the lean shader keeps the metal only when a mark wears it', () => {
  const bit = 1 << QUAD_FEATURES.indexOf('chrome');
  const row = (code) => {
    const d = new Float32Array(INSTANCE_STRIDE);
    d[QUAD_LEAN_OFFSETS.plate] = code;
    return d;
  };
  assert.equal(quadFeatureMask(row(1), null, null) & bit, 0);
  const both = quadFeatureMask(row(chromeCode(1, 1, 0.54)), null, null);
  assert.ok(both & bit && both & (1 << QUAD_FEATURES.indexOf('plate')));
});
void packInstanceData;
void buildSceneContract;
console.log(`chromeBody.selfcheck: ${n} checks passed`);
