// node src/engine/vacancies.selfcheck.mjs
// teamLab TL8.2 (#2756): reserved vacancies — which slots a layout holds empty, and when a density lean opens them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VACANCY_SHARE, isReserved, isVacant, openShare } from './vacancies.mjs';
import { SEASON_CAPS } from './seasons.mjs';
import { seasonItems } from './seasonStage.mjs';
import { STILL_CAPS } from './stillness.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('vacancies.selfcheck');

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);
const marks = (n) => Array.from({ length: n }, (_, i) => i);
const empty = (n, o) => marks(n).filter((i) => isVacant(i, o));

ok('1 one slot in every five is held, whatever the seed; the first five marks always stand', () => {
  assert.equal(VACANCY_SHARE, 0.2);
  for (const seed of SEEDS)
    for (let run = 0; run < 40; run++) {
      const held = [0, 1, 2, 3, 4].filter((k) => isReserved(run * 5 + k, { seed })).length;
      assert.equal(held, run === 0 ? 0 : 1, `${seed}/${run}`);
    }
  for (let n = 0; n <= 5; n++) assert.equal(empty(n, { seed: 9 }).length, 0);
});
ok('2 a slot’s state is its own number’s: a longer layout changes no earlier mark', () => {
  for (const density of [0, 0.06, 0.2])
    assert.deepEqual(
      empty(60, { density, seed: 5 }),
      empty(400, { density, seed: 5 }).filter((i) => i < 60),
    );
});
ok('3 the gaps are seeded and spread: not a column, and not the same for every seed', () => {
  const where = new Set(SEEDS.map((seed) => empty(50, { seed }).join()));
  assert.equal(where.size, SEEDS.length);
  for (const seed of SEEDS) assert.ok(new Set(empty(200, { seed }).map((i) => i % 5)).size >= 4);
});
ok('4 a lean up only ever opens more; a lean of 0, down or junk opens none', () => {
  for (const seed of SEEDS) {
    let before = empty(300, { seed });
    assert.equal(before.length, 59);
    for (const density of [-0.12, -1, NaN, undefined, null]) assert.deepEqual(empty(300, { density, seed }), before);
    for (let d = 0.01; d <= 0.3; d += 0.01) {
      const now = empty(300, { density: d, seed });
      assert.ok(now.every((i) => before.includes(i)));
      before = now;
    }
    assert.equal(before.length, 0);
  }
});
ok('5 what opens is what the lean asks: +12 % and +24 % of the standing marks, and never more than the layout', () => {
  const grown = (density) => {
    let standing = 0;
    let added = 0;
    for (const seed of SEEDS) {
      const rest = 1000 - empty(1000, { seed }).length;
      standing += rest;
      added += 1000 - empty(1000, { density, seed }).length - rest;
    }
    return added / standing;
  };
  assert.ok(Math.abs(grown(STILL_CAPS.density) - 0.12) < 0.005, String(grown(STILL_CAPS.density)));
  const both = STILL_CAPS.density + SEASON_CAPS.density;
  assert.ok(Math.abs(grown(both) - both) < 0.005);
  assert.ok(openShare(both) < 1, 'both leans at full strength still fit');
  for (const d of [1, 99, Infinity]) assert.ok(openShare(d) <= 1);
  for (const d of [0, -0.12, -9, NaN, undefined]) assert.equal(openShare(d), 0);
});
ok('6 no share, no slot; a hostile share stays a share', () => {
  for (const share of [0, -1, NaN, null, 'x'])
    for (const i of marks(100)) assert.equal(isVacant(i, { share, seed: 1 }), false);
  assert.ok(empty(100, { share: 9, seed: 1 }).length <= 50);
  for (const n of [NaN, 1.5, -5, null, undefined]) assert.equal(isVacant(n, { seed: 1 }), false);
});
ok(
  '7 the stage tags ordinary marks only: never a locked one, a hero, a word or a swarm body; no share, the same array',
  () => {
    const season = { density: 0, temperature: 0, vacancy: VACANCY_SHARE };
    const o = { season, palette: null, seed: 3 };
    const list = (over = {}) => marks(50).map((n) => ({ key: `p${n}-a`, seedOffset: n, alpha: 50, ...over }));
    const tagged = (items, more = {}) => seasonItems(items, { ...o, ...more }).filter((i) => i.vacant).length;
    assert.equal(tagged(list()), 9);
    assert.equal(tagged(list({ locked: true })), 0);
    assert.equal(tagged(list({ key: 'h1-a' })), 0);
    assert.equal(tagged(list({ key: 'field-1' })), 0);
    assert.equal(tagged(list(), { swarm: true }), 0);
    assert.equal(tagged(list(), { locks: { count: true } }), 0);
    const items = list();
    assert.equal(seasonItems(items, { ...o, season: { density: 0, temperature: 0 } }), items);
  },
);
ok('8 pure: no clock, no dice, no store', () => {
  const src = readFileSync(new URL('./vacancies.mjs', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    '',
  );
  assert.ok(!/import|Math\.random|Date\b|performance|window|useStore/.test(src));
});
console.log(`vacancies.selfcheck: ${passed} checks passed`);
