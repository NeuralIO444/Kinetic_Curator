// shaders.selfcheck.mjs — gl-inspector slice 3 (shader helpers), proven
// against a fake WebGL2 context that mimics the real driver behaviour the
// helpers depend on. Every log string below is VERBATIM from Chromium's
// ANGLE (SwiftShader), captured 2026-12-10; the relink behaviour too:
// re-linking a program invalidates its old uniform locations (using one is
// INVALID_OPERATION) and resets every uniform to 0.
//
// Run: npm run selfcheck (builds the package, then runs the suites).

import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
execSync('npm run build', { cwd: PKG, stdio: 'pipe' });

const stubEl = () => ({ style: {}, id: '', textContent: '', isConnected: false, remove() {} });
globalThis.document = { createElement: stubEl, body: { appendChild() {} } };

const { createInspector, createNoopInspector, explainCompileFailure, explainLinkFailure, parseInfoLog, lintShader } =
  await import(join(PKG, 'dist/index.js'));

let checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) {
    console.error(`FAIL: ${label}`);
    process.exit(1);
  }
}

// Console capture: the layer logs explained failures by default.
const logged = [];
const realError = console.error;
console.error = (...a) => logged.push(a.join(' '));

// ---- a fake WebGL2 context that compiles, links and checks locations ------
const INVALID_OPERATION = 0x0502;
function makeFakeGl() {
  const proto = {
    TRIANGLES: 0x0004,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    TEXTURE0: 0x84c0,
    TEXTURE_2D: 0x0de1,
    ARRAY_BUFFER: 0x8892,
    FRAMEBUFFER: 0x8d40,
  };
  const gl = Object.create(proto);
  gl.canvas = { width: 64, height: 64 };
  gl.getExtension = () => null;
  gl.errors = [];
  gl.calls = { getShaderParameter: 0, getProgramParameter: 0 };
  let current = null;
  const lines = (src) => src.split('\n');
  const compile = (src) => {
    // undeclared identifier: the first line naming vColr (ANGLE reports every one).
    const L = lines(src);
    const log = [];
    L.forEach((t, i) => {
      if (/\bvColr\b/.test(t)) {
        log.push(`ERROR: 0:${i + 1}: 'vColr' : undeclared identifier`);
        log.push(`ERROR: 0:${i + 1}: 'constructor' : not enough data provided for construction`);
      }
    });
    // a declaration missing its ';' is reported at the NEXT token's line.
    L.forEach((t, i) => {
      if (/^\s*float \w+ = [\d.]+\s*$/.test(t)) log.push(`ERROR: 0:${i + 2}: '}' : syntax error`);
    });
    return { ok: log.length === 0, log: log.length ? log.join('\n') + '\n' : '' };
  };
  const decls = (src, word) =>
    [...src.matchAll(new RegExp(`\\b${word}\\s+(?:highp\\s+|mediump\\s+|lowp\\s+)?(\\w+)\\s+(\\w+)`, 'g'))].map(
      (m) => ({ type: m[1], name: m[2] }),
    );
  gl.createShader = (type) => ({ __shader: true, type, src: '', compiled: false, log: '' });
  gl.shaderSource = (s, src) => {
    s.src = src;
  };
  gl.compileShader = (s) => {
    const r = compile(s.src);
    s.compiled = r.ok;
    s.log = r.log;
  };
  gl.getShaderParameter = (s, p) => {
    gl.calls.getShaderParameter++;
    return p === gl.COMPILE_STATUS ? s.compiled : null;
  };
  gl.getShaderInfoLog = (s) => s.log;
  gl.deleteShader = () => {};
  gl.createProgram = () => ({
    __program: true,
    shaders: [],
    linked: false,
    log: '',
    gen: 0,
    values: {},
    binds: {},
    attribs: {},
  });
  gl.attachShader = (p, s) => {
    if (!p.shaders.includes(s)) p.shaders.push(s);
  };
  gl.detachShader = (p, s) => {
    p.shaders = p.shaders.filter((x) => x !== s);
  };
  gl.deleteProgram = () => {};
  gl.bindAttribLocation = (p, i, n) => {
    p.binds[n] = i;
  };
  gl.linkProgram = (p) => {
    p.gen++;
    p.values = {}; // every uniform back to 0
    const vs = p.shaders.find((s) => s.type === gl.VERTEX_SHADER);
    const fs = p.shaders.find((s) => s.type === gl.FRAGMENT_SHADER);
    p.linked = false;
    if (!fs || !fs.compiled) return void (p.log = 'Fragment shader is not compiled.\n');
    if (!vs || !vs.compiled) return void (p.log = 'Vertex shader is not compiled.\n');
    for (const v of decls(fs.src, 'in')) {
      const out = decls(vs.src, 'out').find((o) => o.name === v.name);
      if (out && out.type !== v.type) {
        p.log = `Types of varying '${v.name}' differ between VERTEX and FRAGMENT shaders.\nFRAGMENT varying ${v.name} does not match any VERTEX varying\n`;
        return;
      }
    }
    p.linked = true;
    p.log = '';
    p.uniforms = new Set([...decls(vs.src, 'uniform'), ...decls(fs.src, 'uniform')].map((d) => d.name));
    // attribute locations: bound ones, else declaration order
    let next = 0;
    p.attribs = {};
    for (const a of decls(vs.src, 'in')) {
      p.attribs[a.name] = a.name in p.binds ? p.binds[a.name] : next;
      next++;
    }
  };
  gl.getProgramParameter = (p, n) => {
    gl.calls.getProgramParameter++;
    return n === gl.LINK_STATUS ? p.linked : null;
  };
  gl.getProgramInfoLog = (p) => p.log;
  gl.useProgram = (p) => {
    current = p;
  };
  gl.getUniformLocation = (p, name) => (p.linked && p.uniforms.has(name) ? { __loc: true, p, name, gen: p.gen } : null);
  gl.getAttribLocation = (p, name) => (name in p.attribs ? p.attribs[name] : -1);
  const setter = (loc, value) => {
    if (!loc) return;
    if (loc.p !== current || loc.gen !== loc.p.gen) return void gl.errors.push(INVALID_OPERATION);
    loc.p.values[loc.name] = value;
  };
  gl.uniform1f = (loc, v) => setter(loc, v);
  gl.uniform4fv = (loc, v) => setter(loc, Array.from(v));
  gl.uniformMatrix4fv = (loc, t, v) => setter(loc, Array.from(v));
  gl.createBuffer = () => ({});
  gl.bindBuffer = () => {};
  gl.createTexture = () => ({});
  gl.bindTexture = () => {};
  gl.activeTexture = () => {};
  gl.viewport = () => {};
  gl.clear = () => {};
  gl.clearColor = () => {};
  gl.drawArrays = () => {};
  return gl;
}

