// node src/engine/cultureClock.selfcheck.mjs
// Beat clock BC6 (#2818) — CULTURE on the loop clock: HOLD, the catch-up cap, the stamped inputs, replay, and the law.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CULTURE_CATCHUP_MAX_STEPS,
  cultureOnLoopClock,
  noteCultureRoom,
  cultureFrameStamp,
  stepCultureFrame,
  feedCultureFrame,
  bornCultureWorld,
  replayCultureFrame,
} from './cultureClock.mjs';
import { createCultureWorld, castCultureTake, cultureWorldHash, standingCultureWorld } from './cultureWorld.mjs';
import { CULTURE_TAKE_SHEET } from './cultureLab.mjs';
import { CULTURE_LOOP_LAW, LIVE_CLOCK_LAW, clockLawStamp, checkClockLawStamp, isClockLawVersion } from './clockLaw.mjs';
import { encode, decode } from './kernel/replay/inputLog.js';
import { runCultureShell } from '../hooks/useCultureWorld.js';
import { Events } from '../composition/eventBus.js';

let checks = 0;
const ok = (name) => console.log(`  ok ${++checks} — ${name}`);
const born = (seed = 7) => {
  const w = createCultureWorld({ seed });
  castCultureTake(w, CULTURE_TAKE_SHEET);
  return w;
};
const L = CULTURE_LOOP_LAW;
const frame = (o = {}) => ({ dtSec: 1 / 60, law: L, ...o });

