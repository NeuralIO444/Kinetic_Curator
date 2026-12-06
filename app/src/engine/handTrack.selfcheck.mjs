// node src/engine/handTrack.selfcheck.mjs
// #2153 — the hand's pure geometry: a landmark set reads as a mirrored
// fingertip with a scale-relative pinch (pinch lifts the pen), junk reads
// as no hand, and the smoother folds jitter while reporting the stroke's
// own velocity — a vanished hand resets the fold instead of streaking.
import assert from 'node:assert/strict';
import {
  readHand,
  createHandSmoother,
  applyHandPress,
  HAND_MODES,
  HAND_PINCH_RATIO,
  HAND_WET_AMOUNT,
  HAND_SCENT_AMOUNT,
  HAND_PRESS_RADIUS,
} from './handTrack.mjs';
import { publishHandSample, consumeHandSample, peekHandSample, clearHandSample } from './handBus.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// A 21-landmark hand: wrist (0.5, 0.8), middle MCP (0.5, 0.55) → scale 0.25.
// Index tip and thumb tip are placed per case; the rest are inert filler.
function landmarks(indexTip, thumbTip) {
  const pts = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  pts[0] = { x: 0.5, y: 0.8 };
  pts[9] = { x: 0.5, y: 0.55 };
  pts[8] = indexTip;
  pts[4] = thumbTip;
  return pts;
}

ok('the modes are the issue\u2019s three, in its order, and the stamp amounts are stated', () => {
  assert.deepEqual([...HAND_MODES], ['wet', 'scent', 'marks']);
  assert.ok(HAND_WET_AMOUNT > 0 && HAND_SCENT_AMOUNT > 0);
  assert.ok(HAND_PINCH_RATIO > 0 && HAND_PINCH_RATIO < 1);
});

ok('an open hand reads pen-down at the mirrored fingertip', () => {
  const r = readHand(landmarks({ x: 0.4, y: 0.3 }, { x: 0.72, y: 0.62 }));
  assert.ok(r);
  assert.equal(r.penDown, true);
  assert.ok(Math.abs(r.tip.nx - 0.6) < 1e-9, 'camera x mirrors to the stage');
  assert.ok(Math.abs(r.tip.ny - 0.3) < 1e-9);
  assert.ok(r.pinchRatio > HAND_PINCH_RATIO);
});

ok('a pinch reads pen-up, at any camera distance (the ratio is scale-relative)', () => {
  const near = readHand(landmarks({ x: 0.4, y: 0.3 }, { x: 0.41, y: 0.31 }));
  assert.equal(near.penDown, false);
  // The same hand twice as far away: every coordinate halves toward the wrist's
  // neighbourhood — rebuild at half scale around (0.25, 0.4).
  const pts = landmarks({ x: 0.45, y: 0.35 }, { x: 0.455, y: 0.355 });
  pts[0] = { x: 0.25, y: 0.4 + 0.2 };
  pts[9] = { x: 0.25, y: 0.4 + 0.075 };
  pts[8] = { x: 0.25 + 0.075, y: 0.4 - 0.025 };
  pts[4] = { x: 0.25 + 0.08, y: 0.4 - 0.02 };
  const far = readHand(pts);
  assert.equal(far.penDown, false, 'pinch survives the scale change');
});

ok('junk landmark sets read as no hand', () => {
  assert.equal(readHand(null), null);
  assert.equal(readHand([]), null);
  assert.equal(readHand(landmarks({ x: NaN, y: 0.3 }, { x: 0.7, y: 0.6 })), null);
  const flat = landmarks({ x: 0.4, y: 0.3 }, { x: 0.7, y: 0.6 });
  flat[9] = flat[0]; // zero scale
  assert.equal(readHand(flat), null);
});

