// bevelField.mjs — #2797: a real height for every mark, from its distance to its own edge.
//
// The bevel of #594 reads its slope from four alpha taps: one fixed soft edge, two texels wide, with a dead zone against
// 8-bit banding. This bakes the distance itself, once per atlas and only when a light asks for it: how far each texel
// lies inside its mark, in atlas texels, 0 at the edge and BEVEL_REACH from there on in. The quad shader turns distance
// into height through a profile (ROUND, CHAMFER, OGEE), so the edge has a width, holds at any scale, and a flat face is
// exactly flat.
//
// The bake (jump flooding, on the GPU, in tiles so a large atlas needs no large scratch):
//   1. SEED     a texel is an edge when it is empty, or less than half as opaque as its most opaque neighbour. So a mark's
//               silhouette is an edge, and so is a solid line drawn over a pale fill.
//   2. JUMP     six passes (16, 8, 4, 2, 1, 1): every texel keeps the offset to its nearest edge texel. Offsets are whole
//               texels, so 8-bit scratch holds them exactly.
//   3. RESOLVE  half size, R16F: the distance, less the part of the edge texel the mark itself covers (its antialiasing).
// The mip chain is the GPU's. Everything is a pure function of the atlas, so a take and a still read the same field.

/** How far in from the edge the field reads, in atlas texels (a mark's 100-unit box is 200): the widest bevel. */
export const BEVEL_REACH = 24;
export const BEVEL_JUMPS = Object.freeze([16, 8, 4, 2, 1, 1]);
/** A tile's own texels, and the margin around it the jumps may read. */
export const BEVEL_TILE = 1024;
export const BEVEL_MARGIN = 32;

const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
/** ROUND never stands quite upright at the rim, or the last texel would go black. */
const ROUND_FLOOR = 0.3;

/** The slope of an edge (LIGHT_EDGES, data/light.js) at x = distance / width: 0 = the rim, 1 = the flat face. The CPU twin of the shader's. */
export function bevelSlope(edge, x) {
  const u = clamp01(x);
  if (edge === 'round') return (1 - u) / Math.sqrt(Math.max(1 - (1 - u) ** 2, ROUND_FLOOR ** 2));
  if (edge === 'chamfer') return clamp01((1 - u) * 5);
  if (edge === 'ogee') return 6 * u * (1 - u);
  return 0;
}

/** What QUAD_FS adds: the slope of the bevel at a texel, pointing the way the face leans. */
export const BEVEL_GLSL = `
uniform sampler2D u_bevelField; // #2797: distance in from the mark's edge, atlas texels, half size
uniform vec4 u_bevelMix;        // shares of LIGHT_EDGES: soft (the alpha taps), round, chamfer, ogee
vec2 bevelLean(vec2 uv, vec2 lo, vec2 hi, vec2 tx, float width) {
  // One mip up and three texels out: the edge's own staircase is a texel or so, and must not read as facets.
  vec2 st = 3.0 * tx;
  float l = texture(u_bevelField, clamp(uv - vec2(st.x, 0.0), lo, hi), 1.0).r;
  float r = texture(u_bevelField, clamp(uv + vec2(st.x, 0.0), lo, hi), 1.0).r;
  float u = texture(u_bevelField, clamp(uv - vec2(0.0, st.y), lo, hi), 1.0).r;
  float d = texture(u_bevelField, clamp(uv + vec2(0.0, st.y), lo, hi), 1.0).r;
  float x = clamp((l + r + u + d) * 0.25 / max(width, 1e-3), 0.0, 1.0);
  float in1 = 1.0 - x;
  float slope = u_bevelMix.y * in1 / sqrt(max(1.0 - in1 * in1, ${(ROUND_FLOOR ** 2).toFixed(4)}))
              + u_bevelMix.z * clamp(in1 * 5.0, 0.0, 1.0)
              + u_bevelMix.w * 6.0 * x * in1;
  return vec2(l - r, u - d) / 6.0 * slope;
}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_src;
uniform ivec2 u_origin;      // the atlas texel under this pass's pixel (0, 0)
out vec4 o;
`;

