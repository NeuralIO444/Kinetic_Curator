// beatPulse.selfcheck.mjs — pins the smooth 12-Principles Easy-Ease 4-beat bar CHOREO beat mover (law 15).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POSE_IDENTITY, getMotionSource } from '../motionCore/index.js';
import { BEAT_GARDEN_LAW, FLOCK_GARDEN_LAW } from '../garden.js';
import { STRETCH_TOLERANCE } from '../constructStage.js';
import { gardenSpeeds } from '../gardenTrails.mjs';
import { CHOREO_LIMIT, applyChoreo } from './index.mjs';
import './stage.mjs';
import {
  BEAT_LIFT_REF,
  CHOREO_BEAT_SOURCE_ID,
  beatCurve,
  beatPoseForMark,
  markBeatTraits,
} from './beatPulse.mjs';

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
  assert.equal(beatPoseForMark(0, 4.25, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(-1, 4.25, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(1.0, 0, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(1.0, Infinity, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(beatPoseForMark(Infinity, 4.25, { key: 'm-1', weight: 0.2, unitPx: H, seed: 7 }), POSE_IDENTITY);
  assert.equal(
    getMotionSource(CHOREO_BEAT_SOURCE_ID).evaluate({}, 0, { energy: 1, key: 'm-1', unitPx: H, seed: 7 }),
    POSE_IDENTITY,
    'Motion Core source anchor law at t=0 even with energy=1',
  );
  const legacy = applyChoreo(marks, {
    W,
    H,
    t: 8.25,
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

ok('12-Principles native 4-beat bar curve (via feel.mjs): Easy Ease attack, 9% overshoot, -30% anticipation', () => {
  assert.equal(beatCurve(0), 0, 'rest at t=0');
  assert.ok(beatCurve(4.25) > 0.99, 'crests at +1.0 after smooth 0.25-beat Easy-Ease attack');
  assert.ok(beatCurve(5.625) < -0.08, 'swings past rest into ~9% slow follow-through overshoot');
  assert.ok(beatCurve(7.95) < -0.25, 'coils negative in smooth 0.5-beat anticipation before next bar');
});

ok('zero-pop / zero-jitter continuity: smooth per-frame deltas across 2 full bars (400 frames at 60fps)', () => {
  let key = 'm-0';
  for (let i = 0; i < 50; i += 1) {
    if (!markBeatTraits(`m-${i}`, 7).anchor) {
      key = `m-${i}`;
      break;
    }
  }
  const dtBeats = 2 / 60; // 120 BPM @ 60 fps = 1/30 beat per frame
  let prev = POSE_IDENTITY;
  let maxDpx = 0;
  let maxDrot = 0;
  let maxDs = 0;
  for (let f = 1; f <= 400; f += 1) {
    const p = beatPoseForMark(1.0, f * dtBeats, { key, weight: 0.2, unitPx: H, seed: 7 });
    maxDpx = Math.max(maxDpx, Math.hypot(p.dx - prev.dx, p.dy - prev.dy));
    maxDrot = Math.max(maxDrot, Math.abs(p.dRot - prev.dRot));
    maxDs = Math.max(maxDs, Math.abs(p.sx - prev.sx), Math.abs(p.sy - prev.sy));
    prev = p;
  }
  assert.ok(maxDpx < 1.2, `no position pop/jitter (max ${maxDpx.toFixed(3)} px/frame)`);
  assert.ok(maxDrot < 0.6, `no rotation pop/jitter (max ${maxDrot.toFixed(3)} deg/frame)`);
  assert.ok(maxDs < 0.015, `no scale pop/jitter (max ${maxDs.toFixed(4)} /frame)`);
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
      assert.equal(beatPoseForMark(1, 8.25, { key: `mark-${i}`, weight: 0.1, unitPx: H, seed: 42 }), POSE_IDENTITY);
    } else {
      scales.add(a.scaleAmp.toFixed(4));
    }
  }
  assert.ok(anchors >= 30 && anchors <= 75, `anchor share near 25% (got ${anchors}/200)`);
  assert.ok(scales.size > 50, 'active marks carry organic scale variety');
});

ok('squash & stretch, overlapping tilt, and arced nudge stay bounded inside CHOREO_LIMIT and STRETCH_TOLERANCE', () => {
  let active = 0;
  let sawSquash = false;
  for (let i = 0; i < 40; i += 1) {
    const traits = markBeatTraits(`m-${i}`, 9);
    const peakT = 8.25 + traits.microLag + 0.18;
    const p = beatPoseForMark(2.0, peakT, { key: `m-${i}`, weight: 0.15, unitPx: H, seed: 9 });
    if (p === POSE_IDENTITY) continue;
    active += 1;
    if (Math.abs(p.sx - p.sy) > 1e-4) sawSquash = true;
    assert.ok(Math.abs(p.sy / p.sx - 1) < STRETCH_TOLERANCE, 'squash & stretch stays inside construct STRETCH_TOLERANCE');
    assert.ok(Math.hypot(p.dx, p.dy) / H < CHOREO_LIMIT.shift[0], 'nudge stays inside CHOREO_LIMIT at energy=2');
    assert.ok(Math.abs(p.dRot) < CHOREO_LIMIT.turn[0], 'tilt stays inside CHOREO_LIMIT at energy=2');
    assert.ok(Math.max(Math.abs(p.sx - 1), Math.abs(p.sy - 1)) < CHOREO_LIMIT.size[0], 'scale inside CHOREO_LIMIT');
  }
  assert.ok(active >= 20, 'majority of marks respond actively');
  assert.ok(sawSquash, 'active marks exhibit volume-preserving anisotropic squash & stretch');
});

ok('weight law & Canon style feel: lighter marks respond stronger/faster; loose styles swing more than tight styles', () => {
  let key = 'm-0';
  for (let i = 0; i < 50; i += 1) {
    if (!markBeatTraits(`m-${i}`, 7).anchor) {
      key = `m-${i}`;
      break;
    }
  }
  const traits = markBeatTraits(key, 7);
  const tLightPeak = 8.25 + traits.microLag + 0.3;
  const light = beatPoseForMark(1.0, tLightPeak, { key, weight: 0.0, unitPx: H, seed: 7 });
  const heavy = beatPoseForMark(1.0, tLightPeak, { key, weight: 1.0, unitPx: H, seed: 7 });
  assert.ok(Math.hypot(light.dx, light.dy) > Math.hypot(heavy.dx, heavy.dy), 'light mark answers stronger/earlier');
  const swiss = beatPoseForMark(1.0, tLightPeak, { key, weight: 0.2, unitPx: H, seed: 7, style: 'swiss' });
  const organic = beatPoseForMark(1.0, tLightPeak, { key, weight: 0.2, unitPx: H, seed: 7, style: 'organic' });
  assert.ok(Math.abs(organic.dRot) > Math.abs(swiss.dRot), 'organic style swings more than swiss via feel.mjs');
});

ok('CHOREO integration: single-scaled levels.beat, sets scaleY on squash, and does not saturate gardenSpeeds', () => {
  const full = applyChoreo(marks, {
    W,
    H,
    t: 8.45,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 1 }, beatLift: BEAT_LIFT_REF },
  });
  const half = applyChoreo(marks, {
    W,
    H,
    t: 8.45,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 0.5 }, beatLift: BEAT_LIFT_REF },
  });
  const muted = applyChoreo(marks, {
    W,
    H,
    t: 8.45,
    seed: 7,
    gardenLaw: BEAT_GARDEN_LAW,
    choreo: { levels: { breeze: 0, beat: 0 }, beatLift: BEAT_LIFT_REF },
  });
  assert.equal(muted, marks, 'levels.beat = 0 silences the beat mover completely');
  const idx = full.findIndex((m, i) => m !== marks[i] && Math.abs(m.x - marks[i].x) > 1e-4);
  assert.ok(idx >= 0, 'at least one active mark moved');
  const dFull = full[idx].x - marks[idx].x;
  const dHalf = half[idx].x - marks[idx].x;
  assert.ok(Math.abs(dHalf / dFull - 0.5) < 1e-6, 'levels.beat = 0.5 scales linearly (no double-scaling)');
  assert.ok(Number.isFinite(full[idx].scaleY), 'moveMark writes scaleY when squash & stretch is anisotropic');

  const speeds = gardenSpeeds(marks, full, {
    W,
    H,
    t: 8.45,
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
