// node src/engine/kernel/color/colorField.selfcheck.mjs
// The `colorfield` palette shift: colour by position. Pools exist, they stay inside the palette, they never move a
// mark, they ride the colour stream only, and no other shift changes.
import assert from 'node:assert';
import { assignColor } from './index.js';
import { colorForPlacement } from '../../color.js';
import { COLOR_FIELD_POINTS, COLOR_FIELD_REACH, colorFieldPull, dealColorField } from './colorField.js';
import { buildPlacements } from '../../buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS, PALETTE_SHIFTS, normalizeLayoutParams } from '../../../data/layout-modes.js';
import { TRANSITIONS } from '../../../curator/transitions.js';

const W = 1000;
const H = 700;
const PAL = { id: 'p', swatches: ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'] };
const deal = (o = {}) => dealColorField({ seed: 7, swatches: PAL.swatches, w: W, h: H, ...o });

// --- the points ---------------------------------------------------------------
assert.deepStrictEqual(deal(), deal(), 'same seed, same points');
for (let seed = 0; seed < 200; seed++) {
  const pts = deal({ seed });
  assert.strictEqual(pts.length, COLOR_FIELD_POINTS);
  assert.strictEqual(new Set(pts.map((p) => p.slot)).size, pts.length, 'each point holds its own slot');
  for (const p of pts) assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, 'on the stage');
}
assert.notDeepStrictEqual(deal({ seedOffsets: { color: 1 } }), deal(), 're-rolling colour moves the pools');
assert.deepStrictEqual(deal({ seedOffsets: { spatial: 1 } }), deal(), 're-rolling spatial does not');
const dup = dealColorField({ seed: 3, swatches: ['#111111', '#111111', '#222222'], w: W, h: H });
assert.deepStrictEqual(dup.map((p) => p.slot).sort(), [0, 2], 'a repeated hex is one colour');
assert.deepStrictEqual(dealColorField({ seed: 3, swatches: undefined, w: W, h: H }), []);

// --- the falloff --------------------------------------------------------------
const one = [{ x: 0, y: 0, slot: 4 }];
const reach = COLOR_FIELD_REACH * Math.hypot(W, H);
assert.deepStrictEqual(colorFieldPull(one, 0, 0, W, H), { slot: 4, pull: 1 });
assert.deepStrictEqual(colorFieldPull(one, reach + 1, 0, W, H), { slot: -1, pull: 0 });
assert.ok(Math.abs(colorFieldPull(one, reach / 2, 0, W, H).pull - 0.75) < 1e-9, '1 - d²/r²');
assert.strictEqual(colorFieldPull([...one, { x: 100, y: 0, slot: 2 }], 90, 0, W, H).slot, 2, 'the strongest wins');

// --- the deal: always a palette slot, with or without a position ----------------
for (const field of [undefined, { slot: -1, pull: 0 }, { slot: 2, pull: 1 }]) {
  for (let index = 0; index < 100; index++) {
    const r = assignColor({ seed: 1, index, t: 0.5, field }, PAL, 'colorfield');
    assert.strictEqual(PAL.swatches[r.slot], r.color);
    if (field?.pull === 1) assert.strictEqual(r.slot, 2, 'on a point: always its swatch');
  }
}
assert.strictEqual(assignColor({ seed: 1, index: 1, t: 0 }, { swatches: [] }, 'colorfield').slot, -1);

// --- the other shifts ignore a field entirely -----------------------------------
for (const strategy of ['band', 'zone', 'split', 'random']) {
  const at = (field) =>
    colorForPlacement({ swatches: PAL.swatches, strategy, t: 0.3, index: 5, rng: () => 0.4, field });
  assert.deepStrictEqual(at({ slot: 2, pull: 1 }), at(undefined));
}

// --- on a real layout -----------------------------------------------------------
const place = (paletteShift, seedOffsets) =>
  buildPlacements({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'poisson', count: 400, density: 100, paletteShift },
    seed: 7,
    seedOffsets,
    activeAssets: [{ id: 'a', weight: 'medium' }],
    palette: PAL,
    preset: { id: 'x' },
    effectiveScale: [1, 1],
    effectiveAlpha: [100, 100],
    canvasW: W,
    canvasH: H,
  });
const field = place('colorfield').items;
const plain = place('random').items;
assert.ok(field.length > 100, `marks to look at (${field.length})`);
assert.deepStrictEqual(
  field.map((p) => [p.x, p.y, p.scale, p.rotation]),
  plain.map((p) => [p.x, p.y, p.scale, p.rotation]),
  'colour never moves a mark',
);
// near a point its colour dominates; the same marks under `random` do not favour it
const share = (items) => {
  let near = 0;
  let hit = 0;
  for (const p of items) {
    const { slot, pull } = colorFieldPull(deal(), p.x, p.y, W, H);
    if (pull < 0.8) continue;
    near++;
    if (p.color === PAL.swatches[slot]) hit++;
  }
  assert.ok(near > 20, `enough marks near a point (${near})`);
  return hit / near;
};
assert.ok(share(field) > 0.75, `pools read as pools (${share(field)})`);
assert.ok(share(plain) < 0.4, `and are not there otherwise (${share(plain)})`);
assert.ok(new Set(field.map((p) => p.color)).size === PAL.swatches.length, 'the rest of the palette still shows');

// --- reachable: a real setting that survives a project, and CURATE can deal it ---------
assert.ok(PALETTE_SHIFTS.includes('colorfield'));
assert.strictEqual(normalizeLayoutParams({ paletteShift: 'colorfield' }).paletteShift, 'colorfield');
for (const from of PALETTE_SHIFTS) assert.ok(TRANSITIONS.paletteShift[from].colorfield > 0, `reachable from ${from}`);

console.log('colorField.selfcheck: OK');
