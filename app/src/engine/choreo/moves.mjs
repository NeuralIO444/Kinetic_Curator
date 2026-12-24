// choreo/moves.mjs — the moves CHOREO can be asked for, and the mover that plays them (#3060). Pure.
//
// A move is one gesture of the whole stage with a beginning and an end. It is written as the pose at full reach; the
// time of it is the same for every move, so they all feel like one hand (Matt's rules): a small wind-up, an easy way
// there, about 9% past and back, a hold, and a slow way home. Size is weight: big marks start later and settle last.
//
// Some moves take the marks somewhere else for a while (`place`, choreo/places.mjs): the same time, along a gentle arc.
//
// To add one: registerMove({ id, says, pose }) or registerMove({ id, says, place }). It is then in the API's list, and any hand can ask for it.
import { POSE_IDENTITY, registerMotionSource } from '../motionCore/index.js';
import { registerCostTier } from '../../gl/costTiers.mjs';
import { meanSize, weightOf } from '../gardenBreeze.mjs';
import { addPose, registerMover, sharePose } from './index.mjs';

/** A move's time, as shares of its length: [when, how far], eased between. It starts and ends at rest. */
const PATH = Object.freeze([
  [0, 0],
  [0.08, -0.06],
  [0.34, 1.09],
  [0.48, 1],
  [0.62, 1],
  [1, 0],
]);
/** How much of the move's length the heaviest mark waits. */
export const MOVE_WEIGHT_LAG = 0.12;

/** How far into the gesture a mark is, `p` (0..1) through it. 0 at both ends, with no slope there or anywhere it turns. */
export function movePath(p) {
  if (!(p > 0) || p >= 1) return 0;
  let k = 1;
  while (p > PATH[k][0]) k++;
  const [a, from] = PATH[k - 1];
  const [b, to] = PATH[k];
  const x = (p - a) / (b - a);
  return from + (to - from) * x * x * (3 - 2 * x);
}
/** A move that is called off eases out from where it is over this many beats. */
export const LET_GO_BEATS = 4;
const letGoOf = (m, t) => {
  if (m.off === undefined || !(t > m.off)) return 1;
  const x = Math.min(1, (t - m.off) / LET_GO_BEATS);
  return 1 - x * x * (3 - 2 * x);
};
/** The same for a mark of weight 0..1: the heavy one waits, and still ends with the rest. */
export const movePathFor = (p, weight) =>
  movePath((p - MOVE_WEIGHT_LAG * weight) / (1 - MOVE_WEIGHT_LAG * weight));

const moves = new Map();
/**
 * @param m { id, says, local?, pose(at) → a sparse pose at full reach, or
 *          place(marks, { W, H, unitPx }) → (mark) → where it stands at full reach; marks and places are { x, y } from the
 *          stage centre, px. It must move smoothly when a mark does }. `at`:
 *   x, y       the mark from the stage centre, px       unitPx   the short side
 *   ux, uy     the asked direction                      beat     beats since the move began
 *   px, py     the mark from the asked spot (the stage centre when none was asked), in short sides
 *   rotation   the mark's own, degrees                  gap      how far apart marks stand on average, in short sides
 * `local`: a gesture of one mark or two, so the beat and the breeze of the rest of the stage do not step back for it.
 */
export function registerMove(m) {
  const { id, says, pose, place, local = false } = m || {};
  if (typeof id !== 'string' || !id) throw new TypeError('[choreo] a move needs an id');
  if (moves.has(id)) throw new Error(`[choreo] the move "${id}" is already registered`);
  if (typeof says !== 'string' || !says) throw new TypeError(`[choreo] the move "${id}": say what it does`);
  if (typeof (place ?? pose) !== 'function')
    throw new TypeError(`[choreo] the move "${id}": pose or place must be a function`);
  const record = Object.freeze(place ? { id, says, place, local } : { id, says, pose, local });
  moves.set(id, record);
  return record;
}
export const getMove = (id) => moves.get(id);
export const listMoves = () => [...moves.values()];

registerMove({
  id: 'lean',
  says: 'Every mark tips and drifts the way it is told, then comes home.',
  pose: ({ unitPx, ux, uy }) => ({ dx: 0.05 * unitPx * ux, dy: 0.05 * unitPx * uy, dRot: 14 * ux }),
});
registerMove({
  id: 'gather',
  says: 'The marks draw in towards the middle and let go again.',
  pose: ({ x, y }) => ({ dx: -0.14 * x, dy: -0.14 * y }),
});
registerMove({
  id: 'open',
  says: 'The marks step back from the middle and return.',
  pose: ({ x, y }) => ({ dx: 0.12 * x, dy: 0.12 * y }),
});
registerMove({
  id: 'swell',
  says: 'Every mark grows a little and settles.',
  pose: () => ({ sx: 1.22, sy: 1.22 }),
});

/** The moves under way at beat t. */
const movesNow = (list, t) => (Array.isArray(list) ? list.filter((m) => t > m.at && t < m.at + m.beats) : []);

/** How fully the moves are at work at beat t: what makes the layers under them step back, wherever those are drawn. */
export const movesPresence = (list, t) =>
  Math.min(
    1,
    movesNow(list, t).reduce(
      (most, m) => moves.get(m.id)?.local ? most : Math.max(most, movePath((t - m.at) / m.beats) * m.strength * letGoOf(m, t)),
      0,
    ),
  );

