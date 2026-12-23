// sceneMoves.mjs — which palette and which Look a persona may turn the stage to (persona plan step 7, second part; Matt,
// 2026-12-23: palettes and Looks after the sound reactions).
//
// DAVIS recolors: a palette close to the one on stage, on the same kind of ground, so the picture turns and never flashes.
// LOIS plays a cover: another Look of the family the stage already wears. Neither wanders: the next move goes home, to
// what the artist chose.
//
// Pure: no clock, no store, no random. The same seed, bar and stage give the same move.
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { PALETTES } from '../data/palettes.js';
import { DICE_RANGES, randomizeKey } from '../state/paramUtils.js';
import { MOVE_SHARE } from './stageDoorway.mjs';

/** How many of the closest palettes he picks from. */
export const NEAR_PALETTES = 5;
/** Grounds may differ this much in lightness (0..1) and no more. */
export const GROUND_REACH = 0.12;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255);
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far palette `b`'s colours are from `a`'s: each colour to the nearest one of the other, both ways, and the ground. */
function distance(a, b) {
  const [A, B] = [a.swatches.map(rgb), b.swatches.map(rgb)];
  const oneWay = (from, to) => from.reduce((s, c) => s + Math.min(...to.map((d) => apart(c, d))), 0) / from.length;
  return oneWay(A, B) + oneWay(B, A) + apart(rgb(a.bg), rgb(b.bg));
}
const hash = (a, b) => {
  let h = (Math.imul((a >>> 0) ^ 0x51ed270b, 0x85ebca6b) ^ Math.imul((b >>> 0) + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

/** The palettes he could turn to from `id`, nearest first. */
export function nearPalettes(id, list = PALETTES) {
  const now = list.find((p) => p.id === id);
  if (!now) return [];
  const ground = luma(rgb(now.bg));
  return list
    .filter((p) => p.id !== id && Math.abs(luma(rgb(p.bg)) - ground) <= GROUND_REACH)
    .map((p) => ({ p, d: distance(now, p) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, NEAR_PALETTES)
    .map((e) => e.p);
}
/** His next palette { id, name }, or null when nothing is close. */
export function nextPalette({ id, seed, bar }) {
  const near = nearPalettes(id);
  if (!near.length) return null;
  const p = near[hash(seed, bar) % near.length];
  return { id: p.id, name: p.name };
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/**
 * The layout with a cover taken back: only what the cover changed, and only where the stage still wears it. A dial that
 * the artist, a roll or DAVIS has moved since keeps the value it has now. `was` and `put` are the layout before and after.
 */
export function uncover(now, was, put) {
  const out = { ...now };
  for (const k of new Set([...Object.keys(was), ...Object.keys(put)])) {
    if (same(was[k], put[k]) || !same(now[k], put[k])) continue;
    if (k in was) out[k] = was[k];
    else delete out[k];
  }
  return out;
}

/** Whether the stage still wears anything of what turned `was` into `put`. */
export const wears = (now, was, put) => {
  const keys = new Set([...Object.keys(was), ...Object.keys(put)]);
  return [...keys].some((k) => !same(was[k], put[k]) && same(now[k], put[k]));
};

/** The dials DAVIS evolves: the ones that shape a layout and leave the number of marks alone. */
export const EVOLVE_KEYS = Object.freeze(['scale', 'rotate', 'jitter', 'density', 'breath', 'lifeDrift']);
/** How many of them one move turns. */
export const EVOLVE_DIALS = 2;
/**
 * The layout, evolved: two dials part of the way to a fresh roll of the artist's own dice, further when the room is
 * high (30, 40 or 50 percent). Null when there is nothing to turn. Locked dials are left out.
 */
export function evolved(params, { seed, bar, intensity, locked = {} }) {
  let n = 0;
  const rng = () => hash(seed ^ 0x6d2b79f5, bar * 64 + n++) / 0x100000000;
  const share = MOVE_SHARE[intensity] ?? MOVE_SHARE.low;
  const open = EVOLVE_KEYS.filter((k) => !locked[k] && params[k] !== undefined);
  const out = { ...params };
  for (let i = 0; i < EVOLVE_DIALS && open.length; i++) {
    const [k] = open.splice(Math.floor(rng() * open.length), 1);
    const to = randomizeKey(k, rng);
    const part = (a, b) => {
      const v = Number(a) + (b - a) * share;
      return DICE_RANGES[k].int ? Math.round(v) : +v.toFixed(3);
    };
    out[k] = Array.isArray(to) ? to.map((b, j) => part(params[k][j], b)) : part(params[k], to);
  }
  return same(out, params) ? null : out;
}

/** One of the artist's own keeps that is not the picture on stage, or null. The same seed and bar pick the same one. */
export function nextKeep(keeps, { seed, bar }) {
  const others = (keeps || []).filter((k) => k?.config?.layout && Number.isFinite(k.seed) && k.seed !== seed);
  return others.length ? others[hash(seed ^ 0x1b873593, bar) % others.length] : null;
}

/** The other Looks of the family `composition` belongs to. */
export function coversOf(composition, list = COMPOSITION_PRESETS) {
  const now = list.find((p) => p.id === composition);
  return now ? list.filter((p) => p.group === now.group && p.id !== now.id) : [];
}
/** His next Look (a preset), or null when the stage wears no Look or its family has no other. */
export function nextCover({ composition, seed, bar }) {
  const covers = coversOf(composition);
  return covers.length ? covers[hash(seed ^ 0x2f6b1d39, bar) % covers.length] : null;
}
