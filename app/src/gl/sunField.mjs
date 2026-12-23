// sunField.mjs — #2798: soft shadows and coloured bounce from the one sun.
//
// Every mark stands a little off what lies beneath its layer. The sun throws its shadow there: long when the sun is low
// or far, crisp at the mark's foot and wider the further it falls. And the light a mark reflects lands around it, so a
// red mark warms the paper beside it and tints its own shadow. A layer casts on what is below it, never on itself: its
// marks stand at one height.
//
// The issue names radiance cascades. Those solve many lights at once; here there is one, by rule, so a single march
// towards it per pixel gives the same three things (a penumbra that grows, no noise, the marks' own colour) in one pass
// instead of five, with no history: a pure function of the frame, the same in a take and a still.
//
// Passes, per content layer, only while the light carries `shade`:
//   1. MARKS   half size, with mips: the layer's colour and coverage, times its matte.
//   2. GATHER  half size: the march (alpha) and the bounce (rgb).
//   3. LAY     full size: over the running composite, before the layer itself lands on it.
import { srgb2lin3 } from './filmCurve.mjs';
import { injectCommon } from './effects/chunks.mjs';

/** How high a mark stands, scene units, and the longest shadow it throws however low the sun. */
export const FIELD_LIFT = 20;
export const FIELD_REACH = 110;
/** The sun's size: how much wider a shadow's edge is for each unit it has travelled. */
export const FIELD_SUN = 0.4;
/** The dial at 1: a full shadow's opacity, and the bounce on lit ground and in the shadow. */
export const FIELD_DARK = 0.75;
export const FIELD_BOUNCE = 1.1;
/** How much open light a mark hides from the ground beside it. What it reflects takes that light's place. */
export const FIELD_HIDE = 0.3;
export const FIELD_STEPS = 14;

/** The length of the shadow at a distance from the sun, scene units. */
export function shadowReach(dist, height, rise = 1) {
  return Math.min((FIELD_LIFT * dist) / Math.max(1, height), FIELD_REACH) * rise;
}

const MARKS_FS = injectCommon(`#version 300 es
precision highp float;
uniform sampler2D u_src;      // the layer's marks, premultiplied, linear light, full size
uniform sampler2D u_mask;
uniform float u_maskOn;
uniform int u_maskMode;       // 0 = alpha, 1 = luma
uniform float u_maskInvert;
in vec2 v_cuv;
out vec4 o;
float matte(ivec2 p) { // the matte as COMPOSITE_FS reads it: luma is of the encoded colour
  if (u_maskOn < 0.5) return 1.0;
  vec4 M = texelFetch(u_mask, p, 0);
  float v = M.a;
  if (u_maskMode == 1) v = M.a > 1e-6 ? dot(kc_lin2srgb(clamp(M.rgb / M.a, 0.0, 1.0)), vec3(0.2126, 0.7152, 0.0722)) : 0.0;
  return clamp(u_maskInvert > 0.5 ? 1.0 - v : v, 0.0, 1.0);
}
void main() {
  ivec2 size = textureSize(u_src, 0);
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  o = vec4(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 q = min(p + ivec2(i, j), size - 1);
    vec4 c = texelFetch(u_src, q, 0);
    o += vec4(clamp(c.rgb, 0.0, 1.0), clamp(c.a, 0.0, 1.0)) * matte(q);
  }
  o *= 0.25;
}`);

const GATHER_FS = `#version 300 es
precision highp float;
uniform sampler2D u_marks;    // pass 1, trilinear
uniform vec2 u_scene;         // scene units (W, H)
uniform vec3 u_sun;           // x, y, height (scene units)
uniform vec2 u_rise;          // x: 0..1 as the light comes on, y: its intensity
in vec2 v_cuv;
out vec4 o;
// The marks round a scene point, blurred w units wide: eight readings of a smaller mip, so no mip's squares show.
vec4 soft(vec2 at, float w) {
  float texels = w * float(textureSize(u_marks, 0).x) / u_scene.x;
  float lod = max(0.0, log2(max(texels, 1.0)) - 1.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    float turn = (float(i) + 0.5) * 0.78539816;
    vec2 q = at + vec2(cos(turn), sin(turn)) * w * (i % 2 == 0 ? 0.55 : 0.25);
    sum += textureLod(u_marks, vec2(q.x / u_scene.x, 1.0 - q.y / u_scene.y), lod);
  }
  return sum * 0.125;
}
void main() {
  vec2 p = vec2(v_cuv.x * u_scene.x, (1.0 - v_cuv.y) * u_scene.y);
  vec2 to = u_sun.xy - p;
  float dist = length(to);
  vec2 dir = to / max(dist, 1.0);
  float reach = min(${FIELD_LIFT.toFixed(1)} * dist / max(u_sun.z, 1.0), ${FIELD_REACH.toFixed(1)}) * u_rise.x;
  // Towards the sun, in steps that grow: is anything tall enough in the way? The ray climbs as it goes, so a mark at the
  // end of its reach barely touches it.
  float shade = 0.0;
  for (int i = 0; i < ${FIELD_STEPS}; i++) {
    float k = float(i) / ${FIELD_STEPS.toFixed(1)};
    float t = reach * k * k;
    shade = max(shade, soft(p + dir * t, 2.0 + ${FIELD_SUN.toFixed(2)} * t).a * (1.0 - k * k));
  }
  // Under a see-through mark the shadow is faint, so the mark keeps its colour.
  shade *= 1.0 - 0.7 * textureLod(u_marks, v_cuv, 0.0).a;
  // A mark hides some open light from the ground beside it and reflects its own colour there instead. Without the
  // hiding, light on near-white paper has nowhere to go and a red mark leaves it white.
  vec4 near = 0.5 * soft(p, 18.0) + 0.3 * soft(p, 45.0) + 0.2 * soft(p, 100.0);
  o = vec4((near.rgb - ${FIELD_HIDE.toFixed(2)} * near.a) * u_rise.y, shade);
}`;

