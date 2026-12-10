// demo/main.ts — a raw WebGL2 textured cube, no framework, with the
// inspector hooked in. Deliberately written in the verbose longhand
// style so the hook's counting is easy to eyeball against the calls:
// per frame this scene makes exactly 1 draw call, 36 triangles' worth
// of vertices (12 triangles), and binds its texture once per draw.

import { captureToJson, createInspector } from 'gl-inspector';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const gl = canvas.getContext('webgl2');
if (!gl) throw new Error('WebGL2 not available');

const inspector = createInspector(gl, { overlay: true });

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
uniform mat4 uMvp;
out vec2 vUv;
void main() { vUv = aUv; gl_Position = uMvp * vec4(aPos, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex, vUv); }`;

function shader(type: number, src: string): WebGLShader {
  const s = gl!.createShader(type)!;
  gl!.shaderSource(s, src);
  gl!.compileShader(s);
  if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(s) ?? 'compile failed');
  return s;
}
const prog = gl.createProgram()!;
gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog);
gl.useProgram(prog);
const uMvp = gl.getUniformLocation(prog, 'uMvp');

// Cube: 24 verts, 36 indices.
const P = 0.9;
const verts = new Float32Array([
  // pos xyz, uv — 4 faces' worth would need 24; this compact set draws a colored-cube approximation via 6 faces below
  -P,-P, P, 0,0,  P,-P, P, 1,0,  P, P, P, 1,1,  -P, P, P, 0,1,
  -P,-P,-P, 0,0,  -P, P,-P, 1,0,  P, P,-P, 1,1,  P,-P,-P, 0,1,
  -P, P,-P, 0,0,  -P, P, P, 1,0,  P, P, P, 1,1,  P, P,-P, 0,1,
  -P,-P,-P, 0,0,  P,-P,-P, 1,0,  P,-P, P, 1,1,  -P,-P, P, 0,1,
   P,-P,-P, 0,0,  P, P,-P, 1,0,  P, P, P, 1,1,  P,-P, P, 0,1,
  -P,-P,-P, 0,0,  -P,-P, P, 1,0,  -P, P, P, 1,1,  -P, P,-P, 0,1,
]);
const idx = new Uint16Array([
  0,1,2, 0,2,3, 4,5,6, 4,6,7, 8,9,10, 8,10,11, 12,13,14, 12,14,15,
  16,17,18, 16,18,19, 20,21,22, 20,22,23,
]);
const vbo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
const ebo = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

function makeTexture(size: number, hue: number): WebGLTexture {
  const tex = gl!.createTexture()!;
  gl!.bindTexture(gl!.TEXTURE_2D, tex);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = (i % size) ^ hue;
    data[i * 4 + 1] = Math.floor(i / size) ^ (hue >> 1);
    data[i * 4 + 2] = 160;
    data[i * 4 + 3] = 255;
  }
  gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, size, size, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, data);
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
  return tex;
}
const cubeTex = makeTexture(256, 90);
gl.enable(gl.DEPTH_TEST);

function mvp(t: number): Float32Array {
  const a = t * 0.0006, b = t * 0.0004;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  // rotation Y then X, perspective-ish scale in w via row 3 — kept
  // deliberately simple; this demo is about the inspector, not matrices.
  return new Float32Array([
    ca, 0, -sa, 0,
    sa * sb, cb, ca * sb, 0,
    sa * cb, -sb, ca * cb, 0,
    0, 0, 0, 2.6,
  ]);
}

let extraTextures = 0;
document.getElementById('add-tex')!.addEventListener('click', () => {
  makeTexture(512, 40 + extraTextures * 30);
  extraTextures++;
});
document.getElementById('toggle')!.addEventListener('click', () => inspector.overlay.toggle());

// Frame capture (slice 2): arm it, and the next frame's command stream
// is recorded. The readout shows the summary + the draw call's state
// snapshot; the download hands over the full stream as JSON.
const captureOut = document.getElementById('capture-out')!;
const downloadBtn = document.getElementById('download') as HTMLButtonElement;
let shownCapture: object | null = null;
document.getElementById('capture')!.addEventListener('click', () => {
  inspector.requestCapture();
  captureOut.textContent = 'capture armed — recording the next frame…';
});
downloadBtn.addEventListener('click', () => {
  const frame = inspector.lastCapture();
  if (!frame) return;
  const blob = new Blob([captureToJson(frame)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'gl-capture.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
function showCaptureIfNew() {
  const frame = inspector.lastCapture();
  if (!frame || frame === shownCapture) return;
  shownCapture = frame;
  downloadBtn.disabled = false;
  const draw = frame.calls.find((c) => c.draw);
  const lines = [
    `captured ${frame.capturedAt} — ${frame.summary.calls} calls, ${frame.summary.drawCalls} draw(s), ${frame.summary.triangles} triangles${frame.truncated ? ' (TRUNCATED at the call cap)' : ''}`,
    `phases: ${frame.summary.phases.map((p) => `${p.name} (${p.calls} calls, ${p.drawCalls} draws)`).join(' · ')}`,
  ];
  if (draw?.draw) {
    const d = draw.draw;
    lines.push(
      `draw: ${draw.name} mode=${d.mode} program=#${d.program?.id ?? '—'} shaders=[${(d.program?.shaders ?? []).map((s) => `${s.type} ${s.source.length}B`).join(', ')}]`,
      `  textures: ${d.textures.map((t) => `unit${t.unit} #${t.id} ${t.width}×${t.height}`).join(' · ') || 'none'}`,
      `  buffers: ${d.buffers.map((b) => `${b.target} #${b.id} ${b.bytes}B`).join(' · ') || 'none'}`,
      `  framebuffer: ${d.framebuffer === null ? 'default (canvas)' : '#' + d.framebuffer} · viewport: ${d.viewport?.join(', ') ?? '—'}`,
    );
  }
  captureOut.textContent = lines.join('\n');
}

function frame(t: number) {
  inspector.beginFrame();
  inspector.markPhase('scene');
  gl!.viewport(0, 0, canvas.width, canvas.height);
  gl!.clearColor(0.04, 0.04, 0.06, 1);
  gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
  gl!.bindTexture(gl!.TEXTURE_2D, cubeTex);
  gl!.uniformMatrix4fv(uMvp, false, mvp(t));
  gl!.drawElements(gl!.TRIANGLES, idx.length, gl!.UNSIGNED_SHORT, 0);
  inspector.endFrame();
  showCaptureIfNew();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
