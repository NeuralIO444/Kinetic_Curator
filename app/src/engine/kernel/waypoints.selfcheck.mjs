// node src/engine/kernel/waypoints.selfcheck.mjs — marks that travel through a list of points (#2980).
import assert from 'node:assert/strict';
import { dealStops, glideSeed, onStage, sanitizeStops, throughStops, tourProgress, STOPS_MAX } from './waypoints.mjs';
import { blendItems, planMorph } from './itemMorph.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const [W, H] = [1600, 1131];
const N = 40;
const from = Array.from({ length: N }, (_, i) => ({
  key: `f${i}`,
  assetId: 'a',
  x: 100 + 35 * i,
  y: 200,
  scale: 1,
  alpha: 100,
}));
const to = Array.from({ length: N }, (_, i) => ({
  key: `t${i}`,
  assetId: 'a',
  x: 800 + 400 * Math.cos(i),
  y: 565 + 400 * Math.sin(i),
  scale: 1,
  alpha: 100,
}));

ok('the list: seeded, on the stage, never the same point twice running, none by default', () => {
  assert.deepEqual([sanitizeStops(undefined), sanitizeStops(-2), sanitizeStops(1.4), sanitizeStops(99)], [0, 0, 1, 3]);
  assert.deepEqual(dealStops(0, 5, W, H), []);
  const kinds = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const s = dealStops(STOPS_MAX, seed, W, H);
    assert.deepEqual(s, dealStops(STOPS_MAX, seed, W, H));
    for (const [x, y] of s) assert.ok(x > 0 && x < W && y > 0 && y < H);
    for (let k = 1; k < s.length; k++) assert.notDeepEqual(s[k], s[k - 1]);
    kinds.add(JSON.stringify(s));
  }
  assert.equal(kinds.size, 8, 'every corner, both ways round');
});
ok('the path: its two ends exactly, each stop on the way, and no jump or corner', () => {
  const stops = dealStops(3, 11, W, H);
  assert.deepEqual([throughStops(1, 2, 3, 4, 0, stops, W, H).x, throughStops(1, 2, 3, 4, 1, stops, W, H).y], [1, 4]);
  // a mark in the middle of both pictures passes through the points themselves
  stops.forEach(([x, y], k) => {
    const p = throughStops(W / 2, H / 2, W / 2, H / 2, (k + 1) / 4, stops, W, H);
    assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-6);
  });
  let last = null;
  let lastStep = null;
  for (let i = 0; i <= 2000; i++) {
    const p = throughStops(100, 200, 1400, 900, i / 2000, stops, W, H);
    if (last) {
      const step = [p.x - last.x, p.y - last.y];
      assert.ok(Math.hypot(...step) < 6, 'no jump');
      if (lastStep) assert.ok(Math.hypot(step[0] - lastStep[0], step[1] - lastStep[1]) < 0.2, `no corner at ${i}`);
      lastStep = step;
    }
    last = p;
  }
});
ok('in a glide: without stops nothing changes; with them the picture gathers, and both ends are untouched', () => {
  const plan = planMorph(from, to, 3);
  for (const t of [0.2, 0.5, 0.8])
    assert.deepEqual(blendItems(from, to, t, plan, 2), blendItems(from, to, t, plan, 2, { stops: [], w: W, h: H }));
  const via = { stops: dealStops(1, 3, W, H), w: W, h: H, raw: 0.5 };
  assert.equal(blendItems(from, to, 0, plan, 2, via), from);
  assert.equal(blendItems(from, to, 1, plan, 2, via), to);
  const mid = blendItems(from, to, 0.5, plan, 2, via);
  const [[sx, sy]] = via.stops;
  const off = (l) => l.reduce((s, p) => s + Math.hypot(p.x - sx, p.y - sy), 0) / l.length;
  assert.ok(off(mid) < 0.6 * Math.min(off(from), off(to)), `${off(mid)} against ${off(from)} and ${off(to)}`);
  for (const p of mid) assert.ok([p.x, p.y, p.vx, p.vy].every(Number.isFinite));
});
ok('the timing: every mark is under way for most of the glide, and home by its end', () => {
  for (const delay of [0, 0.1, 0.35, 0.9]) {
    assert.equal(tourProgress(0, delay), 0);
    assert.equal(tourProgress(1, delay), 1);
    const under = Array.from({ length: 100 }, (_, i) => tourProgress(i / 100, delay)).filter((u) => u > 0 && u < 1);
    assert.ok(under.length >= 74, `${under.length}`);
  }
});
ok('marks without a partner: new ones open up near the end, leaving ones go at the start, all done by its end', () => {
  const tour = (a, b, raw) =>
    blendItems(a, b, raw, planMorph(a, b, 3), 2, { stops: dealStops(1, 3, W, H), w: W, h: H, raw });
  const shown = (l) => l.filter((p) => p.alpha > 1 && p.scale > 0.01).length;
  const few = from.slice(0, 10);
  assert.equal(shown(tour(few, to, 0.6)), 10, 'only the travellers are on stage');
  assert.equal(shown(tour(few, to, 0.999)), N);
  assert.equal(shown(tour(from, to.slice(0, 10), 0.6)), 10, 'the leavers are gone');
  assert.equal(shown(tour(from, to.slice(0, 10), 0.001)), N);
});
ok('a tour that is interrupted: marks not on stage yet do not flash up, and each change has its own route', () => {
  const few = from.slice(0, 10);
  const plan = planMorph(few, to, 3);
  const shown = blendItems(few, to, 0.4, plan, 2, { stops: dealStops(2, 3, W, H), w: W, h: H, raw: 0.4 });
  assert.equal(onStage(shown).length, 10);
  const next = from.map((p, i) => ({ ...p, key: `n${i}`, y: 900 }));
  const first = blendItems(onStage(shown), next, 0.002, planMorph(onStage(shown), next, 4), 2);
  assert.equal(first.filter((p) => p.alpha > 5 && p.scale > 0.05).length, 10, 'nobody jumps in');
  const routes = Array.from({ length: 12 }, (_, i) =>
    JSON.stringify(dealStops(2, glideSeed(7, `s${i}`, `s${i + 1}`), W, H)),
  );
  assert.ok(new Set(routes).size >= 4, 'one change after another goes another way');
});
ok('a mirror image stays one all the way', () => {
  const stops = dealStops(2, 3, W, H, true);
  for (const g of [0.1, 0.33, 0.5, 0.8]) {
    const a = throughStops(200, 300, 600, 700, g, stops, W, H);
    const b = throughStops(W - 200, 300, W - 600, 700, g, stops, W, H);
    assert.ok(Math.abs(a.x + b.x - W) < 1e-6 && Math.abs(a.y - b.y) < 1e-6);
  }
});
console.log(`waypoints.selfcheck: ${n} checks passed`);
