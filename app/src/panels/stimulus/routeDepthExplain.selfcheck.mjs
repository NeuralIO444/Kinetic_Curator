// node src/panels/stimulus/routeDepthExplain.selfcheck.mjs
//
// #2507 (stress B14) — STIMULI route depths did not explain themselves:
// AUTO set depth 16 for alpha, 6 for accum trails, 20 for hue rotate, and
// the bare numbers look comparable when they are not — a depth is in its
// target's own units, and what actually applies is the effective gain
// after the master DEPTH / SCALE / ALPHA knobs.
//
// The laws this pin holds:
//  (1) every route target has a unit explanation;
//  (2) the helper's effective gain EQUALS the gain audioMatrixRows renders
//      for the same route + masters (the panel cannot drift from the loop),
//      including the filed cases: alpha 16 → ×2.600 and hue 20 → ×13.0
//      under the typical masters { depth 0.65, scaleMod 0.45, alphaMod 0.25 };
//  (3) the explanation text at the control names the unit, the target's
//      range, and the effective gain;
//  (4) the panel renders that explanation VISIBLY (a gain line at the depth
//      control + a matrix note), not only in a tooltip;
//  (5) nothing was retuned: the shipped starter / new-route depths are the
//      values the stress session filed.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { ROUTE_TARGETS, audioMatrixRows } from '../../gl/audioRoutes.mjs';
import { STARTER_DEPTH } from '../../gl/stimuliAuto.mjs';
import { NEW_ROUTE_DEPTH } from '../../data/audioRoutes.js';
import {
  ROUTE_TARGET_UNITS,
  routeTargetUnit,
  effectiveGain,
  routeDepthExplanation,
  routeDepthRangeText,
} from './routeDepthExplain.mjs';

let groups = 0;
const group = (name, fn) => {
  fn();
  groups += 1;
  console.log(`  ok ${groups} — ${name}`);
};

const MASTERS = { depth: 0.65, scaleMod: 0.45, alphaMod: 0.25 };
const SILENT = { beatPulse: 0, rms: 0, bass: 0, mid: 0, treble: 0 };

// ── 1. every target explains its scale ───────────────────────────────────
group('units: every route target has a unit phrase and a range text', () => {
  for (const target of Object.keys(ROUTE_TARGETS)) {
    assert.ok(ROUTE_TARGET_UNITS[target], `${target}: missing unit explanation`);
    assert.ok(routeTargetUnit(target).length > 3, `${target}: unit phrase is real words`);
    assert.match(routeDepthRangeText(target), /…/, `${target}: range text names both bounds`);
  }
  assert.strictEqual(routeTargetUnit('color.hue'), 'degrees of hue rotation');
  assert.match(routeTargetUnit('render.accum'), /hundredths of trail keep/);
  assert.match(routeTargetUnit('render.alpha'), /alpha-boost/);
});

// ── 2. effective gain == the gain the matrix rows render ────────────────
group('effective gain: helper equals audioMatrixRows for the filed routes and a sweep', () => {
  const filed = [
    { input: 'beat', target: 'render.alpha', depth: 16 },
    { input: 'band.air', target: 'color.hue', depth: 20 },
    { input: 'bass', target: 'render.accum', depth: 6 },
  ];
  for (const route of filed) {
    const [row] = audioMatrixRows(SILENT, MASTERS, true, [route], null);
    assert.ok(Math.abs(effectiveGain(route, MASTERS) - row.depth) < 1e-12, `${route.target}: helper vs row gain`);
  }
  assert.strictEqual(effectiveGain(filed[0], MASTERS), 2.6, 'alpha 16 at the typical masters is ×2.6, not ×16');
  assert.strictEqual(effectiveGain(filed[1], MASTERS), 13, 'hue 20 at master depth 0.65 is ×13.0');
  assert.ok(Math.abs(effectiveGain(filed[2], MASTERS) - 3.9) < 1e-12, 'accum 6 at master depth 0.65 is ×3.9');
  // a sweep across targets/inputs/masters: the words never drift from the rows
  for (const target of Object.keys(ROUTE_TARGETS)) {
    for (const input of ['beat', 'bass', 'band.air']) {
      const route = { input, target, depth: 7.25 };
      const [row] = audioMatrixRows(SILENT, MASTERS, true, [route], null);
      if (!row) continue;
      assert.ok(
        Math.abs(effectiveGain(route, MASTERS) - row.depth) < 1e-12,
        `${input} → ${target}: helper gain ${effectiveGain(route, MASTERS)} vs rendered ${row.depth}`,
      );
    }
  }
});

// ── 3. the explanation at the control names unit, range, effective gain ──
group('explanation text: unit + range + effective gain, per filed route', () => {
  const alpha = routeDepthExplanation({ input: 'beat', target: 'render.alpha', depth: 16 }, MASTERS);
  assert.match(alpha, /alpha-boost units/);
  assert.match(alpha, /range -60…60/);
  assert.match(alpha, /effective gain ×2\.600/);
  const hue = routeDepthExplanation({ input: 'band.air', target: 'color.hue', depth: 20 }, MASTERS);
  assert.match(hue, /degrees of hue rotation/);
  assert.match(hue, /range -180…180/);
  assert.match(hue, /effective gain ×13\.0/);
  const accum = routeDepthExplanation({ input: 'bass', target: 'render.accum', depth: 6 }, MASTERS);
  assert.match(accum, /hundredths of trail keep/);
  assert.match(accum, /range -40…40/);
  assert.match(accum, /effective gain ×3\.900/);
});

// ── 4. the panel shows it visibly, at the control ────────────────────────
group('panel source: visible gain line + matrix note, helper-driven', () => {
  const panel = readFileSync(new URL('./ModMatrix.jsx', import.meta.url), 'utf8');
  assert.match(panel, /routeDepthExplanation\(route, masters\)/, 'the row words its depth from the helper');
  assert.match(panel, /className="stim-route-gain"/, 'a visible gain line renders at the depth control');
  assert.match(
    panel,
    /eff ×\{fmt\(row\.depth\)\} · \{routeTargetUnit\(route\.target\)\}/,
    'the line shows gain + unit',
  );
  assert.match(panel, /className="stim-matrix-note"/, 'the matrix carries a scale note');
  assert.match(panel, /own units/, 'the note says depths are in each target\u2019s own units');
  assert.ok(!/title=\{`effective gain/.test(panel), 'the old tooltip-only gain line is gone as the sole explanation');
});

// ── 5. no retuning: shipped depths are the filed values ──────────────────
group('no retune: starter and new-route depths unchanged', () => {
  assert.strictEqual(STARTER_DEPTH['render.alpha'], 16);
  assert.strictEqual(STARTER_DEPTH['render.accum'], 6);
  assert.strictEqual(NEW_ROUTE_DEPTH['render.alpha'], 10);
  assert.strictEqual(NEW_ROUTE_DEPTH['color.hue'], 15);
  assert.strictEqual(NEW_ROUTE_DEPTH['render.accum'], 4);
});

console.log(`routeDepthExplain.selfcheck: ok (${groups} groups)`);
