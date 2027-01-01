// stageDoorway.mjs — the one doorway a persona's move walks through (persona plan, step 4; Matt approved it 2026-12-22).
//
// WHO DECIDES WHAT. The persona picks a move and its library says why. The Director's room (directorRoom.js: its
// intensity and its rest after a peak) decides WHEN the move may land and HOW BIG it may be. The artist outranks both:
// what they locked is never touched, what they moved is theirs for 32 bars (mindConduct.createConductor), and one tap
// takes the last move back. This module holds the rules every move shares; trioLive.js is its first driver (audio routes).
//
// Pure: no clock, no bus, no store. Rest is counted in bars, a glide is a function of its progress 0..1, and the caller
// owns the timer.
import { alongWay, stageControl, wayTo } from './stageMoves.mjs';
import { routeDepthRange } from '../data/audioRoutes.js';
import { MAX_ROUTES } from '../gl/audioRoutes.mjs';

/** The most of a control's reach (its largest value) one move may cover, by the room's intensity. */
export const MOVE_SHARE = Object.freeze({ low: 0.3, mid: 0.4, peak: 0.5 });
/** A move eases in and out over one bar of the beat. */
export const GLIDE_BEATS = 4;
/** How often a gliding move is written, in ms. */
export const GLIDE_STEP_MS = 100;
/**
 * The Director says a rest began, and only says it ended at its next pick. With no pick the word would stand forever, so
 * a rest is read as over after this many bars.
 */
export const REST_BARS = 8;

/** Easy-ease: slow out of the old value, slow into the new one. */
export const easeInOut = (t) => {
  const x = Math.min(1, Math.max(0, Number(t) || 0));
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
};

/** How far a shape move leans back before it goes, and how far past it swings (shares of the move). */
export const WIND_UP = 0.07;
export const OVERSHOOT = 0.09;
/**
 * A persona's shape move, on the principles of animation (Matt, 2026-12-22: wind-up "only for persona moves", overshoot
 * "clearly, about 9%"): it leans back, goes, swings a little past, and settles. 0 at 0 and exactly 1 at 1; every turn is
 * a rest, so nothing jerks. A colour has no weight: it keeps easeInOut.
 */
export const easeWithWeight = (t) => {
  const x = Math.min(1, Math.max(0, Number(t) || 0));
  if (x < 0.2) return -WIND_UP * easeInOut(x / 0.2);
  if (x < 0.7) return -WIND_UP + (1 + OVERSHOOT + WIND_UP) * easeInOut((x - 0.2) / 0.5);
  return 1 + OVERSHOOT * (1 - easeInOut((x - 0.7) / 0.3));
};

const shareOf = (intensity) => MOVE_SHARE[intensity] ?? MOVE_SHARE.mid;

/** `to`, moved no further from `from` than one move may go at this intensity. `reach` is the control's largest value. */
export function capMove(from, to, reach, intensity) {
  const most = Math.abs(reach) * shareOf(intensity);
  const d = to - from;
  return Math.abs(d) <= most + 1e-9 ? to : from + Math.sign(d) * most;
}

/** Trim a persona's audio edit to the size the room allows. An edit already small enough comes back as the same object. */
export function capRouteOp(table, op, intensity) {
  if (!op) return op;
  if (op.op === 'add') {
    const { max, step } = routeDepthRange(op.target);
    const depth = onStep(capMove(0, op.depth, max, intensity), step);
    return depth === op.depth ? op : { ...op, depth };
  }
  if (op.op === 'depth') {
    const row = Array.isArray(table) ? table.find((r) => r.input === op.input && r.target === op.target) : null;
    if (!row) return op;
    const { max, step } = routeDepthRange(op.target);
    const capped = capMove(row.depth, op.depth, max, intensity);
    return capped === op.depth ? op : { ...op, depth: onStep(capped, step) };
  }
  return op;
}

