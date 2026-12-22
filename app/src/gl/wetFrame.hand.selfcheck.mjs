// node src/gl/wetFrame.hand.selfcheck.mjs
// teamLab TL10.2 (#2759, epic #2717, slice #2723) — movement makes vortices: the wet-field wiring.
//
//   1  WETNESS 0 is byte-identical with the hand moving
//   2  a moving hand changes the velocity field; a still or absent one changes nothing
//   3  the swirl dies away after the hand stops
//   4  a take replays it: the hand rides the recorded input, and the same input gives the same field
//   5  the full path only: unserved, shed, degraded and frozen frames take none, and no stroke is banked across them
//   6  the fence: exactly the two granted lines in liveLoop.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWetFrameService } from './wetFrame.mjs';
import { hashVelocity, hashPigment } from './vortex.mjs';
import { createPerformanceRecorder, packPerformance, unpackPerformance } from './performanceFile.mjs';
import { replayInputs } from '../engine/kernel/replay/inputLog.js';

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('wetFrame.hand.selfcheck');

const F = 1000 / 60;
const marks = [
  { layer: 'a', key: 'p0', x: 300, y: 300, vx: 2, vy: 0, scale: 0.4 },
  { layer: 'a', key: 'p1', x: 700, y: 400, vx: 0, vy: 1, scale: 0.4 },
];
const base = (over = {}) => ({
  consumers: { accum: true },
  shed: null,
  degradedOk: false,
  wetness: 0.6,
  freeze: false,
  seed: 11,
  width: 1000,
  height: 700,
  instances: marks,
  behave: 'cruise',
  motion: 0.2,
  stamps: [],
  ...over,
});
const sweep = (t) => ({ x: 150 + t * 0.6, y: 350 });
const still = () => ({ x: 500, y: 350 });
/** Serve frames 0..n. `req(i, t)` → the request's own fields; `hand(t)` → the attractor (omit = the keys are not sent). */
function serve(n, { req = () => ({}), hand, svc = createWetFrameService(), each = () => {} } = {}) {
  let out;
  for (let i = 0; i <= n; i++) {
    const t = i * F;
    out = svc.frame(base({ ...(hand ? { hand: hand(t), loopMs: t } : {}), ...req(i, t) }));
    each(i, out, svc);
  }
  return { out, svc };
}
const fieldHash = (svc) => (svc.field() ? `${hashVelocity(svc.field())}|${hashPigment(svc.field())}` : 'none');
const flow = (svc) => svc.field().vx.reduce((s, v, i) => s + Math.hypot(v, svc.field().vy[i]), 0);

