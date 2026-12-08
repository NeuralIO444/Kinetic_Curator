// node src/engine/castHand.selfcheck.mjs
// #2606 (Casting C11) — the hand on the cast: rows, counts, mutes, locks (pure), and a mute dropping its kind from the NEXT cast.
import assert from 'node:assert/strict';
import {
  CAST_ROWS,
  CAST_MUTE_KEYS,
  EMPTY_HAND,
  canLock,
  canMute,
  castHandEmpty,
  mutePool,
  muteKeysOf,
  rowCount,
  rowHeroes,
  rowLocked,
  rowMuted,
  sanitizeCastHand,
  toggleLock,
  toggleMute,
  toggleSlots,
} from './castHand.js';
import { heroKindOf } from './cast.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);
const H = (slot, kind) => ({ slot, kind, assetId: `a-${slot}`, x: 1, y: 1, scale: 1, room: 0.3 });
const CAST = {
  v: 1,
  lead: 'h0',
  heroes: [H('h0', 'construct'), H('h1', 'creature'), H('h2', 'construct'), H('h3', 'type')],
  zones: [],
};

{
  assert.deepEqual(CAST_ROWS, ['lead', 'heroes', 'type', 'construct', 'creature', 'beast', 'marks']);
  assert.equal(rowCount('lead', CAST), 1);
  assert.equal(rowCount('heroes', CAST), 4);
  assert.equal(rowCount('construct', CAST), 2);
  assert.equal(rowCount('creature', CAST), 1);
  assert.equal(rowCount('beast', CAST), 0);
  assert.equal(rowCount('type', CAST), 1);
  assert.equal(rowCount('marks', CAST, 37), 37, 'MARKS reads the stage');
  assert.equal(rowCount('heroes', null), 0, 'no cast → 0');
  ok('the rows are the spec’s seven, and each count is read off the standing cast');
}
{
  assert.deepEqual(['lead', 'type', 'marks'].map(canMute), [false, true, false]);
  assert.deepEqual(['type', 'marks', 'lead', 'heroes'].map(canLock), [false, false, true, true]);
  assert.equal(toggleMute(EMPTY_HAND, 'marks'), EMPTY_HAND, 'a row with no mute is no change');
  const m = toggleMute(EMPTY_HAND, 'construct');
  assert.deepEqual(m.mute, { construct: true });
  assert.equal(rowMuted('construct', m), true);
  assert.deepEqual(toggleMute(m, 'construct').mute, {}, 'toggles back');
  assert.deepEqual(muteKeysOf(toggleMute(m, 'beast')), ['beast', 'construct'], 'sorted keys for the stamp');
  ok('mutes: offered where honest, toggle on and off, keys sorted');
}
{
  const l = toggleLock(EMPTY_HAND, 'construct', CAST);
  assert.deepEqual(l.locks, ['h0', 'h2'], 'a row lock pins every hero on the row');
  assert.equal(rowLocked('construct', l, CAST), true);
  assert.equal(rowLocked('lead', l, CAST), true, 'the lead is among them');
  assert.equal(rowLocked('creature', l, CAST), false);
  assert.deepEqual(toggleLock(l, 'construct', CAST).locks, [], 'toggles back');
  assert.equal(toggleLock(EMPTY_HAND, 'type', CAST), EMPTY_HAND, 'the type has no spot to pin');
  assert.equal(toggleLock(EMPTY_HAND, 'beast', CAST), EMPTY_HAND, 'a row with no heroes locks nothing');
  assert.deepEqual(toggleSlots(EMPTY_HAND, ['h1', 'zz', 'h1']).locks, ['h1'], 'junk slots are dropped by the door');
  ok('locks: a row pins its heroes, toggles back, never pins the type or an empty row');
}
{
  const d = sanitizeCastHand({
    mute: { construct: true, nonsense: true, type: 'yes' },
    locks: ['h2', 'h0', 'h99', 5, 'h2'],
  });
  assert.deepEqual(d, { mute: { construct: true }, locks: ['h0', 'h2'] });
  assert.deepEqual(sanitizeCastHand(null), { mute: {}, locks: [] });
  assert.equal(castHandEmpty(sanitizeCastHand(undefined)), true);
  assert.equal(castHandEmpty(d), false);
  assert.deepEqual(CAST_MUTE_KEYS, ['heroes', 'type', 'construct', 'creature', 'beast']);
  ok('the door: junk dropped, slots ordered, an empty hand is empty');
}
{
  const pool = [
    { id: 'user:cn-00000001', category: 'construct' },
    { id: 'plain-circle', category: 'geometric' },
  ];
  assert.deepEqual(
    mutePool(pool, ['construct'], heroKindOf).map((a) => a.id),
    ['plain-circle'],
    'a muted kind leaves the pool; marks stay',
  );
  assert.deepEqual(
    mutePool(pool, ['heroes'], heroKindOf).map((a) => a.id),
    ['plain-circle'],
  );
  assert.equal(mutePool(pool, [], heroKindOf), pool, 'no mute → the same pool');
  assert.equal(rowHeroes('lead', CAST)[0].slot, 'h0');
  ok('a mute drops its kind (or every hero) from the pool the next cast is dealt from');
}
console.log(`castHand.selfcheck: ${n} checks ok`);