// A — the law: live, and older laws get no stamp and no step.
{
  assert.ok(isClockLawVersion(L) && L <= LIVE_CLOCK_LAW);
  assert.deepEqual(clockLawStamp(L), { clockLaw: L });
  assert.equal(checkClockLawStamp(L), L);
  assert.equal(cultureOnLoopClock(), true, 'the live law runs the dish on the loop clock');
  const w = born();
  const before = cultureWorldHash(w);
  for (let law = 0; law < L; law++) assert.equal(feedCultureFrame(w, frame({ law })), null, `law ${law}`);
  assert.equal(cultureWorldHash(w), before);
  assert.equal(feedCultureFrame(w, { dtSec: 1 / 60 }).culture.dtS, 1 / 60, 'no law named = the live law');
  assert.equal(feedCultureFrame(null, frame()), null, 'gate off: no world, no key');
  const loop = readFileSync(new URL('../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('held: !cells || frozenOf(s) || !s.running,'), 'the loop feeds the dish');
  assert.ok(
    loop.indexOf('feedCultureFrame(standingCultureWorld()') < loop.indexOf('...culture,'),
    'and stamps the input',
  );
  ok('law: live and stampable; older laws and a gate-off stage add no input key and step nothing');
}

// B — HOLD.
{
  const w = born();
  for (let i = 0; i < 10; i++) feedCultureFrame(w, frame());
  assert.equal(w.step, 20, '60 fps = 2 steps per frame');
  const at = cultureWorldHash(w);
  for (let i = 0; i < 600; i++) assert.equal(feedCultureFrame(w, frame({ held: true })).culture.dtS, 0);
  for (const dtSec of [0, -1, NaN]) assert.equal(feedCultureFrame(w, frame({ dtSec })).culture.dtS, 0);
  assert.equal(cultureWorldHash(w), at, 'held frames move nothing');
  feedCultureFrame(w, frame());
  assert.equal(w.step, 22, 'and the release resumes with one frame, not the hold');
  ok('HOLD: held frames step nothing and owe nothing on release');
}

// C — the catch-up cap.
{
  const w = born();
  assert.equal(CULTURE_CATCHUP_MAX_STEPS, 4);
  assert.equal(stepCultureFrame(w, cultureFrameStamp(w, frame({ dtSec: 5.001 }))), 4);
  assert.equal(w.step, 4);
  assert.equal(w.droppedSteps, 596, '5 s = 600 steps: 4 run, 596 counted as dropped');
  assert.ok(w.accS < 1 / 120, 'no debt carried');
  const s = born();
  for (let i = 0; i < 30; i++) feedCultureFrame(s, frame({ dtSec: 1 / 30 }));
  assert.ok(s.step >= 119 && s.step <= 120 && s.droppedSteps === 0, 'at 30 fps the dish keeps time');
  ok('cap: 4 steps per frame, the rest counted and dropped; 30 fps drops nothing');
}

// D — the room reaches the world only through the frame's stamp.
{
  const w = born();
  noteCultureRoom(w, { energy: 'high', silent: 0, bpm: 140 });
  assert.equal(w.gait.room.energy, null, 'hearing it does not touch the world');
  const stamp = feedCultureFrame(w, frame()).culture;
  assert.deepEqual(stamp.room, { energy: 'high', silent: 0, bpm: 140 });
  assert.deepEqual(w.gait.room, stamp.room);
  assert.throws(() => noteCultureRoom(w, { energy: 'loud', bpm: 120 }), /room energy/);
  ok('room: noted by the bridge, applied by the stamp, refused when malformed');
}

// E — replay: the same stamps on a world born the same give the same hash, through the input log's codec.
{
  const live = born();
  const stamps = [];
  for (let i = 0; i < 240; i++) {
    if (i === 30) noteCultureRoom(live, { energy: 'mid', silent: 0, bpm: 128 });
    if (i === 150) noteCultureRoom(live, { energy: 'mid', silent: 1, bpm: 128 });
    live.readRock = i >= 60 && i < 120 ? () => ({ x: 900, y: 500, dial: 0.8, radius: 120 }) : () => null;
    const dtSec = [1 / 60, 1 / 30, 1 / 120, 0.05][i % 4];
    stamps.push(encode(feedCultureFrame(live, frame({ dtSec, held: i >= 90 && i < 100 })).culture));
  }
  const replay = born();
  for (const s of JSON.parse(JSON.stringify(stamps))) stepCultureFrame(replay, decode(s));
  assert.equal(cultureWorldHash(replay), cultureWorldHash(live));
  const deaf = born();
  for (const s of stamps) stepCultureFrame(deaf, { ...decode(s), rock: null });
  assert.notEqual(cultureWorldHash(deaf), cultureWorldHash(live), 'the rock is part of what the stamp carries');
  ok('replay: recorded stamps rebuild the dish hash for hash (dt, HOLD, room, rock)');
}

// F — the shell under the loop law: no rAF, the bridge only notes, the rock reader is handed to the loop.
{
  const heard = new Map();
  const rock = () => ({ x: 1, y: 2, dial: 1, radius: 3 });
  let requests = 0;
  const host = {
    law: L,
    rock,
    listen: (ev, fn) => (heard.set(ev, fn), () => heard.delete(ev)),
    requestAnimationFrame: () => ++requests,
    cancelAnimationFrame: () => assert.fail('no frame to cancel'),
  };
  const stop = runCultureShell(true, 7, host);
  const w = standingCultureWorld();
  assert.equal(requests, 0, 'no rAF of its own');
  assert.equal(w.readRock, rock);
  heard.get(Events.AUDIO_ENERGY)({ level: 'low' });
  assert.equal(w.gait.room.energy, null);
  assert.equal(w.heard.energy, 'low');
  assert.equal(w.step, 0);
  stop();
  assert.equal(standingCultureWorld(), null);
  assert.equal(heard.size, 0);
  ok('shell under the loop law: no rAF, room noted, rock reader handed over, cleanup whole');
}

// G — #2959: a take that starts on a dish already running rebuilds that dish from its own stamps.
{
  const live = born(11);
  live.readRock = () => null;
  noteCultureRoom(live, { energy: 'mid', silent: 0, bpm: 128 });
  for (let i = 0; i < 90; i++) feedCultureFrame(live, frame({ dtSec: [1 / 60, 1 / 30][i % 2] }));
  const old = cultureWorldHash(live);
  const { readRock } = live;
  const bodies = live.bodies;
  const stamps = [];
  for (let i = 0; i < 120; i++)
    stamps.push(
      encode(feedCultureFrame(live, frame({ dtSec: [1 / 60, 1 / 120][i % 2], takeStarts: i === 0 })).culture),
    );
  assert.notEqual(live.bodies, bodies, 'the dish began again');
  assert.equal(live.readRock, readRock, 'and kept what the shell handed it');
  assert.equal(live.heard.bpm, 128);
  const played = JSON.parse(JSON.stringify(stamps)).map(decode);
  assert.deepEqual(played[0].born, { seed: 11, motionLaw: 0 });
  assert.equal(played.filter((s) => s.born).length, 1, 'one birth, on the first frame only');
  let replay = null;
  for (const s of played) replay = replayCultureFrame(replay, s);
  assert.equal(cultureWorldHash(replay), cultureWorldHash(live), 'the take rebuilds its dish, hash for hash');
  assert.notEqual(cultureWorldHash(live), old);

  // a dish born again mid-take (a new seed stands a new world) tells its own birth
  const next = bornCultureWorld({ seed: 12, motionLaw: 1 });
  for (let i = 0; i < 30; i++)
    replay = replayCultureFrame(replay, decode(encode(feedCultureFrame(next, frame()).culture)));
  assert.equal(replay.seed, 12);
  assert.equal(cultureWorldHash(replay), cultureWorldHash(next));

  // a capture that began mid-session has no birth, and does not pretend to one
  assert.equal(replayCultureFrame(null, played[5]), null);
  // the same take start under an older law touches nothing
  const older = born(11);
  feedCultureFrame(older, frame());
  const at = cultureWorldHash(older);
  assert.equal(feedCultureFrame(older, frame({ law: L - 1, takeStarts: true })), null);
  assert.equal(cultureWorldHash(older), at);
  const loop = readFileSync(new URL('../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('takeStarts: isRecordingPerformance() && performanceFrames() === 0,'));
  ok('take: it casts its dish fresh and its stamps alone rebuild it, a new seed mid-take included');
}

console.log(`cultureClock.selfcheck: ${checks}/7 groups OK`);
