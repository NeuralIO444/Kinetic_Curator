// beastCategory.selfcheck.mjs — #2709 beasts slice 2: a beast tile is its own category, never "creature".
//   node src/engine/beastCategory.selfcheck.mjs
//
// The ruling: a beast tile must not read "creature". The pins: every new beast tile mints as `beast` with no
// `creature` tag; a legacy one (minted before this, saved in a project or a take) is moved over at the overlay
// door and changes in nothing else; and the old record and the moved one behave the same everywhere a beast is
// read — the stage expansion, the gait, the readout, the deal, the cast and the roll pool.
import assert from 'node:assert/strict';
import { beastTile, dealBeastMeasures } from './beastTile.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { expandCreatureInstances } from './creatureRig.js';
import { creatureGaitKind } from './creatureGait.mjs';
import { heroKindOf } from './cast.js';
import { isCreatureTile, isWetlabTile, isBeastTile, BEAST_CATEGORY } from './creatureTileId.js';
import { beastRows } from '../panels/beastReadoutLogic.mjs';
import { poolBeasts } from '../panels/beastDeal.mjs';
import { ALL_CATEGORIES } from '../data/categories.js';
import { ASSETS } from '../data/assets/index.js';
import { assetStyle, assetFamily } from '../data/assetStyle.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

const fresh = [0, 1, 2].map((i) => beastTile(dealBeastMeasures(11, i))).filter(Boolean);
// what a beast tile looked like before #2709, as an old project or take still holds it
const legacyOf = (t) => ({ ...t, category: 'creature', tags: ['creature', 'wetlab', 'beast'] });
const legacy = fresh.map(legacyOf);

ok('a new beast tile mints as beast, with no creature tag, and never reads as a creature', () => {
  assert.ok(fresh.length >= 2, 'the seed deals living beasts');
  for (const t of fresh) {
    assert.equal(t.category, BEAST_CATEGORY);
    assert.ok(!t.tags.includes('creature'), t.id);
    assert.ok(!isCreatureTile(t), t.id);
    assert.ok(isWetlabTile(t) && isBeastTile(t), t.id);
  }
});

ok('the overlay door moves a legacy beast over, and nothing else in it changes', () => {
  const moved = sanitizeOverlay(legacy);
  const minted = sanitizeOverlay(fresh);
  assert.equal(moved.length, legacy.length);
  for (let i = 0; i < moved.length; i++) {
    assert.equal(moved[i].category, BEAST_CATEGORY);
    assert.deepEqual(moved[i].tags, ['wetlab', 'beast']);
    assert.deepEqual(moved[i], minted[i], 'a moved legacy tile is exactly the tile minted today');
  }
});

ok('no beast tile reads "creature" after the door; creature tiles and the citizen are untouched', () => {
  const crTile = {
    id: 'user:cr-0123abcd',
    category: 'creature',
    source: 'wetlab',
    tags: ['creature', 'wetlab', 'blob'],
    svg: '<circle cx="5" cy="5" r="3"/>',
  };
  const [cr, ...beasts] = sanitizeOverlay([crTile, ...legacy]);
  assert.equal(cr.category, 'creature');
  assert.deepEqual(cr.tags, crTile.tags);
  for (const b of beasts) assert.ok(b.category !== 'creature' && !b.tags.includes('creature'), b.id);
  // an import merely NAMED like a beast is not a wet-lab tile, so the door leaves its category alone
  const [imp] = sanitizeOverlay([{ ...crTile, id: 'user:beast-0123abcd', source: 'overlay' }]);
  assert.equal(imp.category, 'creature');
  assert.equal(ASSETS.find((a) => a.id === 'creature')?.category, 'creature', 'the pool citizen is a creature still');
});

ok('legacy and moved beasts render the same on the stage', () => {
  const moved = sanitizeOverlay(legacy);
  const inst = (asset, key) => ({
    asset,
    key,
    x: 300,
    y: 300,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    seedOffset: 0,
  });
  const scene = fresh.map((t, i) => inst(t.id, `b${i}`));
  const opts = { seed: 7, t: 0.9 };
  const before = expandCreatureInstances(scene, new Map(legacy.map((t) => [t.id, t])), opts);
  const after = expandCreatureInstances(scene, new Map(moved.map((t) => [t.id, t])), opts);
  assert.ok(before.length > scene.length, 'the beasts expand into their bars (they were not skipped)');
  assert.deepEqual(after, before);
});

ok('legacy and moved beasts read the same to the gait, the readout, the deal, the cast and the style', () => {
  const moved = sanitizeOverlay(legacy);
  for (let i = 0; i < moved.length; i++) {
    assert.equal(creatureGaitKind(legacy[i]), 'beast');
    assert.equal(creatureGaitKind(moved[i]), 'beast');
    assert.equal(heroKindOf(legacy[i]), 'beast');
    assert.equal(heroKindOf(moved[i]), 'beast');
    assert.equal(assetStyle(moved[i]), assetStyle(legacy[i]), 'the style a beast is leaned by does not move');
    assert.equal(assetFamily(moved[i]), assetFamily(legacy[i]));
  }
  assert.deepEqual(beastRows(moved), beastRows(legacy));
  assert.ok(beastRows(moved).length === moved.length);
  assert.deepEqual(poolBeasts(moved), poolBeasts(legacy));
  assert.equal(poolBeasts(moved).length, moved.length);
});

ok('the pool panel knows the beast category (its chip shows only while a beast stands)', () => {
  assert.ok(ALL_CATEGORIES.includes('beast'));
  assert.ok(ALL_CATEGORIES.includes('creature'));
});

console.log(`beastCategory selfcheck: ${n} passed`);
