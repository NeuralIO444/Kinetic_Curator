/**
 * SCANOGRAPHY — literal slit-scan frame memory (#2252).
 * Browser-safe (pure ESM, no Node imports; only imports inside src/gl/).
 *
 * What it is, in the issue's own words: Palmer's scanner, honestly
 * reproduced. A ring buffer of recent frames; different parts of the
 * image read from different moments, so motion stretches and waves by
 * the capture mechanism itself. The cause is the stage's own motion
 * (Matt, 2026-11-16): "Fast things smear more; still things stay
 * sharp" — by construction here: a still pixel reads the same value
 * from every moment the ring holds, so no setting of the knobs can
 * smear it; a moving pixel reads a different position of itself in
 * each band, so it stretches along its own path.
 *
 * Matt's rulings (2026-11-22, all four, recorded on #2252):
 *   1. The Look's recipe holds the three knobs — smear amount,
 *      feedback length, displacement strength are per-Look recipe
 *      values (layout params scanoSmear / scanoLength / scanoDisplace,
 *      carried only by Looks that arm the effect; see layout-modes.js
 *      for why they hold no defaults). Not DAVIS's, not free-standing
 *      performer controls — there is deliberately no panel slider.
 *   2. The Look arms it: the effect is live when a Look carrying the
 *      knobs is up, and only then.
 *   3. Literal slit-scan: a ring buffer, not the feedback approximation
 *      the 2026-11-16 mockup proved. The heavier memory is accepted.
 *   4. Scanography owns frame memory while it is up; ACCUM stands
 *      down. The live loop enforces this (liveLoop.mjs): with the
 *      knobs armed, the ACCUM branch never steps.
 *
 * This is NOT the #1804 accum scan. That one is per-column tap
 * selection inside ACCUM's echo mix, driven by a performer dial, over
 * a 4-tap echo ring that ACCUM owns. This is a standalone whole-stage
 * pass with its own ring, armed by a Look. The two share only the
 * LUT discipline (a quantised delay ramp + a band-edge feather, one
 * derivation read by both the GPU upload and the JS mirror — the
 * #1804 share-or-refuse pattern) and the resample shader.
 *
 * The mechanism, per frame:
 *   0. The freshly rendered stage frame is resampled (RESAMPLE_FS,
 *      accum.mjs — one resample derivation for the instrument) into
 *      the ring's next slot. Ring frames run at half logical size in
 *      one RGBA8 atlas texture (a grid of cells): the stage's light is
 *      palette LDR, and 8 bits per channel is what the #308 glow
 *      precedent spends on remembered light. The composite output is
 *      a full logical-size RGBA16F target, presented through the same
 *      presentUpscaled path the ACCUM pair uses.
 *   1. Composite: each row of the output reads the ring frame whose
 *      age the delay ramp assigns to that row. The ramp runs over the
 *      frame's height in texture space (v = 1 is the stage's top —
 *      the present path samples un-flipped, renderer.mjs): the top
 *      edge reads the present moment (delay 0) and the delay grows
 *      toward the bottom edge — the mockup's ramp, "lower bands of
 *      the frame older/more-shifted than upper bands". The far edge
 *      reads `smear · length` frames back.
 *   2. Displacement bends the ramp: delay(t) = maxDelay · t^(1+2·d),
 *      t the normalised distance from the now edge. At d = 0 the ramp
 *      is the linear scan; as d grows the recent moments spread over
 *      more of the frame and the old moments compress into the lowest
 *      bands, so a moving shape's tail stretches where the scan races.
 *      (Interpretation, flagged on the issue: the knob's name predates
 *      the ring-buffer ruling; the bend is the reading that keeps the
 *      still-stays-sharp law — a spatial sample shift would shear
 *      still content, which the 2026-11-16 refinement forbids.)
 *   3. Band edges feather (SCANO_FEATHER): each band's last stretch
 *      eases into the next frame's moment, so the delay is a smooth
 *      field, not a staircase of seams (the #1804 lesson).
 *
 * Early frames: the delay clamps to the oldest frame the ring actually
 * holds — the honest answer while the memory fills (the #1804 clamp).
 *
 * Loop-owned, not contract-owned — the ACCUM precedent (sceneContract
 * carries accum: null for the same reason): stills and exports render
 * the plain frame, because a still has no frame history to read.
 */
