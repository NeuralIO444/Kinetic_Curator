// node src/engine/seasonStage.selfcheck.mjs
// teamLab TL7.2 (#2750) — what a season does to one resolved frame: marks and swarm read the leaned swatch weights, mark by mark, marks
// thin in the cool half only, the swarm's count leans both ways, a standing bloom leans. The palette is never written.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEASON_EDGE, seasonFx, seasonItems, seasonParticles, seasonTransport } from './seasonStage.mjs';
import { PALETTES } from '../data/palettes.js';
import { swatchWarmth } from '../data/swatchWeights.js';
import { hexToRgb255Strict } from './colorHex.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('seasonStage.selfcheck');

const pal = PALETTES.find((p) => p.id === 'praystation');
const marks = (n, p = pal) =>
  Array.from({ length: n }, (_, i) => {
    const s = i % p.swatches.length;
    return {
      key: `p${i}-a`,
      x: i,
      y: i,
      alpha: 80,
      color: p.swatches[s],
      accent: p.swatches[(s + 3) % p.swatches.length],
    };
  });
const bodies = (n, p = pal) =>
  Array.from({ length: n }, (_, i) => ({
    seedOffset: i * 1.37,
    alpha: 80,
    colorSlot: i % p.swatches.length,
    color: p.swatches[i % p.swatches.length],
    accent: p.swatches[0],
  }));
const at = (temperature, density = 0) => ({ temperature, density });
const run = (items, season, o = {}) => seasonItems(items, { season, palette: pal, seed: 5, ...o });
const far = (a, b) => {
  const p = hexToRgb255Strict(a);
  const q = hexToRgb255Strict(b);
  return Math.max(...p.map((v, i) => Math.abs(v - q[i])));
};

