// depthKey.selfcheck.mjs — WEAVE WV0 (#2898): sleight's depth key and wavefront, extracted byte-identical from
// itemMorph.mjs so the live weave (WV1/WV2) and sleight (#2868) share one copy.
//
// Pinned: each function is exactly the expression blendItems inlined before the extraction (so every morph is bit for
// bit what it was); the sort is stable; the key settles at ORDER_SETTLE; the wavefront is centroid-out; and itemMorph
// carries no second copy. (At extraction, 3,000 blendItems frames over 300 random scenes matched the pre-extraction
// module byte for byte; the itemMorph / beatChoreo / stateWave / tintWash suites stay green.)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORDER_SETTLE, depthWeight, depthKey, sortByDepthKey, wavefront } from './depthKey.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('the weight is the old inline expression and settles at ORDER_SETTLE', () => {
  assert.equal(ORDER_SETTLE, 0.9);
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    assert.equal(depthWeight(t), Math.min(1, t / 0.9));
  }
  assert.equal(depthWeight(0.9), 1);
  assert.equal(depthWeight(0.95), 1);
});

ok('the key is the old inline expression, bit for bit', () => {
  for (let i = 0; i < 500; i++) {
    const a = ((i * 7919) % 1000) / 997;
    const b = ((i * 104729) % 1000) / 991;
    const w = (i % 101) / 100;
    assert.ok(Object.is(depthKey(a, b, w), (1 - w) * a + w * b));
  }
  assert.equal(depthKey(0.3, 0.8, 0), 0.3, 'w 0 = from rank');
  assert.equal(depthKey(0.3, 0.8, 1), 0.8, 'w 1 = to rank');
});

ok('the sort is stable (ties keep emission order) and returns the items', () => {
  const entries = [
    { k: 1, o: 'a' },
    { k: 0, o: 'b' },
    { k: 1, o: 'c' },
    { k: 0, o: 'd' },
    { k: 0.5, o: 'e' },
  ];
  assert.deepEqual(sortByDepthKey(entries), ['b', 'd', 'e', 'a', 'c']);
});

ok('the wavefront: distance from the centroid, normalized by the farthest; junk reads as 0', () => {
  const wf = wavefront([
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 5, y: 'x' },
  ]);
  // centroid (5, 0): the junk y reads 0
  assert.deepEqual(wf.ds, [5, 5, 0]);
  assert.equal(wf.maxD, 5);
  assert.equal(wavefront([]).maxD, 1, 'empty list never divides by 0');
  assert.equal(wavefront([{ x: 3, y: 3 }]).maxD, 1, 'one item sits at the centroid');
});

ok('itemMorph carries no second copy: it imports the shared pieces', () => {
  const src = readFileSync(new URL('./itemMorph.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("import { depthKey, depthWeight, sortByDepthKey, wavefront } from './depthKey.mjs';"));
  assert.ok(!/const ORDER_SETTLE\s*=/.test(src), 'no local ORDER_SETTLE');
  assert.ok(!/function wavefront\(/.test(src), 'no local wavefront');
  assert.ok(!/\(1 - w\) \* fromRank/.test(src), 'no inline key');
});

console.log(`depthKey selfcheck: ${n} passed`);
