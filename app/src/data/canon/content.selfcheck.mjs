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

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

ok('every kind on each shared list has exactly one record, in list order — no new list', () => {
  assert.deepEqual(CANON_CONTENT_FAMILIES, ['pattern', 'creature']);
  assert.deepEqual(
    canonContentOfFamily('pattern').map((r) => r.localId),
    [...PATTERN_KIND_VOCAB],
  );
  assert.deepEqual(
    canonContentOfFamily('creature').map((r) => r.localId),
    [...CREATURE_KIND_VOCAB],
  );
  assert.equal(CANON_CONTENT.length, PATTERN_KIND_VOCAB.length + CREATURE_KIND_VOCAB.length);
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
  'honest absence: a tradition is a [name, origin] pair or null; style lists are empty (no Look names a kind yet)',
  () => {
    for (const r of CANON_CONTENT) {
      assert.ok(r.tradition === null || (r.tradition.length === 2 && r.tradition.every((s) => s)), r.id);
      assert.ok(r.reference === null || typeof r.reference === 'string', r.id);
      assert.deepEqual([...r.styles], [], r.id);
    }
  },
);

ok('type is never a content record here (the poem system owns it)', () => {
  assert.ok(!CANON_CONTENT.some((r) => /type/i.test(r.family) || r.localId === 'type'));
});

ok('the Canon index exports the content records', () => {
  assert.equal(canon.CANON_CONTENT, CANON_CONTENT);
});

console.log(`canon content selfcheck: ${n} passed`);
