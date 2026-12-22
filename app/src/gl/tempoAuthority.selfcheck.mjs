// tempoAuthority.selfcheck.mjs — Beat clock BC4 (#2816): tempo authority, clock law 3.
//   A align    a tap bends the beat into phase within one beat: monotonic, between 0.5× and 1.5×, no jump.
//   B outright a hand's BPM stands at once; the movers (motionBeats) take the same correction.
//   C glide    the QUEEN's tempo never moves more than ±3% within any bar, at any frame rate, and arrives.
//   D door     applyAction refuses a persona; the QUEEN's nudge is capped; the artist is never capped.
//   E laws     laws 0–2 are byte for byte what they were, taps and glides or not; law 3 with no tempo input is law 2.
//   F stamps   law 3 is stampable, and a take of today carries the live law.
//   G taps     the anchor averages the run; the store turns a tap's age into a loop time.
//   H replay   the same inputs give the same records; an old tap does not replay after a restart.
//   I wiring   the loop feeds the clock; its BPM (not the store's target) reaches the cast, the floors and the metro.
//   K resume   after a take stops, and after a pause.
//   J takes    a law-3 take's bars come from its own clock; its playback ticks at its own tempo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameClock } from './frameClock.mjs';
import { createTempoClock, queenNudge, beatBpmOrder, phaseError, NUDGE_CAP_PER_BAR } from './tempoAuthority.mjs';
import { tapAnchorMs, tapBpm, nextBeatDelayMs } from './beatClock.mjs';
import {
  CLOCK_LAW_VERSION,
  LIVE_CLOCK_LAW,
  TEMPO_LAW,
  clockLawStamp,
  checkClockLawStamp,
} from '../engine/clockLaw.mjs';
import { createPerformanceRecorder } from './performanceFile.mjs';
import { startPlayback, stopPlayback, overlayScene } from './playback.mjs';
import { takeBars, rebuildBars, loopTimesOf } from '../curator/clockRecord.js';
import { applyAction } from '../state/applyAction.js';
import { useStore } from '../state/store.js';
import { loopClock } from './loopClock.js';
import { Events, emit } from '../composition/eventBus.js';
import { wireEventBus } from '../composition/wireEventBus.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const jitter = (i) => 16 + ((i * 7919) % 5) - 2;
const hand = (tap = null) => ({ by: 'hand', tap });

ok('A align: a tap brings the beat into phase within one beat, with no discontinuity', () => {
  for (const offset of [0.1, 0.3, 0.49, -0.25, -0.49]) {
    for (const bpm of [70, 120, 187]) {
      const c = createTempoClock();
      let t = 0;
      let r = c.advance(t, 120, hand());
      for (let i = 0; i < 200; i++) r = c.advance((t += jitter(i)), 120, hand());
      const period = 60000 / bpm;
      // a grid whose beat is `offset` beats ahead of the clock's at this moment
      const tap = { n: 1, atMs: t - (((r.pos + offset) % 1) + 1) * period };
      const t0 = t;
      let prev = r;
      for (let i = 0; t < t0 + period + 40; i++) {
        const dt = jitter(i);
        r = c.advance((t += dt), bpm, hand(tap));
        const nominal = (dt * bpm) / 60000;
        const step = r.pos - prev.pos;
        assert.ok(step >= nominal * 0.5 - 1e-9 && step <= nominal * 1.5 + 1e-9, `no jump (${step / nominal}×)`);
        prev = r;
      }
      assert.ok(Math.abs(phaseError(r.pos, t, tap.atMs, bpm)) < 1e-6, `aligned (offset ${offset}, ${bpm} BPM)`);
      const before = r.pos;
      r = c.advance((t += 1000), bpm, hand(tap));
      assert.ok(Math.abs(r.pos - before - bpm / 60) < 1e-6, 'the same tap bends the clock once');
    }
  }
});