/**
 * applyRouteOp's result with a retarget trimmed too: its size on the new target is the old row's depth, which only the
 * applied edit knows. Letting go of a target is always whole (it only makes the stage quieter); it eases out like the rest.
 */
export function capRetarget(res, intensity) {
  if (!res || res.delta.op !== 'retarget') return res;
  const { after } = res.delta;
  const { max, step } = routeDepthRange(after.target);
  const depth = capMove(0, after.depth, max, intensity);
  if (depth === after.depth) return res;
  const row = { ...after, depth: onStep(depth, step) };
  return { routes: res.routes.map((r) => (r === after ? row : r)), delta: { ...res.delta, after: row } };
}

/**
 * CHOREO step 5 (#3081) — single canonical statement of the one-notch-from-home cap.
 * Trim a stage move: a whole notch at the peak, less when the room is quieter.
 */
export function oneNotchCap(c, from, to, intensity) {
  if (c.say) return to; // a choice between named paces, not a size
  const way = wayTo(c, from, to);
  const cut = capMove(0, way, c.notch * 2, intensity);
  return cut === way ? to : onStep(alongWay(c, from, cut, 1), c.step);
}

/** Alias kept for existing callers — delegates to the one canonical `oneNotchCap`. */
export const capStage = oneNotchCap;

/**
 * CHOREO step 5 (#3081) — unified doorway admission gate: checks the Director's rest-after-peak
 * gate and spends from CHOREO's one shared 16-bar big-move budget (`mayMove`, wired to
 * `score.mjs` `takeBigMove` in live play). Isolated unit tests without `mayMove` stay green.
 */
export function admitDoorwayMove({ by = null, big = true, gate = null, bar = 0, mayMove = null } = {}) {
  const intensity = gate ? gate.intensity() : 'mid';
  if (gate && gate.resting(bar)) return { ok: false, reason: 'resting', by, intensity };
  if (big && typeof mayMove === 'function' && !mayMove(by)) return { ok: false, reason: 'budget', by, intensity };
  return { ok: true, reason: null, by, intensity };
}

/** Trim a 0..1 marks dial the same way (the dial that picks which band the marks hear is a choice, not a size). */
export function capMark(key, from, to, intensity) {
  return key === 'map' ? to : onStep(capMove(from, to, 1, intensity), 0.01);
}

const onStep = (v, step) => Math.round(Math.round(v / step) * step * 1e6) / 1e6;

// Who is making a move you can see right now. The loop calms the other layers while one runs (gl/stageBreath.mjs).
const moving = new Set();
/** A persona's visible move starts (true) or is over (false). */
export function noteBigMove(who, on) {
  if (on) moving.add(who);
  else moving.delete(who);
}
export const bigMoveOn = () => moving.size > 0;

/** The Director's word on the moment, from its own `director:room` event. */
export function createRoomGate() {
  let intensity = 'mid';
  let restFrom = null; // the bar the rest was heard at, or null
  return {
    hear(room, bar) {
      if (!room) return;
      if (MOVE_SHARE[room.intensity]) intensity = room.intensity;
      if (!room.relaxing) restFrom = null;
      else if (restFrom === null) restFrom = bar;
    },
    intensity: () => intensity,
    resting: (bar) => restFrom !== null && bar >= restFrom && bar - restFrom < REST_BARS,
    /** The bar counter started over: a rest counted in the old numbers is over. */
    rebase() {
      restFrom = null;
    },
  };
}

const at = (table, input, target) => table.findIndex((r) => r.input === input && r.target === target);
const withDepth = (table, i, depth, by) => table.map((r, k) => (k === i ? { ...r, depth, ...(by ? { by } : {}) } : r));

/**
 * The route table `t` (0..1) of the way through one edit. `table` is the table as it stands NOW, so an artist's edit of
 * another row while the move glides is kept. `delta` is what applyRouteOp said the edit does. At t = 1 it is exactly the
 * table applyRouteOp gives. Null when the row the move is about has gone: there is nothing left to ease.
 */
