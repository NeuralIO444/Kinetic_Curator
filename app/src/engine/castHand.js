// castHand.js — Casting C11 (#2606): the hand on the cast — the Cast list's mutes and locks (spec rule 14). Pure.
//
//   rows   LEAD · HEROES · TYPE · CONSTRUCTS · CREATURES · BEASTS · MARKS, each with a live count, a mute and a lock
//   mute   drops a kind from the NEXT cast (HEROES: every hero; TYPE: the poem; CONSTRUCTS / CREATURES / BEASTS: that kind)
//   lock   pins a row's heroes — slot, asset and spot hold through any recast (castStage locks, C2)
//
// A row that has no honest mute or lock says so (`canMute` / `canLock` false) and the panel draws it disabled: LEAD has
// no mute (the lead is whoever leads), TYPE no lock (the poem stands where the poet put it — castStage ignores it),
// MARKS neither (ordinary marks are the layout's own). The hand rides the scene (a project and a recipe carry it, like
// the gait locks); the cast itself stays take-only.
import { CAST_MAX } from './cast.js';

export const CAST_ROWS = Object.freeze(['lead', 'heroes', 'type', 'construct', 'creature', 'beast', 'marks']);
export const CAST_ROW_LABEL = Object.freeze({
  lead: 'LEAD',
  heroes: 'HEROES',
  type: 'TYPE',
  construct: 'CONSTRUCTS',
  creature: 'CREATURES',
  beast: 'BEASTS',
  marks: 'MARKS',
});
/** The mute keys: what a mute can drop from the next cast. */
export const CAST_MUTE_KEYS = Object.freeze(['heroes', 'type', 'construct', 'creature', 'beast']);
const KIND_ROWS = Object.freeze(['construct', 'creature', 'beast']);

export const canMute = (row) => CAST_MUTE_KEYS.includes(row);
export const canLock = (row) => row === 'lead' || row === 'heroes' || KIND_ROWS.includes(row);

export const EMPTY_HAND = Object.freeze({ mute: Object.freeze({}), locks: Object.freeze([]) });

/** The door: any raw value → `{ mute: { key: true }, locks: ['h0', …] }`; junk is dropped, never thrown. */
export function sanitizeCastHand(raw) {
  const mute = {};
  const locks = [];
  if (raw && typeof raw === 'object') {
    const m = raw.mute && typeof raw.mute === 'object' && !Array.isArray(raw.mute) ? raw.mute : {};
    for (const k of CAST_MUTE_KEYS) if (m[k] === true) mute[k] = true;
    if (Array.isArray(raw.locks))
      for (const s of raw.locks)
        if (typeof s === 'string' && /^h\d{1,2}$/.test(s) && Number(s.slice(1)) < CAST_MAX && !locks.includes(s))
          locks.push(s);
  }
  locks.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  return { mute, locks };
}
export const castHandEmpty = (h) => !h || (!Object.keys(h.mute || {}).length && !(h.locks || []).length);

/** The cast's heroes on a row. */
export function rowHeroes(row, cast) {
  const heroes = cast && Array.isArray(cast.heroes) ? cast.heroes : [];
  if (row === 'lead') return heroes.filter((h) => h.slot === cast.lead);
  if (row === 'heroes') return heroes;
  if (row === 'type' || KIND_ROWS.includes(row)) return heroes.filter((h) => h.kind === row);
  return [];
}
/** The live count on a row: from the standing cast; MARKS from the stage (the ordinary marks the layer placed). */
export function rowCount(row, cast, marks = 0) {
  if (row === 'marks') return Number.isFinite(marks) ? marks : 0;
  return rowHeroes(row, cast).length;
}
export const rowMuted = (row, hand) => canMute(row) && !!(hand && hand.mute && hand.mute[row]);
/** A row is locked when it has heroes and every one of them is pinned. */
export function rowLocked(row, hand, cast) {
  if (!canLock(row)) return false;
  const hs = rowHeroes(row, cast);
  return hs.length > 0 && hs.every((h) => hand && (hand.locks || []).includes(h.slot));
}

/** Toggle a row's mute → a new hand (the same object when the row has no mute). */
export function toggleMute(hand, row) {
  if (!canMute(row)) return hand;
  const mute = { ...((hand && hand.mute) || {}) };
  if (mute[row]) delete mute[row];
  else mute[row] = true;
  return sanitizeCastHand({ mute, locks: (hand && hand.locks) || [] });
}
/** Toggle a set of hero slots: all pinned → unpin them; else pin them. Junk slots are dropped by the door. */
export function toggleSlots(hand, slots) {
  const want = sanitizeCastHand({ locks: Array.isArray(slots) ? slots : [] }).locks;
  if (!want.length) return hand;
  const cur = (hand && hand.locks) || [];
  const all = want.every((s) => cur.includes(s));
  return sanitizeCastHand({
    mute: (hand && hand.mute) || {},
    locks: all ? cur.filter((s) => !want.includes(s)) : [...cur, ...want],
  });
}
/** Toggle a row's lock against the standing cast → a new hand. */
export function toggleLock(hand, row, cast) {
  if (!canLock(row)) return hand;
  return toggleSlots(
    hand,
    rowHeroes(row, cast).map((h) => h.slot),
  );
}

/** The mute keys as the sorted list the loop stamps on the input (and the resolver reads). */
export const muteKeysOf = (hand) =>
  Object.keys((hand && hand.mute) || {})
    .filter((k) => CAST_MUTE_KEYS.includes(k))
    .sort();
/** The pool the NEXT cast is dealt from: muted kinds (or every hero) removed. `heroKindOf` is passed to keep this file import-light. */
export function mutePool(pool, muteKeys, heroKindOf) {
  if (!Array.isArray(pool) || !muteKeys || !muteKeys.length) return pool;
  const all = muteKeys.includes('heroes');
  return pool.filter((a) => {
    const k = heroKindOf(a);
    return !k || !(all || muteKeys.includes(k));
  });
}
