// castRestartStability.selfcheck — #2781: CAST-on stills must be stable across a clock restart.
//
// THE DEFECT (measured by the #2781 capture rig on a bake-wait build): repeated frozen stills of the same pinned
// scene with CAST ON differed by ~66k stage pixels (max 72/255); with CAST OFF the same scene was pixel-identical.
// A still rewinds the loop clock to zero, and the musical clock RESTARTS — but the restart only reset the event
// bus (clockLive dropped what was waiting and reset the envelopes). The two drivers whose state the loop stamps
// on EVERY frame's resolver input — the QUEEN's recast driver (castRecastLive: epoch / phrase count / last
// phrase) and TASTE's step driver (castTasteLive: the accumulated steps / last phrase) — carried their state
// across the restart untouched, so the first frames after a restart resolved with a cast dealt from a seed XORed
// by a leftover epoch (castLive.castSeedFor) plus leftover TASTE steps: a function of the session's history, not
// of the recorded scene. CAST off was stable for the same reason in mirror image: the loop stamps castRecast /
// castSteps only while castOn, so with CAST off neither driver's state ever reaches a frame.
//
// THE FIX: clockLive publishes clock:restart at exactly the two places the bus already resets (a backwards loop
// time in observeClock, and resetClock), and each cast driver resets its own machine on it. The reset therefore
// fires only where a restart already fired — never mid-phrase — so live play is unchanged; what changes is that a
// post-restart frame's stamps are the fresh scene's stamps.
//
// THIS SUITE proves it three ways:
//   A. Source pins — the restart is published where the bus resets, and both drivers subscribe with their resets.
//   B. Node — the real clock + both real drivers, wired as App wires them: five phrases of driver history, a
//      restart, the identical loop-time sequence again. The stamps AT the restart are the fresh scene's, and the
//      second run's per-phrase trajectory replays the first exactly. (Pre-fix this fails: at the restart the
//      stamps still read epoch 2 / room +0.25, and the replay diverges — the carried lastPhrase even swallows a
//      whole phrase.) CAST off: phrases across a restart move nothing.
//   C. Browser — the running app: a pinned CAST-on scene (a banked construct guarantees a hero in the pool),
//      captured still → 400 still-frames of driver history (two phrases at 300 BPM) → the same still again,
//      five pairs. The sharp proof is the standing cast record itself (deep-equal across the history — the
//      defect moved the hero; the fix keeps the same record to the micron). The presented grids are asserted
//      to a bounded residue, NOT byte-identity — calibrated 2026-12-13 after the first CI run failed pair 1
//      at worst-channel 0.21: a probe of the fixed tree shows 421 of 432 channels byte-identical, with the
//      residue confined to 4 centre-column cells (the standing cast's own marks) and present even between
//      back-to-back stills with NO history at all (worst 0.03) — a render-phase shimmer in those marks that
//      no clock restart is involved in, under the design law that the stage never fully freezes (#721). The
//      defect's signature (~66k stage pixels, the cast record itself different) blows through every bound
//      below by orders of magnitude, so the bounds fail loudly on the bug and pass on the fixed tree with
//      margin on both renderers measured (SwiftShader worst 0.31, CI GPU worst 0.21). CAST-off pairs run as
//      a RELATIVE control: the off-path stage keeps moving between stills on the runner (it never
//      converged under a 6x200-frame settle gate), so the control asserts history adds nothing beyond
//      the stage's own still-to-still movement — the property the fix must preserve on the off path.
//      Skipped when no Playwright chromium is available, like the other still suites.
//      Two scene guards keep this section measuring THIS defect and not its neighbours: the mode load must
//      have landed (the standing cast's signature says the pinned mode — a late mode load re-deals the cast
//      by itself), and a warm-up still runs before the pairs (on a base without the #2803 bake-wait, a fresh
//      scene's first stills present before the atlas bake lands — a different, already-owned defect; the
//      warm-up deals and bakes both recast epochs so the pairs start from a warm stage).

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..', '..');

