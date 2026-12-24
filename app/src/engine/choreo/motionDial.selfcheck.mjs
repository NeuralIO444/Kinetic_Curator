// motionDial.selfcheck — CHOREO (#3060), step 7: MOTION, still to wild. STILL stops what moves by itself and keeps the beat, the
// persona moves and the hand; the dial is the scene's; a take plays back what it did.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MOTION_AS_MADE,
  MOTION_BREEZE,
  WILD_REACH,
  createMotionFollow,
  isBreeze,
  paceOf,
  reachOf,
  sanitizeMotion,
  withMotion,
} from './motionDial.mjs';
import { createChoreoScore } from './score.mjs';
import { choreoGains, gaitsAt } from './gains.mjs';
import { KINEME_KINDS } from '../../data/kinemes.js';
import { markClockOf, choreoBeatsOf } from '../clockLaw.mjs';
import { createFrameClock, loopedPulse, loopedRecord } from '../../gl/frameClock.mjs';
import { coastStep, windCoast } from '../../gl/stageBreath.mjs';
import { countFrame } from '../../gl/countLaw.mjs';
import { useStore } from '../../state/store.js';
import { serializeProject, parseProject } from '../../state/projectDocument.js';
import { PROJECT_STATE_KEYS } from '../../state/projectWatch.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`ok ${name}`);
};
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const FRAME = 1000 / 60;

ok('1 the dial: nothing at STILL, as made at BREEZE, further at WILD and never faster', () => {
  assert.deepEqual([reachOf(0), reachOf(MOTION_BREEZE), reachOf(1)], [0, 1, WILD_REACH]);
  assert.deepEqual([paceOf(0), paceOf(MOTION_BREEZE), paceOf(1)], [0, 1, 1]);
  let last = -1;
  for (let m = 0; m <= 1; m += 0.01) {
    assert.ok(reachOf(m) >= last);
    last = reachOf(m);
  }
  for (const junk of [undefined, null, NaN, 'x']) assert.ok(isBreeze(sanitizeMotion(junk)));
  assert.equal(sanitizeMotion(7), 1);
});

ok('2 the stage follows it: about two seconds, starting and ending gently, and it lands exactly', () => {
  const f = createMotionFollow();
  let t = 0;
  assert.equal(f.step(MOTION_BREEZE, { nowMs: t, dtMs: FRAME }), MOTION_AS_MADE, 'at the breeze nothing is said');
  const run = [];
  for (let i = 0; i < 240; i++) run.push(f.step(0, { nowMs: (t += FRAME), dtMs: FRAME }).pace);
  assert.ok(run[0] > 0.99, 'no jump at the start');
  assert.ok(run[60] > 0.05 && run[60] < 0.6, `half way after a second: ${run[60]}`);
  let step = 0;
  for (let i = 1; i < run.length; i++) step = Math.max(step, Math.abs(run[i] - run[i - 1]));
  assert.ok(step < 0.02, `the biggest step is ${step}`);
  assert.equal(run.at(-1), 0);
  for (let i = 0; i < 400; i++) f.step(MOTION_BREEZE, { nowMs: (t += FRAME), dtMs: FRAME });
  const back = f.step(MOTION_BREEZE, { nowMs: t, dtMs: FRAME });
  assert.deepEqual([back.reach, back.pace], [1, 1]);
  assert.ok(back.lostMs > 2000, 'the time it stood is kept, so nothing leaps when it wakes');
});

ok('3 a frame taken back and taken again counts once', () => {
  const f = createMotionFollow();
  f.step(0, { nowMs: 0, dtMs: 0 });
  assert.equal(f.step(0, { nowMs: 100, dtMs: 16 }).lostMs, 100);
  assert.equal(f.step(0, { nowMs: 90, dtMs: 16 }).lostMs, 100);
  assert.equal(f.step(0, { nowMs: 110, dtMs: 16 }).lostMs, 110);
});

