// stageClearing.selfcheck.mjs — LOIS's cut: a few big marks stay, whole and in place, and amount 0 is today's frame.
import assert from 'node:assert/strict';
import { CLEAR_KEEP, createStageClearing } from './stageClearing.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const W = 1000;
const H = 700;
const LAYERS = [
  { id: 'L1', type: 'content' },
  { id: 'P', type: 'pattern' },
];
const mark = (i, o = {}) => ({
  layer: 'L1',
  key: `k${i}`,
  x: 50 + ((i * 137) % 900),
  y: 40 + ((i * 89) % 620),
  scaleX: 0.2 + (i % 10) * 0.1,
  scaleY: 0.2 + (i % 10) * 0.1,
  opacity: 0.9,
  ...o,
});
const stage = (count = 60) => Array.from({ length: count }, (_, i) => mark(i));
const at = { layers: LAYERS, w: W, h: H };
const clear = (list, amount, apply = createStageClearing()) => apply(structuredClone(list), { ...at, amount });
const lit = (list) => list.filter((it) => it.opacity > 0).map((it) => it.key);

ok('A1 amount 0, a missing amount and nonsense touch nothing', () => {
  const s = stage();
  for (const a of [0, undefined, null, NaN]) assert.deepEqual(clear(s, a), s);
});
ok('A2 at full, five bodies stay, they are big ones, and they stand apart', () => {
  const s = stage();
  const out = clear(s, 1);
  const kept = out.filter((it) => it.opacity > 0);
  assert.equal(kept.length, CLEAR_KEEP);
  const size = new Map(s.map((it) => [it.key, it.scaleX]));
  assert.ok(kept.every((it) => size.get(it.key) >= 0.8));
  for (const a of kept)
    for (const b of kept) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 0.26 * H - 1e-9);
});
ok('A3 size is weight: on the way the small ones go first, no mark that leaves moves, and nothing jumps', () => {
  const s = stage();
  const kept = new Set(lit(clear(s, 1)));
  const left = (a) =>
    clear(s, a)
      .filter((it) => !kept.has(it.key))
      .sort((p, q) => p.scaleX - q.scaleX);
  const half = left(0.5);
  assert.ok(half[0].opacity < 0.2 && half.at(-1).opacity > 0.7, `${half[0].opacity} ${half.at(-1).opacity}`);
  clear(s, 0.5).forEach((it, i) => {
    if (kept.has(it.key)) return;
    assert.ok(it.x === s[i].x && it.y === s[i].y && it.scaleX === s[i].scaleX);
  });
  for (let a = 0.02; a <= 1.0001; a += 0.02) {
    const was = new Map(clear(s, a - 0.02).map((it) => [it.key, it.opacity]));
    for (const it of clear(s, a)) assert.ok(Math.abs(it.opacity - was.get(it.key)) < 0.06, `${it.key} at ${a}`);
  }
  assert.ok(left(1).every((it) => it.opacity === 0));
});
ok('A3b the lean and the swing: the marks that stay draw in a little before, and grow a little past', () => {
  const s = stage();
  const kept = lit(clear(s, 1));
  const big = (a) => clear(s, a).find((it) => it.key === kept[0]).scaleX;
  assert.ok(big(-0.07) < big(0) && big(1.09) > big(1));
  assert.deepEqual(
    clear(s, -0.07).map((it) => it.opacity),
    s.map((it) => it.opacity),
  );
  assert.ok(clear(s, 1.09).every((it) => it.opacity >= 0));
});
ok('A4 who stays is held while things move, and a body that leaves is replaced', () => {
  const apply = createStageClearing();
  const first = lit(clear(stage(), 1, apply));
  const moved = stage().map((it, i) => ({ ...it, x: 1 + ((it.x + i * 31) % 990), y: 1 + ((it.y + i * 17) % 690) }));
  assert.deepEqual(lit(clear(moved, 1, apply)), first);
  const without = moved.filter((it) => it.key !== first[0]);
  const next = lit(clear(without, 1, apply));
  assert.equal(next.length, CLEAR_KEEP);
  for (const k of first.slice(1)) assert.ok(next.includes(k));
  clear(moved, 0, apply); // a new cut chooses again
  assert.deepEqual(lit(clear(stage(), 1, apply)), first);
});
ok('A4b a take joined halfway keeps the marks it was recorded with', () => {
  const live = createStageClearing();
  clear(stage(), 1, live);
  const moved = stage().map((it, i) => ({ ...it, x: 1 + ((it.x + i * 31) % 990), scaleX: 0.2 + ((i * 7) % 10) * 0.1 }));
  const kept = live.held();
  const drawn = clear(moved, 1, live);
  assert.notDeepEqual(lit(clear(moved, 1)), lit(drawn), 'chosen afresh it would be another five');
  assert.deepEqual(createStageClearing()(structuredClone(moved), { ...at, amount: 1, kept }), drawn);
});
ok('A5 a figure of many parts stays or goes whole, and grows about itself', () => {
  const parts = [0, 1, 2].map((p) =>
    mark(500, { key: `big#${p}`, x: 500 + p * 20, y: 350, scaleX: p ? 0.5 : 1.3, scaleY: p ? 0.5 : 1.3 }),
  );
  const small = [0, 1, 2].map((p) => mark(501, { key: `tiny#${p}`, scaleX: 0.1, scaleY: 0.1 }));
  const out = clear([...stage(), ...parts, ...small], 1);
  const big = out.filter((it) => it.key.startsWith('big#'));
  assert.ok(big.every((it) => it.opacity > 0));
  assert.ok(out.filter((it) => it.key.startsWith('tiny#')).every((it) => it.opacity === 0));
  const k = big[0].scaleX / 1.3;
  assert.ok(Math.abs(big[2].x - big[0].x - 40 * k) < 1e-9);
});
ok('A6 a pattern under the stage goes too and never takes a place; a stage of five or fewer is left alone', () => {
  const s = [...stage(), mark(700, { layer: 'P', key: 'pat', scaleX: 5, scaleY: 5 })];
  assert.equal(clear(s, 1).at(-1).opacity, 0);
  const few = stage(CLEAR_KEEP);
  assert.deepEqual(clear(few, 1), few);
});
ok('A7 a stage of equal marks still gives five, the same five every time', () => {
  const s = stage().map((it) => ({ ...it, scaleX: 0.4, scaleY: 0.4 }));
  assert.deepEqual(lit(clear(s, 1)), lit(clear(s, 1)));
  assert.equal(lit(clear(s, 1)).length, CLEAR_KEEP);
});
console.log(`stageClearing.selfcheck: ${n} checks passed`);