ok('B outright: the hand’s tempo stands on the next frame, and the movers bend with the beat', () => {
  const fc = createFrameClock({ law: 3 });
  let t = 0;
  let r = fc.tick({ loopTimeMs: t, bpm: 120, kinemeRate: 1, tempo: hand() });
  for (let i = 0; i < 100; i++) r = fc.tick({ loopTimeMs: (t += 16), bpm: 120, kinemeRate: 1, tempo: hand() });
  const tap = { n: 1, atMs: t - 100 };
  const start = r;
  r = fc.tick({ loopTimeMs: (t += 16), bpm: 160, kinemeRate: 1, tempo: hand(tap) });
  assert.equal(r.bpm, 160);
  assert.deepEqual(r.tempo, { bpm: 160, by: 'hand', tap }, 'the record carries its tempo input');
  for (let i = 0; i < 100; i++) r = fc.tick({ loopTimeMs: (t += 16), bpm: 160, kinemeRate: 1, tempo: hand(tap) });
  assert.ok(Math.abs(r.motionBeats - start.motionBeats - (r.beatPos - start.beatPos)) < 1e-9);
});

ok('C glide: the QUEEN never exceeds 3% in any bar, at any frame rate, and arrives', () => {
  for (const [from, to, frame] of [
    [120, 160, 16],
    [160, 90, 16],
    [100, 130, 50],
    [60, 63, 8],
  ]) {
    const c = createTempoClock();
    let t = 0;
    c.advance(t, from, hand());
    const seen = [];
    for (let i = 0; i < 40000; i++) {
      const r = c.advance((t += frame), to, { by: 'queen', tap: null });
      seen.push(r);
      if (r.bpm === to) break;
    }
    assert.equal(seen.at(-1).bpm, to, `arrives (${from} → ${to})`);
    for (let i = 0, j = 0; i < seen.length; i++) {
      while (seen[i].pos - seen[j].pos > 4) j++;
      const ratio = seen[i].bpm / seen[j].bpm;
      assert.ok(ratio <= 1 + NUDGE_CAP_PER_BAR + 1e-9 && ratio >= 1 - NUDGE_CAP_PER_BAR - 1e-9, `${ratio} in a bar`);
    }
    assert.ok(seen[0].bpm !== to && Math.abs(seen[0].bpm - from) < from * 0.002, 'continuous from the first frame');
  }
});

ok('D door: personas refused, the QUEEN capped, the artist free', () => {
  assert.equal(queenNudge(60, 63), 60 * 1.03, 'the old 3 BPM step is 5% at 60: capped');
  assert.equal(queenNudge(200, 100), 200 * 0.97);
  for (const cause of ['davis', 'director', 'lois', 'queen', 'hybrid', 'document', ''])
    assert.equal(beatBpmOrder({ bpm: 150, cause }, 120), null, `${cause || 'empty'} is refused`);
  for (const cause of [null, undefined, 'performer', 'midi'])
    assert.deepEqual(beatBpmOrder({ bpm: 200, cause }, 120), { bpm: 200, by: 'hand' });
  assert.equal(beatBpmOrder({ bpm: NaN, cause: 'lean' }, 120), null);
  const S = () => useStore.getState();
  S().setBeatBpm(120);
  assert.equal(applyAction({ type: 'SET_BEAT_BPM', bpm: 180, cause: 'davis' }), false);
  assert.equal(S().beatBpm, 120, 'the store never heard the persona');
  applyAction({ type: 'SET_BEAT_BPM', bpm: 180, cause: 'lean' });
  assert.equal(S().beatBpm, 120 * 1.03);
  assert.equal(S().beatBpmBy, 'queen');
  applyAction({ type: 'SET_BEAT_BPM', bpm: 90 });
  assert.deepEqual([S().beatBpm, S().beatBpmBy], [90, 'hand']);
  // end to end: the cause travels from the bus to the door
  wireEventBus((a) => applyAction(a));
  emit(Events.BEAT_BPM, { bpm: 150 }, { cause: 'director' });
  assert.equal(S().beatBpm, 90);
  emit(Events.BEAT_BPM, { bpm: 150 }, { cause: 'lean' });
  assert.equal(S().beatBpm, 90 * 1.03);
  emit(Events.BEAT_BPM, { bpm: 150 });
  assert.equal(S().beatBpm, 150);
});

