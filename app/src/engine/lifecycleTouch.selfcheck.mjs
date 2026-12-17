// node src/engine/lifecycleTouch.selfcheck.mjs
// teamLab TL3.3 (#2741, epic #2717, slice #2720) — a performer's touch TRANSFORMS a citizen (stage side, pure).
//   A  a touch regrows the citizen as ANOTHER kind drawn from the current deal pool, and it stays that kind
//   B  exempt: type/poem stamps, a user lock (id or item flag); no pool = no change
//   C  one transform per citizen per phrase (16 beats); the next phrase may transform again
//   D  the draw rides the registered `lifecycle-kind` channel: seeded, weighted by the deal, replay-identical
//   F  a held LAYER (the resolver's lockedLayers) exempts every citizen in it, and only that layer
//   E  snapshot/restore round-trips the transform; a snapshot with none carries no new key
import assert from 'node:assert';
import { createLifecycleStage, LIFECYCLE_KIND_CHANNEL, LIFECYCLE_PHRASE_BEATS } from './lifecycleStage.mjs';
import { LIFECYCLE_BEATS } from './lifecycle.mjs';
import { CULTURE_PHRASE_BEATS } from './cultureGait.mjs';
import { STRING_CHANNEL_GROUPS } from './kernel/rng.js';
import { POEM_ONLY_STAMP_IDS } from '../poets/placement.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const BEAT = 500;
const POEM = [...POEM_ONLY_STAMP_IDS][0];
const mk = (i, assetId, extra = {}) => ({
  key: `p${i}-${assetId}`,
  x: 100 * i,
  y: 100,
  scale: 0.5,
  alpha: 80,
  assetId,
  ...extra,
});
const deal = () => [mk(0, 'a'), mk(1, 'b'), mk(2, 'b'), mk(3, 'c'), mk(4, 'a'), mk(5, 'b')];
const frame = (st, beats, items, opts = {}) => {
  st.begin({ loopMs: beats * BEAT, beatMs: BEAT, seed: 11, ...opts });
  const out = st.apply('L', items);
  st.end();
  return out;
};
/** Touch the item at slot 0 on beat 1 and run to the end of its regrow. Returns the stage and the touched item's id. */
const touchAndRegrow = (items, opts = {}) => {
  const st = createLifecycleStage({ seed: 11 });
  frame(st, 0, items);
  const t = items[0];
  frame(st, 1, items, { hand: { x: t.x, y: t.y }, ...opts });
  const home = 1 + LIFECYCLE_BEATS.scatter + LIFECYCLE_BEATS.rest + LIFECYCLE_BEATS.regrow + 0.1;
  frame(st, home - 3, items);
  return { st, home, key: t.key };
};

ok('A: a touch regrows the citizen as another kind from the deal pool, and it keeps that kind', () => {
  const items = deal();
  const { st, home, key } = touchAndRegrow(items);
  const out = frame(st, home, items);
  const it = out.find((i) => i.key === key);
  assert.ok(it, 'the citizen stands again');
  assert.notEqual(it.assetId, 'a', 'another kind');
  assert.ok(['b', 'c'].includes(it.assetId), 'drawn from what the deal dealt');
  assert.equal(out.find((i) => i.key === 'p4-a').assetId, 'a', 'its neighbours are untouched');
  const later = frame(st, home + 6, items).find((i) => i.key === key);
  assert.equal(later.assetId, it.assetId, 'it stays that kind while it stands');
  assert.equal(later.x, items[0].x);
  assert.equal(later.scale, items[0].scale, 'home: only the kind differs from the dealt item');
});

ok('A: before the regrow nothing is swapped (the scatter still draws its own kind)', () => {
  const items = deal();
  const st = createLifecycleStage({ seed: 11 });
  frame(st, 0, items);
  frame(st, 1, items, { hand: { x: items[0].x, y: items[0].y } });
  const mid = frame(st, 2, items).find((i) => i.key === items[0].key);
  assert.equal(mid.assetId, 'a');
});

ok(
  'B: a type/poem stamp is exempt; a locked citizen (id or flag) is exempt; a one-kind deal has nobody to become',
  () => {
    const poem = [mk(0, POEM), mk(1, 'b'), mk(2, 'c')];
    const st = createLifecycleStage({ seed: 11 });
    frame(st, 0, poem);
    const a = frame(st, 1, poem, { hand: { x: poem[0].x, y: poem[0].y } });
    assert.strictEqual(a, poem, 'a poem stamp is never touched: the very same array');
    const byId = deal();
    const s2 = createLifecycleStage({ seed: 11 });
    frame(s2, 0, byId);
    assert.strictEqual(frame(s2, 1, byId, { hand: { x: 0, y: 100 }, locked: [`L|${byId[0].key}`] }), byId);
    const byFlag = [{ ...mk(0, 'a'), locked: true }, ...deal().slice(1)];
    const s3 = createLifecycleStage({ seed: 11 });
    frame(s3, 0, byFlag);
    assert.strictEqual(frame(s3, 1, byFlag, { hand: { x: 0, y: 100 } }), byFlag);
    const mono = [mk(0, 'a'), mk(1, 'a')];
    const { st: s4, home, key } = touchAndRegrow(mono);
    assert.equal(frame(s4, home, mono).find((i) => i.key === key).assetId, 'a', 'no other kind in the pool: unchanged');
  },
);

