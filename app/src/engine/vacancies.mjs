// vacancies.mjs — teamLab TL8.2 (#2756, slice #2720): reserved vacancies. A layout of marks holds a share of its slots empty, and a density
// lean UP (stillness, or the season's warm half) grows new marks into them.
//
// Matt's ruling (2026-12-16, on #2755): new marks grow into empty slots IN PLACE, from scale 0, by the TL3.2 lifecycle; standing marks
// never move; density down still only fades. So the layout is always dealt whole, at the count it always had, and the empty slots are
// chosen from its marks afterwards: opening one changes no other mark's place, and can never pass a cap the layout already kept.
//
// WHICH SLOTS. One in every run of 1/share marks, in the layout's own order, at a seeded place in its run: the share is exact, the gaps
// spread over the stage, and whether a slot is reserved depends on its own number alone, so a layout that is still growing (eden, dla) never
// reshuffles them. The first run is never touched: a layout of a handful of marks keeps every one.
//
// WHEN ONE OPENS. Each has its own seeded turn. The share open is what the lean asks for: standing marks × density, over the slots held.
//
// Reserved only under LIFECYCLE (engine/stillnessInput.mjs stamps the share on the recorded season). This module only tags a mark
// `vacant`; the lifecycle stage takes it off the stage and gives it its life.
//
// Pure: no clock, no dice, no store.

/**
 * The share of a layout's slots held empty. A Choice for Matt. One in five is the smallest whole run that leaves room for both leans at
 * full strength: 80 standing + 24 % = 99 of 100.
 */
export const VACANCY_SHARE = 0.2;

const SALT_PLACE = 0x7acb; // where in its run the empty slot sits
const SALT_OPEN = 0x09e7; // when it opens

function hash01(n, seed, salt) {
  let h = Math.imul((n + 1) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed >>> 0) ^ salt, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** How many marks share one empty slot; 0 = none are held. A share over a half is held at a half. */
const runOf = (share) => (Number.isFinite(share) && share > 0 ? Math.max(2, Math.round(1 / share)) : 0);

/** The share of the reserved slots a density lean opens, 0..1. A lean of 0 or less opens none. */
export function openShare(density, share = VACANCY_SHARE) {
  const run = runOf(share);
  return run > 0 && Number.isFinite(density) && density > 0 ? Math.min(1, density * (run - 1)) : 0;
}

/** True when mark `n` of a layout is one of the reserved slots, open or not. */
export function isReserved(n, { share = VACANCY_SHARE, seed = 0 } = {}) {
  const run = runOf(share);
  if (run === 0 || !Number.isInteger(n) || n < run) return false;
  return n % run === Math.floor(hash01(Math.floor(n / run), seed, SALT_PLACE) * run);
}

/** True when mark `n` stands empty under this density lean. */
export function isVacant(n, { share = VACANCY_SHARE, density = 0, seed = 0 } = {}) {
  return isReserved(n, { share, seed }) && hash01(n, seed, SALT_OPEN) >= openShare(density, share);
}