ok('E laws: 0–2 are untouched by taps and glides; 3 with no tempo input is 2', () => {
  for (const law of [0, 1, 2]) {
    const plain = createFrameClock({ law });
    const fed = createFrameClock({ law });
    let t = 0;
    for (let i = 0; i < 900; i++) {
      t += jitter(i);
      const f = { loopTimeMs: i === 500 ? 10 : t, bpm: i < 300 ? 120 : 141, kinemeRate: i < 450 ? 1 : 2 };
      const tempo = { by: i % 200 < 100 ? 'queen' : 'hand', tap: { n: Math.floor(i / 150), atMs: t - 123 } };
      assert.equal(JSON.stringify(fed.tick({ ...f, tempo })), JSON.stringify(plain.tick(f)), `law ${law} frame ${i}`);
    }
  }
  const two = createFrameClock({ law: 2 });
  const three = createFrameClock({ law: 3 });
  let t = 0;
  for (let i = 0; i < 900; i++) {
    t += jitter(i);
    const f = { loopTimeMs: i === 500 ? 10 : t, bpm: i < 300 ? 120 : 141, kinemeRate: i < 450 ? 1 : 2 };
    assert.deepEqual({ ...three.tick(f), law: 2 }, two.tick(f), `frame ${i}`);
  }
});

ok('F stamps: law 3 is stampable, and a take of today carries the live law', () => {
  assert.ok(CLOCK_LAW_VERSION >= 3 && LIVE_CLOCK_LAW >= TEMPO_LAW);
  assert.equal(TEMPO_LAW, 3);
  assert.deepEqual(clockLawStamp(3), { clockLaw: 3 });
  assert.deepEqual(clockLawStamp(), { clockLaw: LIVE_CLOCK_LAW });
  assert.equal(checkClockLawStamp(3), 3);
});

ok('G taps: the anchor averages the run, and the store puts it on the loop clock', () => {
  assert.equal(tapAnchorMs([1000]), null);
  assert.equal(tapAnchorMs([0, 500, 1000, 1500]), 1500);
  const taps = [0, 500, 1000, 1560];
  assert.equal(tapBpm(taps), 60000 / 520);
  assert.equal(tapAnchorMs(taps), (1560 + 1540 + 1520 + 1560) / 4);
  assert.equal(tapAnchorMs([0, 500, 5000, 5400]), 5400, 'a pause starts a new run');
  const S = () => useStore.getState();
  const was = loopClock.ms;
  loopClock.ms = 8000;
  const n0 = S().beatTap?.n ?? 0;
  applyAction({ type: 'SET_BEAT_BPM', bpm: 128, tapAgeMs: 40 });
  assert.deepEqual(S().beatTap, { n: n0 + 1, atMs: 7960 });
  applyAction({ type: 'SET_BEAT_BPM', bpm: 90 });
  assert.equal(S().beatTap.n, n0 + 1, 'a preset is not a tap');
  applyAction({ type: 'SET_BEAT_BPM', bpm: 92, cause: 'lean', tapAgeMs: 0 });
  assert.equal(S().beatTap.n, n0 + 1, 'the QUEEN cannot tap');
  loopClock.ms = was;
});

ok('H replay: the same inputs give the same records; a restart replays no old tap', () => {
  const run = () => {
    const fc = createFrameClock({ law: 3 });
    const out = [];
    let t = 0;
    for (let i = 0; i < 600; i++) {
      t = i === 400 ? 0 : t + jitter(i);
      const tempo = { by: i > 200 ? 'queen' : 'hand', tap: i >= 100 ? { n: 1, atMs: 900 } : null };
      out.push(fc.tick({ loopTimeMs: i === 300 ? NaN : t, bpm: i > 200 ? 150 : 120, kinemeRate: 1, tempo }));
      if (i === 300) t = out[299].loopMs;
    }
    return out;
  };
  const a = run();
  assert.deepEqual(a, run());
  assert.equal(a[300].beatPos, a[299].beatPos, 'an unreadable frame holds');
  assert.equal(a[300].bpm, a[299].bpm, 'and keeps the tempo in force');
  assert.ok(a[400].restarted);
  assert.equal(a[400].bpm, 150, 'a fresh take starts at its tempo');
  assert.ok(Math.abs(a[401].beatPos - (a[401].loopMs * 150) / 60000) < 1e-9, 'no correction carried over');
});