ok('4 the score carries it: at the breeze no key, at STILL the breeze is gone and the beat is whole', () => {
  const none = {};
  assert.equal(withMotion(none, MOTION_AS_MADE), none);
  const s = createChoreoScore();
  s.askLevel('breeze', 0.5);
  s.frame(0);
  const wild = s.frame(10, null, 0, 10, { reach: 2, pace: 1, lostMs: 0 }).choreo;
  near(wild.levels?.breeze ?? 1, 1); // half asked for, twice the reach
  const still = s.frame(11, null, 0.4, 11, { reach: 0, pace: 0, lostMs: 30 }).choreo;
  assert.deepEqual([still.levels.breeze, still.pace, still.lostMs, still.loud], [0, 0, 30, 0.4]);
  assert.deepEqual(choreoGains(still, 11), { beat: 1, breeze: 0 });
});

ok('5 at STILL the sized gaits come home, a blinking mark is there, a turning one stays where it is', () => {
  const table = [
    { kind: KINEME_KINDS.osc, period: 2, amp: 12 },
    { kind: KINEME_KINDS.blink, period: 1, amp: 0.5 },
    { kind: KINEME_KINDS.spin, period: 8, amp: 1 },
  ];
  assert.deepEqual(gaitsAt(table, 0, 0).map((k) => k.amp), [0, 1, 1]);
  assert.equal(gaitsAt(table, 1, 1), table);
  assert.equal(gaitsAt(table, 1, 0.5)[1].amp, 0.75);
});

const clock = (coastOf) => {
  const c = createFrameClock();
  let rec;
  for (let i = 0; i <= 600; i++)
    rec = c.tick({ loopTimeMs: i * FRAME, bpm: 120, kinemeRate: 1, coast: coastOf(i), windCoast: 1 });
  return rec;
};

ok('6 the movers stand, and the moves and the marks that draw themselves still have a clock', () => {
  const rec = clock((i) => (i < 300 ? 1 : 0));
  near(rec.motionBeats, 10, 0.05);
  near(choreoBeatsOf(rec), 20, 0.05);
  near(markClockOf(rec, { lostMs: 5000 }), 10, 0.05);
  assert.equal(markClockOf(rec, undefined), rec.kinemeTime, 'a take that never knew the dial reads what it did');
});

ok('7 a loop taken at STILL stands still, its beat still beats, and it closes', () => {
  const rec = clock((i) => (i < 300 ? 1 : 0));
  const anchor = {};
  const at = (p, pace) => loopedRecord(rec, { p, seconds: 8, anchor, pace });
  const frames = Array.from({ length: 65 }, (_, i) => at(i / 64, 0));
  assert.equal(new Set(frames.map((f) => f.motionBeats)).size, 1);
  assert.equal(new Set(frames.map((f) => f.loop.ms)).size, 1);
  const pulses = frames.map(loopedPulse);
  assert.ok(Math.max(...pulses) > 0.4 && Math.min(...pulses) < 0.1, 'the beat is there');
  near(pulses[0], pulses.at(-1));
  const stamps = frames.slice(0, 64).map((f) => countFrame({ kinemeTime: f.kinemeTime, loop: f.loop }).n);
  assert.deepEqual([...new Set(stamps)], [1, 2, 3, 4], 'and the stamps still count its bars');
  const slow = {};
  const half = [0, 1].map((p) => loopedRecord(rec, { p, seconds: 8, anchor: slow, pace: 0.5 }).motionBeats);
  assert.equal(half[1] - half[0], 8, 'half the pace, half the bars');
});

ok('7b a length whose bars fit still closes at any pace: the movers stand rather than hurry', () => {
  const rec = clock(() => 1);
  for (const seconds of [4, 8, 20])
    for (let step = 0; step <= 20; step++) {
      const pace = step / 20;
      const anchor = {};
      const [a, b] = [0, 1].map((p) => loopedRecord(rec, { p, seconds, anchor, pace }));
      assert.ok(a.loop && b.loop, `${seconds} s at ${pace}`);
      const beats = b.motionBeats - a.motionBeats;
      near(beats / 4, Math.round(beats / 4));
      assert.ok(beats <= seconds * 2 * pace * 1.5 + 1e-6, 'never hurried');
    }
});

