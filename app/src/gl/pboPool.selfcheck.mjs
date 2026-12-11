// node src/gl/pboPool.selfcheck.mjs
// #2801 follow-up — the GPU hosts' readback PBOs must not be re-specified (bufferData) on every
// acquire. Before the pool, gpuFluidHost and gpuCultureHost each re-allocated their PBO per
// readback per frame, recycled buffers included; the follow-up slice brought the two CULTURE-phase
// hosts (cultureFluidHost, cultureLifeHost) onto the same pool. This suite drives the shared pool
// AND all four hosts end to end against a recording mock GL and proves: one allocation per size,
// reuse after that, a size change allocates exactly once more — and, at the host level, one
// bufferData across 30 readback frames where the old shape made 30. (The host groups fail on the
// pre-fix hosts.)
import assert from 'node:assert/strict';
import { createPboPool } from './pboPool.mjs';
import { createGpuFluidHost } from './gpuFluidHost.mjs';
import { createGpuCultureHost } from './gpuCultureHost.mjs';
import { createCultureFluidHost } from './cultureFluidHost.mjs';
import { createCultureLifeHost } from './cultureLifeHost.mjs';
import { FLUID_GRID_STEP_DIVISOR } from '../engine/dishFluid.mjs';
import {
  createCultureWorld,
  stepCultureWorld,
  CULTURE_FLUID_STEP_DIVISOR,
  CULTURE_LIFE_STEP_DIVISOR,
} from '../engine/cultureWorld.mjs';

