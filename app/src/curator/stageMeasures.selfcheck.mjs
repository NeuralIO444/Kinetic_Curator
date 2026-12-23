// stageMeasures.selfcheck.mjs — the three things INTERLOCK judges a stage by (#3023, spec §6).
//   A fit      marks that touch read high; far apart, or piled up, reads low
//   B morph    one family giving way to another reads high in any direction; mixed, a hard border or one family reads low
//   C ground   a clear empty shape held by the marks reads high; an even field, a margin or loose gaps read low
//   D honest   0..1, same marks same numbers in any order, faint and far-off marks do not count, 800 marks included
import assert from 'node:assert/strict';
import { stageMeasures, STAGE_MEASURES } from './stageMeasures.mjs';
import { mkRng } from '../engine/prng.js';
import { packPicture } from '../engine/totemPicture.mjs';
import { ASSETS } from '../data/assets/index.js';
import { buildPlacements } from '../engine/buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS, MODE_IDS, normalizeLayoutParams } from '../data/layout-modes.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const [w, h] = [1600, 1000];
/** The marks drawn here are no catalogue marks: their name is their family. */
const read = (items, on = { w, h }) => stageMeasures(items, { familyOf: (id) => id, ...on });
const mark = (x, y, assetId = 'a', scale = 1, alpha = 100) => ({ x, y, scale, scaleY: scale, alpha, assetId });
/** Marks on a net `step` apart; `keep` says which stay. */
const net = (step, family = () => 'a', keep = () => true, scale = 1) => {
  const out = [];
  for (let y = step / 2; y < h; y += step)
    for (let x = step / 2; x < w; x += step) if (keep(x, y)) out.push(mark(x, y, family(x, y), scale));
  return out;
};
/** A stage as the engine makes it. */
const build = (params, activeAssets, more) =>
  buildPlacements({
    layoutParams: normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...params }),
    seed: 4,
    activeAssets,
    palette: { swatches: ['#ffffff', '#ff3300'] },
    canvasW: w,
    canvasH: h,
    ...more,
  }).items;
const loose = (count, seed, family = () => 'a') => {
  const rng = mkRng(seed);
  return Array.from({ length: count }, () => {
    const [x, y] = [rng() * w, rng() * h];
    return mark(x, y, family(x, y, rng), 0.5 + rng() * 0.8);
  });
};

{
  const touching = read(net(90)).fit;
  const gaps = read(net(115)).fit;
  const apart = read(net(200)).fit;
  const piled = read(net(40)).fit;
  const scattered = read(loose(160, 3)).fit;
  assert.ok(touching > 0.95, `touching ${touching}`);
  assert.ok(gaps < touching && gaps > 0.3, `gaps ${gaps}`);
  assert.ok(apart < 0.05 && piled < 0.05, `apart ${apart}, piled ${piled}`);
  assert.ok(scattered < 0.45, `scattered ${scattered}`);
  const twice = net(90);
  assert.ok(
    Math.abs(read([...twice, ...twice.map((m) => ({ ...m }))]).fit - touching) < 1e-9,
    'a copy exactly on its original is one mark',
  );
  assert.ok(Math.abs(read([mark(800, 500, 'b', 12, 30), ...twice]).fit - touching) < 0.02, 'a mark they all stand on');
  assert.equal(read(net(90).map((m) => ({ ...m, alpha: 5 }))).fit, 0, 'alpha is in percent');
  ok('A fit');
}

{
  const rng = mkRng(9);
  const dice = Array.from({ length: 4000 }, () => rng());
  let k = 0;
  const turning = (at) => () => {
    k = 0;
    return net(80, (x, y) => (dice[k++] < at(x, y) ? 'fish' : 'bird'));
  };
  const step = (t) => Math.min(1, Math.max(0, (t - 0.15) / 0.7));
  for (const [name, at] of [
    ['across', (x) => step(x / w)],
    ['down', (x, y) => step(y / h)],
    ['corner to corner', (x, y) => step((x / w + y / h) / 2)],
    ['from the middle', (x, y) => step(Math.hypot(x / w - 0.5, y / h - 0.5) / 0.6)],
  ]) {
    const m = read(turning(at)()).morph;
    assert.ok(m > 0.6, `${name} ${m}`);
  }
  k = 0;
  const three = read(
    net(80, (x) => ['bird', 'plain', 'fish'][Math.floor(2 * step(x / w) + dice[k++])] ?? 'fish'),
  ).morph;
  assert.ok(three > 0.6, `three families ${three}`);
  const border = read(net(80, (x) => (x < w / 2 ? 'fish' : 'bird'))).morph;
  assert.ok(border < 0.15, `a hard border ${border}`);
  const cut = (bands, t) => `f${Math.min(bands - 1, Math.floor(t * bands))}`;
  for (const bands of [2, 3, 4, 5])
    for (const [name, at] of [
      ['upright', (x) => x / w],
      ['level', (x, y) => y / h],
      ['slanted', (x, y) => (x / w + y / h) / 2],
      ['round', (x, y) => Math.hypot(x / w - 0.5, y / h - 0.5) / 0.72],
    ]) {
      const m = read(net(100, (x, y) => cut(bands, at(x, y)))).morph;
      assert.ok(m < 0.35, `${bands} hard ${name} bands ${m}`);
    }
  for (const cast of [4, 5]) {
    k = 0;
    const m = read(net(100, (x) => `f${Math.min(cast - 1, Math.floor((cast - 1) * step(x / w) + dice[k++]))}`)).morph;
    assert.ok(m > 0.5, `a change through ${cast} families ${m}`);
  }
  k = 0;
  assert.equal(read(net(260, (x) => (dice[k++] < step(x / w) ? 'fish' : 'bird'))).morph, 0, 'too few marks to say');
  assert.equal(read(net(80)).morph, 0, 'one family');
  // real items off the engine, with catalogue marks dealt from one family to the other
  const [one, other] = ['radial', 'linework'].map((c) => ASSETS.find((a) => a.category === c));
  for (const mode of ['grid', 'random', 'poisson', 'fibonacci']) {
    const real = build({ mode, count: 300 }, [one, other]).map((it, i) => ({
      ...it,
      assetId: (dice[i] < step(it.x / w) ? one : other).id,
    }));
    const dealt = stageMeasures(real, { w, h }).morph;
    assert.ok(dealt > 0.5, `real items on ${mode} ${dealt}`);
  }
  for (const seed of [1, 2, 3, 4, 5]) {
    const mixed = read(loose(160, seed, (x, y, r) => (r() < 0.5 ? 'fish' : 'bird'))).morph;
    assert.ok(mixed < 0.15, `mixed ${mixed}`);
  }
  const there = read(net(80, (x) => (Math.abs(x / w - 0.5) < 0.25 ? 'fish' : 'bird'))).morph;
  assert.ok(there < 0.2, `there and back ${there}`);
  ok('B morph');
}