const VS = `#version 300 es
#define SHADER_NAME cube.vs
in vec3 aPos;
in vec3 aCol;
out vec3 vColor;
void main(){
  vColor = aCol;
  gl_Position = vec4(aPos, 1.0);
}`;
const FS = `#version 300 es
#define SHADER_NAME cube.fs
precision mediump float;
uniform float uA;
in vec3 vColor;
out vec4 o;
void main(){
  o = vec4(vColor * uA, 1.0);
}`;
// line 8 names vColr — the ANGLE log says 0:8.
const FS_UNDECLARED = FS.replace('o = vec4(vColor * uA, 1.0);', 'o = vec4(vColr * uA, 1.0);');
const FS_SEMI = `#version 300 es
#define SHADER_NAME semi.fs
precision mediump float;
out vec4 o;
void main(){
  o = vec4(1.0);
  float x = 1.0
}`;
const FS_MISMATCH = FS.replace('in vec3 vColor;', 'in vec4 vColor;').replace('vColor * uA', 'vColor.rgb * uA');

function build(gl, vsSrc, fsSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { vs, fs, prog };
}

// =========================================================================
// 1. Compile / link errors, explained.
// =========================================================================

// 1a. Undeclared identifier: named shader, right line, raw log attached.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null });
  logged.length = 0;
  const { fs } = build(gl, VS, FS_UNDECLARED);
  const errs = insp.shaderErrors();
  const ce = errs.find((e) => e.kind === 'compile');
  ok(ce, 'a broken fragment shader produces an explained compile error');
  ok(
    ce.shader === 'cube.fs' && ce.shaderKind === 'fragment',
    'the error names the shader (#define SHADER_NAME) and its kind',
  );
  ok(
    ce.line === 8 && /vColr/.test(ce.lineText),
    `the error names line 8 and carries its text (got ${ce.line}: ${ce.lineText})`,
  );
  ok(
    /Fragment shader "cube\.fs" failed to compile — line 8: 'vColr' : undeclared identifier/.test(ce.message),
    'plain-language headline',
  );
  ok(ce.message.includes('8 | o = vec4(vColr * uA, 1.0);'), 'the headline quotes the failing line');
  ok(ce.rawLog === gl.getShaderInfoLog(fs), "the driver's raw log is attached unchanged");
  ok(ce.entries.length === 2 && ce.entries.every((e) => e.line === 8), 'every located log line is parsed');
  ok(
    logged.some((l) => l.includes('cube.fs') && l.includes('--- driver log ---')),
    'the explained error is logged with the raw log',
  );
  ok(gl.getShaderParameter(fs, gl.COMPILE_STATUS) === false, "the host's own status query answers as before");
  // and the failed fragment shader makes the link fail — explained as the cause.
  const le = errs.find((e) => e.kind === 'link');
  ok(
    le && /cause: fragment shader "cube\.fs" did not compile/.test(le.message),
    'a link after a failed compile names the uncompiled shader as the cause',
  );
  ok(errs.length === 2, 'one compile error + one link error, no duplicates (eager check + host query)');
  insp.dispose();
}

