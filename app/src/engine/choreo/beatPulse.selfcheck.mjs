// beatPulse.selfcheck.mjs — pins the multi-channel organic per-mark CHOREO beat mover (law 15).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POSE_IDENTITY, getMotionSource } from '../motionCore/index.js';
import { BEAT_GARDEN_LAW, FLOCK_GARDEN_LAW } from '../garden.js';
import { gardenSpeeds } from '../gardenTrails.mjs';
import { CHOREO_LIMIT, applyChoreo } from './index.mjs';
import './stage.mjs';
import { BEAT_LIFT_REF, CHOREO_BEAT_SOURCE_ID, beatPoseForMark, markBeatTraits } from './beatPulse.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  [ok] ${name}`);
};

const W = 1000;
const H = 700;
const marks = Array.from({ length: 40 }, (_, i) => ({
  key: `m-${i}`,
  index: i,
  assetId: `a-${i % 5}`,
  x: 100 + ((i * 97) % 800),
  y: 80 + ((i * 61) % 540),
  scale: i % 2 === 0 ? 0.5 : 1.8,
  rotation: 0,
  alpha: 1,
}));

ok('anchor law & rest: t<=0, Infinity, zero/negative beatLift, and pre-law-15 takes return strict identity', () => {
  assert.equal(beatPoseForMark(0, 1.0, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(-1, 1.0, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(1.0, 0, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(1.0, Infinity, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(Infinity, 1.0, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(
    getMotionSource(CHOREO_BEAT_SOURCE_ID).evaluate({}, 0, { energy: 1, key: 'm-1', unitPx: H, seed: 7 }),
    POSE_IDENTITY,
    'Motion Core source anchor law at t=0 even with energy=1',
  );
  // Pre-law-15 takes (law 14) must not run beatPulse at all (exact legacy replay)
  const legacy = applyChoreo(marks, {
    W,
    H,
    t: 4,
    seed: 7,
    gardenLaw: FLOCK_GARDEN_LAW,
    choreo: { levels: { breeze: 0 }, beatLift: BEAT_LIFT_REF },
  });
  assert.equal(legacy, marks, 'law 14 take is untouched by law 15 beatPulse');
  const infT = applyChoreo(marks, {
    W,
    H,
    t: Infinity,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0 }, beatLift: BEAT_LIFT_REF },
  });
  assert.equal(infT, marks, 't = Infinity stays at rest');
});

ok('deterministic per-mark traits with ~25% anchors and varied non-anchor responses', () => {
  let anchors = 0;
  const scales = new Set();
  for (let i = 0; i < 200; i += 1) {
    const a = markBeatTraits(`mark-${i}`, 42);
    const b = markBeatTraits(`mark-${i}`, 42);
    assert.deepEqual(a, b, 'same key + seed yields identical traits');
    if (a.anchor) {
      anchors += 1;
      assert.equal(beatPoseForMark(1, 1.0, { key: `mark-${i}`, weight: 0.1, unitPx: H, seed: 42 }), POSE_IDENTITY);
    } else {
      scales.add(a.scaleAmp.toFixed(4));
    }
  }
  assert.ok(anchors >= 30 && anchors <= 75, `anchor share near 25% (got ${anchors}/200)`);
  assert.ok(scales.size > 50, 'active marks carry organic scale variety');
});

ok('multi-channel: active marks get scale, tilt, and micro-nudge bounded inside CHOREO_LIMIT', () => {
  let active = 0;
  for (let i = 0; i < 40; i += 1) {
    const p = beatPoseForMark(2.0, 2.0, { key: `m-${i}`, weight: 0.15, unitPx: H, seed: 9 });
    if (p === POSE_IDENTITY) continue;
    active += 1;
    assert.ok(p.sx > 1 && p.sy === p.sx, 'positive scale swell');
    assert.ok(Math.abs(p.dRot) > 0, 'organic rotation tilt');
    assert.ok(Math.hypot(p.dx, p.dy) > 0, 'micro-displacement nudge');
    assert.ok(Math.hypot(p.dx, p.dy) / H < CHOREO_LIMIT.shift[0], 'nudge stays inside CHOREO_LIMIT at energy=2');
    assert.ok(Math.abs(p.dRot) < CHOREO_LIMIT.turn[0], 'tilt stays inside CHOREO_LIMIT at energy=2');
    assert.ok(p.sx - 1 < CHOREO_LIMIT.size[0], 'scale stays inside CHOREO_LIMIT at energy=2');
  }
  assert.ok(active >= 20, 'majority of marks respond actively');
});

ok('weight law: lighter marks answer stronger right on the beat than heavier marks', () => {
  let key = 'm-0';
  for (let i = 0; i < 50; i += 1) {
    if (!markBeatTraits(`m-${i}`, 7).anchor) {
      key = `m-${i}`;
      break;
    }
  }
  const light = beatPoseForMark(1.0, 4.0, { key, weight: 0.0, unitPx: H, seed: 7 });
  const heavy = beatPoseForMark(1.0, 4.0, { key, weight: 1.0, unitPx: H, seed: 7 });
  assert.ok(light.sx > heavy.sx, 'light mark pops stronger on the beat than heavy mark');
  assert.ok(Math.abs(light.dRot) > Math.abs(heavy.dRot), 'light mark tilts more than heavy mark');
});

ok('CHOREO integration: single-scaled levels.beat, yields to a move (2/3), and does not saturate gardenSpeeds', () => {
  const full = applyChoreo(marks, {
    W,
    H,
    t: 8.0,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 1 }, beatLift: BEAT_LIFT_REF },
  });
  const half = applyChoreo(marks, {
    W,
    H,
    t: 8.0,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 0.5 }, beatLift: BEAT_LIFT_REF },
  });
  const muted = applyChoreo(marks, {
    W,
    H,
    t: 8.0,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 0 }, beatLift: BEAT_LIFT_REF },
  });
  assert.equal(muted, marks, 'levels.beat = 0 silences the beat mover completely');
  const idx = full.findIndex((m, i) => m !== marks[i]);
  assert.ok(idx >= 0, 'at least one active mark moved');
  const dFull = full[idx].x - marks[idx].x;
  const dHalf = half[idx].x - marks[idx].x;
  assert.ok(Math.abs(dHalf / dFull - 0.5) < 1e-6, 'levels.beat = 0.5 scales linearly (no double-scaling)');

  // gardenSpeeds strips beatLift so beat pulses do not saturate gardenBloom/gardenTrail
  const speeds = gardenSpeeds(marks, full, {
    W,
    H,
    t: 8.0,
    seed: 7,
    secPerBeat: 0.5,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 1 }, beatLift: BEAT_LIFT_REF },
  });
  assert.ok(
    speeds.every((s) => s.px === 0 && s.scale === 0),
    'gardenSpeeds ignores beatLift (no bloom/trail saturation on beat)',
  );
});

ok('purity: no wall clock, Math.random, store imports, or gl/audioRoutes import cycle in beatPulse.mjs', () => {
  const src = readFileSync(new URL('./beatPulse.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/Date\.now|performance\.now|Math\.random|useStore|audioRoutes/.test(src));
});

console.log(`beatPulse.selfcheck: ${n} checks passed`);
