// frameClock.selfcheck.mjs — Beat clock BC1 (#2813): the one frame clock, with no behaviour change (law v0).
//
//   A record    frame for frame, the record's kinemeTime and musical fields are exactly what the two clocks the loop used
//               to own computed (createKinemeClock.at, createMusicalClock.advance), across tempo changes, kinemeRate
//               changes, a stopped rate, a loop restart (time going back) and a non-finite time.
//   B bus       the bus driven from the records (observeFrameClock) publishes the very events, with the very stamps, and
//               reads the very now() / loop time that the bus's own clock (observeClock) did on the same frames.
//   C replay    Matt's ruling (2026-12-20): the one clock runs through a take; the bus is silent while it plays (the
//               resolve tap does not run) and resumes on the same clock — no burst of catch-up ticks, no jump.
//   D stamps    clockLaw: absent = v0; v0 is the only law, so a take or a project naming one is refused by name.
//   E wiring    the loop ticks the record once per built frame before the resolve and reads the contract's clocks from
//               it; it owns no other clock; the record rides the resolver input; the app's tap hands it to the bus.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createFrameClock,
  loopedRecord,
  musicalOf,
  windRecord,
  clockLawStamp,
  checkClockLawStamp,
  LIVE_CLOCK_LAW,
} from './frameClock.mjs';
import { choreoBeatsOf } from '../engine/clockLaw.mjs';
import { createKinemeClock } from '../data/kinemes.js';
import { createMusicalClock } from './musicalClock.mjs';
import { observeClock, observeFrameClock, resetClock, getMusicalTime, getLoopMs } from '../composition/clockLive.js';
import { on, off, Events } from '../composition/eventBus.js';
import { checkPerformance, createPerformanceRecorder } from './performanceFile.mjs';
import { parseProject, serializeProject } from '../state/projectDocument.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// A frame sequence: ~60 fps with jitter, tempo and rate changes, a rate stop, a restart (time back) and a NaN frame.
const FRAMES = (() => {
  const out = [];
  let t = 0;
  for (let i = 0; i < 900; i++) {
    t += 16 + ((i * 7919) % 5) - 2; // 14–18 ms
    let tt = t;
    if (i === 600) t = 120; // the loop clock goes back (REC restarts the scene)
    if (i === 601) tt = t;
    const bpm = i < 200 ? 120 : i < 400 ? 97.5 : i < 700 ? 140 : 60;
    const kinemeRate = i < 150 ? 1 : i < 300 ? 2.5 : i < 320 ? 0 : i < 500 ? 0.4 : 1.25;
    out.push({ loopTimeMs: i === 450 ? NaN : i === 600 ? t : tt, bpm, kinemeRate });
  }
  return out;
})();

ok('A the record is exactly the two old clocks, frame for frame', () => {
  const fc = createFrameClock({ law: 0 }); // BC1's equivalence is the v0 path (live is v1 since BC2c)
  const kin = createKinemeClock();
  const mus = createMusicalClock();
  let restarts = 0;
  let ticks = 0;
  for (const f of FRAMES) {
    const r = fc.tick(f);
    const k = kin.at(f.loopTimeMs / 1000, f.kinemeRate);
    const m = mus.advance(f.loopTimeMs, f.bpm);
    assert.ok(Object.is(r.kinemeTime, k), `kinemeTime ${r.kinemeTime} vs ${k}`);
    assert.deepEqual(
      { ...musicalOf(r), ticks: r.ticks, restarted: r.restarted },
      { pos: m.pos, bar: m.bar, beat: m.beat, phase: m.phase, bpm: m.bpm, ticks: m.ticks, restarted: m.restarted },
    );
    assert.equal(r.law, 0);
    assert.equal(r.motionBeats, null, 'v0: no beat-reading movers yet (BC2)');
    assert.equal(r.rateStep, f.kinemeRate);
    assert.equal(fc.last(), r);
    if (r.restarted) restarts++;
    ticks += r.ticks.length;
  }
  assert.equal(restarts, 1, 'the sequence restarts once');
  assert.ok(ticks >= 20, `${ticks} ticks along the way`);
});

