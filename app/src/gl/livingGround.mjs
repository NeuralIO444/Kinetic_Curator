// livingGround.mjs — the GPU half of the LIVING pattern (pattern/living.mjs says what grows when).
//
// Passes, per LIVING track and frame:
//   MAP     a small texture, ten times a second of tissue time: how fast each place feeds and starves, and the current.
//   CARRY   every ten steps: the dyes move with the current.
//   REACT   one reaction step (Gray-Scott, nine reads). Two or three a frame for each tissue alive.
//   HEIGHT  the tissues joined behind their front, smoothed up from the half-screen grid they grow on.
//   SHOW    full size: colour from the palette, light from the side, a short shadow behind each cord.
//
// The live stage grows with the clock and catches up at most LIVE_BUDGET steps a frame; when it has to begin again (another
// seed, a jump in time), the last picture stays and melts away over the new growth. A still is always grown in full, on
// tissues of its own, so it never waits for the stage or disturbs it. It starts from a copy of the stage's tissue when that
// is on the way to the same moment: the same picture, sooner, and what DRIFT did on stage is in it. Frame after frame of a
// movie carries on from the one before.
import {
  LIVING_DEFAULT_DENSITY,
  LIVING_DEFAULT_DRIFT,
  LIVING_DEFAULT_MIX,
  LIVING_NOISE_GLSL,
  LIVING_RATE,
  livingAt,
  livingColors,
  livingRegionSeed,
  livingTime,
} from '../pattern/living.mjs';

export const LIVING_W = 480;
const MAP_W = 96;
const MAP_EVERY = 30;
const CARRY_EVERY = 10;
const LIVE_BUDGET = 120;
const MELT_FRAMES = 60;
const STILL_KEEP = 600; // stage frames after the last still before its tissues are let go

const HEAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_cuv;
out vec4 o;
`;
// Places are measured in stage heights, y down, so the tissue is the same size whatever the stage's shape.
const PLACE = `uniform float u_aspect;
vec2 place() { return vec2(v_cuv.x * u_aspect, 1.0 - v_cuv.y); }
`;

const MAP_FS = `${HEAD}${PLACE}${LIVING_NOISE_GLSL}
uniform float u_t;
uniform int u_seed;
void main() {
  vec2 q = place();
  float w = smoothstep(0.3, 0.7, kcFbm(q * 1.3 + vec2(u_t * 0.06, -u_t * 0.04), u_seed));
  float e = 0.02;
  vec2 p = q * 2.2 + u_t * 0.05;
  vec2 cur = vec2(kcNoise(p + vec2(0.0, e), u_seed + 1) - kcNoise(p - vec2(0.0, e), u_seed + 1),
                -(kcNoise(p + vec2(e, 0.0), u_seed + 1) - kcNoise(p - vec2(e, 0.0), u_seed + 1))) / (2.0 * e);
  o = vec4(mix(0.026, 0.054, w), mix(0.0560, 0.0632, w), cur.x, -cur.y);
}`;

const SEED_FS = `${HEAD}${PLACE}${LIVING_NOISE_GLSL}
uniform int u_seed;
void main() { // specks: one in about two of the cells of a coarse grid
  vec2 q = place() * 16.0;
  float d = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 c = ivec2(floor(q)) + ivec2(i, j);
    if (kcRand(c, u_seed + 2) > 0.5) continue;
    vec2 at = vec2(c) + vec2(kcRand(c, u_seed + 3), kcRand(c, u_seed + 4));
    d = max(d, smoothstep(0.5, 0.25, length(q - at)));
  }
  o = vec4(1.0 - d * 0.5, d * 0.35, 0.0, 1.0);
}`;

const CARRY_FS = `${HEAD}
uniform sampler2D u_state;
uniform sampler2D u_map;
uniform float u_pull;
void main() { // bilinear by hand: a 32-bit float texture may not filter
  vec2 size = vec2(textureSize(u_state, 0));
  vec2 p = v_cuv * size - texture(u_map, v_cuv).zw * ${(0.055 * CARRY_EVERY).toFixed(3)} * u_pull - 0.5;
  ivec2 i = ivec2(floor(p)), top = ivec2(size) - 1;
  vec2 f = fract(p);
  #define S(a, b) texelFetch(u_state, clamp(i + ivec2(a, b), ivec2(0), top), 0)
  o = mix(mix(S(0, 0), S(1, 0), f.x), mix(S(0, 1), S(1, 1), f.x), f.y);
}`;

const REACT_FS = `${HEAD}
uniform sampler2D u_state;
uniform sampler2D u_map;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(u_state, 0) - 1;
  #define S(a, b) texelFetch(u_state, clamp(p + ivec2(a, b), ivec2(0), top), 0)
  vec4 m = S(0, 0);
  vec2 l = -m.xy + 0.2 * (S(1, 0).xy + S(-1, 0).xy + S(0, 1).xy + S(0, -1).xy)
    + 0.05 * (S(1, 1).xy + S(-1, -1).xy + S(1, -1).xy + S(-1, 1).xy);
  vec2 fk = texture(u_map, v_cuv).xy;
  float r = m.x * m.y * m.y;
  // z remembers where a cord has been: its bed stays warm for a while
  o = vec4(m.x + l.x - r + fk.x * (1.0 - m.x), m.y + 0.5 * l.y + r - (fk.x + fk.y) * m.y, mix(m.z, m.y, 0.02), 1.0);
}`;

const HEIGHT_FS = `${HEAD}${PLACE}${LIVING_NOISE_GLSL}
uniform sampler2D u_under;
uniform sampler2D u_over;
uniform float u_cover;   // 0..1; the front runs along slow noise, so it creeps in as patches, not as a line
uniform float u_zoom;
uniform float u_t;
uniform int u_seed;
vec2 cubic(sampler2D s, vec2 uv) { // smoothed up from the growing grid, or its texels would show in the light
  vec2 size = vec2(textureSize(s, 0));
  vec2 p = uv * size - 0.5, f = fract(p);
  ivec2 i = ivec2(floor(p)), top = ivec2(size) - 1;
  vec4 wx = vec4((1.0 - f.x) * (1.0 - f.x) * (1.0 - f.x), 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 0.0, f.x * f.x * f.x) / 6.0;
  vec4 wy = vec4((1.0 - f.y) * (1.0 - f.y) * (1.0 - f.y), 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 0.0, f.y * f.y * f.y) / 6.0;
  wx.z = 1.0 - wx.x - wx.y - wx.w;
  wy.z = 1.0 - wy.x - wy.y - wy.w;
  vec2 sum = vec2(0.0);
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++)
    sum += texelFetch(s, clamp(i + ivec2(a - 1, b - 1), ivec2(0), top), 0).yz * wx[a] * wy[b];
  return sum;
}
void main() {
  vec2 q = place();
  vec2 uv = 0.5 + (v_cuv - 0.5) * u_zoom;
  uv = 1.0 - abs(1.0 - abs(uv)); // past its edge the tissue mirrors
  vec2 dye = cubic(u_under, uv);
  if (u_cover > 0.0) {
    float at = kcFbm(q * 1.7 + 9.0, u_seed + 5) * 1.0667; // 0..1
    dye = mix(dye, cubic(u_over, uv), smoothstep(-0.12, 0.12, u_cover * 1.24 - 0.12 - at));
  }
  float hills = kcFbm(q * 2.0 + kcFbm(q * 1.5 + u_t * 0.07, u_seed + 6) * 1.6 - u_t * 0.03, u_seed + 7);
  o = vec4(dye, hills, 1.0);
}`;

const SHOW_FS = `${HEAD}${PLACE}${LIVING_NOISE_GLSL}
uniform sampler2D u_height;
uniform vec3 u_low, u_lowB, u_midA, u_midB, u_high; // sRGB, as every pattern's pixels are
uniform vec3 u_light;    // towards the light, y up
uniform float u_relief;  // 1 = the approved look
uniform float u_thick;   // added to the dye: more of it is cord
uniform float u_step;    // one growing-grid cell, in v
uniform float u_t;
uniform int u_region;
float high(vec2 uv) {
  vec4 h = texture(u_height, uv);
  return smoothstep(0.02, 0.36, h.x + u_thick) * u_relief + h.z * 1.15;
}
void main() {
  vec2 q = place();
  vec4 h = texture(u_height, v_cuv);
  vec2 px = vec2(u_step / u_aspect, u_step), d = px * 1.6;
  float c = high(v_cuv);
  vec3 n = normalize(vec3(high(v_cuv - vec2(d.x, 0.0)) - high(v_cuv + vec2(d.x, 0.0)),
                          high(v_cuv - vec2(0.0, d.y)) - high(v_cuv + vec2(0.0, d.y)), 0.42));
  float lit = max(dot(n, u_light), 0.0);
  float shine = pow(max(dot(reflect(-u_light, n), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);
  float open = 1.0;
  for (int i = 1; i < 9; i++) {
    float k = float(i);
    open = min(open, 1.0 - clamp((high(v_cuv + u_light.xy * px * k * 2.6) - c - k * 0.055) * 1.5, 0.0, 0.55));
  }
  float v = smoothstep(0.04, 0.34, h.x + u_thick);
  float bed = smoothstep(0.02, 0.3, h.y);
  float w = kcFbm(q * 1.1 + u_t * 0.05, u_region); // living.mjs livingRegion draws the same one
  vec3 mid = mix(u_midA, u_midB, smoothstep(0.35, 0.65, w));
  vec3 col = mix(mix(u_low, u_lowB, smoothstep(0.3, 0.7, w)), mid * 0.75, smoothstep(0.05, 0.65, bed) * 0.8);
  col = mix(col, mix(mid, u_high, smoothstep(0.55, 1.0, v) * 0.75), v);
  col *= (0.32 + 0.95 * lit) * mix(vec3(0.45, 0.42, 0.6), vec3(1.0), open);
  col += u_high * shine * 0.14 * u_relief;
  vec2 e = v_cuv - 0.5;
  col *= 1.0 - 0.7 * dot(e, e);
  o = vec4(clamp(pow(max(col, 0.0), vec3(0.88)), 0.0, 1.0), 1.0);
}`;

export const LIVING_PROGRAMS = [
  { key: 'map', fs: MAP_FS, uniforms: ['u_aspect', 'u_t', 'u_seed'] },
  { key: 'seed', fs: SEED_FS, uniforms: ['u_aspect', 'u_seed'] },
  { key: 'carry', fs: CARRY_FS, uniforms: ['u_state', 'u_map', 'u_pull'] },
  { key: 'react', fs: REACT_FS, uniforms: ['u_state', 'u_map'] },
  { key: 'height', fs: HEIGHT_FS, uniforms: ['u_aspect', 'u_under', 'u_over', 'u_cover', 'u_zoom', 'u_t', 'u_seed'] },
  {
    key: 'show',
    fs: SHOW_FS,
    uniforms: [
      'u_aspect',
      'u_height',
      'u_low',
      'u_lowB',
      'u_midA',
      'u_midB',
      'u_high',
      'u_light',
      'u_relief',
      'u_thick',
      'u_step',
      'u_t',
      'u_region',
    ],
  },
].map((d) => ({ ...d, name: `living/${d.key}`, fsFile: `livingGround.mjs:${d.key.toUpperCase()}_FS` }));

export const LIVING_COST = {
  tier: 2,
  // at 1080p: two tissues of two 32-bit float grids, the height, and the picture
  memoryBytes: 4 * 480 * 270 * 16 + 960 * 540 * 8 + 1920 * 1080 * 8,
  timeMs: 1.5,
  notes: 'LIVING pattern: up to 12 small passes, a half-size height and one full-size pass per LIVING track',
};

/** Where the light comes from: the sun's side of the stage while there is one, else over the left shoulder. */
export function livingLight(sun, sceneW, sceneH) {
  let [x, y] = [-0.55, 0.65];
  if (sun) {
    const [dx, dy] = [sun.x - sceneW / 2, sceneH / 2 - sun.y];
    const far = Math.hypot(dx, dy);
    const pull = 0.85 * Math.min(1, far / (sceneH / 2));
    if (far > 1) [x, y] = [(dx / far) * pull, (dy / far) * pull];
    else [x, y] = [0, 0];
  }
  const len = Math.hypot(x, y, 0.62);
  return [x / len, y / len, 0.62 / len];
}

/** `live`: grow with the clock and never stall a frame. Otherwise every picture is grown in full. */
export function createLivingGround(gl, { buildProgram, drawFullscreen, bindTex, mixInto, live = false }) {
  let progs = null;
  const tracks = new Map(); // layerId -> track
  const stills = new Map(); // the same, for pictures taken while a stage is running

  function start() {
    if (progs) return;
    const built = {};
    try {
      for (const def of LIVING_PROGRAMS) {
        const p = buildProgram(def);
        built[def.key] = { p, u: Object.fromEntries(def.uniforms.map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
    } catch (e) {
      for (const { p } of Object.values(built)) gl.deleteProgram(p);
      throw e;
    }
    progs = built;
  }
  function target(w, h, format, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('[gl] living framebuffer incomplete');
    }
    return { tex, fb, w, h };
  }
  function free(...targets) {
    for (const t of targets) {
      if (!t) continue;
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
  }
  function pass(key, to) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, to.w, to.h);
    gl.disable(gl.BLEND);
    gl.useProgram(progs[key].p);
    return progs[key].u;
  }
  const smallSeed = (seed) => seed & 0xffff;

  function newTissue(aspect) {
    const [w, h] = [LIVING_W, Math.max(8, Math.round(LIVING_W / aspect))];
    return {
      state: [target(w, h, gl.RGBA32F, gl.NEAREST), target(w, h, gl.RGBA32F, gl.NEAREST)],
      map: target(MAP_W, Math.max(4, Math.round(MAP_W / aspect)), gl.RGBA16F, gl.LINEAR),
      run: null,
      steps: 0,
      pull: 1, // the DRIFT it last grew with
      turns: 0, // how often DRIFT was changed on it
    };
  }
  const freeTissue = (s) => free(...s.state, s.map);

  const onTheWay = (tissue, run) => !!tissue?.run && tissue.run.seed === run.seed && tissue.steps <= run.steps;

  /** Before a still grows: carry on from the still before it, or start from the stage's tissue. */
  function catchUp(tissue, stage, run, pull) {
    const fromStage = onTheWay(stage, run);
    const near = run.steps - tissue.steps <= LIVING_RATE;
    if (onTheWay(tissue, run) && tissue.pull === pull)
      if (fromStage ? stage.turns === tissue.turns : near || !tissue.turns) return;
    if (!fromStage) {
      tissue.run = null;
      return;
    }
    for (const [from, to] of [
      [stage.state[0], tissue.state[0]],
      [stage.map, tissue.map],
    ]) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fb);
      gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    Object.assign(tissue, { run: stage.run, steps: stage.steps, pull: stage.pull, turns: stage.turns });
  }

  /** Bring a tissue to its age. True when it had to begin again. */
  function grow(tissue, run, aspect, budget, pull) {
    let fresh = false;
    if (!onTheWay(tissue, run)) {
      const u = pass('seed', tissue.state[0]);
      gl.uniform1f(u.u_aspect, aspect);
      gl.uniform1i(u.u_seed, smallSeed(run.seed));
      drawFullscreen(progs.seed.p);
      Object.assign(tissue, { steps: 0, pull, turns: 0 });
      fresh = true;
    }
    if (tissue.pull !== pull) Object.assign(tissue, { pull, turns: tissue.turns + 1 });
    tissue.run = run;
    const flip = () => tissue.state.reverse();
    const end = Math.min(run.steps, tissue.steps + budget);
    for (; tissue.steps < end; tissue.steps++) {
      if (tissue.steps % MAP_EVERY === 0) {
        const u = pass('map', tissue.map);
        gl.uniform1f(u.u_aspect, aspect);
        gl.uniform1f(u.u_t, tissue.steps / LIVING_RATE);
        gl.uniform1i(u.u_seed, smallSeed(run.seed));
        drawFullscreen(progs.map.p);
      }
      for (const key of tissue.steps % CARRY_EVERY === 0 ? ['carry', 'react'] : ['react']) {
        const u = pass(key, tissue.state[1]);
        gl.uniform1i(u.u_state, bindTex(0, tissue.state[0].tex));
        gl.uniform1i(u.u_map, bindTex(1, tissue.map.tex));
        if (key === 'carry') gl.uniform1f(u.u_pull, pull);
        drawFullscreen(progs[key].p);
        flip();
      }
    }
    return fresh;
  }

  function drop(from, id) {
    const track = from.get(id);
    if (!track) return;
    track.tissues.forEach(freeTissue);
    free(track.height, track.out, track.last);
    from.delete(id);
  }

  return {
    /**
     * Draw a LIVING track. Returns its picture, a texture in sRGB numbers as every pattern's is. `still`: a picture taken
     * while the stage runs. `again`: the frame just drawn, asked for a second time (the selective trails feed).
     */
    draw(id, { pattern: p, palette, sun, sceneW, sceneH, w, h, still = false, again = false }) {
      start();
      const aspect = sceneW / sceneH;
      const own = still ? stills : tracks;
      let track = own.get(id);
      if (again && track?.out) return track.out.tex;
      if (track && track.aspect !== aspect) {
        drop(own, id);
        track = null;
      }
      if (!track) {
        track = {
          aspect,
          tissues: [newTissue(aspect), newTissue(aspect)],
          height: null,
          out: null,
          last: null,
          melt: 0,
          idle: 0,
        };
        own.set(id, track);
      }
      track.idle = 0;
      const t = livingTime(p.drift, p.t);
      const { under, over, cover } = livingAt(p.seed, t);
      const running = live && !still;
      const budget = running ? LIVE_BUDGET : Infinity;
      const pull = p.drift / LIVING_DEFAULT_DRIFT;
      const of = (run) => track.tissues[run.n & 1];
      if (still) {
        const stage = tracks.get(id);
        for (const run of over ? [under, over] : [under]) {
          catchUp(of(run), stage?.aspect === aspect ? stage.tissues[run.n & 1] : null, run, pull);
        }
      }
      const fresh = grow(of(under), under, aspect, budget, pull);
      if (over) grow(of(over), over, aspect, budget, pull);

      const hw = Math.min(960, w);
      const hh = Math.max(8, Math.round(hw / aspect));
      if (track.height?.w !== hw || track.height.h !== hh) {
        free(track.height);
        track.height = target(hw, hh, gl.RGBA16F, gl.LINEAR);
      }
      if (track.out?.w !== w || track.out.h !== h) {
        free(track.out, track.last);
        track.last = null;
        track.melt = 0;
        track.out = target(w, h, gl.RGBA16F, gl.LINEAR);
      } else if (running && fresh) {
        free(track.last);
        track.last = track.out;
        track.melt = 1;
        track.out = target(w, h, gl.RGBA16F, gl.LINEAR);
      }

      let u = pass('height', track.height);
      gl.uniform1f(u.u_aspect, aspect);
      gl.uniform1i(u.u_under, bindTex(0, of(under).state[0].tex));
      gl.uniform1i(u.u_over, bindTex(1, of(over ?? under).state[0].tex));
      gl.uniform1f(u.u_cover, cover);
      gl.uniform1f(u.u_zoom, p.density / LIVING_DEFAULT_DENSITY);
      gl.uniform1f(u.u_t, t);
      gl.uniform1i(u.u_seed, smallSeed(p.seed));
      drawFullscreen(progs.height.p);

      u = pass('show', track.out);
      gl.uniform1f(u.u_aspect, aspect);
      gl.uniform1i(u.u_height, bindTex(0, track.height.tex));
      const c = livingColors(palette);
      for (const k of ['low', 'lowB', 'midA', 'midB', 'high']) gl.uniform3fv(u[`u_${k}`], c[k]);
      gl.uniform3fv(u.u_light, livingLight(sun, sceneW, sceneH));
      gl.uniform1f(u.u_relief, 0.75 + p.hero);
      gl.uniform1f(u.u_thick, 0.22 * (p.mix - LIVING_DEFAULT_MIX));
      gl.uniform1f(u.u_step, (LIVING_DEFAULT_DENSITY / p.density) * (aspect / LIVING_W));
      gl.uniform1f(u.u_t, t);
      gl.uniform1i(u.u_region, livingRegionSeed(p.seed));
      drawFullscreen(progs.show.p);

      if (track.last) {
        mixInto(track.last.tex, track.out, track.melt * track.melt * (3 - 2 * track.melt));
        track.melt -= 1 / MELT_FRAMES;
        if (track.melt <= 0) {
          free(track.last);
          track.last = null;
        }
      }
      return track.out.tex;
    },
    free(id) {
      drop(tracks, id);
      drop(stills, id);
    },
    /** Once a render: let go of tracks that are gone, and of a still's tissues a while after the last still. */
    keepOnly(ids, { still = false } = {}) {
      if (!still) for (const id of [...tracks.keys()]) if (!ids.has(id)) drop(tracks, id);
      for (const id of [...stills.keys()]) if (!ids.has(id)) drop(stills, id);
      for (const [id, track] of [...stills]) if (++track.idle > STILL_KEEP) drop(stills, id);
    },
    dispose() {
      for (const id of [...tracks.keys(), ...stills.keys()]) this.free(id);
      if (progs) for (const { p } of Object.values(progs)) gl.deleteProgram(p);
      progs = null;
    },
  };
}