// 1b. A missing ';' is reported on the next line — the explainer points back.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, shaders: { logErrors: false } });
  const s = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(s, FS_SEMI);
  gl.compileShader(s);
  const e = insp.shaderErrors()[0];
  ok(e && e.shader === 'semi.fs' && e.line === 8, 'the syntax error is reported where the driver stopped (line 8)');
  ok(/check line 7 too: float x = 1\.0/.test(e.message), 'and the explainer points at the line before (the missing ;)');
  insp.dispose();
}

// 1c. A link failure: both declarations named, by shader and line.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, shaders: { logErrors: false } });
  const { prog } = build(gl, VS, FS_MISMATCH);
  insp.nameProgram(prog, 'cube');
  const errs = insp.shaderErrors();
  ok(errs.length === 1 && errs[0].kind === 'link', 'a varying type mismatch produces one explained link error');
  const e = errs[0];
  ok(
    /Program "program #\d+ \(cube\.vs \+ cube\.fs\)" \(vertex "cube\.vs" \+ fragment "cube\.fs"\) failed to link: Types of varying 'vColor' differ/.test(
      e.message,
    ),
    `link headline names the program and both shaders (${e.message.split('\n')[0]})`,
  );
  const vsLine = e.related.find((r) => r.shaderKind === 'vertex');
  const fsLine = e.related.find((r) => r.shaderKind === 'fragment');
  ok(vsLine && vsLine.line === 5 && vsLine.text === 'out vec3 vColor;', 'the vertex declaration is named (line 5)');
  ok(fsLine && fsLine.line === 5 && fsLine.text === 'in vec4 vColor;', 'the fragment declaration is named (line 5)');
  ok(e.line === 5 && e.shader === 'cube.vs', 'the error points at the first named declaration');
  insp.dispose();
}

