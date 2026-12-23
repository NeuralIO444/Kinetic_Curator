// gardenBreeze.selfcheck.mjs — garden law 12: GARDEN as one gentle breeze (engine/gardenBreeze.mjs).
import assert from 'node:assert/strict';
import { moveStage } from './choreo/stage.mjs';
import { BREEZE_GARDEN_LAW, IDLE_GARDEN_LAW, LIVE_GARDEN_LAW, PHRASE_BEATS, STACK_GARDEN_LAW } from './garden.js';
import {
  gardenBreezePose,
  tapGust,
  waveGust,
  weightOf,
  windOf,
  windHeading,
  BREEZE_SHIFT,
  BREEZE_LEAN,
  BREATH_SWELL,
  LOUD_LIFT,
} from './gardenBreeze.mjs';
import { createGardenCouplingState, gardenCouplingFrame } from './gardenCouplings.mjs';
import { createGardenStill } from './gardenStill.mjs';
import { createGardenJudge, scoreGardenMotion, travelOf } from './gardenJudge.mjs';
import { tagGardenMotion } from './gardenTrails.mjs';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { CANON_BREEZE } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`ok ${name}`);
};
const W = 1000;
const H = 700;
const SPB = 0.5; // 120
const marks = Array.from({ length: 66 }, (_, i) => ({
  key: `m${i}`,
  style: CANON_STYLE_IDS[i % CANON_STYLE_IDS.length],
  x: 60 + ((i % 11) / 10) * 880,
  y: 60 + (Math.floor(i / 11) / 5) * 580,
  scale: 0.25 + (i % 5) * 0.3,
  rotation: 10,
  alpha: 80,
}));
const opts = (over = {}) => ({
  seed: 77,
  W,
  H,
  styleOf: (it) => it.style,
  secPerBeat: SPB,
  law: lawFor(LIVE_MOTION_LAW),
  gardenLaw: BREEZE_GARDEN_LAW,
  ...over,
});
const at = (t, over) => moveStage(marks, opts({ t, ...over }));
const off = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

ok('the stage runs it, and it starts from the placed picture', () => {
  assert.ok(LIVE_GARDEN_LAW >= BREEZE_GARDEN_LAW);
  assert.equal(at(0), marks);
  assert.ok(at(0.05).every((m, i) => off(m, marks[i]) < 0.01));
  assert.deepEqual(at(100), at(100));
});

ok(
  'gentle: a few pixels and a few degrees, slowly, at any tempo; the size, the shape and the opacity are left alone',
  () => {
    for (const spb of [1, 0.5, 0.25]) {
      const step = 1 / 30 / spb; // a thirtieth of a second in beats
      let before = null;
      let far = 0;
      let fast = 0;
      let turn = 0;
      for (let t = 0; t < 12 * PHRASE_BEATS; t += step) {
        const now = at(t, { secPerBeat: spb });
        now.forEach((m, i) => {
          far = Math.max(far, off(m, marks[i]));
          turn = Math.max(turn, Math.abs(m.rotation - 10));
          if (before) fast = Math.max(fast, off(m, before[i]) * 30);
          assert.equal(m.scale, marks[i].scale);
          assert.equal(m.alpha, marks[i].alpha);
        });
        before = now;
      }
      assert.ok(far > 3 && far < 0.015 * H, `travel ${far}`);
      assert.ok(turn > 2 && turn < 6, `turn ${turn}`);
      assert.ok(fast < 8 / spb / 2, `speed ${fast} px/s at ${60 / spb}`); // under 8 px/s at 120
    }
  },
);

ok('no layout is left behind: over ten minutes no mark is ever carried off its place', () => {
  for (let t = 0; t < 1200; t += 3.7) at(t).forEach((m, i) => assert.ok(off(m, marks[i]) < 12));
  // the same stage under law 11 carries marks hundreds of pixels off
  let far = 0;
  for (let t = 0; t < 400; t += 1.3)
    at(t, { gardenLaw: STACK_GARDEN_LAW }).forEach((m, i) => (far = Math.max(far, off(m, marks[i]))));
  assert.ok(far > 200, `law 11 is untouched: ${far}`);
});

ok('one wind: neighbours lean together, far marks at another moment', () => {
  const lean = (px, t) =>
    gardenBreezePose(t, { wind: windOf(5), px, py: 0, weight: 0, key: 'k', amp: 1, unitPx: H }).dRot;
  let near = 0;
  let far = 0;
  for (let t = 20; t < 400; t += 1) {
    near += Math.abs(lean(0, t) - lean(0.05, t));
    far += Math.abs(lean(0, t) - lean(0.8, t));
  }
  assert.ok(far > near * 5, `${near} ${far}`);
});

