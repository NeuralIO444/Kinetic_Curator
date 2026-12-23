// stageBreath.selfcheck.mjs — a hit settles past its place, silence coasts, a big moment calms the rest (gl/stageBreath.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  beatStep,
  metroStep,
  SECOND_SHARE,
  calmPattern,
  calmStep,
  windStep,
  clearHitAndCoast,
  coastStep,
  settleHit,
  COAST_FLOOR,
  QUIET_AFTER_MS,
  COAST_MS,
} from './stageBreath.mjs';
import { LIVE_BALLISTICS, processBallistics, resetBallistics } from './audioBallistics.mjs';
import { createFrameClock } from './frameClock.mjs';
import { withLift } from '../engine/choreo/score.mjs';
import { bigMoveOn, noteBigMove } from '../curator/stageDoorway.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** One hit through the live follower on the default routes; the swell drawn, frame by frame. */
const hit = (loud, dt = 1000 / 60, ms = 3000) => {
  const [follow, state, out] = [{}, {}, []];
  for (let t = 0; t < ms; t += dt) {
    const e = processBallistics(follow, { b: Math.max(0, loud * (1 - t / 500)) }, dt, LIVE_BALLISTICS).b;
    out.push(settleHit(state, 1 + 0.29 * e, dt));
  }
  return out;
};
const past = (xs) => (1 - Math.min(...xs)) / (Math.max(...xs) - 1);

ok('S1 the hardest hit goes about 9% past its place and comes home; a softer one less; a soft one hardly', () => {
  const [hard, mid, soft] = [1, 0.7, 0.4].map((l) => past(hit(l)));
  assert.ok(hard > 0.075 && hard < 0.105, `hard ${hard}`);
  assert.ok(mid < hard * 0.75 && mid > soft, `mid ${mid}`);
  assert.ok(soft < 0.01, `soft ${soft}`);
  assert.ok(Math.abs(hit(1).at(-1) - 1) < 1e-3, 'home');
});
ok('S2 the same at 30, 60 and 120 fps, and never a jump', () => {
  const at60 = past(hit(1));
  for (const fps of [30, 120]) assert.ok(Math.abs(past(hit(1, 1000 / fps)) - at60) < 0.02, `${fps} fps`);
  // the hit itself arrives in 40 ms (LIVE_BALLISTICS); on the way down, past its place and home, nothing is quicker than that
  const xs = hit(1, 1000 / 120);
  const top = xs.indexOf(Math.max(...xs));
  const steps = xs.slice(1).map((x, i) => Math.abs(x - xs[i]));
  assert.ok(Math.max(...steps.slice(top)) < Math.max(...steps.slice(0, top)), 'the way down is slower than the hit');
});
ok('S3 silence is exactly 1, a held swell is left alone, and a long loud one cut dead stays bounded', () => {
  const s = {};
  for (let i = 0; i < 100; i++) assert.equal(settleHit(s, 1, 16), 1);
  let v;
  for (let i = 0; i < 600; i++) v = settleHit(s, 1.6, 16);
  assert.ok(Math.abs(v - 1.6) < 1e-6);
  let low = 9;
  for (let i = 0; i < 600; i++) low = Math.min(low, settleHit(s, 1, 16));
  assert.ok(low > 1 - 0.6 * 0.24, `low ${low}`);
  assert.equal(settleHit(s, 1, 60000), 1);
  assert.equal(settleHit({}, NaN, 16), 1);
});