ok('I wiring: every reader follows the tempo in force', () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const loop = src('./liveLoop.mjs');
  assert.ok(loop.includes('tempo: { by: s.beatBpmBy, tap: s.beatTap },'));
  assert.ok(loop.includes('beatMs: 60000 / clockRec.bpm }'), 'the cast recast');
  assert.ok(loop.includes('beatMs: clockRec.bpm > 0 ? 60000 / clockRec.bpm : null'), 'the motion floors');
  assert.ok(src('../components/BeatButton.jsx').includes('tapAgeMs: Math.max(0, now - tapAnchorMs(next))'));
  assert.ok(src('../App.jsx').includes("gliding: beatBpmBy !== 'hand'"));
  // the metro's timer: a late one is made up for, a very late one does not fire a burst
  assert.equal(nextBeatDelayMs(1000, 500, 1000), 500);
  assert.equal(nextBeatDelayMs(1000, 500, 1012), 488);
  assert.equal(nextBeatDelayMs(1000, 500, 9000), 500);
});

ok('J takes: bars from the recorded clock, playback at the recorded tempo', () => {
  const fc = createFrameClock();
  const rec = createPerformanceRecorder();
  const bars = [];
  let t = 700; // the take starts inside a bar of the session
  for (let i = 0; i < 700; i++) {
    t += jitter(i);
    const q = i >= 300;
    const tempo = { by: q ? 'queen' : 'hand', tap: i >= 150 ? { n: 1, atMs: 2140 } : null };
    const frameClock = fc.tick({ loopTimeMs: t, bpm: q ? 126 : 120, kinemeRate: 1, tempo });
    if (i > 0) for (const k of frameClock.ticks) if (k.type === 'bar') bars.push(i);
    rec.onInput({ seed: 1, loopTimeMs: t, frameClock });
    rec.onOutput({ i });
  }
  const perf = { ...rec.finish(), clock: { version: 1, beatsPerBar: 4, initial: 120, changes: [[300, 126]] } };
  const kept = bars.filter((f) => f < perf.frames);
  assert.ok(kept.length >= 3);
  const { downbeats, bpmAt } = takeBars(perf);
  assert.deepEqual(
    downbeats,
    [0, ...kept].map((frame, bar) => ({ bar, frame })),
  );
  assert.equal(bpmAt.length, perf.frames);
  assert.ok(bpmAt[310] > 120 && bpmAt[310] < 126, 'mid-glide');
  assert.notDeepEqual(
    rebuildBars(perf.clock, loopTimesOf(perf)).downbeats,
    downbeats,
    'the store\u2019s BPM alone gets them wrong',
  );
  const old = { ...perf, clockLaw: 2 };
  assert.deepEqual(takeBars(old), rebuildBars(perf.clock, loopTimesOf(perf)), 'an older take is rebuilt as before');

  startPlayback(perf);
  const laid = overlayScene({ layers: [], seed: 1, beatBpm: 90, beatBpmBy: 'queen', beatTap: { n: 9, atMs: 5 } });
  stopPlayback();
  assert.equal(laid.beatBpm, 120);
  assert.equal(laid.beatBpmBy, 'take');
  assert.equal(laid.beatTap, null);
});

ok('K stop and resume: the live tempo is back at once after a take; a pause loses neither a tap nor a glide', () => {
  const fc = createFrameClock();
  let t = 0;
  const step = (bpm, tempo, d = 16) => fc.tick({ loopTimeMs: (t += d), bpm, kinemeRate: 1, tempo });
  const queen = { by: 'queen', tap: null };
  for (let i = 0; i < 60; i++) step(124, queen);
  for (let i = 0; i < 60; i++) step(70, { by: 'take', tap: null });
  assert.equal(fc.last().bpm, 70, 'the take\u2019s tempo stands while it plays');
  assert.equal(step(124, queen).bpm, 124, 'and the dial\u2019s stands on the first live frame');

  for (let i = 0; i < 30; i++) step(150, queen);
  const mid = fc.last().bpm;
  assert.ok(mid > 124 && mid < 130, 'gliding');
  const back = step(150, queen, -4); // a resume: the rolled-back tick
  assert.ok(back.restarted);
  assert.equal(back.bpm, mid, 'the glide goes on from where it was');

  const tap = { n: 1, atMs: t - 200 };
  step(120, { by: 'hand', tap }, -4);
  let r;
  for (let i = 0; i < 40; i++) r = step(120, { by: 'hand', tap });
  assert.ok(
    Math.abs(phaseError(r.beatPos, r.loopMs, tap.atMs, 120)) < 1e-6,
    'a tap first seen on the resume still aligns',
  );
});

console.log(`tempoAuthority.selfcheck: ok (${n} checks)`);
