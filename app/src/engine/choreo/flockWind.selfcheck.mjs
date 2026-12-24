// flockWind.selfcheck.mjs — the wind on flocks and on the creatures of the dish (#3060, step 6; garden law 14).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ParticleSystem } from '../particles.js';
import { hoverPose, wingTimeMs } from '../creature.js';
import { checkGardenStamp, FLOCK_GARDEN_LAW, LIVE_GARDEN_LAW } from '../garden.js';
import { createFrameClock, loopedRecord } from '../../gl/frameClock.mjs';
import { carryFlock, creatureInWind, FLOCK_CARRY_LIMIT } from './flockWind.mjs';

let checks = 0;
const check = (name, fn) => {
  fn();
  checks++;
  console.log(`  ok ${name}`);
};
const [W, H] = [1000, 700];
const wind = (over = {}) => ({
  t: 40,
  secPerBeat: 0.5,
  seed: 7,
  W,
  H,
  drift: 0.5,
  breath: 0.3,
  life: 0.35,
  loud: 0,
  gain: 1,
  ...over,
});
const flock = (n = 40) => {
  const s = new ParticleSystem();
  s.init(n, W, H, [{ id: 'a', type: 'mark' }], { swatches: ['#fff'] }, 7);
  return s;
};
/** The flock's middle, side to side, while nothing but the air moves it for `beats`. */
function ride(over, beats = 160, dt = 1 / 60) {
  const s = flock();
  s.x.fill(W / 2);
  s.y.fill(H / 2);
  const mids = [];
  let fastest = 0;
  for (let t = 0; t < beats; t += dt / (over.secPerBeat ?? 0.5)) {
    const was = s.x[0];
    carryFlock(s, wind({ ...over, t: 16 + t }), dt);
    fastest = Math.max(fastest, Math.abs(s.x[0] - was));
    mids.push(s.x.slice(0, s.n).reduce((a, b) => a + b) / s.n - W / 2);
  }
  return { reach: Math.max(...mids) - Math.min(...mids), fastest };
}

check('it carries the flock out and back, and leaves it near where it was', () => {
  const r = ride({});
  assert.ok(r.reach > 25 && r.reach < 160, `side to side ${r.reach.toFixed(1)} px`);
  // a travelling wave always carries a floating thing on a little; next to a flock's own flight it must be nothing
  const perSecond = ride({}, 1600).reach / 800;
  assert.ok(perSecond < 1.5, `${perSecond.toFixed(2)} px a second for good`);
  assert.ok(r.fastest < 1.2, `never faster than a slow drift: ${r.fastest.toFixed(2)} px a frame`);
});

check('DRIFT is how far, loudness lifts it, and a level of 0 is no wind', () => {
  const calm = ride({ drift: 0.25 }).reach;
  assert.ok(ride({ drift: 0.5 }).reach > calm * 1.6);
  assert.ok(ride({ drift: 0.25, loud: 1 }).reach > calm * 1.4);
  const s = flock();
  const was = [s.x.slice(), s.y.slice()];
  for (const none of [{ gain: 0 }, { drift: 0 }, { t: 0 }, { secPerBeat: 0 }]) assert.equal(carryFlock(s, wind(none), 1 / 60), 0);
  assert.deepEqual([s.x, s.y], was);
});

check('at any tempo it goes as far, and however much is asked for it stays within the limit on a mark', () => {
  const [slow, quick] = [ride({ secPerBeat: 1 }).reach, ride({ secPerBeat: 0.4 }).reach];
  assert.ok(Math.abs(slow - quick) < slow * 0.05, `${slow} and ${quick}`);
  const most = (FLOCK_CARRY_LIMIT[1] * H * ((Math.PI * 2) / 16)) / 30; // px a frame, two beats a second
  assert.ok(ride({ gain: 50, drift: 1, loud: 1 }).fastest <= most);
});

check('small bodies are carried further than big ones, and none is given a new speed', () => {
  const s = flock(2);
  s.x.fill(500);
  s.y.fill(300);
  s.phaseOffset.fill(0.5);
  s.mass[0] = 0;
  s.mass[1] = 1;
  const v = s.vx.slice();
  let [small, big] = [0, 0];
  for (let t = 20; t < 60; t += 0.1) {
    const [a, b] = [s.x[0], s.x[1]];
    carryFlock(s, wind({ t }), 1 / 60);
    small += Math.abs(s.x[0] - a);
    big += Math.abs(s.x[1] - b);
  }
  assert.ok(small > big * 1.4);
  assert.deepEqual(s.vx, v);
});

check('a creature hovers in the same wind; at a level of 0 it is on its pin; told to hold still it only breathes', () => {
  const pin = { x: 600, y: 300 };
  const motion = { driverSec: 20, amounts: { drift: 0.5, breath: 0.3 }, canvasW: W, canvasH: H };
  const old = hoverPose(motion, 7, 0, pin);
  assert.deepEqual(old, hoverPose(motion, 7, 0), 'with no wind handed in, the hover of older takes');
  const p = hoverPose({ ...motion, wind: wind() }, 7, 0, pin);
  assert.deepEqual(p, creatureInWind(wind(), pin, 0));
  assert.notDeepEqual(p, old);
  assert.ok(Math.hypot(p.dx, p.dy) > 0 && Math.hypot(p.dx, p.dy) < 0.16 * H);
  assert.deepEqual(creatureInWind(wind({ gain: 0 }), pin, 0), { dx: 0, dy: 0, rot: 0, scale: 1 });
  const still = hoverPose({ ...motion, wind: wind(), stillAssets: new Set(['creature']) }, 7, 0, pin);
  assert.deepEqual([still.dx, still.dy, still.rot, still.scale], [0, 0, 0, p.scale]);
});

check("the wings stop with MOTION, and in a loop capture they beat forward and meet their start", () => {
  assert.equal(wingTimeMs(null, 9000, 0), 9000);
  assert.equal(wingTimeMs(null, 9000, 2500), 6500);
  const at = (p, flown = 8000) => wingTimeMs({ p, flown, anchor: { ms: 5000 } }, 9000, 3000);
  assert.equal((at(1) - at(0)) % 1700, 0);
  for (let p = 0; p < 1; p += 0.1) assert.ok(at(p + 0.1) > at(p));
  assert.equal(at(0.5, 0), 5000, 'a loop taken at Still');
  // as the frame clock hands it over: the capture's length, at any tempo
  for (const bpm of [60, 120, 174]) {
    const rec = createFrameClock().tick({ loopTimeMs: 100, bpm, kinemeRate: 1 });
    assert.equal(loopedRecord(rec, { p: 0.5, seconds: 8, anchor: {} }).loop.flown, 8000);
    assert.equal(loopedRecord(rec, { p: 0.5, seconds: 8, anchor: {}, pace: 0 }).loop.flown, 0);
  }
});

check('it is garden law 14: an older take has no wind on its flocks, and the whole picture sways there as it did', () => {
  assert.equal(FLOCK_GARDEN_LAW, 14);
  assert.ok(LIVE_GARDEN_LAW >= FLOCK_GARDEN_LAW);
  assert.equal(checkGardenStamp(13), 13);
  const resolve = readFileSync(new URL('../../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.match(resolve, /frameGarden < FLOCK_GARDEN_LAW[\s\S]{0,90}return null/);
  assert.match(resolve, /if \(ctx\.wind\) carryFlock\(st\.system, ctx\.wind, frameCtx\.dtSec\)/);
  const loop = readFileSync(new URL('../../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.match(loop, /stageLaw >= FLOCK_GARDEN_LAW \|\|/);
});

console.log(`flockWind: ${checks} checks passed`);