// 1d. Passive checks ask nothing; they explain when the HOST asks.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, shaders: { checks: 'passive', logErrors: false } });
  const s = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(s, FS_UNDECLARED);
  gl.compileShader(s);
  ok(
    gl.calls.getShaderParameter === 0 && insp.shaderErrors().length === 0,
    'passive: no status query of its own, nothing reported yet',
  );
  ok(gl.getShaderParameter(s, gl.COMPILE_STATUS) === false, 'passive: the host query answers false');
  gl.getShaderParameter(s, gl.COMPILE_STATUS);
  ok(
    insp.shaderErrors().length === 1 && insp.shaderErrors()[0].line === 8,
    'passive: the host query produces one explained error (asked twice, reported once)',
  );
  insp.dispose();
}

// 1e. shaders:false / the no-op inspector explain nothing.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, shaders: false });
  build(gl, VS, FS_UNDECLARED);
  ok(insp.shaderErrors().length === 0 && insp.shaderWarnings().length === 0, 'shaders:false: no errors, no warnings');
  ok(gl.calls.getShaderParameter === 0, 'shaders:false: no status queries');
  insp.dispose();
  const noop = createNoopInspector();
  ok(noop.shaderErrors().length === 0 && noop.reloadShader(1, '').ok === false, 'the production no-op does nothing');
}

// 1f. The pure parser: ANGLE, Mesa and generic formats; summaries skipped.
{
  const angle = parseInfoLog(
    "ERROR: 0:6: 'vColr' : undeclared identifier\nERROR: 0:8: '}' : syntax error\nERROR: 2 compilation errors.  No code generated.\n",
  );
  ok(angle.length === 2 && angle[0].line === 6 && angle[1].line === 8, 'ANGLE lines parsed, the summary skipped');
  const mesa = parseInfoLog(
    "0:6(12): error: `vColr' undeclared\n0:6(12): error: cannot construct `vec4' from a non-numeric data type\n",
  );
  ok(mesa.length === 2 && mesa[0].line === 6 && mesa[0].column === 12, 'Mesa lines parsed with their column');
  const warn = parseInfoLog('WARNING: 0:3: extension not supported\n');
  ok(warn[0].severity === 'warning', 'driver warnings are kept as warnings');
  const none = explainCompileFailure({
    name: 'x',
    kind: 'vertex',
    source: 'void main(){}',
    log: 'internal compiler error',
  });
  ok(
    none.line === null && /names no line/.test(none.message) && none.rawLog === 'internal compiler error',
    'an unlocated log says so and still carries the raw log',
  );
  const link = explainLinkFailure({ program: 'p', shaders: [], log: '' });
  ok(/empty log/.test(link.message), 'an empty link log is said, not invented');
}

// =========================================================================
// 2. Live reload.
// =========================================================================

const FS_RED = FS.replace('o = vec4(vColor * uA, 1.0);', 'o = vec4(1.0, 0.0, 0.0, uA);');

// 2a. Off by default: refused, nothing wrapped.
{
  const gl = makeFakeGl();
  const before = gl.uniform1f;
  const insp = createInspector(gl, { toggleKey: null, capture: false });
  ok(gl.uniform1f === before, 'liveReload off: the uniform setters are not wrapped');
  const { fs } = build(gl, VS, FS);
  const r = insp.reloadShader(fs, FS_RED);
  ok(!r.ok && /live reload is off/.test(r.reason), 'liveReload off: reloadShader refuses and says how to turn it on');
  ok(fs.src === FS, 'liveReload off: the shader is untouched');
  insp.dispose();
}

