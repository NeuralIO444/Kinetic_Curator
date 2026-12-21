// node src/engine/gaitTempo.selfcheck.mjs
// Beat clock BC0 (#2812) — a tempo change bends the gait's future and never jumps its past.
//   The bug: gaitBeatTime was driverSec × bpm / 60, so a tap (120 → 122 BPM at 601 s) re-scaled the whole history and the
//   gait beat moved 1202.74 → 1222.79 in one frame. The fix: every wearer reads the INTEGRATED beat — the frame clock's
//   `beatPos` (gl/frameClock.mjs, the record that rides the resolver input and so a take).
//
//   contrast    the old formula jumps across the tempo change; the integrated beat does not (the numbers of the issue)
//   wearers     gaitStage (constructs), creatureGait (creatures / beasts) and cultureGait (the CULTURE world) are each
//               continuous in POSE across a tempo change, to the baseline's own frame-to-frame step — and the old path of
//               the first two is shown to jump, so the test can fail
//   seam        gaitContractFields reads the record's gait beat (gaitBeatOf: v0 beatPos, v1 motionBeats); the resolver's gaitStageOptionsFor call passes it
//   old takes   no frame-clock record / no beatPos → exactly driverSec × bpm / 60 (a take recorded before replays as recorded)
//   fades       gaitBlend still eases over one beat (its own clock is untouched)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameClock } from '../gl/frameClock.mjs';
import { gaitBeatTime, GAIT_DEFAULT_BPM } from './gait.js';
import { gaitStageOptionsFor } from './gaitStage.js';
import { wearCreatureGait, sanitizeGaitWorn, gaitContractFields } from './creatureGait.mjs';
import { cultureGaitPose } from './cultureGait.mjs';
import { createGaitBlend } from './gaitBlend.js';
import { gaitInputStamp } from './gaitAssign.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// a drift gait: the root wanders, the leaf follows by its depth lag (cascade) — both read the beat time
const GAIT = {
  roles: { root: { drivers: [{ id: 'drift', amount: 0.6 }] }, leaf: { drivers: [{ id: 'drift', amount: 0.6 }] } },
  cascade: 8, // a long follow-through: the leaf lags the root by 8 beats, so a re-scaled beat shows in the pose
};
const FPS = 60;
const T0 = 599; // seconds into the show
const CHANGE_AT = 601; // the tap
const SECS = 4;

/** The frames of a take: the frame clock's record, the driver clock (kinemeRate 1) and the tempo at each frame. */
function frames(bpmAt) {
  const clock = createFrameClock();
  const out = [];
  for (let f = 0; f <= SECS * FPS; f++) {
    const sec = T0 + f / FPS;
    const bpm = bpmAt(sec);
    const rec = clock.tick({ loopTimeMs: sec * 1000, bpm, kinemeRate: 1 });
    out.push({ sec, bpm, driverSec: sec, rec });
  }
  return out;
}
const steady = frames(() => 120);
const tapped = frames((sec) => (sec < CHANGE_AT ? 120 : 122));
const tapIndex = tapped.findIndex((fr) => fr.bpm === 122);

const marks = [
  { assetId: 'T', x: 100, y: 100, rotation: 0, scale: 1 },
  { assetId: 'T', x: 140, y: 100, rotation: 0, scale: 1 },
];
const pieces = [
  { id: 'n0', parent: null, depth: 0 },
  { id: 'n1', parent: 'n0', depth: 1 },
];
const flat = (poses) => poses.flatMap((p) => [p.x, p.y, p.scale]);
const maxStep = (seq, from = 0, to = seq.length - 1) => {
  let m = 0;
  for (let i = Math.max(1, from); i <= to; i++)
    for (let k = 0; k < seq[i].length; k++) m = Math.max(m, Math.abs(seq[i][k] - seq[i - 1][k]));
  return m;
};

