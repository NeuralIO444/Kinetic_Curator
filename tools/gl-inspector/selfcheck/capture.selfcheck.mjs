// capture.selfcheck.mjs — gl-inspector slice 2 (frame capture), proven
// against a fake WebGL2 context whose scene is known exactly (the demo
// cube's shape: one program, two shaders, one texture, two buffers,
// one draw of 36 indices per frame).
//
// Run: npm run selfcheck (builds the package, then runs this file).
// The suite lives with the package, not in app/selfcheck.manifest: CI
// installs app/ deps only and runs Node 20 there — it never installs
// this package's TypeScript toolchain, so an app-side suite could not
// build or import the package. Slice 1 set the same precedent.

import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
execSync('npm run build', { cwd: PKG, stdio: 'pipe' });

// ---- DOM stubs: the Overlay constructor creates one div; the suite
// never shows it (toggleKey: null, overlay not requested).
const stubEl = () => ({ style: {}, id: '', textContent: '', isConnected: false, remove() {} });
globalThis.document = { createElement: stubEl, body: { appendChild() {} } };

const { createInspector, createNoopInspector, captureToJson } = await import(join(PKG, 'dist/index.js'));

// ---- a fake WebGL2 context -------------------------------------------
function makeFakeGl() {
  // Constants live on the PROTOTYPE, as on a real WebGL context —
  // an earlier fake kept them as own properties and hid a real bug
  // (enum naming read Object.keys and found nothing in a browser).
  const proto = {
    TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005, TRIANGLE_FAN: 0x0006,
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30,
    TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0, ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
    FRAMEBUFFER: 0x8d40, DRAW_FRAMEBUFFER: 0x8ca9,
    RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, UNSIGNED_SHORT: 0x1403, FLOAT: 0x1406,
    STATIC_DRAW: 0x88e4, COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x0100, DEPTH_TEST: 0x0b71,
    COMPILE_STATUS: 0x8b81,
  };
  const gl = Object.create(proto);
  gl.canvas = { width: 720, height: 460 };
  gl.getExtension = () => null;
  let nextObj = 1;
  const obj = (kind) => ({ __kind: kind, __n: nextObj++ });
  gl.createShader = () => obj('shader');
  gl.shaderSource = () => {};
  gl.compileShader = () => {};
  gl.getShaderParameter = () => true;
  gl.getShaderInfoLog = () => '';
  gl.createProgram = () => obj('program');
  gl.attachShader = () => {};
  gl.linkProgram = () => {};
  gl.useProgram = () => {};
  gl.getUniformLocation = (prog, name) => ({ __kind: 'location', prog, name });
  gl.createTexture = () => obj('texture');
  gl.bindTexture = () => {};
  gl.activeTexture = () => {};
  gl.texImage2D = () => {};
  gl.texParameteri = () => {};
  gl.generateMipmap = () => {};
  gl.createBuffer = () => obj('buffer');
  gl.bindBuffer = () => {};
  gl.bufferData = () => {};
  gl.enableVertexAttribArray = () => {};
  gl.vertexAttribPointer = () => {};
  gl.viewport = () => {};
  gl.clearColor = () => {};
  gl.clear = () => {};
  gl.enable = () => {};
  gl.uniformMatrix4fv = () => {};
  gl.drawElements = () => {};
  gl.drawArrays = () => {};
  return gl;
}

const VS = 'attribute vec3 aPos; void main(){ gl_Position = vec4(aPos, 1.0); }';
const FS = 'precision highp float; void main(){ gl_FragColor = vec4(1.0); }';

/** Build the known scene on a fresh fake context + inspector. */
function makeScene(opts = {}) {
  const gl = makeFakeGl();
  const inspector = createInspector(gl, { toggleKey: null, ...opts });
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, FS);
  gl.compileShader(fs);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const loc = gl.getUniformLocation(prog, 'uMvp');
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(120), gl.STATIC_DRAW);
  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(36), gl.STATIC_DRAW);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(64 * 32 * 4));
  return { gl, inspector, prog, loc, tex };
}