await ok(
  '1 WETNESS 0: the same answer every frame with the hand sweeping as with no hand keys, and no field is born',
  () => {
    for (const wetness of [0, -1, NaN, undefined]) {
      const a = [];
      const b = [];
      const A = serve(120, { req: () => ({ wetness }), hand: sweep, each: (_, o) => a.push(o) });
      serve(120, { req: () => ({ wetness }), each: (_, o) => b.push(o) });
      assert.deepEqual(a, b);
      assert.equal(A.svc.field(), null);
    }
  },
);
await ok(
  '2 a moving hand changes the velocity field; a still, absent or junk hand changes nothing, frame for frame',
  () => {
    const plain = [];
    serve(90, { each: (_, o, s) => plain.push(fieldHash(s)) });
    for (const hand of [still, () => null, () => ({ x: NaN, y: 1 }), () => undefined]) {
      const got = [];
      serve(90, { hand, each: (_, o, s) => got.push(fieldHash(s)) });
      assert.deepEqual(got, plain);
    }
    const moved = serve(90, { hand: sweep }).svc;
    assert.notEqual(fieldHash(moved), plain.at(-1));
    assert.ok(flow(moved) > flow(serve(90).svc) * 1.05, 'it stirs, it does not only shift');
  },
);
await ok('3 when the hand stops the swirl dies away, back to what the marks alone keep up', () => {
  const stop = 90 * F;
  const hand = (t) => (t <= stop ? sweep(t) : sweep(stop));
  const extra = (i) => {
    const a = serve(i, { hand }).svc;
    const b = serve(i).svc;
    return Math.abs(flow(a) - flow(b));
  };
  const at = extra(90);
  assert.ok(at > 0);
  assert.ok(extra(90 + 600) < at * 0.05, `${at} → ${extra(690)}`);
});
await ok(
  '4 a take replays it: the attractor rides the recorded input, and the take’s input gives the live field',
  async () => {
    const rec = createPerformanceRecorder({ checkpointEvery: 1 });
    for (let i = 0; i <= 60; i++) {
      rec.onInput({ loopTimeMs: i * F, attractor: sweep(i * F) });
      rec.onOutput([]);
    }
    const take = await unpackPerformance(await packPerformance(rec.finish()));
    const inputs = [...replayInputs(take.inputs)];
    assert.equal(inputs.length, 61);
    const play = () => {
      const svc = createWetFrameService();
      // the loop's two granted lines, against the take's own input
      return inputs.map((inp) => {
        svc.frame(base({ hand: inp?.attractor ?? null, loopMs: inp.loopTimeMs }));
        return fieldHash(svc);
      });
    };
    const live = [];
    serve(60, { hand: sweep, each: (_, o, s) => live.push(fieldHash(s)) });
    assert.deepEqual(play(), live);
    assert.deepEqual(play(), play());
    assert.notEqual(live.at(-1), fieldHash(serve(60).svc), 'and the hand did stir it');
  },
);
await ok('5 only a full running step takes the hand: unserved, shed, degraded and frozen frames take none', () => {
  const plain = (req) => {
    const h = [];
    serve(60, { req, each: (_, o, s) => h.push(fieldHash(s)) });
    return h;
  };
  const withHand = (req) => {
    const h = [];
    serve(60, { req, hand: sweep, each: (_, o, s) => h.push(fieldHash(s)) });
    return h;
  };
  for (const req of [
    () => ({ consumers: {} }),
    () => ({ shed: 'perfTier1' }),
    () => ({ shed: 'perfTier1', degradedOk: true }),
    () => ({ freeze: true }),
  ])
    assert.deepEqual(withHand(req), plain(req), String(req));
  // a freeze mid-stroke: the hand that jumps while frozen emits no jump on resume
  const jump = (t) => (t < 30 * F ? { x: 100, y: 350 } : { x: 900, y: 350 });
  const a = [];
  const b = [];
  const frozen = (i) => ({ freeze: i >= 20 && i < 40 });
  serve(60, { req: frozen, hand: jump, each: (_, o, s) => a.push(fieldHash(s)) });
  serve(60, { req: frozen, each: (_, o, s) => b.push(fieldHash(s)) });
  assert.deepEqual(a, b, 'still before, frozen through the jump, still after: nothing stirred');
});
await ok('5c no stroke is banked across a short pause of any kind: the first frame back starts a new stroke', () => {
  const pause = (i) => i >= 30 && i < 40; // 10 frames, inside the emitter's own gap: only the reset starts the stroke over
  for (const during of [
    { consumers: {} },
    { shed: 'perfTier1' },
    { shed: 'perfTier1', degradedOk: true },
    { freeze: true },
    { wetness: 0 },
  ]) {
    const req = (i) => (pause(i) ? during : {});
    const a = [];
    const b = [];
    serve(70, { req, hand: sweep, each: (i, o, s) => a.push(fieldHash(s)) });
    serve(70, {
      req,
      // no hand on the first frame back: if that frame starts a new stroke it emits nothing either way
      hand: (t) => (Math.round(t / F) === 40 ? null : sweep(t)),
      each: (i, o, s) => b.push(fieldHash(s)),
    });
    assert.deepEqual(a.slice(0, 41), b.slice(0, 41), `${JSON.stringify(during)}: the first frame back emits no jump`);
  }
});
await ok('5b dispose forgets the stroke', () => {
  const svc = createWetFrameService();
  svc.frame(base({ hand: { x: 100, y: 350 }, loopMs: 0 }));
  svc.dispose();
  svc.frame(base({ hand: { x: 900, y: 350 }, loopMs: F }));
  const b = createWetFrameService();
  b.frame(base({ hand: { x: 900, y: 350 }, loopMs: F }));
  assert.equal(fieldHash(svc), fieldHash(b));
});
await ok('6 the fence: liveLoop.mjs passes exactly the two granted lines, from the frame’s effective input', () => {
  const src = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  const call = src.slice(src.indexOf('wetFrame.frame({'), src.indexOf('});', src.indexOf('wetFrame.frame({')));
  assert.ok(
    call.includes('hand: lastResolvedInput()?.handStirs === 1 ? (lastResolvedInput().attractor ?? null) : null,'),
  );
  assert.ok(call.includes('loopMs: lastResolvedInput()?.loopTimeMs ?? loopTimeMs,'), 'the take’s own time');
  assert.ok(
    src.includes('...(layoutParams.accumulationWetness > 0 ? { handStirs: 1 } : {}),'),
    'a dry frame records nothing new',
  );
  assert.ok(call.indexOf('hand:') > call.indexOf('stamps:'));
  assert.equal((src.match(/handVortex|emitVortons/g) || []).length, 0, 'the loop never reaches the emitter itself');
});
console.log(`wetFrame.hand.selfcheck: ${passed} checks passed`);
