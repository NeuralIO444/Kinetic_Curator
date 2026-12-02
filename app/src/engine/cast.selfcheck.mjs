// cast.selfcheck.mjs — Casting C0 (#2595): the cast record door and the hero role of a pool asset.
import assert from 'node:assert/strict';
import {
  sanitizeCast,
  heroRoleOf,
  heroKindOf,
  CAST_MAX,
  CAST_VERSION,
  CAST_COUNT_DEFAULT,
  CAST_ROOM_DEFAULT,
  CAST_SUPPORT_STEP,
} from './cast.js';
import { ASSETS } from '../data/assets/index.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const hero = (i, over = {}) => ({
  slot: `h${i}`,
  kind: 'construct',
  assetId: `user:cn-0000000${i % 10}`,
  x: 10 * i,
  y: 5,
  scale: 1.2,
  room: 0.35,
  ...over,
});

// 1 — garbage in → null
{
  for (const bad of [null, undefined, 0, 'cast', [], {}, { v: 2 }, { v: '1' }]) assert.equal(sanitizeCast(bad), null);
  ok('not an object, or the wrong version → null');
}

// 2 — an empty cast is a real state
{
  assert.deepEqual(sanitizeCast({ v: CAST_VERSION }), { v: 1, lead: null, heroes: [], zones: [] });
  ok('a v1 record with nothing in it is an empty cast');
}

// 3 — heroes: validated, first slot wins, capped
{
  const many = Array.from({ length: 20 }, (_, i) => hero(i % 12));
  const c = sanitizeCast({ v: 1, heroes: [...many, hero(3, { kind: 'dragon' })] });
  assert.equal(c.heroes.length, CAST_MAX, 'capped at 12');
  assert.deepEqual(
    c.heroes.map((h) => h.slot),
    Array.from({ length: 12 }, (_, i) => `h${i}`),
    'repeated slots keep the first',
  );
  const dropped = sanitizeCast({
    v: 1,
    heroes: [
      hero(0, { kind: 'dragon' }),
      hero(1, { x: NaN }),
      hero(2, { scale: 0 }),
      hero(3, { room: -1 }),
      hero(4, { slot: 'h12' }),
      hero(5, { assetId: '' }),
      hero(6),
    ],
  });
  assert.deepEqual(
    dropped.heroes.map((h) => h.slot),
    ['h6'],
    'unknown kind, non-finite, zero scale, negative room, bad slot, empty id: dropped',
  );
  ok('heroes are validated, de-duplicated by slot and capped at CAST_MAX');
}

// 4 — the lead must name a standing slot
{
  assert.equal(sanitizeCast({ v: 1, lead: 'h0', heroes: [hero(0)] }).lead, 'h0');
  assert.equal(sanitizeCast({ v: 1, lead: 'h5', heroes: [hero(0)] }).lead, null, 'a lead with no hero → null');
  assert.equal(sanitizeCast({ v: 1, lead: 7, heroes: [hero(0)] }).lead, null);
  ok('the lead names a standing hero or is null');
}

// 5 — zones: finite circles with a positive radius
{
  const c = sanitizeCast({ v: 1, zones: [{ x: 1, y: 2, r: 3 }, { x: 1, y: 2, r: 0 }, { x: NaN, y: 2, r: 3 }, null] });
  assert.deepEqual(c.zones, [{ x: 1, y: 2, r: 3 }]);
  ok('zones keep finite circles only');
}

// 6 — the type kind is a hero kind (an armed poem, C5)
{
  assert.equal(sanitizeCast({ v: 1, heroes: [hero(0, { kind: 'type', assetId: 'poem:field' })] }).heroes.length, 1);
  ok('type is a hero kind');
}

// 7 — the hero role of a pool asset
{
  const prim = ASSETS.find((a) => a.id === 'geo_circle_01');
  const house = ASSETS.find((a) => a.category === 'construct');
  assert.ok(prim && house, 'fixtures exist');
  assert.equal(heroRoleOf(prim), 'mark', 'a library primitive is a mark');
  assert.equal(heroKindOf(house), 'construct', 'a house construct is a construct hero');
  assert.equal(heroKindOf({ id: 'user:cn-0123abcd' }), 'construct', 'a banked construct tile id');
  assert.equal(heroKindOf({ id: 'user:cr-0123abcd' }), 'creature', 'a creature tile id');
  assert.equal(
    heroKindOf({ id: 'x', category: 'creature', source: 'wetlab' }),
    'creature',
    'a creature tile by record',
  );
  assert.equal(heroKindOf({ id: 'user:beast-0123abcd' }), 'beast', 'a beast tile id');
  // a beast tile is minted with the creature category + wetlab source — it is still a beast
  assert.equal(
    heroKindOf({ id: 'user:beast-0123abcd', category: 'creature', source: 'wetlab' }),
    'beast',
    'a minted beast tile (creature category, wetlab source) is a beast, not a creature',
  );
  assert.equal(heroRoleOf({ id: 'mrk_beast_01', category: 'stamps' }), 'mark', 'a stamp named beast is still a mark');
  assert.equal(heroRoleOf(null), 'mark');
  const marks = ASSETS.filter((a) => a.category !== 'construct' && heroRoleOf(a) === 'hero');
  assert.deepEqual(
    marks.map((a) => a.id),
    [],
    'no library mark outside the constructs reads as a hero',
  );
  ok('constructs, creatures and beasts are heroes; every other library asset is a mark');
}

// 8 — the defaults sit inside their ranges
{
  assert.ok(CAST_COUNT_DEFAULT >= 0 && CAST_COUNT_DEFAULT <= CAST_MAX);
  assert.ok(CAST_ROOM_DEFAULT >= 0 && CAST_ROOM_DEFAULT <= 1);
  assert.ok(CAST_SUPPORT_STEP > 0 && CAST_SUPPORT_STEP < 1);
  ok('the defaults sit inside their ranges');
}

console.log(`cast.selfcheck: OK (${n} checks)`);
