// clockLawLive.selfcheck.mjs — Beat clock BC2c (#2814, part 3 of 3): clock law v1 goes live. Matt's rulings
// (2026-12-21): v1 goes live at BC2c; only takes replay as recorded (C6); an unstamped project played live runs the
// current law.
//
//   A live       the stage runs v1: the default frame clock ticks law 1 and counts motionBeats.
//   B stamps     a take recorded now names clockLaw 1; a v0 take (recorded before) carries no key and still passes the
//                door; a project written now notes clockLaw 1; an unstamped project loads; a newer law is refused.
//   C playback   a playing take lays its own law over the loop's view (overlayScene → s.clockLaw): a v0 take ticks the
//                loop's frame clock on v0 (the contract's kinemes, phrases and rig as they were), a v1 take on v1;
//                stopping hands the stage back to the live law.
//   D switching  the law can change per tick with no restart and no jump: both integrators always run, a v0 tick is the
//                pure v0 clock's record byte for byte, and v1 picks up with motionBeats exactly where it would have been.
//   E steady     at the default tempo (120 BPM, 1×) from the loop's start, v1's kineme clock is v0's, so the default
//                stage, its captures and goldens do not move; a tempo or rate change is where v1 differs (and that is
//                the fix).
//   F wiring     the loop ticks `law: s.clockLaw`; playback overlays it; the recorder's default is the live law.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameClock, LIVE_CLOCK_LAW, MOTION_SEC_PER_BEAT } from './frameClock.mjs';
import { checkPerformance, createPerformanceRecorder } from './performanceFile.mjs';
import { startPlayback, stopPlayback, overlayScene, isPlaybackActive } from './playback.mjs';
import { parseProject, serializeProject } from '../state/projectDocument.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const take = (opts) => {
  const r = createPerformanceRecorder(opts);
  for (let i = 0; i < 3; i++) {
    r.onInput({ seed: 1, loopTimeMs: i * 16 });
    r.onOutput({ i });
  }
  return r.finish();
};

ok('A live: the stage runs clock law v4', () => {
  assert.equal(LIVE_CLOCK_LAW, 4);
  const r = createFrameClock().tick({ loopTimeMs: 500, bpm: 120, kinemeRate: 1 });
  assert.equal(r.law, 4);
  assert.equal(typeof r.motionBeats, 'number');
});

ok('B stamps: takes and projects name v2; v1 / v0 takes and unstamped projects still load; newer laws refused', () => {
  const now = take();
  assert.equal(now.clockLaw, 4, 'a take recorded now names its clocks');
  assert.doesNotThrow(() => checkPerformance(take({ clockLaw: 1 })), 'a v1 take still loads');
  assert.doesNotThrow(() => checkPerformance(now));
  const old = take({ clockLaw: 0 });
  assert.ok(!('clockLaw' in old), 'a v0 take carries no key');
  assert.doesNotThrow(() => checkPerformance(old));
  assert.throws(() => checkPerformance({ ...now, clockLaw: 5 }), /not a stampable clock law/);
  const proj = JSON.parse(JSON.stringify(serializeProject({ seed: 1, layoutParams: {}, paletteId: 'bone' })));
  assert.equal(proj.clockLaw, 4, 'a project notes the clocks it was written under');
  assert.equal(parseProject(proj).ok, true);
  const { clockLaw: _c, ...unstamped } = proj;
  assert.equal(parseProject(unstamped).ok, true, 'an unstamped project loads (live play runs the current law)');
  const refused = parseProject({ ...proj, clockLaw: 5 });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /not a stampable clock law/);
});

ok('C playback: a take plays on its own clocks; stop hands back the live law', () => {
  const base = { layers: [], seed: 1 };
  assert.equal(overlayScene(base).clockLaw, undefined, 'not playing: the view is untouched (the live law)');
  assert.equal(startPlayback(take({ clockLaw: 0 })), true);
  assert.ok(isPlaybackActive());
  assert.equal(overlayScene(base).clockLaw, 0, 'a v0 take: the loop ticks v0');
  stopPlayback();
  startPlayback(take({ clockLaw: 1 }));
  assert.equal(overlayScene(base).clockLaw, 1, 'a v1 take: v1');
  stopPlayback();
  startPlayback(take());
  assert.equal(overlayScene(base).clockLaw, 4, 'a take recorded now: the live law');
  stopPlayback();
  assert.equal(overlayScene(base).clockLaw, undefined);
});

ok('D switching: per-tick law, no restart, no jump; a v0 tick is the pure v0 clock', () => {
  const mixed = createFrameClock();
  const pure0 = createFrameClock({ law: 0 });
  const pure1 = createFrameClock({ law: 1 });
  let t = 0;
  for (let i = 0; i < 900; i++) {
    t += 16 + ((i * 7919) % 5) - 2;
    const f = { loopTimeMs: t, bpm: i < 300 ? 120 : 131, kinemeRate: i < 450 ? 1 : 2 };
    const law = i >= 200 && i < 600 ? 0 : 1; // a v0 take plays in the middle of a v1 session
    const m = mixed.tick({ ...f, law });
    const a = pure0.tick(f);
    const b = pure1.tick(f);
    assert.deepEqual(m, law === 0 ? a : b, `frame ${i}: the law-${law} record`);
  }
});

ok(
  'E steady: at 120 BPM and 1× from the loop start, v1 kineme time is v0 kineme time (the default stage holds)',
  () => {
    const v0 = createFrameClock({ law: 0 });
    const v1 = createFrameClock({ law: 1 });
    let t = 0;
    let worst = 0;
    for (let i = 0; i < 3600; i++) {
      t += 16 + ((i * 7919) % 5) - 2;
      const f = { loopTimeMs: t, bpm: 120, kinemeRate: 1 };
      const a = v0.tick(f);
      const b = v1.tick(f);
      worst = Math.max(worst, Math.abs(a.kinemeTime - b.kinemeTime));
      assert.ok(Math.abs(b.kinemeTime - b.motionBeats * MOTION_SEC_PER_BEAT) < 1e-12);
    }
    assert.ok(worst < 1e-9, `v0 and v1 kineme time agree at the default tempo (worst ${worst})`);
    // …and a tempo change is exactly where they part (the fix): v1 bends with the beat, v0 does not.
    const a = createFrameClock({ law: 0 });
    const b = createFrameClock({ law: 1 });
    let ra;
    let rb;
    t = 0;
    for (let i = 0; i < 600; i++) {
      t += 16;
      const f = { loopTimeMs: t, bpm: i < 100 ? 120 : 90, kinemeRate: 1 };
      ra = a.tick(f);
      rb = b.tick(f);
    }
    assert.ok(rb.kinemeTime < ra.kinemeTime - 1, 'at 90 BPM the v1 movers count slower than wall seconds');
  },
);

ok('F wiring: the loop ticks the view\u2019s law; playback overlays it; the recorder defaults to the live law', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('law: s.clockLaw,'), 'the loop hands the view\u2019s clock law to the frame clock');
  const pb = readFileSync(new URL('./playback.mjs', import.meta.url), 'utf8');
  assert.ok(pb.includes('out.clockLaw = active.clockLaw;'));
  assert.ok(pb.includes('const clockLaw = checkClockLawStamp(p.clockLaw);'));
  const pf = readFileSync(new URL('./performanceFile.mjs', import.meta.url), 'utf8');
  assert.ok(pf.includes('clockLaw = LIVE_CLOCK_LAW,'));
});

console.log(`clockLawLive.selfcheck: ok (${n} checks)`);