ok('the wind keeps blowing mostly sideways, turns slowly, and differs by seed', () => {
  for (const seed of [1, 2, 77]) {
    const w = windOf(seed);
    for (let t = 0; t < 3000; t += 5) {
      assert.ok(Math.abs(Math.cos(windHeading(w, t))) > 0.7);
      assert.ok(Math.abs(windHeading(w, t + 1) - windHeading(w, t)) < 0.02);
    }
  }
  assert.notDeepEqual(windOf(1), windOf(2));
});

ok('size is weight: a big mark answers later and leans less', () => {
  assert.ok(weightOf(0.4) === 0 && weightOf(2) === 1);
  // a sound that swells every mark alike changes no mark's place or lean
  const loud = moveStage(
    marks.map((m) => ({ ...m, scale: m.scale * 1.45 })),
    opts({ t: 60 }),
  );
  at(60).forEach((m, i) => assert.ok(off(m, loud[i]) < 1e-9 && Math.abs(m.rotation - loud[i].rotation) < 1e-9));
  const o = { wind: windOf(9), px: 0.1, py: 0.1, key: 'k', amp: 1, unitPx: H };
  let small = 0;
  let big = 0;
  for (let t = 20; t < 600; t++) {
    small = Math.max(small, Math.abs(gardenBreezePose(t, { ...o, weight: 0 }).dRot));
    big = Math.max(big, Math.abs(gardenBreezePose(t, { ...o, weight: 1 }).dRot));
  }
  assert.ok(small <= BREEZE_LEAN && big < small * 0.6);
});

ok('a style sways a little more or less, never faster; a mark of no style feels the wind too', () => {
  for (const s of CANON_STYLE_IDS) assert.ok(CANON_BREEZE[s] >= 0.8 && CANON_BREEZE[s] <= 1.2);
  const [m] = moveStage([{ ...marks[0], style: null }], opts({ t: 60 }));
  assert.ok(m !== marks[0] && Number.isFinite(m.x) && m.rotation !== 10);
});

ok('a tap is a soft gust, a passing centre wave too, and both die away', () => {
  const o = { wind: windOf(9), px: 0, py: 0, weight: 0, key: 'k', amp: 1, unitPx: H };
  const plain = gardenBreezePose(50, o);
  const tapped = gardenBreezePose(50, { ...o, swell: 1 });
  assert.ok(Math.abs(tapped.dRot / plain.dRot - 1.35) < 1e-9);
  assert.ok(tapGust(0) === 0 && Math.abs(tapGust(1.5) - 1) < 1e-9 && tapGust(3) === 0);
  assert.equal(waveGust(0), 0);
  assert.equal(waveGust(2), 1);
  assert.equal(waveGust(11), 0);
  assert.deepEqual(gardenBreezePose(50, { ...o, shiftBeats: 30 }), plain);
});

ok('a tap every bar stays gentle', () => {
  for (const [amp, most] of [
    [1, 28],
    [0.5, 14],
  ]) {
    const o = { wind: windOf(9), px: 0, py: 0, weight: 0, key: 'k', amp, gain: 1.2, unitPx: H };
    let before = null;
    let fast = 0;
    for (let t = 30; t < 400; t += 1 / 30) {
      const p = gardenBreezePose(t, { ...o, swell: tapGust(t % 4) });
      if (before) fast = Math.max(fast, Math.hypot(p.dx - before.dx, p.dy - before.dy) * 60);
      before = p;
    }
    assert.ok(fast < most, `${fast} px/s`);
    console.log(`   a tap: ${fast.toFixed(1)} px/s at amplitude ${amp}`);
  }
});

ok('under the couplings: a centre wave never jumps a mark, and the wind alone draws no trail and no bloom', () => {
  const state = createGardenCouplingState();
  const waves = [{ at: 40.5, spanBeats: 4 }];
  let before = null;
  for (let t = 30; t < 70; t += 1 / 15) {
    const couplings = gardenCouplingFrame(state, {
      t,
      layerId: 'L',
      items: marks,
      W,
      H,
      law: lawFor(LIVE_MOTION_LAW),
      secPerBeat: SPB,
      waves: t >= 40.5 ? waves : [],
      lookBack: true,
    });
    const o = opts({ t, couplings });
    const now = moveStage(marks, o);
    if (before) now.forEach((m, i) => assert.ok(off(m, before[i]) < 1, `${off(m, before[i])} at ${t}`));
    before = now;
    assert.ok(tagGardenMotion(marks, now, { ...o, trailsLaw: 6 }).every((m) => !m.gardenTrail && !m.gardenBloom));
  }
});

ok('the judge reads the breeze, not the waves it replaced: it is never clutter', () => {
  const ctx = {
    seed: 77,
    gardenLaw: 2,
    stackLaw: BREEZE_GARDEN_LAW,
    unitPx: H,
    secPerBeat: SPB,
    law: lawFor(LIVE_MOTION_LAW),
  };
  const shape = { amp: 1, families: ['oscillate'] };
  const read = marks.map((m) => ({
    style: m.style,
    role: 'ground',
    travel: travelOf({ style: m.style, amp: 1 }, 3, shape, ctx),
  }));
  assert.ok(read[0].travel > BREEZE_SHIFT && scoreGardenMotion(read).pass);
});

