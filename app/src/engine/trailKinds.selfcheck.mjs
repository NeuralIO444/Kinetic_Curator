// trailKinds.selfcheck.mjs — teamLab TL4.4 (#2745): the trail is ONE kind, `trail:line`, and every system reads the
// same list: Canon derives from it, TASTE numeric `trail_line`, the BEATS lean row. Off is off.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRAIL_KIND_VOCAB, isTrailKind, trailsAmount, sceneTrailKinds } from './trailKinds.mjs';
import { CANON_CONTENT_FAMILIES, canonContent, canonContentOfFamily } from '../data/canon/content.js';
import { CONTENT_NUMERIC_KEYS, contentKindOfNumeric } from '../curator/contentFeatures.mjs';
import { FEATURES_VERSION } from '../curator/recipeFeatures.js';
import { unmappedKinds, moodOfKind, LEAN_FAMILY_VOCABS } from '../curator/beatsLeans.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

ok('one kind, `line` — frozen, and the one string every system uses', () => {
  assert.deepEqual([...TRAIL_KIND_VOCAB], ['line']);
  assert.ok(Object.isFrozen(TRAIL_KIND_VOCAB));
  assert.ok(isTrailKind('line') && !isTrailKind('ribbon') && !isTrailKind('strandbeest') && !isTrailKind(undefined));
});

ok('the TRAILS dial is the trail: > 0 stands, absent / 0 / negative / junk do not', () => {
  assert.deepEqual(sceneTrailKinds({ trails: 0.25 }), ['line']);
  assert.deepEqual(sceneTrailKinds({ trails: 1 }), ['line']);
  for (const lp of [
    undefined,
    null,
    {},
    { trails: 0 },
    { trails: -1 },
    { trails: 'on' },
    { trails: NaN },
    { trails: true },
  ])
    assert.deepEqual(sceneTrailKinds(lp), [], String(JSON.stringify(lp)));
  assert.equal(trailsAmount({ trails: 7 }), 1, 'past the dial it reads as the dial top');
});

ok(
  'Canon derives the record from the list (rule 1: no new list), with no lineage invented and no teamLab title',
  () => {
    assert.ok(CANON_CONTENT_FAMILIES.includes('trail'));
    assert.deepEqual(
      canonContentOfFamily('trail').map((r) => r.localId),
      [...TRAIL_KIND_VOCAB],
    );
    const r = canonContent('trail:line');
    assert.equal(r.family, 'trail');
    assert.equal(r.tradition, null);
    assert.equal(r.reference, null);
    assert.equal(r.owner, 'engine/trailKinds.mjs');
    assert.deepEqual([...r.styles], [], 'no Look names it, so no style');
    assert.ok(!/teamlab|koi|crow|orchid|enso|lamp/i.test(JSON.stringify(r)), 'no borrowed title or imagery');
  },
);

ok('TASTE sees it as trail_line inside the v5 batch: registered, no version bump, a one-kind 0/1 presence', () => {
  assert.equal(FEATURES_VERSION, 5, 'the v5 batch is still the one bump: no v6');
  assert.ok(CONTENT_NUMERIC_KEYS.includes('trail_line'));
  assert.equal(CONTENT_NUMERIC_KEYS.at(-1), 'trail_line', 'it joins last — no existing key moves');
  assert.deepEqual(contentKindOfNumeric('trail_line'), { family: 'trail', kind: 'line' });
});

ok('BEATS has a mood row for it (a draft, flagged) and the drift guard covers the new list', () => {
  assert.deepEqual(unmappedKinds(), []);
  assert.deepEqual([...LEAN_FAMILY_VOCABS.trail], [...TRAIL_KIND_VOCAB]);
  assert.equal(moodOfKind('trail', 'line'), 'shift');
});

ok('the list module draws nothing, deals nothing and imports nothing: a pure vocabulary', () => {
  const src = readFileSync(join(here, 'trailKinds.mjs'), 'utf8');
  assert.ok(!/^import /m.test(src), 'no imports');
  assert.ok(!/Math\.random|Date\.now|performance\.now/.test(src));
});

console.log(`trailKinds selfcheck: ${n} passed`);
