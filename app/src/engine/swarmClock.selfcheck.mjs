// swarmClock.selfcheck.mjs — Beat clock BC5 (#2817): the swarm on a fixed step, alone and through the live resolver.
//
//   A clock     steps and lead at 30, 60, 120 and 144 fps; the catch-up cap; a held frame owes nothing and moves nothing.
//   B grid      a step's loop time does not depend on the frame rate.
//   C the point two swarms in one dish (contacts, trails, scent) stand in the same place after 2 s at 30, 60 and 120 fps under law 6,
//               and in different places under law 5 (the swarm as it was).
//   D 60 fps    law 6 at 60 fps is law 5 at 60 fps, body for body: the look stays as tuned.
//   E drawn     at 120 fps a mark moves on every frame, evenly, though the swarm steps on every other one.
//   F hold      a held frame draws the same picture and owes nothing on release.
//   G snapshot  a restore between two steps continues hash for hash; a bad clock value is refused.
//   H ground    at 120 fps the published contact field never blinks empty, and the PATTERN ground dents as at 60.
import assert from 'node:assert/strict';
import {
  EARLY,
  SWARM_CATCHUP_MAX_STEPS,
  SWARM_STEP_SEC,
  createSwarmClock,
  isSwarmClockSnapshot,
  swarmOnFixedStep,
} from './swarmClock.mjs';
import { LIVE_CLOCK_LAW, SWARM_STEP_LAW, clockLawStamp } from './clockLaw.mjs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { ASSETS } from '../data/assets/index.js';
import { getDishDensity } from './dishDensity.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('A clock: steps and lead by frame rate, the cap, HOLD', () => {
  assert.ok(swarmOnFixedStep(SWARM_STEP_LAW) && !swarmOnFixedStep(SWARM_STEP_LAW - 1));
  assert.ok(LIVE_CLOCK_LAW >= SWARM_STEP_LAW && swarmOnFixedStep(), 'live');
  assert.deepEqual(clockLawStamp(SWARM_STEP_LAW), { clockLaw: SWARM_STEP_LAW });
  for (const fps of [30, 60, 120, 144]) {
    const c = createSwarmClock();
    let steps = 0;
    for (let f = 0; f < fps * 10; f++) {
      const r = c.frame({ dtSec: 1 / fps });
      steps += r.steps;
      assert.ok(r.lead >= -EARLY - 1e-9 && r.lead < 1 - EARLY, `${fps} fps lead ${r.lead}`);
    }
    assert.ok(Math.abs(steps - 600) <= 1, `${fps} fps: ${steps} steps in 10 s`);
  }
  // a 60 fps screen with 2 ms of timer noise still takes one step on every frame
  const noisy = createSwarmClock();
  for (let f = 0; f < 600; f++) assert.equal(noisy.frame({ dtSec: 1 / 60 + (f % 2 ? 0.002 : -0.002) }).steps, 1);
  const c = createSwarmClock();
  assert.equal(c.frame({ dtSec: 1 }).steps, SWARM_CATCHUP_MAX_STEPS);
  assert.equal(c.frame({ dtSec: 1 / 240 }).steps, 0, 'the rest was dropped, not owed');
  const at = c.snapshotState();
  assert.equal(c.frame({ dtSec: 1, held: true }).steps, 0);
  assert.equal(c.snapshotState(), at);
  for (const dtSec of [0, -1, NaN, undefined]) assert.equal(c.frame({ dtSec }).steps, 0);
});

ok('B grid: the loop times of the steps are the same at every frame rate', () => {
  const times = (fps) => {
    const c = createSwarmClock();
    const out = [];
    for (let f = 1; f <= fps; f++) {
      const r = c.frame({ dtSec: 1 / fps, loopTimeMs: (f * 1000) / fps });
      for (let j = 0; j < r.steps; j++) out.push(r.timeOf(j));
    }
    return out;
  };
  const sixty = times(60);
  assert.equal(sixty.length, 60);
  for (const fps of [30, 120]) {
    const t = times(fps);
    assert.equal(t.length, 60);
    t.forEach((v, i) => assert.ok(Math.abs(v - sixty[i]) < 1e-6, `${fps} fps step ${i}: ${v} against ${sixty[i]}`));
  }
});

