// node src/gl/loopedClock.selfcheck.mjs
// RENDER MOVIE (#2980, HYPE's looping noise): every frame of a loop capture reads the clock round the loop, so the marks end
// exactly where they began, slow drivers go round without hurrying, and the stage's own clock is left alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameClock, loopedLife, loopedPulse, loopedRecord } from './frameClock.mjs';
import { KINEME_DRIVERS, evaluateKineme, slowSec } from '../engine/kineme.js';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { BREAK_NEVER, shiftBreak } from '../engine/motionCore/breakTrigger.js';
import { LIVE_CLOCK_LAW } from '../engine/clockLaw.mjs';
import { loopPhase, planLoopFrames } from '../hooks/useLoopCapture.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const clock = createFrameClock({ law: LIVE_CLOCK_LAW });
let rec;
for (let ms = 0; ms < 7330; ms += 16.7) rec = clock.tick({ loopTimeMs: ms, bpm: 120, kinemeRate: 1 });
const soa = {
  n: 40,
  index: Int32Array.from({ length: 40 }, (_, i) => i),
  x: new Float64Array(40),
  y: new Float64Array(40),
};
const marks = (r) => {
  const o = evaluateKineme(soa, {
    seed: 7,
    driverSec: r.motionBeats * 0.5,
    loop: r.loop,
    anchored: true,
    canvasW: 900,
    canvasH: 640,
    amounts: { breath: 1, drift: 1, pulse: 1, paletteBreath: 0.5 },
    palette: { swatches: ['#111111', '#222222', '#333333', '#444444'] },
  });
  return ['dx', 'dy', 'dScale', 'dPalette'].flatMap((k) => [...o[k]]);
};
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

