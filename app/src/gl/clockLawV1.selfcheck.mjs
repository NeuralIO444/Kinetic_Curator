// clockLawV1.selfcheck.mjs — Beat clock BC2a (#2814): clock law v1, dark. The frame clock's musical rate steps (C3)
// and motionBeats, and the CPU drivers / rhythm patterns / gaits reading them — with v1 known but not live (Matt,
// 2026-12-21: BC2 lands in three slices; v1 went live at BC2c — E pins the live state).
//
//   A steps      the kinemeRate dial snaps to ¼ ½ ⅔ 1 2 4 (nearest in ratio); nonsense reads 1×.
//   B v0         a v0 clock's record is exactly today's (motionBeats null, rateStep = the dial) and every shared field of
//                a v1 record matches it frame for frame — v1 only adds what the movers count.
//   C integrate  motionBeats never jumps: through tempo changes and rate steps its per-frame advance is the beat advance ×
//                a step; a new step waits for the next bar line (never mid-beat); a restart re-anchors; a NaN frame holds.
//   D readers    motionBeatsOf / motionSecOf are null under v0 (the mover keeps driverSec); gaitBeatOf is beatPos under
//                v0 (BC0) and motionBeats under v1; the CPU drivers and the gaits count one phase under v1.
//   E stamps     v1 is known, not live, not stampable: the recorder cannot stamp it and a take or a project naming it is
//                refused by name.
//   F wiring     the resolver hands motionSec to every CPU driver floor and the gait break-up, and the gait beat to the
//                gait stage; v0 / no record falls back to driverSec.
import assert from 'node:assert/strict';
import { KINEME_PHASE_LAW } from '../engine/clockLaw.mjs';
import { readFileSync } from 'node:fs';
import {
  createFrameClock,
  RATE_STEPS,
  snapRateStep,
  motionBeatsOf,
  motionSecOf,
  gaitBeatOf,
  CLOCK_LAW_VERSION,
  CLOCK_LAW_VERSIONS,
  LIVE_CLOCK_LAW,
  MOTION_SEC_PER_BEAT,
  isClockLawVersion,
  isStampableClockLaw,
  clockLawStamp,
  checkClockLawStamp,
} from './frameClock.mjs';
import { BEATS_PER_BAR } from './musicalClock.mjs';
import { checkPerformance, createPerformanceRecorder } from './performanceFile.mjs';
import { parseProject, serializeProject } from '../state/projectDocument.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// ~60 fps with jitter; tempo changes, dial moves (on and off step values), a stop-like ¼×, a restart and a NaN frame.
const FRAMES = (() => {
  const out = [];
  let t = 0;
  for (let i = 0; i < 1200; i++) {
    t += 16 + ((i * 7919) % 5) - 2;
    if (i === 900) t = 200; // the loop clock goes back (REC restarts the scene)
    const bpm = i < 250 ? 120 : i < 500 ? 97.5 : i < 800 ? 140 : 60;
    const kinemeRate = i < 120 ? 1 : i < 300 ? 2.3 : i < 420 ? 0.7 : i < 600 ? 0.26 : i < 1000 ? 4 : 1;
    out.push({ loopTimeMs: i === 700 ? NaN : t, bpm, kinemeRate });
  }
  return out;
})();
const run = (law) => {
  const c = createFrameClock({ law });
  return FRAMES.map((f) => c.tick(f));
};

ok('A steps: the dial snaps to the musical steps, nearest in ratio', () => {
  assert.deepEqual([...RATE_STEPS], [0.25, 0.5, 2 / 3, 1, 2, 4]);
  for (const s of RATE_STEPS) assert.equal(snapRateStep(s), s);
  assert.equal(snapRateStep(2.3), 2);
  assert.equal(snapRateStep(0.7), 2 / 3);
  assert.equal(snapRateStep(0.26), 0.25);
  assert.equal(snapRateStep(3), 4, 'log-nearest: 3 is nearer 4 than 2 in ratio');
  assert.equal(snapRateStep(9), 4);
  assert.equal(snapRateStep(0.01), 0.25);
  for (const bad of [0, -1, NaN, Infinity, '2', null, undefined]) assert.equal(snapRateStep(bad), 1);
});

