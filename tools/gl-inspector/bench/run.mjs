#!/usr/bin/env node
// run.mjs — the #2703 slice-4 bench: replay the pinned bench scene, time it, snapshot
// it, time KC's main effect shaders, and diff everything against the saved baseline
// for THIS environment. Dev-only tooling: nothing here ships, nothing in the app
// changes.
//
//   npm run bench                        (from tools/gl-inspector)
//   node bench/run.mjs [options]
//
// Options:
//   --save-baseline      write the results as this environment's baseline (and the
//                        snapshot PNG beside it) instead of judging against it
//   --only scene|effects run one half
//   --variants A,C       stage-measurement checklist runs to time (default A; see
//                        pinnedScene.mjs VARIANTS). Each variant has its own baseline.
//   --frames N           fixed-step still frames timed per run (default 30)
//   --warmup N           fixed-step frames drawn first and not timed (default 150 =
//                        2.5 s: the recipe's palette change lands as a MIX crossfade,
//                        2 s by default — timing it would time the dissolve, not the
//                        scene)
//   --reps N             fresh-context scene runs (default 2; ≥ 2 proves determinism)
//   --tol F              scene frame-time tolerance, fraction (default 0.25)
//   --effects-tol F      effect tolerance, fraction (default 0.30)
//   --gpu                launch Chromium on the platform's real GPU (ANGLE) and
//                        REFUSE to measure if the renderer is still software
//   --no-build           use app/dist as it is (default: rebuild it first, ~2 s)
//   --allow-busy         save a baseline even though the machine is busy (> 50% CPU
//                        in use before the bench starts; refused by default: a
//                        baseline taken under load makes every later run look fast —
//                        measured: the scene's p50 doubled beside a selfcheck sweep)
//   --settle-ms N        wall time the paused stage gets for the atlas bake before
//                        the still (default 5000)
//   --override JSON      a CONTROL run: perturb the recipe (e.g. '{"dishFluid":false}')
//                        and judge it against the baseline — it must come out CHANGED.
//                        Proves the snapshot sees the scene. Never saved as a baseline.
//   --baseline FILE      judge against this baseline file instead of this
//                        environment's committed one (its env key must match)
//
// Exit codes: 0 all same/faster · 1 a regression (slower, or the snapshot changed) ·
// 2 no baseline for this environment (run with --save-baseline) · 3 the scene did
// not load exactly or two runs disagreed (determinism failure) · 4 harness error.
//
// Timing honesty:
// - Scene frames are the gaps between presented frames during a fixed-step still
//   (window.__kcStill: 1/60 s clock from t = 0, loop frozen after N frames), so
//   every run draws the same frames; the gaps are the probe's math (first dropped).
// - Effect costs reuse the house measurer (app/src/gl/debug/measureCosts.mjs:
//   512² RGBA16F, worst-case contract params, readback-forced draws) and are
//   wall-timed from Node per batch; the fastest of 5 batches is the number (wall time
//   only ever adds noise; measured median-of-3 swung ±60% run to run on SwiftShader).
//   This bench never writes app/src/gl/effects/measuredCosts.mjs.
// - Numbers are filed per environment key (GPU + OS/arch + CPU). SwiftShader numbers
//   are only ever compared with SwiftShader numbers from the same machine class.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serveStatic } from './lib/serve.mjs';
import {
  summarizeRuns,
  median,
  envKey,
  isSoftwareRenderer,
  judge,
  gridDiff,
  judgeSnapshot,
  effectDrift,
} from './lib/stats.mjs';
import {
  PINNED_SCENE,
  VARIANTS,
  applyPinnedInPage,
  readPinnedInPage,
  verifyPinned,
  sceneFingerprint,
} from './pinnedScene.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.join(REPO, 'app');
const BASELINES = path.join(HERE, 'baselines');
const OUT = path.join(HERE, 'out');
const BASE_PATH = '/Kinetic_Curator/'; // vite.config base for the web build
const VIEWPORT = { width: 1440, height: 900 };
// The picture is the presented frame itself (window.__kcPresentedGrid: the loop's own
// readback at the canvas's render size), as a 32×32 mean-colour grid — independent of
// the page layout around the canvas. (A canvas screenshot was tried and dropped as the
// judged picture: the canvas's on-page size moves with the UI — DISH LIFE off hides a
// transport row and the canvas grows from 591 to 641 px tall — so a screenshot diff
// would flag panel changes as stage regressions. The screenshot is still saved for eyes.)
// Measured on SwiftShader at the landed frame, separate runs: ≤ 0.01 mean / 0.55 max /255.
// Control: seed + 1 moves it by tens of /255 mean.
const GRID_CELLS = 32;
const PICTURE = { meanTol: 1, maxTol: 8 };
const SCENE_FLOOR_MS = 2; // a frame-time change under 2 ms is never called
const EFFECT_FLOOR_MS = 0.5; // an effect change under 0.5 ms/draw is never called

