// bgWhiteGrid.selfcheck.mjs — #2911: bgWhiteScene's white-field predicate and wait bounds, without a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gridStats, marksOnWhite, standingScene, waitVerdict } from './bgWhiteGrid.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const grid = (cell) => ({ n: 7, grid: Array.from({ length: 1024 }, (_, i) => cell(i)).flat() });
const colour = (i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256];

ok('a white field carrying marks passes', () => {
  const s = gridStats(grid((i) => (i % 3 ? [255, 255, 255] : colour(i))));
  assert.deepEqual(s.modal, [255, 255, 255]);
  assert.ok(marksOnWhite(s), JSON.stringify(s));
});

ok('a pure-white blank (the #2487 defect) fails', () => {
  const s = gridStats(grid(() => [255, 255, 255]));
  assert.equal(standingScene(s), false);
  assert.equal(marksOnWhite(s), false);
  assert.equal(marksOnWhite(gridStats(null)), false);
});

ok('the two CI hang grids still fail: a standing scene, but its modal cell is not white', () => {
  for (const s of [
    { n: 756, modal: [8, 8, 8], devShare: 0.874, distinct: 589, range: 205 }, // PR #2948
    { n: 795, modal: [0, 0, 0], devShare: 0.966, distinct: 623, range: 205 }, // main at ca14862
  ]) {
    assert.ok(standingScene(s));
    assert.equal(marksOnWhite(s), false);
  }
});

const BOUNDS = { frameBudget: 2400, deadlineMs: 240000, stallMs: 120000 };
ok('a slow runner that never meets the criterion ends on the deadline, far under the frame budget', () => {
  // the PR #2948 pace: 714 presented frames in 1434 s
  assert.equal(waitVerdict({ frames: 60, elapsedMs: 120000, stalledMs: 2000 }, BOUNDS), null);
  assert.match(waitVerdict({ frames: 120, elapsedMs: 241000, stalledMs: 2000 }, BOUNDS), /240 s deadline/);
  assert.match(waitVerdict({ frames: 2400, elapsedMs: 1000, stalledMs: 0 }, BOUNDS), /frame budget/);
  assert.match(waitVerdict({ frames: 3, elapsedMs: 1000, stalledMs: 120001 }, BOUNDS), /stopped advancing/);
});

ok('the browser suite pins the factory scene and uses these bounds', () => {
  const src = readFileSync(new URL('./bgWhiteScene.selfcheck.mjs', import.meta.url), 'utf8');
  assert.match(src, /\/Kinetic_Curator\/\?boot=factory`/);
  assert.match(src, /from '\.\/bgWhiteGrid\.mjs'/);
  assert.match(src, /waitVerdict\(/);
});

console.log(`bgWhiteGrid.selfcheck: ok (${n} groups)`);