function runFrame({ gl, inspector, loc }) {
  inspector.beginFrame();
  inspector.markPhase('scene');
  gl.viewport(0, 0, 720, 460);
  gl.clearColor(0.04, 0.04, 0.06, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(loc, false, new Float32Array(16));
  gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
  inspector.endFrame();
}

// ---- checks ------------------------------------------------------------
let checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${label}`);
    process.exit(1);
  }
}

// 1. No capture is recorded until one is requested.
{
  const scene = makeScene();
  runFrame(scene);
  ok(scene.inspector.lastCapture() === null, 'unrequested frames are not captured');
  scene.inspector.dispose();
}

// 2. An armed capture records exactly the next frame's stream.
{
  const scene = makeScene();
  runFrame(scene); // a frame BEFORE arming must not leak into the capture
  scene.inspector.requestCapture();
  runFrame(scene);
  const cap = scene.inspector.lastCapture();
  ok(cap !== null, 'armed capture produced a frame');
  ok(cap.version === 1 && cap.truncated === false, 'capture header: version 1, not truncated');
  ok(cap.canvas && cap.canvas.width === 720 && cap.canvas.height === 460, 'capture names the canvas size');
  const names = cap.calls.map((c) => c.name);
  ok(!names.includes('createProgram'), 'setup calls from before the frame stay out of the stream');
  const drawIdx = names.indexOf('drawElements');
  ok(drawIdx > 0, 'the draw call is in the stream');
  ok(names.indexOf('phase') >= 0 && names.indexOf('phase') < drawIdx, 'the phase marker precedes the draw');
  ok(names.indexOf('uniformMatrix4fv') >= 0 && names.indexOf('uniformMatrix4fv') < drawIdx, 'the uniform set precedes the draw');
  ok(cap.summary.drawCalls === 1, 'summary counts one draw');
  ok(cap.summary.triangles === 12, 'summary counts 36 indices as 12 triangles');
  ok(cap.summary.calls === cap.calls.length, 'summary call count matches the stream');

  // The uniform call carries its location as {program, name}.
  const uni = cap.calls.find((c) => c.name === 'uniformMatrix4fv');
  ok(uni.args[0] && uni.args[0].kind === 'uniformLocation' && uni.args[0].name === 'uMvp', 'uniform location serialized with its name');
  ok(typeof uni.args[0].program === 'number', 'uniform location carries the program id');
  // Typed arrays serialize as header + preview, never full contents.
  ok(uni.args[2] && uni.args[2].kind === 'typedarray' && uni.args[2].length === 16 && uni.args[2].preview.length === 8, 'typed array arg is header + 8-value preview');

  // 3. The draw snapshot names the state the draw ran under.
  const draw = cap.calls[drawIdx];
  ok(draw.draw && draw.draw.mode === 'TRIANGLES', 'draw snapshot decodes the mode name');
  ok(draw.draw.program && typeof draw.draw.program.id === 'number', 'draw snapshot names the active program');
  const kinds = (draw.draw.program?.shaders ?? []).map((s) => s.type).sort();
  ok(kinds.join(',') === 'fragment,vertex', 'draw snapshot carries both shaders');
  const vsSrc = draw.draw.program.shaders.find((s) => s.type === 'vertex')?.source ?? '';
  ok(vsSrc === VS, 'draw snapshot carries the exact vertex shader source');
  ok(draw.draw.textures.length === 1 && draw.draw.textures[0].width === 64 && draw.draw.textures[0].height === 32, 'draw snapshot names the bound texture and its size');
  ok(draw.draw.buffers.length === 2, 'draw snapshot names both bound buffers');
  const ebo = draw.draw.buffers.find((b) => b.target === 'ELEMENT_ARRAY_BUFFER');
  ok(ebo && ebo.bytes === 72, 'element buffer carries its byte size (36 × u16)');
  ok(draw.draw.framebuffer === null, 'no framebuffer bound reads as the default (canvas)');
  ok(Array.isArray(draw.draw.viewport) && draw.draw.viewport[2] === 720, 'draw snapshot carries the viewport');
  ok(draw.phase === 'scene', 'the draw is grouped under the host phase');
  const phaseSummary = cap.summary.phases.find((p) => p.name === 'scene');
  ok(phaseSummary && phaseSummary.drawCalls === 1, 'phase summary counts the draw under scene');

  // 4. The capture is JSON-safe end to end (the export contract).
  const round = JSON.parse(captureToJson(cap));
  ok(round.calls.length === cap.calls.length && round.summary.triangles === 12, 'capture survives a JSON round-trip');

  // 5. Arming is one-shot: a later frame does not overwrite silently —
  // it simply is not recorded until re-armed.
  runFrame(scene);
  ok(scene.inspector.lastCapture() === cap, 'capture is one-shot until re-armed');
  scene.inspector.dispose();
}

// 6. The call cap truncates honestly.
{
  const scene = makeScene({ captureMaxCalls: 4 });
  scene.inspector.requestCapture();
  runFrame(scene);
  const cap = scene.inspector.lastCapture();
  ok(cap.truncated === true && cap.calls.length === 4, 'past the cap the frame flags itself truncated');
  scene.inspector.dispose();
}

// 7. Disabled / capture-off inspectors record nothing.
{
  const gl = makeFakeGl();
  const noop = createNoopInspector();
  noop.requestCapture();
  ok(noop.lastCapture() === null, 'the production no-op inspector never captures');
  const off = createInspector(gl, { toggleKey: null, capture: false });
  off.requestCapture();
  off.beginFrame();
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  off.endFrame();
  ok(off.lastCapture() === null, 'capture:false installs no capture layer');
  off.dispose();
}

console.log(`gl-inspector capture selfcheck: ${checks} checks ok`);
