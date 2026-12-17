// node src/engine/lifecycleStillness.selfcheck.mjs
// teamLab TL8.2 (#2756): the lifecycle stage under stillness — the moving hand withers, empty slots grow and close, freed slots hurry.
import assert from 'node:assert/strict';
import { createLifecycleStage } from './lifecycleStage.mjs';
import { LIFECYCLE_BEATS } from './lifecycle.mjs';
import { POEM_ONLY_STAMP_IDS } from '../poets/placement.js';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('lifecycleStillness.selfcheck');

const BEAT = 500;
const mark = (n, over = {}) => ({ key: `p${n}-a`, assetId: 'a', x: n * 400, y: 100, scale: 1, alpha: 80, ...over });
const SWEEP = { x0: 350, y0: 100, x1: 450, y1: 100 }; // passes p1 only
/** One frame. */
const step = (st, beat, items, o = {}) => {
  st.begin({ loopMs: beat * BEAT, beatMs: BEAT, seed: 1, ...o });
  const out = st.apply('L', items);
  st.end();
  return out;
};
const phase = (st, n) => st.record.get(`L|p${n}-a`)?.phase ?? null;

ok('1 what a moving hand passes withers, slowly; the rest stand, the very same items', () => {
  const st = createLifecycleStage();
  const items = [mark(0), mark(1), mark(2)];
  step(st, 0, items);
  const hit = step(st, 1, items, { sweep: SWEEP });
  assert.deepEqual(
    [0, 1, 2].map((n) => phase(st, n)),
    ['live', 'wither', 'live'],
  );
  assert.equal(hit.length, 3, 'never gone in a frame');
  assert.ok(hit[0] === items[0] && hit[2] === items[2]);
  const half = step(st, 1 + LIFECYCLE_BEATS.wither / 2, items);
  assert.ok(half[1].alpha > 0 && half[1].alpha < 80 && half[1].x === 400, 'in place, half faded');
  assert.equal(step(st, 1 + LIFECYCLE_BEATS.wither + 1, items).length, 2, 'its slot rests');
  const { wither, rest, regrow } = LIFECYCLE_BEATS;
  assert.equal(step(st, 1 + wither + rest + regrow + 0.01, items), items, 'and it stands again, the kind it was');
});
ok(
  '2 the exemptions are the touch’s: type, a locked mark, a held layer, once a phrase; a touch wins over the sweep',
  () => {
    const poem = [...POEM_ONLY_STAMP_IDS][0];
    for (const [item, o] of [
      [mark(1, { assetId: poem }), {}],
      [mark(1, { locked: true }), {}],
      [mark(1), { locked: ['L|p1-a'] }],
      [mark(1), { lockedLayers: ['L'] }],
    ]) {
      const st = createLifecycleStage();
      step(st, 0, [item]);
      step(st, 1, [item], { sweep: SWEEP, ...o });
      assert.equal(phase(st, 1), 'live');
    }
    const st = createLifecycleStage();
    step(st, 0, [mark(1)]);
    step(st, 0.1, [mark(1)], { sweep: SWEEP });
    step(st, 14.5, [mark(1)]);
    step(st, 14.6, [mark(1)], { sweep: SWEEP });
    assert.equal(phase(st, 1), 'live', 'once a phrase');
    step(st, 16.1, [mark(1)], { sweep: SWEEP });
    assert.equal(phase(st, 1), 'wither', 'the next phrase');
    const t = createLifecycleStage();
    step(t, 0, [mark(1)]);
    step(t, 1, [mark(1)], { sweep: SWEEP, hand: { x: 400, y: 100 } });
    assert.equal(phase(t, 1), 'scatter');
  },
);
ok('3 no sweep, no regrow: the same arrays back, so a frame without stillness is the frame it was', () => {
  const st = createLifecycleStage();
  const items = [mark(0), mark(1)];
  for (let b = 0; b < 20; b++) assert.equal(step(st, b, items, { sweep: undefined, regrow: undefined }), items);
});
ok('4 a slot that opens grows in from 0, in place; its neighbours are the very same items', () => {
  const st = createLifecycleStage();
  const closed = [mark(0), mark(1, { vacant: true }), mark(2)];
  const open = [mark(0), mark(1), mark(2)];
  step(st, 0, closed);
  for (let b = 1; b <= 20; b++) step(st, b, closed); // the opening fade is over (check 6)
  assert.equal(step(st, 21, closed).length, 2);
  assert.equal(phase(st, 1), null, 'an empty slot is nobody');
  let before = 0;
  for (let i = 0; i <= 32; i++) {
    const out = step(st, 22 + i / 16, open);
    const it = out.find((m) => m.key === 'p1-a');
    assert.ok(out.includes(open[0]) && out.includes(open[2]));
    assert.ok(it.x === 400 && it.y === 100 && it.scale >= before && it.scale - before < 0.15, `${i}: ${it.scale}`);
    before = it.scale;
  }
  assert.equal(before, 1);
});
ok('5 a slot that closes only fades: it withers in place over the full decay, then is nobody again', () => {
  const st = createLifecycleStage();
  const open = [mark(0), mark(1)];
  const closed = [mark(0), mark(1, { vacant: true })];
  step(st, 0, open);
  let before = 80;
  for (let i = 0; i <= LIFECYCLE_BEATS.wither * 8; i++) {
    const it = step(st, 1 + i / 8, closed).find((m) => m.key === 'p1-a');
    if (!it) {
      assert.ok(before < 3, `gone at ${before}`);
      break;
    }
    assert.ok(it.x === 400 && it.alpha <= before && before - it.alpha < 4);
    before = it.alpha;
  }
  step(st, 1 + LIFECYCLE_BEATS.wither + LIFECYCLE_BEATS.rest + 0.5, closed);
  assert.equal(phase(st, 1), null);
});
ok('6 LIFECYCLE switched on over a standing picture: the reserved marks fade out, never in a frame', () => {
  const st = createLifecycleStage();
  const items = [mark(0), mark(1, { vacant: true }), mark(2)];
  const first = step(st, 0, items);
  assert.equal(first.length, 3);
  assert.ok(
    first.every((m) => !('vacant' in m)),
    'the tag is the stage’s own',
  );
  assert.equal(first.find((m) => m.key === 'p1-a').alpha, 80);
  assert.equal(step(st, 20, items).length, 2);
});
ok('7 a slot that opens again while it withers keeps its one body: never two, never a jump up', () => {
  const st = createLifecycleStage();
  const open = [mark(1)];
  const closed = [mark(1, { vacant: true })];
  step(st, 0, open);
  step(st, 1, closed);
  const was = step(st, 4, closed)[0].alpha;
  const back = step(st, 4.05, open);
  assert.equal(back.length, 1);
  assert.ok(Math.abs(back[0].alpha - was) < 4);
});
ok('8 the regrow lean hurries a freed slot: a touched citizen stands again sooner', () => {
  const back = (regrow) => {
    const st = createLifecycleStage();
    step(st, 0, [mark(1)]);
    step(st, 0, [mark(1)], { touch: ['L|p1-a'] });
    for (let b = 1 / 16; ; b += 1 / 16) {
      step(st, b, [mark(1)], { regrow });
      if (phase(st, 1) === 'live') return b;
    }
  };
  assert.equal(back(0), 8);
  assert.ok(back(0.5) <= 6.1, String(back(0.5)));
});
ok('9 a snapshot taken mid-change carries on exactly', () => {
  const closed = [mark(0), mark(1, { vacant: true }), mark(2)];
  const a = createLifecycleStage();
  step(a, 0, closed);
  step(a, 3, closed, { sweep: { x0: 750, y0: 100, x1: 850, y1: 100 } });
  const b = createLifecycleStage();
  b.restoreState(JSON.parse(JSON.stringify(a.snapshotState())));
  for (let t = 3.5; t < 30; t += 0.5) {
    const items = t > 12 ? [mark(0), mark(1), mark(2)] : closed;
    assert.deepEqual(step(b, t, items), step(a, t, items), String(t));
  }
});
console.log(`lifecycleStillness.selfcheck: ${passed} checks passed`);