import { FULL_VS } from './shaders.mjs';
import { buildProgramChecked, auditProgramChecked } from './debug/diagnostics.mjs';
import { registerCostTier } from './costTiers.mjs';
import { drainGlErrors, RESAMPLE_FS } from './accum.mjs';

export const SCANO_VERSION = 1;

/** Ring depth bounds (frames). The Look's scanoLength clamps into these. */
export const SCANO_MIN_LENGTH = 2;
export const SCANO_MAX_LENGTH = 24;

/** The delay LUT's height: one texel per 1/256 of the frame's height. */
export const SCANO_LUT_ROWS = 256;

/**
 * Band-edge feather, as a fraction of a band (the #1804 constant's
 * shape): the last SCANO_FEATHER of each band eases into the next
 * frame's moment.
 */
export const SCANO_FEATHER = 0.5;

const clamp01 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

/** Smear amount for the recipe boundary: 0..1, garbage → 0 (unarmed). */
export function sanitizeScanoSmear(v) {
  return clamp01(v);
}

/** Displacement strength: 0..1, garbage → 0 (the linear scan). */
export function sanitizeScanoDisplace(v) {
  return clamp01(v);
}

/**
 * Feedback length: the ring depth in frames. An integer in
 * [SCANO_MIN_LENGTH, SCANO_MAX_LENGTH] survives (out-of-range clamps);
 * absent or garbage → 0, which reads as "no ring" — unarmed.
 */
export function sanitizeScanoLength(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const i = Math.floor(n);
  if (i < 1) return 0;
  return Math.min(SCANO_MAX_LENGTH, Math.max(SCANO_MIN_LENGTH, i));
}

/**
 * The recipe boundary (the accumRecipeParams seat): read the three
 * knobs off a layer's layout params, clamped, with the arm decided.
 * Armed exactly when the Look's recipe carries a positive smear and a
 * real ring — anything less is the instrument exactly as it was.
 *
 * @param {object|null} layoutParams — the content layer's layout params
 * @returns {{ armed: boolean, smear: number, length: number, displace: number }}
 */
export function scanoKnobsFromLayout(layoutParams) {
  const lp = layoutParams && typeof layoutParams === 'object' ? layoutParams : {};
  const smear = sanitizeScanoSmear(lp.scanoSmear ?? 0);
  const length = sanitizeScanoLength(lp.scanoLength ?? 0);
  const displace = sanitizeScanoDisplace(lp.scanoDisplace ?? 0);
  return { armed: smear > 0 && length >= SCANO_MIN_LENGTH, smear, length, displace };
}

/** Sanitise a knobs object (from scanoKnobsFromLayout or by hand). */
export function scanoKnobs(knobs = {}) {
  const smear = sanitizeScanoSmear(knobs.smear ?? 0);
  const length = sanitizeScanoLength(knobs.length ?? 0);
  const displace = sanitizeScanoDisplace(knobs.displace ?? 0);
  return { armed: smear > 0 && length >= SCANO_MIN_LENGTH, smear, length, displace };
}

/**
 * The delay ramp's shape: normalised scan distance t (0 at the now
 * edge, 1 at the far edge) → normalised delay. Linear at displace 0;
 * the exponent grows with displacement, compressing the old moments
 * toward the far edge.
 */
export function scanoRampShape(t, displace = 0) {
  const s = Math.min(1, Math.max(0, Number(t) || 0));
  return Math.pow(s, 1 + 2 * clamp01(displace));
}

