// trailShaders.mjs — teamLab TL4.2 (#2743): the TRAILS line pass.
//
// One instanced quad per SEGMENT of a citizen's line (trailLines.mjs packs 11 floats a segment). The quad runs along the
// segment, wider at the older or newer end by the taper (w0 → w1), opacity easing a0 → a1 (the dissolve). Crisp: an analytic
// edge from the distance across the line, one screen pixel soft — NO brush texture, NO ink-wash edge, NO shaped path (spec §5).
// Output is premultiplied (the renderer's ONE, ONE_MINUS_SRC_ALPHA) and carries the layer's group opacity.
import { injectCommon } from './effects/chunks.mjs';

const TRAIL_VS_SRC = `#version 300 es
layout(location=0) in vec2 a_corner;        // 0..1 unit quad (the renderer's cornerVbo)
layout(location=1) in vec4 a_seg;           // x0 y0 x1 y1 (scene px)
layout(location=2) in vec4 a_style;         // w0 w1 a0 a1
layout(location=3) in vec3 a_ink;           // linear-free sRGB ink 0..1 (the per-instance ink carrier, post WASH/INJECT/FADE)
uniform vec2 u_canvas;                      // scene px
out vec2 v_uv;                              // x: 0..1 along, y: -1..1 across
out float v_alpha;
out float v_halfW;                          // half width in px at this fragment's station (for the AA edge)
out vec3 v_ink;
void main() {
  vec2 p0 = a_seg.xy;
  vec2 p1 = a_seg.zw;
  vec2 d = p1 - p0;
  float len = max(length(d), 1e-4);
  vec2 dir = d / len;
  vec2 nrm = vec2(-dir.y, dir.x);
  float t = a_corner.x;
  float w = mix(a_style.x, a_style.y, t);
  float half_ = 0.5 * w + 0.75;             // + a margin for the one-pixel soft edge
  // butt ends, no overhang: consecutive segments of one line would otherwise overlap at every joint and double the
  // premultiplied alpha there (a beaded line). A sharp bend leaves a sliver; the 10 px spacing keeps bends gentle.
  float along = mix(0.0, len, t);
  vec2 world = p0 + dir * along + nrm * ((a_corner.y * 2.0 - 1.0) * half_);
  gl_Position = vec4(world.x / u_canvas.x * 2.0 - 1.0, 1.0 - world.y / u_canvas.y * 2.0, 0.0, 1.0);
  v_uv = vec2(along / len, a_corner.y * 2.0 - 1.0);
  v_alpha = mix(a_style.z, a_style.w, clamp(along / len, 0.0, 1.0));
  v_halfW = 0.5 * mix(a_style.x, a_style.y, clamp(along / len, 0.0, 1.0));
  v_ink = a_ink;
}
`;

const TRAIL_FS_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_alpha;
in float v_halfW;
in vec3 v_ink;
uniform float u_opacity;                    // the layer's group opacity
out vec4 o_color;
void main() {
  // distance from the centre line, in px: the across coordinate spans -(half+0.75)..(half+0.75)
  float edgeW = v_halfW + 0.75;
  float across = abs(v_uv.y) * edgeW;
  float cover = 1.0 - smoothstep(v_halfW - 0.5, v_halfW + 0.5, across);
  float a = clamp(v_alpha, 0.0, 1.0) * cover * u_opacity;
  if (a <= 0.0) discard;
  o_color = vec4(v_ink * a, a);
}
`;

export const TRAIL_VS = injectCommon(TRAIL_VS_SRC);
export const TRAIL_FS = TRAIL_FS_SRC;
