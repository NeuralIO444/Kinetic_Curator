#!/usr/bin/env node
// smoke.mjs — the demo page, driven headless on a REAL WebGL2 context
// (Chromium + SwiftShader), proving the shader helpers end to end where the
// package selfcheck can only use a fake context: a real driver's log, a real
// relink, a real cached uniform location, real pixels.
//
//   node demo/smoke.mjs        (from tools/gl-inspector)
//
// Borrows Playwright + its bundled Chromium from app/node_modules (this
// package carries no browser of its own); exits 1 on the first failed check.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.resolve(PKG, '..', '..', 'app');
const DIST = path.join(PKG, 'demo', 'dist');
const appRequire = createRequire(path.join(APP, 'package.json'));
const { chromium } = appRequire('playwright');
const { decodePng } = await import(pathToFileURL(path.join(APP, 'qa', 'png.mjs')).href);

execFileSync('npx', ['vite', 'build', '--config', 'vite.demo.config.ts', '--logLevel', 'error'], {
  cwd: PKG,
  stdio: 'inherit',
});

const server = http.createServer((req, res) => {
  let f = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(DIST) || !existsSync(f)) return void res.writeHead(404).end();
  res.writeHead(200, {
    'content-type': f.endsWith('.js')
      ? 'text/javascript'
      : f.endsWith('.html')
        ? 'text/html'
        : 'application/octet-stream',
  });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

let n = 0;
function ok(cond, label) {
  n++;
  if (!cond) {
    console.error(`FAIL: ${label}`);
    process.exitCode = 1;
    throw new Error(label);
  }
  console.log(`ok ${n} - ${label}`);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
  const consoleErrors = [];
  const consoleAll = [];
  page.on('console', (m) => {
    consoleAll.push(m.text());
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('warn-out')?.textContent !== '…');
  await page.waitForTimeout(500);

  const canvas = page.locator('#gl');
  // The cube's centre pixel, averaged over a small box (it spins: sample twice).
  const centre = async () => {
    const png = decodePng(await canvas.screenshot());
    let r = 0,
      g = 0,
      b = 0,
      k = 0;
    for (let y = png.h / 2 - 20; y < png.h / 2 + 20; y++)
      for (let x = png.w / 2 - 20; x < png.w / 2 + 20; x++) {
        const i = (y * png.w + x) * png.ch;
        r += png.data[i];
        g += png.data[i + 1];
        b += png.data[i + 2];
        k++;
      }
    return { r: r / k, g: g / k, b: b / k, png };
  };
  const text = (id) => page.locator(`#${id}`).textContent();

  const c0 = await centre();
  ok(c0.r + c0.g + c0.b > 60, `the cube renders (centre ${c0.r.toFixed(0)},${c0.g.toFixed(0)},${c0.b.toFixed(0)})`);

  // 3. Warnings on the real demo shader.
  const warn0 = await text('warn-out');
  ok(
    /cube\.fs line 3 \[highp-unneeded\]/.test(warn0),
    'the demo fragment shader gets its highp warning, named and at line 3',
  );

  // 1. Break it → explained error from the REAL driver log; the cube keeps drawing.
  await page.selectOption('#shader-pick', { label: 'cube.fs (fragment)' });
  await page.click('#break');
  await page.click('#reload');
  const err = await text('shader-out');
  ok(
    /Fragment shader "cube\.fs" failed to compile — line 7: 'vUvv' : undeclared identifier/.test(err),
    'a typo: plain-language error naming cube.fs and line 7',
  );
  ok(/\+ 3 more errors on line 7 \(often knock-on/.test(err), 'the knock-on errors are summarised, not repeated');
  ok(/7 \| void main\(\) \{ o = texture\(uTex, vUvv\); \}/.test(err), 'the error quotes the failing line');
  ok(/--- driver log ---\nERROR: 0:7: 'vUvv' : undeclared identifier/.test(err), "the driver's raw log is attached");
  ok(
    consoleErrors.some((t) => t.includes('cube.fs') && t.includes('driver log')),
    'the explained error reaches the console too',
  );
  const c1 = await centre();
  ok(c1.r + c1.g + c1.b > 60, 'after the refused edit the cube still renders (the live program was untouched)');

  // 2. A good edit: tint it red → reload swaps the source, re-links, the cube goes red and keeps spinning.
  await page.selectOption('#shader-pick', { label: 'cube.vs (vertex)' });
  await page.selectOption('#shader-pick', { label: 'cube.fs (fragment)' }); // fresh source back in the editor
  await page.click('#tint');
  await page.click('#reload');
  const ok2 = await text('shader-out');
  ok(
    /✓ reloaded cube\.fs — re-linked program #\d+ \(cube\.vs \+ cube\.fs\)/.test(ok2),
    `reload reports the re-linked program (${ok2.split('\n')[0]})`,
  );
  await page.waitForTimeout(300);
  const c2 = await centre();
  ok(
    c2.r > c2.g * 1.5 && c2.r > c2.b * 1.5,
    `the cube is now red-tinted (${c2.r.toFixed(0)},${c2.g.toFixed(0)},${c2.b.toFixed(0)})`,
  );
  await page.waitForTimeout(700);
  const c3 = await centre();
  let moved = 0;
  for (let i = 0; i < c2.png.data.length; i += 4) if (Math.abs(c2.png.data[i] - c3.png.data[i]) > 24) moved++;
  ok(moved > 500, `the cube keeps spinning on its cached uMvp location after the re-link (${moved} pixels moved)`);
  // Chrome reports a stale location as a console WARNING ("WebGL: INVALID_OPERATION:
  // uniformMatrix4fv: location has been invalidated") — so every message is checked.
  ok(
    !consoleAll.some((t) => /INVALID_OPERATION/.test(t)),
    'no INVALID_OPERATION from a stale location (all console messages checked)',
  );

  // 3 again: a blur edit brings its loop warning, by line and count.
  await page.click('#blur');
  await page.click('#reload');
  const warn1 = await text('warn-out');
  ok(
    /cube\.fs line 10 \[sample-in-loop\][\s\S]*9 samples per pixel/.test(warn1),
    'the 9-tap blur warns sample-in-loop at line 10, 9 per pixel',
  );
  ok(!/highp-unneeded/.test(warn1), 'and the mediump blur no longer gets the highp warning');
  ok(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ')})`);
  console.log(`\ngl-inspector demo smoke: ${n} checks ok`);
} finally {
  await browser.close();
  server.close();
}