// 2b. A reload swaps the source and re-links; cached locations and uniform
// values survive; the capture sees the new source.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, liveReload: true, shaders: { logErrors: false } });
  const { fs, prog } = build(gl, VS, FS);
  gl.useProgram(prog);
  const uA = gl.getUniformLocation(prog, 'uA'); // the host caches it, like every host
  gl.uniform1f(uA, 0.5);
  const genBefore = prog.gen;
  const r = insp.reloadShader('cube.fs', FS_RED);
  ok(
    r.ok && r.shader === 'cube.fs' && r.relinked.length === 1,
    `reload by name: ok, one program re-linked (${r.reason ?? ''})`,
  );
  ok(fs.src === FS_RED && fs.compiled, 'the live shader object holds the new source, compiled');
  ok(prog.gen === genBefore + 1 && prog.linked, 'the program re-linked once');
  ok(prog.values.uA === 0.5, 'the last uniform value was replayed into the re-linked program');
  gl.errors.length = 0;
  gl.uniform1f(uA, 0.75); // the host's STALE location, as it would be after any reload
  ok(
    gl.errors.length === 0 && prog.values.uA === 0.75,
    "the host's cached location keeps working after the reload (forwarded, no INVALID_OPERATION)",
  );
  insp.requestCapture();
  insp.beginFrame();
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  insp.endFrame();
  const draw = insp.lastCapture().calls.find((c) => c.draw);
  ok(
    draw.draw.program.shaders.find((s) => s.type === 'fragment').source === FS_RED,
    'the frame capture shows the reloaded source (one registry)',
  );
  ok(insp.listShaders().find((s) => s.name === 'cube.fs').source === FS_RED, 'listShaders reflects the reload');
  // by registry id too
  const id = insp.listShaders().find((s) => s.name === 'cube.fs').id;
  ok(insp.reloadShader(id, FS).ok && fs.src === FS, 'reload by registry id');
  insp.dispose();
}

// 2c. A broken edit is refused; the running program keeps its old source.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, liveReload: true, shaders: { logErrors: false } });
  const { fs, prog } = build(gl, VS, FS);
  const gen = prog.gen;
  const r = insp.reloadShader(fs, FS_UNDECLARED);
  ok(
    !r.ok && r.error && r.error.kind === 'compile' && r.error.line === 8,
    'a broken edit: refused with the explained compile error (line 8)',
  );
  ok(
    fs.src === FS && fs.compiled && prog.gen === gen && prog.linked,
    'a broken edit: the live shader and program are untouched',
  );
  ok(
    insp.shaderErrors().some((e) => e.line === 8),
    'a broken edit: the error is in shaderErrors() too',
  );
  const r2 = insp.reloadShader(fs, FS_MISMATCH);
  ok(
    !r2.ok && r2.error.kind === 'link' && r2.error.related.length === 2,
    'an edit that compiles but cannot link: refused with the explained link error',
  );
  ok(fs.src === FS && prog.gen === gen, 'an edit that cannot link: nothing changed');
  ok(!insp.reloadShader('nope.fs', FS).ok, 'an unknown shader is refused');
  insp.dispose();
}

// 2d. The HOST's own relink is not masked: its stale location fails as it would.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, liveReload: true, shaders: { logErrors: false } });
  const { prog } = build(gl, VS, FS);
  gl.useProgram(prog);
  const uA = gl.getUniformLocation(prog, 'uA');
  gl.linkProgram(prog); // host relinks by itself
  gl.errors.length = 0;
  gl.uniform1f(uA, 0.3);
  ok(
    gl.errors[0] === INVALID_OPERATION,
    "a host's own relink: its stale location fails exactly as without the inspector",
  );
  insp.dispose();
}

// 2e. An attribute that moves under a cached location is named in the notes.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, liveReload: true, shaders: { logErrors: false } });
  const { vs, prog } = build(gl, VS, FS);
  ok(gl.getAttribLocation(prog, 'aCol') === 1, 'aCol starts at location 1');
  const swapped = VS.replace('in vec3 aPos;\nin vec3 aCol;', 'in vec3 aCol;\nin vec3 aPos;');
  const r = insp.reloadShader(vs, swapped);
  ok(
    r.ok && r.notes.some((n) => /attribute aCol moved from location 1 to 0/.test(n)),
    'the moved attribute is reported in the reload notes',
  );
  insp.dispose();
}

// =========================================================================
// 3. Warnings — each fires on a shader with the problem, silent without it.
// =========================================================================

