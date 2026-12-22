// node src/engine/kernel/field/poleField.selfcheck.mjs
// POLES: marks turn to line up with seeded magnets. Off changes nothing, on changes rotation only, and heroes still
// break from the field. (The row: panels/layout/shiftLayer.selfcheck.mjs. The random doors: state/polesRoll.selfcheck.mjs.)
import assert from 'node:assert';
import { MAX_POLE_PAIRS, applyPoles, dealPoles, poleAngle } from './poleField.js';
import { heroTransform, selectHeroIndices } from './attractors.js';
import { buildPlacements } from '../../buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../../../data/layout-modes.js';

const W = 1000;
const H = 700;
const deal = (o = {}) => dealPoles({ seed: 7, count: 3, w: W, h: H, ...o });

// --- the poles ----------------------------------------------------------------
assert.deepStrictEqual(deal(), deal(), 'same seed, same poles');
assert.deepStrictEqual(deal({ count: 1 }), deal().slice(0, 2), 'adding a magnet never moves the others');
assert.strictEqual(deal({ count: 99 }).length, MAX_POLE_PAIRS * 2);
for (const count of [0, -1, NaN, undefined]) assert.deepStrictEqual(deal({ count }), []);
assert.notDeepStrictEqual(deal({ seedOffsets: { spatial: 1 } }), deal(), 're-rolling spatial moves them');
assert.deepStrictEqual(deal({ seedOffsets: { color: 1 } }), deal(), 're-rolling colour does not');
for (let seed = 0; seed < 200; seed++)
  for (const p of deal({ seed })) assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, `on the stage (${seed})`);

// --- the field: a + pole at the left, a - pole at the right -----------------------
const bar = [
  { x: -10, y: 0, sign: 1 },
  { x: 10, y: 0, sign: -1 },
];
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is ${want}`);
near(poleAngle(bar, 0, 0), 90); // between them: the top leans right, from + to -
near(poleAngle(bar, 0, 25), 90); // beside the middle: still along the bar
near(poleAngle(bar, -30, 0), -90); // past the + pole: pushed away
near(poleAngle(bar, 30, 0), -90); // past the - pole: pulled back
near(Math.abs(poleAngle([bar[0]], -10, 8)), 180); // one pole alone is a star
assert.ok(Number.isFinite(poleAngle(bar, 10, 0)), 'a mark standing on a pole still has an angle');
const soa = { n: 1, x: [3], y: [4], rotation: [12] };
assert.strictEqual(applyPoles(soa, []).rotation[0], 12, 'no poles, no touch');

// --- on a real layout -----------------------------------------------------------
const place = (over, cache) =>
  buildPlacements({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'poisson', count: 200, density: 100, ...over },
    seed: 7,
    activeAssets: [{ id: 'a', weight: 'medium' }],
    palette: { id: 'p', swatches: ['#ff0000', '#00ff00'] },
    preset: { id: 'x' },
    effectiveScale: [1, 1],
    effectiveAlpha: [100, 100],
    canvasW: W,
    canvasH: H,
    cache,
  }).items.map((p) => ({ ...p }));
const off = place({});
const on = place({ poles: 2 });
assert.ok(off.length > 100, `marks to look at (${off.length})`);
assert.deepStrictEqual(place({ poles: 0 }), off, 'OFF is exactly the stage without the setting');
const still = ({ rotation: _r, ...rest }) => rest;
assert.deepStrictEqual(on.map(still), off.map(still), 'only rotation changes');
const poles = deal({ count: 2 });
for (const p of on) near(p.rotation, poleAngle(poles, p.x, p.y));

// a live frame keeps its cache while the row is tapped on and off
const cache = {};
place({}, cache);
assert.deepStrictEqual(place({ poles: 2 }, cache), on, 'on, over a warm cache');
assert.deepStrictEqual(place({}, cache), off, 'and off again');

// heroes are applied after the field, so they still stand out from it
const heroes = place({ poles: 2, heroes: 3 });
const chosen = new Set(selectHeroIndices(7, 200, 3));
for (const [i, p] of heroes.entries())
  near(p.rotation, on[i].rotation + (chosen.has(p.index) ? heroTransform(7, p.index).rotationOffset : 0));

// --- the setting: survives a project, absent at rest ---------------------------------
assert.strictEqual(normalizeLayoutParams({ poles: 2 }).poles, 2);
assert.strictEqual(normalizeLayoutParams({ poles: 40 }).poles, MAX_POLE_PAIRS);
for (const v of [undefined, 0, 'junk'])
  assert.deepStrictEqual(normalizeLayoutParams(v === undefined ? {} : { poles: v }), normalizeLayoutParams({}));

console.log('poleField.selfcheck: OK');
