// disturbance.selfcheck.mjs — PATTERN × dish slice 1 (#1796): the disturbance ledger.
//
// The rulings, as checks: one accounting for every presser (bodies, marks, the hand); per-mode recovery under one
// law; both clocks (continuous decay once press leaves + a full reset at phrase wrap); the replay law (same inputs →
// same hash); nothing pressed → nothing disturbed, exactly; cost tier declared at registration.
import assert from 'node:assert';
import {
  createPatternDisturbance,
  createPress,
  addPress,
  addDensityPress,
  addHandPress,
  stepPatternDisturbance,
  disturbanceAt,
  meanDisturbance,
  patternDisturbanceHash,
  recoveryRate,
  RECOVERY_PER_S,
  RECOVERY_DEFAULT_PER_S,
  DENT_RISE_PER_S,
  MAX_STEP_S,
} from './disturbance.mjs';
import { buildDishDensity, EMPTY_DISH_DENSITY, DISH_DENSITY_SATURATE } from '../engine/dishDensity.mjs';
import { PATTERN_MODES } from '../state/patternTrack.js';
import { getCostTier } from '../engine/kernel/costRegistry.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const DT = 1 / 60;
const near = (a, b, eps = 1e-5) => Math.abs(a - b) <= eps;
const run = (state, frames, pressFn, mode, gen) => {
  for (let f = 0; f < frames; f++) {
    const press = createPress(state);
    if (pressFn) pressFn(press, f);
    stepPatternDisturbance(state, press, DT, mode, gen === undefined ? state.wrapGen : gen);
  }
  return state;
};

console.log('pattern disturbance ledger (#1796 slice 1)');

ok('nothing pressed → every tile stays exactly 0 (parity: the ledger is inert without a presser)', () => {
  const s = createPatternDisturbance(8, 6);
  const h0 = patternDisturbanceHash(s);
  run(s, 600, null, 'QUILT');
  assert.ok(s.level.every((v) => v === 0));
  assert.strictEqual(patternDisturbanceHash(s), h0);
  assert.strictEqual(meanDisturbance(s), 0);
  stepPatternDisturbance(s, null, DT, 'GLYPH');
  assert.ok(
    s.level.every((v) => v === 0),
    'a null press buffer is no press',
  );
});

ok('sustained press dents a tile at DENT_RISE_PER_S and clamps at 1; neighbours untouched', () => {
  const s = createPatternDisturbance(4, 4);
  run(s, 15, (p) => addPress(p, 4, 4, 0.1, 0.1, 1), 'QUILT'); // 0.25 s
  assert.ok(near(disturbanceAt(s, 0.1, 0.1), 0.25 * DENT_RISE_PER_S, 1e-4), String(disturbanceAt(s, 0.1, 0.1)));
  run(s, 120, (p) => addPress(p, 4, 4, 0.1, 0.1, 1), 'QUILT');
  assert.strictEqual(disturbanceAt(s, 0.1, 0.1), 1);
  assert.strictEqual(disturbanceAt(s, 0.9, 0.9), 0);
  assert.strictEqual(s.level.filter((v) => v > 0).length, 1);
});

ok('a light press dents proportionally; stacked presses never exceed a full press', () => {
  const half = createPatternDisturbance(2, 2);
  run(half, 6, (p) => addPress(p, 2, 2, 0.2, 0.2, 0.5), 'QUILT');
  const full = createPatternDisturbance(2, 2);
  run(full, 6, (p) => addPress(p, 2, 2, 0.2, 0.2, 1), 'QUILT');
  assert.ok(near(disturbanceAt(half, 0.2, 0.2) * 2, disturbanceAt(full, 0.2, 0.2)));
  const stacked = createPatternDisturbance(2, 2);
  run(
    stacked,
    6,
    (p) => {
      for (let k = 0; k < 5; k++) addPress(p, 2, 2, 0.2, 0.2, 1);
    },
    'QUILT',
  );
  assert.strictEqual(patternDisturbanceHash(stacked), patternDisturbanceHash(full));
});

ok('continuous clock: once press leaves, a tile heals at its mode rate to exactly 0', () => {
  const s = createPatternDisturbance(2, 2);
  run(s, 60, (p) => addPress(p, 2, 2, 0.1, 0.1, 1), 'GLYPH');
  assert.strictEqual(disturbanceAt(s, 0.1, 0.1), 1);
  run(s, 30, null, 'GLYPH'); // 0.5 s at 0.5/s
  assert.ok(near(disturbanceAt(s, 0.1, 0.1), 1 - 0.5 * RECOVERY_PER_S.GLYPH, 1e-4));
  run(s, 600, null, 'GLYPH');
  assert.strictEqual(disturbanceAt(s, 0.1, 0.1), 0);
});

ok(
  'per-mode verbs of healing: every PATTERN mode has a rate; GLYPH heals faster than BLOCKS; unknown → default',
  () => {
    for (const m of PATTERN_MODES) assert.ok(RECOVERY_PER_S[m] > 0, `${m} has a recovery rate`);
    assert.strictEqual(recoveryRate('NOPE'), RECOVERY_DEFAULT_PER_S);
    assert.strictEqual(recoveryRate('toString'), RECOVERY_DEFAULT_PER_S, 'prototype keys are not modes');
    const heal = (mode) => {
      const s = createPatternDisturbance(1, 1);
      run(s, 60, (p) => addPress(p, 1, 1, 0.5, 0.5, 1), mode);
      run(s, 60, null, mode);
      return s.level[0];
    };
    assert.ok(heal('GLYPH') < heal('BLOCKS'));
  },
);