const has = (ws, rule) => ws.filter((w) => w.rule === rule);
const lint = (src, kind = 'fragment') => lintShader(src, { kind, name: 't.glsl' });

// 3a. highp-unneeded
{
  const plain =
    'precision highp float;\nuniform sampler2D uTex;\nin vec2 vUv;\nout vec4 o;\nvoid main(){ o = texture(uTex, vUv); }';
  const w = has(lint(plain), 'highp-unneeded');
  ok(
    w.length === 1 && w[0].line === 1 && w[0].shader === 't.glsl',
    'highp-unneeded fires on a colour-only fragment shader, at the precision line',
  );
  ok(
    has(lint(plain.replace('precision highp', 'precision mediump')), 'highp-unneeded').length === 0,
    'highp-unneeded silent on mediump',
  );
  ok(
    has(lint(plain.replace('texture(uTex, vUv)', 'vec4(gl_FragCoord.xy, 0.0, 1.0)')), 'highp-unneeded').length === 0,
    'highp-unneeded silent when gl_FragCoord is used',
  );
  const hash = plain.replace('texture(uTex, vUv)', 'vec4(fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453))');
  ok(has(lint(hash), 'highp-unneeded').length === 0, 'highp-unneeded silent with a hash constant (43758.5453 ≥ 2048)');
  ok(
    has(lint(plain.replace('texture(uTex, vUv)', 'texelFetch(uTex, ivec2(vUv), 0)')), 'highp-unneeded').length === 0,
    'highp-unneeded silent with texel addressing',
  );
  ok(
    has(
      lint('precision highp float;\nin vec3 a;\nvoid main(){ gl_Position = vec4(a, 1.0); }', 'vertex'),
      'highp-unneeded',
    ).length === 0,
    'highp-unneeded never fires on a vertex shader',
  );
  ok(
    has(
      lint('// precision highp float;\nprecision mediump float;\nout vec4 o;\nvoid main(){ o = vec4(1.0); }'),
      'highp-unneeded',
    ).length === 0,
    'a commented-out precision line is ignored',
  );
}

// 3b. sample-in-loop
{
  const blur = `precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
const int TAPS = 9;
void main(){
  vec4 c = vec4(0.0);
  for (int i = 0; i < TAPS; i++) {
    c += texture(uTex, vUv + vec2(float(i) * 0.01, 0.0));
  }
  o = c / float(TAPS);
}`;
  const w = has(lint(blur), 'sample-in-loop');
  ok(w.length === 1 && w[0].line === 9, 'sample-in-loop fires at the sample line (9)');
  ok(
    /inside a loop \(line 8\) — 9 samples per pixel/.test(w[0].message),
    `sample-in-loop resolves the const bound: 9 per pixel (${w[0].message})`,
  );
  const nested = `precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main(){
  vec4 c = vec4(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; ++x)
      c += texture(uTex, vUv + vec2(x, y) * 0.01);
  o = c;
}`;
  const wn = has(lint(nested), 'sample-in-loop');
  ok(
    wn.length === 1 && wn[0].line === 9 && /9 samples per pixel/.test(wn[0].message),
    'nested brace-less loops multiply: 3 × 3 = 9',
  );
  const unknown = blur.replace('i < TAPS', 'i < uCount').replace('const int TAPS = 9;', 'uniform int uCount;');
  ok(
    /not a constant/.test(has(lint(unknown), 'sample-in-loop')[0].message),
    'a non-constant bound is said, not guessed',
  );
  const single =
    'precision mediump float;\nuniform sampler2D uTex;\nin vec2 vUv;\nout vec4 o;\nvoid main(){ for (int i = 0; i < 4; i++) { o += vec4(0.1); } o += texture(uTex, vUv); }';
  ok(has(lint(single), 'sample-in-loop').length === 0, 'sample-in-loop silent when the sample is outside the loop');
}

