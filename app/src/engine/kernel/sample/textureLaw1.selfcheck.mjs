// textureLaw1.selfcheck.mjs — #2928: VEIN, TILE and STREAM under layout law 1, each measured against law 0.
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';
import { tileFamily } from './textureLaw1.js';

const W = 1000;
const H = 700;
const SEEDS = [7, 101, 5150, 31337];
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
const place = (mode, seed, layoutLaw = 1, o = {}) => {
  const s = computeGeometrySoA({
    mode,
    seed,
    layoutLaw,
    count: 240,
    density: 100,
    jitter: 0,
    zTiers: 1,
    bleed: false,
    canvasW: W,
    canvasH: H,
    ...o,
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k], t: s.t[k] }));
};
const nearest = (p, pts) => Math.min(...pts.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y)));

/** Groups of marks closer than `reach`, by flood fill: the crack network cuts the plate into this many pieces. */
const pieces = (pts, reach) => {
  const left = new Set(pts);
  let n = 0;
  while (left.size) {
    const [first] = left;
    left.delete(first);
    const queue = [first];
    let size = 1;
    while (queue.length) {
      const p = queue.pop();
      for (const q of left)
        if (Math.hypot(p.x - q.x, p.y - q.y) < reach) {
          left.delete(q);
          queue.push(q);
          size++;
        }
    }
    if (size > 12) n++;
  }
  return n;
};
for (const seed of SEEDS) {
  const o = { count: 3000 };
  const before = pieces(place('voronoi', seed, 0, o), 22);
  const after = pieces(place('voronoi', seed, 1, o), 22);
  assert.ok(after >= 20 && after > before * 1.5, `VEIN seed ${seed}: ${before} pieces before, ${after} now`);
}
ok('VEIN: the cracks cut the stage into about twice as many pieces');

{
  const seeds = Array.from({ length: 200 }, (_, k) => k + 1);
  const slash = seeds.filter((s) => tileFamily(s, null) === 'slash');
  assert.ok(slash.length > 50 && slash.length < 110, `${slash.length} of 200 seeds deal slashes`);
  for (const seed of [slash[0], seeds.find((s) => tileFamily(s, null) === 'arc')]) {
    const near = place('truchet', seed).map((p, _, all) => nearest(p, all));
    const before = place('truchet', seed, 0).map((p, _, all) => nearest(p, all));
    const worst = (v) => v.sort((a, b) => a - b)[Math.floor(v.length * 0.95)];
    assert.ok(worst(near) < worst(before) * 0.75, `TILE seed ${seed}: marks stand close along the river`);
  }
  const chevron = place('truchet', slash[0]).slice(0, 10);
  const turns = chevron.slice(2).map((p, k) => {
    const [a, b] = [chevron[k], chevron[k + 1]];
    return Math.abs((b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x));
  });
  assert.ok(Math.max(...turns) < 1e-6, 'a slash is straight');
  ok('TILE: ten marks a tile, and some seeds deal slashes in place of arcs');
}

for (const seed of SEEDS) {
  const box = (pts) => new Set(pts.map((p) => `${Math.floor(p.x / 100)},${Math.floor(p.y / 100)}`)).size;
  assert.ok(
    box(place('streamline', seed)) > box(place('streamline', seed, 0)) * 1.3,
    `STREAM seed ${seed} reaches further`,
  );
  const lines = [[]];
  let last = null;
  for (const p of place('streamline', seed)) {
    if (last && p.t < last.t) lines.push([]);
    lines[lines.length - 1].push(p);
    last = p;
  }
  const long = lines.map((l) => l.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - l[k].x, p.y - l[k].y), 0));
  assert.ok(Math.max(...long) > 250, `STREAM seed ${seed}: the longest line shows ${Math.max(...long).toFixed(0)} px`);
  const fewer = place('streamline', seed, 1, { streamlineTraces: 6 });
  assert.notDeepEqual(fewer, place('streamline', seed), 'the TRACES dial still works');
}
ok('STREAM: more of the stage is drawn, and a line shows from end to end');

for (const mode of ['voronoi', 'truchet', 'streamline'])
  for (const count of [1, 2, 7, 240, 800]) {
    const t0 = performance.now();
    const a = place(mode, 7, 1, { count });
    const ms = performance.now() - t0;
    assert.equal(a.length, count);
    assert.ok(a.every((p) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H && Number.isFinite(p.t)));
    assert.deepEqual(place(mode, 7, 1, { count }), a);
    assert.ok(ms < 1500, `${mode} at ${count} took ${ms.toFixed(0)} ms`); // a runaway build, not a benchmark
  }
ok('deterministic per seed, on the stage, at any count');

console.log(`textureLaw1.selfcheck: ${checks} checks passed`);
