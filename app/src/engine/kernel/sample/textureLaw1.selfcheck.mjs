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

/** Rooms of the stage that the marks wall off: a flood fill over a fine grid in which a mark blocks everything within `reach`. */
const rooms = (pts, reach) => {
  const CELL = 6;
  const [cols, rows] = [Math.floor(W / CELL), Math.floor(H / CELL)];
  const wall = new Uint8Array(cols * rows);
  for (let c = 0; c < wall.length; c++) {
    const [x, y] = [((c % cols) + 0.5) * CELL, (Math.floor(c / cols) + 0.5) * CELL];
    if (pts.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < reach * reach)) wall[c] = 1;
  }
  let n = 0;
  for (let from = 0; from < wall.length; from++) {
    if (wall[from]) continue;
    const queue = [from];
    wall[from] = 1;
    let size = 0;
    while (queue.length) {
      const c = queue.pop();
      size++;
      const x = c % cols;
      for (const o of [x > 0 ? c - 1 : -1, x < cols - 1 ? c + 1 : -1, c - cols, c + cols])
        if (o >= 0 && o < wall.length && !wall[o]) {
          wall[o] = 1;
          queue.push(o);
        }
    }
    if (size * CELL * CELL > 4000) n++;
  }
  return n;
};
for (const seed of SEEDS) {
  const before = rooms(place('voronoi', seed, 0), 20);
  const after = rooms(place('voronoi', seed), 20);
  assert.ok(after >= 11 && after > before * 2, `VEIN seed ${seed}: ${before} closed cells before, ${after} now`);
}
ok('VEIN: the marks stand on the cracks, so the net closes round every cell');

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
  const lines = [[]];
  let last = null;
  for (const p of place('streamline', seed)) {
    if (last && p.t < last.t) lines.push([]);
    lines[lines.length - 1].push(p);
    last = p;
  }
  const long = lines.map((l) => l.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - l[k].x, p.y - l[k].y), 0));
  assert.ok(Math.max(...long) > 250, `STREAM seed ${seed}: the longest line shows ${Math.max(...long).toFixed(0)} px`);
  const gaps = lines
    .flatMap((l) => l.slice(1).map((p, k) => Math.hypot(p.x - l[k].x, p.y - l[k].y)))
    .sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)];
  const apart = lines.flatMap((l) => {
    const others = lines.filter((o) => o !== l).flat();
    return l.map((p) => nearest(p, others));
  });
  assert.ok(Math.min(...apart) > gap * 1.5, `STREAM seed ${seed}: lines ${Math.min(...apart)} apart, marks ${gap}`);
  const fewer = place('streamline', seed, 1, { streamlineTraces: 6 });
  assert.notDeepEqual(fewer, place('streamline', seed), 'the TRACES dial still works');
}
ok('STREAM: a line shows from end to end, and no line comes near another');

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
