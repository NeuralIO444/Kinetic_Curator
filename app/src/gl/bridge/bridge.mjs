/**
 * JS↔GL bridge contract — order:05 (#194). Browser-safe (no Node imports).
 *
 * The seam between the app and the GPU: how the store's FX layer stack
 * becomes textures and uniforms every frame. This module owns the per-frame
 * chain loop; it contains no effect logic, no blending, and no React.
 *
 * Contract (from #194):
 *
 * - Textures/FBOs are owned by the bridge, not by effects. Two ping-pong
 *   FBOs per FX layer, sized to the canvas (times DPR), plus an optional
 *   padded pair for effects declaring `pad`. Effects never allocate GL
 *   resources.
 * - Programs are compiled once at registration (via the #193 debug
 *   harness, so failures name the program and line); uniform locations
 *   are cached from the program's uniform descriptor.
 * - Uniform upload is dirty-checked: unchanged params don't re-upload.
 *   Per-frame uploads are the known perf trap — this rule exists so
 *   nobody has to discover it twice.
 * - `u_res` always reflects the write FBO's pixel size. DPR changes
 *   resize FBOs, never shaders.
 * - Context loss: `webglcontextlost` → the bridge drops all GL handles
 *   and pauses the chain; `webglcontextrestored` → it recompiles
 *   programs, rebuilds FBOs/textures, and resumes. No reload.
 * - The bridge reads a plain snapshot of FX state (kind/params per
 *   effect); React re-renders never block the frame loop. Compositing
 *   semantics belong to Phase 3 — the bridge hands back the texture.
 *
 * Padded passes (pad > 0): the bridge allocates the padded write FBO and
 * routes padded passes into it. UV remapping for the padded region and
 * the composite crop belong to Phase 2/3 (they need shader cooperation);
 * Phase-1 builtins declare pad: 0, so the static-frame path is unchanged.
 */

import { buildProgramChecked, auditProgramChecked } from '../debug/diagnostics.mjs';

export const BRIDGE_VERSION = 1;

/** RGBA16F target, matching the Phase-1 renderer's working precision. */
function makeTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[bridge] framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

/**
 * #2736 — a mip-capable glow scratch target (the sanctioned ACCUM bloom path, gl/accum.mjs: render the base,
 * let the hardware build the chain with generateMipmap, read a smaller level with textureLod — a smaller mip
 * IS the blur, so no blur pass exists, #308). RGBA16F like the chain, trilinear, clamped.
 */
function makeGlowTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('[bridge] glow framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

function deleteTarget(gl, t) {
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fb);
}

const sameValue = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    return a.every((v, i) => v === b[i]);
  }
  return false;
};

const EASE_VS = `#version 300 es
layout(location=0) in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;
const EASE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
out vec4 o_color;
uniform vec2 u_res;
void main() { o_color = texture(u_src, gl_FragCoord.xy / u_res); }`; // by share: a finish may read a smaller target than it writes
const EASE_DECLS = {
  uniforms: { u_src: { kind: 'sampler', unit: 0 }, u_res: { kind: 'vec2' } },
  file: 'gl/bridge/bridge.mjs:ease',
};
const copyValue = (v) => (Array.isArray(v) ? v.slice() : v);