const POOL = Object.fromEntries(
  ASSETS.filter((a) => /^geo_tri_/.test(a.id))
    .slice(0, 6)
    .map((a) => [a.id, true]),
);
const lp = (o) => ({
  ...DEFAULT_LAYOUT_PARAMS,
  mode: 'swarm',
  particleCount: 60,
  count: 60,
  lifeDrift: 0,
  dish: true,
  contactRadius: 26,
  accumulation: true,
  ...o,
});
const layer = (id) => ({ id, type: 'content', visible: true, layerBlendMode: 'normal', layerOpacity: 1 });
const frameInput = (law, dtSec, loopTimeMs, extra = {}) => ({
  layers: [layer('a'), layer('b')],
  activeLayerId: 'a',
  seed: 11,
  seedOffsets: { spatial: 0, color: 0, asset: 0, noise: 0 },
  paletteId: 'bauhaus',
  enabledAssets: POOL,
  layoutParams: lp(),
  layerSnapshots: {
    b: {
      seed: 12,
      seedOffsets: { spatial: 0, color: 0, asset: 0, noise: 0 },
      paletteId: 'bauhaus',
      enabledAssets: POOL,
      layoutParams: lp({ mode: 'hype', behave: 'flock', particleCount: 40 }),
    },
  },
  quality: 'balanced',
  dtSec,
  loopTimeMs,
  mixSeconds: 0,
  frameClock: { law },
  ...extra,
});
const T0 = 1000 / 60;
/** One step to make and enrol the swarms, then `sec` seconds at `fps`. */
function run(law, fps, sec, onFrame = () => {}) {
  const r = createLiveResolver();
  r.resolveLayers(frameInput(law, 1 / 60, T0));
  for (let f = 1; f <= fps * sec; f++) onFrame(r.resolveLayers(frameInput(law, 1 / fps, T0 + (f * 1000) / fps)), f, r);
  const snap = JSON.parse(JSON.stringify(r.snapshotState()));
  r.dispose();
  return snap;
}
const col = (c) => {
  const b = Buffer.from(c.b64, 'base64');
  return Array.from({ length: c.length }, (_, i) => b.readDoubleLE(i * 8));
};
const bodies = (snap) =>
  ['a', 'b'].flatMap((id) => {
    const { x, y } = snap.swarm[id].system.cols;
    const ys = col(y);
    return col(x).map((v, i) => [v, ys[i]]);
  });
const apart = (a, b) => {
  assert.equal(a.length, b.length);
  assert.ok(a.length >= 100, `${a.length} bodies`);
  return Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
};
const L = SWARM_STEP_LAW;
const OLD = SWARM_STEP_LAW - 1;
const at60 = bodies(run(L, 60, 2));

ok('C the point: two swarms in one dish stand in the same place at 30, 60 and 120 fps', () => {
  for (const fps of [30, 120]) {
    const d = apart(bodies(run(L, fps, 2)), at60);
    const before = apart(bodies(run(OLD, fps, 2)), bodies(run(OLD, 60, 2)));
    console.log(
      `       ${fps} fps against 60, after 2 s: ${d.toExponential(1)} units (law ${OLD}: ${before.toFixed(0)})`,
    );
    assert.ok(d < 1e-3, `${fps} fps: a body is ${d} units off`);
    assert.ok(before > 10, 'the old step really differed');
  }
});

ok('D at 60 fps the swarm is the one it was, body for body', () => {
  assert.ok(apart(at60, bodies(run(OLD, 60, 2))) < 1e-3);
});