const appRequire = createRequire(path.join(APP, 'package.json'));

function parseArgs(argv) {
  const o = {
    save: false,
    only: null,
    variants: ['A'],
    frames: 30,
    warmup: 150,
    settleMs: 5000,
    recipe: PINNED_SCENE,
    override: null,
    reps: 2,
    tol: 0.25,
    effectsTol: 0.3,
    gpu: false,
    build: true,
    baseline: null,
    allowBusy: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--save-baseline') o.save = true;
    else if (a === '--only') o.only = next();
    else if (a === '--variants')
      o.variants = next()
        .split(',')
        .map((s) => s.trim().toUpperCase());
    else if (a === '--frames') o.frames = Math.max(5, Number(next()) | 0);
    else if (a === '--warmup') o.warmup = Math.max(0, Number(next()) | 0);
    else if (a === '--settle-ms') o.settleMs = Math.max(0, Number(next()) | 0);
    else if (a === '--override') {
      o.override = JSON.parse(next());
      o.recipe = Object.freeze({ ...PINNED_SCENE, ...o.override });
    } else if (a === '--reps') o.reps = Math.max(1, Number(next()) | 0);
    else if (a === '--tol') o.tol = Number(next());
    else if (a === '--effects-tol') o.effectsTol = Number(next());
    else if (a === '--gpu') o.gpu = true;
    else if (a === '--no-build') o.build = false;
    else if (a === '--baseline') o.baseline = path.resolve(next());
    else if (a === '--help' || a === '-h') {
      console.log(
        readFileSync(fileURLToPath(import.meta.url), 'utf8')
          .split('\n')
          .slice(1, 30)
          .join('\n'),
      );
      process.exit(0);
    } else throw new Error(`unknown option ${a}`);
  }
  if (o.only && !['scene', 'effects'].includes(o.only)) throw new Error('--only takes scene or effects');
  for (const v of o.variants) if (!VARIANTS[v]) throw new Error(`unknown variant ${v} (A–E)`);
  return o;
}

async function launch(opts) {
  const { chromium } = appRequire('playwright');
  let args = [];
  if (opts.gpu) {
    const { realGpuLaunchArgs } = await import(pathToFileURL(path.join(APP, 'src/gl/parity/glDriver.mjs')).href);
    args = realGpuLaunchArgs() || [];
  }
  return chromium.launch({ args });
}

/** How busy the machine is right now: CPU time used by everything over a 2 s sample
 *  (os.cpus() deltas), taken while the bench's browser sits idle. Busy = more than
 *  half the cores' time taken by someone else. (The load average was tried first: it
 *  decays over minutes, so the bench's own build and previous run read as "busy".) */
