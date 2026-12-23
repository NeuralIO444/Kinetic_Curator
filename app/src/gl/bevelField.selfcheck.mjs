// bevelField.selfcheck.mjs — #2797: the bevel's distance field and the light's edges.
//   A maths    the jump flood against a brute-force distance on a circle, a square, a star and a thin line; a pale fill
//              under a solid line; the three profiles only ever rise toward the face, and the face is flat
//   B light    SOFT carries nothing; an edge rides the sun as shares; a change melts, and a change of mind from there
//   C browser  (skipped with no Playwright browser) the GPU's field is the CPU twin's, across a tile seam too; the real
//              renderer draws SOFT exactly as before, and the others differently
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bevelDistance, bevelSlope, BEVEL_REACH, BEVEL_TILE } from './bevelField.mjs';
import { createSwitchEase } from './switchEase.mjs';
import { sanitizeLight, contractLight, LIGHT_DEFAULT, LIGHT_EDGES } from '../data/light.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};

// ---- A: maths
const S = 96;
const draw = (inside) => {
  // 4 x 4 samples a texel: the antialiasing a raster has
  const a = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++)
      for (let k = 0; k < 16; k++) a[y * S + x] += inside(x + ((k % 4) + 0.5) / 4, y + ((k >> 2) + 0.5) / 4) / 16;
  return a;
};
const star = (x, y) => {
  const t = Math.atan2(y - 48, x - 48);
  return Math.hypot(x - 48, y - 48) < 30 + 12 * Math.cos(5 * t) ? 1 : 0;
};
const SHAPES = {
  circle: (x, y) => (Math.hypot(x - 48, y - 48) < 40 ? 1 : 0),
  square: (x, y) => (Math.abs(x - 48) < 30.3 && Math.abs(y - 48) < 30.3 ? 1 : 0),
  star,
  'thin line': (x, y) => (Math.abs((x - 48) * 0.6 - (y - 48) * 0.8) < 2.5 && Math.abs(x - 48) < 40 ? 1 : 0),
};
for (const [name, inside] of Object.entries(SHAPES)) {
  const field = bevelDistance(draw(inside), S, S);
  // brute force: the nearest point outside the drawing itself, on a grid of half texels
  const outside = [];
  for (let y = 0; y < S; y += 0.5) for (let x = 0; x < S; x += 0.5) if (!inside(x, y)) outside.push([x, y]);
  let worst = 0;
  for (let y = 1; y < S - 1; y += 3) {
    for (let x = 1; x < S - 1; x += 3) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      let true_ = BEVEL_REACH;
      for (const [ox, oy] of outside) true_ = Math.min(true_, Math.hypot(ox - x - 0.5, oy - y - 0.5));
      worst = Math.max(worst, Math.abs(field[y * S + x] - true_));
    }
  }
  assert.ok(worst <= 1, `${name}: ${worst.toFixed(2)} texels off`);
}
ok('the flood is within a texel of the true distance on a circle, a square, a star and a thin line');
{
  // a pale fill with a solid bar across it: the bar has its own edge
  const pale = Float32Array.from({ length: S * S }, (_, i) => {
    const [x, y] = [i % S, Math.floor(i / S)];
    if (x < 8 || y < 8 || x >= 88 || y >= 88) return 0;
    return y >= 40 && y < 56 ? 1 : 0.3;
  });
  const field = bevelDistance(pale, S, S);
  assert.ok(Math.abs(field[47 * S + 48] - 7.5) < 1, 'half the bar in');
  assert.ok(field[41 * S + 48] < 3, 'the bar slopes at its own edge');
  assert.ok(field[24 * S + 48] > 10, 'and the fill is a face');
  ok('a solid line over a pale fill has an edge of its own');
}
for (const edge of LIGHT_EDGES.slice(1)) {
  for (let i = 0; i <= 100; i++) assert.ok(bevelSlope(edge, i / 100) >= 0, `${edge} never falls`);
  assert.equal(bevelSlope(edge, 1), 0, `${edge}: the face is exactly flat`);
  assert.equal(bevelSlope(edge, 3), 0);
  assert.ok(bevelSlope(edge, 0.4) > 0.5, `${edge}: the edge slopes`);
}
ok('every profile rises toward the face, and the face is exactly flat');

// ---- B: the light
{
  const sun = (edge) => ({ ...LIGHT_DEFAULT, ...(edge ? { edge } : {}) });
  for (const none of [undefined, 'soft', 'bevelled', 7]) assert.ok(!('edge' in sanitizeLight(sun(none))), `${none}`);
  assert.ok(!('edges' in contractLight(sun(), null)), 'SOFT carries nothing: an old light hashes as it did');
  assert.deepEqual(contractLight(sun('round'), null).edges, [0, 1, 0, 0]);
  assert.deepEqual(contractLight(sun('ogee'), null).edges, [0, 0, 0, 1]);
  const ease = createSwitchEase();
  const soft = sun();
  const round = sun('round');
  const edges = (raw) => contractLight(ease.light(raw), null).edges ?? [1, 0, 0, 0];
  let was = edges(soft);
  const steps = [];
  const run = (raw, frames) => {
    for (let i = 0; i < frames; i++) {
      const now = edges(raw);
      assert.ok(Math.abs(now.reduce((a, b) => a + b) - 1) < 1e-9, 'the shares are always one whole');
      steps.push(Math.max(...now.map((v, k) => Math.abs(v - was[k]))));
      was = now;
      ease.advance(1 / 60);
    }
  };
  run(round, 20);
  assert.ok(was[0] > 0 && was[1] > 0, 'partway: both');
  run(soft, 7); // a change of mind
  run(sun('chamfer'), 200);
  assert.deepEqual(was, [0, 0, 1, 0], 'it lands on the last one asked for');
  assert.ok(Math.max(...steps) < 0.15, `no frame jumps (${Math.max(...steps).toFixed(3)})`);
  ok('an edge comes on smoothly, and a change of mind starts from what shows');
}

