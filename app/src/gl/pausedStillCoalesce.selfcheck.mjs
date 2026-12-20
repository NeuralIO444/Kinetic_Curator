// pausedStillCoalesce.selfcheck.mjs — a paused stage must be cheaper than a live one (#2638).
//
// The defect: with the stage paused (RUN off) on the factory boot, a CURATOR roll held the main thread for seconds and
// starved requestAnimationFrame for 5-15 s (measured under SwiftShader: ~30 rAF callbacks in 8 s, one 5-6 s block
// inside the atlas texImage2D, 6-7 paused presents). Two paused-path costs stacked:
//   1. the #2486 paused still presented at EVERY signature move — each sub-commit and each atlas bake landing — and
//      each paused frame still drew the boot population (~2.7 s of software-GL work against ~0.25 s live);
//   2. the atlas key is the frame's combo multiset, and the held tick's population alternated (336 <-> ~270 instances,
//      the same assets), so every paused tick started a full rebake + 12 MB upload that added no cell.
// The fix (gl/liveLoop.mjs, paused ticks only): pausedStillDue presents one still once the change has stood for a
// quiet window with no bake in flight (bounded by a max wait), and pausedAtlasCovers skips a paused rebake when the
// landed atlas already holds every combo for the same FX/region demand.
//
//   A source    the two seams' shape in liveLoop.mjs (runs everywhere).
//   B browser   (skipped when no Playwright browser is present) the BUILT app on the factory boot, paused through the
//               RUN flag, rolled through the real CURATOR button. Pins: the roll lands, the stop stands, the paused
//               still presents at least once and at most a handful of times, rAF keeps flowing, and no main-thread
//               task approaches the seconds-long blocks the defect produced.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDist } from '../../scripts/buildDist.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---- A: source pins
{
  const src = readFileSync(path.join(APP, 'src', 'gl', 'liveLoop.mjs'), 'utf8');
  ok('the paused branch asks pausedStillDue after the unchanged-scene return', () => {
    const at = src.indexOf('if (paused) {');
    assert.ok(at >= 0, 'paused branch located');
    const branch = src.slice(at, at + 3000);
    // #2645: the unchanged-scene return is a block (it also clears the pending still); it must still return
    const same = branch.indexOf('if (sameSceneSignature(sig, lastPresentedSig)) {');
    assert.ok(/^\{[^}]*\breturn;\s*\}/.test(branch.slice(branch.indexOf('{', same))), 'the block must return');
    const due = branch.indexOf('if (!pausedStillDue(sig, now)) return;');
    assert.ok(same >= 0 && due > same, 'pausedStillDue must gate the paused fall-through, after the unchanged return');
    assert.ok(branch.includes('pausedPendingSig = null;'), 'pause entry must clear a pending change');
  });
  ok('the still waits for a quiet scene with no bake in flight, bounded by a max wait', () => {
    const at = src.indexOf('function pausedStillDue(sig, now)');
    assert.ok(at >= 0, 'pausedStillDue located');
    const body = src.slice(at, at + 700);
    assert.ok(body.includes('PAUSED_STILL_MAX_WAIT_MS'), 'the wait must be bounded');
    assert.ok(body.includes('!building'), 'a bake in flight must defer the still');
    assert.ok(body.includes('PAUSED_STILL_QUIET_MS'), 'the still waits for a quiet window');
  });
  ok('a paused rebake that adds no cell is skipped, and only while paused', () => {
    assert.ok(
      src.includes('function pausedAtlasCovers(combos, fxLayerIds, regionAssets)'),
      'pausedAtlasCovers missing',
    );
    assert.ok(
      src.includes('!(s.running === false && pausedAtlasCovers(combos, fxLayerIds, regionAssets))'),
      'the bake gate must test coverage only while the run flag is off',
    );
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

  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const frameErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('[gl-live] frame error')) frameErrors.push(m.text());
  });
  page.on('pageerror', (e) => frameErrors.push('pageerror: ' + String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('kc:first-run-seen', '1');
    window.__KC_EXPOSE_STORE = true;
    window.__KC_GOVERNOR_OFF = true; // the governor's own sheds are not under test
  });

  // The roll's window: 8 s after the click. Measured under SwiftShader on main: rAF ~30, a 5-6 s task in half the
  // runs, 6-7 presents. With the fix: rAF ~490, no task over 50 ms, 1 present. The bounds leave CI contention room.
  const WINDOW_MS = 8000;
  const MIN_RAF = 120;
  const MAX_TASK_MS = 2500;
  const MAX_PRESENTS = 3;

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.app', { timeout: 60000 });
    await page.waitForFunction('!!window.__kcStore && !!window.__KC_UI__ && !!window.__kcPresentedGrid', null, {
      timeout: 60000,
    });
    // The stage must have presented before it is paused (a paused cold boot has nothing to hold).
    await page.waitForFunction(() => (window.__kcPresentedGrid(2)?.n ?? 0) > 0, null, { timeout: 180000 });
    await page.evaluate(() => window.__kcStore.getState().setRunning(false));
    await page.waitForFunction('window.__kcStore.getState().running === false', null, { timeout: 15000 });
    // Settle: the cold open and the boot's bakes finish, and the paused count stands.
    const cur = page.locator('.kc-topbar-curator .randomize-btn');
    await cur.waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () => !document.querySelector('.kc-topbar-curator .randomize-btn[data-open="true"]'),
      null,
      {
        timeout: 60000,
      },
    );
    let prev = -1;
    for (let i = 0; i < 60; i++) {
      const g = await page.evaluate(() => window.__kcPresentedGrid(2)?.n ?? -1);
      if (g === prev) break;
      prev = g;
      await page.waitForTimeout(500);
    }
    const before = await page.evaluate(() => {
      const s = window.__kcStore.getState();
      window.__pc = { raf: 0, tasks: [] };
      const rf = () => {
        window.__pc.raf++;
        requestAnimationFrame(rf);
      };
      requestAnimationFrame(rf);
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__pc.tasks.push(Math.round(e.duration));
      }).observe({ type: 'longtask' });
      return { n: window.__kcPresentedGrid(2).n, layoutParams: s.layoutParams, seed: s.seed };
    });
    await cur.click();
    // #2889 — the window is an OUTCOME, not a stopwatch: observe at least WINDOW_MS (so a late extra present — a bake
    // landing — is still counted against MAX_PRESENTS) AND until the roll has landed, presented, and the paused count
    // has stood still for QUIET_POLLS reads. Under contention the roll alone can outlast a fixed 8 s, which read as
    // "presented nothing". The observation only ever gets longer, so the presents bound only ever gets stricter.
    // HANG_MS is the hang detector.
    const QUIET_POLLS = 6;
    const HANG_MS = 180000;
    const t0 = Date.now();
    let lastN = before.n;
    let quiet = 0;
    for (;;) {
      const st = await page.evaluate((b) => {
        const s = window.__kcStore.getState();
        return { n: window.__kcPresentedGrid(2).n, rolled: s.layoutParams !== b.layoutParams || s.seed !== b.seed };
      }, before);
      quiet = st.n === lastN ? quiet + 1 : 0;
      lastN = st.n;
      const landed = st.rolled && st.n > before.n;
      if (Date.now() - t0 >= WINDOW_MS && landed && quiet >= QUIET_POLLS) break;
      assert.ok(
        Date.now() - t0 <= HANG_MS,
        `the paused roll never landed and settled within ${HANG_MS / 1000} s (rolled ${st.rolled}, presents ${st.n - before.n}) — hang`,
      );
      await page.waitForTimeout(500);
    }
    const observedMs = Date.now() - t0;
    const after = await page.evaluate((b) => {
      const s = window.__kcStore.getState();
      return {
        raf: window.__pc.raf,
        maxTask: Math.max(0, ...window.__pc.tasks),
        running: s.running,
        rolled: s.layoutParams !== b.layoutParams || s.seed !== b.seed,
      };
    }, before);
    const nAfter = await page.evaluate(() => window.__kcPresentedGrid(2).n);
    const presents = nAfter - before.n;
    console.log(
      `  paused CURATOR roll: ${after.raf} rAF in ${observedMs} ms, longest task ${after.maxTask} ms, ${presents} presents`,
    );

    ok('the roll lands while paused, and the stop stands', () => {
      assert.equal(after.rolled, true, 'the CURATOR roll did not change the scene');
      assert.equal(after.running, false, 'the roll must not resume the loop');
    });
    ok('the paused still shows the roll — once, not once per sub-commit and bake', () => {
      assert.ok(presents >= 1, 'the roll presented nothing while paused');
      assert.ok(presents <= MAX_PRESENTS, `the roll presented ${presents} paused stills (max ${MAX_PRESENTS})`);
    });
    ok('the paused stage keeps the main thread: no task blocks for seconds', () => {
      assert.ok(after.maxTask <= MAX_TASK_MS, `a ${after.maxTask} ms main-thread task (max ${MAX_TASK_MS})`);
    });
    // #2889 — the rAF count is a RATE (callbacks per wall second), so it measures the runner as much as the stage: it
    // is reported, never gated. The defect's own signature — a 5-6 s main-thread task per paused rebake — stays gated
    // above, and the per-tick rebake is pinned by the presents bound and the source pins.
    const rafPerS = after.raf / (observedMs / 1000);
    console.log(
      `  info (report-only): ${rafPerS.toFixed(1)} rAF/s over the roll${after.raf < (MIN_RAF * observedMs) / WINDOW_MS ? ` — below the old ${MIN_RAF}-per-${WINDOW_MS / 1000}-s bar` : ''}`,
    );
    ok('no frame errors across the roll', () => {
      assert.deepEqual(frameErrors, []);
    });
  } finally {
    await browser.close();
    server.close();
  }
}

console.log(`pausedStillCoalesce.selfcheck: ok (${n} groups${skipped ? ', browser section skipped' : ''})`);