const LAY_FS = `#version 300 es
precision highp float;
uniform sampler2D u_field;    // pass 2, half size, LINEAR
uniform sampler2D u_dst;      // the running composite, premultiplied, linear light
uniform vec3 u_ink;           // the palette's darkest, linear light
uniform float u_amount;       // the dial x the layer's opacity
in vec2 v_cuv;
out vec4 o;
void main() {
  vec4 d = texture(u_dst, v_cuv);
  vec4 f = texture(u_field, v_cuv);
  // It falls on what is there. A frame that feeds ACCUM has no ground, and a shadow laid on nothing would pile up in
  // the trails, darker every frame.
  float s = clamp(f.a * u_amount * ${FIELD_DARK.toFixed(2)}, 0.0, 1.0) * d.a;
  vec3 b = f.rgb * u_amount * ${FIELD_BOUNCE.toFixed(2)};
  o = vec4((u_ink + max(b, 0.0)) * s, s) + vec4(d.rgb * (1.0 + b), d.a) * (1.0 - s);
}`;

export const SUN_FIELD_PROGRAMS = [
  { key: 'marks', fs: MARKS_FS, uniforms: ['u_src', 'u_mask', 'u_maskOn', 'u_maskMode', 'u_maskInvert'] },
  { key: 'gather', fs: GATHER_FS, uniforms: ['u_marks', 'u_scene', 'u_sun', 'u_rise'] },
  { key: 'lay', fs: LAY_FS, uniforms: ['u_field', 'u_dst', 'u_ink', 'u_amount'] },
].map((d) => ({ ...d, name: `sun-field/${d.key}`, fsFile: `sunField.mjs:${d.key.toUpperCase()}_FS` }));

/** Shed on the contact shadow's rung, as one piece. */
export const SUN_FIELD_COST = {
  tier: 2,
  // two half-size RGBA16F buffers at 1080p, one of them with mips
  memoryBytes: Math.round(960 * 540 * 8 * (1 + 4 / 3)),
  timeMs: 1,
  notes: '#2798: per content layer while the sun carries shade: 2 half-size passes, a mip chain, 1 full-size lay-down',
};

/** The GPU half, on the renderer's checked builder. Nothing is compiled or allocated until a light carries shade. */
export function createSunField(gl, { buildProgram, drawFullscreen, bindTex }) {
  let progs = null;
  let T = null; // { marks, field, w, h }, half size

  function start() {
    if (progs) return;
    progs = {};
    for (const def of SUN_FIELD_PROGRAMS) {
      const p = buildProgram(def);
      progs[def.key] = { p, u: Object.fromEntries(def.uniforms.map((n) => [n, gl.getUniformLocation(p, n)])) };
    }
  }
  function target(w, h, levels) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('[gl] sun-field framebuffer incomplete');
    }
    return { tex, fb, w, h };
  }
  function freeTargets() {
    for (const t of T ? [T.marks, T.field] : []) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
    T = null;
  }
  function targets(w, h) {
    const [hw, hh] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
    if (T && T.w === hw && T.h === hh) return T;
    freeTargets();
    const levels = 1 + Math.floor(Math.log2(Math.max(hw, hh)));
    T = { marks: target(hw, hh, levels), field: target(hw, hh, 1), w: hw, h: hh };
    return T;
  }
  function pass(key, to) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, to.w, to.h);
    gl.disable(gl.BLEND);
    gl.useProgram(progs[key].p);
    return progs[key].u;
  }

  return {
    /**
     * One layer's shadow and bounce over the running composite: reads dstRead, writes dstWrite (the caller swaps).
     * `sun` is the contract's light, `amount` the dial for this layer, `mask` its matte or null. FILM only: every
     * buffer here holds linear light.
     */
    apply({ srcTex, mask, dstRead, dstWrite, sun, amount, opacity, sceneW, sceneH, w, h }) {
      start();
      const { marks, field } = targets(w, h);
      let u = pass('marks', marks);
      gl.uniform1i(u.u_src, bindTex(0, srcTex));
      gl.uniform1i(u.u_mask, bindTex(1, mask ? mask.tex : srcTex));
      gl.uniform1f(u.u_maskOn, mask ? 1 : 0);
      gl.uniform1i(u.u_maskMode, mask?.mode === 'luma' ? 1 : 0);
      gl.uniform1f(u.u_maskInvert, mask?.invert ? 1 : 0);
      drawFullscreen(progs.marks.p);
      bindTex(0, marks.tex);
      gl.generateMipmap(gl.TEXTURE_2D);

      u = pass('gather', field);
      gl.uniform1i(u.u_marks, bindTex(0, marks.tex));
      gl.uniform2f(u.u_scene, sceneW, sceneH);
      gl.uniform3f(u.u_sun, sun.x, sun.y, sun.height);
      gl.uniform2f(u.u_rise, sun.rise ?? 1, sun.intensity);
      drawFullscreen(progs.gather.p);

      u = pass('lay', dstWrite);
      gl.uniform1i(u.u_field, bindTex(0, field.tex));
      gl.uniform1i(u.u_dst, bindTex(1, dstRead.tex));
      gl.uniform3fv(u.u_ink, srgb2lin3(sun.shadeInk));
      gl.uniform1f(u.u_amount, amount * opacity);
      drawFullscreen(progs.lay.p);
    },
    dispose() {
      freeTargets();
      if (progs) for (const { p } of Object.values(progs)) gl.deleteProgram(p);
      progs = null;
    },
  };
}
