// node src/gl/fluidSimCultureCache.selfcheck.mjs
// #2801 — the GPU fluid's culture-coupling texture must not be deleted and re-allocated on every
// setCulture call (the host calls it every frame). The fix uploads in place at unchanged dimensions
// and re-creates only on a dimension change or a coupling switch-off. This suite drives
// createGpuFluid against a recording mock GL and proves (a) the churn is gone, (b) the texture's
// final contents are exactly the last level handed in — the same bytes the old realloc-per-call
// shape uploaded, so the step shader samples an identical field.
import assert from 'node:assert/strict';
import { createGpuFluid } from './fluidSim.mjs';

function makeMockGl() {
  const counts = { texImage2D: 0, texSubImage2D: 0, createTexture: 0, deleteTexture: 0 };
  const contents = new Map(); // texture object -> Float32Array copy of its last full upload
  let bound = null;
  const consts = new Map();
  let nextConst = 1000;
  const C = (name) => {
    if (!consts.has(name)) consts.set(name, nextConst++);
    return consts.get(name);
  };
  const base = {
    counts,
    contents,
    getExtension: () => ({}),
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    getUniformLocation: () => ({}),
    createTexture: () => {
      counts.createTexture++;
      return {};
    },
    bindTexture: (t, tex) => {
      bound = tex;
    },
    texParameteri: () => {},
    texImage2D: (t, l, internal, w, h, b, fmt, type, data) => {
      counts.texImage2D++;
      if (data) contents.set(bound, Float32Array.from(data));
    },
    texSubImage2D: (t, l, x, y, w, h, fmt, type, data) => {
      counts.texSubImage2D++;
      if (data) contents.set(bound, Float32Array.from(data));
    },
    deleteTexture: () => {
      counts.deleteTexture++;
    },
    createFramebuffer: () => ({}),
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => C('FRAMEBUFFER_COMPLETE'),
    createVertexArray: () => ({}),
    bindVertexArray: () => {},
    useProgram: () => {},
    disable: () => {},
    viewport: () => {},
    uniform1f: () => {},
    uniform2f: () => {},
    uniform1i: () => {},
    uniform2i: () => {},
    uniform1ui: () => {},
    uniform2fv: () => {},
    uniform1fv: () => {},
    activeTexture: () => {},
    drawArrays: () => {},
    bindBuffer: () => {},
    createBuffer: () => ({}),
    bufferData: () => {},
    readPixels: () => {},
    pixelStorei: () => {},
    readBuffer: () => {},
    fenceSync: () => ({}),
    clientWaitSync: () => C('ALREADY_SIGNALED'),
    deleteSync: () => {},
    deleteBuffer: () => {},
    getBufferSubData: () => {},
    flush: () => {},
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && /^[A-Z0-9_]+$/.test(prop)) return C(prop);
      return undefined;
    },
  });
}

let groups = 0;
const gl = makeMockGl();
const sim = createGpuFluid(gl, 192, 108);
const snap = () => ({ ...gl.counts });
const delta = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] - b[k]]));

// A: the first coupled call allocates the culture texture exactly once.
{
  const before = snap();
  const level = new Float32Array(96 * 54).fill(0.25);
  sim.setCulture(level, 96, 54);
  const d = delta(gl.counts, before);
  assert.equal(d.createTexture, 1, 'first call creates the culture texture');
  assert.equal(d.texImage2D, 1, 'first call uploads via texImage2D (allocation)');
  assert.equal(d.deleteTexture, 1, 'first call retires the 1x1 placeholder');
  groups++;
}
// B: sixty further calls at the same dimensions upload IN PLACE — no churn — and the texture ends
// holding the last level handed in, byte for byte (what the old realloc-per-call shape produced).
{
  const before = snap();
  let last = null;
  for (let i = 0; i < 60; i++) {
    last = new Float32Array(96 * 54).fill(i / 100);
    sim.setCulture(last, 96, 54);
  }
  const d = delta(gl.counts, before);
  assert.equal(d.deleteTexture, 0, 'no texture deletions at unchanged dimensions');
  assert.equal(d.createTexture, 0, 'no texture creations at unchanged dimensions');
  assert.equal(d.texImage2D, 0, 'no re-allocations at unchanged dimensions');
  assert.equal(d.texSubImage2D, 60, 'one in-place upload per call');
  const held = [...gl.contents.values()].filter((a) => a.length === 96 * 54).pop();
  assert.deepEqual(held, last, 'the culture texture holds the last level, byte for byte');
  groups++;
}
// C: a dimension change re-creates exactly once, then in-place uploads resume.
{
  const before = snap();
  sim.setCulture(new Float32Array(48 * 27).fill(0.5), 48, 27);
  let d = delta(gl.counts, before);
  assert.equal(d.deleteTexture, 1, 'dimension change retires the old texture once');
  assert.equal(d.texImage2D, 1, 'dimension change allocates once');
  const before2 = snap();
  sim.setCulture(new Float32Array(48 * 27).fill(0.6), 48, 27);
  d = delta(gl.counts, before2);
  assert.equal(d.texImage2D, 0, 'new dimensions then upload in place');
  assert.equal(d.texSubImage2D, 1);
  groups++;
}
// D: switching the coupling off settles to the 1x1 placeholder exactly once; repeated off calls
// are silent (the old shape churned a fresh 1x1 texture on every one).
{
  const before = snap();
  sim.setCulture(null, 0, 0);
  let d = delta(gl.counts, before);
  assert.equal(d.deleteTexture, 1, 'switch-off retires the field texture once');
  assert.equal(d.texImage2D, 1, 'switch-off allocates the 1x1 placeholder once');
  const before2 = snap();
  for (let i = 0; i < 30; i++) sim.setCulture(null, 0, 0);
  d = delta(gl.counts, before2);
  assert.equal(
    d.deleteTexture + d.createTexture + d.texImage2D + d.texSubImage2D,
    0,
    'repeated off calls make no texture calls at all',
  );
  groups++;
}

console.log(`fluidSimCultureCache.selfcheck: ok (${groups} groups)`);
