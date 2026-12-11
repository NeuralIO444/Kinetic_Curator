#!/usr/bin/env node
// run.mjs — the capture rig (#2781): one command, a named scene, full-app stills at
// desktop AND phone width, byte-checked across two runs. Dev-only tooling: no app file
// changes, nothing ships.
//
//   npm run capture -- --scene cast-on                 (from tools/gl-inspector)
//   node rig/run.mjs --scene cast-on [options]
//
// Options:
//   --scene NAME       a scene from rig/scenes.mjs (required)
//   --out DIR          where the PNGs go (default: the scene's outDir, else docs/captures-<issue>-<scene>)
//   --once             one run per width instead of two (skips the byte-stability proof)
//   --settle-ms N      paused settle before the still (default 5000, the bench's)
//   --no-build         use app/dist as it is (default: rebuild it first, ~2 s)
//   --dist DIR         capture a different built app (implies --no-build) — diagnostics only
//
// What a capture is, step by step (each step can refuse — see FAILURES in rig/lib/rig.mjs):
//   1. A fresh page booted on the factory scene; the scene's recipe applied through the
//      agent-UI bridge and the fixed-step still run — the bench's own machinery
//      (bench/lib/scenePage.mjs), with its determinism rules.
//   2. The readback must match the recipe, and the scene's own condition must hold at
//      capture time (cast-on: a cast dealt, the Cast list's LEAD / HEROES / MARKS ≥ 1).
//   3. The stage is the LAST PRESENTED FRAME, read through the app's presented-frame path
//      (window.__kcPresentedGrid at one cell per pixel) — never a canvas scrape: a
//      screenshot of a live WebGL canvas can catch it after a clear (measured 2026-12-10:
//      black regions that are not in the presented frame). The frame must be newer than
//      the still, the stage canvas's size, and not a single colour.
//   4. That frame is put back INTO THE PAGE: a 2D canvas cloned from the stage canvas
//      (same attributes, classes and inline style, so the same layout, object-fit and
//      transforms), filled with the presented pixels, replaces the WebGL canvas. Then the
//      page is screenshotted — so DOM overlays, letterboxing and off-screen clipping are
//      the browser's own, exactly as on screen.
//   4b. The app's wall-clock readouts (WALL_CLOCK_READOUTS in rig/lib/rig.mjs: the
//      frame-cost pill, the fps meter) are blanked with visibility:hidden — they measure the
//      capture machine, not the scene, and no two runs can agree on them. Nothing is
//      replaced or faked; the report lists every blanked selector and how many it matched.
//   5. Every width runs twice in fresh contexts; both runs must produce the same bytes
//      (the full-app PNG and the stage PNG) or nothing is written.
//
// Exit codes: 0 every capture taken and byte-stable · 1 a capture was refused (the code
// and reason are printed; no file is written for it) · 4 harness error.

import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serveStatic } from '../bench/lib/serve.mjs';
import { openScenePage, loadAndStill, readScene, presentedGrid, presentedFrame } from '../bench/lib/scenePage.mjs';
import { SCENES } from './scenes.mjs';
import {
  WIDTHS,
  WALL_CLOCK_READOUTS,
  captureName,
  stageName,
  RigFailure,
  FAILURES,
  isBlank,
  encodePng,
  pixelDelta,
} from './lib/rig.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.join(REPO, 'app');
const BASE_PATH = '/Kinetic_Curator/';
const appRequire = createRequire(path.join(APP, 'package.json'));
const { decodePng } = await import(pathToFileURL(path.join(APP, 'qa', 'png.mjs')).href);

function parseArgs(argv) {
  const o = { scene: null, out: null, reps: 2, settleMs: 5000, build: true, dist: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--scene') o.scene = next();
    else if (a === '--out') o.out = path.resolve(next());
    else if (a === '--once') o.reps = 1;
    else if (a === '--settle-ms') o.settleMs = Math.max(0, Number(next()) | 0);
    else if (a === '--no-build') o.build = false;
    else if (a === '--dist') {
      o.dist = path.resolve(next());
      o.build = false;
    } else if (a === '--help' || a === '-h') {
      console.log(`scenes: ${Object.keys(SCENES).join(', ')}`);
      process.exit(0);
    } else throw new Error(`unknown option ${a}`);
  }
  if (!o.scene || !SCENES[o.scene]) throw new Error(`--scene is required: one of ${Object.keys(SCENES).join(', ')}`);
  return o;
}

const fail = (code, detail) => {
  throw new RigFailure(code, `${FAILURES[code]} — ${detail}`);
};