// pose of each wearer at a frame; `useBeatPos` false = the old path (no frame-clock record)
const stageAt = (fr, useBeatPos) => {
  const worn = new Map([['T', { gait: GAIT, bpm: fr.bpm }]]);
  const opts = gaitStageOptionsFor(worn, {
    driverSec: fr.driverSec,
    ...(useBeatPos ? { beatPos: fr.rec.beatPos } : {}),
    seed: 7,
    canvasW: 1000,
    canvasH: 700,
  });
  return flat(opts.pose(marks, pieces, { assetId: 'T', key: 'a' }, 3));
};
const creatureAt = (fr, useBeatPos) => {
  const wear = sanitizeGaitWorn({
    worn: new Map([['T', { gait: GAIT, bpm: fr.bpm }]]),
    driverSec: fr.driverSec,
    ...(useBeatPos ? { beatPos: fr.rec.beatPos } : {}),
    canvasW: 1000,
    canvasH: 700,
  });
  const nodes = [
    { inst: { asset: 'T', x: 100, y: 100, scaleX: 1, scaleY: 1 }, id: 'r', parent: null },
    { inst: { asset: 'b', x: 140, y: 100, scaleX: 1, scaleY: 1 }, id: 'k', parent: 'r' },
  ];
  const out = wearCreatureGait(nodes, { asset: 'T', key: 'x' }, wear, 7);
  return out.flatMap((i) => [i.x, i.y, i.scaleX]);
};
const seq = (list, fn, useBeatPos) => list.map((fr) => fn(fr, useBeatPos));

ok('contrast: the old formula jumps at the tap; the integrated beat does not (the issue’s numbers)', () => {
  // the issue: 120 → 122 BPM at 601 s moves the gait beat 1202.74 → 1222.79 in one frame (a ~20-beat jump)
  const before = gaitBeatTime({ bpm: 120, driverSec: 601 });
  const after = gaitBeatTime({ bpm: 122, driverSec: 601 + 1 / 60 });
  assert.ok(after - before > 19, `old jump ${after - before}`);
  const beats = tapped.map((fr) => fr.rec.beatPos);
  let step = 0;
  for (let i = 1; i < beats.length; i++) step = Math.max(step, Math.abs(beats[i] - beats[i - 1]));
  assert.ok(step < 0.04, `the integrated beat moves by a frame's worth (${step})`);
  assert.ok(tapIndex > 0, 'the fixture taps mid-run');
});

const wearers = [
  ['gaitStage', stageAt],
  ['creatureGait', creatureAt],
];
for (const [name, at] of wearers) {
  ok(`${name}: the pose is continuous across a tempo change; the old path jumped`, () => {
    const base = maxStep(seq(steady, at, true));
    assert.ok(base > 0, `${name}: the gait moves (baseline step ${base})`);
    const span = [tapIndex - 3, tapIndex + 3];
    const fixed = maxStep(seq(tapped, at, true), ...span);
    // a tempo change bends the rate by 1.7%: the step at the tap is the baseline's own, to a tight tolerance
    assert.ok(fixed <= base * 1.05 + 1e-9, `${name}: step at the tap ${fixed} vs steady ${base}`);
    const old = maxStep(seq(tapped, at, false), ...span);
    assert.ok(old > base * 1.4, `${name}: the old path jumps (${old} vs steady ${base})`);
  });
}