// Scratch texel: rg = offset to the edge texel + 128, b = how much of that texel the mark covers, a = 1 when one is known.
export const BEVEL_SEED_FS = `${HEAD}
void main() {
  ivec2 size = textureSize(u_src, 0);
  ivec2 p = ivec2(gl_FragCoord.xy) + u_origin;
  o = vec4(128.0 / 255.0, 128.0 / 255.0, 0.0, 1.0);
  if (p.x < 0 || p.y < 0 || p.x >= size.x || p.y >= size.y) return; // off the atlas is empty
  float a = texelFetch(u_src, p, 0).a;
  float top = a;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    top = max(top, texelFetch(u_src, clamp(p + ivec2(x, y), ivec2(0), size - 1), 0).a);
  if (a >= 0.02 && a >= 0.5 * top) { o = vec4(0.0); return; }
  o.b = top > 0.02 ? a / top : 0.0;
}`;

export const BEVEL_JUMP_FS = `${HEAD}
uniform int u_jump;
uniform ivec2 u_size;        // the part of the scratch this tile uses
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = vec4(0.0);
  float best = 1e9;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 hop = ivec2(x, y) * u_jump;
    ivec2 q = p + hop;
    if (q.x < 0 || q.y < 0 || q.x >= u_size.x || q.y >= u_size.y) continue;
    vec4 s = texelFetch(u_src, q, 0);
    if (s.a < 0.5) continue;
    vec2 off = floor(s.rg * 255.0 + 0.5) - 128.0 + vec2(hop);
    float d = length(off) + s.b;
    if (d < best && max(abs(off.x), abs(off.y)) <= 127.0) {
      best = d;
      o = vec4((off + 128.0) / 255.0, s.b, 1.0);
    }
  }
}`;

export const BEVEL_RESOLVE_FS = `${HEAD}
void main() {
  ivec2 size = textureSize(u_src, 0);
  ivec2 p = ivec2(gl_FragCoord.xy) * 2 + u_origin;
  float sum = 0.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec4 s = texelFetch(u_src, min(p + ivec2(x, y), size - 1), 0);
    float d = s.a < 0.5 ? ${BEVEL_REACH.toFixed(1)} : length(floor(s.rg * 255.0 + 0.5) - 128.0) - 0.5 + s.b;
    sum += clamp(d, 0.0, ${BEVEL_REACH.toFixed(1)});
  }
  o = vec4(sum * 0.25, 0.0, 0.0, 1.0);
}`;

export const BEVEL_FIELD_PROGRAMS = [
  { key: 'seed', fs: BEVEL_SEED_FS, uniforms: ['u_src', 'u_origin'] },
  { key: 'jump', fs: BEVEL_JUMP_FS, uniforms: ['u_src', 'u_jump', 'u_size'] },
  { key: 'resolve', fs: BEVEL_RESOLVE_FS, uniforms: ['u_src', 'u_origin'] },
].map((d) => ({ ...d, name: `bevel-field/${d.key}`, fsFile: `bevelField.mjs:BEVEL_${d.key.toUpperCase()}_FS` }));

/** The bake's cost: load-time only. Memory is the field at half size with its mips, for a 2160 px atlas. */
export const BEVEL_FIELD_COST = {
  tier: 0, // the sun's own: four taps, and a bake that runs once per atlas
  memoryBytes: Math.round(1080 * 1080 * 2 * (4 / 3)),
  timeMs: 0.1,
  notes: '#2797: distance field per atlas, baked once when a light first asks for it; four taps per lit fragment',
};

/**
 * The CPU twin of the bake, full size, for the selfcheck: alpha (0..1) in, distance out.
 * `at(x, y)` outside the picture is empty, as it is off the atlas.
 */
export function bevelDistance(alpha, w, h) {
  const at = (x, y) => alpha[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  let seeds = new Array(w * h).fill(null);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = at(x, y);
      let top = a;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) top = Math.max(top, at(x + i, y + j));
      if (a < 0.02 || a < 0.5 * top) seeds[y * w + x] = [0, 0, top > 0.02 ? a / top : 0];
    }
  }
  for (const jump of BEVEL_JUMPS) {
    seeds = seeds.map((_, n) => {
      const x = n % w;
      const y = (n - x) / w;
      let best = Infinity;
      let keep = null;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [qx, qy] = [x + i * jump, y + j * jump];
          const s = qx < 0 || qy < 0 || qx >= w || qy >= h ? null : seeds[qy * w + qx];
          if (!s) continue;
          const off = [s[0] + i * jump, s[1] + j * jump, s[2]];
          const d = Math.hypot(off[0], off[1]) + s[2];
          if (d < best) [best, keep] = [d, off];
        }
      }
      return keep;
    });
  }
  return Float32Array.from(seeds, (s) =>
    s ? Math.min(BEVEL_REACH, Math.max(0, Math.hypot(s[0], s[1]) - 0.5 + s[2])) : BEVEL_REACH,
  );
}