async function machineLoad(sampleMs = 2000) {
  const snap = () => os.cpus().map((c) => c.times);
  const a = snap();
  await new Promise((r) => setTimeout(r, sampleMs));
  const b = snap();
  let busyT = 0;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (k) => b[i][k] - a[i][k];
    const t = d('user') + d('nice') + d('sys') + d('irq') + d('idle');
    total += t;
    busyT += t - d('idle');
  }
  const util = total > 0 ? Math.round((busyT / total) * 100) : 0;
  return { cpuPct: util, cores: a.length, busy: util > 50 };
}

async function probeRenderer(browser) {
  const page = await browser.newPage();
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no-webgl2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
  await page.close();
  return renderer;
}

// ---------------------------------------------------------------------------
// The scene half.

async function sceneRun(browser, baseUrl, variant, opts, shotPath) {
  const v = VARIANTS[variant];
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String((e && e.message) || e)));
  await page.addInitScript(`window.__kcBenchApply = ${applyPinnedInPage.toString()};`);
  await page.addInitScript((flags) => {
    window.__KC_EXPOSE_STORE = true; // the still / frame-0 test hooks
    window.__KC_GOVERNOR_OFF = true; // #655 hook: no wall-clock sheds (pinnedScene.mjs header)
    for (const [k, val] of Object.entries(flags)) window[k] = val;
    try {
      localStorage.setItem('kc:first-run-seen', '1');
    } catch {
      /* ignore */
    }
  }, v.console);
  const url = `${baseUrl}?boot=factory${v.query ? `&${v.query}` : ''}`;
  try {
    await page.goto(url);
    await page.waitForFunction(() => !!window.__KC_UI__ && !!window.__kcStill && !!window.__kcFrame0Hash, null, {
      timeout: 90_000,
    });
    await page.locator('.app').waitFor({ state: 'visible', timeout: 60_000 });
    // Phase 1: pause + the keep record, then hold paused while the atlas bake lands (pinnedScene.mjs header).
    const sceneActs = await page.evaluate(({ recipe }) => window.__kcBenchApply(recipe, 'scene'), {
      recipe: opts.recipe,
    });
    await page.waitForTimeout(opts.settleMs);
    // Phase 2: the forces and the still in ONE task: the bridge writes are synchronous, and the still's
    // first fixed-step frame is the next frame the loop draws. A paused stage still ticks its loop clock
    // (DISH LIFE's idle clock and field cycle ride it), so paused frames between the forces and the
    // still would be wall-paced and differ per run — measured: one run in four diverged by 8.6 /255
    // mean with a gap, every run within 0.6 /255 without one.
    const timed = await page.evaluate(
      async ({ recipe, frames, warmup }) => {
        const gaps = [];
        let last = performance.now();
        let on = true;
        const tick = (t) => {
          gaps.push(t - last);
          last = t;
          if (on) requestAnimationFrame(tick);
        };
        const acts = await window.__kcBenchApply(recipe, 'forces'); // no await inside: resolves before the next frame
        requestAnimationFrame(tick);
        const t0 = performance.now();
        const done = await Promise.race([
          window.__kcStill(warmup + frames).then(() => 'ok'),
          new Promise((r) => setTimeout(() => r('TIMEOUT'), 600_000)),
        ]);
        const wallMs = performance.now() - t0; // warmup included
        on = false;
        // Only the last `frames` presented frames are timed (+1: summarizeGaps drops the first).
        const timedGaps = gaps.slice(-(frames + 1));
        return { acts, done, wallMs, gaps: timedGaps, timedMs: timedGaps.slice(1).reduce((a, b) => a + b, 0) };
      },
      { recipe: opts.recipe, frames: opts.frames, warmup: opts.warmup },
    );
    const acts = [...sceneActs, ...timed.acts];
    const loaded = await page.evaluate(readPinnedInPage);
    const mismatches = verifyPinned(loaded, opts.recipe);
    const frame0 = await page.evaluate(() => window.__kcFrame0Hash());
    if (timed.done !== 'ok') throw new Error(`the still did not finish ${opts.warmup + opts.frames} frames`);
    const after = loaded;
    const gpuFlags = await page.evaluate(() => ({
      gpuFluid: !!window.__KC_GPU_FLUID,
      gpuCulture: !!window.__KC_GPU_CULTURE,
    }));
    const grid = await page.evaluate((c) => window.__kcPresentedGrid(c), GRID_CELLS);
    if (!grid || !Array.isArray(grid.grid)) throw new Error('no presented frame to read after the still');
    {
      const handle = await page.evaluateHandle(
        () => [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0],
      );
      const el = handle.asElement();
      if (!el) throw new Error('no stage canvas to snapshot');
      await el.screenshot({ path: shotPath });
    }
    return {
      acts,
      mismatches,
      frame0,
      loaded,
      after,
      gaps: timed.gaps,
      wallMs: timed.wallMs,
      shot: shotPath,
      grid: grid.grid.map((x) => Math.round(x * 100) / 100),
      canvas: { width: grid.width, height: grid.height },
      gpuFlags,
      errors,
    };
  } finally {
    await ctx.close();
  }
}

