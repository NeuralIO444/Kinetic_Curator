// node src/engine/lifecycleStage.selfcheck.mjs
// teamLab TL3.2 (#2740, epic #2717, slice #2720) — the stage side of LIFECYCLE, pure (no resolver).
//   A  poses: grow / wither / scatter / regrow / rest, and live is the SAME item
//   B  the fold: first sight adopts, a new key grows, a gone key withers as a held ghost, a touch scatters then regrows
//   C  the piece cap: over the shared budget a cut scatters (fast) instead of withering, never a one-frame vanish
//   D  release and sweep: a cut whose key stays gone is released at regrow; a gone layer drops its citizens
//   E  time: rewind resets; the stage is deterministic; snapshot/restore continues identically
import assert from 'node:assert';
import {
  createLifecycleStage,
  lifecyclePose,
  LIFECYCLE_SCATTER_FRAC,
  LIFECYCLE_DRIFT_FRAC,
  LIFECYCLE_TOUCH_FRAC,
} from './lifecycleStage.mjs';
import { LIFECYCLE_BEATS } from './lifecycle.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const BEAT = 500; // ms
const item = (key, x = 100, y = 100, extra = {}) => ({ key, x, y, scale: 0.5, alpha: 80, assetId: 'a', ...extra });
const keysOf = (arr) => arr.map((i) => i.key);
/** Drive a stage one frame: loop ms = beats * 500. */
const frame = (st, beats, layers, opts = {}) => {
  st.begin({ loopMs: beats * BEAT, beatMs: BEAT, ...opts });
  const out = {};
  for (const [id, items] of Object.entries(layers)) out[id] = st.apply(id, items);
  st.end();
  return out;
};

ok('A: live is the same item; every other phase is a pose; rest is empty', () => {
  const it = item('k');
  assert.strictEqual(lifecyclePose(it, null), it);
  assert.strictEqual(lifecyclePose(it, { phase: 'live', progress: 1 }), it);
  const g = lifecyclePose(it, { phase: 'grow', progress: 0.25, seed: 1 });
  assert.equal(g.scale, 0.125);
  assert.equal(g.alpha, 20);
  const w = lifecyclePose(it, { phase: 'wither', progress: 0.5, seed: 1 });
  assert.equal(w.alpha, 40);
  assert.ok(w.scale < 0.5 && w.scale > 0.4);
  const s = lifecyclePose(it, { phase: 'scatter', progress: 1, seed: 7 });
  assert.ok(Math.abs(Math.hypot(s.x - 100, s.y - 100) - LIFECYCLE_SCATTER_FRAC * 0.5 * 100) < 1e-9);
  assert.equal(s.alpha, 0);
  const r0 = lifecyclePose(it, { phase: 'regrow', progress: 0, seed: 7 });
  assert.ok(
    Math.abs(Math.hypot(r0.x - 100, r0.y - 100) - LIFECYCLE_DRIFT_FRAC * 0.5 * 100) < 1e-9,
    'a regrow starts one drift away',
  );
  assert.equal(r0.alpha, 0);
  const r1 = lifecyclePose(it, { phase: 'regrow', progress: 1, seed: 7 });
  assert.equal(r1.x, 100);
  assert.equal(r1.y, 100);
  assert.equal(lifecyclePose(it, { phase: 'rest', progress: 0.5, seed: 1 }), null);
  const bare = { key: 'u', x: 1, y: 2 };
  assert.equal(
    lifecyclePose(bare, { phase: 'grow', progress: 0.5, seed: 1 }).alpha,
    50,
    'an item with no alpha reads 100',
  );
});

ok('B: first sight adopts live (the same array back); keyless items are never citizens', () => {
  const st = createLifecycleStage({ seed: 3 });
  const items = [item('a'), item('b'), { x: 5, y: 5 }];
  const out = frame(st, 0, { L: items });
  assert.strictEqual(out.L, items);
  const again = frame(st, 1, { L: items });
  assert.strictEqual(again.L, items, 'steady: the very same array (the idle fast path)');
  assert.equal(st.active(), false);
});