ok('1 a season at rest, or none, hands back the very same array, layer and count', () => {
  const items = marks(50);
  for (const s of [at(0), null, undefined, {}, at(NaN, NaN), at('x')]) assert.equal(run(items, s), items);
  const fx = { effects: [{ kind: 'bloom', params: { intensity: 1 } }] };
  for (const s of [{ bloom: 0 }, null, {}, { bloom: NaN }]) assert.equal(seasonFx(fx, s), fx);
  for (const s of [{ density: 0 }, null, {}, { density: NaN }]) assert.equal(seasonParticles(137.25, s, 350), 137.25);
});
ok(
  '2 the warm lean moves marks to swatches that gained, the cool lean the other way, and it does reach the stage',
  () => {
    for (const [t, warmer] of [
      [0.2, true],
      [-0.2, false],
    ]) {
      for (const [items, swarm] of [
        [marks(800), false],
        [bodies(800), true],
      ]) {
        const out = run(items, at(t), { swarm });
        const heat = (l) => l.reduce((sum, i) => sum + swatchWarmth(i.color), 0) / l.length;
        const moved = out.filter((o, i) => o.color !== items[i].color).length;
        assert.ok(moved > 40 && moved < 200, `${moved} of 800 moved`);
        assert.ok(
          warmer ? heat(out) > heat(items) + 0.02 : heat(out) < heat(items) - 0.02,
          `${heat(items)} → ${heat(out)}`,
        );
      }
    }
  },
);
ok('3 a drift, never a swap: across the whole lean, in steps finer than a frame’s, no mark’s colour jumps', () => {
  const items = marks(400);
  let before = run(items, at(-0.2));
  let most = 0;
  let transit = 0;
  for (let k = -1999; k <= 2000; k++) {
    const now = run(items, at(k / 10000));
    let moving = 0;
    now.forEach((m, i) => {
      const d = far(m.color, before[i].color);
      most = Math.max(most, d);
      if (d) moving += 1;
    });
    transit = Math.max(transit, moving);
    before = now;
  }
  assert.ok(most <= 8, `largest channel step ${most}`); // 4000 steps; a 20-minute set takes 18,000 frames over the same lean
  assert.ok(transit < 40, `${transit} of 400 in transit at once`);
});
ok('4 the same lean gives the same stage, whichever way it was reached', () => {
  const items = marks(200);
  const up = run(items, at(0.13));
  run(items, at(0.2));
  run(items, at(-0.2));
  assert.deepEqual(run(items, at(0.13)), up);
});
ok('5 a mark at rest wears one of the Look’s own swatches; one in transit is between two of them', () => {
  for (const palette of PALETTES) {
    const own = new Set(palette.swatches);
    const items = marks(300, palette);
    const out = run(items, at(0.2), { palette });
    const between = out.filter((m) => !own.has(m.color));
    assert.ok(between.length <= 30, `${palette.id}: ${between.length}`);
    for (const m of between) {
      const c = hexToRgb255Strict(m.color);
      const from = hexToRgb255Strict(items[+m.key.slice(1, -2)].color);
      assert.ok(
        palette.swatches.some((s) => {
          const to = hexToRgb255Strict(s);
          return c.every((v, i) => v >= Math.min(from[i], to[i]) - 1 && v <= Math.max(from[i], to[i]) + 1);
        }),
        `${palette.id} ${m.key}`,
      );
    }
  }
});
ok('6 the palette and the items are never written', () => {
  const p = JSON.parse(JSON.stringify(pal));
  Object.freeze(p.swatches);
  if (p.weights) Object.freeze(p.weights);
  Object.freeze(p);
  const items = marks(100).map(Object.freeze);
  seasonItems(Object.freeze(items), { season: at(0.2, -0.12), palette: p, seed: 5 });
  const fx = Object.freeze({
    effects: Object.freeze([Object.freeze({ kind: 'bloom', params: Object.freeze({ intensity: 1 }) })]),
  });
  assert.equal(seasonFx(fx, { bloom: 0.2 }).effects[0].params.intensity, 1.2);
  assert.equal(fx.effects[0].params.intensity, 1);
});
ok('7 marks thin in the cool half only, about a lean’s worth, and stay in place', () => {
  const items = marks(1000);
  assert.equal(run(items, at(0, 0.12)), items, 'the warm half leaves marks at the performer’s count');
  const cool = run(items, at(0, -0.12));
  assert.equal(cool.length, 1000, 'no mark is removed, so no layout is re-laid');
  const gone = 1 - cool.reduce((sum, m) => sum + m.alpha, 0) / (80 * 1000);
  assert.ok(gone > 0.07 && gone < 0.13, `${gone} of the marks' ink gone at a 0.12 lean`);
  cool.forEach((m, i) =>
    assert.ok(m.x === items[i].x && m.y === items[i].y && m.color === items[i].color && m.alpha <= 80),
  );
  assert.equal(
    run(bodies(50), at(0, -0.12), { swarm: true }).filter((b) => b.alpha < 80).length,
    0,
    'a swarm thins by count',
  );
});
ok('8 the swarm’s count leans both ways, under the cap', () => {
  assert.ok(Math.abs(seasonParticles(100, { density: 0.12 }, 350) - 112) < 1e-9);
  assert.ok(Math.abs(seasonParticles(100, { density: -0.12 }, 350) - 88) < 1e-9);
  assert.equal(seasonParticles(340, { density: 0.12 }, 350), 350);
  assert.equal(
    seasonParticles(100, { density: 99 }, 1000),
    seasonParticles(100, { density: 0.12 }, 1000),
    'held at the lean’s cap',
  );
  assert.equal(seasonParticles(400, { density: -0.12 }, 350), 400, 'over the cap already: the cap’s job');
});
ok('9 a lock wins: a locked COUNT is never thinned, locked particles never lean', () => {
  const items = marks(100);
  assert.equal(run(items, at(0, -0.12), { locks: { count: true } }), items);
  assert.equal(seasonParticles(100, { density: 0.12 }, 350, { particleCount: true }), 100);
  assert.notEqual(run(items, at(0, -0.12), { locks: { count: false } }), items);
});
ok('10 heroes, words, bound Looks, and colours that are not swatches keep what they have', () => {
  const items = [
    { key: 'h1', color: pal.swatches[1], accent: '#000000', alpha: 80 },
    { key: 'field-3', color: pal.swatches[1], accent: '#000000', alpha: 80 },
    { key: 'poem-1', color: pal.swatches[1], accent: '#000000', alpha: 80 },
    { color: pal.swatches[1], accent: '#000000', alpha: 80 },
  ];
  run(items, at(0.2, -0.12)).forEach((m, i) => assert.equal(m, items[i]));
  const pigment = marks(300).map((m) => ({ ...m, color: '#123456' }));
  run(pigment, at(0.2)).forEach((m, i) => assert.equal(m, pigment[i]));
  const bound = marks(100);
  assert.equal(run(bound, at(0.2), { bound: true }), bound);
});
ok('11 a mark and its mirror images turn together', () => {
  const items = marks(300);
  const mirrored = items.map((m) => ({ ...m, key: `${m.key}-mx` }));
  const a = run(items, at(0.17, -0.1));
  run(mirrored, at(0.17, -0.1)).forEach((m, i) => assert.ok(m.color === a[i].color && m.alpha === a[i].alpha));
});
ok(
  '12 the transport is whole: what is given is received, a swatch never does both at the cap, a one-note palette moves nothing',
  () => {
    for (const p of PALETTES)
      for (const t of [0.2, -0.2, 0.05]) {
        const plan = seasonTransport(p, t);
        if (!plan) continue;
        assert.ok(Math.abs(plan.gain.reduce((a, b) => a + b, 0) - 1) < 1e-9);
        assert.ok(plan.give.every((g) => g >= 0 && g < 0.5));
        if (Math.abs(t) === 0.2) plan.gain.forEach((g, i) => assert.ok(g === 0 || plan.give[i] === 0, p.id));
      }
    assert.equal(seasonTransport({ bg: '#000000', swatches: ['#222222', '#eeeeee'] }, 0.2), null);
    assert.equal(seasonTransport({ swatches: ['#ff0000'] }, 0.2), null);
    assert.equal(seasonTransport(null, 0.2), null);
  },
);
ok('13 pure, and the edge is a Choice for Matt', () => {
  const src = readFileSync(new URL('./seasonStage.mjs', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\b|performance\.|from '.*(store|particles|liveLoop|liveResolve)/.test(src));
  assert.equal(SEASON_EDGE, 0.05);
});

console.log(`seasonStage.selfcheck: ${passed} checks passed`);
