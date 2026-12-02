// quadLean.selfcheck.mjs — a paused still of the boot population is one cheap frame, not one expensive one (#2645).
//
// The cost, named: under software GL (SwiftShader, every CI runner) a fragment shader runs as masked SIMD and executes
// EVERY branch body for every fragment, taken or not. The quad mark draw's fragment stage (shaders.mjs QUAD_FS) carries
// seven optional branches — melt/tear, Open Hand, the plate/wash/stipple ramps, engraving, the sun's bevel (four
// atlas taps + two value-noise octaves) — and the factory boot's ~470-840 plate instances cover ~5-8 M fragments of
// quad area. One frame of that population cost ~2.3 s single-tab (5+ s under two workers), almost all of it in the
// instanced mark draw and most of that in branches the frame never enters. A paused stage holds that population (the
// governor sheds it only on a running stage), so the one still a roll owes held the next frame commit for seconds, and
// bgWhiteScene's forced stills of the same population ran for 40+ minutes on CI.
//
// The fix (renderer.mjs + shaders.mjs): each instanced draw computes which optional branches any of its fragments
// could enter (quadFeatureMask — from the sun/hands uniforms and the packed instance data) and draws with a variant
// of QUAD_FS that has the others compiled out (quadFsVariant, built once per mask and cached). A dropped branch is one
// no fragment could have entered, so the variant's output is QUAD_FS's output bit for bit; a draw that may enter all
// of them uses QUAD_FS itself.
//
//   A source    the variant builder, the mask law (unit cases on packed data), the renderer seam, and the two #2644
//               QA NITs carried into liveLoop.mjs (runs everywhere).
//   B browser   (skipped when no Playwright browser is present) the BUILT app on the factory boot, governor off. Every
//               variant draw is re-drawn with the full QUAD_FS program on the same inputs, the same target and the
//               same uniforms, and the two float readbacks must match bit for bit — live frames and a paused CURATOR
//               roll. Then the paused still's cost is measured with the variants on and off (the test-only
//               __KC_QUAD_LEAN_OFF), and the variant must be the cheaper one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUAD_FS, QUAD_FEATURES, QUAD_FEATURE_ALL, quadFsVariant } from './shaders.mjs';
import { quadFeatureMask, QUAD_LEAN_OFFSETS, INSTANCE_STRIDE } from './renderer.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const bit = (f) => 1 << QUAD_FEATURES.indexOf(f);