ok(
  'B: a deal grows in from exactly 0 over the grow beats; a cut is a held ghost that withers for the full 8 beats',
  () => {
    const st = createLifecycleStage({ seed: 3 });
    const a = item('a');
    frame(st, 0, { L: [a] });
    const b = item('b', 300, 100);
    let o = frame(st, 1, { L: [a, b] }).L;
    const nb = o.find((i) => i.key === 'b');
    assert.equal(nb.scale, 0, 'it starts at 0');
    assert.equal(nb.alpha, 0);
    o = frame(st, 2, { L: [a, b] }).L;
    assert.ok(o.find((i) => i.key === 'b').scale > 0);
    o = frame(st, 1 + LIFECYCLE_BEATS.grow, { L: [a, b] }).L;
    assert.strictEqual(
      o.find((i) => i.key === 'b'),
      b,
      'grown: the dealt item itself',
    );
    // cut b
    const t0 = 1 + LIFECYCLE_BEATS.grow;
    o = frame(st, t0 + 0.01, { L: [a] }).L;
    assert.deepEqual(keysOf(o), ['a', 'b'], 'a ghost stands where b was');
    const ghost0 = o.find((i) => i.key === 'b');
    assert.ok(ghost0.alpha > 79 && ghost0.alpha <= 80, 'it starts at its own alpha');
    assert.equal(ghost0.x, 300, 'held at its last pose');
    o = frame(st, t0 + 7.9, { L: [a] }).L;
    assert.ok(keysOf(o).includes('b'), 'still there at 7.9 beats');
    assert.ok(o.find((i) => i.key === 'b').alpha < 1);
    o = frame(st, t0 + 8.2, { L: [a] }).L;
    assert.deepEqual(keysOf(o), ['a'], 'gone only after the full wither');
  },
);

ok('B: a touch scatters (moves out, fades), rests (omitted), then regrows near its slot and lands exactly home', () => {
  const st = createLifecycleStage({ seed: 5 });
  const a = item('a', 100, 100);
  const c = item('c', 600, 400);
  frame(st, 0, { L: [a, c] });
  // the hand lands on a (inside TOUCH_FRAC of its drawn size)
  const reach = LIFECYCLE_TOUCH_FRAC * 0.5 * 100;
  let o = frame(st, 1, { L: [a, c] }, { hand: { x: 100 + reach - 1, y: 100 } }).L;
  assert.strictEqual(
    o.find((i) => i.key === 'c'),
    c,
    'a neighbour is untouched',
  );
  assert.equal(o.find((i) => i.key === 'a').x, 100, 'scatter starts at 0 progress');
  o = frame(st, 2, { L: [a, c] }).L;
  const mid = o.find((i) => i.key === 'a');
  assert.ok(Math.hypot(mid.x - 100, mid.y - 100) > 0 && mid.alpha < 80, 'moving out and fading');
  o = frame(st, 1 + LIFECYCLE_BEATS.scatter + 1, { L: [a, c] }).L;
  assert.ok(!keysOf(o).includes('a'), 'resting: the slot is empty');
  assert.ok(keysOf(o).includes('c'));
  const r = 1 + LIFECYCLE_BEATS.scatter + LIFECYCLE_BEATS.rest;
  o = frame(st, r + 0.01, { L: [a, c] }).L;
  const re = o.find((i) => i.key === 'a');
  assert.ok(re && re.alpha < 1, 'regrowing from 0');
  assert.ok(
    Math.hypot(re.x - 100, re.y - 100) <= LIFECYCLE_DRIFT_FRAC * 0.5 * 100 + 1e-9,
    'near its slot, within one drift',
  );
  o = frame(st, r + LIFECYCLE_BEATS.regrow + 0.01, { L: [a, c] }).L;
  assert.strictEqual(
    o.find((i) => i.key === 'a'),
    a,
    'home: the dealt item exactly',
  );
});

ok('B: the same drift on a replay; a different generation draws a different heading', () => {
  const run = () => {
    const st = createLifecycleStage({ seed: 5 });
    const a = item('a');
    frame(st, 0, { L: [a] });
    frame(st, 1, { L: [a] }, { touch: ['L|a'] });
    return frame(st, 8, { L: [a] }).L.find((i) => i.key === 'a');
  };
  assert.deepEqual(run(), run());
  const st = createLifecycleStage({ seed: 5 });
  const a = item('a');
  frame(st, 0, { L: [a] });
  frame(st, 1, { L: [a] }, { touch: ['L|a'] });
  const g0 = st.record.get('L|a').seed;
  frame(st, 9, { L: [a] });
  assert.notEqual(st.record.get('L|a').seed, g0, 'regrow = generation 1 = a new seed');
});