/**
 * The slit-scan delay ramp: for each LUT texel, the quantised delay
 * (in frames) its rows read. Texel i serves v = (i + 0.5) /
 * SCANO_LUT_ROWS in texture space, where v = 1 is the stage's top.
 * The scan distance runs from the top edge: t = 1 - v, so the top
 * rows read delay 0 (the present moment) and the bottom rows read up
 * to floor(smear · length), clamped to the ring depth itself.
 *
 * One derivation, shared: the GPU uploads exactly this array and the
 * JS mirror reads it with scanoDelayAt — the two cannot disagree
 * (the #1804 discipline).
 */
export function scanoDelayRamp({ length = 0, smear = 0, displace = 0 } = {}) {
  const len = sanitizeScanoLength(length);
  const maxDelay = Math.floor(clamp01(smear) * len);
  const lut = new Uint8Array(SCANO_LUT_ROWS);
  for (let i = 0; i < SCANO_LUT_ROWS; i++) {
    const v = (i + 0.5) / SCANO_LUT_ROWS;
    lut[i] = Math.min(len, Math.floor(scanoRampShape(1 - v, displace) * (maxDelay + 1)));
  }
  return lut;
}

/**
 * The band-edge feather ramp, same texel layout as scanoDelayRamp:
 * byte 0..255, the fraction easing into the NEXT frame's moment
 * (delay + 1). Zero everywhere except the last SCANO_FEATHER of each
 * band, where it smoothsteps to 1 — at the exact band edge the next
 * band's own delay takes over, so the field stays continuous.
 */
export function scanoBlendRamp({ length = 0, smear = 0, displace = 0 } = {}) {
  const len = sanitizeScanoLength(length);
  const maxDelay = Math.floor(clamp01(smear) * len);
  const lut = new Uint8Array(SCANO_LUT_ROWS);
  if (maxDelay < 1) return lut;
  for (let i = 0; i < SCANO_LUT_ROWS; i++) {
    const v = (i + 0.5) / SCANO_LUT_ROWS;
    const f = scanoRampShape(1 - v, displace) * (maxDelay + 1);
    const frac = f - Math.floor(f);
    const t = Math.min(1, Math.max(0, (frac - (1 - SCANO_FEATHER)) / SCANO_FEATHER));
    lut[i] = Math.round(255 * (t * t * (3 - 2 * t)));
  }
  return lut;
}

/**
 * Read the delay LUT the way the GPU samples it: output row y
 * (0 = the texture's v=0 edge, bottom-first, the mirror's frame
 * layout) of a height-h frame takes texel
 * floor((y + 0.5) / h · SCANO_LUT_ROWS).
 */
export function scanoDelayAt(lut, y, h) {
  const i = Math.min(SCANO_LUT_ROWS - 1, Math.max(0, Math.floor(((y + 0.5) / Math.max(1, h)) * SCANO_LUT_ROWS)));
  return lut[i];
}

// --- JS mirror (float64) of the composite, for cross-checks ---------------

/**
 * The mirror's ring: a plain array of past frames (Float arrays,
 * premultiplied, bottom-first — the accum mirror's layout), newest
 * last, capped at the ring depth. push() is the mirror of the GPU
 * copy pass; composite reads it.
 */
export function createScanoRing(length) {
  const len = sanitizeScanoLength(length);
  return {
    length: len,
    frames: [],
    push(frame) {
      if (len < SCANO_MIN_LENGTH) return;
      this.frames.push(frame);
      while (this.frames.length > len) this.frames.shift();
    },
  };
}

/**
 * Float64 mirror of one composite. `ring` is a createScanoRing state
 * whose newest frame is the present moment (delay 0). Returns a new
 * Float64Array: every row reads the frame from that row's delay steps
 * ago, feathered into the next moment at band edges, the delay
 * clamped to the oldest frame held. A still scene composites to
 * itself exactly — the still-stays-sharp law, in arithmetic.
 */
