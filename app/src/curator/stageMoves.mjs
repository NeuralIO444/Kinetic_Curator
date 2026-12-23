// stageMoves.mjs — the BUILD and colour controls DAVIS may move on his own (persona plan, step 5).
//
// His library decides WHAT: the entry that fits the room names the systems it speaks to, and the move is one of the
// controls of those systems. The doorway (stageDoorway.mjs) decides when, how big and how it eases, as for his audio moves.
//
// HE NEVER WANDERS. A control he has moved goes back home the next time he picks it, and home is where the artist left it.
// So however long a set runs, each control is at the artist's value or one notch away from it.
//
// Pure: no clock, no store, no random. The same seed, bar and stage give the same move.

import { GROW_MARKS } from '../data/growMarks.mjs';
import { countBeats } from '../gl/countLaw.mjs';
import { isCountMark } from '../data/countMarks.mjs';

/**
 * Chosen by what shows and what is smooth: each one changes the picture on any layout, and none of them is part of the
 * placement signature, so easing one never rebuilds the layout (jitter, density and count do, which would stutter).
 * Spin is left out on purpose: the angle is the clock times the rate, so changing the rate late in a set whirls every mark.
 * key: the layout parameter. notch: one move at the room's peak. min/max: how far he may take it. top: the control's own
 * ceiling, which only going home may reach. tags: library systems. */
export const STAGE_CONTROLS = Object.freeze(
  [
    {
      key: 'crooked',
      top: 1,
      label: 'crooked',
      notch: 0.3,
      min: 0,
      max: 0.6,
      step: 0.01,
      tags: ['marks', 'looks', 'layout'],
    },
    {
      key: 'squash',
      top: 1,
      label: 'squash',
      notch: 0.35,
      min: 0,
      max: 0.7,
      step: 0.01,
      tags: ['motion', 'marks', 'beat'],
    },
    {
      // #2827: he pushes the feel past the style's own (100%) and back, never under it: pulling it down is LOIS's
      key: 'feel',
      top: 2,
      label: 'feel',
      notch: 0.5,
      min: 1,
      max: 2,
      rest: 1,
      step: 0.01,
      tags: ['motion', 'beat'],
    },
    // Asset library plan, step 6: the marks' own dials. Only with such marks on the stage (`idleDials`).
    {
      // from drawing a third of themselves on a big moment to drawing half
      key: 'markGrow',
      top: 2,
      label: 'grow',
      notch: 0.5,
      min: 0.5,
      max: 1.5,
      rest: 1,
      step: 0.01,
      tags: ['marks', 'motion'],
    },
    {
      key: 'markWave',
      top: 2,
      label: 'wave',
      notch: 0.5,
      min: 0.5,
      max: 1.75,
      rest: 1,
      step: 0.01,
      tags: ['marks', 'motion', 'layout'],
    },
    {
      // the counter counts beats for a while, or every second bar, and goes back. A pace is a choice, not a size: the notch
      // always reaches the next one, and a move that would keep the pace is not made (`say` names it).
      key: 'markCount',
      top: 2,
      label: 'numbers',
      notch: 0.87,
      min: 0.25,
      max: 2,
      rest: 1,
      step: 0.01,
      tags: ['marks', 'beat'],
      say: (v) => (countBeats(v) > 4 ? 'every second bar' : countBeats(v) > 1 ? 'every bar' : 'every beat'),
    },
    {
      key: 'hueRotate',
      top: 360,
      label: 'hue',
      notch: 30,
      min: 0,
      max: 360,
      step: 1,
      wraps: true,
      tags: ['color', 'looks'],
    },
  ].map((c) => Object.freeze({ ...c, tags: Object.freeze(c.tags) })),
);
const BY_KEY = new Map(STAGE_CONTROLS.map((c) => [c.key, c]));
/** The marks' dials that would move nothing: none of their marks is on. `enabled` null = the whole library is. */
export function idleDials(enabled) {
  if (!enabled) return [];
  const on = Object.keys(enabled).filter((id) => enabled[id]);
  const grow = on.map((id) => GROW_MARKS[id]).filter(Boolean);
  const works = {
    markGrow: grow.length > 0,
    markWave: grow.some((m) => m.wave || m.swell || m.rock),
    markCount: on.some((id) => isCountMark(id)),
  };
  return Object.keys(works).filter((k) => !works[k]);
}
/** The stage's parameters with every absent control at its rest (FEEL has no key until someone moves it). */
export const withRests = (params) => {
  const out = { ...params };
  for (const c of STAGE_CONTROLS) if (c.rest !== undefined && !Number.isFinite(out[c.key])) out[c.key] = c.rest;
  return out;
};
export const stageControl = (key) => BY_KEY.get(key) ?? null;
/** The library systems he has a control for. */
export const STAGE_TAGS = Object.freeze([...new Set(STAGE_CONTROLS.flatMap((c) => c.tags))].sort());
/** The sovereignty target of a control (owned when the artist moves it by hand). */
export const paramTarget = (key) => `param.${key}`;