ok('B v0: the record is today\u2019s; a v1 record differs only in what the movers count', () => {
  const v0 = run(0);
  const v1 = run(1);
  for (let i = 0; i < FRAMES.length; i++) {
    assert.equal(v0[i].law, 0);
    assert.equal(v0[i].motionBeats, null);
    assert.ok(Object.is(v0[i].rateStep, FRAMES[i].kinemeRate), 'v0 rateStep is the dial, unsnapped');
    const { law: _a, rateStep: _b, motionBeats: _c, kinemeTime: _k0, ...shared0 } = v0[i];
    const { law: _d, rateStep: _e, motionBeats: _f, kinemeTime: k1, ...shared1 } = v1[i];
    assert.equal(
      k1,
      v1[i].motionBeats * MOTION_SEC_PER_BEAT,
      'BC2b: the v1 kineme clock is motionBeats in kineme seconds',
    );
    assert.deepEqual(shared1, shared0, `frame ${i}`);
  }
  assert.equal(createFrameClock().tick(FRAMES[0]).law, LIVE_CLOCK_LAW, 'the default clock runs the live law');
});

ok('C integrate: motionBeats never jumps; a step waits for the bar line; restart re-anchors; NaN holds', () => {
  const v1 = run(1);
  let changes = 0;
  for (let i = 1; i < v1.length; i++) {
    const a = v1[i - 1];
    const b = v1[i];
    if (i === 900) {
      assert.ok(b.restarted || b.beatPos < a.beatPos, 'the restart frame');
      const loopBeats = (FRAMES[i].loopTimeMs / 1000) * (b.bpm / 60);
      assert.ok(
        Math.abs(b.motionBeats - loopBeats * b.rateStep) < 1e-9,
        're-anchored at loop zero (BC2c): loop beats × the step',
      );
      continue;
    }
    if (i === 700 || i === 701) continue; // the NaN frame and the one after
    const db = b.beatPos - a.beatPos;
    const dm = b.motionBeats - a.motionBeats;
    assert.ok(db >= 0 && db < 0.2, `frame ${i}: a plain beat advance`);
    if (b.rateStep !== a.rateStep) {
      changes++;
      const line = (a.bar + 1) * BEATS_PER_BAR;
      assert.ok(b.bar !== a.bar && b.beatPos >= line && a.beatPos < line, `frame ${i}: the step changes on a bar line`);
      const want = (line - a.beatPos) * a.rateStep + (b.beatPos - line) * b.rateStep;
      assert.ok(Math.abs(dm - want) < 1e-9, `frame ${i}: split at the line`);
    } else assert.ok(Math.abs(dm - db * b.rateStep) < 1e-9, `frame ${i}: the beat advance × the step`);
    assert.ok(dm >= 0 && dm <= db * 4 + 1e-9, `frame ${i}: never a jump (at most 4× a frame's beats)`);
  }
  assert.ok(changes >= 4, `the rate steps were exercised (${changes})`);
  assert.equal(v1[700].motionBeats, v1[699].motionBeats, 'a NaN frame holds');
  // a step asked for mid-bar is not taken until the next bar
  const c = createFrameClock({ law: 1 });
  let t = 0;
  let r;
  for (let i = 0; i < 40; i++) r = c.tick({ loopTimeMs: (t += 16), bpm: 120, kinemeRate: 1 });
  const bar0 = r.bar;
  r = c.tick({ loopTimeMs: (t += 16), bpm: 120, kinemeRate: 2 });
  assert.equal(r.rateStep, 1, 'still 1× mid-bar');
  while (r.bar === bar0) r = c.tick({ loopTimeMs: (t += 16), bpm: 120, kinemeRate: 2 });
  assert.equal(r.rateStep, 2, 'taken at the bar line');
});