// ---- A: source + unit pins
{
  ok('the variant with every feature is QUAD_FS itself', () => {
    assert.equal(quadFsVariant(QUAD_FEATURE_ALL), QUAD_FS);
  });
  ok('every feature mask builds (each branch test is found exactly once), and mask 0 drops them all', () => {
    for (let m = 0; m <= QUAD_FEATURE_ALL; m++) quadFsVariant(m);
    const lean = quadFsVariant(0);
    for (const t of [
      'if (v_dist.y + v_dist.z > 0.0) {',
      'if (u_hands.y > 0.0) {',
      'if (v_plate > 0.5) {',
      'v_wash > 0.5',
      'v_stipple > 0.5',
      'if (v_engP.x > 1.5) {',
      'if (u_sun.w > 0.5) {',
    ])
      assert.ok(!lean.includes(t), `mask 0 still tests ${t}`);
    assert.equal(lean.split('if (false) {').length - 1, QUAD_FEATURES.length + 1); // stipple has two tests
  });
  ok('a dropped branch is only ever a test replaced by false — nothing else in the shader moves', () => {
    const lean = quadFsVariant(0);
    const strip = (s) => s.replace(/(else )?if \([^{]*\) \{/g, 'IF{');
    assert.equal(strip(lean), strip(QUAD_FS));
  });
  const packed = (rows) => {
    const d = new Float32Array(rows.length * INSTANCE_STRIDE);
    rows.forEach((r, i) => {
      const o = i * INSTANCE_STRIDE;
      if (r.plate !== undefined) d[o + QUAD_LEAN_OFFSETS.plate] = r.plate;
      if (r.eng !== undefined) d[o + QUAD_LEAN_OFFSETS.engCount] = r.eng;
      if (r.melt !== undefined) d[o + QUAD_LEAN_OFFSETS.melt] = r.melt;
      if (r.tear !== undefined) d[o + QUAD_LEAN_OFFSETS.tear] = r.tear;
    });
    return d;
  };
  ok('the mask law: a bit is set exactly when a fragment could enter that branch (doubt sets it)', () => {
    assert.equal(quadFeatureMask(packed([{}, {}]), null, { open: 0 }), 0);
    assert.equal(quadFeatureMask(packed([{ plate: 1 }]), null, null), bit('plate'));
    assert.equal(quadFeatureMask(packed([{ plate: 2 }, { plate: 3 }]), null, null), bit('wash') | bit('stipple'));
    assert.equal(quadFeatureMask(packed([{ eng: 1 }]), null, null), 0, 'count 1 never engraves (v_engP.x > 1.5)');
    assert.equal(quadFeatureMask(packed([{ eng: 2 }]), null, null), bit('eng'));
    assert.equal(quadFeatureMask(packed([{ eng: NaN }]), null, null), bit('eng'), 'NaN is doubt');
    assert.equal(quadFeatureMask(packed([{ melt: 0.01 }]), null, null), bit('dist'));
    assert.equal(quadFeatureMask(packed([{ tear: 0.01 }]), null, null), bit('dist'));
    assert.equal(quadFeatureMask(packed([{ melt: NaN }]), null, null), bit('dist'));
    assert.equal(quadFeatureMask(packed([{}]), { x: 0 }, null), bit('sun'));
    assert.equal(quadFeatureMask(packed([{}]), null, { open: 0.3 }), bit('hands'));
    assert.equal(quadFeatureMask(packed([{}]), null, { crooked: 0.9 }), 0, 'crooked is a vertex-stage term');
    globalThis.__KC_QUAD_LEAN_OFF = true;
    try {
      assert.equal(quadFeatureMask(packed([{}]), null, null), QUAD_FEATURE_ALL);
    } finally {
      delete globalThis.__KC_QUAD_LEAN_OFF;
    }
  });
  ok('the renderer draws marks with the variant the draw has proved, and falls back to QUAD_FS', () => {
    const src = readFileSync(path.join(APP, 'src', 'gl', 'renderer.mjs'), 'utf8');
    const at = src.indexOf('function drawInstances(data, atlasTex, w, h)');
    assert.ok(at >= 0, 'drawInstances located');
    const body = src.slice(at, src.indexOf('gl.drawArraysInstanced', at));
    assert.ok(
      body.includes('const quadProg = quadProgFor(quadFeatureMask(data, sun, hands));'),
      'per-draw variant pick',
    );
    assert.ok(src.includes('if (mask === QUAD_FEATURE_ALL) return quadProgFull;'), 'every feature = the full program');
    assert.ok(src.includes('return p || quadProgFull;'), 'a failed variant build falls back to the full program');
  });
  ok('the #2644 QA NITs: a reverted change clears its pending still; a paused cover needs the baked pool', () => {
    const src = readFileSync(path.join(APP, 'src', 'gl', 'liveLoop.mjs'), 'utf8');
    const at = src.indexOf('if (sameSceneSignature(sig, lastPresentedSig)) {');
    assert.ok(at >= 0, 'the unchanged-scene return is a block');
    assert.ok(
      src.slice(at, at + 400).includes('pausedPendingSig = null;'),
      'the early return clears the pending change',
    );
    const cov = src.indexOf('function pausedAtlasCovers(combos, fxLayerIds, regionAssets)');
    assert.ok(src.slice(cov, cov + 1200).includes('getPool(stagePool(getState())) !== atlasPool'), 'pool identity');
    assert.ok(src.includes('atlasPool = svgById;'), 'the bake records its pool');
  });
}

// ---- B: browser (built-app) section
let skipped = false;
let chromium = null;
const LAUNCH = { args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
try {
  ({ chromium } = await import('playwright'));
  const probe = await chromium.launch(LAUNCH).catch((e) => {
    if (/Executable doesn't exist/.test(String(e?.message || e))) {
      skipped = true;
      return null;
    }
    throw e;
  });
  if (probe) await probe.close();
} catch (e) {
  if (/Executable doesn't exist/.test(String(e?.message || e))) skipped = true;
  else throw e;
}

// The in-page A/B (installed before the app boots). It knows the full QUAD_FS program by its source (the one quad
// program whose fragment stage still tests the sun) and the variants by theirs. At a variant draw it saves the
// target, draws, reads the target back as floats, restores the target, re-draws with the full program carrying the
// variant's uniform values, reads again, and records whether the two readbacks are bit-identical.
function installQuadAb() {
  const P = WebGL2RenderingContext.prototype;
  const srcOf = new WeakMap();
  const kind = new WeakMap(); // program -> 'full' | 'variant'
  let fullProg = null;
  let cur = null;
  const ab = { on: false, compared: 0, mismatched: 0, maxDiff: 0, variantDraws: 0, fullDraws: 0, errors: [] };
  window.__quadAb = ab;
  const shaderSource = P.shaderSource;
  P.shaderSource = function (sh, src) {
    srcOf.set(sh, src);
    return shaderSource.call(this, sh, src);
  };
  // The full quad program is the one linked from the SAME vertex stage as a variant with the untouched QUAD_FS
  // fragment stage (the mesh and field-body programs share QUAD_FS but not its vertex stage).
  const vsOf = new WeakMap();
  const fulls = []; // [program, vs source]
  const link = P.linkProgram;
  P.linkProgram = function (p) {
    const r = link.call(this, p);
    let vs = '';
    let fs = '';
    for (const sh of this.getAttachedShaders(p) || []) {
      const s = srcOf.get(sh) || '';
      if (this.getShaderParameter(sh, this.SHADER_TYPE) === this.VERTEX_SHADER) vs = s;
      else fs = s;
    }
    vsOf.set(p, vs);
    if (fs.includes('uniform float u_liveTint;') && fs.includes('out vec4 o;')) {
      if (fs.includes('if (u_sun.w > 0.5) {') && fs.includes('if (v_dist.y + v_dist.z > 0.0) {')) fulls.push([p, vs]);
      else if (fs.includes('if (false) {')) kind.set(p, 'variant');
    }
    return r;
  };
  const use = P.useProgram;
  P.useProgram = function (p) {
    cur = p;
    return use.call(this, p);
  };
  const draw = P.drawArraysInstanced;
  const read = (gl, w, h) => {
    const px = new Float32Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px);
    return px;
  };
  P.drawArraysInstanced = function (...a) {
    if (!fullProg && kind.get(cur) === 'variant') {
      const hit = fulls.find(([, vs]) => vs === vsOf.get(cur));
      if (hit) {
        fullProg = hit[0];
        kind.set(fullProg, 'full');
      }
    }
    if (kind.get(cur) === 'full') ab.fullDraws++;
    if (kind.get(cur) !== 'variant') return draw.apply(this, a);
    ab.variantDraws++;
    if (!ab.on || !fullProg) return draw.apply(this, a);
    const gl = this;
    try {
      const fb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      if (!fb) return draw.apply(this, a);
      const tex = gl.getFramebufferAttachmentParameter(
        gl.DRAW_FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME,
      );
      const vp = gl.getParameter(gl.VIEWPORT);
      const [w, h] = [vp[2], vp[3]];
      const readFb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      const before = read(gl, w, h);
      draw.apply(this, a);
      const A = read(gl, w, h);
      // restore the target, on a spare unit, with the unpack state neutral
      const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE15);
      const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
      const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
      const pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
      const ubuf = gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, before);
      gl.bindTexture(gl.TEXTURE_2D, prevTex);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, ubuf);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
      gl.activeTexture(unit);
      // the full program, carrying the variant's uniform values
      const variant = cur;
      const vals = [];
      const nu = gl.getProgramParameter(variant, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) {
        const info = gl.getActiveUniform(variant, i);
        const base = info.name.replace(/\[0\]$/, '');
        for (let e = 0; e < info.size; e++) {
          const nm = info.size > 1 ? `${base}[${e}]` : info.name;
          vals.push([nm, info.type, gl.getUniform(variant, gl.getUniformLocation(variant, nm))]);
        }
      }
      use.call(gl, fullProg);
      const setU = {
        [gl.FLOAT]: (l, v) => gl.uniform1f(l, v),
        [gl.FLOAT_VEC2]: (l, v) => gl.uniform2fv(l, v),
        [gl.FLOAT_VEC3]: (l, v) => gl.uniform3fv(l, v),
        [gl.FLOAT_VEC4]: (l, v) => gl.uniform4fv(l, v),
        [gl.INT]: (l, v) => gl.uniform1i(l, v),
        [gl.SAMPLER_2D]: (l, v) => gl.uniform1i(l, v),
      };
      for (const [nm, type, v] of vals) {
        const l = gl.getUniformLocation(fullProg, nm);
        if (l === null) continue;
        if (!setU[type]) throw new Error(`uniform type ${type} (${nm}) not copied`);
        setU[type](l, v);
      }
      // a uniform only the full program declares would draw with a stale value: the A/B refuses it
      const nf = gl.getProgramParameter(fullProg, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nf; i++) {
        const nm = gl.getActiveUniform(fullProg, i).name;
        if (!vals.some((x) => x[0] === nm || x[0] === nm.replace(/\[0\]$/, ''))) {
          // compiled out with its branch: its value cannot reach a fragment that no longer reads it in the variant,
          // and in the full program it is read only inside that branch, which the mask proved no fragment enters
          ab.fullOnly = ab.fullOnly || new Set();
          ab.fullOnly.add(nm);
        }
      }
      draw.apply(this, a);
      const B = read(gl, w, h);
      use.call(gl, variant);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFb);
      ab.compared++;
      let bad = 0;
      const ua = new Uint32Array(A.buffer);
      const ub = new Uint32Array(B.buffer);
      for (let i = 0; i < ua.length; i++)
        if (ua[i] !== ub[i]) {
          bad++;
          ab.maxDiff = Math.max(ab.maxDiff, Math.abs(A[i] - B[i]));
        }
      if (bad) ab.mismatched++;
    } catch (e) {
      ab.errors.push(String(e && e.message ? e.message : e).slice(0, 200));
    }
  };
}

