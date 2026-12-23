// clockLawShared.selfcheck.mjs — Beat clock BC2b (#2814): under clock law v1 (dark until BC2c) every mover counts one
// clock. The issue's acceptance: a mixed scene (construct gait, rig creature, GPU kineme, phrase) through a tempo change
// and a rate step holds one shared phase; v0 is unchanged.
//
//   A one clock   per frame, the kineme clock (the contract's kinemeTime: GPU kinemes, region / cell kinemes, the
//                 assembled rig, the beast crank and roam, figure spin), the CPU drivers' motionSec and the gaits' beat
//                 are one count — kinemeTime = motionSec = gaitBeat × ½ — through tempo changes and rate steps.
//   B v0 split    the audit's divergence is what v0 still does (and keeps doing, for old takes): under a rate change the
//                 v0 kineme clock and the gait beat part ways. v1 is the fix, not a re-labelling.
//   C phrases     the phrases' view (phraseViewOf) counts motionBeats at the fixed MOTION_BPM: a phrase kineme whose
//                 period is whole beats cycles in lockstep with the GPU kineme of the same period, never re-anchored by
//                 a tap; under v0 the view is the record's own musical view, exactly as before.
//   D no jump     the GPU phase and the phrase cycle advance smoothly across every tempo change and rate step (at most a
//                 4× frame's worth), so nothing the stage draws snaps.
//   E wiring      the loop hands the phrases phraseViewOf(record); the contract's rig / beast / figure-spin time and the
//                 GPU table time are the doc's kinemeTime, which the loop takes from the record.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameClock, motionSecOf, gaitBeatOf, phraseViewOf, musicalOf, MOTION_BPM } from './frameClock.mjs';
import { createPhraseClock, beatsPerCycle } from '../data/kinemePhrases.js';
import { KINEMES } from '../data/kinemes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const fract = (x) => x - Math.floor(x);
const cdist = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b)); // circular distance on [0, 1)

// Tempo changes (taps) and rate steps; no restart, so a phrase's cycle is never re-anchored by time going back.
const FRAMES = (() => {
  const out = [];
  let t = 0;
  for (let i = 0; i < 1500; i++) {
    t += 16 + ((i * 7919) % 5) - 2;
    const bpm = i < 300 ? 120 : i < 600 ? 122 : i < 900 ? 97 : i < 1200 ? 140 : 64;
    const kinemeRate = i < 200 ? 1 : i < 500 ? 2 : i < 800 ? 0.5 : i < 1100 ? 4 : 2 / 3;
    out.push({ loopTimeMs: t, bpm, kinemeRate });
  }
  return out;
})();
const run = (law) => {
  const c = createFrameClock({ law });
  return FRAMES.map((f) => c.tick(f));
};
const SPIN = KINEMES.find((k) => k.id === 'spin');

ok('A one clock: kineme time, driver time and the gait beat are one count under v1', () => {
  const v1 = run(1);
  let steps = 0;
  for (let i = 0; i < v1.length; i++) {
    const r = v1[i];
    assert.ok(Math.abs(r.kinemeTime - motionSecOf(r)) < 1e-12, `frame ${i}: GPU / rig / beast time = CPU driver time`);
    assert.ok(Math.abs(r.kinemeTime - gaitBeatOf(r) * 0.5) < 1e-12, `frame ${i}: = the gait beat in kineme seconds`);
    if (i && r.rateStep !== v1[i - 1].rateStep) steps++;
  }
  assert.ok(steps >= 4, `rate steps exercised (${steps})`);
});

ok('B v0 split: the audit\u2019s divergence is what v0 still does under a rate change', () => {
  const v0 = run(0);
  const end = v0[v0.length - 1];
  const gaitSec = gaitBeatOf(end) * 0.5; // BC0's integrated beat, tempo-scaled, rate-blind
  assert.ok(Math.abs(end.kinemeTime - gaitSec) > 1, 'v0 kineme clock and gait beat have parted ways');
  for (const r of v0) assert.equal(motionSecOf(r), null, 'v0 drivers keep driverSec');
});

ok('C phrases: lockstep with the GPU kineme of the same period, never re-anchored; v0 view unchanged', () => {
  assert.equal(MOTION_BPM, 120);
  const bpc = beatsPerCycle(SPIN.period, MOTION_BPM);
  assert.equal(bpc, SPIN.period * 2, 'spin is whole beats at 120: phrase and GPU periods agree');
  const v1 = run(1);
  const clock = createPhraseClock();
  for (let i = 0; i < v1.length; i++) {
    const r = v1[i];
    const view = phraseViewOf(r);
    assert.equal(view.bpm, MOTION_BPM, 'a tap never changes the phrases\u2019 tempo');
    assert.equal(view.pos, r.motionBeats);
    const ph = clock.at(view);
    const gpu = fract(r.kinemeTime / SPIN.period);
    assert.ok(cdist(ph.cyc.spin, gpu) < 1e-9, `frame ${i}: phrase cycle ${ph.cyc.spin} vs GPU ${gpu}`);
  }
  const snap = clock.snapshotState();
  assert.deepEqual(snap.anchors.spin, [0, 0, bpc], 'anchored once at musical zero, never re-anchored');
  for (const r of run(0))
    assert.deepEqual(phraseViewOf(r), { ...musicalOf(r), law: 0 }, 'v0: the record\u2019s own musical view');
});

ok('D no jump: the GPU phase and the phrase cycle move smoothly across every tap and step', () => {
  const v1 = run(1);
  const clock = createPhraseClock();
  let prevPh = null;
  for (let i = 1; i < v1.length; i++) {
    const a = v1[i - 1];
    const b = v1[i];
    const dBeat = b.beatPos - a.beatPos;
    const maxTurn = (dBeat * 4 * 0.5) / SPIN.period + 1e-9; // 4× step, beats → kineme seconds → spin turns
    assert.ok(
      cdist(fract(a.kinemeTime / SPIN.period), fract(b.kinemeTime / SPIN.period)) <= maxTurn,
      `frame ${i}: GPU`,
    );
    const ph = clock.at(phraseViewOf(b)).cyc.spin;
    if (prevPh !== null) assert.ok(cdist(prevPh, ph) <= maxTurn, `frame ${i}: phrase`);
    prevPh = ph;
  }
});

ok('E wiring: the loop and the contract read the record\u2019s clock', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(
    loop.includes('musical: clockRec.loop ? phraseViewOf(clockRec) : phraseClock.at(phraseViewOf(stageRec)),'),
    'phrases read phraseViewOf',
  );
  assert.ok(
    loop.includes('const kinemeNow = clockRec.kinemeTime;'),
    'the contract\u2019s kineme time is the record\u2019s',
  );
  assert.ok(!/musicalOf\(/.test(loop), 'no second musical view in the loop');
  const sc = readFileSync(new URL('./sceneContract.js', import.meta.url), 'utf8');
  assert.ok(sc.includes('t: Number(doc.kinemeTime) || 0,'), 'the rig / beast / roam time is the doc\u2019s kinemeTime');
  assert.ok(sc.includes('spinFigures(expanded, spinTiles, Number(doc.kinemeTime) || 0)'), 'figure spin');
  assert.ok(sc.includes('kinemeTime: Number.isFinite(t) ? t : 0'), 'the GPU kineme table time');
});

console.log(`clockLawShared.selfcheck: ok (${n} checks)`);