// 3c. sample-in-branch
{
  const branchy = `precision mediump float;
uniform sampler2D uTex;
uniform float uMode;
in vec2 vUv;
out vec4 o;
void main(){
  o = vec4(0.0);
  if (vUv.x > 0.5) {
    o = texture(uTex, vUv);
  } else {
    o = texture(uTex, vUv * 2.0);
  }
}`;
  const w = has(lint(branchy), 'sample-in-branch');
  ok(
    w.length === 2 && w[0].line === 9 && w[1].line === 11,
    'sample-in-branch fires in the if AND the else of a per-pixel condition',
  );
  ok(/if at line 8: vUv\.x > 0\.5/.test(w[0].message), 'the warning names the branch and its condition');
  ok(
    has(lint(branchy.replace(/texture\(uTex, vUv( \* 2\.0)?\)/g, 'textureLod(uTex, vUv, 0.0)')), 'sample-in-branch')
      .length === 0,
    'silent with textureLod (explicit LOD)',
  );
  ok(
    has(lint(branchy.replace('vUv.x > 0.5', 'uMode > 0.5')), 'sample-in-branch').length === 0,
    'silent when the condition reads only uniforms',
  );
  const counter =
    'precision mediump float;\nuniform sampler2D uTex;\nin vec2 vUv;\nout vec4 o;\nvoid main(){\n  for (int i = 0; i < 4; i++) {\n    if (i > 1) o += texture(uTex, vUv);\n  }\n}';
  ok(has(lint(counter), 'sample-in-branch').length === 0, 'silent when the condition is a constant-bound loop counter');
  ok(
    has(
      lint(
        'precision mediump float;\nuniform sampler2D uTex;\nin vec2 vUv;\nout vec4 o;\nvoid main(){ o = texture(uTex, vUv); if (vUv.x > 0.5) o *= 0.5; }',
      ),
      'sample-in-branch',
    ).length === 0,
    'silent when the sample is outside the branch',
  );
}

// 3d. unused-uniform
{
  const src =
    'precision mediump float;\nuniform float uUsed, uSpare;\nuniform vec4 uTint;\nout vec4 o;\nvoid main(){ o = uTint * uUsed; }';
  const w = has(lint(src), 'unused-uniform');
  ok(
    w.length === 1 && /uSpare/.test(w[0].message) && w[0].line === 2,
    'unused-uniform fires for the one unused name in a multi-name declaration (line 2)',
  );
  ok(
    has(lint(src.replace('uTint * uUsed', 'uTint * uUsed * uSpare')), 'unused-uniform').length === 0,
    'unused-uniform silent when every uniform is used',
  );
  ok(
    has(
      lint('precision mediump float;\n// uniform float uOld;\nout vec4 o;\nvoid main(){ o = vec4(1.0); }'),
      'unused-uniform',
    ).length === 0,
    'a commented-out uniform is not a declaration',
  );
}

// 3e. Through the live inspector: named shaders, current source, refreshed on reload.
{
  const gl = makeFakeGl();
  const insp = createInspector(gl, { toggleKey: null, liveReload: true, shaders: { logErrors: false } });
  const FS_HIGHP = FS.replace('precision mediump float;', 'precision highp float;');
  const { fs } = build(gl, VS, FS_HIGHP);
  const w = insp.shaderWarnings();
  ok(
    w.length === 1 && w[0].rule === 'highp-unneeded' && w[0].shader === 'cube.fs' && w[0].line === 3,
    'the inspector names the shader and line (cube.fs line 3)',
  );
  ok(insp.reloadShader(fs, FS).ok && insp.shaderWarnings().length === 0, 'a reload that fixes it clears the warning');
  insp.nameShader(fs, 'renamed.fs');
  ok(
    insp.reloadShader('renamed.fs', FS_HIGHP).ok && insp.shaderWarnings()[0].shader === 'renamed.fs',
    'nameShader renames it everywhere',
  );
  insp.dispose();
}

console.error = realError;
console.log(`gl-inspector shader selfcheck: ${checks} checks ok`);
