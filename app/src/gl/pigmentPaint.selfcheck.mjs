// pigmentPaint.selfcheck.mjs — PG1 (#2761): PIGMENT_STRENGTH and the
// pure paint mix over pigmentKM. Pins: the constant and its downward-
// only per-style table, the reference pair AS pigmentKM ACTUALLY
// MIXES IT (with the delta against the source reference on record),
// strength 0 == the old lerp exactly, endpoints, determinism, and
// the PG1 scope line (nothing live is wired yet — PG2 re-pins the
// last check when it wires the proof site).
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { hexToRgb255, rgb255ToHex } from '../engine/colorHex.mjs';
import { applyLean } from '../engine/kernel/color/index.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { mixturePigmentColor } from './pigmentKM.mjs';
import { mixPaint, PIGMENT_STRENGTH, PIGMENT_STRENGTH_BY_STYLE, pigmentStrengthForStyle } from './pigmentPaint.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const BLUE = '#002185';
const YELLOW = '#FCD200';
const REFERENCE = '#3D933E'; // the source reference (loot-gaps-spec §2)
const KM_RESULT = '#045f1f'; // what pigmentKM actually produces (measured on this tree)

ok('the house constant is 1.0 and the override table is frozen, downward-only, canon-keyed', () => {
  assert.strictEqual(PIGMENT_STRENGTH, 1.0);
  assert.ok(Object.isFrozen(PIGMENT_STRENGTH_BY_STYLE), 'the table is data, frozen against silent edits');
  for (const [id, v] of Object.entries(PIGMENT_STRENGTH_BY_STYLE)) {
    assert.ok(CANON_STYLE_IDS.includes(id), `override key ${id} is a canon style id`);
    assert.ok(typeof v === 'number' && v >= 0 && v <= PIGMENT_STRENGTH, `override ${id}=${v} is downward-only`);
  }
  // No style has a ruled override in PG1, so every style — known or
  // not — resolves to the house default through the shipped table.
  for (const id of [...CANON_STYLE_IDS, 'no-such-style']) assert.strictEqual(pigmentStrengthForStyle(id), 1.0);
});

ok('pigmentStrengthForStyle honours a downward override and clamps any upward or invalid one', () => {
  assert.strictEqual(pigmentStrengthForStyle('x', { x: 0.4 }), 0.4, 'a downward override stands');
  assert.strictEqual(pigmentStrengthForStyle('x', { x: 0 }), 0, 'an override may switch a style off');
  assert.strictEqual(
    pigmentStrengthForStyle('x', { x: 7 }),
    PIGMENT_STRENGTH,
    'upward is clamped to the house default',
  );
  assert.strictEqual(pigmentStrengthForStyle('x', { x: -2 }), 0, 'negative clamps to 0');
  assert.strictEqual(
    pigmentStrengthForStyle('x', { x: NaN }),
    PIGMENT_STRENGTH,
    'non-finite falls back to the default',
  );
  assert.strictEqual(pigmentStrengthForStyle('y', { x: 0.4 }), PIGMENT_STRENGTH, 'an unlisted style gets the default');
});

ok(
  'THE REFERENCE PAIR: blue + yellow at equal factors reads green — pinned as pigmentKM mixes it, delta on record',
  () => {
    const mixed = mixPaint(BLUE, YELLOW, 0.5);
    assert.strictEqual(mixed, KM_RESULT, 'the pin is the measured KM result, not the source reference');
    assert.strictEqual(mixPaint(BLUE, YELLOW, 0.5, 1), KM_RESULT, 'explicit strength 1 == the default');
    const [r, g, b] = hexToRgb255(mixed);
    assert.ok(g > r && g > b, `the mix is green-dominant (${mixed})`);
    // The delta against the source reference #3D933E, asserted exactly so
    // it cannot drift silently: pigmentKM's green is darker and more
    // saturated than the reference. This is a documented difference
    // (staging report), NOT a pass/fail judgement on the reference.
    const ref = hexToRgb255(REFERENCE);
    assert.deepStrictEqual([r - ref[0], g - ref[1], b - ref[2]], [-57, -52, -31], 'delta vs #3D933E is on record');
    // And it is not the RGB average: the old lerp's midpoint is olive.
    assert.notStrictEqual(mixed, mixPaint(BLUE, YELLOW, 0.5, 0), 'the KM mix is not the lerp');
  },
);