const capture = (drive) => {
  resetClock(); // before listening: reset() keeps the clock's last BPM, so its own restart stamp is the previous run's
  const log = [];
  const kinds = [Events.CLOCK_BEAT, Events.CLOCK_BAR, Events.CLOCK_RESTART];
  const fns = kinds.map((k) => {
    const fn = (payload, meta) =>
      log.push([k, JSON.stringify(payload), JSON.stringify(meta && { ...meta, id: undefined, seq: undefined })]);
    on(k, fn);
    return fn;
  });
  const views = [];
  try {
    for (let i = 0; i < FRAMES.length; i++) {
      drive(i);
      views.push([JSON.stringify(getMusicalTime()), getLoopMs()]);
    }
  } finally {
    kinds.forEach((k, i) => off(k, fns[i]));
  }
  return { log, views };
};

ok('B the bus fed from the records publishes what its own clock published, with the same now() and loop time', () => {
  const own = capture((i) => observeClock(FRAMES[i].loopTimeMs, FRAMES[i].bpm));
  const fc = createFrameClock({ law: 0 }); // BC1's equivalence is the v0 path (live is v1 since BC2c)
  const recs = FRAMES.map((f) => fc.tick(f));
  const fed = capture((i) => observeFrameClock(recs[i]));
  assert.ok(own.log.length >= 20, `${own.log.length} bus events`);
  assert.deepEqual(fed.log, own.log);
  for (let i = 0; i < FRAMES.length; i++) {
    if (!Number.isFinite(FRAMES[i].loopTimeMs)) continue; // the NaN frame: both keep the last finite loop time
    assert.deepEqual(fed.views[i], own.views[i], `frame ${i}`);
  }
  assert.deepEqual(observeFrameClock(undefined), [], 'a frame with no record publishes nothing');
  assert.deepEqual(observeFrameClock({ beatPos: 'x' }), []);
});

ok('C a take playing: the clock runs, the bus is silent, then resumes on the same clock with no catch-up burst', () => {
  const fc = createFrameClock({ law: 0 }); // BC1's equivalence is the v0 path (live is v1 since BC2c)
  const recs = FRAMES.slice(0, 400).map((f) => fc.tick(f));
  const played = new Set(Array.from({ length: 150 }, (_, k) => 100 + k)); // frames 100..249: a take plays
  const beats = [];
  const fn = (p) => beats.push(p);
  on(Events.CLOCK_BEAT, fn);
  let atResume = null;
  try {
    resetClock();
    for (let i = 0; i < recs.length; i++) {
      if (played.has(i)) continue; // the resolve tap does not run while a take plays
      const before = beats.length;
      observeFrameClock(recs[i]);
      if (i === 250) atResume = beats.length - before;
    }
  } finally {
    off(Events.CLOCK_BEAT, fn);
  }
  assert.ok(atResume <= 1, `the first frame back publishes ${atResume} beats — at most its own, never the missed ones`);
  assert.deepEqual(getMusicalTime(), musicalOf(recs[399]), 'the bus reads the one clock where it stands');
  // the old split (the bus's own clock, frozen through the take) bursts on its first frame back
  const burst = [];
  const fb = (p) => burst.push(p);
  on(Events.CLOCK_BEAT, fb);
  try {
    resetClock();
    for (let i = 0; i < 400; i++) {
      if (played.has(i)) continue;
      const before = burst.length;
      observeClock(FRAMES[i].loopTimeMs, FRAMES[i].bpm);
      if (i === 250) atResume = burst.length - before;
    }
  } finally {
    off(Events.CLOCK_BEAT, fb);
  }
  assert.ok(atResume > 1, `today's split bursts ${atResume} beats on resume — the jump this ruling removes`);
});

ok(
  'D clockLaw: absent = v0, and a v0 take or project carries no key (v1 is live since BC2c: clockLawLive.selfcheck)',
  () => {
    assert.deepEqual(clockLawStamp(0), {});
    assert.equal(checkClockLawStamp(undefined), 0);
    for (const bad of [0, '0', null, 7]) assert.throws(() => checkClockLawStamp(bad), /not a stampable clock law/);
    const r = createPerformanceRecorder({ clockLaw: 0 });
    r.onInput({ seed: 1 });
    r.onOutput({});
    const take = r.finish();
    assert.ok(!('clockLaw' in take), 'a v0 take carries no key');
    assert.doesNotThrow(() => checkPerformance(take));
    assert.ok(LIVE_CLOCK_LAW >= 0);
    const proj = JSON.parse(JSON.stringify(serializeProject({ seed: 1, layoutParams: {}, paletteId: 'bone' })));
    const { clockLaw: _c, ...v0proj } = proj;
    assert.equal(parseProject(v0proj).ok, true, 'an unstamped project loads (and plays live on the current law)');
    assert.equal(parseProject({ ...proj, clockLaw: 7 }).ok, false, 'a newer build\u2019s law is refused by name');
  },
);