ok('loop clock: a phrase wrap resets the whole ledger; the same generation never resets', () => {
  const s = createPatternDisturbance(3, 3, 4);
  run(s, 60, (p) => addPress(p, 3, 3, 0.5, 0.5, 1), 'BLOCKS', 4);
  assert.strictEqual(disturbanceAt(s, 0.5, 0.5), 1);
  run(s, 1, null, 'BLOCKS', 4);
  assert.ok(disturbanceAt(s, 0.5, 0.5) > 0.99, 'no reset within a phrase');
  stepPatternDisturbance(s, createPress(s), DT, 'BLOCKS', 5);
  assert.ok(
    s.level.every((v) => v === 0),
    'wrap → clean ground',
  );
  assert.strictEqual(s.wrapGen, 5);
  // a tile pressed across the wrap starts denting again from clean ground
  const p = createPress(s);
  addPress(p, 3, 3, 0.5, 0.5, 1);
  stepPatternDisturbance(s, p, DT, 'BLOCKS', 6);
  assert.ok(near(disturbanceAt(s, 0.5, 0.5), DENT_RISE_PER_S * DT));
});

ok('one accounting: a hand press and a body press of the same weight dent identically', () => {
  const canvasW = 800;
  const canvasH = 600;
  // one cell of the shared grid, saturated, centred at (100, 100)
  const cols = 1;
  const rows = 1;
  const cellSize = 40;
  const cellStart = new Int32Array([0, DISH_DENSITY_SATURATE]);
  const field = buildDishDensity({ cellStart, cols, rows, cellSize, minCx: 2, minCy: 2 });
  const bodies = createPatternDisturbance(8, 6);
  const hand = createPatternDisturbance(8, 6);
  for (let f = 0; f < 20; f++) {
    const pb = createPress(bodies);
    addDensityPress(pb, 8, 6, field, canvasW, canvasH);
    stepPatternDisturbance(bodies, pb, DT, 'QUILT');
    const ph = createPress(hand);
    addHandPress(ph, 8, 6, [{ x: 100 / canvasW, y: 100 / canvasH }]);
    stepPatternDisturbance(hand, ph, DT, 'QUILT');
  }
  assert.ok(disturbanceAt(bodies, 100 / canvasW, 100 / canvasH) > 0);
  assert.strictEqual(patternDisturbanceHash(bodies), patternDisturbanceHash(hand));
});

ok('density press: weight is count / saturate; empty field, off-canvas cells and bad input press nothing', () => {
  const cellStart = new Int32Array([0, DISH_DENSITY_SATURATE / 2, DISH_DENSITY_SATURATE / 2]); // 2 cells: half, empty
  const field = buildDishDensity({ cellStart, cols: 2, rows: 1, cellSize: 100, minCx: 0, minCy: 0 });
  const p = new Float32Array(4);
  addDensityPress(p, 2, 2, field, 400, 400);
  assert.strictEqual(p[0], 0.5);
  assert.strictEqual(p[1] + p[2] + p[3], 0);
  const q = new Float32Array(4);
  addDensityPress(q, 2, 2, EMPTY_DISH_DENSITY, 400, 400);
  addDensityPress(q, 2, 2, field, 0, 400);
  addDensityPress(q, 2, 2, null, 400, 400);
  const far = buildDishDensity({ cellStart, cols: 2, rows: 1, cellSize: 100, minCx: 9, minCy: 9 });
  addDensityPress(q, 2, 2, far, 400, 400);
  addHandPress(q, 2, 2, [
    null,
    { x: NaN, y: 0.2 },
    { x: -0.1, y: 0.2 },
    { x: 0.2, y: 1 },
    { x: 0.2, y: 0.2, weight: 0 },
  ]);
  addHandPress(q, 2, 2, 'nope');
  assert.ok(q.every((v) => v === 0));
});

ok('dt: non-finite or ≤ 0 accounts no time; a stalled frame is capped at MAX_STEP_S', () => {
  const s = createPatternDisturbance(1, 1);
  const p = createPress(s);
  addPress(p, 1, 1, 0.5, 0.5, 1);
  for (const bad of [NaN, Infinity, -1, 0, undefined]) stepPatternDisturbance(s, p, bad, 'QUILT');
  assert.strictEqual(s.level[0], 0);
  stepPatternDisturbance(s, p, 5, 'QUILT');
  assert.ok(near(s.level[0], DENT_RISE_PER_S * MAX_STEP_S));
});

ok('replay law: the same press history, dts and wraps → the same hash; a different history → a different one', () => {
  const play = (jitter) => {
    const s = createPatternDisturbance(12, 9);
    for (let f = 0; f < 400; f++) {
      const p = createPress(s);
      const t = f / 400;
      addHandPress(p, 12, 9, [{ x: 0.2 + 0.6 * t, y: 0.5 + 0.3 * Math.sin(f * 0.07 + jitter) }]);
      addPress(p, 12, 9, 0.8 - 0.5 * t, 0.3, 0.4);
      stepPatternDisturbance(s, p, DT * (1 + (f % 3) * 0.1), 'FIELD', Math.floor(f / 150));
    }
    return patternDisturbanceHash(s);
  };
  assert.strictEqual(play(0), play(0));
  assert.notStrictEqual(play(0), play(1));
});

ok('bad grids are refused loudly', () => {
  for (const [c, r] of [
    [0, 4],
    [4, -1],
    [2.5, 2],
    [NaN, 2],
  ])
    assert.throws(() => createPatternDisturbance(c, r), /tile grid/);
});

ok('cost tier declared at registration: tier 0 (never shed — the ledger is replayed state)', () => {
  const d = getCostTier('pattern/disturbance');
  assert.ok(d, 'registered');
  assert.strictEqual(d.tier, 0);
});

console.log(`pattern disturbance: ${n} checks passed`);