async function sceneSection(browser, baseUrl, key, opts) {
  const out = {};
  for (const variant of opts.variants) {
    const vKey = `${key}--${variant}`;
    mkdirSync(OUT, { recursive: true });
    const runs = [];
    for (let r = 0; r < opts.reps; r++) {
      process.stdout.write(`[bench] scene ${variant} run ${r + 1}/${opts.reps} … `);
      const run = await sceneRun(browser, baseUrl, variant, opts, path.join(OUT, `${vKey}.run${r + 1}.png`));
      runs.push(run);
      console.log(`${run.gaps.length - 1} gaps, ${(run.wallMs / 1000).toFixed(1)} s`);
    }
    const first = runs[0];
    const loadErrors = runs.flatMap((r, i) => r.mismatches.map((m) => `run ${i + 1}: ${m}`));
    // nodeCount is reported, not fingerprinted: the store's NODES readout is published on a
    // throttle, so it can trail the sim by a few frames (seen: 253 vs 262 on two runs whose
    // stills differed by 0.02 /255).
    const fps = runs.map((r) => sceneFingerprint(r.after, { frame0: r.frame0 }));
    const stateAgrees = fps.every((f) => f === fps[0]);
    const pictureDiffs = runs.slice(1).map((r) => gridDiff(first.grid, r.grid));
    const picturesAgree = pictureDiffs.every((d) => judgeSnapshot(d, PICTURE) === 'same');
    const flagsHeld = variant !== 'E' || runs.every((r) => r.gpuFlags.gpuFluid && r.gpuFlags.gpuCulture);
    out[variant] = {
      key: vKey,
      url: `?boot=factory${VARIANTS[variant].query ? `&${VARIANTS[variant].query}` : ''}`,
      loadedExactly: loadErrors.length === 0,
      loadErrors,
      determinism: {
        runs: runs.length,
        stateAgrees,
        picturesAgree,
        frame0: runs.map((r) => r.frame0),
        nodeCountAfterStill: runs.map((r) => r.after.stage.nodeCount),
        pictureDiffs,
      },
      frames: summarizeRuns(runs.map((r) => r.gaps)),
      wallPerFrameMs: Math.round((median(runs.map((r) => r.timedMs)) / opts.frames) * 100) / 100,
      quality: runs.map((r) => r.after.stage.quality),
      watchdog: runs.some((r) => r.after.stage.watchdog),
      gpuFlags: runs.map((r) => r.gpuFlags),
      gpuFlagsHeld: flagsHeld,
      canvas: first.canvas,
      canvas: first.canvas,
      grid: first.grid,
      snapshot: first.shot,
      pageErrors: [...new Set(runs.flatMap((r) => r.errors))],
      bridgeActs: first.acts,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// The effects half: the house measurer (app/src/gl/debug/measureCosts.mjs).

// Effects are judged drift-normalized: on a shared VM the whole machine speeds up and
// slows down between runs (measured: every effect 12% slower, median, from one run to the
// next), so each effect's cost is divided by the run's median ratio to the baseline before
// it is judged; the drift itself is reported. An effect that still looks slower is
// re-measured twice and keeps its fastest pass — a regression must survive three passes.
// (Measured before this: 2–4 of 41 effects flagged +30–64% on unchanged code, a different
// few every run.) A real slowdown of EVERY shader shows as drift and in the scene's frames.
function effectSuspects(results, baseResults, drift, opts) {
  return Object.entries(results)
    .filter(([id, r]) => {
      const b = baseResults[id];
      return b && judge(r.ms / drift, b.ms, { tol: opts.effectsTol, floorMs: EFFECT_FLOOR_MS }).verdict === 'slower';
    })
    .map(([id]) => id);
}

async function effectsSection(browser, baseResults, opts) {
  const { glStaticHandler } = await import(pathToFileURL(path.join(APP, 'src/gl/parity/glStaticServer.mjs')).href);
  const server = http.createServer(glStaticHandler(path.join(APP, 'src/gl')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String((e && e.message) || e)));
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/debug/selfcheck.html?only=measure`, {
      waitUntil: 'commit',
      timeout: 60_000,
    });
    await page.waitForFunction('window.__kcMeasureReady === true', null, {
      timeout: 120_000,
    });
    const info = await page.evaluate('({ ids: window.__kcMeasure.ids, hwTimer: window.__kcMeasure.hwTimer })');
    const DRAWS = 90;
    const BATCHES = 5;
    const results = {};
    const measure = async (id) => {
      await page.evaluate((x) => window.__kcMeasure.warmup(x), id);
      const wall = [];
      let hw = null;
      for (let b = 0; b < BATCHES; b++) {
        const t0 = Date.now();
        const r = await page.evaluate(([x, n]) => window.__kcMeasure.runBatch(x, n), [id, DRAWS]);
        if (r && typeof r.hwMs === 'number') hw = r.hwMs;
        else wall.push((Date.now() - t0) / DRAWS);
      }
      // The fastest batch, not the median: wall time on a shared machine only ever ADDS noise
      // (scheduler, GC, other load), so the minimum is the steadiest estimate of the shader's cost.
      const ms = hw !== null ? hw : Math.min(...wall);
      return { ms: Math.round(ms * 10000) / 10000, method: hw !== null ? 'hw' : 'wall' };
    };
    process.stdout.write(`[bench] effects: ${info.ids.length} shaders `);
    for (const id of info.ids) {
      results[id] = {
        ...(await measure(id)),
        case: await page.evaluate((x) => window.__kcMeasure.caseName(x), id),
        passes: 1,
      };
      process.stdout.write('.');
    }
    console.log(' done');
    if (baseResults) {
      for (let pass = 2; pass <= 3; pass++) {
        const suspects = effectSuspects(results, baseResults, effectDrift(results, baseResults), opts);
        if (!suspects.length) break;
        console.log(`[bench] effects: re-measuring ${suspects.join(', ')} (pass ${pass}/3)`);
        for (const id of suspects) {
          const again = await measure(id);
          results[id] = { ...results[id], ms: Math.min(results[id].ms, again.ms), passes: pass };
        }
      }
    }
    await page.evaluate('window.__kcMeasure.dispose()');
    if (errors.length) throw new Error(`effects page errors:\n${errors.join('\n')}`);
    return {
      method: {
        w: 512,
        h: 512,
        warmup: 8,
        batches: BATCHES,
        drawsPerBatch: DRAWS,
        stat: 'min',
      },
      drift: baseResults ? Math.round(effectDrift(results, baseResults) * 1000) / 1000 : null,
      results,
    };
  } finally {
    await page.close();
    await new Promise((r) => server.close(r));
  }
}

// ---------------------------------------------------------------------------
// Baselines and the report.

function baselinePath(key) {
  return path.join(BASELINES, `${key}.json`);
}

function loadBaseline(key) {
  const p = baselinePath(key);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

function compare(report, base, opts) {
  const findings = [];
  for (const [variant, s] of Object.entries(report.scene || {})) {
    const b = base && base.scene && base.scene[variant];
    if (!b) {
      findings.push({ area: `scene ${variant}`, verdict: 'no-baseline' });
      continue;
    }
    // p50 and mean are judged; p95 / max are reported only — over 60 frames a single
    // scheduler stall moves the p95 by 40% (measured: a FERROFLUID-off control, less work,
    // read p95 +43% slower), and a bench that cries wolf gets ignored.
    for (const stat of ['p50', 'mean']) {
      const j = judge(s.frames && s.frames[stat], b.frames && b.frames[stat], {
        tol: opts.tol,
        floorMs: SCENE_FLOOR_MS,
      });
      findings.push({ area: `scene ${variant} frame ${stat}`, ...j });
    }
    const d = gridDiff(s.grid, b.grid);
    findings.push({
      area: `scene ${variant} snapshot`,
      verdict: judgeSnapshot(d, PICTURE),
      diff: d,
      tolerance: PICTURE,
    });
  }
  if (report.effects) {
    const b = base && base.effects && base.effects.results;
    const drift = b ? effectDrift(report.effects.results, b) : 1;
    if (b)
      findings.push({ area: 'effect drift (whole machine)', verdict: 'info', drift: Math.round(drift * 1000) / 1000 });
    for (const [id, r] of Object.entries(report.effects.results)) {
      const j = judge(r.ms / drift, b && b[id] && b[id].ms, {
        tol: opts.effectsTol,
        floorMs: EFFECT_FLOOR_MS,
      });
      findings.push({
        area: `effect ${id}`,
        ...(b ? j : { verdict: 'no-baseline' }),
      });
    }
  }
  return findings;
}

function printFindings(findings) {
  const mark = {
    slower: '✗ SLOWER',
    changed: '✗ CHANGED',
    faster: '↑ faster',
    same: '  same',
    new: '  new',
    missing: '✗ MISSING',
    'no-baseline': '? no baseline',
  };
  const interesting = findings.filter((f) => f.verdict !== 'same');
  for (const f of findings.filter((f) => f.area.startsWith('scene'))) {
    const detail = f.diff
      ? `grid Δ mean ${f.diff.mean} max ${f.diff.max} /255 (tol ${f.tolerance.meanTol}/${f.tolerance.maxTol})`
      : f.base != null
        ? `${f.current} ms vs ${f.base} ms (${f.pct > 0 ? '+' : ''}${f.pct}%)`
        : '';
    console.log(`  ${mark[f.verdict] || f.verdict}  ${f.area}  ${detail}`);
  }
  const driftF = findings.find((f) => f.verdict === 'info');
  const eff = findings.filter((f) => f.area.startsWith('effect ') && f.verdict !== 'info');
  if (eff.length) {
    const flagged = eff.filter((f) => f.verdict !== 'same');
    const drift = driftF ? ` (machine drift ×${driftF.drift} divided out)` : '';
    console.log(`  effects: ${eff.length - flagged.length}/${eff.length} same${drift}`);
    for (const f of flagged)
      console.log(
        `  ${mark[f.verdict] || f.verdict}  ${f.area}  ${f.base != null ? `${Math.round(f.current * 1000) / 1000} vs ${f.base} ms/draw after drift (${f.pct > 0 ? '+' : ''}${f.pct}%)` : ''}`,
      );
  }
  return interesting;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.build && opts.only !== 'effects') {
    console.log('[bench] building app/dist …');
    execFileSync('npm', ['run', 'build', '--silent'], {
      cwd: APP,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }
  if (opts.only !== 'effects' && !existsSync(path.join(APP, 'dist', 'index.html')))
    throw new Error('app/dist is missing — drop --no-build');

  const browser = await launch(opts);
  const srv = await serveStatic(path.join(APP, 'dist'), BASE_PATH);
  try {
    const renderer = await probeRenderer(browser);
    if (opts.gpu && isSoftwareRenderer(renderer)) {
      console.error(
        `[bench] --gpu asked for the real GPU but the renderer is software: ${renderer}. Refusing to measure.`,
      );
      process.exitCode = 4;
      return;
    }
    const env = {
      renderer,
      platform: os.platform(),
      arch: os.arch(),
      cpu: (os.cpus()[0] || {}).model || 'unknown',
    };
    const key = envKey(env);
    let build = 'unknown';
    try {
      build = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: REPO,
      })
        .toString()
        .trim();
    } catch {
      /* not a git checkout */
    }
    console.log(`[bench] environment ${key}`);
    const busy = await machineLoad();
    if (busy.busy)
      console.log(
        `[bench] ⚠ the machine is busy (${busy.cpuPct}% CPU in use across ${busy.cores} cores): numbers will read slow`,
      );
    if (busy.busy && opts.save && !opts.allowBusy) {
      console.error('[bench] refusing to save a baseline on a busy machine (--allow-busy overrides)');
      process.exitCode = 4;
      return;
    }
    console.log(
      `[bench] renderer ${renderer}${isSoftwareRenderer(renderer) ? '  (software — relative numbers only)' : ''}`,
    );
    const report = {
      schema: 'kc-bench/1',
      at: new Date().toISOString(),
      build,
      env: {
        ...env,
        key,
        cores: os.cpus().length,
        software: isSoftwareRenderer(renderer),
      },
      load: busy,
      pinned: opts.recipe,
      options: {
        frames: opts.frames,
        warmup: opts.warmup,
        settleMs: opts.settleMs,
        override: opts.override,
        reps: opts.reps,
        tol: opts.tol,
        effectsTol: opts.effectsTol,
        viewport: VIEWPORT,
      },
    };
    if (opts.only !== 'effects') report.scene = await sceneSection(browser, srv.url, key, opts);
    if (opts.only !== 'scene') {
      const judgeBase = opts.save
        ? null
        : opts.baseline
          ? JSON.parse(readFileSync(opts.baseline, 'utf8'))
          : loadBaseline(key);
      report.effects = await effectsSection(
        browser,
        (judgeBase && judgeBase.effects && judgeBase.effects.results) || null,
        opts,
      );
    }

    mkdirSync(OUT, { recursive: true });
    const reportPath = path.join(OUT, `bench-${report.at.replace(/[:.]/g, '-')}.json`);
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');

    // Hard failures first: a scene that did not load exactly or did not repeat is
    // not a measurement.
    let hard = false;
    for (const [variant, s] of Object.entries(report.scene || {})) {
      const d = s.determinism;
      console.log(
        `[bench] scene ${variant}: loaded ${s.loadedExactly ? 'exactly' : 'WRONG'} · state ${d.stateAgrees ? 'repeats' : 'DIFFERS'} · picture ${d.picturesAgree ? 'repeats' : 'DIFFERS'} (Δ ${d.pictureDiffs.map((g) => (g ? `${g.mean}/${g.max}` : 'n/a')).join(', ') || 'n/a'}) · frame-0 ${d.frame0.join(' / ')} · nodes ${d.nodeCountAfterStill.join(' / ')}`,
      );
      if (s.frames)
        console.log(
          `[bench]   frames p50 ${s.frames.p50} ms · p95 ${s.frames.p95} ms · max ${s.frames.max} ms · ${s.frames.frames} frames · quality ${[...new Set(s.quality)].join('/')}`,
        );
      for (const e of s.loadErrors) console.log(`[bench]   ✗ ${e}`);
      if (s.pageErrors.length) console.log(`[bench]   page errors: ${s.pageErrors.join(' | ')}`);
      if (!s.gpuFlagsHeld) console.log(`[bench]   ✗ run ${variant} does not count: a GPU path switched itself off`);
      if (!s.loadedExactly || !d.stateAgrees || !d.picturesAgree || !s.gpuFlagsHeld) hard = true;
      if (opts.reps < 2) console.log('[bench]   (one rep: determinism not proven this run — use --reps 2)');
    }
    if (hard) {
      console.error('[bench] ✗ the pinned scene did not load exactly / did not repeat — numbers not judged');
      console.log(`[bench] report ${path.relative(REPO, reportPath)}`);
      process.exitCode = 3;
      return;
    }

    if (opts.save && opts.override) {
      console.error('[bench] --override is a control run; refusing to save it as a baseline');
      process.exitCode = 4;
      return;
    }
    if (opts.save) {
      mkdirSync(BASELINES, { recursive: true });
      const prior = loadBaseline(key) || {};
      const baseline = {
        schema: 'kc-bench-baseline/1',
        savedAt: report.at,
        build: report.build,
        env: report.env,
        pinned: PINNED_SCENE,
        options: report.options,
        scene: { ...(prior.scene || {}) },
        effects: prior.effects || null,
      };
      for (const [variant, s] of Object.entries(report.scene || {})) {
        baseline.scene[variant] = {
          frames: s.frames,
          wallPerFrameMs: s.wallPerFrameMs,
          canvas: s.canvas,
          grid: s.grid,
          frame0: s.determinism.frame0[0],
        };
        copyFileSync(s.snapshot, path.join(BASELINES, `${s.key}.still.png`));
      }
      if (report.effects) baseline.effects = report.effects;
      writeFileSync(baselinePath(key), JSON.stringify(baseline, null, 2) + '\n');
      console.log(`[bench] baseline saved: ${path.relative(REPO, baselinePath(key))}`);
      console.log(`[bench] report ${path.relative(REPO, reportPath)}`);
      return;
    }

    const base = opts.baseline ? JSON.parse(readFileSync(opts.baseline, 'utf8')) : loadBaseline(key);
    const bo = (base && base.options) || {};
    if (base && report.scene && (bo.frames !== opts.frames || bo.warmup !== opts.warmup)) {
      console.error(
        `[bench] the baseline timed ${bo.frames} frames after ${bo.warmup} warm-up; this run ${opts.frames} after ${opts.warmup}. Not comparable — match them or re-save.`,
      );
      process.exitCode = 2;
      return;
    }
    if (base && base.env && base.env.key !== key) {
      console.error(
        `[bench] the baseline was recorded on ${base.env.key}, not ${key}: a different machine is a different baseline, not a regression. Refusing to judge.`,
      );
      process.exitCode = 2;
      return;
    }
    console.log(
      base
        ? `[bench] against baseline ${base.savedAt} (build ${base.build})`
        : '[bench] no baseline for this environment',
    );
    const findings = compare(report, base, opts);
    report.findings = findings;
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    printFindings(findings);
    console.log(`[bench] report ${path.relative(REPO, reportPath)}`);
    if (!base || findings.some((f) => f.verdict === 'no-baseline')) {
      console.log('[bench] ? record one with: npm run bench -- --save-baseline');
      process.exitCode = 2;
    } else if (findings.some((f) => ['slower', 'changed', 'missing'].includes(f.verdict))) {
      console.log('[bench] ✗ REGRESSION against the baseline');
      process.exitCode = 1;
    } else console.log('[bench] ✓ no regression against the baseline');
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((e) => {
  console.error(`[bench] harness error: ${(e && e.stack) || e}`);
  process.exitCode = 4;
});