// ---- C: the GPU
let browser = null;
try {
  const { chromium } = await import('playwright');
  browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
} catch (e) {
  if (!/Executable doesn't exist|Cannot find (package|module) 'playwright'/.test(String(e?.message || e))) throw e;
}
if (browser) {
  try {
    const page = await browser.newPage();
    const src = readFileSync(new URL('./bevelField.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');
    // The star, set across the first tile's right-hand seam.
    const [w, h, ox] = [BEVEL_TILE + S, S, BEVEL_TILE - 48];
    const alpha = Array.from(draw(star), (v) => Math.round(v * 255));
    const got = await page.evaluate(
      ({ src, alpha, S, w, h, ox }) => {
        const createBevelField = new Function(`${src}\nreturn createBevelField;`)();
        const gl = document.createElement('canvas').getContext('webgl2');
        gl.getExtension('EXT_color_buffer_float');
        const pixels = new Uint8Array(w * h * 4);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) pixels[(y * w + x + ox) * 4 + 3] = alpha[y * S + x];
        const atlas = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, atlas);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        const shader = (type, text) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, text);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
          return s;
        };
        const field = createBevelField(gl, {
          buildProgram: (def) => {
            const p = gl.createProgram();
            gl.attachShader(
              p,
              shader(
                gl.VERTEX_SHADER,
                '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*2.0-1.0,0.0,1.0);}',
              ),
            );
            gl.attachShader(p, shader(gl.FRAGMENT_SHADER, def.fs));
            gl.linkProgram(p);
            return p;
          },
          drawFullscreen: () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4),
          bindTex: (unit, tex) => {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            return unit;
          },
          sizeOf: () => [w, h],
        });
        const tex = field.of(atlas);
        if (field.of(atlas) !== tex) throw new Error('baked twice');
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const out = new Float32Array((S / 2) * (S / 2) * 4);
        gl.readPixels(ox / 2, 0, S / 2, S / 2, gl.RGBA, gl.FLOAT, out);
        return { error: gl.getError(), field: Array.from(out).filter((_, i) => i % 4 === 0) };
      },
      { src, alpha, S, w, h, ox },
    );
    assert.equal(got.error, 0);
    const cpu = bevelDistance(
      Float32Array.from(alpha, (v) => v / 255),
      S,
      S,
    );
    let worst = 0;
    for (let y = 0; y < S / 2; y++) {
      for (let x = 0; x < S / 2; x++) {
        const at = (i, j) => cpu[(2 * y + j) * S + 2 * x + i];
        const want = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
        worst = Math.max(worst, Math.abs(want - got.field[(y * S) / 2 + x]));
      }
    }
    assert.ok(worst < 0.1, `the GPU's field is the twin's (${worst.toFixed(3)} texels apart)`);
    ok("the GPU's field is the CPU twin's, across a tile seam");
  } finally {
    await browser.close();
  }

  const { renderViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  const { buildSceneContract } = await import('./sceneContract.js');
  try {
    const px = async (light) => {
      const item = {
        assetId: 'geo_hex_01',
        x: 200,
        y: 140,
        scale: 2,
        rotation: 10,
        color: '#aa3355',
        accent: '#ff4444',
      };
      const layer = {
        id: 'A',
        isFx: false,
        items: [{ ...item, alpha: 100, key: 'a', seedOffset: 0 }],
        layoutParams: {},
      };
      const contract = buildSceneContract({
        doc: { seed: 1, light },
        resolvedLayers: [{ ...layer, layer: { id: 'A' } }],
      });
      return (await renderViaGL(contract, { width: 400, height: 280, bg: '#e8e4dc' })).pixels;
    };
    const sun = { ...LIGHT_DEFAULT, bevel: 1 };
    const [soft, asked, round, chamfer] = [
      sun,
      { ...sun, edge: 'soft' },
      { ...sun, edge: 'round' },
      { ...sun, edge: 'chamfer' },
    ];
    const frames = [];
    for (const l of [soft, asked, round, chamfer, soft]) frames.push(Buffer.from(await px(l)));
    assert.ok(frames[0].equals(frames[1]) && frames[0].equals(frames[4]), 'SOFT is the frame it was, before and after');
    assert.ok(!frames[0].equals(frames[2]) && !frames[2].equals(frames[3]), 'ROUND and CHAMFER each draw their own');
    ok('the renderer draws SOFT as before, and each edge its own way');
  } finally {
    await closeGlDriver();
  }
}
console.log(`bevelField.selfcheck: ${n} checks passed${browser ? '' : ' (browser section skipped)'}`);
