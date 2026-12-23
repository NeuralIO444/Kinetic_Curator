// markMotion.selfcheck.mjs — mark law 2 (gl/markSeed.mjs): breathe evenly, pulse with squash, glide in an arc.
import assert from 'node:assert/strict';
import { applyKinemeDrivers, evaluateKineme, pulseShape } from './kineme.js';
import { blendItems, planMorph, ARC_MAX, ARC_SHARE } from './kernel/itemMorph.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const N = 12;
const mkSoa = () => {
  const f = (at) => Float64Array.from({ length: N }, (_, k) => at(k));
  return {
    n: N,
    index: Int32Array.from({ length: N }, (_, k) => k),
    x: f((k) => 90 * k),
    y: f((k) => 40 * k),
    scale: f(() => 0.8),
    scaleY: f(() => 0.8),
    rotation: f(() => 0),
  };
};
const drive = (amounts, t, more = {}) => {
  const soa = mkSoa();
  applyKinemeDrivers(soa, { seed: 5, driverSec: t, amounts, canvasW: 1600, canvasH: 900, anchored: true, ...more });
  return soa;
};

ok('A1 a breath grows a mark the same both ways; before the law only its width moved', () => {
  const now = drive({ breath: 1 }, 2.3, { weight: true });
  assert.deepEqual([...now.scale], [...now.scaleY]);
  assert.ok(now.scale.some((v) => Math.abs(v - 0.8) > 0.02));
  const old = drive({ breath: 1 }, 2.3);
  assert.ok(old.scaleY.every((v) => v === 0.8) && old.scale.every((v, k) => v === now.scale[k]));
});
ok('A2 a pulse stands tall and thin, then squashes low and wide, and rests', () => {
  assert.equal(pulseShape(0), 0);
  assert.equal(pulseShape(0.1), 1);
  assert.ok(pulseShape(0.42) < -0.25);
  assert.equal(pulseShape(0.9), 0);
  let [tall, flat] = [0, 0];
  for (let t = 0; t < 2; t += 1 / 60) {
    const s = drive({ pulse: 1 }, t, { weight: true, anchored: false });
    s.scale.forEach((sx, k) => {
      const [w, h] = [sx / 0.8, s.scaleY[k] / 0.8];
      assert.ok((w - 1) * (h - 1) <= 0, 'one way or the other, never both');
      tall = Math.max(tall, h);
      flat = Math.min(flat, h - w);
    });
  }
  assert.ok(tall > 1.14 && tall < 1.17, `tall ${tall}`);
  assert.ok(flat < -0.05, `flat ${flat}`);
});
ok('A3 no jump anywhere in it (the old thump arrived in one frame)', () => {
  let [step, was] = [0, pulseShape(0.9999)];
  for (let p = 0; p <= 1; p += 1 / 120) {
    step = Math.max(step, Math.abs(pulseShape(p) - was));
    was = pulseShape(p);
  }
  assert.ok(step < 0.13, `${step} of the hit in a 60th of a second`);
});
ok('A4 at time 0 every mark is exactly as placed, a pinned one always is, and without the law nothing changed', () => {
  const all = { breath: 1, drift: 1, pulse: 1 };
  const zero = drive(all, 0, { weight: true });
  assert.deepEqual([...zero.scale, ...zero.scaleY, ...zero.x], [...mkSoa().scale, ...mkSoa().scaleY, ...mkSoa().x]);
  const soa = mkSoa();
  const still = Uint8Array.from({ length: N }, (_, k) => (k === 3 ? 1 : 0));
  applyKinemeDrivers(
    soa,
    { seed: 5, driverSec: 1.1, amounts: all, canvasW: 1600, canvasH: 900, anchored: true, weight: true },
    still,
  );
  assert.deepEqual([soa.scale[3], soa.scaleY[3], soa.x[3]], [0.8, 0.8, 270]);
  const d = evaluateKineme(mkSoa(), {
    seed: 5,
    driverSec: 1.1,
    amounts: all,
    canvasW: 1600,
    canvasH: 900,
    anchored: true,
  });
  assert.ok(d.dStretch.every((v) => v === 0) && d.dScale.some((v) => v !== 0));
});

const from = [{ key: 'a', assetId: 'a', x: 100, y: 100, scale: 1, rotation: 0, alpha: 100 }];
const to = (x, y) => [{ ...from[0], x, y }];
/** How far off the straight line the mark is at its furthest, and the points it passed. */
const trip = (x, y, law, seed = 1) => {
  const plan = planMorph(from, to(x, y), seed);
  const L = Math.hypot(x - 100, y - 100);
  let [off, pts] = [0, []];
  for (let t = 0; t <= 1.0001; t += 1 / 120) {
    const [m] = blendItems(from, to(x, y), Math.min(1, t), plan, law);
    const o = ((m.x - 100) * (y - 100) - (m.y - 100) * (x - 100)) / L;
    if (Math.abs(o) > Math.abs(off)) off = o;
    pts.push(m);
  }
  return { off, pts };
};
ok('G1 a glide bows off the line, a long trip more than a short one, and never past its limit', () => {
  const [short, long, far] = [trip(200, 100, 2), trip(900, 100, 2), trip(9000, 100, 2)].map((r) => Math.abs(r.off));
  assert.ok(short > 1 && short < 6, `short ${short}`);
  assert.ok(long > 80 && long <= ARC_MAX && long / 800 <= ARC_SHARE + 1e-9, `long ${long}`);
  assert.ok(Math.abs(far - ARC_MAX) < 1, `far ${far}`);
});
ok('G2 it leaves from its place, lands on its place, and travels without a jolt', () => {
  const { pts } = trip(900, 500, 2);
  assert.deepEqual([pts[0].x, pts[0].y, pts.at(-1).x, pts.at(-1).y], [100, 100, 900, 500]);
  const v = pts.slice(1).map((p, i) => [p.x - pts[i].x, p.y - pts[i].y]);
  let jolt = 0;
  for (let i = 1; i < v.length; i++) jolt = Math.max(jolt, Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]));
  assert.ok(jolt < 4, `biggest change of speed ${jolt} px a frame`);
});
ok('G3 one change bows one way for the whole crowd, and another seed may bow the other way', () => {
  const many = Array.from({ length: 30 }, (_, k) => ({
    ...from[0],
    key: `k${k}`,
    assetId: `k${k}`,
    x: 50 * k,
    y: 100,
  }));
  const moved = many.map((m) => ({ ...m, y: 700 }));
  const plan = planMorph(many, moved, 7);
  const mid = blendItems(many, moved, 0.5, plan, 2);
  const sides = new Set(
    mid.map((m) => Math.sign(Math.round((m.x - many.find((q) => q.key === m.key).x) * 100))).filter(Boolean),
  );
  assert.equal(sides.size, 1);
  const ways = new Set(Array.from({ length: 12 }, (_, s) => Math.sign(trip(900, 100, 2, s).off)));
  assert.equal(ways.size, 2);
});
ok('G4 a take from before the law glides straight, and a stretch follows the curve', () => {
  assert.ok(Math.abs(trip(900, 100, 1).off) < 1e-9);
  assert.ok(Math.abs(trip(900, 100, undefined).off) < 1e-9);
  for (const law of [1, 2]) {
    for (let s = 0; s < 20; s++) {
      const { pts } = trip(900, 100, law, s);
      const smear = pts.find((p) => p.vx > 3);
      if (smear) assert.equal(Math.abs(smear.vy) > 0.05, law === 2, `law ${law}`);
    }
  }
});

console.log(`markMotion.selfcheck: ${n} checks passed`);
