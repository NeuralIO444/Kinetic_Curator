// glowPass.mjs — GARDEN GD6 follow-up (#2842, spec G6/G21): the per-mark glow pass that draws a moving mark's bloom.
//
// GD6 tags each moving GARDEN mark with a bloom weight, `gardenBloom` in (0, 1] (engine/gardenTrails.mjs). The scene
// contract carries it as the instance's OPTIONAL `glow` key (gl/sceneContract.js toInstance: absent on every still mark, so
// a frame with nothing moving has exactly the contract it had before). This module turns a layer's glowing instances into
// the renderer's halo rows, and holds the halo's shaders.
//
// One HALO per glowing instance, 7 floats:  x y (scene px)   r (scene px)   a (0..1)   r g b (0..1 ink)
//   - the radius is the mark's half-box (marks are a 100 x 100 box times their scale) times GLOW_REACH, but never more than
//     GLOW_MAX_PX past the mark's edge (a big mark gets a glint, not a fog);
//   - only fast movers glow: the weight counts from GLOW_MIN (0 there, 1 at a weight of 1);
//   - the alpha is that × the instance's opacity × GLOW_GAIN;
//   - the ink is the instance's own tint (the post-WASH/INJECT/FADE colour the contract already carries).
// The halo is a soft radial falloff, added over the layer's marks (ONE, ONE: light, never a cover). GL only: the SVG / print
// path draws no glow (parity/corpus.mjs KNOWN_DIVERGENCES 'glow-gl-only'). The governor sheds it on GARDEN's bloom rung,
// which never tags a mark (engine/gardenShed.mjs), so a shed frame carries no `glow` key and this pass never runs.
import { injectCommon } from './effects/chunks.mjs';

export const GLOW_FLOATS = 7;
/** How far the halo reaches, in mark half-boxes (1 = the mark's own edge). Choice for Matt. */
export const GLOW_REACH = 1.6;
/** The farthest the halo reaches past the mark's edge, in scene px, whatever the mark's size (Matt, 2026-12-21). */
export const GLOW_MAX_PX = 40;
/** The bloom weight a mark must pass before it glows: only fast movers (Matt, 2026-12-21). */
export const GLOW_MIN = 0.5;
/** The halo's peak strength at glow 1 and full opacity (Matt, 2026-12-21: subtler, 0.35 → 0.18). */
export const GLOW_GAIN = 0.18;

const hexRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(typeof hex === 'string' ? hex.trim() : '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * One layer's halo rows: the instances that carry a `glow` key, in list order.
 * @param {Array} instances  the layer's contract instances
 * @returns {{ data: Float32Array, count: number } | null}  null when nothing glows
 */
export function glowRows(instances) {
  if (!Array.isArray(instances)) return null;
  const rows = [];
  for (const it of instances) {
    if (!it || !(it.glow > 0)) continue;
    const half = 50 * Math.max(Math.abs(Number(it.scaleX) || 0), Math.abs(Number(it.scaleY) || 0));
    const fast = (Math.min(1, it.glow) - GLOW_MIN) / (1 - GLOW_MIN);
    const a = fast * (Number(it.opacity) || 0) * GLOW_GAIN;
    if (!(half > 0) || !(a > 0)) continue;
    const ink = hexRgb(it.tint) || [1, 1, 1];
    rows.push(it.x, it.y, half + Math.min(half * (GLOW_REACH - 1), GLOW_MAX_PX), a, ink[0], ink[1], ink[2]);
  }
  return rows.length ? { data: new Float32Array(rows), count: rows.length / GLOW_FLOATS } : null;
}

const GLOW_VS_SRC = `#version 300 es
layout(location=0) in vec2 a_corner;        // 0..1 unit quad (the renderer's cornerVbo)
layout(location=1) in vec4 a_halo;          // x y (scene px), radius (scene px), alpha
layout(location=2) in vec3 a_ink;           // the mark's ink 0..1
uniform vec2 u_canvas;                      // scene px
out vec2 v_uv;                              // -1..1 across the halo's square
out float v_alpha;
out vec3 v_ink;
void main() {
  vec2 c = a_corner * 2.0 - 1.0;
  vec2 world = a_halo.xy + c * a_halo.z;
  gl_Position = vec4(world.x / u_canvas.x * 2.0 - 1.0, 1.0 - world.y / u_canvas.y * 2.0, 0.0, 1.0);
  v_uv = c;
  v_alpha = a_halo.w;
  v_ink = a_ink;
}
`;

const GLOW_FS_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_alpha;
in vec3 v_ink;
uniform float u_opacity;                    // the layer's group opacity
out vec4 o_color;
void main() {
  float r = length(v_uv);
  if (r >= 1.0) discard;
  // a soft falloff: full at the centre, smooth to nothing at the rim (no edge, no ring)
  float k = 1.0 - r * r;
  float a = clamp(v_alpha, 0.0, 1.0) * k * k * u_opacity;
  if (a <= 0.0) discard;
  // premultiplied light with its own coverage (the layer composite reads the target premultiplied); added ONE, ONE
  o_color = vec4(v_ink * a, a);
}
`;

export const GLOW_VS = injectCommon(GLOW_VS_SRC);
export const GLOW_FS = GLOW_FS_SRC;
