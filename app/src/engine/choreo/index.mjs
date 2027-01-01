// choreo/index.mjs — CHOREO, the one motion system (#3060): the framework every motion plugs into. Pure.
//
// Matt, 2026-12-23: "I want choreo to hook into everything so we don't have to make deep coding changes later."
//   - ONE DOOR: a motion is a small plug-in (a "mover"). It says what it is, which layer it belongs to, and how it moves
//     one mark. Nothing in the resolver, the loop or the renderer changes when one is added.
//   - ONE SUM: once per frame every mover answers from the PLACED mark, the answers are added up by the rules below, and
//     the mark is moved once. No mover ever sees, or fights, what another one did.
//   - THEN THE FORCES: a push that depends on where a mark stands (a nudge, a rift, a pull) cannot be summed with the
//     rest. Forces run after the sum, one by one in a fixed order, each on the mark where the last one left it.
//   - ONE LIMIT: past a point the sum gives way softly, so stacked motions never throw a mark off its place.
//   - ONE CONVERSATION: strengths and moves are asked for in choreo/score.mjs, by any hand, and recorded in the take.
//
// To add a motion: register its Motion Core source (its clock, its cost, the anchor law), then registerMover here, and
// import the file from choreo/stage.mjs. The lock (choreo.selfcheck.mjs) fails on code that moves marks anywhere else.
import { MOTION_LAYERS, POSE_IDENTITY, getMotionSource } from '../motionCore/index.js';

/** The five layers, strongest first (Matt's plan): each one gives way to those above it. */
export const CHOREO_LAYERS = MOTION_LAYERS;

/**
 * How much of a layer is left while a stronger one is fully at work. A persona's move and a hit together: "The move wins,
 * the hit softens", and keeps two thirds of its size; the breeze steps back to half (the calm he chose for big moments).
 */
export const CHOREO_YIELDS = Object.freeze({
  move: Object.freeze({ hand: 0 }),
  beat: Object.freeze({ hand: 0, move: 2 / 3 }),
  breeze: Object.freeze({ hand: 0, move: 0.5 }),
  layout: Object.freeze({ hand: 0 }),
});

/**
 * How much of a layer plays: what was asked for (its level and the master), less what a stronger layer takes from it.
 * @param levels    the score's levels, or nothing (each 1)
 * @param presence  layer → how fully it is at work now, 0..1
 */
export function layerGain(layer, levels, presence) {
  const levelOf = (key) => (levels && fin(levels[key]) ? Math.max(0, levels[key]) : 1);
  let gain = layer === 'hand' ? 1 : levelOf(layer) * levelOf('all'); // 'all' is the master: everything but the hand
  for (const [over, keeps] of Object.entries(CHOREO_YIELDS[layer] || {}))
    if (presence?.[over] > 0) gain *= 1 - (1 - keeps) * Math.min(1, presence[over]);
  return gain;
}

