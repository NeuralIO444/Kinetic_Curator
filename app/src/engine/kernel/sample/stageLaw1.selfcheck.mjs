// stageLaw1.selfcheck.mjs — #2926: PHI, PHYLLO and FROND under layout law 1, each measured against law 0.
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';

const W = 1000;
const H = 700;
const SEEDS = [7, 101, 5150, 31337];
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
const place = (mode, seed, layoutLaw = 1, o = {}) => {
  const w = o.canvasW ?? W;
  const h = o.canvasH ?? H;
  const base = {
    mode,
    seed,
    layoutLaw,
    count: 240,
    density: 100,
    jitter: 0,
    zTiers: 1,
    bleed: false,
    canvasW: w,
    canvasH: h,
  };
  const s = computeGeometrySoA({ ...base, ...o });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k], t: s.t[k] }));
};
/** Share of an 8 x 6 grid of the stage that holds at least one mark. */
const filled = (pts, w = W, h = H) => {
  const hit = pts.filter((p) => p.x >= 0 && p.x < w && p.y >= 0 && p.y < h);
  return new Set(hit.map((p) => Math.floor((p.x / w) * 8) + 8 * Math.floor((p.y / h) * 6))).size / 48;
};

for (const [canvasW, canvasH] of [
  [1000, 700],
  [1600, 600],
  [600, 1000],
]) {
  const o = { canvasW, canvasH };
  const now = place('fibonacci', 7, 1, o);
  const corner = Math.hypot(canvasW, canvasH) * 0.16;
  for (const cx of [0, canvasW])
    for (const cy of [0, canvasH])
      assert.ok(
        Math.min(...now.map((p) => Math.hypot(p.x - cx, p.y - cy))) < corner,
        `PHI ${canvasW}x${canvasH}: a corner is bare`,
      );
  const [before, after] = [filled(place('fibonacci', 7, 0, o), canvasW, canvasH), filled(now, canvasW, canvasH)];
  assert.ok(after > 0.97 && before < 0.85, `PHI ${canvasW}x${canvasH}: ${before} filled before, ${after} now`);
  assert.ok(
    now.every((p) => p.x >= 0 && p.x <= canvasW && p.y >= 0 && p.y <= canvasH),
    'PHI stays on the stage',
  );
}
ok('PHI: the spiral fills the stage, corners too, wide or tall, and nothing is cut off');

const phi = place('fibonacci', 7);
assert.deepEqual(place('fibonacci', 7, 1, { phylloDivergence: 5 }), phi, 'PHI ignores the PHYLLO dial');
const dealt = new Set();
for (let seed = 1; seed <= 40; seed++) {
  const head = place('phyllotaxis', seed);
  const arms = new Set(head.map((p) => p.t.toFixed(4))).size;
  dealt.add(arms);
  // One arm runs from the heart to the rim, and each of its marks is nearer to the next one than to any other arm.
  const arm = head.slice(120).filter((p) => p.t === head[120].t);
  const others = head.slice(120).filter((p) => p.t !== head[120].t);
  for (let k = 1; k < arm.length; k++) {
    const next = Math.hypot(arm[k].x - arm[k - 1].x, arm[k].y - arm[k - 1].y);
    const other = Math.min(...others.map((q) => Math.hypot(arm[k].x - q.x, arm[k].y - q.y)));
    assert.ok(next < other, `PHYLLO seed ${seed}: the arm is broken`);
  }
}
assert.deepEqual(
  [...dealt].sort((a, b) => a - b),
  [5, 8, 13],
  'a seed deals a Fibonacci number of arms',
);
assert.notDeepEqual(
  place('phyllotaxis', 7, 1, { phylloDivergence: 5 }),
  place('phyllotaxis', 7),
  'the dial still turns PHYLLO',
);
ok('PHYLLO is a seed head with 5, 8 or 13 clear arms, and PHI is not');

const garden = { lsysDepth: 4, lsysAngle: 25 };
for (const seed of SEEDS) {
  const now = place('lsystem', seed, 1, garden);
  const [before, after] = [filled(place('lsystem', seed, 0, garden)), filled(now)];
  assert.ok(after > before * 1.4, `FROND seed ${seed}: ${before} filled before, ${after} now`);
  const roots = now.filter((p) => p.y > H * 0.95 && p.t === 0).map((p) => p.x);
  const plants = roots.sort((a, b) => a - b).filter((x, k) => k === 0 || x - roots[k - 1] > 60).length;
  assert.ok(plants === 2 || plants === 3, `FROND seed ${seed}: ${plants} plants stand on the ground`);
  // Along a stem the next mark is always near, so a stem is a line and not a row of loose marks.
  const stem = now.filter((p) => p.t === 0);
  const gap = stem.map((p) => Math.min(...stem.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
  assert.ok(Math.max(...gap) < 60, `FROND seed ${seed}: a stem has a gap of ${Math.max(...gap)}`);
}
ok('FROND: two or three whole plants rooted on the ground, each stem a closed line');
const forks = (count) => new Set(place('lsystem', 7, 1, { ...garden, count }).map((p) => p.t.toFixed(3))).size;
assert.ok(forks(60) < forks(2000), 'FROND forks further when there are marks to draw it');
ok('FROND: a plant forks only as often as its marks can draw');

for (const mode of ['fibonacci', 'phyllotaxis', 'lsystem']) {
  assert.deepEqual(place(mode, 7, 1, garden), place(mode, 7, 1, garden), `${mode}: same seed, same picture`);
  for (const count of [1, 2, 5, 3000])
    for (const p of place(mode, 7, 1, { ...garden, count }))
      assert.ok(Number.isFinite(p.x + p.y), `${mode} at ${count}`);
}
assert.notDeepEqual(place('lsystem', 7, 1, garden), place('lsystem', 8, 1, garden), 'each seed plants its own garden');
ok('deterministic per seed, and every place is a real number at any count');
console.log(`stageLaw1.selfcheck: ${checks} checks passed`);