// ---------- A. source pins ----------
{
  const clockLive = readFileSync(path.join(here, '..', 'composition', 'clockLive.js'), 'utf8');
  const bus = readFileSync(path.join(here, '..', 'composition', 'eventBus.js'), 'utf8');
  const recastLive = readFileSync(path.join(here, '..', 'curator', 'castRecastLive.js'), 'utf8');
  const tasteLive = readFileSync(path.join(here, '..', 'curator', 'castTasteLive.js'), 'utf8');
  assert.match(bus, /CLOCK_RESTART: 'clock:restart'/, 'the bus names the restart');
  const restarted = clockLive.slice(clockLive.indexOf('if (r.restarted)'));
  assert.ok(
    restarted.indexOf('emit(Events.CLOCK_RESTART') > restarted.indexOf('clearPending()') &&
      restarted.indexOf('emit(Events.CLOCK_RESTART') < restarted.indexOf('for (const t of r.ticks)'),
    'observeClock publishes the restart inside the restarted branch, with the bus reset, before the ticks',
  );
  const reset = clockLive.slice(clockLive.indexOf('export function resetClock()'));
  assert.match(reset, /emit\(Events\.CLOCK_RESTART/, 'resetClock publishes the restart too');
  assert.match(
    recastLive,
    /on\(Events\.CLOCK_RESTART, \(\) => recaster\.reset\(\)\)/,
    'the QUEEN driver resets on the restart',
  );
  assert.match(
    tasteLive,
    /on\(Events\.CLOCK_RESTART, \(\) => taste\.reset\(\)\)/,
    'the TASTE driver resets on the restart',
  );
  console.log('castRestartStability A (source pins): ok');
}

// ---------- B. node: the real clock driving both real drivers ----------
{
  const { observeClock, resetClock } = await import('../composition/clockLive.js');
  const { on, Events } = await import('../composition/eventBus.js');
  const { startCastRecast, getCastEpoch } = await import('../curator/castRecastLive.js');
  const { startCastTaste, getCastSteps } = await import('../curator/castTasteLive.js');
  const { TASTE_ROOM_STEP } = await import('../curator/castTaste.mjs');

  const hero = (slot, x, y) => ({ slot, kind: 'construct', assetId: `a-${slot}`, x, y, scale: 1, room: 0.3 });
  const CROWDED = {
    v: 1,
    lead: 'h0',
    heroes: [hero('h0', 200, 200), hero('h1', 330, 200)],
    zones: [
      { x: 200, y: 200, r: 100 },
      { x: 330, y: 200, r: 60 }, // the heroes crowd (gap −30): LOIS's clearance fails every phrase
    ],
  };
  const RANGE = { countRange: [1, 5], roomRange: [0.2, 0.95] };

  let restarts = 0;
  on(Events.CLOCK_RESTART, () => restarts++);

  let on_ = true;
  const stopR = startCastRecast({ isOn: () => on_ });
  const stopT = startCastTaste({
    isOn: () => on_,
    getCtx: () => ({ cast: CROWDED, count: 3, room: 0.35, range: RANGE }),
  });
  const stamp = () => ({ epoch: getCastEpoch(), steps: getCastSteps() });
  // 120 BPM: a phrase is 8 s of loop time; drive in 100 ms steps, sampling the stamps at each phrase boundary.
  const runPhrases = () => {
    const traj = [];
    for (let t = 0; t <= 40000; t += 100) {
      observeClock(t, 120);
      if (t > 0 && t % 8000 === 0) traj.push(stamp());
    }
    return traj;
  };

  resetClock();
  const run1 = runPhrases();
  assert.equal(run1.at(-1).epoch, 2, 'five phrases: the QUEEN recast twice (every 2 phrases)');
  assert.ok(Math.abs(run1.at(-1).steps.room - TASTE_ROOM_STEP * 5) < 1e-9, 'five phrases: five room steps');

  // The restart advance — loop time goes backwards, exactly what a still's rewind does. The stamps read AT this
  // moment are what the first post-restart frame resolves with.
  observeClock(0, 120);
  assert.equal(restarts, 2, 'resetClock and the backwards advance each published a restart');
  assert.deepEqual(stamp(), { epoch: 0, steps: null }, 'at the restart the stamps are the fresh scene\u2019s stamps');

  const run2 = runPhrases();
  assert.deepEqual(run2, run1, 'the same loop-time sequence after a restart replays the same stamp trajectory');

  // CAST off across a restart: neither driver moves a stamp a frame could read.
  on_ = false;
  observeClock(0, 120);
  runPhrases();
  assert.deepEqual(stamp(), { epoch: 0, steps: null }, 'CAST off: five phrases across a restart move nothing');
  on_ = true;

  stopR();
  stopT();
  console.log('castRestartStability B (clock + drivers): ok');
}

// ---------- C. browser: the running app's presented grids ----------
{
  let chromium = null;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    chromium = null;
  }
  let exe = null;
  if (chromium) {
    const probe = chromium.executablePath();
    if (existsSync(probe)) exe = probe;
  }
  if (!exe) {
    console.log('castRestartStability C (browser): skipped — no Playwright chromium executable');
  } else {
    execSync('npm run build', { cwd: appRoot, stdio: 'pipe' });
    const DIST = path.join(appRoot, 'dist');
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
          file = path.join(DIST, 'index.html');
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

    const { assembleConstruct, constructTileId } = await import('../engine/constructAssembler.js');
    const { constructRule, CONSTRUCT_STYLE_IDS } = await import('../engine/constructRules.js');
    const { ASSETS } = await import('../data/assets/index.js');
    const byId = new Map(ASSETS.map((a) => [a.id, a]));
    const rule = constructRule(CONSTRUCT_STYLE_IDS[0], (id) => byId.get(id) || null, null);
    const RECORD = assembleConstruct({ ...rule, vocabulary: rule.vocabulary.slice(0, 2), seed: 0x2337beef });
    const TILE = constructTileId(RECORD.id);

    const browser = await chromium.launch({
      executablePath: exe,
      args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
      await page.addInitScript(() => {
        try {
          localStorage.setItem('kc:first-run-seen', '1');
        } catch {
          /* private mode */
        }
        window.__KC_EXPOSE_STORE = true;
        window.__KC_GOVERNOR_OFF = true; // the settle law: governor-sensitive measurements freeze the shed
      });
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.app', { timeout: 120000 });
      await page.waitForFunction(
        '!!window.__kcStore && !!window.__KC_UI__ && !!window.__kcPresentedGrid && !!window.__kcStagePoolIds',
        null,
        { timeout: 120000 },
      );
      await page.waitForFunction(() => (window.__kcPresentedGrid(2)?.n ?? 0) > 0, null, { timeout: 240000 });

      // The pinned scene: a banked construct enabled (a hero stands in the pool), grid, 300 BPM (a phrase is
      // 192 still-frames, so a 400-frame history still crosses two phrase boundaries), CAST on.
      await page.evaluate(
        async ({ record, tileId }) => {
          const st = window.__kcStore.getState();
          st.bankConstruct(record);
          st.setEnabledAssets({ [tileId]: true });
          await window.__KC_UI__.act('build.layout-mode', 'grid');
          st.setBeatBpm(300);
          await window.__KC_UI__.act('build.cast', true);
        },
        { record: RECORD, tileId: TILE },
      );
      // The cast must actually stand, or the pairs below prove nothing. And the scene must be SETTLED: the
      // layout-mode act lands asynchronously (a mode load), and a cast dealt under the old mode re-deals when
      // it lands — a hero move that has nothing to do with this defect. Wait until the standing cast's
      // signature itself says the target mode, twice in a row, before measuring anything.
      let standing = null;
      let settledReads = 0;
      for (let i = 0; i < 90 && settledReads < 2; i++) {
        const v = await page.evaluate(() => window.__KC_UI__.read('build.cast-list'));
        const base = v?.values?.['module:curator/castTasteLive.js#getCastBase'];
        const layer = base ? Object.values(base)[0] : null;
        if (layer && Array.isArray(layer.cast?.heroes) && layer.cast.heroes.length >= 1) {
          standing = layer;
          let mode = null;
          try {
            mode = JSON.parse(layer.sig)[0];
          } catch {
            mode = null;
          }
          settledReads = mode === 'grid' ? settledReads + 1 : 0;
        } else {
          settledReads = 0;
        }
        if (settledReads < 2) await page.waitForTimeout(2000);
      }
      assert.ok(standing, 'the pinned scene deals a standing cast (the pairs are not vacuous)');
      assert.ok(settledReads >= 2, 'the standing cast is dealt under the pinned grid mode (the scene settled)');

      const stillGrid = (frames, cells) =>
        page.evaluate(
          async ([f, c]) => {
            await window.__kcStill(f);
            const g = window.__kcPresentedGrid(c);
            return g ? g.grid : null;
          },
          [frames, cells],
        );
      // Bounded residue, not byte-identity — see the header's section C note for the calibration. The
      // defect's signature (the cast record moved; ~66k stage pixels) fails every bound by orders of
      // magnitude; the fixed tree's measured shimmer (<=12 of 432 channels, worst 0.31) passes each with
      // margin. A failure prints its stats so the next reader starts from numbers, not a bare mismatch.
      const residue = (a, b) => {
        let worst = 0;
        let diffs = 0;
        let sum = 0;
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(a[i] - b[i]);
          if (d > worst) worst = d;
          if (d > 0) {
            diffs++;
            sum += d;
          }
        }
        return { frac: diffs / a.length, mean: sum / a.length, worst };
      };
      const withinBounds = (a, b) => {
        const r = residue(a, b);
        return r.frac <= 0.05 && r.mean <= 0.005 && r.worst <= 0.4;
      };
      const assertSameStage = (a, b, label) => {
        assert.ok(Array.isArray(a) && Array.isArray(b) && a.length === b.length, `${label}: both grids read`);
        const r = residue(a, b);
        assert.ok(
          withinBounds(a, b),
          `${label}: presented grids the same stage (differing channels ${(r.frac * 100).toFixed(1)}% <= 5%, mean diff ${r.mean.toFixed(4)} <= 0.005, worst channel ${r.worst.toFixed(3)} <= 0.40)`,
        );
      };

      const CELLS = 12;
      const SHORT = 24; // < one beat at 300 BPM: no phrase boundary falls inside a measured still
      const HISTORY = 400; // > two phrases at 300 BPM: the recast epoch and TASTE steps both move in between
      await stillGrid(500, CELLS); // warm-up (see the header): both recast epochs dealt + baked before any pair
      const castNow = () =>
        page.evaluate(() => {
          const v = window.__KC_UI__.read('build.cast-list');
          return v?.values?.['module:curator/castTasteLive.js#getCastBase'] ?? null;
        });
      for (let pair = 1; pair <= 5; pair++) {
        const a = await stillGrid(SHORT, CELLS);
        const castA = await castNow();
        await stillGrid(HISTORY, CELLS); // discarded: two phrases of driver history
        const b = await stillGrid(SHORT, CELLS);
        const castB = await castNow();
        // The mechanism's own surface, sharper than pixels: the standing cast the loop hands the judge must
        // be the same record after the history as before it. Pre-fix the hero stands somewhere else (the
        // leftover epoch re-dealt it); post-fix it is the same record to the micron.
        assert.deepEqual(castB, castA, `CAST-on pair ${pair}: the standing cast survives the restart unchanged`);
        assertSameStage(a, b, `CAST-on pair ${pair} (history in between)`);
        const c = await stillGrid(SHORT, CELLS);
        assertSameStage(b, c, `CAST-on pair ${pair} (immediate re-still)`);
      }

      // The control: CAST off — the loop stamps neither driver while CAST is off, so there is nothing for a
      // restart to inherit, and the fix must leave the off path exactly as it was. The control is RELATIVE,
      // not absolute: measured on the CI runner, the off-path stage does not sit still between stills at
      // all (a settle gate of 6x200 frames never converged; the first run's naive pair was 98.8% of channels
      // apart — the placement set keeps moving under repeated stills for reasons outside this fix, in both
      // directions, pre- and post-fix). What the fix must not do is make history matter: a pair with 400
      // frames of history in between may diverge no more than an immediate re-still pair, beyond the same
      // bounded residue the CAST-on pairs are judged by.
      await page.evaluate(() => window.__KC_UI__.act('build.cast', false));
      await stillGrid(200, CELLS); // warm-up: toggling the cast changes the placement set
      for (let pair = 1; pair <= 2; pair++) {
        const a = await stillGrid(SHORT, CELLS);
        await stillGrid(HISTORY, CELLS);
        const b = await stillGrid(SHORT, CELLS);
        const c = await stillGrid(SHORT, CELLS);
        const hist = residue(a, b);
        const restill = residue(b, c);
        assert.ok(
          hist.frac - restill.frac <= 0.05 && hist.mean - restill.mean <= 0.005 && hist.worst <= 0.4 + restill.worst,
          `CAST-off control pair ${pair}: history adds nothing beyond the stage's own still-to-still movement (history ${hist.frac.toFixed(2)}/${hist.mean.toFixed(4)}/${hist.worst.toFixed(3)} vs re-still ${restill.frac.toFixed(2)}/${restill.mean.toFixed(4)}/${restill.worst.toFixed(3)})`,
        );
      }
      console.log(
        'castRestartStability C (browser): ok — 5 CAST-on pairs within the bounded residue + 2 CAST-off relative control pairs',
      );
    } finally {
      await browser.close();
      server.close();
    }
  }
}

console.log('castRestartStability.selfcheck: all sections passed');