function makeMockGl() {
  const counts = { createBuffer: 0, bufferData: 0, deleteBuffer: 0 };
  const deleted = [];
  let boundPack = null;
  const consts = new Map();
  let nextConst = 1000;
  const C = (name) => {
    if (!consts.has(name)) consts.set(name, nextConst++);
    return consts.get(name);
  };
  const base = {
    counts,
    deleted,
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
    createTexture: () => ({}),
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    deleteTexture: () => {},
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
    createBuffer: () => {
      counts.createBuffer++;
      return {};
    },
    bindBuffer: (target, b) => {
      if (target === C('PIXEL_PACK_BUFFER')) boundPack = b;
    },
    bufferData: () => {
      counts.bufferData++;
    },
    deleteBuffer: (b) => {
      counts.deleteBuffer++;
      deleted.push(b);
    },
    readPixels: () => {},
    pixelStorei: () => {},
    fenceSync: () => ({}),
    clientWaitSync: () => C('ALREADY_SIGNALED'),
    deleteSync: () => {},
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

// A (pool): the first acquire at a size allocates once; sixty recycle cycles at the same size
// allocate nothing more and create nothing more.
{
  const gl = makeMockGl();
  const pool = createPboPool(gl);
  const b = pool.acquire(100, gl.STREAM_READ);
  assert.equal(gl.counts.createBuffer, 1, 'first acquire creates one buffer');
  assert.equal(gl.counts.bufferData, 1, 'first acquire specifies its storage once');
  pool.release(b);
  for (let i = 0; i < 60; i++) pool.release(pool.acquire(100, gl.STREAM_READ));
  assert.equal(gl.counts.createBuffer, 1, 'recycled acquires create nothing');
  assert.equal(gl.counts.bufferData, 1, 'recycled right-sized acquires never re-specify');
  groups++;
}
// B (pool): a size change on the recycled buffer allocates exactly once more; the new size then
// recycles free, and changing back costs exactly one more.
{
  const gl = makeMockGl();
  const pool = createPboPool(gl);
  pool.release(pool.acquire(100, gl.STREAM_READ));
  pool.release(pool.acquire(200, gl.STREAM_READ));
  assert.equal(gl.counts.bufferData, 2, 'size change re-specifies exactly once');
  assert.equal(gl.counts.createBuffer, 1, 'size change reuses the recycled buffer itself');
  for (let i = 0; i < 30; i++) pool.release(pool.acquire(200, gl.STREAM_READ));
  assert.equal(gl.counts.bufferData, 2, 'the new size recycles free');
  pool.release(pool.acquire(100, gl.STREAM_READ));
  assert.equal(gl.counts.bufferData, 3, 'changing back re-specifies exactly once more');
  groups++;
}
// C (pool): two buffers in flight at once are two allocations; once both are back, both recycle free.
{
  const gl = makeMockGl();
  const pool = createPboPool(gl);
  const a = pool.acquire(64, gl.STREAM_READ);
  const b = pool.acquire(64, gl.STREAM_READ);
  assert.notEqual(a, b, 'in-flight buffers are distinct');
  assert.equal(gl.counts.bufferData, 2, 'one allocation per in-flight buffer');
  pool.release(a);
  pool.release(b);
  pool.release(pool.acquire(64, gl.STREAM_READ));
  pool.release(pool.acquire(64, gl.STREAM_READ));
  assert.equal(gl.counts.bufferData, 2, 'both recycled buffers reuse their storage');
  assert.equal(gl.counts.createBuffer, 2, 'no further buffers created');
  groups++;
}
// D (pool): dispose deletes every created buffer exactly once, free or still in flight.
{
  const gl = makeMockGl();
  const pool = createPboPool(gl);
  const a = pool.acquire(32, gl.STREAM_READ);
  pool.acquire(32, gl.STREAM_READ); // still in flight at dispose
  pool.release(a);
  pool.dispose();
  assert.equal(gl.counts.deleteBuffer, gl.counts.createBuffer, 'dispose deletes all pool buffers');
  assert.equal(new Set(gl.deleted).size, gl.deleted.length, 'no buffer is deleted twice');
  groups++;
}
// E (fluid host, end to end): thirty stepping frames queue thirty readbacks; the pool serves all
// of them from ONE allocation. The pre-fix host re-specified on every frame (bufferData = 30).
{
  const gl = makeMockGl();
  const host = createGpuFluidHost(gl);
  for (let i = 1; i <= 30; i++) {
    host.frame({ stamp: { wakeMs: 5000, step: i * FLUID_GRID_STEP_DIVISOR, shed: 0 }, seed: 7, magnets: [] });
  }
  assert.equal(gl.counts.createBuffer, 1, 'fluid host: one PBO created across 30 readbacks');
  assert.equal(gl.counts.bufferData, 1, 'fluid host: storage specified once, then reused');
  host.dispose();
  assert.equal(gl.counts.deleteBuffer, 1, 'fluid host: dispose deletes the pooled PBO');
  groups++;
}
// F (culture host, end to end): the same law on the culture host's grid readbacks.
{
  const gl = makeMockGl();
  const host = createGpuCultureHost(gl, 24, 18);
  const seedState = {
    key: 'wake|0|24x18',
    cells: new Uint8Array(24 * 18),
    blocked: new Uint8Array(24 * 18),
    rule: { birth: [3], survive: [2, 3] },
  };
  for (let gen = 1; gen <= 30; gen++) {
    host.frame({ stamp: { wakeMs: 5000, gen, shed: 0 }, seedState });
  }
  assert.equal(gl.counts.createBuffer, 1, 'culture host: one PBO created across 30 readbacks');
  assert.equal(gl.counts.bufferData, 1, 'culture host: storage specified once, then reused');
  host.dispose();
  assert.equal(gl.counts.deleteBuffer, 1, 'culture host: dispose deletes the pooled PBO');
  groups++;
}

// G (culture fluid host, end to end): thirty frames of the culture world's GPU fluid mirror,
// each advancing the world's fluid by exactly one step, queue thirty readbacks; the pool serves
// all of them from ONE allocation. The pre-fix host re-specified on every frame (bufferData = 30).
{
  const gl = makeMockGl();
  const host = createCultureFluidHost(gl);
  const w = createCultureWorld({ seed: 7 });
  for (let i = 0; i < 30; i++) {
    for (let s = 0; s < CULTURE_FLUID_STEP_DIVISOR; s++) stepCultureWorld(w);
    host.frame(w);
  }
  assert.equal(gl.counts.createBuffer, 1, 'culture fluid host: one PBO created across 30 readbacks');
  assert.equal(gl.counts.bufferData, 1, 'culture fluid host: storage specified once, then reused');
  host.dispose();
  assert.equal(gl.counts.deleteBuffer, 1, 'culture fluid host: dispose deletes the pooled PBO');
  groups++;
}
// H (culture life host, end to end): the same law on the culture mirror's grid readbacks —
// thirty generations, one world generation per frame call, thirty readbacks, one allocation.
{
  const gl = makeMockGl();
  const host = createCultureLifeHost(gl);
  const w = createCultureWorld({ seed: 7 });
  for (let i = 0; i < 30; i++) {
    for (let s = 0; s < CULTURE_LIFE_STEP_DIVISOR; s++) stepCultureWorld(w);
    host.frame(w);
  }
  assert.equal(gl.counts.createBuffer, 1, 'culture life host: one PBO created across 30 readbacks');
  assert.equal(gl.counts.bufferData, 1, 'culture life host: storage specified once, then reused');
  host.dispose();
  assert.equal(gl.counts.deleteBuffer, 1, 'culture life host: dispose deletes the pooled PBO');
  groups++;
}

console.log(`pboPool.selfcheck: ok (${groups} groups)`);