/** Where the sum starts to give way, and where it stops: a share of the stage's short side, degrees, a share of size. */
export const CHOREO_LIMIT = Object.freeze({
  shift: Object.freeze([0.08, 0.16]),
  turn: Object.freeze([24, 45]),
  size: Object.freeze([0.35, 0.7]),
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/** `v` (≥ 0) unchanged up to `from`, then easing towards `to` and never past it. */
export function softLimit(v, [from, to]) {
  if (!(v > from)) return v;
  const room = to - from;
  return from + room * (1 - Math.exp(-(v - from) / room));
}

export const isRest = (p) =>
  p === POSE_IDENTITY ||
  (p.dx === 0 && p.dy === 0 && p.dRot === 0 && p.sx === 1 && p.sy === 1 && p.dAlpha === 0);

/** A mover may leave out what it does not move. */
const whole = (p) => ({
  dx: p.dx ?? 0,
  dy: p.dy ?? 0,
  dRot: p.dRot ?? 0,
  sx: p.sx ?? 1,
  sy: p.sy ?? 1,
  dAlpha: p.dAlpha ?? 0,
});

/** A share of a pose: 0 is rest, 1 is the pose itself. */
export function sharePose(p, k) {
  if (k === 1) return p;
  if (!(k > 0)) return POSE_IDENTITY;
  return {
    dx: p.dx * k,
    dy: p.dy * k,
    dRot: p.dRot * k,
    sx: 1 + (p.sx - 1) * k,
    sy: 1 + (p.sy - 1) * k,
    dAlpha: p.dAlpha * k,
  };
}

/** Two poses on one mark: moves, turns and fades add, sizes multiply (Motion Core's rule, without its copies). */
export function addPose(a, b) {
  if (a === POSE_IDENTITY) return b;
  if (b === POSE_IDENTITY) return a;
  return {
    dx: a.dx + b.dx,
    dy: a.dy + b.dy,
    dRot: a.dRot + b.dRot,
    sx: a.sx * b.sx,
    sy: a.sy * b.sy,
    dAlpha: a.dAlpha + b.dAlpha,
  };
}

/** The one limit on a mark's total motion. A pose inside it comes back as it is. */
export function limitPose(p, unitPx, limit = CHOREO_LIMIT) {
  const far = Math.hypot(p.dx, p.dy) / unitPx;
  const turn = Math.abs(p.dRot);
  const size = Math.max(Math.abs(p.sx - 1), Math.abs(p.sy - 1));
  if (!(far > limit.shift[0]) && !(turn > limit.turn[0]) && !(size > limit.size[0])) return p;
  const kf = far > 0 ? softLimit(far, limit.shift) / far : 1;
  const kt = turn > 0 ? softLimit(turn, limit.turn) / turn : 1;
  const ks = size > 0 ? softLimit(size, limit.size) / size : 1;
  return {
    dx: p.dx * kf,
    dy: p.dy * kf,
    dRot: p.dRot * kt,
    sx: 1 + (p.sx - 1) * ks,
    sy: 1 + (p.sy - 1) * ks,
    dAlpha: p.dAlpha,
  };
}

/** The mark, moved by a pose. The one place a placed mark is moved. */
export function moveMark(it, p) {
  const scale = fin(it.scale) ? it.scale : 1;
  const next = {
    ...it,
    x: it.x + p.dx,
    y: it.y + p.dy,
    rotation: (fin(it.rotation) ? it.rotation : 0) + p.dRot,
    scale: scale * p.sx,
  };
  if (fin(it.scaleY)) next.scaleY = it.scaleY * p.sy;
  else if (p.sy !== p.sx) next.scaleY = scale * p.sy;
  // item alpha is 0..100 (the scene contract reads it / 100); the pose's dAlpha is a share of it (it only dims)
  if (p.dAlpha !== 0) next.alpha = (fin(it.alpha) ? it.alpha : 100) * Math.max(0, 1 + p.dAlpha);
  return next;
}

/** One CHOREO: its movers and its sum. The app uses the one below; a test makes its own. */
export function createChoreo() {
  const movers = new Map();
  const forces = []; // by `order`
  let ordered = []; // weakest layer first

  /**
   * One door in.
   * @param m {
   *   id       unique
   *   source   the id of its Motion Core source, which declares its layer, its clock, its cost tier, the anchor law, and
   *            its kind: `free` here, `force` for registerForce
   *   says     one plain sentence: what it does on stage
   *   prepare(items, frame) → null when it has nothing to do this frame, or
   *            { pose(item, index) → a Motion Core pose (a missing field is rest), place?, presence? }: `place`(item)
   *            → { dx, dy } carries the mark's place itself, and the limit holds around where it stands; `presence` 0..1 is how
   *            fully it is at work now, which is what makes the layers under it step back. Read the marks as placed;
   *            never write to them.
   * }
   */
  function registerMover(m) {
    const record = Object.freeze(checked(m, 'free'));
    movers.set(record.id, record);
    ordered = [...CHOREO_LAYERS].reverse().flatMap((l) => [...movers.values()].filter((r) => r.layer === l));
    return record;
  }

  /**
   * The second door, for a push that depends on where a mark stands. The same record as a mover, plus
   *   order    a whole number of its own: forces run from low to high, always the same way round
   * and its pose(item, index) is given the mark as the sum, and the forces before it, left it.
   */
  function registerForce(f) {
    const base = checked(f, 'force');
    const { order } = f;
    if (!Number.isInteger(order)) throw new TypeError(`[choreo] the force "${base.id}" needs an order (a whole number)`);
    const twin = forces.find((r) => r.order === order);
    if (twin) throw new Error(`[choreo] the force "${base.id}": order ${order} is taken by "${twin.id}"`);
    const record = Object.freeze({ ...base, order });
    forces.push(record);
    forces.sort((a, b) => a.order - b.order);
    return record;
  }

  function checked(m, kind) {
    if (!m || typeof m !== 'object') throw new TypeError('[choreo] a mover must be an object');
    const { id, source, says, prepare } = m;
    if (typeof id !== 'string' || !id) throw new TypeError('[choreo] a mover needs an id');
    if (movers.has(id) || forces.some((f) => f.id === id)) throw new Error(`[choreo] "${id}" is already registered`);
    const src = getMotionSource(source);
    if (!src)
      throw new TypeError(`[choreo] "${id}": "${String(source)}" is not a Motion Core source (registerMotionSource)`);
    if (src.kind !== kind) throw new TypeError(`[choreo] "${id}": its source says it is ${src.kind}, not ${kind}`);
    if (typeof says !== 'string' || !says) throw new TypeError(`[choreo] "${id}": say what it does`);
    if (typeof prepare !== 'function') throw new TypeError(`[choreo] "${id}": prepare must be a function`);
    return { id, layer: src.layer, source, says, prepare };
  }

  /**
   * Every mark's motion this frame, in one sum. Returns the SAME array when nothing moves; copies only what it moves.
   * @param items  the layer's marks as placed
   * @param frame  what movers may read: { t (motion beats), seed, W, H, secPerBeat, layerKey, styleOf, …, and the
   *               score's `choreo` = { levels?, moves? } }
   */
  function apply(items, frame) {
    if (!Array.isArray(items) || !items.length || !frame || !(frame.t > 0)) return items;
    if (!(frame.W > 0) || !(frame.H > 0)) return items;
    const levels = frame.choreo?.levels;
    const presence = {};
    const wake = (records) => {
      const live = [];
      for (const m of records) {
        const gain = layerGain(m.layer, levels);
        const p = gain > 0 ? m.prepare(items, frame) : null;
        if (!p) continue;
        live.push({ layer: m.layer, pose: p.pose, place: p.place, gain: 0 });
        if (p.presence > 0) presence[m.layer] = Math.max(presence[m.layer] || 0, clamp01(p.presence * gain));
      }
      return live;
    };
    const free = wake(ordered);
    const pushes = wake(forces);
    if (!free.length && !pushes.length) return items;
    for (const l of [...free, ...pushes]) l.gain = layerGain(l.layer, levels, presence);
    const carriers = free.filter((l) => l.place);
    const unitPx = Math.min(frame.W, frame.H);
    let moved = false;
    const out = items.map((it, i) => {
      if (!it || !fin(it.x) || !fin(it.y)) return it;
      let home = it;
      for (const l of carriers) {
        const { dx, dy } = l.place(it, i);
        const k = Math.min(1, l.gain); // a level above 1 makes gestures bigger, never a trip longer than the way there
        if (dx || dy) home = { ...home, x: home.x + dx * k, y: home.y + dy * k };
      }
      let sum = POSE_IDENTITY;
      for (const l of free) sum = addPose(sum, sharePose(whole(l.pose(it, i)), l.gain));
      for (const l of pushes) {
        // the force sees the mark where it would stand now; the limit itself is taken once, at the end
        const at = isRest(sum) ? home : moveMark(home, limitPose(sum, unitPx));
        sum = addPose(sum, sharePose(whole(l.pose(at, i)), l.gain));
      }
      sum = limitPose(sum, unitPx);
      if (isRest(sum) && home === it) return it;
      moved = true;
      return isRest(sum) ? home : moveMark(home, sum);
    });
    return moved ? out : items;
  }

  return { registerMover, registerForce, apply, listMovers: () => [...ordered], listForces: () => [...forces] };
}

const stage = createChoreo();
export const registerMover = stage.registerMover;
export const registerForce = stage.registerForce;
export const applyChoreo = stage.apply;
export const listMovers = stage.listMovers;
export const listForces = stage.listForces;