ok('strength 0 equals the old lerp exactly (applyLean arithmetic, byte-for-byte)', () => {
  const pairs = [
    [BLUE, YELLOW],
    ['#ff0000', '#00ff00'],
    ['#123456', '#abcdef'],
    ['#000000', '#ffffff'],
    ['#e8e8e8', '#0a141e'],
    ['#7f3fbf', '#d2a200'],
  ];
  for (const [a, b] of pairs) {
    for (const t of [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999]) {
      assert.strictEqual(mixPaint(a, b, t, 0), applyLean(a, b, t), `strength 0 == old lerp for ${a}->${b} @${t}`);
    }
  }
});

ok('endpoints are exact at any strength, and t clamps the way applyLean does', () => {
  for (const s of [0, 0.5, 1]) {
    assert.strictEqual(mixPaint(BLUE, YELLOW, 0, s), BLUE, 't=0 returns a as passed');
    assert.strictEqual(mixPaint(BLUE, YELLOW, 1, s), YELLOW, 't=1 returns b as passed');
    assert.strictEqual(mixPaint(BLUE, YELLOW, -3, s), BLUE, 't<0 clamps to a');
    assert.strictEqual(mixPaint(BLUE, YELLOW, 2, s), YELLOW, 't>1 clamps to b');
    assert.strictEqual(mixPaint(BLUE, YELLOW, NaN, s), BLUE, 'non-finite t behaves as t=0');
  }
});

ok('strength blends the lerp and the KM colour channel-wise (mid-strength is the midpoint, ±1 rounding)', () => {
  const lerp = hexToRgb255(mixPaint(BLUE, YELLOW, 0.5, 0));
  const km = mixturePigmentColor([
    { rgb: hexToRgb255(BLUE).map((v) => v / 255), c: 0.5 },
    { rgb: hexToRgb255(YELLOW).map((v) => v / 255), c: 0.5 },
  ]).map((v) => v * 255);
  const mid = hexToRgb255(mixPaint(BLUE, YELLOW, 0.5, 0.5));
  for (let ch = 0; ch < 3; ch++) {
    const want = lerp[ch] + (km[ch] - lerp[ch]) * 0.5;
    assert.ok(Math.abs(mid[ch] - want) <= 1, `ch${ch}: ${mid[ch]} vs midpoint ${want.toFixed(2)}`);
  }
  // Strength above the house default clamps down to it (downward-only).
  assert.strictEqual(mixPaint(BLUE, YELLOW, 0.5, 7), KM_RESULT);
  assert.strictEqual(mixPaint(BLUE, YELLOW, 0.5, NaN), KM_RESULT, 'non-finite strength falls back to the default');
});

ok('a single pigment at full strength stays itself within the R∞ round-trip (<=5/255 per channel)', () => {
  // Interior t against an identical partner exercises the KM path with
  // no endpoint guard: the mixed paint of a colour with itself is
  // that colour, up to pigmentKM's measured R∞ round-trip error.
  for (const hex of [BLUE, YELLOW, '#ff0000', '#ffffff', '#808080']) {
    const self = hexToRgb255(mixPaint(hex, hex, 0.5, 1));
    const orig = hexToRgb255(hex);
    for (let ch = 0; ch < 3; ch++)
      assert.ok(Math.abs(self[ch] - orig[ch]) <= 5, `${hex} ch${ch}: ${self[ch]} vs ${orig[ch]}`);
  }
});

ok('pure and deterministic: repeated calls agree, no input is mutated', () => {
  const first = mixPaint('#123456', '#abcdef', 0.37, 0.8);
  for (let i = 0; i < 5; i++) assert.strictEqual(mixPaint('#123456', '#abcdef', 0.37, 0.8), first);
  assert.strictEqual(mixPaint('#123456', '#abcdef', 0.37), mixPaint('#123456', '#abcdef', 0.37, PIGMENT_STRENGTH));
  // The encoder the strength-0 pin leans on is the canonical one.
  assert.strictEqual(rgb255ToHex([126, 122, 67]), '#7e7a43');
});

ok('PG1 scope: mixPaint is not wired into any live site yet (PG2 re-pins this when it wires applyLean)', () => {
  const leanSrc = readFileSync(new URL('../engine/kernel/color/index.js', import.meta.url), 'utf8');
  assert.ok(!leanSrc.includes('pigmentPaint'), 'applyLean does not import mixPaint in PG1 — that wiring is PG2');
  const selfSrc = readFileSync(new URL('./pigmentPaint.mjs', import.meta.url), 'utf8');
  assert.ok(
    !/from\s+['"][^'"]*(renderer|accum|vortex|liveLoop)/.test(selfSrc),
    'pigmentPaint pulls in no live GL path',
  );
});

console.log(`pigmentPaint.selfcheck: ${n} checks passed`);