ok('one beat response: the marks and the picture land and settle on the same frame, and share the hit', () => {
  const [follow, state] = [{}, {}];
  const [size, breath] = [[], []];
  for (let t = 0; t < 3000; t += 1000 / 60) {
    const e = processBallistics(follow, { b: Math.max(0, 1 - t / 500) }, 1000 / 60, LIVE_BALLISTICS).b;
    const b = beatStep(state, { size: 1 + 0.29 * e, breath: 0.035 * e, dtMs: 1000 / 60 });
    size.push(b.size - 1);
    breath.push(b.breath);
  }
  const peak = (xs) => xs.indexOf(Math.max(...xs));
  const low = (xs) => xs.indexOf(Math.min(...xs));
  assert.equal(peak(size), peak(breath));
  assert.ok(Math.abs(low(size) - low(breath)) <= 2, `${low(size)} and ${low(breath)}`);
  assert.ok(Math.min(...breath) < 0, 'the picture swings back too');
  assert.ok(Math.abs(breath.at(-1)) < 1e-4);
  // sharing: the bigger in full, half of the other
  const both = beatStep({}, { size: 1.3, breath: 0.1, dtMs: 16 });
  assert.ok(Math.abs(both.size - 1 + both.breath - (0.3 + SECOND_SHARE * 0.1)) < 1e-9);
  // one alone is as asked, and silence is silence
  assert.deepEqual(beatStep({}, { size: 1.3, breath: 0, dtMs: 16 }), { size: 1.3, breath: 0 });
  assert.ok(Math.abs(beatStep({}, { size: 1, breath: 0.1, dtMs: 16 }).breath - 0.1) < 1e-12);
  assert.deepEqual(beatStep({}, { size: 1, breath: 0, dtMs: 16 }), { size: 1, breath: 0 });
});
ok("the metro's pulse has no step, and a take carries the breath as drawn", () => {
  const state = {};
  let last = 0;
  let most = 0;
  for (let f = 0; f < 240; f++) {
    const v = metroStep(state, 0.035 * 0.55 * 0.9 ** (f % 30), 1000 / 60);
    most = Math.max(most, Math.abs(v - last));
    last = v;
  }
  assert.ok(most < 0.035 * 0.55 * 0.35, `a frame's step ${most}`);
  assert.equal(metroStep(state, 0.02, Infinity), 0.02);
  const none = {};
  assert.equal(withLift(none, 0), none, 'nothing to say, nothing recorded');
  assert.deepEqual(withLift({ choreo: { loud: 1 } }, 0.01), { choreo: { loud: 1, lift: 0.01 } });
});

const DT = 1000 / 60;
/** Run the coast with the frame clock, `level(ms)` the loudest band. Returns the rates and the clocks. */
const play = (level, ms, audioOn = true) => {
  const [state, clock, twin] = [{}, createFrameClock(), createFrameClock()];
  const rates = [];
  let [a, b] = [null, null];
  for (let t = 0; t <= ms; t += DT) {
    const coast = coastStep(state, { audioOn, level: level(t), lost: clock.coastLost(), dtMs: DT });
    a = clock.tick({ loopTimeMs: t, bpm: 120, kinemeRate: 1, coast });
    b = twin.tick({ loopTimeMs: t, bpm: 120, kinemeRate: 1 });
    rates.push(coast);
  }
  return { rates, a, b, clock };
};
const rateAt = (r, ms) => r[Math.round(ms / DT)];
ok(
  'C1 the music stops: full speed through a short rest, then down to a slow breath over two seconds, no step in it',
  () => {
    const { rates } = play((t) => (t < 4000 ? 0.7 : 0), 12000);
    assert.equal(rateAt(rates, 4000 + QUIET_AFTER_MS - 100), 1, 'a rest is music');
    const half = rateAt(rates, 4000 + QUIET_AFTER_MS + COAST_MS / 2);
    assert.ok(half > 0.5 && half < 0.75, `half way ${half}`);
    assert.ok(Math.abs(rateAt(rates, 9000) - COAST_FLOOR) < 1e-9, 'a slow breath, never a stop');
    for (let i = 1; i < rates.length; i++) assert.ok(Math.abs(rates[i] - rates[i - 1]) < 0.02, `step at ${i}`);
  },
);
ok('C2 a short rest, no audio at all, or a microphone in a quiet room between songs', () => {
  assert.ok(
    play((t) => (t % 2000 < 1000 ? 0.7 : 0), 10000).rates.every((r) => r === 1),
    'rests',
  );
  assert.ok(
    play(() => 0, 10000, false).rates.every((r) => r === 1),
    'no audio on: as it was',
  );
  const hiss = play((t) => (t < 4000 ? 0.8 : 0.05), 9000).rates;
  assert.ok(Math.abs(hiss.at(-1) - COAST_FLOOR) < 1e-9, 'hiss is quiet, next to the song before it');
  assert.ok(
    play(() => 0.05, 9000).rates.every((r) => r === 1),
    'a soft piece is music',
  );
});
ok('C3 it wakes at once with the sound, and the movers find the bar they would have been on', () => {
  const { rates, a, b } = play((t) => (t < 4000 || t > 13300 ? 0.7 : 0), 60000);
  assert.ok(rateAt(rates, 14000) >= 0.75, 'awake within 0.7 s, at most a quarter slow while it finds the bar');
  assert.ok(Math.max(...rates) <= 1.26, 'the way back is not a rush');
  const off = b.motionBeats - a.motionBeats;
  assert.ok(off > 3, 'it did lose time');
  assert.ok(Math.abs(off - 4 * Math.round(off / 4)) < 0.01, `whole bars: ${off}`);
  assert.equal(a.beatPos, b.beatPos, 'the BEAT itself never slowed');
  assert.equal(rates.at(-1), 1);
});
ok('C4 a coast of 1 is the clock as it was, to the bit', () => {
  const [x, y] = [createFrameClock(), createFrameClock()];
  for (let t = 0; t < 9000; t += DT) {
    const at = { loopTimeMs: t, bpm: 97, kinemeRate: t < 4000 ? 1 : 2 };
    assert.deepEqual(x.tick({ ...at, coast: 1 }), y.tick(at));
  }
});

