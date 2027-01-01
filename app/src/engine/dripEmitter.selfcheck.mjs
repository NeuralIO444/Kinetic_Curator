// dripEmitter.selfcheck.mjs — DR1 (#2764): pure deterministic drip emitter.
// Pins: unarmed = zero (at any wetness); scanography = zero (even when drip is
// armed); same inputs → identical sites; lower-edge placement + L3 angle; hard
// cap per mark and per frame; marks untouched (never mutated); DR1 scope only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DRIP_DEFAULT_ANGLE_DEG,
  DRIP_MAX_SITES_PER_FRAME,
  DRIP_MAX_SITES_PER_MARK,
  dripConfigFromLayout,
  dripDirection,
  emitDripSites,
} from './dripEmitter.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const sampleMarks = (count) =>
  Object.freeze(
    Array.from({ length: count }, (_, i) =>
      Object.freeze({
        key: `m-${i}`,
        x: 100 + i * 40,
        y: 200 + (i % 5) * 30,
        w: 60,
        h: 80,
        scale: 1,
        color: '#002185',
      }),
    ),
  );

ok('unarmed Look emits zero sites regardless of wetness', () => {
  const marks = sampleMarks(10);
  for (const wetness of [0, 0.25, 0.5, 1.0]) {
    const sites = emitDripSites({ marks, layoutParams: { wetness }, wetness, seed: 42, step: 3 });
    assert.deepEqual(sites, [], `unarmed Look at wetness=${wetness} must emit zero`);
    assert.equal(dripConfigFromLayout({ wetness }).armed, false);
  }
  assert.deepEqual(emitDripSites({ marks, layoutParams: null, wetness: 1.0, seed: 1, step: 0 }), []);
});

ok('scanography armed stands drip down completely (the two never coexist)', () => {
  const marks = sampleMarks(10);
  const lp = Object.freeze({
    dripArmed: true,
    dripRate: 1.0,
    scanoSmear: 0.6,
    scanoLength: 8,
    scanoDisplace: 0.2,
  });
  const cfg = dripConfigFromLayout(lp);
  assert.equal(cfg.armed, false);
  assert.equal(cfg.standDownReason, 'scanography');
  assert.deepEqual(emitDripSites({ marks, layoutParams: lp, wetness: 1.0, seed: 42, step: 3 }), []);
});

ok('armed Look emits deterministic sites on each mark lower edge (canvas down by default, L3)', () => {
  const marks = sampleMarks(4);
  const lp = Object.freeze({ dripArmed: true });
  const a = emitDripSites({ marks, layoutParams: lp, wetness: 0.85, seed: 77, step: 5 });
  const b = emitDripSites({ marks, layoutParams: lp, wetness: 0.85, seed: 77, step: 5 });
  assert.ok(a.length > 0, 'armed Look with wetness 0.85 emits sites');
  assert.deepEqual(a, b, 'same inputs produce byte-identical sites');

  // Default direction is canvas down (90° → dx=0, dy=1): every site sits on the mark's lower edge (y = mark.y + h/2)
  assert.equal(DRIP_DEFAULT_ANGLE_DEG, 90);
  assert.deepEqual(dripDirection(), { dx: 0, dy: 1 });
  const byKey = new Map(marks.map((m) => [m.key, m]));
  for (const s of a) {
    const m = byKey.get(s.markKey);
    assert.ok(m, `site references known mark ${s.markKey}`);
    assert.equal(s.dx, 0);
    assert.equal(s.dy, 1);
    assert.equal(s.y, m.y + m.h / 2, 'site sits on the lower edge of the mark');
    assert.ok(s.x >= m.x - m.w * 0.5 && s.x <= m.x + m.w * 0.5, 'site x lies along the mark lower edge');
    assert.equal(s.color, m.color);
  }

  // Different seed or step changes the deterministic output
  const c = emitDripSites({ marks, layoutParams: lp, wetness: 0.85, seed: 78, step: 5 });
  assert.notDeepEqual(a, c, 'different seed produces different sites');
});