ok('the lead-in and the tail show the same moments, so the dissolve blends a picture into itself', () => {
  for (const seconds of [2, 4, 7, 30]) {
    const { totalFrames: T, dissolveFrames: D, bodyFrames: B } = planLoopFrames({ seconds });
    const anchor = {};
    const at = (i) => marks(loopedRecord(rec, { p: loopPhase(i, T), seconds, anchor }));
    for (const j of [0, D >> 1, D - 1]) assert.ok(far(at(j - D), at(B + j)) < 1e-9, `${seconds}s, frame ${j}`);
    assert.equal(anchor.beats % 4, 0);
  }
});
ok('no frame of the loop jumps, the cut included, and the loop does move', () => {
  const { totalFrames: T } = planLoopFrames({ seconds: 4 });
  const anchor = {};
  const at = (i) => loopedRecord(rec, { p: loopPhase(i, T), seconds: 4, anchor });
  const slow = (r) => slowSec({ loop: r.loop });
  let steepest = 0;
  for (let i = 0; i < T; i++) steepest = Math.max(steepest, Math.abs(slow(at(i + 1)) - slow(at(i))));
  assert.ok(steepest <= 1 / 30 + 1e-9, 'never faster than its own time');
  assert.ok(far(marks(at(0)), marks(at(T >> 2))) > 0.01);
});
ok("the picture's idle breath goes round as well, from where it stood", () => {
  const anchor = {};
  assert.equal(loopedLife(12.5, { p: 0, seconds: 4, anchor }), 12.5);
  assert.ok(
    Math.abs(loopedLife(99, { p: 1, seconds: 4, anchor }) - 12.5) < 1e-12,
    'the stage going on does not move it',
  );
  assert.ok(Math.abs(loopedLife(99, { p: 0.25, seconds: 4, anchor }) - 12.5) > 0.5);
});
ok('on the stage: life drift, the warp and the drivers all close, and the marks do travel', () => {
  const stage = createLiveResolver();
  const twin = (loop) => {
    const r = createLiveResolver();
    r.restoreState(stage.snapshotState());
    const out = r.resolveLayers(input(loopedRecord(rec, loop)));
    return (Array.isArray(out) ? out : out.layers)[0].items.flatMap((it) => [it.x, it.y, it.scale * 100, it.rotation]);
  };
  const input = (frameClock) => ({
    layers: [{ id: 'L', name: 'a', visible: true, layerOpacity: 1, layerBlendMode: 'normal' }],
    activeLayerId: 'L',
    layerSnapshots: {},
    paletteId: 'bone',
    userPalettes: [],
    assetWeightOverrides: {},
    customAssets: [],
    lockedParams: {},
    scaleMul: 1,
    alphaBoost: 0,
    assetAttach: {},
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      mode: 'grid',
      count: 24,
      lifeDrift: 1,
      displacement: 40,
      kinemeBreath: 1,
      kinemeDrift: 1,
      kinemePulse: 1,
    },
    seed: 77,
    enabledAssets: { geo_circle_01: true },
    canvasW: 1600,
    canvasH: 1131,
    mixSeconds: 0,
    dtSec: 0,
    loopTimeMs: rec.loopMs,
    kinemeTime: 0,
    running: true,
    frameClock,
    markLaw: 2,
  });
  stage.resolveLayers(input(rec));
  const anchor = {};
  const at = (p) => twin({ p, seconds: 4, anchor });
  const first = at(-0.1);
  assert.ok(far(first, at(0.9)) < 1, 'the tail is the lead-in');
  assert.ok(far(at(0), at(0.3)) > 5);
  const step = (i) => far(at((i - 0.5) / 120), at((i + 0.5) / 120));
  assert.ok(step(0) < 1.3 * Math.max(step(-1), step(1)), 'nothing steps at the cut');
});
ok("the metro beats on the loop's own beats, eight in four seconds at 120", () => {
  const anchor = {};
  const at = (p) => loopedPulse(loopedRecord(rec, { p, seconds: 4, anchor }));
  for (let b = 0; b < 8; b++) {
    assert.ok(at(b / 8) > 0.54);
    assert.ok(at((b + 0.9) / 8) < 0.1);
  }
  assert.ok(Math.abs(at(-0.02) - at(0.98)) < 1e-9);
});
ok('a length too short for its tempo runs on instead of hurrying', () => {
  const slow = createFrameClock({ law: LIVE_CLOCK_LAW });
  const r = slow.tick({ loopTimeMs: 500, bpm: 60, kinemeRate: 1 });
  assert.equal(loopedRecord(r, { p: 0.5, seconds: 1, anchor: {} }), r);
  assert.ok(loopedRecord(r, { p: 0.5, seconds: 4, anchor: {} }).loop);
});
ok('a scatter under way stands as far along in the loop as on the stage', () => {
  const [out, never] = shiftBreak([11, BREAK_NEVER], 3.5 - 11.4);
  assert.ok(Math.abs(3.5 - out - 0.4) < 1e-9);
  assert.equal(never, BREAK_NEVER);
  assert.equal(shiftBreak(null, 2), null);
});
ok('without a loop nothing changes, and the stage clock is not touched', () => {
  const before = JSON.stringify(clock.last());
  assert.equal(loopedRecord(rec, null), rec);
  loopedRecord(rec, { p: 0.5, seconds: 4, anchor: {} });
  assert.equal(JSON.stringify(clock.last()), before);
  assert.equal(slowSec({ driverSec: 3.25 }), 3.25);
  assert.ok(KINEME_DRIVERS.length >= 5);
});
ok('it is wired: the capture asks for it, the frame is resolved apart from the stage, the marks read it', () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.ok(
    src('./liveLoop.mjs').includes(
      'loopedRecord(stageRec, looped && { ...looped, pace: motion.pace, lostMs: motion.lostMs })',
    ),
  );
  assert.ok(src('./liveLoop.mjs').includes('looped !== null ||'));
  const loop = src('./liveLoop.mjs');
  assert.ok(loop.includes('round.anchor.goes ??= takeFrame() === null && s.running !== false && !s.voiceMix'));
  assert.ok(loop.includes('round?.anchor.goes && takeFrame() === null && !swarming ? round : null'));
  assert.ok(loop.includes('phraseClock.at(phraseViewOf(stageRec))'), 'the stage keeps its phrases');
  assert.ok(loop.includes('breakTrigger.at(s.breakSeq, stageRec.kinemeTime)'));
  assert.equal(src('./liveResolve.mjs').split('input.frameClock?.loop,').length - 1, 3);
  assert.ok(src('../hooks/useLoopCapture.js').includes('loop: round'));
});
console.log(`loopedClock.selfcheck: ${n} checks passed`);