ok(
  'C5 a pause after a coast holds the marks where they are, however the held ticks jitter; a restart starts over',
  () => {
    const { clock, a } = play((t) => (t < 4000 ? 0.7 : 0), 30000);
    const at = a.loopMs;
    const lost = clock.coastLost();
    assert.ok(lost > 20);
    for (let i = 0; i < 3600; i++) {
      const now = clock.tick({ loopTimeMs: at + (i % 2 ? 17.4 : 15.9), bpm: 120, kinemeRate: 1, coast: COAST_FLOOR });
      assert.ok(Math.abs(now.motionBeats - a.motionBeats) < 0.02, `held tick ${i}: ${now.motionBeats - a.motionBeats}`);
    }
    assert.ok(Math.abs(clock.coastLost() - lost) < 0.05);
    const fresh = clock.tick({ loopTimeMs: 0, bpm: 120, kinemeRate: 1 });
    assert.deepEqual([fresh.motionBeats, clock.coastLost()], [0, 0]);
  },
);

ok('M1 a persona move calms the other layers, and they come back after it', () => {
  const s = {};
  const run = (move, ms) => {
    let v;
    for (let t = 0; t < ms; t += DT) v = calmStep(s, { move, audioOn: false, level: 0, dtMs: DT });
    return v;
  };
  assert.equal(run(false, 1000), 0);
  assert.equal(run(true, 600), 1);
  assert.ok(run(false, 1000) > 0.3, 'slowly');
  assert.equal(run(false, 1500), 0);
});
ok('M2 a drop calms them too; a steady song and the music starting do not', () => {
  const run = (level) => {
    const s = {};
    let top = 0;
    for (let t = 0; t < 12000; t += DT)
      top = Math.max(top, calmStep(s, { move: false, audioOn: true, level: level(t), dtMs: DT }));
    return top;
  };
  assert.equal(
    run((t) => (t < 8000 ? 0.12 : 0.75)),
    1,
    'the drop',
  );
  assert.equal(
    run((t) => (t < 1000 ? 0 : 0.5 + 0.15 * Math.sin(t / 300))),
    0,
    'a steady song, from its start',
  );
  const count = (level, ms = 120000) => {
    const s = {};
    let [on, calmMs] = [0, 0];
    for (let t = 0; t < ms; t += DT) {
      const c = calmStep(s, { move: false, audioOn: true, level: level(t), dtMs: DT });
      if (c > 0) calmMs += DT;
      if (c === 1) on = 1;
    }
    return [on, calmMs / ms];
  };
  for (const every of [2000, 3000, 4000])
    for (const loud of [0.8, 1])
      assert.equal(count((t) => (t % every < 250 ? loud : 0.05))[1], 0, `a ${loud} hit every ${every} ms is a pattern`);
  assert.equal(
    count((t) => (t < 20000 || t > 28000 ? 0.6 : 0.15), 40000)[0],
    1,
    'four quiet bars, and everything back in',
  );
  assert.ok(count((t) => (t < 10000 ? 0.05 : 0.5))[1] < 0.01, 'room hiss, then the music starting');
  const kick = (loud) => (t) => (t < 1000 ? 0 : 0.1 + loud * Math.max(0, 1 - (t % 500) / 250));
  assert.equal(run(kick(0.8)), 0, 'a kick on every beat is not a drop on every beat');
  assert.equal(
    run((t) => (t < 9000 ? 0.05 + kick(0.1)(t) : 0.3 + kick(0.7)(t))),
    1,
    'the kick and bass coming back in',
  );
  assert.ok(
    src('./liveLoop.mjs').includes('level: rawAudio.rms, dtMs'),
    'the shaped level is gated and squeezed: no drop shows in it',
  );
});
ok('M3 who is moving is counted by name', () => {
  assert.equal(bigMoveOn(), false);
  noteBigMove('lois', true);
  noteBigMove('davis', true);
  noteBigMove('lois', false);
  assert.equal(bigMoveOn(), true);
  noteBigMove('davis', false);
  assert.equal(bigMoveOn(), false);
});
ok(
  'M4 the ground behind the marks calms to half where its DRIFT is an amount; the stored pattern is never written',
  () => {
    const quilt = { mode: 'QUILT', drift: 0.6 };
    assert.equal(calmPattern(quilt, 0), quilt);
    assert.equal(calmPattern(quilt, undefined), quilt);
    assert.equal(calmPattern(quilt, 1).drift, 0.3);
    assert.equal(quilt.drift, 0.6);
    const field = { mode: 'FIELD', drift: 0.6 };
    assert.equal(calmPattern(field, 1), field);
    assert.ok(src('./liveResolve.mjs').includes('pattern: calmPattern(patternBlock, input.calm)'));
    assert.ok(src('./liveLoop.mjs').includes('rawBreath * calmKeeps(calm)'));
  },
);