/** One mark's share of every move under way at beat t. */
export function movesPose(t, list, { x = 0, y = 0, unitPx = 1, weight = 0, rotation = 0, gap = 0.1 } = {}) {
  let sum = POSE_IDENTITY;
  if (!(t > 0) || !Array.isArray(list)) return sum;
  for (const m of list) {
    const move = moves.get(m.id);
    if (!move?.pose) continue; // a place is not a pose; and a take from a newer app may name one this build does not know
    const e = movePathFor((t - m.at) / m.beats, weight) * m.strength * letGoOf(m, t);
    if (e === 0) continue;
    const a = ((m.dir || 0) * Math.PI) / 180;
    const at = {
      ...{ x, y, unitPx, rotation, gap, ux: Math.cos(a), uy: Math.sin(a), beat: t - m.at },
      px: x / unitPx - (m.spot?.x ?? 0),
      py: y / unitPx - (m.spot?.y ?? 0),
    };
    const full = { ...POSE_IDENTITY, ...move.pose(at) };
    sum = addPose(sum, e > 0 ? sharePose(full, e) : backPose(full, -e));
  }
  return sum;
}
/** How far off the straight line a trip bends, as a share of its length: a long trip more than a short one (Matt: "A gentle arc"). */
const ARC = 0.2;
/** Of a trip's wind-up and overshoot only this much: 9% of a trip across the stage is a trip of its own. */
const TRIP_PAST = 0.35;
const tripOf = (e) => (e < 0 ? e * TRIP_PAST : e > 1 ? 1 + (e - 1) * TRIP_PAST : e);

/**
 * Where the moves under way carry each mark's place at beat t, or null when none does.
 * @returns (mark) → { dx, dy }, px. Two such moves at once share the way, so a mark never goes twice as far.
 */
export function movesPlace(t, list, items, { W, H, weightAt }) {
  const trips = list
    .map((m) => ({ m, place: moves.get(m.id)?.place }))
    .filter((r) => r.place);
  if (!trips.length) return null;
  const unitPx = Math.min(W, H);
  const from = (it) => ({ x: it.x - W / 2, y: it.y - H / 2 });
  const marks = items.filter((it) => it && Number.isFinite(it.x) && Number.isFinite(it.y)).map(from);
  for (const r of trips) r.to = r.place(marks, { W, H, unitPx });
  return (it) => {
    const here = from(it);
    const weight = weightAt(it);
    let [dx, dy, reach] = [0, 0, 0];
    for (const { m, to } of trips) {
      const e = tripOf(movePathFor((t - m.at) / m.beats, weight)) * Math.min(1, m.strength) * letGoOf(m, t);
      if (e === 0) continue;
      const there = to(here);
      const [ax, ay] = [there.x - here.x, there.y - here.y];
      const bend = ARC * Math.min(1, Math.hypot(ax, ay) / unitPx) * 4 * e * (1 - e);
      dx += ax * e - ay * bend;
      dy += ay * e + ax * bend;
      reach += Math.max(0, e);
    }
    return reach > 1 ? { dx: dx / reach, dy: dy / reach } : { dx, dy };
  };
}
/** The wind-up: a small share of the move, the other way. */
const backPose = (p, k) => ({
  dx: -p.dx * k,
  dy: -p.dy * k,
  dRot: -p.dRot * k,
  sx: 1 - (p.sx - 1) * k,
  sy: 1 - (p.sy - 1) * k,
  dAlpha: 0,
});

registerCostTier('engine/choreo-moves', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.05,
  notes: 'CHOREO moves (#3060): a few sums per placed mark on the CPU, only while a move is under way. No pass.',
});
export const CHOREO_MOVES_SOURCE_ID = 'choreo:moves';
registerMotionSource({
  id: CHOREO_MOVES_SOURCE_ID,
  family: 'driver',
  layer: 'move',
  kind: 'free',
  timeBase: 'bars',
  costTier: 'engine/choreo-moves',
  evaluate: (node, t, ctx = {}) => movesPose(t, ctx.moves, ctx),
});

export const movesMover = registerMover({
  id: 'moves',
  source: CHOREO_MOVES_SOURCE_ID,
  says: 'One gesture of the whole stage, asked for by a persona, a dial or a player.',
  prepare(items, o) {
    const list = movesNow(o.choreo?.moves, o.t);
    if (!list.length) return null;
    const unitPx = Math.min(o.W, o.H);
    const mean = meanSize(items);
    const gap = Math.sqrt((o.W * o.H) / Math.max(1, items.length)) / unitPx;
    const at = (it) => ({
      x: it.x - o.W / 2,
      y: it.y - o.H / 2,
      unitPx,
      gap,
      rotation: Number.isFinite(it.rotation) ? it.rotation : 0,
      weight: weightOf(Number.isFinite(it.scale) ? Math.abs(it.scale) / mean : 1),
    });
    return {
      place: movesPlace(o.t, list, items, { W: o.W, H: o.H, weightAt: (it) => at(it).weight }),
      pose: (it) => movesPose(o.t, list, at(it)),
      presence: movesPresence(list, o.t),
    };
  },
});