export function mirrorScanoComposite({ ring, w, h, knobs }) {
  const k = scanoKnobs(knobs);
  const frames = ring && Array.isArray(ring.frames) ? ring.frames : [];
  if (!frames.length) throw new Error('[scanography] mirrorScanoComposite: the ring holds no frames');
  const newest = frames[frames.length - 1];
  const out = new Float64Array(newest.length);
  const held = frames.length;
  const pick = (d) => frames[held - 1 - Math.min(d, held - 1)];
  const delayLut = scanoDelayRamp(k);
  const blendLut = scanoBlendRamp(k);
  for (let y = 0; y < h; y++) {
    const d = Math.min(scanoDelayAt(delayLut, y, h), k.length);
    const t = scanoDelayAt(blendLut, y, h) / 255;
    const a = pick(d);
    const b = t > 0 ? pick(d + 1) : null;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        const va = a[o + c];
        out[o + c] = b ? va + (b[o + c] - va) * t : va;
      }
    }
  }
  return out;
}

// --- GPU programs -----------------------------------------------------------

export const SCANO_COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_ring;      // the frame atlas (RGBA8, LINEAR)
uniform sampler2D u_delay;     // 1xSCANO_LUT_ROWS: R = delay frames, G = feather blend
uniform float u_head;          // atlas slot of the newest frame
uniform float u_filled;        // frames the ring actually holds
uniform float u_length;        // ring depth (slots)
uniform vec2 u_grid;           // atlas grid (cols, rows)
uniform vec2 u_cellUv;         // one cell's size in atlas UV
uniform vec2 u_cellTexel;      // one ring texel in cell-local UV (edge inset)
in vec2 v_cuv;
out vec4 o;
vec4 pick(float age) {
  float a = min(age, u_filled - 1.0);
  float slot = mod(u_head - a, u_length);
  vec2 cell = vec2(mod(slot, u_grid.x), floor(slot / u_grid.x));
  // Inset half a ring texel: LINEAR must never bleed a neighbour cell.
  vec2 local = clamp(v_cuv, 0.5 * u_cellTexel, 1.0 - 0.5 * u_cellTexel);
  return texture(u_ring, (cell + local) * u_cellUv);
}
void main() {
  vec4 lut = texture(u_delay, vec2(0.5, v_cuv.y));
  // Round, never trust the raw product: byte/255*255 can land a hair
  // ABOVE the integer in float32, and pick()'s mod/floor cell math
  // would then select the neighbouring slot's cell. The delay is an
  // integer frame count by construction — say so in arithmetic.
  float d = floor(lut.r * 255.0 + 0.5);
  vec4 c = pick(d);
  if (lut.g > 0.0) c = mix(c, pick(d + 1.0), lut.g);
  o = c;
}`;

/**
 * Every scanography GPU program in one table — the source of truth
 * for what createScanography builds and what the debug harness
 * audits (the ACCUM_PROGRAMS pattern). The copy pass is accum's
 * RESAMPLE_FS verbatim: one resample derivation for the instrument.
 * Costs are tier 1 — the governor's perfTier1 shed covers the chain
 * exactly as it covers ACCUM (liveLoop gates on the same flag).
 * One 1080p RGBA16F frame = 1920·1080·8 bytes (the costTiers unit).
 */
const FRAME_16F = 1920 * 1080 * 8;
export const SCANO_PROGRAMS = {
  copy: {
    fs: RESAMPLE_FS,
    file: 'accum.mjs:RESAMPLE_FS',
    uniforms: ['u_src', 'u_srcSize'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F / 4,
      timeMs: 0.3,
      notes: 'frame resample into the ring slot (half logical size); shed with scanography',
    },
  },
  composite: {
    fs: SCANO_COMPOSITE_FS,
    file: 'scanography.mjs:SCANO_COMPOSITE_FS',
    uniforms: ['u_ring', 'u_delay', 'u_head', 'u_filled', 'u_length', 'u_grid', 'u_cellUv', 'u_cellTexel'],
    cost: {
      tier: 1,
      memoryBytes: FRAME_16F,
      timeMs: 0.5,
      notes: 'slit-scan composite: each row reads its assigned moment from the ring atlas; shed with scanography',
    },
  },
};

for (const [name, def] of Object.entries(SCANO_PROGRAMS)) {
  registerCostTier(`scano/${name}`, def.cost);
}

// --- targets ------------------------------------------------------------------

function makeTarget(gl, w, h, internalFormat, type, filter) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[scanography] framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { tex, fb, w, h };
}

function deleteTarget(gl, t) {
  if (!t) return;
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fb);
}

/**
 * Create the scanography chain for one GL context.
 *
 * @param {WebGL2RenderingContext} gl
 * @param {object} bridge — the renderer's bridge (only `.lost` is read,
 *   the accum convention: a lost context pauses the chain loudly)
 * @param {object} args — { width, height } of the incoming frames
 *   (backing-store px), resDiv the divisor down to logical size
 *   (the #309 convention: the composite runs at logical size, the
 *   ring at half of that).
 */
export function createScanography(gl, bridge, { width, height, resDiv = 1 }) {
  if (bridge && bridge.lost) throw new Error('[scanography] context lost — recreate after restore');
  const RD = Math.max(1, resDiv);
  let W = Math.max(4, Math.round(width / RD));
  let H = Math.max(4, Math.round(height / RD));
  let RW = Math.max(4, Math.round(W / 2));
  let RH = Math.max(4, Math.round(H / 2));

  const progs = {};
  const locs = {};
  for (const [name, def] of Object.entries(SCANO_PROGRAMS)) {
    progs[name] = buildProgramChecked(gl, FULL_VS, def.fs, {
      name: `scano-${name}`,
      vsFile: 'scanography.mjs:FULL_VS',
      fsFile: def.file,
    });
    auditProgramChecked(gl, progs[name], def.uniforms, { name: `scano-${name}`, file: def.file });
    const L = {};
    for (const u of def.uniforms) L[u] = gl.getUniformLocation(progs[name], u);
    locs[name] = L;
  }

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  const bindTex = (unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  };

  function pass(name, writeFb, vw, vh, setup) {
    if (bridge && bridge.lost) throw new Error('[scanography] context lost — chain paused');
    gl.bindFramebuffer(gl.FRAMEBUFFER, writeFb);
    gl.viewport(0, 0, vw, vh);
    gl.disable(gl.BLEND);
    gl.useProgram(progs[name]);
    setup(locs[name], bindTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // The composite output: full logical size, RGBA16F like the ACCUM
  // pair, so presentUpscaled and the finish chains treat it identically.
  let out = makeTarget(gl, W, H, gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST);

  // The ring atlas: RGBA8 (palette LDR light), LINEAR (the composite
  // reads between texels; the cell inset keeps cells from bleeding).
  // Allocated for the CURRENT ring depth and rebuilt when the depth
  // changes — a Look change restarts the memory, as a resize restarts
  // ACCUM's trails.
  let atlas = null; // { target, cols, rows, length }
  let head = -1; // slot of the newest frame
  let filled = 0; // frames actually held
  const ensureAtlas = (length) => {
    if (atlas && atlas.length === length) return;
    if (atlas) deleteTarget(gl, atlas.target);
    const cols = Math.max(1, Math.ceil(Math.sqrt(length * (RW / RH))));
    const rows = Math.max(1, Math.ceil(length / cols));
    atlas = {
      target: makeTarget(gl, cols * RW, rows * RH, gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR),
      cols,
      rows,
      length,
    };
    head = -1;
    filled = 0;
  };

  // The delay LUT: 1×SCANO_LUT_ROWS RGBA8, NEAREST (the delay is an
  // integer frame count; filtering it would invent moments). R carries
  // scanoDelayRamp, G scanoBlendRamp — the same derivations the JS
  // mirror reads. Rebuilt only when the knob triple changes.
  const delayTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, delayTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.bindTexture(gl.TEXTURE_2D, null);
  let delayKey = null;
  const ensureDelayLUT = (k) => {
    const key = `${k.length}|${k.smear}|${k.displace}`;
    if (delayKey === key) return;
    const delay = scanoDelayRamp(k);
    const blend = scanoBlendRamp(k);
    const rgba = new Uint8Array(SCANO_LUT_ROWS * 4);
    for (let i = 0; i < SCANO_LUT_ROWS; i++) {
      rgba[i * 4] = delay[i];
      rgba[i * 4 + 1] = blend[i];
      rgba[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, delayTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, SCANO_LUT_ROWS, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
    delayKey = key;
  };

  const api = {
    /** Reset the memory: the ring holds nothing, the output clears. */
    begin() {
      head = -1;
      filled = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
      gl.viewport(0, 0, out.w, out.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },

    /**
     * Push one rendered frame into the ring and composite the
     * slit-scan. Returns the output target (also texture()).
     * @param {WebGLTexture} frameTex — the rendered stage frame
     * @param {object} knobs — scanoKnobsFromLayout / scanoKnobs output
     * @param {object} [frameSize] — { width, height } of frameTex
     */
    step(frameTex, knobs, frameSize) {
      const k = scanoKnobs(knobs);
      if (!k.armed) throw new Error('[scanography] step() with unarmed knobs — the loop gates this');
      drainGlErrors(gl);
      ensureAtlas(k.length);
      ensureDelayLUT(k);
      head = (head + 1) % k.length;
      filled = Math.min(filled + 1, k.length);
      // Copy the frame into slot `head`: the viewport is the cell's
      // rect, so the fullscreen triangle covers exactly the cell and
      // v_cuv spans it — RESAMPLE_FS brings the frame down to cell size.
      const col = head % atlas.cols;
      const row = Math.floor(head / atlas.cols);
      gl.bindFramebuffer(gl.FRAMEBUFFER, atlas.target.fb);
      gl.viewport(col * RW, row * RH, RW, RH);
      gl.disable(gl.BLEND);
      gl.useProgram(progs.copy);
      gl.uniform1i(locs.copy.u_src, bindTex(0, frameTex));
      gl.uniform2f(locs.copy.u_srcSize, frameSize?.width || W * RD, frameSize?.height || H * RD);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(0);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      // Composite: every row reads its assigned moment.
      pass('composite', out.fb, W, H, (u, bind) => {
        gl.uniform1i(u.u_ring, bind(0, atlas.target.tex));
        gl.uniform1i(u.u_delay, bind(1, delayTex));
        gl.uniform1f(u.u_head, head);
        gl.uniform1f(u.u_filled, filled);
        gl.uniform1f(u.u_length, k.length);
        gl.uniform2f(u.u_grid, atlas.cols, atlas.rows);
        gl.uniform2f(u.u_cellUv, 1 / atlas.cols, 1 / atlas.rows);
        gl.uniform2f(u.u_cellTexel, 1 / RW, 1 / RH);
      });
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`[scanography] GL error after step: 0x${err.toString(16)}`);
      return out;
    },

    /** The current composite target (for the frozen hold + present). */
    texture() {
      return out;
    },

    /** Frames the ring currently holds (0 until the first step). */
    filled() {
      return filled;
    },

    resize(width, height) {
      const nw = Math.max(4, Math.round(width / RD));
      const nh = Math.max(4, Math.round(height / RD));
      if (nw === W && nh === H) return;
      W = nw;
      H = nh;
      RW = Math.max(4, Math.round(W / 2));
      RH = Math.max(4, Math.round(H / 2));
      deleteTarget(gl, out);
      out = makeTarget(gl, W, H, gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST);
      if (atlas) {
        deleteTarget(gl, atlas.target);
        atlas = null;
      }
      head = -1;
      filled = 0;
    },

    dispose() {
      deleteTarget(gl, out);
      if (atlas) deleteTarget(gl, atlas.target);
      atlas = null;
      gl.deleteTexture(delayTex);
      gl.deleteBuffer(vbo);
      for (const name of Object.keys(progs)) gl.deleteProgram(progs[name]);
    },
  };
  return api;
}
