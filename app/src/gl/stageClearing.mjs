// stageClearing.mjs — LOIS's cut (persona plan, step 6): the stage clears to a few big marks, and the empty ground shows.
//
// Per frame, on the contract's own instances, like applyParallax: nothing is placed again, so easing it never rebuilds the
// layout. A figure of many parts is one body and stays or goes whole. Amount 0 touches nothing: the frame is what it was.

/** How many bodies stay. */
export const CLEAR_KEEP = 5;
/** Two that stay stand at least this far apart, as a share of the short side, when the stage allows it. */
const CLEAR_APART = 0.26;
/** A mark that stays grows toward this size (share of the short side), by at most CLEAR_GROW times. */
const CLEAR_SIZE = 0.34;
const CLEAR_GROW = 1.6;

/** Size is weight: the smallest marks leave first and the biggest last, each over this share of the way. */
const CLEAR_SHARE = 0.6;
/** How closely the picture follows LOIS's steps (radians a second, gl/dialWeight.mjs). */
export const CLEAR_FOLLOW = 26;

/** A little below 0 is the lean before the move, a little above 1 the swing past it: only the marks that stay show those. */
const near = (v) => (Number.isFinite(v) ? Math.min(1.15, Math.max(-0.15, v)) : 0);
const unit = (v) => Math.min(1, Math.max(0, v));
/** Creature parts are keyed `<tile key>#<part>`. */
const bodyOf = (it) => `${it.layer}/${String(it.key).split('#')[0]}`;

/** The marks as bodies: { id, x, y, size (scene units, the largest part's box) }, biggest first, ties by id. */
function bodiesOf(instances, layers) {
  const by = new Map();
  for (const it of instances) {
    if (!layers.has(it.layer) || !(it.opacity > 0)) continue;
    const id = bodyOf(it);
    const size = 100 * Math.max(Math.abs(it.scaleX), Math.abs(it.scaleY));
    const b = by.get(id);
    if (!b) by.set(id, { id, x: it.x, y: it.y, size });
    else if (size > b.size) Object.assign(b, { x: it.x, y: it.y, size });
  }
  return [...by.values()].sort((a, b) => b.size - a.size || (a.id < b.id ? -1 : 1));
}

/** The ids that stay: the biggest whose centres are on the stage and apart, then the biggest of what is left. */
export function chooseKept(bodies, w, h, held = []) {
  const apart = CLEAR_APART * Math.min(w, h);
  const here = new Map(bodies.map((b) => [b.id, b]));
  const kept = held.filter((id) => here.has(id)).slice(0, CLEAR_KEEP);
  const seen = (b) => b.x > 0 && b.x < w && b.y > 0 && b.y < h;
  for (const strict of [true, false])
    for (const b of bodies) {
      if (kept.length >= CLEAR_KEEP) return kept;
      if (kept.includes(b.id) || !seen(b)) continue;
      if (strict && kept.some((id) => Math.hypot(here.get(id).x - b.x, here.get(id).y - b.y) < apart)) continue;
      kept.push(b.id);
    }
  return kept;
}

/**
 * One per loop. It holds who stays for as long as the stage is clear, so nobody swaps places while things move; a body that
 * leaves the stage's cast is replaced. Mutates and returns the instances.
 */
export function createStageClearing() {
  let held = [];
  /** `kept`: the ids a played take held at this frame, so a take joined halfway keeps the marks it was recorded with. */
  function apply(instances, { amount, layers, w, h, kept }) {
    if (Array.isArray(kept)) held = kept;
    const a = amount == null ? 0 : near(Number(amount));
    if (a === 0 || !instances?.length) {
      held = [];
      return instances;
    }
    const content = new Set((layers || []).filter((l) => l.type === 'content').map((l) => l.id));
    const bodies = bodiesOf(instances, content);
    if (bodies.length <= CLEAR_KEEP) return instances;
    held = chooseKept(bodies, w, h, held);
    const go = bodies.filter((b) => !held.includes(b.id)); // biggest first
    const gone = new Map(
      go.map((b, i) => {
        const starts = go.length > 1 ? (1 - CLEAR_SHARE) * (1 - i / (go.length - 1)) : 0;
        const u = unit((a - starts) / CLEAR_SHARE);
        return [b.id, u * u * (3 - 2 * u)];
      }),
    );
    const grow = new Map(
      bodies
        .filter((b) => held.includes(b.id))
        .map((b) => [
          b.id,
          { ...b, k: 1 + a * (Math.min(CLEAR_GROW, Math.max(1, (CLEAR_SIZE * Math.min(w, h)) / b.size)) - 1) },
        ]),
    );
    for (const it of instances) {
      const b = grow.get(bodyOf(it));
      if (!b) {
        it.opacity *= 1 - (gone.get(bodyOf(it)) ?? unit(a));
        continue;
      }
      if (b.k === 1) continue;
      // a figure grows about its own largest part, so its parts keep their places
      it.x = b.x + (it.x - b.x) * b.k;
      it.y = b.y + (it.y - b.y) * b.k;
      it.scaleX *= b.k;
      it.scaleY *= b.k;
    }
    return instances;
  }
  /** Who stays as this frame begins, for the take. */
  apply.held = () => held;
  return apply;
}