export function createBridge(gl, canvas, { width = 2, height = 2, dpr = 1 } = {}) {
  let W = width,
    H = height,
    DPR = dpr;
  let lost = false;
  // #2794 FILM: 1 while the chain buffers hold linear light. The
  // renderer sets it from the scene contract each frame; template
  // effects that declare `film: true` and the builtin EFFECT_FS read
  // it as u_film. Default 0 = the pre-FILM encoded pipeline.
  let film = 0;

  // Program defs survive context loss (sources needed to recompile);
  // live handles are dropped and rebuilt.
  const programDefs = new Map(); // name -> { vs, fs, uniforms, file }
  const programs = new Map(); // name -> { program, locations: Map }
  const effects = new Map(); // kind -> { program, pad, passes }
  const layers = new Map(); // id -> { t0, t1, padT0, padT1|null, pad }
  // #748: one cache for the bridge, keyed `${program}\0${uname}`. Uniform
  // values live on the GL program, which every layer shares — a per-layer
  // cache let FX-1 skip uploads FX-4 had overwritten (grain drove RGB dx).
  const uniformCache = new Map();
  let vbo = null;

  const stats = {
    programsCompiled: 0,
    targetsAllocated: 0,
    uniformUploads: 0,
    uniformSkips: 0,
    contextLosses: 0,
    framesRun: 0,
  };

  const targetSize = () => ({
    w: Math.max(1, Math.round(W * DPR)),
    h: Math.max(1, Math.round(H * DPR)),
  });

  function allocTarget(w, h) {
    stats.targetsAllocated++;
    return makeTarget(gl, w, h);
  }

  function ensureVbo() {
    if (vbo || lost) return;
    vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    // Fullscreen triangle; FULL_VS maps a_pos via v_cuv = a_pos*0.5+0.5.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  function drawFullscreen() {
    ensureVbo();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  function compileProgram(name) {
    const def = programDefs.get(name);
    const program = buildProgramChecked(gl, def.vs, def.fs, {
      name,
      vsFile: def.file ? `${def.file}:vs` : undefined,
      fsFile: def.file ? `${def.file}:fs` : undefined,
    });
    // Uniform gate (#193 second pass): every uniform the shader declares
    // must be in the program's declared upload set — a shader that
    // declares a uniform nobody sets fails here, naming the program and
    // file, instead of rendering wrong downstream.
    auditProgramChecked(gl, program, Object.keys(def.uniforms || {}), {
      name,
      file: def.file,
    });
    stats.programsCompiled++;
    return { program, name, locations: new Map() };
  }

  /**
   * Register (and compile) a named program once. Uniform types are
   * declared up front so uploads dispatch to the right setter and
   * typos fail closed: { u_src: { kind: 'sampler', unit: 0 }, u_p: { kind: 'vec4' }, ... }
   * Kinds: 'sampler' | 'int' | 'float' | 'vec2' | 'vec4'.
   */
  function registerProgram(name, vs, fs, { uniforms = {}, file } = {}) {
    if (!programDefs.has(name)) {
      programDefs.set(name, { vs, fs, uniforms, file });
    }
    if (!programs.has(name) && !lost) {
      programs.set(name, compileProgram(name));
    }
    return programs.get(name) || null;
  }

  function locationOf(rec, uname) {
    if (!rec.locations.has(uname)) {
      rec.locations.set(uname, gl.getUniformLocation(rec.program, uname));
    }
    return rec.locations.get(uname); // null when optimized out — skipped
  }

  /**
   * Define an effect kind: which program it runs, its passes, and its
   * edge padding. Pass: { mode, params: (params, ctx) -> [4 numbers] }.
   * ctx carries the write target size ({ width, height }) for
   * resolution-dependent params (e.g. blur sigma).
   *
   * `passes` may instead be a FUNCTION (stepParams, {width, height}) ->
   * Pass[], for effects whose pass count depends on the step's params —
   * the builtin blur (#225) subdivides wide sigmas into multiple (H,V)
   * pairs past the shader's 64-tap loop limit. Evaluated once per step
   * against the first write target's size.
   *
   * Template effects (#195) use { uniforms } instead: a function
   * (step, { read, wTarget, time }) -> { uname: value } returning the
   * full uniform map for the pass (u_tex/u_res/u_time/u_<param>).
   */
  function defineEffect(kind, def) {
    if (!programDefs.has(def.program)) {
      throw new Error(`[bridge] defineEffect "${kind}": program "${def.program}" is not registered`);
    }
    if (!Array.isArray(def.passes) && typeof def.passes !== 'function') {
      throw new Error(`[bridge] defineEffect "${kind}": passes must be an array or a (params, ctx) -> passes function`);
    }
    effects.set(kind, { pad: 0, ...def });
  }

  /** Whether this bridge already has an effect kind wired (#263). */
  function hasEffect(kind) {
    return effects.has(kind);
  }

  /**
   * Per-layer ping-pong targets (bridge-owned). Callers fold layer content into these.
   *
   * opts.div — resolution divisor for the pair (default 1): the targets are
   * allocated at targetSize/div instead of targetSize. #309: the ACCUM feedback
   * pair runs at logical size, so it passes div = dprScale; every other caller
   * omits it and keeps the old full-backing behavior. The divisor is
   * remembered on the layer record and re-applied by resize(); a div change
   * reallocates the pair.
   */
  function layer(id, { div = 1 } = {}) {
    let L = layers.get(id);
    const { w, h } = targetSize();
    // The divisor is exact (fractional dprScale allowed): the pair lands
    // within a pixel of targetSize/div, and the callers that need exactness
    // (the #309 resample/upscale) read the real target size.
    const d = Math.max(1, div || 1);
    const lw = Math.max(1, Math.round(w / d));
    const lh = Math.max(1, Math.round(h / d));
    const maxPad = Math.max(0, ...[...effects.values()].map((e) => e.pad || 0));
    if (!L) {
      L = { t0: allocTarget(lw, lh), t1: allocTarget(lw, lh), padT0: null, padT1: null, pad: 0, div: d };
      layers.set(id, L);
    } else if (L.div !== d || L.t0.w !== lw || L.t0.h !== lh) {
      // Divisor change (or a size drift resize() hasn't seen) rebuilds the pair.
      deleteTarget(gl, L.t0);
      deleteTarget(gl, L.t1);
      L.t0 = allocTarget(lw, lh);
      L.t1 = allocTarget(lw, lh);
      L.div = d;
    }
    if (maxPad > 0 && L.pad !== maxPad) {
      if (L.padT0) {
        deleteTarget(gl, L.padT0);
        deleteTarget(gl, L.padT1);
      }
      L.padT0 = allocTarget(w + 2 * maxPad, h + 2 * maxPad);
      L.padT1 = allocTarget(w + 2 * maxPad, h + 2 * maxPad);
      L.pad = maxPad;
    }
    return L;
  }

  function setUniform(glType, loc, value) {
    switch (glType.kind) {
      case 'sampler':
        gl.activeTexture(gl.TEXTURE0 + glType.unit);
        gl.bindTexture(gl.TEXTURE_2D, value);
        gl.uniform1i(loc, glType.unit);
        return;
      case 'int':
        gl.uniform1i(loc, value);
        return;
      case 'float':
        gl.uniform1f(loc, value);
        return;
      case 'vec2':
        gl.uniform2f(loc, value[0], value[1]);
        return;
      case 'vec4':
        gl.uniform4f(loc, value[0], value[1], value[2], value[3]);
        return;
      default:
        throw new Error(`[bridge] unknown uniform kind "${glType.kind}"`);
    }
  }

  function uploadUniforms(rec, def, values, cache) {
    // Uniform values and LOCATIONS are per program: a program must not
    // inherit another program's "already uploaded" marks. (Concretely: u_res uploaded for
    // displace was then skipped for edge, leaving it at (0,0) so
    // 1.0/u_res produced Inf offsets and garbage output.) Key by program.
    const ns = rec.name + '\0';
    for (const [uname, value] of Object.entries(values)) {
      const glType = def.uniforms[uname];
      if (!glType) throw new Error(`[bridge] program "${rec.name}": uniform "${uname}" not declared`);
      const loc = locationOf(rec, uname);
      if (loc == null) {
        stats.uniformSkips++;
        continue;
      } // optimized out of the shader
      const key = ns + uname;
      const prev = cache.get(key);
      // #1069 — a sampler's TEXTURE BINDING is never skipped by value. A texture
      // unit's binding is global GL state that every other pass (present, composite,
      // resolve) rebinds, so "same texture object as last frame" does not mean
      // "still bound to the unit". The grain finish pass read its input through a
      // skipped sampler: unit 0 still held last frame's output (which is the pass's
      // own render target), the draw became a feedback loop, GL raised
      // INVALID_OPERATION and silently dropped it, and every frame after the first
      // drew no grain. What stays cached is the unit NUMBER (uniform1i), which never
      // changes; the bind itself is cheap and always done.
      if (glType.kind === 'sampler') {
        gl.activeTexture(gl.TEXTURE0 + glType.unit);
        gl.bindTexture(gl.TEXTURE_2D, value);
        if (prev === glType.unit) {
          stats.uniformSkips++;
          continue;
        }
        gl.uniform1i(loc, glType.unit);
        cache.set(key, glType.unit);
        stats.uniformUploads++;
        continue;
      }
      if (prev !== undefined && sameValue(prev, value)) {
        stats.uniformSkips++;
        continue;
      }
      setUniform(glType, loc, value);
      cache.set(key, copyValue(value));
      stats.uniformUploads++;
    }
  }

  /** A fading effect (step.wet, gl/layerEase.mjs) is laid between its input and itself: the input is kept here first. */
  // One kept input per size, for the whole bridge: a fade reads its input back before the next one writes it. Two sizes
  // are in use at most (the backing size, and the logical size a finish reads after ACCUM); a resize starts over.
  const kept = new Map();
  let keep = null;
  function dropKept() {
    for (const t of kept.values()) deleteTarget(gl, t);
    kept.clear();
    keep = null;
  }
  function keepInput(read) {
    const size = `${read.w}x${read.h}`;
    if (!kept.has(size)) {
      if (kept.size >= 2) dropKept();
      kept.set(size, allocTarget(read.w, read.h));
    }
    keep = kept.get(size);
    drawEase(keep, read.tex, 1);
  }
  function layInputOver(target, amount) {
    drawEase(target, keep.tex, amount);
  }
  function drawEase(target, tex, amount) {
    const rec = programs.get('ease') || registerProgram('ease', EASE_VS, EASE_FS, EASE_DECLS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, target.w, target.h);
    if (amount < 1) {
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, amount);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    } else gl.disable(gl.BLEND);
    gl.useProgram(rec.program);
    uploadUniforms(rec, programDefs.get('ease'), { u_src: tex, u_res: [target.w, target.h] }, uniformCache);
    drawFullscreen();
    gl.disable(gl.BLEND);
  }

  /**
   * Run an effect chain top-down (per #185): first effect reads the
   * source, each later effect reads the previous pass's output.
   *
   * @param {string} layerId
   * @param {object} readTarget one of layer(layerId).t0/t1 holding the folded content
   * @param {Array<{kind, params, aux}>} steps plain snapshot — no React
   * @param {object} opts { clip: [x0,y0,x1,y1]|null, time: seconds for u_time }
   * @returns the target holding the final texture (bridge-owned)
   */
  function runChain(layerId, readTarget, steps, { clip = null, time = 0 } = {}) {
    if (lost) throw new Error('[bridge] context lost — chain paused');
    const L = layer(layerId);
    if (!steps.length) return readTarget;
    let read = readTarget;
    let write = read === L.t0 ? L.t1 : L.t0;
    const cache = uniformCache;
    for (const step of steps) {
      if (step.wet === 0) continue; // an effect that has not begun to fade in
      const def = effects.get(step.kind);
      if (!def) throw new Error(`[bridge] unknown effect kind "${step.kind}" — register it with defineEffect first`);
      // #2736 — an effect that declares `inert(params)` and reads true draws NOTHING: the chain's read target
      // passes through untouched, byte for byte. Off is an early return, never a weight-0 blend.
      if (typeof def.inert === 'function' && def.inert(step.params || {})) continue;
      const rec = programs.get(def.program);
      if (!rec) throw new Error(`[bridge] program "${def.program}" not compiled`);
      // Padded passes route into the padded pair (allocated when any
      // registered effect declares pad > 0). UV remapping for the
      // padded region and the composite crop are Phase 2/3 work;
      // Phase-1 builtins declare pad: 0.
      const padded = (def.pad || 0) > 0 && L.padT0;
      const fades = step.wet < 1;
      if (fades) keepInput(read);
      const firstWrite = padded ? (read === L.padT0 ? L.padT1 : L.padT0) : write;
      // #225: function-form passes are evaluated once per step against the
      // first write target's size (all ping-pong targets share the size).
      const passes =
        typeof def.passes === 'function'
          ? def.passes(step.params || {}, { width: firstWrite.w, height: firstWrite.h })
          : def.passes;
      for (const pass of passes) {
        // #2736 — a SCRATCH pass renders into a bridge-owned mip-capable target at 1/div of the write size and
        // never swaps the ping-pong; the hardware then builds the chain. The next pass reads it as ctx.glow.
        if (pass.scratch) {
          const sw = Math.max(1, Math.round(firstWrite.w / pass.scratch.div));
          const sh = Math.max(1, Math.round(firstWrite.h / pass.scratch.div));
          const gk = step.kind;
          let G = L.glow && L.glow.get(gk);
          if (!G || G.w !== sw || G.h !== sh) {
            if (G) deleteTarget(gl, G);
            G = makeGlowTarget(gl, sw, sh);
            stats.targetsAllocated++;
            if (!L.glow) L.glow = new Map();
            L.glow.set(gk, G);
          }
          const srec = programs.get(pass.program);
          if (!srec) throw new Error(`[bridge] program "${pass.program}" not compiled`);
          gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb);
          gl.viewport(0, 0, G.w, G.h);
          gl.disable(gl.BLEND);
          gl.useProgram(srec.program);
          uploadUniforms(srec, programDefs.get(pass.program), pass.uniforms(step, { read, wTarget: G, time }), cache);
          drawFullscreen();
          gl.bindTexture(gl.TEXTURE_2D, G.tex);
          gl.generateMipmap(gl.TEXTURE_2D);
          continue;
        }
        const wTarget = padded ? (read === L.padT0 ? L.padT1 : L.padT0) : write;
        gl.bindFramebuffer(gl.FRAMEBUFFER, wTarget.fb);
        gl.viewport(0, 0, wTarget.w, wTarget.h);
        gl.disable(gl.BLEND);
        gl.useProgram(rec.program);
        const progDef = programDefs.get(def.program);
        // Template passes (#195) supply their own uniform map from the
        // param descriptor; legacy passes use the builtin u_* set.
        const values =
          typeof pass.uniforms === 'function'
            ? pass.uniforms(step, { read, wTarget, time, glow: (L.glow && L.glow.get(step.kind)) || null })
            : {
                u_src: read.tex,
                u_effect: pass.mode,
                u_p: pass.params(step.params || {}, { width: wTarget.w, height: wTarget.h }),
                u_texel: [1 / wTarget.w, 1 / wTarget.h],
                u_res: [wTarget.w, wTarget.h],
                u_film: film,
                ...(clip ? { u_clip: clip, u_clipOn: 1 } : { u_clipOn: 0 }),
              };
        uploadUniforms(rec, progDef, values, cache);
        drawFullscreen();
        read = wTarget;
        write = padded ? (wTarget === L.padT0 ? L.padT1 : L.padT0) : wTarget === L.t0 ? L.t1 : L.t0;
      }
      if (fades) layInputOver(read, 1 - step.wet);
    }
    stats.framesRun++;
    return read;
  }

  /**
   * Resize the canvas (times DPR). FBOs are reallocated; programs are
   * never recompiled for a resize. Uniform caches are dropped so
   * resolution-derived uniforms (u_texel/u_res) re-upload.
   */
  function resize(width, height, dpr = 1) {
    W = width;
    H = height;
    DPR = dpr;
    const { w, h } = targetSize();
    for (const L of layers.values()) {
      // The pair honors the layer's resolution divisor (#309: the ACCUM
      // feedback pair lives at logical size, div = dprScale); pads stay at
      // full backing size as before.
      const d = Math.max(1, L.div || 1);
      const lw = Math.max(1, Math.round(w / d));
      const lh = Math.max(1, Math.round(h / d));
      for (const key of ['t0', 't1']) {
        const t = L[key];
        if (t.w !== lw || t.h !== lh) {
          deleteTarget(gl, t);
          L[key] = allocTarget(lw, lh);
        }
      }
      if (L.padT0) {
        const pw = w + 2 * L.pad,
          ph = h + 2 * L.pad;
        if (L.padT0.w !== pw || L.padT0.h !== ph) {
          deleteTarget(gl, L.padT0);
          deleteTarget(gl, L.padT1);
          L.padT0 = allocTarget(pw, ph);
          L.padT1 = allocTarget(pw, ph);
        }
      }
    }
    uniformCache.clear();
  }

  function handleContextLost() {
    if (lost) return;
    lost = true;
    for (const rec of programs.values()) gl.deleteProgram(rec.program);
    programs.clear();
    for (const L of layers.values()) {
      deleteTarget(gl, L.t0);
      deleteTarget(gl, L.t1);
      if (L.padT0) {
        deleteTarget(gl, L.padT0);
        deleteTarget(gl, L.padT1);
      }
      if (L.glow) for (const G of L.glow.values()) deleteTarget(gl, G);
    }
    layers.clear();
    dropKept();
    if (vbo) {
      gl.deleteBuffer(vbo);
      vbo = null;
    }
    uniformCache.clear();
    stats.contextLosses++;
  }

  function handleContextRestored() {
    if (!lost) return;
    lost = false;
    for (const name of programDefs.keys()) programs.set(name, compileProgram(name));
    // Targets rebuild lazily on next layer()/runChain() at current size.
  }

  const onLost = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    handleContextLost();
  };
  const onRestored = () => handleContextRestored();
  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
  }

  function dispose() {
    handleContextLost();
    if (canvas && typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    }
    programDefs.clear();
    effects.clear();
    lost = false;
  }

  return {
    version: BRIDGE_VERSION,
    registerProgram,
    defineEffect,
    hasEffect,
    layer,
    runChain,
    resize,
    handleContextLost,
    handleContextRestored,
    stats: () => ({ ...stats }),
    get lost() {
      return lost;
    },
    get film() {
      return film;
    },
    set film(v) {
      film = v ? 1 : 0;
    },
    dispose,
  };
}
