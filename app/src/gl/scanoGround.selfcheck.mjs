// scanoGround.selfcheck.mjs — #2957: SLIT SCAN stands on the scene's own ground.
//
// The defect: the ring was fed the marks over nothing, the way ACCUM is fed, and ACCUM paints the paper itself while the
// slit-scan does not. So SLIT SCAN showed every palette on black, BG WHITE too, and a boot roll that dealt it failed
// stillBakeWait with a field of 0,0,0. A saved still had the ground all along (stills render the plain frame).
//
//   A source    the ring is fed the frame's own transparency
//   B browser   (skipped when no Playwright browser is present) the built app, one pinned scene: the field colour with
//               SLIT SCAN on is the field colour with it off, under the palette, on WHITE, and on nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDist } from '../../scripts/buildDist.mjs';
import { STYLE_LOOKS } from '../data/styleLooks.js';
import { SCANO_KEYS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---- A: source pin
ok('the ring is fed the picture with its ground', () => {
  const src = readFileSync(path.join(APP, 'src', 'gl', 'liveLoop.mjs'), 'utf8');
  const step = src.indexOf('scanoObj.step(');
  const feed = src.slice(src.lastIndexOf('renderMixedFrame(', step), step);
  assert.ok(step > 0 && feed.startsWith('renderMixedFrame(payload, transparent, mix)'), feed.slice(0, 60));
});

// ---- B: browser (built app)
let skipped = false;
let chromium = null;
try {
  ({ chromium } = await import('playwright'));
  const probe = await chromium
    .launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    .catch((e) => {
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

if (!skipped) {
  // Always build: the pin tests the current tree, not whatever dist happens to lie around.
  buildDist(APP); // #2911: bounded (3 min), retried once, named — scripts/buildDist.mjs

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
  const browser = await chromium.launch({
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /frame error|scanography fault/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('kc:first-run-seen', '1');
    window.__KC_EXPOSE_STORE = true;
    window.__KC_GOVERNOR_OFF = true; // the tier-1 shed stands the slit-scan down
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('!!window.__kcStore && !!window.__KC_UI__ && !!window.__kcStill', null, {
    timeout: 60000,
  });
  // the field: the commonest cell colour of the presented picture, after `frames` counted frames
  const field = (frames, arm) =>
    page.evaluate(
      async ({ frames, arm, keys }) => {
        const set = window.__kcStore.setState;
        set((s) => {
          const layoutParams = { ...s.layoutParams, ...arm };
          if (!arm) for (const k of keys) delete layoutParams[k];
          return { layoutParams };
        });
        await window.__kcStill(frames);
        const { grid } = window.__kcPresentedGrid(32);
        const seen = {};
        for (let i = 0; i < grid.length; i += 3) {
          const k = grid
            .slice(i, i + 3)
            .map(Math.round)
            .join(',');
          seen[k] = (seen[k] || 0) + 1;
        }
        const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0][0];
        return top.split(',').map(Number);
      },
      { frames, arm, keys: SCANO_KEYS },
    );
  const cycleBg = async (want) => {
    await page.evaluate(() => window.__KC_UI__.act('canvas.bg'));
    await page.waitForFunction((w) => window.__kcStore.getState().canvasBg === w, want, { timeout: 60000 });
  };
  const look = STYLE_LOOKS.find((l) => l.id === 'slit-scan').params;
  const arm = Object.fromEntries(SCANO_KEYS.map((k) => [k, look[k]]));
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 12); // the ground breathes a little frame to frame

  try {
    await page.evaluate(() => {
      const s = window.__kcStore.getState();
      s.setPaletteId('bone-dust');
      window.__kcStore.setState((now) => ({ layoutParams: { ...now.layoutParams, mode: 'grid', count: 40 } }));
    });
    const grounds = [];
    for (const bg of ['palette', 'transparent', 'white']) {
      if (bg !== 'palette') await cycleBg(bg);
      const plain = await field(bg === 'palette' ? 150 : 6, null); // the palette's own MIX runs out first
      const scan = await field(20, arm); // longer than the ring
      grounds.push({ bg, plain, scan });
    }
    for (const { bg, plain, scan } of grounds)
      ok(`${bg}: SLIT SCAN stands on ${plain}`, () =>
        assert.ok(near(plain, scan), `plain ${plain}, SLIT SCAN ${scan}`),
      );
    ok('the three grounds are three different grounds', () => {
      assert.ok(Math.min(...grounds[0].plain) > 150, `BONE DUST is light: ${grounds[0].plain}`);
      assert.ok(Math.min(...grounds[2].plain) > 195, `WHITE is light: ${grounds[2].plain}`);
      assert.deepEqual(grounds[1].plain, [0, 0, 0], 'nothing behind the marks reads 0');
    });
    ok('no frame errors', () => assert.deepEqual(errors, []));
  } finally {
    await browser.close();
    server.close();
  }
}

console.log(`scanoGround.selfcheck: ok (${n} checks${skipped ? ', browser skipped' : ''})`);