ok('cultureGait: the world integrates its own beats, so its pose is continuous across a tempo change', () => {
  const src = readFileSync(new URL('./cultureGait.mjs', import.meta.url), 'utf8');
  assert.ok(
    /g\.beats \+= \(g\.room\.bpm \/ 60\) \* CULTURE_GAIT_STEP_S/.test(src),
    'beats accumulate: the past is never re-scaled',
  );
  assert.ok(/beatTime: g\.beats,/.test(src), 'the pose reads the accumulated beats');
  assert.ok(!/gaitBeatTime\(/.test(src.replace(/\/\/.*$/gm, '')), 'the adapter has no driverSec × bpm path');
  const tree = {
    nodes: [
      { id: 'a', parent: -1, depth: 0 },
      { id: 'b', parent: 0, depth: 1 },
    ],
    maxDepth: 1,
  };
  const run = (bpmAt) => {
    let beats = 1200;
    const poses = [];
    for (let f = 0; f < 240; f++) {
      beats += (bpmAt(f) / 60) * (1 / FPS);
      const p = cultureGaitPose(marks, tree, GAIT, {
        beatTime: beats,
        wearerSeed: 5,
        seed: 7,
        slot: 0,
        canvasW: 1000,
        canvasH: 700,
      });
      poses.push(p.flatMap((q) => [q.dx, q.dy, q.sx]));
    }
    return poses;
  };
  const base = maxStep(
    run(() => 120),
    117,
    123,
  );
  assert.ok(base > 0, 'the gait moves');
  assert.ok(
    maxStep(
      run((f) => (f < 120 ? 120 : 122)),
      117,
      123,
    ) <=
      base * 1.05 + 1e-9,
    'no jump at the tempo change',
  );
});

ok('seam: gaitContractFields reads input.frameClock.beatPos; the resolver passes it to the stage', () => {
  const stamp = gaitInputStamp({ T: { gaitId: 'x' } }, 120);
  // no fold step → no fields (unchanged); the beatPos rides only when the record stands
  assert.deepEqual(gaitContractFields({ constructPieces: true, gaits: stamp }), {});
  const src = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(
    /gaitStageOptionsFor\(gaitWorn, \{\s+driverSec,\s+beatPos: gaitBeatOf\(input\.frameClock\),/.test(src),
    'the resolver passes beatPos',
  );
  const cg = readFileSync(new URL('./creatureGait.mjs', import.meta.url), 'utf8');
  assert.ok(/gaitBeatOf\(input\.frameClock\)/.test(cg), 'the contract field carries the gait beat (BC2a: gaitBeatOf)');
  assert.equal(sanitizeGaitWorn({ worn: new Map([['T', { gait: GAIT, bpm: 120 }]]), beatPos: 12.5 }).beatPos, 12.5);
  assert.equal(sanitizeGaitWorn({ worn: new Map([['T', { gait: GAIT, bpm: 120 }]]), beatPos: NaN }).beatPos, null);
});

ok('old takes: no record / no beatPos → driverSec × bpm / 60, byte for byte as before', () => {
  for (const [bpm, sec] of [
    [120, 601],
    [122, 12.5],
    [null, 3.25],
    [0, 8],
  ]) {
    const tempo = bpm > 0 ? bpm : GAIT_DEFAULT_BPM;
    for (const beatPos of [undefined, null, NaN, 'x']) {
      assert.equal(gaitBeatTime({ beatPos, bpm, driverSec: sec }), sec * (tempo / 60));
    }
  }
  // the stage and the creature wearer pose identically with the record absent or its beatPos non-finite
  const fr = tapped[tapIndex + 5];
  assert.deepEqual(stageAt(fr, false), stageAt({ ...fr, rec: { beatPos: NaN } }, true) /* NaN → fallback */);
  assert.deepEqual(creatureAt(fr, false), creatureAt({ ...fr, rec: { beatPos: undefined } }, true));
});

ok('fades: a gait swap still eases over one beat (the blend’s own clock)', () => {
  const blend = createGaitBlend();
  const stamp = gaitInputStamp({ T: { gaitId: 'x' } }, 120);
  const a = blend.step(undefined, 10);
  assert.equal(a, null);
  blend.step(stamp, 10);
  // one beat at 120 BPM is 0.5 s; the blend is on driverSec × its stamped tempo, not on the wearer's pose clock
  const bsrc = readFileSync(new URL('./gaitBlend.js', import.meta.url), 'utf8');
  assert.ok(/const beatAt = \(driverSec, bpm\) =>/.test(bsrc), 'the fade counts its own beats');
  assert.ok(!/beatPos/.test(bsrc), 'the blend never reads the pose clock');
});

console.log(`gaitTempo.selfcheck: ${n} checks ok`);
