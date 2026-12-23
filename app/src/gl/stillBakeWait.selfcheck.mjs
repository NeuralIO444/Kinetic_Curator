// stillBakeWait.selfcheck.mjs — a test still waits for a pending atlas bake (#2703/#2781).
//
// The defect: the atlas bake is async (startStaticBuild), and while it
// runs the frame machinery keeps presenting from the last landed atlas
// (spine B) — instances whose combos are not in the landed atlas do not
// draw. __kcStill counted presented frames without ever looking at the
// bake, so WHICH frame the bake landed on — a wall-clock fact — leaked
// into the frozen picture: a still that starts while a rebake is in
// flight freezes whatever generation happened to be landed at the
// count, and two loads of the same scene freeze different pictures.
// The #2703 bench measured it in the wild: its pinned scene without
// the settle workaround diverges 32/255 mean by frame 120 across loads
// (tools/gl-inspector/bench/pinnedScene.mjs header), and the magnets
// variant froze a frame drawn from an atlas one generation older or
// newer in ~1 load in 3–4, up to ~18/255 off. No harness can fix that
// from outside; the export path never had the race because it already
// waits — waitForReady/waitForSettled resolve only once !building and
// captureFrame refuses while building.
//
// The fix (liveLoop.mjs, still path only): while a still run is active,
// a tick that finds a bake in flight does no frame work (no clock
// advance, no present), and the frame whose own buildFrame STARTED a
// bake — it presents with the pre-bake atlas — does not count toward
// the still. Every counted frame is therefore presented with no bake
// in flight, the bake's landing is ordered by counted frames rather
// than wall time, and the still is a function of (scene, count) again.
// Live play never sets stillRun; both edits gate on it.
//
//   A source    pins: both gates exist in liveLoop.mjs and are scoped
//               to the still path (stillRun &&).
//   B browser   (skipped when no Playwright browser is present) the
//               BUILT app, K = 5 fresh contexts. Each load first
//               SETTLES a seeded scene (seed d3bc97b4, grid, 48 marks,
//               BONE DUST), then races a pure rebake against a still.
//
//               The settle is one LONG still (180 frames), not a chain
//               of short ones: __kcStill rewinds loopTimeMs to 0 on
//               every call, and the palette MIX's progress reads that
//               clock, so short stills keep presenting the mix's start
//               pose — the random boot palette blended in — and a
//               chain of them "converges" on the wrong picture
//               (measured: settled scenes 58.7 mean apart across loads,
//               while two seeds of the same scene sat 0.356 apart).
//               One long still lets the mix run its course and commit
//               BONE DUST. Landed is read off the field itself: the
//               presented grid's modal cell (the field colour) must be
//               IDENTICAL across two consecutive long-still rounds —
//               each round advances the mix's clock by 3 s of loop
//               time, so a mix still in flight moves the field between
//               rounds, while a committed mix holds it. (The field's
//               resting colour is a derived colour, not the raw
//               palette bg — BONE DUST's #e7dcbf presents as
//               [199,196,187] in this scene, measured stable across
//               rounds — and whole-grid agreement between stills
//               cannot read landed either: the ambient wash/breath
//               phase at a different loopTime puts a stable per-load
//               offset of 0.65–1.50 mean between a long still and a
//               short one, landed or not.) The landed field colour itself varies
//               per load ([199,196,187] in two loads, [212,210,203] in
//               a third — a standing wash tint the shelf load does not
//               reset), so no cross-load picture comparison is sound
//               at tight tolerance; the race verdict below is therefore
//               WITHIN each load.
//               (v1-v4 were measured on random boots; the suite now opens
//               ?boot=factory, so palette and field are the same every load.)
//
//               The race: a second shelf load with the SAME seed and
//               palette but count 48 -> 120 (a pure rebake — the combo
//               multiset changes, #2638; a palette change would not
//               rebake at all since spine D's live mask tint, and
//               seed+1 is pictorially identical at 0.356 mean, both
//               measured) and __kcStill(12) start in the same task, so
//               the still's first frame is the one whose buildFrame
//               starts the rebake. A reference still(30) with no
//               further change then freezes the fully-baked scene —
//               the picture the race was supposed to freeze. On the
//               pre-fix code the raced still counts through the bake's
//               flight and freezes the part-baked (48-mark) picture
//               whenever the bake lands after the count, and the two
//               grids disagree by the whole marks delta. On the fixed
//               code the raced still's counted frames all present
//               post-bake, and the grids agree. A third assertion —
//               the raced grid must differ from the settled 48-mark
//               grid by a real margin — keeps the race honest: if the
//               second load silently failed to take, race and
//               reference would agree vacuously on the old scene.
//               The scene's combos are stable once baked (grid layout,
//               no culture forces), which isolates the seam: the
//               bench's own swarm scene churns combos continuously
//               and each churn cycle costs one bake wait under the
//               fix, so in this sandbox (SwiftShader, ~1.6 presented
//               frames/s measured on that scene) a long still of it
//               does not finish in a suite budget. The bench harness
//               remains the swarm scene's determinism proof; this
//               suite proves the seam it and the #2781 capture rig
//               both stand on.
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
  ok('the tick-top bake hold exists and is scoped to the still path', () => {
    assert.ok(src.includes('if (stillRun && building) return;'), 'tick-top still/bake hold not found in liveLoop.mjs');
  });
  ok('the still countdown is gated on no bake in flight', () => {
    assert.ok(
      src.includes('if (stillRun && !building && --stillRun.left <= 0) stillRun.done(frameCount);'),
      'bake-gated still countdown not found in liveLoop.mjs',
    );
  });
}