/** He moves the stage at most once in this many bars; his audio moves have their own pace. */
export const STAGE_EVERY_BARS = 16;
/** Bars into each stretch at which he thinks of one, so it lands on the next phrase. */
const STAGE_ASK_AT = 9;
export const asksAt = (bar) => ((bar % STAGE_EVERY_BARS) + STAGE_EVERY_BARS) % STAGE_EVERY_BARS === STAGE_ASK_AT;

const hash = (a, b) => {
  let h = (Math.imul((a >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b >>> 0) + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

/** The way from one value to another: straight, or the short way round for a control that wraps (hue). */
export const wayTo = (c, from, to) => (c.wraps ? ((((to - from + 180) % 360) + 360) % 360) - 180 : to - from);
/** The value `share` (0..1) of the way from `from` along `way`. */
export const alongWay = (c, from, way, share) => {
  const v = from + way * share;
  return c.wraps ? ((v % 360) + 360) % 360 : v;
};

/** One of the few entries that fit the room best, by seed and bar: the best ones share the set, the rest never speak. */
export const pickEntry = (entries, seed, bar) =>
  Array.isArray(entries) && entries.length ? entries[hash(seed, bar) % Math.min(3, entries.length)] : null;

/** The entries that have something to move: at least one of their controls is free. */
export const entriesWithMove = (entries, free) =>
  (Array.isArray(entries) ? entries : []).filter((e) =>
    STAGE_CONTROLS.some((c) => free(c.key) && c.tags.some((t) => e.tags.includes(t))),
  );

/**
 * How far a move may really go, whoever named it: home itself, or inside his range and within one notch of home.
 * Null when the artist's own value is outside his range, which leaves the control alone.
 */
export function leash(c, home, value) {
  if (value === home) return value;
  if (home < c.min || home > c.max) return null;
  const way = Math.min(c.notch, Math.max(-c.notch, wayTo(c, home, value)));
  const v = alongWay(c, home, way, 1);
  return c.wraps ? v : within(c, v);
}

const within = (c, v) => Math.min(c.max, Math.max(c.min, v));

/**
 * His next move, or null. `tags` are the chosen entry's systems, `params` the stage's layout parameters, `homes` a Map
 * key -> the artist's value for a control he has moved, `free(key)` says whether he may touch it at all.
 */
export function nextStageMove({ tags, params, homes, free, seed, bar }) {
  const open = STAGE_CONTROLS.filter(
    (c) => c.tags.some((t) => tags.includes(t)) && Number.isFinite(params?.[c.key]) && free(c.key),
  );
  if (!open.length) return null;
  const h = hash(seed ^ 0x5f356495, bar);
  const c = open[h % open.length];
  const now = params[c.key];
  if (homes.has(c.key)) return { op: 'param', key: c.key, value: homes.get(c.key) };
  const up = ((h >>> 8) & 1) === 1;
  const turn = (dir) => (c.wraps ? alongWay(c, now, dir * c.notch, 1) : within(c, now + dir * c.notch));
  // at an end of the range the other way is the only way; an artist's value past the range is left alone
  if (now < c.min || now > c.max) return null;
  const value = turn(up ? 1 : -1);
  const stays = (v) => v === now || (!!c.say && c.say(v) === c.say(now));
  const to = stays(value) ? turn(up ? -1 : 1) : value;
  return stays(to) ? null : { op: 'param', key: c.key, value: to };
}
