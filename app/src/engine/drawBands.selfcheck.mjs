// drawBands.selfcheck.mjs — WEAVE DO0 (#2894): the pure band partition and the drawLaw take stamp.
//
// Acceptance (the issue): stability inside each band; an absent stamp leaves takes byte-identical; mirror-copy keys stay
// with their source band. Plus the band law itself (spec §3, Matt's W1–W4 + C-D) and the stamp's fail-closed door.
import assert from 'node:assert/strict';
import {
  BANDS,
  bandOf,
  drawBands,
  DRAW_LAW_VERSION,
  DRAW_LAW_VERSIONS,
  LIVE_DRAW_LAW,
  drawLawStamp,
  checkDrawLawStamp,
} from './drawBands.mjs';
import { createPerformanceRecorder, checkPerformance } from '../gl/performanceFile.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const mark = (key, extra = {}) => ({ key, x: 0, y: 0, ...extra });
const poem = (j, suffix = '') => mark(`field-poet-piece-${j}${suffix}`);
const hero = (slot, lead = false) => mark(`h-${slot}`, { castSlot: slot, ...(lead ? { castLead: true } : {}) });

ok('bands, bottom to top: floor, marks, type, heroes, lead', () => {
  assert.deepEqual(BANDS, ['floor', 'marks', 'type', 'heroes', 'lead']);
});

ok('the band law: read off the fields the stage already carries', () => {
  assert.equal(bandOf(mark('p3-geo_tri_01')), 'marks');
  assert.equal(bandOf(poem(0)), 'type', 'a poem that does not lead');
  assert.equal(bandOf(poem(0), { poemLeads: true }), 'lead', 'casting rule 7: a leading poem is the lead');
  assert.equal(
    bandOf(poem(0), { isPlate: (it) => it.key.startsWith('field-') }),
    'lead',
    'C-D: a standing plate leads',
  );
  assert.equal(bandOf(hero('h1')), 'heroes');
  assert.equal(bandOf(hero('h0', true)), 'lead', 'W2: the lead figure');
  assert.equal(bandOf(mark('C#ground', { band: 'floor' })), 'floor', 'an explicit band wins (DO3 tags the floor)');
  assert.equal(bandOf(mark('x', { band: 'sky' })), 'marks', 'an unknown band is ignored');
  assert.equal(bandOf(null), 'marks');
});

ok('W2: the lead paints last — after every supporting hero, the poem and the marks', () => {
  const list = [hero('h0', true), hero('h1'), mark('a'), poem(0), hero('h2'), mark('b')];
  const out = drawBands(list).map((i) => i.key);
  assert.deepEqual(out, ['a', 'b', 'field-poet-piece-0', 'h-h1', 'h-h2', 'h-h0']);
  // a leading poem goes last, above every hero
  const withPoemLead = drawBands([poem(0), hero('h1'), mark('a'), poem(1)], { poemLeads: true }).map((i) => i.key);
  assert.deepEqual(withPoemLead, ['a', 'h-h1', 'field-poet-piece-0', 'field-poet-piece-1']);
});

ok('stable inside each band: the order a band came in is kept exactly', () => {
  const list = [];
  for (let i = 0; i < 40; i++) {
    const r = (i * 37) % 5;
    list.push(
      r === 0
        ? mark(`m${i}`)
        : r === 1
          ? poem(i)
          : r === 2
            ? hero(`h${i}`)
            : r === 3
              ? mark(`f${i}`, { band: 'floor' })
              : mark(`n${i}`),
    );
  }
  const out = drawBands(list);
  assert.equal(out.length, list.length);
  for (const b of BANDS) {
    assert.deepEqual(
      out.filter((i) => bandOf(i) === b),
      list.filter((i) => bandOf(i) === b),
      `${b}: same items, same relative order`,
    );
  }
  // bands are contiguous and in order
  const ranks = out.map((i) => BANDS.indexOf(bandOf(i)));
  for (let k = 1; k < ranks.length; k++) assert.ok(ranks[k] >= ranks[k - 1], 'non-decreasing band rank');
});

ok('pure: a new array of the same objects; the input is never mutated; an in-order list comes back equal', () => {
  const list = [mark('a'), poem(0), hero('h1')];
  const snap = JSON.stringify(list);
  const out = drawBands(list);
  assert.notEqual(out, list);
  assert.ok(
    out.every((it) => list.includes(it)),
    'the very item objects',
  );
  assert.equal(JSON.stringify(list), snap);
  assert.deepEqual(out, list, 'already in band order');
  assert.deepEqual(drawBands([]), []);
  assert.deepEqual(drawBands(undefined), []);
});

ok('W3 / acceptance: a mirror copy stays with its source band (its key extends the source key)', () => {
  // engine mirrorItems: copy key = `${key}-m${x}${y}`
  const list = [poem(0), poem(0, '-mx'), mark('a'), mark('a-mx'), hero('h1'), mark('h1-ish')];
  assert.equal(bandOf(poem(0, '-mx')), 'type');
  assert.equal(bandOf(poem(0, '-mx'), { poemLeads: true }), 'lead');
  const out = drawBands(list).map((i) => i.key);
  assert.deepEqual(out, ['a', 'a-mx', 'h1-ish', 'field-poet-piece-0', 'field-poet-piece-0-mx', 'h-h1']);
  assert.ok(out.indexOf('a-mx') === out.indexOf('a') + 1, 'a copy right after its original (W3)');
});

ok('the drawLaw stamp: law 0 is absent; the live law is 1 since DO1 (#2895) paints in bands', () => {
  assert.equal(DRAW_LAW_VERSION, 1);
  assert.deepEqual(DRAW_LAW_VERSIONS, [0, 1]);
  assert.equal(LIVE_DRAW_LAW, 1, 'DO1 (#2895): the stage paints in bands');
  assert.deepEqual(drawLawStamp(0), {});
  assert.deepEqual(drawLawStamp(), { drawLaw: 1 }, 'default = the live law');
  assert.deepEqual(drawLawStamp(1), { drawLaw: 1 });
  assert.throws(() => drawLawStamp(2), /not a known draw law/);
  assert.equal(checkDrawLawStamp(undefined), 0);
  assert.equal(checkDrawLawStamp(1), 1);
  for (const bad of [0, 2, '1', null, 1.5]) assert.throws(() => checkDrawLawStamp(bad), /not a stampable draw law/);
});

const finish = (opts) => {
  const r = createPerformanceRecorder(opts);
  r.onInput({ seed: 1 });
  r.onOutput({});
  return r.finish();
};

ok('acceptance: a law-0 take carries no key; the live default stamps drawLaw: 1 and validates', () => {
  const plain = finish({ drawLaw: 0 });
  assert.equal('drawLaw' in plain, false, 'a law-0 take carries no key');
  const stamped = finish({ drawLaw: 1 });
  assert.equal(JSON.stringify(finish({})), JSON.stringify(stamped), 'the default take is a live law-1 take (DO1)');
  const { drawLaw, ...rest } = stamped;
  assert.equal(JSON.stringify(rest), JSON.stringify(plain), 'the stamp is the only difference');
  assert.equal(drawLaw, 1);
  assert.doesNotThrow(() => checkPerformance(stamped));
  assert.throws(() => checkPerformance({ ...stamped, drawLaw: 7 }), /not a stampable draw law/);
});

console.log(`drawBands selfcheck: ${n} passed`);