/** One capture of `scene` at `width` in a fresh context. Resolves the PNG bytes (full app
 *  and stage) and what was verified; throws RigFailure for anything short of that. */
async function captureOnce(browser, baseUrl, scene, width, opts) {
  const { ctx, page, errors } = await openScenePage(browser, baseUrl, { viewport: width.viewport });
  try {
    const before = await presentedGrid(page, 1);
    const n0 = before ? before.n : 0;
    const timed = await loadAndStill(page, scene.recipe, {
      settleMs: opts.settleMs,
      warmup: scene.warmup,
      frames: scene.frames,
    });
    if (timed.done !== 'ok') fail('STILL_TIMEOUT', `${scene.warmup + scene.frames} frames`);
    const { mismatches, frame0, loaded } = await readScene(page, scene.recipe);
    if (mismatches.length) fail('LOAD_MISMATCH', mismatches.join('; '));
    const expect = scene.expectInPage ? await page.evaluate(scene.expectInPage) : { ok: true };
    if (!expect.ok) fail('EXPECT_FAILED', expect.why);

    const frame = await presentedFrame(page);
    if (!frame) fail('NO_PRESENTED_FRAME', 'window.__kcPresentedGrid returned nothing');
    if (frame.n - n0 < scene.frames)
      fail('NOT_ADVANCED', `presented ${frame.n - n0} frames since the still began, want ≥ ${scene.frames}`);
    if (isBlank(frame))
      fail(
        'BLANK_FRAME',
        `${frame.width}×${frame.height}, every pixel rgb(${frame.rgb[0]},${frame.rgb[1]},${frame.rgb[2]})`,
      );
    const canvasPx = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return c ? [c.width, c.height] : null;
    });
    if (!canvasPx || canvasPx[0] !== frame.width || canvasPx[1] !== frame.height)
      fail(
        'FRAME_SIZE_MISMATCH',
        `frame ${frame.width}×${frame.height}, canvas ${canvasPx ? canvasPx.join('×') : 'none'}`,
      );

    if (scene.focus) {
      const found = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        return true;
      }, scene.focus);
      if (!found) fail('FOCUS_MISSING', scene.focus);
    }
    // Put the presented frame in the stage canvas's place (step 4 of the header).
    const rgba = new Uint8Array(frame.width * frame.height * 4);
    for (let i = 0, j = 0; i < frame.rgb.length; i += 3, j += 4) {
      rgba[j] = frame.rgb[i];
      rgba[j + 1] = frame.rgb[i + 1];
      rgba[j + 2] = frame.rgb[i + 2];
      rgba[j + 3] = 255;
    }
    const placed = await page.evaluate(
      ({ b64, w, h }) => {
        const gl = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        if (!gl) return 'no stage canvas';
        const bin = atob(b64);
        const px = new Uint8ClampedArray(bin.length);
        for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
        const clone = gl.cloneNode(false);
        clone.width = w;
        clone.height = h;
        clone.dataset.rigPresented = '1';
        clone.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
        gl.replaceWith(clone);
        return 'ok';
      },
      { b64: Buffer.from(rgba).toString('base64'), w: frame.width, h: frame.height },
    );
    if (placed !== 'ok') fail('NO_PRESENTED_FRAME', placed);
    // Wall-clock readouts measure the machine doing the capture, not the scene: blank them
    // (visibility only — the layout does not move) and say which, in the report.
    const masked = await page.evaluate((sels) => {
      const hit = {};
      for (const sel of sels) {
        const els = document.querySelectorAll(sel);
        for (const el of els) el.style.visibility = 'hidden';
        hit[sel] = els.length;
      }
      return hit;
    }, WALL_CLOCK_READOUTS);
    // Two frames for the page to lay out and paint the swap; the stage loop is frozen.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    let png;
    try {
      png = await page.screenshot({ animations: 'disabled', caret: 'hide', timeout: 120_000 });
    } catch (e) {
      fail('SCREENSHOT_FAILED', String((e && e.message) || e).split('\n')[0]);
    }
    if (errors.length) fail('PAGE_ERROR', errors.join(' | '));
    return {
      png,
      stagePng: encodePng(frame.width, frame.height, frame.rgb, 3),
      frame: { width: frame.width, height: frame.height, presented: frame.n },
      frame0,
      counts: expect.rows ?? null,
      seed: (loaded.seed >>> 0).toString(16),
      masked,
    };
  } finally {
    await ctx.close();
  }
}