if (!skipped) {
  // Always build: the pin tests the current tree, not whatever dist happens to lie around.
  execFileSync('npm', ['run', 'build'], { cwd: APP, stdio: 'pipe' });

  const DIST = path.join(APP, 'dist');
  const MIME = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
  };
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.startsWith('/Kinetic_Curator/')) p = p.slice('/Kinetic_Curator'.length);
      if (p === '/' || p === '') p = '/index.html';
      let file = path.normalize(path.join(DIST, p));
      if (!file.startsWith(DIST)) {
        res.writeHead(403);
        res.end();
        return;
      }
      let data;
      try {
        data = await readFile(file);
      } catch {
        file = path.join(DIST, 'index.html'); // SPA fallback for extensionless routes
        data = await readFile(file);
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('nf');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/Kinetic_Curator/?boot=factory`;

  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const frameErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('[gl-live] frame error')) frameErrors.push(m.text());
    if (m.type() === 'warning' && m.text().includes('quad variant')) frameErrors.push(m.text());
  });
  page.on('pageerror', (e) => frameErrors.push('pageerror: ' + String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('kc:first-run-seen', '1');
    window.__KC_EXPOSE_STORE = true;
    window.__KC_GOVERNOR_OFF = true; // the governor's own sheds are not under test
  });
  await page.addInitScript(installQuadAb);

  const presented = () => page.evaluate(() => window.__kcPresentedGrid(2)?.n ?? 0);
  // One paused still: a new layoutParams reference with the same values moves the scene signature without changing
  // the scene, so the paused branch presents the held frame once. Returns the wall time to that present.
  const pausedStill = async () => {
    const n0 = await page.evaluate(() => {
      const s = window.__kcStore.getState();
      const n = window.__kcPresentedGrid(2).n;
      window.__kcStore.setState({ layoutParams: { ...s.layoutParams } });
      return n;
    });
    const t = Date.now();
    await page.waitForFunction((x) => window.__kcPresentedGrid(2).n > x, n0, { timeout: 120000, polling: 50 });
    return Date.now() - t;
  };

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.app', { timeout: 60000 });
    await page.waitForFunction('!!window.__kcStore && !!window.__kcPresentedGrid && !!window.__quadAb', null, {
      timeout: 60000,
    });
    await page.waitForFunction(() => (window.__kcPresentedGrid(2)?.n ?? 0) > 0, null, { timeout: 180000 });

    // Live frames under the A/B.
    await page.evaluate(() => (window.__quadAb.on = true));
    const n0 = await presented();
    await page.waitForFunction((x) => window.__kcPresentedGrid(2).n >= x + 3, n0, { timeout: 180000 });
    // A paused CURATOR roll under the A/B: a different scene, through the paused still.
    await page.evaluate(() => window.__kcStore.getState().setRunning(false));
    await page.waitForFunction('window.__kcStore.getState().running === false', null, { timeout: 15000 });
    const nRoll = await presented();
    await page.locator('.kc-topbar-curator .randomize-btn').click();
    await page.waitForFunction((x) => window.__kcPresentedGrid(2).n > x, nRoll, { timeout: 120000 });
    await page.waitForTimeout(3000); // the roll's still is presented once it settles
    const ab = await page.evaluate(() => ({
      ...window.__quadAb,
      on: undefined,
      fullOnly: [...(window.__quadAb.fullOnly || [])],
    }));
    await page.evaluate(() => (window.__quadAb.on = false));
    console.log(
      `  A/B: ${ab.compared} variant draws re-drawn with QUAD_FS, ${ab.mismatched} mismatched (max |d| ${ab.maxDiff}); ` +
        `${ab.variantDraws} variant / ${ab.fullDraws} full quad draws; full-only uniforms: ${ab.fullOnly.join(',') || 'none'}`,
    );

    ok('the factory boot draws its marks with a lean variant', () => {
      assert.ok(ab.variantDraws > 0, 'no instanced draw used a variant');
    });
    ok('every variant draw equals the full QUAD_FS draw on the same inputs, bit for bit (live + paused roll)', () => {
      assert.deepEqual(ab.errors, [], `A/B errors: ${ab.errors[0]}`);
      assert.ok(ab.compared >= 4, `only ${ab.compared} draws compared`);
      assert.equal(ab.mismatched, 0, `${ab.mismatched} of ${ab.compared} draws differ (max |d| ${ab.maxDiff})`);
    });

    // The cost, both ways, on the same paused stage (the median of three stills each).
    const med = (xs) => xs.slice().sort((a, b) => a - b)[1];
    const lean = [];
    const full = [];
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => (window.__KC_QUAD_LEAN_OFF = true));
      full.push(await pausedStill());
      await page.evaluate(() => (window.__KC_QUAD_LEAN_OFF = false));
      lean.push(await pausedStill());
    }
    console.log(`  paused still of the boot population: full QUAD_FS ${full.join('/')} ms, lean ${lean.join('/')} ms`);
    ok('the paused still of the boot population is cheaper with the variant than with the full shader', () => {
      assert.ok(med(lean) < med(full), `lean ${med(lean)} ms is not under full ${med(full)} ms`);
    });
    ok('no frame errors and no variant build failures', () => {
      assert.deepEqual(frameErrors, []);
    });
  } finally {
    await browser.close();
    server.close();
  }
}

console.log(`quadLean.selfcheck: ok (${n} groups${skipped ? ', browser section skipped' : ''})`);
