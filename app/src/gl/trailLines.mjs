// trailLines.mjs — teamLab TL4.2 (#2743): the resolver's per-layer `trails` (engine/trailStage.mjs `lines`) → the renderer's
// instance data. Pure and browser-safe: no GL, no store.
//
// One INSTANCE per segment between two consecutive samples of a line (head first), 11 floats:
//   x0 y0 x1 y1  (scene px)   w0 w1  (scene px, the taper)   a0 a1  (the dissolve × the citizen's alpha)   r g b  (0..1 ink)
// A sample flagged `brk` starts a stroke, so it is NOT joined to the older sample behind it (a teleport leaves no line).
//
// INK: the line is tinted by its citizen's CURRENT colour — `layer.items[key].color` read AFTER liveLoop has run WASH / INJECT /
// FADE over the resolved items — so a palette change moves the line with its mark (the same per-instance ink carrier the marks
// use). A line whose citizen has left falls back to the colour the stage remembered.

export const TRAIL_FLOATS = 11;

const hexRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(typeof hex === 'string' ? hex.trim() : '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * @param {Array<{id: string, items?: Array, trails?: Array}>} resolved the loop's resolved layers (post-WASH/INJECT)
 * @returns {{[layerId: string]: {data: Float32Array, count: number}} | null} null when no layer has a drawable segment
 */
export function trailInstances(resolved) {
  if (!Array.isArray(resolved)) return null;
  let out = null;
  for (const layer of resolved) {
    if (!layer || !Array.isArray(layer.trails) || !layer.trails.length) continue;
    const live = new Map();
    if (Array.isArray(layer.items))
      for (const it of layer.items) if (it && typeof it.key === 'string') live.set(it.key, it);
    const rows = [];
    for (const line of layer.trails) {
      const cur = live.get(line.key);
      const rgb = hexRgb(cur && cur.color) || hexRgb(line.color) || [0, 0, 0];
      const pts = line.pts;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (a.brk) continue; // `a` starts a stroke: nothing joins it to the older sample
        if (a.x === b.x && a.y === b.y) continue;
        rows.push(a.x, a.y, b.x, b.y, a.width, b.width, a.alpha, b.alpha, rgb[0], rgb[1], rgb[2]);
      }
    }
    if (!rows.length) continue;
    (out ||= {})[layer.id] = { data: new Float32Array(rows), count: rows.length / TRAIL_FLOATS };
  }
  return out;
}