ok(
  'C: over the piece budget a cut scatters (2 beats) instead of withering (8), and still never vanishes in a frame',
  () => {
    const st = createLifecycleStage({ seed: 1 });
    const items = Array.from({ length: 10 }, (_, i) => item(`k${i}`, 50 * i, 50));
    frame(st, 0, { L: items }, { budgetLeft: 10 });
    const kept = items.slice(0, 4);
    let o = frame(st, 1, { L: kept }, { budgetLeft: 10 }).L; // 6 cut, budget 10, 4 stand: room for 6 ghosts → slow
    assert.equal(o.length, 10);
    assert.equal(st.record.get('L|k9').phase, 'wither');
    const st2 = createLifecycleStage({ seed: 1 });
    frame(st2, 0, { L: items }, { budgetLeft: 6 });
    o = frame(st2, 1, { L: kept }, { budgetLeft: 6 }).L; // budget 6, 4 stand: only 2 slow ghosts
    assert.equal(o.length, 10, 'every cut still leaves a pose: none vanishes');
    const phases = items.slice(4).map((i) => st2.record.get(`L|${i.key}`).phase);
    assert.equal(phases.filter((p) => p === 'wither').length, 2);
    assert.equal(phases.filter((p) => p === 'scatter').length, 4);
    o = frame(st2, 1 + LIFECYCLE_BEATS.scatter + 0.01, { L: kept }, { budgetLeft: 6 }).L;
    assert.equal(o.length, 6, 'the fast leavers are gone in 2 beats, the 2 slow ones remain');
  },
);

ok('D: a cut whose key stays gone is released when it would regrow; a returning key keeps its citizen', () => {
  const st = createLifecycleStage({ seed: 2 });
  const a = item('a');
  const b = item('b');
  frame(st, 0, { L: [a, b] });
  frame(st, 1, { L: [a] });
  const T = 1 + LIFECYCLE_BEATS.wither + LIFECYCLE_BEATS.rest;
  frame(st, T + 0.1, { L: [a] });
  assert.equal(st.record.get('L|b'), null, 'released at regrow: the deal moved on, no phantom');
  assert.equal(st.size, 1);
  // a key that comes back mid-wither stands as itself
  const st2 = createLifecycleStage({ seed: 2 });
  frame(st2, 0, { L: [a, b] });
  frame(st2, 1, { L: [a] });
  const o = frame(st2, 3, { L: [a, b] }).L;
  assert.equal(keysOf(o).filter((k) => k === 'b').length, 1, 'never doubled');
});

ok('D: a layer that is gone drops its citizens; a rewind of the loop clock resets everything', () => {
  const st = createLifecycleStage({ seed: 2 });
  frame(st, 0, { L1: [item('a')], L2: [item('z')] });
  frame(st, 1, { L1: [item('a')] });
  assert.deepEqual(st.record.ids(), ['L1|a']);
  frame(st, 5, { L1: [item('a')] });
  const o = frame(st, 1, { L1: [item('a'), item('n')] }); // time ran backwards
  assert.equal(o.L1.length, 2);
  assert.equal(st.record.get('L1|n').phase, 'live', 'first sight after a reset adopts');
});

ok('E: a snapshot taken mid-ghost and restored continues byte-identically to the uninterrupted run', () => {
  const a = item('a');
  const b = item('b', 300, 100);
  const script = (st, from, to) => {
    const outs = [];
    for (let beats = from; beats <= to + 1e-9; beats += 0.5)
      outs.push(JSON.stringify(frame(st, beats, { L: beats < 3 ? [a, b] : [a] }).L));
    return outs;
  };
  const whole = createLifecycleStage({ seed: 9 });
  const all = script(whole, 0, 14);
  const first = createLifecycleStage({ seed: 9 });
  script(first, 0, 5);
  const snap = JSON.parse(JSON.stringify(first.snapshotState()));
  const second = createLifecycleStage({ seed: 9 });
  second.restoreState(snap);
  const tail = script(second, 5.5, 14);
  assert.deepEqual(tail, all.slice(all.length - tail.length));
});

ok('E: snapshotState is null when nothing is held; restore of junk is an empty stage', () => {
  const st = createLifecycleStage();
  assert.equal(st.snapshotState(), null);
  for (const j of [null, 3, 'x', { layers: 4 }, { layers: { L: { prev: 1 } } }, { rec: { cit: 'no' } }]) {
    st.restoreState(j);
    assert.equal(st.size, 0);
  }
});

console.log(`lifecycleStage selfcheck: ${n} passed`);