/**
 * The GPU half. `buildProgram(def)` compiles and audits one BEVEL_FIELD_PROGRAMS entry; `drawFullscreen`, `bindTex`
 * and `sizeOf(texture)` are the renderer's. Nothing is compiled or allocated until the first bake.
 */
export function createBevelField(gl, { buildProgram, drawFullscreen, bindTex, sizeOf }) {
  const fields = new WeakMap(); // atlas texture -> its field
  let progs = null;

  function start() {
    if (progs) return;
    progs = {};
    for (const def of BEVEL_FIELD_PROGRAMS) {
      const p = buildProgram(def);
      progs[def.key] = { p, u: Object.fromEntries(def.uniforms.map((n) => [n, gl.getUniformLocation(p, n)])) };
    }
  }
  function framebuffer(tex) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('[gl] bevel-field framebuffer incomplete');
    }
    return fb;
  }
  function texture(format, levels, w, h, min) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function bake(atlasTex, w, h) {
    start();
    // A small atlas gets a small scratch, and a last tile runs only over what it holds.
    const [sw, sh] = [w, h].map((n) => Math.min(BEVEL_TILE, n + (n & 1)) + 2 * BEVEL_MARGIN);
    const scratch = [0, 1].map(() => {
      const tex = texture(gl.RGBA8, 1, sw, sh, gl.NEAREST);
      return { tex, fb: framebuffer(tex) };
    });
    const [fw, fh] = [w, h].map((n) => Math.max(1, Math.ceil(n / 2)));
    const field = texture(gl.R16F, 1 + Math.floor(Math.log2(Math.max(fw, fh))), fw, fh, gl.LINEAR_MIPMAP_LINEAR);
    const fieldFb = framebuffer(field);
    gl.disable(gl.BLEND);
    const pass = (key, fb, src) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.useProgram(progs[key].p);
      gl.uniform1i(progs[key].u.u_src, bindTex(0, src));
      return progs[key].u;
    };
    for (let ty = 0; ty < h; ty += BEVEL_TILE) {
      for (let tx = 0; tx < w; tx += BEVEL_TILE) {
        const [uw, uh] = [Math.min(sw, w - tx + 2 * BEVEL_MARGIN), Math.min(sh, h - ty + 2 * BEVEL_MARGIN)];
        gl.viewport(0, 0, uw, uh);
        gl.uniform2i(pass('seed', scratch[0].fb, atlasTex).u_origin, tx - BEVEL_MARGIN, ty - BEVEL_MARGIN);
        drawFullscreen(progs.seed.p);
        let read = 0;
        for (const jump of BEVEL_JUMPS) {
          const u = pass('jump', scratch[1 - read].fb, scratch[read].tex);
          gl.uniform1i(u.u_jump, jump);
          gl.uniform2i(u.u_size, uw, uh);
          drawFullscreen(progs.jump.p);
          read = 1 - read;
        }
        // The tile's own texels, at half size, where they belong in the field.
        const [x, y] = [tx / 2, ty / 2];
        gl.viewport(x, y, Math.min(BEVEL_TILE / 2, fw - x), Math.min(BEVEL_TILE / 2, fh - y));
        gl.uniform2i(pass('resolve', fieldFb, scratch[read].tex).u_origin, BEVEL_MARGIN - tx, BEVEL_MARGIN - ty);
        drawFullscreen(progs.resolve.p);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const s of scratch) {
      gl.deleteFramebuffer(s.fb);
      gl.deleteTexture(s.tex);
    }
    gl.deleteFramebuffer(fieldFb);
    bindTex(0, field);
    gl.generateMipmap(gl.TEXTURE_2D);
    return field;
  }

  return {
    /** The field of an atlas, baked the first time it is asked for. */
    of(atlasTex) {
      if (!fields.has(atlasTex)) fields.set(atlasTex, bake(atlasTex, ...sizeOf(atlasTex)));
      return fields.get(atlasTex);
    },
    /** With its atlas gone, so is the field. */
    free(atlasTex) {
      if (fields.has(atlasTex)) gl.deleteTexture(fields.get(atlasTex));
      fields.delete(atlasTex);
    },
    dispose() {
      if (progs) for (const { p } of Object.values(progs)) gl.deleteProgram(p);
      progs = null;
    },
  };
}