{
  const disc = (r) => (x, y) => Math.hypot(x - w / 2, y - h / 2) > r;
  const hole = read(net(60, undefined, disc(260), 0.7)).ground;
  const figure = read(net(45, undefined, (x, y) => !(Math.abs(x - 800) < 110 && Math.abs(y - 500) < 330), 0.5)).ground; // a standing column
  assert.ok(hole > 0.8, `a round hole ${hole}`);
  assert.ok(figure > 0.6, `a column ${figure}`);
  const even = read(net(60, undefined, undefined, 0.7)).ground;
  const margin = read(net(60, undefined, (x, y) => !disc(300)(x, y), 0.7)).ground;
  assert.ok(even < 0.05, `an even field ${even}`);
  assert.ok(margin < 0.2, `one clump in the middle ${margin}`);
  const gaps = Array.from({ length: 24 }, (_, i) => read(loose(160, i + 1)).ground);
  assert.ok(gaps.reduce((a, v) => a + v, 0) / gaps.length < 0.12, `loose gaps ${gaps}`);
  assert.ok(Math.max(...gaps) < 0.4, `loose gaps ${gaps}`);
  // TOTEM off the engine: the same drifting field, with more and more of a ring in it
  const side = 56;
  const ring = packPicture({
    cols: side,
    rows: side,
    at: Float32Array.from({ length: side * side }, (_, i) => {
      const d = Math.hypot((i % side) - 27.5, Math.floor(i / side) - 27.5);
      return d < 27 && d > 12 ? 1 : 0;
    }),
  });
  for (const totemSense of ['shape', 'hole']) {
    const field = (totemLiteral) => {
      const params = {
        mode: 'totem',
        count: 640,
        scale: [0.3, 1],
        alpha: [45, 90],
        overlap: true,
        totemLiteral,
        totemSense,
        fillShape: ring,
      };
      return stageMeasures(build(params, ASSETS.slice(0, 3), { phylloSec: 0 }), { w, h }).ground;
    };
    const [alone, poster] = [field(0), field(1)];
    assert.ok(alone < 0.1 && poster > 0.5, `TOTEM as the ${totemSense}: alone ${alone}, poster ${poster}`);
  }
  ok('C ground');
}

{
  const some = loose(200, 8, (x) => (x < 700 ? 'a' : 'b'));
  const back = read([...some].reverse());
  for (const k of STAGE_MEASURES) assert.ok(Math.abs(read(some)[k] - back[k]) < 1e-6, `${k} in any order`);
  const noise = [
    null,
    mark(300, 300, 'z', 2, 1),
    mark(300, 300, 'z', 2, NaN),
    mark(300, 300, 'z', Infinity),
    mark(-900, 0),
    mark(NaN, 5),
    mark(400, 400, 'z', 0),
  ];
  assert.deepEqual(read([...some, ...noise]), read(some), 'what is not seen does not count');
  for (const items of [[], null, [mark(5, 5)], [mark(5, 5), mark(5, 5)]])
    for (const v of Object.values(read(items))) assert.ok(v >= 0 && v <= 1);
  // the same picture on a stage twice the size reads the same
  const twice = some.map((m) => ({ ...m, x: m.x * 2, y: m.y * 2, scale: m.scale * 2, scaleY: m.scaleY * 2 }));
  const [a, b] = [read(some), read(twice, { w: 2 * w, h: 2 * h })];
  for (const k of STAGE_MEASURES) assert.ok(Math.abs(a[k] - b[k]) < 0.02, `${k} at twice the size`);
  // every layout can be read, and at its fullest
  for (const mode of MODE_IDS) {
    const items = build({ mode, count: 800 }, ASSETS.slice(0, 3));
    const got = read(items);
    assert.deepEqual(Object.keys(got), [...STAGE_MEASURES]);
    for (const v of Object.values(got)) assert.ok(v >= 0 && v <= 1, `${mode} ${JSON.stringify(got)}`);
  }
  ok('D honest');
}

console.log(`stageMeasures.selfcheck: ${n} groups passed`);