// ---- B: browser (built-app, bridge-driven) section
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
  // the factory scene: a boot deals a random Look, and a heavy one made this suite many times slower and its pictures differ
  const url = `http://127.0.0.1:${server.address().port}/Kinetic_Curator/?boot=factory`;

  const browser = await chromium.launch({
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });

  const SETTLE_FRAMES = 180;
  const RACE_FRAMES = 12;
  const LOADS = 5;
  // Agreement bound for frozen grids within a load (0..255 cell
  // means). The ambient-phase floor between stills of different
  // lengths is ~0.8–1.5 mean (see the header), the part-baked race
  // picture differs by the presence of 72 marks (several mean at
  // least), and the wild defect reads 18–32 mean.
  // #2889 — the verdict is RELATIVE, not absolute. The raced still froze either the post-bake picture (≈ the
  // reference, up to the ambient phase floor) or a part-baked one (≈ the settled 48-mark picture). So the honest
  // question is which of the two it is closer to: race-vs-reference as a fraction of race-vs-settled (`change`).
  // The old absolute bounds (mean 2, max 64) sat ON the healthy ambient floor: fixed code read mean 1.88 / max 65.92
  // (#2884 CI) and mean 2.52 (#2874 CI) and failed, while the reverted #2703 hold (the mutation check on #2892) read
  // mean 10.32 / max 122.22 — ratio 1.29. Healthy loads measured 0.03–0.10. RATIO_TOL sits well clear of both.
  // The absolute numbers are still printed on every load.
  const RATIO_TOL = 0.35;
  // ...capped (QA NIT on #2892): on a high-change load 0.35x alone would allow a large mean, so a mostly-baked leak
  // there must still clear a cap. #2911 (Matt, 2026-12-20): the cap SCALES with the change — the fixed 3 was set when
  // load changes read 2.88–7.59, and on CI they now read 18–25, where the healthy ambient floor scales too: healthy
  // loads failed the fixed cap at mean 4.41 (ratio 0.23, change 18.9) and 3.64 (ratio 0.14, change 25.1), while the
  // reverted-hold defect reads ratio 1.29. The cap is max(MEAN_CAP_FLOOR, MEAN_CAP_SHARE x change): never under the
  // old 3, and always under the 0.35 ratio, so the defect still fails it on any load.
  const MEAN_CAP_FLOOR = 3;
  const MEAN_CAP_SHARE = 0.25; // Matt, 2026-12-20: 0.2 left the #2918 case (needs >= 0.234) failing
  const meanCap = (change) => Math.max(MEAN_CAP_FLOOR, MEAN_CAP_SHARE * change);
  // The raced grid must differ from the settled 48-mark grid by at
  // least this mean, or the race verdict is vacuous. Measured real
  // changes: 2.88–7.59 across loads (coverage varies); a vacuous race
  // (second load did not take) reads at the ambient floor, ~0.15.
  const CHANGE_MIN = 1.5;
  const FIELD_MIN_LUM = 150; // the landed BONE DUST field reads ~190-210; black/mid fields have not landed
  const MODAL_TOL = 2; // per-channel modal drift between rounds that still reads as "the field held"

  const meanDiff = (a, b) => {
    let sum = 0;
    let max = 0;
    for (let k = 0; k < a.length; k++) {
      const d = Math.abs(a[k] - b[k]);
      sum += d;
      if (d > max) max = d;
    }
    return { mean: sum / a.length, max };
  };
  const gridOf = async (page) => {
    const g = await page.evaluate(() => window.__kcPresentedGrid(32));
    return g && g.grid ? g.grid : null;
  };
  // The most common cell colour in the grid — the field (background),
  // as in bgWhiteScene's grid stats.
  const modalOf = (grid) => {
    const counts = new Map();
    for (let i = 0; i < grid.length; i += 3) {
      const k = [grid[i], grid[i + 1], grid[i + 2]].map((v) => Math.round(v)).join(',');
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])[0][0]
      .split(',')
      .map(Number);
  };
  const modalHeld = (a, b) => a.every((v, ch) => Math.abs(v - b[ch]) <= MODAL_TOL);
  // #2889 — no stopwatch. A still resolves when its counted frames are done; while a bake is in flight it holds by
  // design (no present), so a slow runner just holds longer. What is a defect is a hold that never releases — a bake
  // that never lands. That is read off the loop itself: the presented count (n) stops advancing AND the still has not
  // resolved for STALL_MS. The old 25-min budget burned 27 min of CI on #2874 before saying "timeout"; this names the
  // hang, with the count it stuck at, within STALL_MS of it starting. Slow-but-moving is never a failure.
  // 10 min: the old race budget. A real bake under heavy load can hold for minutes; only a hold that outlasts this
  // with no present at all reads as a hang (QA NIT on #2892: 5 min was stricter than the old budgets).
  const STALL_MS = 600000;
  // `kick` runs in the page and starts the still (optionally after an act in the SAME task, for the race).
  // Playwright's page.evaluate has NO deadline: a wedged renderer never answers, so a poll that only checks the clock
  // between reads never gets to check it. On #2892's CI this suite sat 6 h (the job limit) after its source pins.
  // Every page read in the stall loop is raced against the same STALL_MS, so an unresponsive renderer is named too.
  const readWithin = async (page, fn, arg, what) => {
    let timer;
    const dead = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`renderer unresponsive: ${what} did not answer within ${STALL_MS / 1000} s (hang)`)),
        STALL_MS,
      );
    });
    try {
      return await Promise.race([page.evaluate(fn, arg), dead]);
    } finally {
      clearTimeout(timer);
    }
  };
  const awaitStill = async (page, frames, label, kick) => {
    const started = await readWithin(page, kick, frames, `${label} start`);
    if (started !== 'started') return started; // the act in front of the still failed
    let lastN = null;
    let lastAdvance = Date.now();
    for (;;) {
      const st = await readWithin(
        page,
        () => {
          const g = window.__kcPresentedGrid ? window.__kcPresentedGrid(1) : null;
          return { state: window.__kc2889Still, n: g ? g.n : null };
        },
        undefined,
        `${label} poll`,
      );
      if (st.state === 'resolved') return 'resolved';
      if (st.n !== lastN) {
        lastN = st.n;
        lastAdvance = Date.now();
      }
      if (Date.now() - lastAdvance > STALL_MS) {
        return `hang: ${label} — no frame presented for ${STALL_MS / 1000} s and the still never resolved (presented count stuck at ${lastN}); a bake that never lands holds the still forever`;
      }
      await page.waitForTimeout(500);
    }
  };
  const startStill = (f) => {
    window.__kc2889Still = 'pending';
    window.__kcStill(f).then(() => (window.__kc2889Still = 'resolved'));
    return 'started';
  };
  const still = async (page, frames) => {
    const settled = await awaitStill(page, frames, `still(${frames})`, startStill);
    assert.equal(settled, 'resolved', `still(${frames}) did not resolve (${settled})`);
  };
  const shelfLoad = (page, count) =>
    page.evaluate((c) => {
      const ui = window.__KC_UI__;
      const layout = { ...ui.state(['layoutParams']).layoutParams, mode: 'grid', count: c };
      const r = ui.act('shelf.load', undefined, {
        seed: 0xd3bc97b4,
        seedOffsets: {},
        config: { layout, palette: { id: 'bone-dust' } },
      });
      return r;
    }, count);

  // One fresh-context load: settle the seeded scene, then race a rebake.
  const loadAndRace = async (idx) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && m.text().includes('[gl-live] frame error')) errs.push(m.text());
    });
    page.on('pageerror', (e) => errs.push('pageerror: ' + String(e)));
    try {
      await page.addInitScript(() => {
        localStorage.setItem('kc:first-run-seen', '1');
        window.__KC_EXPOSE_STORE = true;
        window.__KC_GOVERNOR_OFF = true; // governor sheds are wall-clock driven; the bench holds it off too
      });
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction('!!window.__kcStore && !!window.__KC_UI__ && !!window.__kcStill', null, {
        timeout: 30000,
      });
      const paused = await page.evaluate(() => window.__KC_UI__.act('transport.run', false));
      assert.ok(paused.ok, `transport.run act failed: ${paused.error}`);
      const loaded = await shelfLoad(page, 48);
      assert.ok(loaded.ok, `shelf.load failed: ${loaded.error}`);
      // Settle: long stills let the palette MIX run its course on an
      // unrewound clock; landed is the field colour holding across
      // two consecutive rounds.
      let settledGrid = null;
      let prevModal = null;
      for (let round = 0; round < 4 && !settledGrid; round++) {
        await still(page, SETTLE_FRAMES);
        await still(page, 6);
        const g = await gridOf(page);
        assert.ok(g, `load ${idx}: no presented grid after the settle stills`);
        const m = modalOf(g);
        console.log(`    load ${idx}: settle round ${round + 1}: field modal ${JSON.stringify(m)}`);
        // #2889: HELD is not LANDED. #2879's CI settled a load on a black field ([0,0,0] two rounds running), and the
        // race then compared mid-MIX pictures (mean 7.94, max 191). BONE DUST's field presents light (measured
        // [199,196,187]..[212,210,203]); a field that holds dark has not landed the palette — keep settling.
        const light = (m[0] + m[1] + m[2]) / 3 >= FIELD_MIN_LUM;
        if (prevModal && modalHeld(m, prevModal) && light) settledGrid = g;
        prevModal = m;
      }
      if (!settledGrid) {
        // Name the ground: a dark field on a BONE DUST load has recurred on CI (#2879, #2892) — dump what decides it.
        const why = await page.evaluate(() => {
          const s = window.__kcStore.getState();
          const pick = {};
          for (const [k, v] of Object.entries(s)) {
            if (typeof v === 'function') continue;
            if (/bg|ground|palette|world|season|chapter|look|voice|wash|ink|theme|field/i.test(k)) {
              pick[k] = typeof v === 'object' && v !== null ? JSON.stringify(v).slice(0, 160) : v;
            }
          }
          return pick;
        });
        console.log(`    load ${idx}: ground state at failure: ${JSON.stringify(why)}`);
        // #2957: the loop's own state, the picture in 16 cells and the Look it booted into; then the same scene settled. A
        // report only: it is given 30 s and its own errors are printed, so the verdict below is always the one that lands.
        const report = async (label, fn) => {
          const late = new Promise((r) => setTimeout(r, 30000, 'no answer in 30 s'));
          const seen = await Promise.race([page.evaluate(fn), late]).catch((e) => String(e));
          console.log(`    load ${idx}: ${label}: ${JSON.stringify(seen)}`);
        };
        await report('loop state at failure', () => ({
          loop: window.__kcStillState(),
          cells: window.__kcPresentedGrid(4)?.grid.map(Math.round).join(','),
          look: window.__kcStore.getState().layoutParams,
        }));
        await report('the same scene settled', async () => {
          window.__kcSettle();
          await window.__kcStill(6);
          return { loop: window.__kcStillState(), cells: window.__kcPresentedGrid(4)?.grid.map(Math.round).join(',') };
        });
        console.log(`    load ${idx}: page errors: ${JSON.stringify(errs)}`);
      }
      assert.ok(
        settledGrid,
        `load ${idx}: the palette MIX never landed (the field never held a light BONE DUST colour across rounds; last ${JSON.stringify(prevModal)})`,
      );
      // THE RACE: the count-change shelf load and the still start in
      // one task, so the still's first frame is the one whose
      // buildFrame starts the rebake.
      const raced = await awaitStill(page, RACE_FRAMES, `raced still(${RACE_FRAMES})`, (frames) => {
        const ui = window.__KC_UI__;
        const layout = { ...ui.state(['layoutParams']).layoutParams, mode: 'grid', count: 120 };
        const r = ui.act('shelf.load', undefined, {
          seed: 0xd3bc97b4,
          seedOffsets: {},
          config: { layout, palette: { id: 'bone-dust' } },
        });
        if (!r.ok) return 'act-failed';
        window.__kc2889Still = 'pending';
        window.__kcStill(frames).then(() => (window.__kc2889Still = 'resolved'));
        return 'started';
      });
      assert.equal(raced, 'resolved', `load ${idx}: raced still did not resolve (${raced})`);
      const raceGrid = await gridOf(page);
      assert.ok(raceGrid, `load ${idx}: no presented grid after the raced still`);
      // The reference: no further change — a fresh still freezes the
      // fully-baked scene, the picture the race was supposed to freeze.
      await still(page, 30);
      const refGrid = await gridOf(page);
      assert.ok(refGrid, `load ${idx}: no presented grid after the reference still`);
      assert.deepEqual(errs, [], `load ${idx}: frame errors: ${(errs[0] || '').slice(0, 160)}`);
      return { settledGrid, raceGrid, refGrid };
    } finally {
      await ctx.close();
    }
  };

  try {
    // #2889: a load whose 120-mark scene happens to look like its 48-mark one proves nothing either way — CI load 3 on
    // #2892 read race-vs-settled 1.303 AND race-vs-reference 0.018: post-bake frozen exactly, scene barely changed.
    // Such a load is INCONCLUSIVE (logged, not counted); the suite still needs LOADS conclusive races, with up to
    // EXTRA_ATTEMPTS more loads to find them. A small change with a LARGE distance to the reference is the opposite
    // case — the race froze the pre-change picture — and fails as the defect.
    const EXTRA_ATTEMPTS = 3;
    let conclusive = 0;
    let attempt = 0;
    while (conclusive < LOADS) {
      attempt++;
      assert.ok(
        attempt <= LOADS + EXTRA_ATTEMPTS,
        `only ${conclusive} of ${LOADS} loads were conclusive in ${LOADS + EXTRA_ATTEMPTS} attempts — the count change keeps not landing in the picture`,
      );
      const i = attempt - 1;
      const { settledGrid, raceGrid, refGrid } = await loadAndRace(attempt);
      const distinct = new Set(raceGrid.map((v) => Math.round(v / 8))).size;
      const change = meanDiff(raceGrid, settledGrid);
      const verdict = meanDiff(raceGrid, refGrid);
      console.log(
        `    load ${attempt}: race-vs-settled mean ${change.mean.toFixed(3)}, race-vs-reference mean ${verdict.mean.toFixed(3)} max ${verdict.max.toFixed(2)}`,
      );
      ok(`load ${i + 1}: the raced still froze a real scene (not a flat field)`, () => {
        // Sanity floor only — a flat field reads 1; observed real
        // scenes read 5–17 depending on the load's colour spread. The
        // change/verdict assertions below carry the actual proof.
        assert.ok(distinct >= 3, `load ${i + 1}: grid reads flat (coarse distinct ${distinct})`);
      });
      if (change.mean < CHANGE_MIN) {
        ok(`load ${i + 1}: a barely-changed scene is inconclusive, not a frozen pre-change picture`, () => {
          assert.ok(
            verdict.mean < CHANGE_MIN,
            `load ${i + 1}: the raced still matches the settled 48-mark picture (mean ${change.mean.toFixed(3)}) but not the post-bake reference (mean ${verdict.mean.toFixed(3)}) — the race froze the pre-change picture`,
          );
        });
        console.log(
          `    load ${attempt}: inconclusive (the 120-mark scene barely differs from the 48-mark one) — not counted`,
        );
        continue;
      }
      conclusive++;
      ok(
        `load ${i + 1} (${conclusive}/${LOADS} conclusive): the raced still froze the post-bake picture (ratio ${(verdict.mean / change.mean).toFixed(3)}, mean ${verdict.mean.toFixed(3)}, max ${verdict.max.toFixed(2)})`,
        () => {
          assert.ok(
            verdict.mean <= Math.min(RATIO_TOL * change.mean, meanCap(change.mean)),
            `load ${i + 1}: raced still froze a part-baked picture: race-vs-reference mean ${verdict.mean.toFixed(3)} is ${(verdict.mean / change.mean).toFixed(2)} of the race-vs-settled change ${change.mean.toFixed(3)} (tol ${RATIO_TOL}, cap mean ${meanCap(change.mean).toFixed(2)}; max cell ${verdict.max.toFixed(2)}) — the bake's landing frame leaked into the frozen picture`,
          );
        },
      );
    }
  } finally {
    await browser.close();
    server.close();
  }
}

console.log(`stillBakeWait.selfcheck: ok (${n} groups${skipped ? ', browser skipped' : ''})`);