ok('optional per-Look dripAngle rotates the emission edge and direction (cardinal + diagonal, L3)', () => {
  const marks = sampleMarks(4);
  const byKey = new Map(marks.map((m) => [m.key, m]));
  // Cardinal: 0 deg (+x)
  const rightSites = emitDripSites({
    marks,
    layoutParams: Object.freeze({ dripArmed: true, dripAngle: 0 }),
    wetness: 1.0,
    seed: 9,
    step: 1,
  });
  assert.ok(rightSites.length > 0);
  for (const s of rightSites) {
    const m = byKey.get(s.markKey);
    assert.equal(s.dx, 1);
    assert.equal(s.dy, 0);
    assert.equal(s.x, m.x + m.w / 2, '0 deg emits from the +x edge');
    assert.ok(s.y >= m.y - m.h / 2 && s.y <= m.y + m.h / 2, '0 deg site y lies on the +x edge');
  }
  // Diagonal: 45 deg (+x, +y) — every site must sit strictly ON the +x or +y bounding-box edge, never in empty air
  const diagSites = emitDripSites({
    marks,
    layoutParams: Object.freeze({ dripArmed: true, dripAngle: 45 }),
    wetness: 1.0,
    seed: 9,
    step: 1,
  });
  assert.ok(diagSites.length > 0);
  for (const s of diagSites) {
    const m = byKey.get(s.markKey);
    const onBottom = Math.abs(s.y - (m.y + m.h / 2)) < 1e-9 && s.x >= m.x - m.w / 2 && s.x <= m.x + m.w / 2;
    const onRight = Math.abs(s.x - (m.x + m.w / 2)) < 1e-9 && s.y >= m.y - m.h / 2 && s.y <= m.y + m.h / 2;
    assert.ok(onBottom || onRight, `45 deg site (${s.x}, ${s.y}) must sit on bottom or right edge of mark`);
  }
});

ok('wetness scales rate inside an armed Look; below floor emits zero', () => {
  const marks = sampleMarks(8);
  const lp = Object.freeze({ dripArmed: true });
  assert.deepEqual(emitDripSites({ marks, layoutParams: lp, wetness: 0, seed: 3, step: 0 }), []);
  const low = emitDripSites({ marks, layoutParams: lp, wetness: 0.15, seed: 3, step: 0 });
  const high = emitDripSites({ marks, layoutParams: lp, wetness: 1.0, seed: 3, step: 0 });
  assert.ok(high.length > low.length, `higher wetness (${high.length}) emits more sites than low (${low.length})`);
});

ok('hard caps hold per mark and per frame', () => {
  const many = sampleMarks(100);
  const lp = Object.freeze({ dripArmed: true, dripRate: 1.0 });
  const full = emitDripSites({ marks: many, layoutParams: lp, wetness: 1.0, seed: 11, step: 2 });
  assert.equal(full.length, DRIP_MAX_SITES_PER_FRAME, 'total sites capped at DRIP_MAX_SITES_PER_FRAME');
  const counts = new Map();
  for (const s of full) counts.set(s.markKey, (counts.get(s.markKey) || 0) + 1);
  for (const [k, c] of counts) {
    assert.ok(c <= DRIP_MAX_SITES_PER_MARK, `${k} count ${c} <= DRIP_MAX_SITES_PER_MARK`);
  }
  const tight = emitDripSites({ marks: many, layoutParams: lp, wetness: 1.0, seed: 11, step: 2, maxSites: 12 });
  assert.equal(tight.length, 12, 'explicit lower maxSites cap holds');
  const over = emitDripSites({ marks: many, layoutParams: lp, wetness: 1.0, seed: 11, step: 2, maxSites: 9999 });
  assert.equal(over.length, DRIP_MAX_SITES_PER_FRAME, 'maxSites cannot exceed hard ceiling');
});

ok('marks are untouched and DR1 does not wire ACCUM or itemDistort melt', () => {
  // sampleMarks() deep-freezes marks and every item — emitting proves zero mutation.
  const marks = sampleMarks(5);
  const before = JSON.stringify(marks);
  emitDripSites({ marks, layoutParams: { dripArmed: true }, wetness: 1.0, seed: 5, step: 1 });
  assert.equal(JSON.stringify(marks), before, 'marks unchanged');

  const src = readFileSync(new URL('./dripEmitter.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.random'), 'no Math.random in deterministic emitter');
  assert.ok(!src.includes('Date.now'), 'no Date.now in deterministic emitter');
  assert.ok(!/from\s+['"][^'"]*(accum|itemDistort|liveLoop)/.test(src), 'DR1 foundation pulls in no live ACCUM/melt');
});

console.log(`dripEmitter.selfcheck: ${n} checks passed`);