ok('D readers: null under v0 (driverSec stands); one phase for drivers and gaits under v1', () => {
  const v0 = run(0);
  const v1 = run(1);
  for (const r of v0) {
    assert.equal(motionBeatsOf(r), null);
    assert.equal(motionSecOf(r), null);
    assert.equal(gaitBeatOf(r), r.beatPos, 'v0 gaits count the integrated beat (BC0)');
  }
  for (const r of v1) {
    assert.equal(motionBeatsOf(r), r.motionBeats);
    assert.equal(motionSecOf(r), r.motionBeats * MOTION_SEC_PER_BEAT);
    assert.equal(gaitBeatOf(r), r.motionBeats);
    assert.ok(
      Math.abs(motionSecOf(r) / MOTION_SEC_PER_BEAT - gaitBeatOf(r)) < 1e-12,
      'drivers and gaits share a phase',
    );
  }
  for (const none of [null, undefined, {}, { law: 1 }, { law: 1, motionBeats: NaN }]) {
    assert.equal(motionSecOf(none), null);
    assert.equal(gaitBeatOf(none), null);
  }
  assert.equal(MOTION_SEC_PER_BEAT, 0.5, '120 BPM: identical to v0 at 120 BPM and 1×');
});

ok('E stamps: v1 on are stampable up to the live law; nothing newer', () => {
  assert.equal(CLOCK_LAW_VERSION, 5);
  assert.deepEqual([...CLOCK_LAW_VERSIONS], [0, 1, 2, 3, 4, 5]);
  assert.equal(LIVE_CLOCK_LAW, 4, 'v1 live at BC2c (#2814), v2 at BC3 (#2815), v3 at BC4 (#2816), v4 at BC6 (#2818)');
  assert.ok(isClockLawVersion(3) && !isClockLawVersion(CLOCK_LAW_VERSION + 1));
  assert.ok(isStampableClockLaw(1) && !isStampableClockLaw(0));
  assert.deepEqual(clockLawStamp(0), {});
  assert.deepEqual(clockLawStamp(1), { clockLaw: 1 });
  assert.throws(() => clockLawStamp(CLOCK_LAW_VERSION + 1), /not a known clock law/);
  assert.throws(
    () => clockLawStamp(KINEME_PHASE_LAW),
    /not live yet/,
    'v5 is known, not stampable, until the GPU reads it',
  );
  assert.equal(checkClockLawStamp(undefined), 0);
  assert.equal(checkClockLawStamp(1), 1);
  for (const bad of [0, CLOCK_LAW_VERSION + 1, '1', null])
    assert.throws(() => checkClockLawStamp(bad), /not a stampable clock law/);
  assert.throws(() => createFrameClock({ law: CLOCK_LAW_VERSION + 1 }), /not a known clock law/);
  const rec = createPerformanceRecorder({ clockLaw: 0 });
  rec.onInput({ seed: 1 });
  rec.onOutput({});
  const take = rec.finish();
  assert.ok(!('clockLaw' in take));
  assert.throws(() => checkPerformance({ ...take, clockLaw: CLOCK_LAW_VERSION + 1 }), /not a stampable clock law/);
  const proj = serializeProject({});
  assert.equal(parseProject({ ...proj, clockLaw: CLOCK_LAW_VERSION + 1 }).ok, false);
});

ok('F wiring: the resolver hands the v1 counts to the CPU drivers, the gait break-up and the gait stage', () => {
  const src = readFileSync(new URL('./liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('const motionSec = motionSecOf(input.frameClock) ?? driverSec;'), 'v0 / no record: driverSec');
  assert.equal((src.match(/^\s+motionSec, \/\/ BC2a \(#2814\)$/gm) || []).length, 3, 'all three driver floors');
  const calls = (src.match(/(?<!function )livingMotion\(/g) || []).length;
  assert.equal(calls, 3, 'every driver floor call is one of the three that read motionSec');
  assert.ok(src.includes('driverSec: motionSec, // BC2a (#2814)'), 'the gait break-up');
  assert.ok(src.includes('beatPos: gaitBeatOf(input.frameClock),'), 'the gait stage');
  const cg = readFileSync(new URL('../engine/creatureGait.mjs', import.meta.url), 'utf8');
  assert.ok(cg.includes('gaitBeatOf(input.frameClock)'), 'creatures wearing gaits read the same beat');
});

console.log(`clockLawV1.selfcheck: ok (${n} checks)`);
