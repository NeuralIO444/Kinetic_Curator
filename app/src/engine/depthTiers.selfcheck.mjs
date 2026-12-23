// node src/engine/depthTiers.selfcheck.mjs
// While a Look changes, the depth tier count travels through fractions. No mark may jump in size on the way, and a whole
// count gives exactly the sizes it always did. Takes from before mark law 2 keep the old arithmetic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeGeometrySoA, geometrySignature, tierDepth } from './placement.js';

const base = { mode: 'grid', count: 60, seed: 7, jitter: 0, density: 60, canvasW: 900, canvasH: 640 };
const depths = (zTiers, easedTiers) => {
  const soa = computeGeometrySoA({ ...base, zTiers, easedTiers });
  return [...soa.depth.slice(0, soa.n)];
};
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
ok('whole counts are the sizes they always were', () => {
  for (let t = 1; t <= 10; t++) assert.deepEqual(depths(t, true), depths(t, false));
});
ok('on the way from 3 tiers to 1 every mark stays in range and never jumps', () => {
  let was = depths(3, true);
  for (let t = 3; t >= 1; t -= 0.01) {
    const now = depths(t, true);
    now.forEach((d, i) => {
      assert.ok(d >= 0.6 - 1e-9 && d <= 1.4 + 1e-9, `mark ${i} at ${t}: ${d}`);
      assert.ok(Math.abs(d - was[i]) < 0.02, `mark ${i} jumps at ${t}`);
    });
    was = now;
  }
  assert.ok(Math.max(...depths(1.0094, false)) > 60, 'the old arithmetic did blow up here');
  assert.equal(tierDepth(3, 1), 1);
});
ok('the loop turns it on with mark law 2 and the placement cache knows the difference', () => {
  assert.notDeepEqual(
    geometrySignature({ ...base, zTiers: 2.5, easedTiers: true }),
    geometrySignature({ ...base, zTiers: 2.5 }),
  );
  const loop = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('easedTiers: input.markLaw >= MARK_MOTION_LAW'));
});
console.log(`depthTiers.selfcheck: ${n} checks passed`);
