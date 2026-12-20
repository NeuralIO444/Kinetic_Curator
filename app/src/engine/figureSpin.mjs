// figureSpin.mjs — #2831: ROTATE spin carries a rig's parts with its body.
//
// A layer's ROTATE spin (#1127) is a per-instance shader kineme: every mark turns about its OWN centre. A creature or
// beast tile expands at contract time into a body plus parts (creatureRig.expandCreatureInstances), and the parts are
// new instances — so the body spun and its parts stood still. Matt's ruling (2026-12-11): the whole figure spins as one
// about the body's centre; parts keep their own kinemes on top.
//
// So a figure on a spinning layer is turned on the CPU, rigidly, about its tile's centre: each member's position is
// rotated about the centre and its rotation gains the same angle. The angle is the very spin the shader would give the
// tile (same variant, phase 0, the contract's kinemeTime — the clock the renderer uploads as u_kinemeTime), so a figure
// turns exactly like a plain mark beside it would. Its members then take no shader spin (that would turn them twice);
// a part whose asset has its own kineme keeps it, on top.
//
// Members: the tile's body (key === tile key) and every instance keyed `<tile key>#…` (parts, ornaments), EXCEPT the
// ground (`#ground`) and the beast's foot trace (`#trace<n>`): those are the figure's field on the floor, not the
// figure (the gait never moves them either).
//
// Pure: no clock, no chance; the input array and its instances are never mutated.
import { spinKineme, spinVariant } from '../data/kinemes.js';

const r3 = (v) => Math.round(Number(v) * 1000) / 1000;

/** Is `key` a spinning member of the figure keyed `tileKey`? The body, or a `#` child that is not its floor field. */
export function isFigureSpinMember(key, tileKey) {
  if (typeof key !== 'string' || typeof tileKey !== 'string') return false;
  if (key === tileKey) return true;
  if (!key.startsWith(`${tileKey}#`)) return false;
  const rest = key.slice(tileKey.length + 1);
  return rest !== 'ground' && !/^trace\d+$/.test(rest);
}

/**
 * The degrees a spinning tile has turned at kineme time `t`: the shader's own spin for the tile (QUAD_VS kind 1,
 * transcribed: ph = fract(t / max(period, 1e-3) + phase), kDeg = (amp < 0 ? -ph : ph) * 360), variant from the tile,
 * phase 0. The CPU-reference parity is pinned in gl/figureSpin.selfcheck.mjs.
 */
export function figureSpinDeg(tile, rev, t) {
  const k = spinKineme(rev, spinVariant(tile.seedOffset, tile.key));
  const tt = Number.isFinite(Number(t)) ? Number(t) : 0;
  const x = tt / Math.max(k.period, 1e-3);
  const ph = x - Math.floor(x);
  return (k.amp < 0 ? -ph : ph) * 360;
}

/**
 * Turn every figure whose tile spins.
 * @param instances  the expanded contract instances.
 * @param tiles      Map<tileKey, { x, y, seedOffset, key, rev }> — the spinning tiles, read before expansion.
 * @param t          the contract's kinemeTime.
 * @returns {{ instances: Array, members: Set }} a new array (same objects where nothing turned) and the set of output
 *   instances that turned (the caller keeps them off the shader spin).
 */
export function spinFigures(instances, tiles, t) {
  const members = new Set();
  if (!Array.isArray(instances) || !tiles || !tiles.size) return { instances, members };
  // A tile is a figure only if the expansion gave it children; a plain spinning mark is left to the shader.
  const figures = new Map();
  for (const it of instances) {
    const k = it && it.key;
    if (typeof k !== 'string') continue;
    const at = k.indexOf('#');
    if (at < 0) continue;
    const tileKey = k.slice(0, at);
    if (tiles.has(tileKey) && !figures.has(tileKey)) {
      const tile = tiles.get(tileKey);
      const deg = figureSpinDeg(tile, tile.rev, t);
      const th = (deg * Math.PI) / 180;
      figures.set(tileKey, { cx: tile.x, cy: tile.y, deg, co: Math.cos(th), si: Math.sin(th) });
    }
  }
  if (!figures.size) return { instances, members };
  const out = instances.map((it) => {
    const k = it && it.key;
    if (typeof k !== 'string') return it;
    const at = k.indexOf('#');
    const tileKey = at < 0 ? k : k.slice(0, at);
    const f = figures.get(tileKey);
    if (!f || !isFigureSpinMember(k, tileKey)) return it;
    const dx = it.x - f.cx;
    const dy = it.y - f.cy;
    const turned = {
      ...it,
      x: r3(f.cx + dx * f.co - dy * f.si),
      y: r3(f.cy + dx * f.si + dy * f.co),
      rotation: r3((Number(it.rotation) || 0) + f.deg),
    };
    members.add(turned);
    return turned;
  });
  return { instances: out, members };
}