ok('a phrase the room stands down eases to rest and back, with no step', () => {
  const judge = createGardenJudge();
  const room = createGardenStill();
  let before = null;
  let still = 0;
  for (let t = 1; t < 5 * PHRASE_BEATS; t += 1 / 15) {
    if (Math.abs(t - 20) < 0.03) room.request(); // the next phrase, as the room asks for it
    const { gardenStill } = room.input(t);
    const now = at(t, { judge: judge.frame({ t, still: gardenStill }).layer('L') });
    if (before) now.forEach((m, i) => assert.ok(off(m, before[i]) < 1));
    if (now.every((m, i) => off(m, marks[i]) === 0)) still++;
    before = now;
  }
  assert.ok(still > 100, `${still}`);
});

const HOME = { breath: 0.3, drift: 0.25, life: 0.35, share: 1 };
const idleAt = (t, idle = {}, over = {}) => at(t, { gardenLaw: IDLE_GARDEN_LAW, idle: { ...HOME, ...idle }, ...over });
const reach = (read, idle, over) => {
  let most = 0;
  for (let t = 20; t < 120; t += 1.3)
    idleAt(t, idle, over).forEach((m, i) => (most = Math.max(most, read(m, marks[i]))));
  return most;
};
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const turnOf = (m, was) => Math.abs(m.rotation - was.rotation);
const swellOf = (m, was) => Math.abs(m.scale / was.scale - 1);

ok('law 13, the dials at home and no sound: the breeze Matt approved, with a small breath on it', () => {
  for (const t of [0.5, 7, 41.3, 200])
    idleAt(t).forEach((m, i) => {
      const was = at(t)[i];
      near(m.x, was.x);
      near(m.y, was.y);
      near(m.rotation, was.rotation);
    });
  assert.ok(reach(swellOf) > 0.01 && reach(swellOf) < BREATH_SWELL * 0.4);
  assert.deepEqual(idleAt(0), marks);
});

ok('DRIFT is how far, BREATH how much a mark swells, LIFE how much each goes its own way: each one alone', () => {
  assert.equal(reach(off, { drift: 0 }), 0);
  assert.ok(reach(turnOf, { drift: 0 }) > 3, 'it still leans');
  near(reach(off, { drift: 0.5 }) / reach(off), 2, 0.02);
  assert.equal(reach(swellOf, { breath: 0 }), 0);
  assert.ok(reach(swellOf, { breath: 1 }) > 3 * reach(swellOf));
  // two equal marks on one spot: with LIFE at 0 they move as one
  const pair = ['a', 'b'].map((key) => ({ ...marks[3], key }));
  const apart = (life) => {
    let most = 0;
    for (let t = 20; t < 80; t += 1.7) {
      const [a, b] = moveStage(pair, opts({ t, gardenLaw: IDLE_GARDEN_LAW, idle: { ...HOME, life } }));
      most = Math.max(most, off(a, b));
    }
    return most;
  };
  assert.equal(apart(0), 0);
  assert.ok(apart(1) > apart(0.35) && apart(0.35) > 0);
});

ok('loudness lifts the wind: further, never faster; a calmed layer leans less; a mark told to hold still does', () => {
  const loud = { choreo: { loud: 1 } };
  near(reach(off, {}, loud) / reach(off), 1 + LOUD_LIFT, 1e-6);
  for (const t of [30, 47.1]) {
    const quiet = idleAt(t);
    idleAt(t, {}, loud).forEach((m, i) => near(m.x - marks[i].x, (quiet[i].x - marks[i].x) * (1 + LOUD_LIFT), 1e-6));
  }
  near(reach(turnOf, { share: 0.5 }) / reach(turnOf), 0.5, 1e-6);
  near(reach(off, { share: 0.5 }) / reach(off), 0.5, 1e-6);
  near(reach(swellOf, { share: 0.5 }) / reach(swellOf), 0.5, 1e-6);
  const held = marks.map((m, i) => ({ ...m, assetId: i % 2 ? 'x' : 'y' }));
  const now = moveStage(held, opts({ t: 33, gardenLaw: IDLE_GARDEN_LAW, idle: { ...HOME, still: new Set(['x']) } }));
  now.forEach((m, i) => assert.equal(m === held[i], i % 2 === 1));
});

ok('everything up at once stays gentle in time: no mark jumps between two frames', () => {
  let before = null;
  for (let t = 1; t < 90; t += 1 / 30) {
    const now = idleAt(t, { drift: 1, breath: 1, life: 1 }, { choreo: { loud: 1 } });
    if (before)
      now.forEach((m, i) => assert.ok(off(m, before[i]) < 3 && Math.abs(m.scale / before[i].scale - 1) < 0.01));
    before = now;
  }
});

console.log(`gardenBreeze.selfcheck: ${n} groups ok`);