ok('C: one transform per citizen per phrase; the next phrase may transform it again', () => {
  const items = deal();
  const st = createLifecycleStage({ seed: 11 });
  frame(st, 0, items);
  const t = items[0];
  const hand = { hand: { x: t.x, y: t.y } };
  frame(st, 1, items, hand);
  const regrown = 1 + LIFECYCLE_BEATS.scatter + LIFECYCLE_BEATS.rest + LIFECYCLE_BEATS.regrow + 0.1;
  assert.ok(regrown < LIFECYCLE_PHRASE_BEATS, 'the whole transform fits one phrase');
  const first = frame(st, regrown, items, hand).find((i) => i.key === t.key);
  assert.equal(st.record.get(`L|${t.key}`).phase, 'live', 'a second touch in the same phrase does nothing');
  const again = frame(st, regrown + 1, items, hand).find((i) => i.key === t.key);
  assert.equal(again.assetId, first.assetId);
  assert.equal(again.alpha, 80);
  frame(st, LIFECYCLE_PHRASE_BEATS + 1, items, hand);
  assert.equal(st.record.get(`L|${t.key}`).phase, 'scatter', 'the next phrase: the same citizen can be touched again');
});

ok('D: the draw is on the registered lifecycle-kind channel, seeded, weighted and replay-identical', () => {
  assert.equal(LIFECYCLE_KIND_CHANNEL, 'lifecycle-kind');
  assert.equal(STRING_CHANNEL_GROUPS['lifecycle-kind'], 'asset');
  assert.equal(LIFECYCLE_PHRASE_BEATS, CULTURE_PHRASE_BEATS);
  const kindOf = (seed) => {
    const items = deal();
    const st = createLifecycleStage({ seed });
    frame(st, 0, items, { seed });
    frame(st, 1, items, { seed, hand: { x: 0, y: 100 } });
    frame(st, 7, items, { seed });
    return frame(st, 9.5, items, { seed }).find((i) => i.key === items[0].key).assetId;
  };
  assert.equal(kindOf(5), kindOf(5));
  const seen = new Set();
  const tally = { b: 0, c: 0 };
  for (let s = 1; s <= 200; s++) {
    const k = kindOf(s);
    seen.add(k);
    tally[k] += 1;
  }
  assert.deepEqual([...seen].sort(), ['b', 'c'], 'seeds reach every other kind');
  assert.ok(tally.b > tally.c, `weighted by the deal (b×3 vs c×1): ${tally.b} vs ${tally.c}`);
});

ok('E: a mid-regrow snapshot restores to the same frames; none carries no new key', () => {
  const items = deal();
  const run = (st, from, to) => {
    const o = [];
    for (let b = from; b <= to + 1e-9; b += 0.5)
      o.push(JSON.stringify(frame(st, b, items, b === 1 ? { hand: { x: 0, y: 100 } } : {})));
    return o;
  };
  const whole = createLifecycleStage({ seed: 11 });
  const all = run(whole, 0, 14);
  const first = createLifecycleStage({ seed: 11 });
  run(first, 0, 8.5);
  const snap = JSON.parse(JSON.stringify(first.snapshotState()));
  assert.ok(snap.pending || snap.kinds, 'the transform rides the snapshot');
  const second = createLifecycleStage({ seed: 11 });
  second.restoreState(snap);
  const tail = run(second, 9, 14);
  assert.deepEqual(tail, all.slice(all.length - tail.length));
  const calm = createLifecycleStage({ seed: 11 });
  frame(calm, 0, items);
  frame(calm, 1, items);
  const s = calm.snapshotState();
  assert.ok(!s || (!('kinds' in s) && !('phrases' in s) && !('pending' in s)), 'no transform, no key');
});

ok('F: lockedLayers exempts every citizen of a held layer and no other layer', () => {
  const st = createLifecycleStage({ seed: 11 });
  const a = deal();
  const b = deal();
  const run = (beats, hand, locked) => {
    st.begin({ loopMs: beats * BEAT, beatMs: BEAT, seed: 11, hand, lockedLayers: locked });
    const oa = st.apply('A', a);
    const ob = st.apply('B', b);
    st.end();
    return [oa, ob];
  };
  run(0);
  const [oa1, ob1] = run(1, { x: 0, y: 100 }, ['A']);
  assert.strictEqual(oa1, a, 'the held layer is untouched');
  assert.notStrictEqual(ob1, b, 'the other layer still scatters');
  assert.equal(st.record.get('A|' + a[0].key).phase, 'live');
  assert.equal(st.record.get('B|' + b[0].key).phase, 'scatter');
});

console.log(`lifecycleTouch selfcheck: ${n} passed`);