ok('the smoother starts where the hand is, folds toward travel, and reports its velocity', () => {
  const s = createHandSmoother();
  const a = s.push(readHand(landmarks({ x: 0.4, y: 0.3 }, { x: 0.72, y: 0.62 })), 1 / 60);
  assert.equal(a.present, true);
  assert.ok(Math.abs(a.nx - 0.6) < 1e-9 && Math.abs(a.ny - 0.3) < 1e-9, 'first sighting is exact');
  assert.equal(a.vx, 0);
  // Move the fingertip right on camera = left on the mirrored stage: nx falls.
  let last = a;
  for (let i = 0; i < 30; i++) {
    last = s.push(readHand(landmarks({ x: 0.5, y: 0.3 }, { x: 0.72, y: 0.62 })), 1 / 60);
  }
  assert.ok(last.nx < 0.55 && last.nx > 0.49, `fold travels toward the new tip (nx=${last.nx})`);
  assert.ok(last.vx < 0, 'velocity reads the mirrored travel (leftward = negative)');
});

ok('a vanished hand reports absence and the fold restarts clean', () => {
  const s = createHandSmoother();
  s.push(readHand(landmarks({ x: 0.4, y: 0.3 }, { x: 0.72, y: 0.62 })), 1 / 60);
  const gone = s.push(null, 1 / 60);
  assert.equal(gone.present, false);
  assert.equal(gone.penDown, false);
  const back = s.push(readHand(landmarks({ x: 0.9, y: 0.9 }, { x: 0.72, y: 0.62 })), 1 / 60);
  assert.ok(Math.abs(back.nx - 0.1) < 1e-9 && Math.abs(back.ny - 0.9) < 1e-9, 'no streak across the dish');
  assert.equal(back.vx, 0);
});

ok('the bus holds the latest sample, consumes once, and the peek mirrors it while fresh', () => {
  clearHandSample();
  assert.equal(consumeHandSample(), null);
  publishHandSample({ present: true, penDown: true, nx: 0.25, ny: 0.5, vx: 1, vy: -1 });
  publishHandSample({ present: true, penDown: false, nx: 0.3, ny: 0.5, vx: 0, vy: 0 });
  const peeked = peekHandSample();
  assert.equal(peeked.nx, 0.3, 'latest wins');
  assert.equal(peekHandSample(), peeked, 'peek does not consume');
  assert.equal(consumeHandSample(), peeked);
  assert.equal(consumeHandSample(), null, 'consumed is gone');
  assert.equal(peekHandSample(), peeked, 'the mirror still shows the latest hand for the ring, consumed or not');
  publishHandSample(null);
  assert.equal(consumeHandSample(), null);
  assert.equal(peekHandSample(), null, 'an absence publish darkens the mirror at once');
  publishHandSample({ present: 0, nx: 'x' });
  assert.deepEqual(consumeHandSample(), { present: false, penDown: false, nx: 0, ny: 0, vx: 0, vy: 0 });
});

ok('the press pushes living bodies along the flow, with falloff, and refuses what cannot travel', () => {
  const system = {
    n: 4,
    x: new Float64Array([500, 500 + HAND_PRESS_RADIUS, 500 + 3 * HAND_PRESS_RADIUS, 500]),
    y: new Float64Array([350, 350, 350, 350]),
    vx: new Float64Array(4),
    vy: new Float64Array(4),
    alive: new Uint8Array([1, 1, 1, 0]),
  };
  const press = { x: 500, y: 350, vx: 600, vy: -300 };
  const pushed = applyHandPress(system, press, 1 / 60);
  assert.equal(pushed, 2, 'the centre and the 1R body are pushed; 3R and the dead are not');
  assert.ok(
    Math.abs(system.vx[0] - 9) < 1e-9 && Math.abs(system.vy[0] + 4.5) < 1e-9,
    'centre takes the full flow × coupling × dt',
  );
  assert.ok(system.vx[1] > 0 && system.vx[1] < system.vx[0], 'falloff falls');
  assert.equal(system.vx[2], 0);
  assert.equal(system.vx[3], 0, 'the dead are not pushed');
  assert.equal(applyHandPress(system, { x: 500, y: 350, vx: 0, vy: 0 }, 1 / 60), 0, 'a still hand pushes nothing');
  assert.equal(applyHandPress({ n: 1 }, press, 1 / 60), 0, 'a column-less system is refused');
  assert.equal(applyHandPress(null, press, 1 / 60), 0);
});

console.log(`handTrack.selfcheck: ${n} checks passed (#2153 — the hand's geometry, pinch law, and bus)`);