ok('W1 a reset forgets it all, the loop records what it drew, and a take plays its own', () => {
  const s = {};
  for (let i = 0; i < 400; i++) {
    settleHit(s, 1.2, 16);
    coastStep(s, { audioOn: true, level: 0, dtMs: 16 });
    calmStep(s, { move: true, audioOn: true, level: 0.5, dtMs: 16 });
  }
  resetBallistics(s);
  assert.equal(settleHit(s, 1, 0), 1);
  assert.equal(coastStep(s, { audioOn: true, level: 0.5, dtMs: 0 }), 1);
  assert.equal(calmStep(s, { move: false, audioOn: true, level: 0, dtMs: 0 }), 0);
  const loop = src('./liveLoop.mjs');
  for (const bit of ['...(coast !== 1 ? { coast } : {})', '...(calm > 0 ? { calm } : {})', 's.coast ??', 's.calm ??'])
    assert.ok(loop.includes(bit), bit);
  // while a take plays, only the hit, the coast and the calm are cleared: never the breath and followers it plays with
  assert.ok(loop.includes('if (s.markLaw !== undefined) clearHitAndCoast(ballisticsState);'));
  assert.ok(!/function clearHitAndCoast|const clearHitAndCoast/.test(loop), 'the loop must not hide the shared reset');
  const played = { hitTail: 1, hitPeak: 1, coastDepth: 1, coastQuietMs: 9, calm: 1, dropMs: 1, bass: 0.4 };
  clearHitAndCoast(played);
  assert.deepEqual(played, { hitTail: 0, hitPeak: 0, coastDepth: 0, coastQuietMs: 0, calm: 0, dropMs: 0, bass: 0.4 });
  const back = src('./playback.mjs');
  assert.ok(back.includes('out.coast = rec.coast ?? 1;') && back.includes('out.calm = rec.calm ?? 0;'));
});

ok('loudness lifts the wind: slowly up, more slowly down, no step on a beat, and nothing without sound', () => {
  const s = {};
  const run = (ms, audioOn, level) => {
    let most = 0;
    for (let t = 0; t < ms; t += DT) {
      const was = s.windLift || 0;
      most = Math.max(most, Math.abs(windStep(s, { audioOn, level: level(t), dtMs: DT }) - was));
    }
    return most;
  };
  run(2000, false, () => 1);
  assert.equal(s.windLift, 0);
  assert.ok(run(500, true, () => 0.6) < 0.01);
  assert.ok(s.windLift < 0.15, 'half a second in, it has hardly begun');
  run(6000, true, () => 0.6);
  assert.ok(s.windLift > 0.95 && s.windLift <= 1);
  const beats = (t) => (t % 500 < 90 ? 0.6 : 0.1);
  run(12000, true, beats);
  let low = 1;
  let high = 0;
  for (let t = 0; t < 2000; t += DT) {
    const v = windStep(s, { audioOn: true, level: beats(t), dtMs: DT });
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  assert.ok(high - low < 0.04, `it does not bounce with the beat (${(high - low).toFixed(3)})`);
  run(40000, false, () => 0);
  assert.equal(s.windLift, 0, 'and it is exactly gone');
  windStep(s, { audioOn: true, level: 1, dtMs: 500 });
  clearHitAndCoast(s);
  assert.ok(!s.windLoud && !s.windLift);
});

console.log(`stageBreath.selfcheck: ${n} checks passed`);