ok('F the wind keeps its pace: a sound route on the motion clock hurries the movers and not the wind', () => {
  const run = (routeAt) => {
    const clock = createFrameClock({ law: LIVE_CLOCK_LAW });
    const out = [];
    for (let f = 0; f < 600; f++)
      out.push(clock.tick({ loopTimeMs: f * 50, bpm: 120, kinemeRate: f >= routeAt && f < 400 ? 2 : 1, windRate: 1 }));
    return out;
  };
  const plain = run(Infinity);
  assert.ok(plain.every((r) => !('wind' in r) && windRecord(r) === r && choreoBeatsOf(r) === r.motionBeats));
  const routed = run(200);
  routed.forEach((r, f) => assert.ok(Math.abs(choreoBeatsOf(r) - plain[f].motionBeats) < 1e-9, `frame ${f}`));
  assert.ok(routed[399].motionBeats > routed[399].wind.motionBeats + 15, 'the movers did hurry');
  assert.equal(routed[399].wind.step, 1);
  assert.deepEqual([windRecord(routed[399]).rateStep, routed[399].rateStep], [1, 2]);
  // a loop capture closes on the wind's count too
  const anchor = {};
  const at = (p) => windRecord(loopedRecord(routed[399], { p, seconds: 8, anchor }));
  assert.ok(Math.abs(at(0).loop.beats - routed[399].wind.motionBeats) < 1e-9);
  assert.ok(Math.abs(at(1).loop.beats - at(0).loop.beats) < 1e-9);
  assert.ok(at(0.25).loop.beats > at(0).loop.beats);
  // and when the route first parts the two in the middle of the capture: no jump, and it still closes
  const mid = {};
  const beatsAt = (f) =>
    windRecord(loopedRecord(routed[f], { p: (f - 150) / 160, seconds: 8, anchor: mid })).loop.beats;
  assert.ok(!('wind' in routed[150]) && 'wind' in routed[309]);
  let last = beatsAt(150);
  const from = last;
  for (let f = 151; f <= 310; f++) {
    const now = beatsAt(f);
    assert.ok(Math.abs(now - last) < 0.25, `frame ${f} jumped ${now - last}`);
    last = now;
  }
  assert.ok(Math.abs(last - from) < 1e-6);
});

ok('G a frame that lands on a bar line changes the step, however its sum rounds', () => {
  for (const fps of [24, 25, 30, 50, 60]) {
    const clock = createFrameClock({ law: LIVE_CLOCK_LAW });
    let r;
    for (let f = 0; f < fps * 8; f++)
      r = clock.tick({ loopTimeMs: (f * 1000) / fps, bpm: 120, kinemeRate: f >= fps ? 2 : 1 });
    assert.equal(r.rateStep, 2, `${fps} frames a second`);
  }
});

ok('E the loop ticks the one record before the resolve, owns no other clock, and the tap hands it to the bus', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(
    !/createKinemeClock|createMusicalClock|phraseMusic|kinemeClock\./.test(loop),
    'no second clock in the loop',
  );
  assert.equal((loop.match(/frameClock\.tick\(/g) || []).length, 1, 'one tick');
  const tick = loop.indexOf('frameClock.tick(');
  const resolve = loop.indexOf('let resolved = resolver.resolveLayers({');
  const contract = loop.indexOf('const contract = buildSceneContract({');
  assert.ok(tick > 0 && tick < resolve && resolve < contract, 'tick → resolve → contract');
  assert.ok(loop.slice(resolve, resolve + 200).includes('frameClock: clockRec,'), 'the record rides the input');
  assert.ok(loop.includes('const kinemeNow = clockRec.kinemeTime;'));
  assert.ok(
    loop.includes('musical: clockRec.loop ? phraseViewOf(clockRec) : phraseClock.at(phraseViewOf(stageRec)),'),
    'the phrases read the record (BC2b: phraseViewOf; v0 = musicalOf)',
  );
  const fnAt = loop.indexOf('function buildFrame(');
  assert.ok(fnAt < tick && tick < loop.indexOf('\n  }\n', fnAt), 'ticked inside buildFrame');
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('observeFrameClock(input && input.frameClock);'));
  assert.ok(!/observeClock\(/.test(app), 'the app no longer runs the bus on its own clock');
});

console.log(`frameClock.selfcheck: ok (${n} checks)`);
