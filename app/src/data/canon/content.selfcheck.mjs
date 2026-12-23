// content.selfcheck.mjs — #2709: the content kinds are on file in Canon, derived from their shared lists.
//   node src/data/canon/content.selfcheck.mjs
import assert from 'node:assert/strict';
import {
  CANON_CONTENT,
  CANON_CONTENT_FAMILIES,
  canonContent,
  canonContentId,
  canonContentOfFamily,
} from './content.js';
import * as canon from './index.js';
import { PATTERN_KIND_VOCAB, PATTERN_DEAL_MODES } from '../../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB } from '../../engine/creatureKinds.mjs';
import { FX_KIND_VOCAB } from '../../fx/fxKinds.mjs';
import { FX_EFFECT_DEFS, FX_MENU_KINDS } from '../../fx/fxFilters.js';
import { BEAST_KIND_VOCAB } from '../../engine/beastKinds.mjs';
import { MATH_KIND_VOCAB } from '../../fx/mathKinds.mjs';
import { TRAIL_KIND_VOCAB } from '../../engine/trailKinds.mjs';
import { MATH_EFFECT_DEFS } from '../../fx/mathFilters.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

ok('every kind on each shared list has exactly one record, in list order — no new list', () => {
  const lists = {
    pattern: PATTERN_KIND_VOCAB,
    creature: CREATURE_KIND_VOCAB,
    fx: FX_KIND_VOCAB,
    beast: BEAST_KIND_VOCAB,
    math: MATH_KIND_VOCAB,
    trail: TRAIL_KIND_VOCAB, // teamLab TL4.4 (#2745)
  };
  assert.deepEqual(CANON_CONTENT_FAMILIES, Object.keys(lists));
  for (const [family, list] of Object.entries(lists))
    assert.deepEqual(
      canonContentOfFamily(family).map((r) => r.localId),
      [...list],
      family,
    );
  assert.deepEqual(
    Object.values(lists).map((l) => l.length),
    [8, 3, 20, 1, 12, 1] /* 7 patterns when it was ruled; LIVING joined 2026-12-23 */, // #2736: bloom joined the effect kinds (19 -> 20); TL4.4: the one trail kind
    'the counts the ruling names',
  );
  assert.equal(CANON_CONTENT.length, 45); // #2736: +bloom; TL4.4: +trail:line; +pattern:LIVING
  assert.equal(new Set(CANON_CONTENT.map((r) => r.id)).size, CANON_CONTENT.length, 'ids are unique');
});

ok('records are namespaced, frozen, and resolve by id', () => {
  for (const r of CANON_CONTENT) {
    assert.equal(r.id, canonContentId(r.family, r.localId));
    assert.equal(canonContent(r.id), r);
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.styles), r.id);
    assert.ok(typeof r.name === 'string' && r.name, r.id);
  }
  assert.equal(canonContent('pattern:READOUT'), null);
  assert.equal(canonContent('creature:strandbeest'), null, 'strandbeest is a beast');
});

ok('a pattern record carries whether the default deal deals it (the ruling: 3 dealt, 4 hand-only)', () => {
  const dealt = canonContentOfFamily('pattern')
    .filter((r) => r.dealt)
    .map((r) => r.localId);
  assert.deepEqual(dealt, [...PATTERN_DEAL_MODES]);
});

ok(
  'honest absence: a tradition is a [name, origin] pair or null; styles are derived from the Looks that name a kind',
  () => {
    for (const r of CANON_CONTENT) {
      assert.ok(r.tradition === null || (r.tradition.length === 2 && r.tradition.every((s) => s)), r.id);
      assert.ok(r.reference === null || typeof r.reference === 'string', r.id);
    }
    const styled = CANON_CONTENT.filter((r) => r.styles.length).map((r) => [r.id, [...r.styles]]);
    assert.deepEqual(
      styled,
      [['fx:slice', ['pixel']]],
      'BLOCK TEAR (pixel) declares its cut; no other Look names a kind',
    );
  },
);

ok("effect and math names are their catalogs' own labels, not retyped", () => {
  for (const r of canonContentOfFamily('fx')) assert.equal(r.name, FX_EFFECT_DEFS[r.localId].label, r.id);
  for (const r of canonContentOfFamily('math')) assert.equal(r.name, MATH_EFFECT_DEFS[r.localId].label, r.id);
});

ok('an effect record carries whether KINETIC deals it, from the deal list itself', () => {
  for (const r of canonContentOfFamily('fx')) assert.equal(r.dealt, FX_MENU_KINDS.includes(r.localId), r.id);
  assert.equal(canonContent('fx:slice').dealt, true, '#2466: the Slicer is dealt');
  assert.equal(canonContent('fx:dither').dealt, false);
  for (const r of [...canonContentOfFamily('beast'), ...canonContentOfFamily('math')])
    assert.ok(!('dealt' in r), `${r.id}: its list carries no deal flag`);
});

ok('lineage only where the code names a source: five in all, every other one null', () => {
  const withTradition = CANON_CONTENT.filter((r) => r.tradition).map((r) => r.id);
  assert.deepEqual(withTradition, ['pattern:REWRITE', 'pattern:LIVING', 'fx:dither', 'fx:riso', 'beast:strandbeest']);
  assert.ok(canonContentOfFamily('math').every((r) => r.tradition === null && r.reference === null));
  assert.equal(canonContent('math:gain').name, 'Gain');
});

ok('type is never a content record here (the poem system owns it)', () => {
  assert.ok(!CANON_CONTENT.some((r) => /type/i.test(r.family) || r.localId === 'type'));
});

ok('the Canon index exports the content records', () => {
  assert.equal(canon.CANON_CONTENT, CANON_CONTENT);
});

console.log(`canon content selfcheck: ${n} passed`);