ok('E at 120 fps every frame moves, evenly', () => {
  const frames = [];
  run(L, 120, 1, (out, f, r) => {
    const items = out.find((l) => l.id === 'b').items.filter((i) => i.role === 'body');
    frames.push({
      at: new Map(items.map((i) => [i.key, [i.x, i.y]])),
      stepped: (r.snapshotState().swarmClock || 0) < 1e-6,
    });
  });
  const hop = { true: [], false: [] };
  for (let f = 20; f < frames.length; f++)
    for (const [key, p] of frames[f].at) {
      const q = frames[f - 1].at.get(key);
      if (q) hop[frames[f].stepped].push(Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const [on, between] = [mean(hop.true), mean(hop.false)];
  console.log(`       mean hop on a step frame ${on.toFixed(3)}, between steps ${between.toFixed(3)}`);
  assert.ok(hop.true.length > 500 && hop.false.length > 500, 'both kinds of frame');
  assert.ok(
    on > 0.05 && between > 0.05 && on / between < 2 && between / on < 2,
    'without the lead one of them would be 0; contacts make the rest',
  );
});

ok('F HOLD: the same picture, and nothing owed on release', () => {
  const r = createLiveResolver();
  const xy = (out) => out.flatMap((l) => l.items.map((i) => [i.x, i.y]));
  r.resolveLayers(frameInput(L, 1 / 60, T0));
  let t = T0;
  let last = null;
  for (let f = 0; f < 31; f++) last = xy(r.resolveLayers(frameInput(L, 1 / 120, (t += 1000 / 120))));
  const { swarmClock } = r.snapshotState();
  assert.ok(Math.abs(swarmClock) > 1e-6, 'held between two steps');
  for (let f = 0; f < 5; f++)
    assert.deepEqual(xy(r.resolveLayers(frameInput(L, 1 / 120, t, { slowRender: true }))), last);
  assert.equal(r.snapshotState().swarmClock, swarmClock);
  r.dispose();
});

ok('G a restore between two steps continues hash for hash', () => {
  const a = createLiveResolver();
  let t = T0;
  a.resolveLayers(frameInput(L, 1 / 60, t));
  const dts = [1 / 120, 1 / 30, 1 / 144, 1 / 60, 0.05];
  const step = (r, f, at) => r.resolveLayers(frameInput(L, dts[f % dts.length], at));
  const times = Array.from({ length: 80 }, (_, f) => (t += dts[f % dts.length] * 1000));
  for (let f = 0; f < 41; f++) step(a, f, times[f]);
  const snap = JSON.parse(JSON.stringify(a.snapshotState()));
  assert.ok(isSwarmClockSnapshot(snap.swarmClock) && snap.swarmClock !== 0);
  const b = createLiveResolver();
  assert.equal(b.restoreState(snap), true);
  const pick = (out) => JSON.stringify(out.map((l) => l.items.map((i) => [i.x, i.y, i.rotation, i.color])));
  for (let f = 41; f < 80; f++) assert.equal(pick(step(b, f, times[f])), pick(step(a, f, times[f])), `frame ${f}`);
  for (const bad of [-1, 1, 'x', null])
    assert.equal(b.restoreState({ ...snap, swarmClock: bad }), false, `refused: ${bad}`);
  a.dispose();
  b.dispose();
});

ok('H the dish field and the PATTERN ground do not flicker or fade on a fast screen', () => {
  const ground = (fps) => {
    const r = createLiveResolver();
    const pattern = { id: 'p', type: 'pattern', visible: true, pattern: { mode: 'QUILT' } };
    const at = (dtSec, loopTimeMs) => {
      const i = frameInput(L, dtSec, loopTimeMs, { patternGround: 1 });
      return r.resolveLayers({ ...i, layers: [pattern, ...i.layers] });
    };
    at(1 / 60, T0);
    let empty = 0;
    let out = null;
    for (let f = 1; f <= fps * 2; f++) {
      out = at(1 / fps, T0 + (f * 1000) / fps);
      if (f > 2 && !(getDishDensity().max > 0)) empty++; // the first pass runs on the second step
    }
    r.dispose();
    const dents = out.find((e) => e.id === 'p').patternDisturbance;
    return { empty, dents: JSON.stringify(dents ?? null, (k, v) => (ArrayBuffer.isView(v) ? [...v] : v)) };
  };
  const sixty = ground(60);
  assert.equal(sixty.empty, 0, 'the two swarms press on every frame');
  assert.ok(sixty.dents !== 'null' && sixty.dents.length > 20, 'and dent the ground');
  const fast = ground(120);
  assert.equal(fast.empty, 0, 'no empty field between steps');
  assert.equal(fast.dents, sixty.dents, 'the same dents');
});

console.log(`swarmClock.selfcheck: ok (${n} groups)`);