const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const scene = SCENES[opts.scene];
  const out = opts.out ?? path.join(REPO, scene.outDir ?? path.join('docs', `captures-${scene.issue}-${scene.name}`));
  if (opts.build) {
    console.log('[rig] building app/dist …');
    execFileSync('npm', ['run', 'build', '--silent'], { cwd: APP, stdio: ['ignore', 'ignore', 'inherit'] });
  }
  const dist = opts.dist ?? path.join(APP, 'dist');
  if (!existsSync(path.join(dist, 'index.html')))
    throw new Error(`${dist} has no index.html — build it (or drop --no-build)`);
  let build = 'unknown';
  try {
    build = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO }).toString().trim();
  } catch {
    /* not a git checkout */
  }
  const { chromium } = appRequire('playwright');
  const browser = await chromium.launch();
  const srv = await serveStatic(dist, BASE_PATH);
  const written = [];
  const report = {
    schema: 'kc-capture/1',
    scene: scene.name,
    recipe: scene.recipe,
    build,
    at: new Date().toISOString(),
    widths: {},
  };
  try {
    // Every width is captured (and proven) before anything is written: a refused width
    // leaves no partial set behind.
    const results = [];
    for (const width of WIDTHS) {
      const runs = [];
      for (let r = 0; r < opts.reps; r++) {
        process.stdout.write(
          `[rig] ${scene.name} @ ${width.name} ${width.viewport.width}×${width.viewport.height} run ${r + 1}/${opts.reps} … `,
        );
        runs.push(await captureOnce(browser, srv.url, scene, width, opts));
        const c = runs[r].counts;
        console.log(
          `ok · frame ${runs[r].frame.width}×${runs[r].frame.height} · ${
            c
              ? Object.entries(c)
                  .map(([k, v]) => `${k} ${v}`)
                  .join(' ')
              : ''
          }`,
        );
      }
      for (let r = 1; r < runs.length; r++) {
        for (const [what, key] of [
          ['full-app PNG', 'png'],
          ['stage PNG', 'stagePng'],
        ]) {
          if (!runs[0][key].equals(runs[r][key])) {
            const d = pixelDelta(decodePng(runs[0][key]), decodePng(runs[r][key]));
            // Diagnostics only — never the output folder: both runs, for a person to compare.
            const diag = path.join(os.tmpdir(), `kc-rig-${scene.name}-${width.name}`);
            mkdirSync(diag, { recursive: true });
            writeFileSync(path.join(diag, `run1-${key}.png`), runs[0][key]);
            writeFileSync(path.join(diag, `run${r + 1}-${key}.png`), runs[r][key]);
            console.error(`[rig] the two runs are in ${diag} (diagnostics, not captures)`);
            fail(
              'NOT_BYTE_STABLE',
              `${width.name} ${what}, run 1 vs run ${r + 1}: ${d.sizeDiffers ? 'sizes differ' : `${d.pixels} pixels differ (max ${d.max}/255, box ${d.box.join(',')})`}`,
            );
          }
        }
      }
      results.push({ width, run: runs[0] });
    }
    mkdirSync(out, { recursive: true });
    for (const { width, run } of results) {
      const full = path.join(out, captureName(scene.name, width));
      const stage = path.join(out, stageName(scene.name, width, run.frame));
      writeFileSync(full, run.png);
      writeFileSync(stage, run.stagePng);
      written.push(full, stage);
      report.widths[width.name] = {
        viewport: width.viewport,
        file: path.basename(full),
        stageFile: path.basename(stage),
        sha256: sha(run.png),
        stageSha256: sha(run.stagePng),
        byteStableRuns: opts.reps,
        frame: run.frame,
        frame0: run.frame0,
        counts: run.counts,
        maskedReadouts: run.masked,
      };
    }
    const reportPath = path.join(out, `${scene.name}--capture.json`);
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    written.push(reportPath);
    for (const f of written) console.log(`[rig] wrote ${path.relative(REPO, f)}`);
    console.log(
      opts.reps > 1
        ? `[rig] ✓ byte-stable across ${opts.reps} runs at both widths`
        : '[rig] (one run per width: byte stability not proven)',
    );
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((e) => {
  if (e instanceof RigFailure) {
    console.error(`\n[rig] ✗ REFUSED ${e.message}`);
    console.error('[rig] nothing written for this capture set');
    process.exitCode = 1;
  } else {
    console.error(`\n[rig] harness error: ${(e && e.stack) || e}`);
    process.exitCode = 4;
  }
});