export function routesDuring(table, delta, t, by) {
  const { op, before, after } = delta;
  const e = easeInOut(t);
  if (op === 'add') {
    const i = at(table, after.input, after.target);
    if (i < 0) return t <= 0 ? [...table, { ...after, depth: 0 }] : null;
    return withDepth(table, i, after.depth * e, by);
  }
  if (op === 'remove') {
    const i = at(table, before.input, before.target);
    if (i < 0) return null;
    return t >= 1 ? table.filter((_, k) => k !== i) : withDepth(table, i, before.depth * (1 - e));
  }
  if (op === 'depth') {
    const i = at(table, after.input, after.target);
    return i < 0 ? null : withDepth(table, i, before.depth + (after.depth - before.depth) * e, by);
  }
  if (op === 'retarget') {
    // down to nothing on the old target, then up on the new one
    const old = at(table, before.input, before.target);
    const e1 = easeInOut(t * 2);
    if (t < 0.5) return old < 0 ? null : withDepth(table, old, before.depth * (1 - e1), by);
    const depth = after.depth * easeInOut(t * 2 - 1);
    const now = at(table, after.input, after.target);
    if (now >= 0) return old >= 0 ? null : withDepth(table, now, depth, by);
    return old < 0 ? null : table.map((r, k) => (k === old ? { ...after, depth } : r));
  }
  return null;
}

/** The table with one landed edit taken back, or null when the row is no longer as the persona left it. */
export function routesUndone(table, delta) {
  const { op, before, after } = delta;
  if (op === 'remove') {
    return table.length >= MAX_ROUTES || at(table, before.input, before.target) >= 0 ? null : [...table, { ...before }];
  }
  const i = at(table, after.input, after.target);
  if (i < 0 || Math.abs(table[i].depth - after.depth) > 1e-9 || table[i].by !== after.by) return null;
  if (op === 'add') return table.filter((_, k) => k !== i);
  if (op === 'retarget' && at(table, before.input, before.target) >= 0) return null;
  return table.map((r, k) => (k === i ? { ...before } : r));
}

const TAGS_BY_TARGET = Object.freeze({
  color: ['color'],
  light: ['material'],
  pattern: ['layout'],
  clock: ['motion', 'beat'],
});
const MOTION_TARGETS = Object.freeze(['render.breath', 'render.kineme']);
/** The systems a move touches, as library tags (personaArchive.mjs ARCHIVE_SYSTEM_TAGS): how it finds its entry. */
export function moveTags(op) {
  if (!op) return [];
  if (op.op === 'param') return [...(stageControl(op.key)?.tags ?? [])];
  if (op.op === 'spectrum') return op.key === 'colour' ? ['audio', 'color'] : ['audio', 'marks'];
  const target = op.op === 'retarget' ? op.to : op.target;
  const own = MOTION_TARGETS.includes(target)
    ? ['motion']
    : /hue$/.test(target)
      ? ['color']
      : TAGS_BY_TARGET[String(target).split('.')[0]];
  return ['audio', ...(own ?? ['marks'])];
}

/** What a move did, in the words the DIRECTORS panel shows. */
export function moveWords(op) {
  if (!op) return '';
  if (op.op === 'param') {
    const c = stageControl(op.key);
    return `${c?.label ?? op.key} ${c?.say ? c.say(op.value) : `to ${op.value}`}`;
  }
  const name = (id) => String(id).split('.').pop();
  if (op.op === 'add') return `${name(op.target)} follows ${name(op.input)}`;
  if (op.op === 'remove') return `${name(op.target)} lets go of ${name(op.input)}`;
  if (op.op === 'retarget') return `${name(op.to)} follows ${name(op.input)}, not ${name(op.from)}`;
  if (op.op === 'depth') return `${name(op.target)} follows ${name(op.input)} at ${op.depth}`;
  if (op.op === 'spectrum') return op.key === 'map' ? 'marks listen another way' : `marks ${op.key} to ${op.value}`;
  return '';
}
