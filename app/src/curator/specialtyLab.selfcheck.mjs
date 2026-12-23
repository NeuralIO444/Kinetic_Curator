// specialtyLab.selfcheck.mjs — a picked specialist leans what WET LAB deals; nobody picked deals the hands it always dealt.
import assert from 'node:assert/strict';
import { ASSETS } from '../data/assets/index.js';
import { STYLES, TAG_VOCAB, assetStyle } from '../data/assetStyle.js';
import { CONSTRUCT_STYLE_IDS, constructVocabularyIds } from '../engine/constructRules.js';
import { constructKinPress } from '../panels/constructDeal.mjs';
import { shapeKinPress } from '../panels/shapeDeal.mjs';
import { curPress, dealLibrary, kinPress } from '../panels/wetLabDeal.mjs';
import { LAB_LEANS, LEAN_OPEN_EVERY, assetLean, leanFor, leanHand } from './specialtyLab.mjs';
import { SPECIALTIES } from './specialties.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const SEED = 4242;
const library = dealLibrary(ASSETS, []);
const byId = new Map(library.map((a) => [a.id, a]));
const deal = (press, personas, scope = 'weak') => kinPress({ scope, seed: SEED, press, library, bank: [], personas });
const styleIds = STYLES.map((s) => s.id ?? s);

ok('1 the table: one row per specialist, in the library’s own words, and every row finds shapes to lean to', () => {
  assert.deepEqual(Object.keys(LAB_LEANS).sort(), Object.keys(SPECIALTIES).sort());
  for (const [id, row] of Object.entries(LAB_LEANS)) {
    for (const s of row.styles) assert.ok(styleIds.includes(s) && CONSTRUCT_STYLE_IDS.includes(s), `${id} ${s}`);
    for (const t of row.tags) assert.ok(TAG_VOCAB.includes(t), `${id} ${t}`);
    const own = library.filter((a) => assetLean({ id, ...row }, a) > 0).length;
    assert.ok(own >= 20 && own < library.length * 0.8, `${id}: ${own} of ${library.length}`);
  }
});
ok('2 nobody picked, or DAVIS or LOIS: the hand the lab always dealt, creatures, shapes and constructs', () => {
  for (const personas of [undefined, null, [], [null, null], [null, 'davis'], [null, 'lois']])
    for (let p = 0; p < 4; p++) {
      assert.deepEqual(deal(p, personas), deal(p));
      const shape = { scope: 'any', seed: SEED, press: p, library };
      assert.deepEqual(shapeKinPress({ ...shape, personas }), shapeKinPress(shape));
    }
});
ok('3 creatures: the hand leans, is still six and still has shapes that do not lean; same press, same hand', () => {
  for (const id of Object.keys(LAB_LEANS)) {
    const who = { id, ...LAB_LEANS[id] };
    const leaning = (hand) => hand.filter((c) => assetLean(who, byId.get(c.body)) > 0).length;
    let plain = 0;
    let own = 0;
    for (let p = 0; p < 4; p++) {
      const r = deal(p, [null, id]);
      assert.equal(r.hand.length, 6);
      assert.equal(new Set(r.hand.map((c) => c.id)).size, 6);
      assert.equal(r.lean, id);
      assert.deepEqual(r, deal(p, [null, id]));
      plain += leaning(deal(p).hand);
      own += leaning(r.hand);
    }
    assert.ok(own > plain, `${id}: ${own} against ${plain}`);
  }
});
ok('4 a hand keeps at least a third as dealt, and a deal with nothing that leans is the plain deal', () => {
  const wide = Array.from({ length: 18 }, (_, i) => i);
  assert.deepEqual(
    leanHand(wide, 6, () => 0),
    [0, 1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    leanHand(wide, 6, (i) => (i >= 10 ? 1 : 0)),
    [10, 11, 12, 13, 0, 1],
  );
  assert.deepEqual(
    leanHand([1, 2], 6, () => 1),
    [1, 2],
  );
});
ok('5 CUR: three neighbours, the one that leans most marked', () => {
  const subject = deal(0).hand[0];
  const ask = { subject, cap: 'loose', seed: SEED, press: 1, library, bank: [] };
  assert.deepEqual(curPress({ ...ask, personas: [null, 'davis'] }), curPress(ask));
  const r = curPress({ ...ask, personas: ['carson', null] });
  assert.ok(r.hand.length > 0 && r.hand.length <= 3);
  assert.equal(r.picked, r.hand[0]);
  assert.equal(r.lean, 'carson');
});
ok('6 shapes: on ANY its own styles, with every third press open; a style the artist chose is theirs', () => {
  for (let p = 0; p < 12; p++) {
    const shape = { seed: SEED, press: p, library };
    const [first] = shapeKinPress({ ...shape, scope: 'any', personas: [null, 'mohr'] });
    if (p % LEAN_OPEN_EVERY === LEAN_OPEN_EVERY - 1)
      assert.deepEqual(first, shapeKinPress({ ...shape, scope: 'any' })[0]);
    else assert.ok(LAB_LEANS.mohr.styles.includes(first.style));
    assert.equal(shapeKinPress({ ...shape, scope: 'organic', personas: [null, 'mohr'] })[0].style, 'organic');
  }
});
ok('7 constructs: only from the shapes the artist kept, its own style first when there is one', () => {
  const keep = (style) =>
    constructVocabularyIds(style)
      .slice(0, 3)
      .map((asset) => ({ style, asset }));
  const press = (shelf, personas) =>
    constructKinPress({
      scope: 'any',
      seed: SEED,
      press: 0,
      personas,
      ctx: { shelf, findAsset: (id) => ASSETS.find((a) => a.id === id), assetAttach: null },
    });
  const both = [...keep('organic'), ...keep('swiss')];
  assert.ok(press(both, [null, 'mohr']).every((c) => c.style === 'swiss'));
  assert.ok(press(both, [null, 'oxman']).every((c) => c.style === 'organic'));
  assert.deepEqual(press(keep('organic'), [null, 'mohr']), press(keep('organic')));
  assert.deepEqual(press([], [null, 'mohr']), []);
});
ok('8 a voice and a horn both picked take turns', () => {
  assert.deepEqual(
    [0, 1, 2].map((p) => leanFor(['carson', 'oxman'], p).id),
    ['carson', 'oxman', 'carson'],
  );
  assert.equal(leanFor(['carson', 'davis'], 1).id, 'carson');
  assert.equal(leanFor(['toString'], 0), null);
  assert.equal(typeof assetStyle(library[0]), 'string');
});
console.log(`specialtyLab.selfcheck: ${n} checks passed`);