ok('7c back from STILL, the movers find the bar and the wind never left it', () => {
  const c = createFrameClock();
  const ears = {};
  let rec;
  for (let i = 0; i <= 60 * 90; i++) {
    const pace = i > 300 && i < 1563 ? 0 : 1;
    const base = coastStep(ears, { audioOn: false, level: 0, lost: pace < 1 ? 0 : c.coastLost(), dtMs: FRAME });
    const t = { loopTimeMs: i * FRAME, bpm: 120, kinemeRate: 1, coast: base * pace };
    rec = c.tick({ ...t, windCoast: windCoast(ears, base, c.windLost()) });
  }
  const off = rec.motionBeats - rec.beatPos;
  near(off / 4, Math.round(off / 4), 0.01);
  near(choreoBeatsOf(rec), rec.beatPos);
});

const S = () => useStore.getState();
ok('8 the dial is the scene’s: saved when turned, back at the breeze without it, one undo step', () => {
  assert.ok(isBreeze(S().stageMotion));
  const doc = () => JSON.parse(JSON.stringify(serializeProject(S())));
  assert.ok(!('stageMotion' in doc()));
  S().setStageMotion(0);
  const saved = doc();
  assert.equal(saved.stageMotion, 0);
  assert.ok(PROJECT_STATE_KEYS.includes('stageMotion'));
  S().undo();
  assert.ok(isBreeze(S().stageMotion));
  S().applyProject(parseProject(saved).doc);
  assert.equal(S().stageMotion, 0);
  const { stageMotion: _gone, ...older } = saved;
  S().applyProject(parseProject(older).doc);
  assert.ok(isBreeze(S().stageMotion));
  S().setStageMotion('loud');
  assert.ok(isBreeze(S().stageMotion));
});

ok('9 a fader’s ride is grouped as every slider’s is', () => {
  const before = S().historyUndoStack.length;
  for (let i = 0; i <= 50; i++) S().setStageMotion(0.4 + i / 100, { drag: true });
  assert.equal(S().historyUndoStack.length, before + 1);
});

ok('9b while a loop runs at STILL or below BREEZE the slow movers close it, however long it takes', () => {
  const c = createFrameClock();
  const f = createMotionFollow();
  for (const dial of [0, 0.1, 0.2]) {
    const anchor = {};
    const ms = [];
    for (let i = 0; i <= 480; i++) {
      const loopTimeMs = i * FRAME;
      const m = f.step(dial, { nowMs: loopTimeMs, dtMs: FRAME });
      const rec = c.tick({ loopTimeMs, bpm: 120, kinemeRate: 1, coast: m.pace });
      ms.push(loopedRecord(rec, { p: i / 480, seconds: 8, anchor, pace: m.pace, lostMs: m.lostMs }).loop.ms);
    }
    assert.ok(Math.abs(ms[0] - ms[480]) < 1e-6, `dial ${dial}: ${ms[0]} and ${ms[480]}`);
    if (dial === 0 && anchor.stands) assert.equal(new Set(ms).size, 1);
  }
});

ok('10 the loop reads the dial once, a take never does, and every slow mover hears it', () => {
  const read = (f) => readFileSync(new URL(`../../gl/${f}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const loop = read('liveLoop.mjs');
  assert.equal(loop.split('s.stageMotion').length, 2);
  assert.ok(loop.includes('stillRun || s.markLaw !== undefined ? MOTION_AS_MADE : motionFollow.step(s.stageMotion'));
  assert.ok(loop.includes('const coast = soundCoast * motion.pace;'));
  assert.ok(loop.includes('windCoast(ballisticsState, soundCoast, frameClock.windLost())'));
  assert.ok(loop.includes('gaitsAt(contract.kinemes, gains.breeze, movePace)'));
  const resolve = read('liveResolve.mjs');
  assert.ok(resolve.includes('round ? round.ms : (input.loopTimeMs ?? 0) - lostMs'));
  assert.ok(resolve.includes('wp.base += dSec * movePace'));
  assert.ok(read('playback.mjs').includes('markClockOf(rec.frameClock, rec.choreo)'));
});

console.log(`motionDial.selfcheck: ${n} checks passed`);
