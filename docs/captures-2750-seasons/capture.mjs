// node docs/captures-2750-seasons/capture.mjs   (from the repo root, app deps installed) — teamLab TL7.2 (#2750), review captures.
//
// The RUNNING APP at points of one 20-minute set: each picture is the frame the app presented through its own WebGL renderer
// (window.__kcPresentedGrid, the #2781 rig), in headless Chromium on SOFTWARE GL. Not a resolver drawing; not a hardware GPU either.
//
// The clock is compressed with the arc's own rule: the set is walked to its phase in one call, then the loop's clock, which is far
// behind, reads as a clock that started over, and the set carries on from where it stands. One fresh page per picture, the same scene,
// seed and frame count. Two pages of the same scene are not quite byte-identical even with SET off, so SET off is photographed twice:
// the second, `off-control`, is the noise every other picture is read against (pixelsChangedFromOff in capture.json). The script fails
// if the season the stage shows is not the phase asked for. `capture.mjs panels` photographs only the dial and the readout.
//
// It also photographs the SET dial in BUILD (pressed by its button) and the DEV readout.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const APP = path.join(ROOT, 'app');
const GL = path.join(ROOT, 'tools/gl-inspector');
const { openScenePage, loadAndStill, gridToFrame } = await import(path.join(GL, 'bench/lib/scenePage.mjs'));
const { encodePng } = await import(path.join(GL, 'rig/lib/rig.mjs'));
const { chromium } = createRequire(path.join(APP, 'package.json'))('playwright');

const PORT = 5199;
const URL_ = `http://127.0.0.1:${PORT}/Kinetic_Curator/`;
const PHASES = [null, 'control', 0.25, 0.5, 0.75, 1]; // null = SET off; control = SET off again, on another page
const SCENES = [
  { name: 'marks', layoutMode: 'grid', paletteId: 'praystation', seed: 240294, count: 220 },
  { name: 'swarm', layoutMode: 'swarm', paletteId: 'praystation', seed: 240294, count: 300 },
];
const BLOOM = { kind: 'bloom', params: { gate: 0.08, intensity: 0.8, radius: 24, soften: 0.35 } };
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
const label = (p) => (p === null ? 'off' : p === 'control' ? 'off-control' : `phase-${String(p).replace('.', '_')}`);

function grabFull() {
  const p = window.__kcPresentedGrid(1);
  const cells = Math.max(p.width, p.height);
  const full = window.__kcPresentedGrid(cells);
  const bytes = new Uint8Array(full.grid.length);
  for (let i = 0; i < full.grid.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(full.grid[i])));
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { width: full.width, height: full.height, cells, b64: btoa(s) };
}

async function picture(browser, scene, phase) {
  const { ctx, page, errors } = await openScenePage(browser, URL_, { viewport: { width: 1280, height: 800 } });
  try {
    // the still rewinds the loop clock; a palette crossfade still running then would never end and would hold the old colours
    await page.evaluate(() => window.__kcStore.setState({ paletteMixSeconds: 0 }));
    await loadAndStill(
      page,
      { id: `tl72-${scene.name}`, ...scene, dishLife: false, dishFluid: false, evolve: false },
      { settleMs: 5000, warmup: 60, frames: 10 },
    );
    await page.evaluate((effect) => {
      const s = window.__kcStore;
      s.setState((v) => ({
        layers: [
          ...v.layers,
          { id: 'fxcap', name: 'FX 1', type: 'fx', visible: true, effects: [effect], layerBlendMode: 'normal', layerOpacity: 1 },
        ],
      }));
    }, BLOOM);
    if (typeof phase === 'number') {
      await page.evaluate(() => window.__kcStore.getState().setSeasonMinutes(20));
      await page.evaluate(async (p) => {
        const arc = await import('/Kinetic_Curator/src/engine/seasonArc.mjs');
        const s = window.__kcStore.getState();
        arc.restartSeason();
        arc.seasonInput(s, 1e7);
        arc.seasonInput(s, 1e7 + p * 20 * 60000);
      }, phase);
    }
    await page.evaluate(() => window.__kcStill(60));
    const season = await page.evaluate(async () => ({
      ...(await import('/Kinetic_Curator/src/engine/seasonArc.mjs')).standingSeason(),
    }));
    const g = await page.evaluate(grabFull);
    const rgb = gridToFrame(Buffer.from(g.b64, 'base64'), g.width, g.height, g.cells);
    if (!rgb) throw new Error(`${scene.name} ${label(phase)}: the frame did not invert`);
    return { width: g.width, height: g.height, rgb, season, errors: errors.length };
  } finally {
    await ctx.close();
  }
}

async function panels(browser) {
  const { ctx, page } = await openScenePage(browser, URL_, { viewport: { width: 1280, height: 900 } });
  try {
    const tab = (name) => page.getByRole('tab', { name }).first().click();
    await tab(/build/i);
    const dial = page.getByTestId('season-dial');
    await dial.getByRole('button', { name: '20' }).click();
    await dial.scrollIntoViewIfNeeded();
    const pressed = await page.evaluate(() => window.__kcStore.getState().seasonMinutes);
    await dial.screenshot({ path: path.join(HERE, 'dial.png') });
    await page.evaluate(async () => {
      const arc = await import('/Kinetic_Curator/src/engine/seasonArc.mjs');
      arc.seasonInput(window.__kcStore.getState(), 1e7);
      arc.restartSeason();
      arc.seasonInput(window.__kcStore.getState(), 1e7);
      arc.seasonInput(window.__kcStore.getState(), 1e7 + 0.2 * 20 * 60000);
    });
    await tab(/^\W*dev$/i);
    await page.locator('.panel-dev').getByText('SEASON', { exact: true }).click();
    const readout = page.getByTestId('season-readout');
    await readout.waitFor();
    await page.waitForTimeout(600);
    await readout.screenshot({ path: path.join(HERE, 'dev-readout.png') });
    return { pressed, readout: await readout.innerText() };
  } finally {
    await ctx.close();
  }
}

const server = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: APP, stdio: 'ignore', detached: true });
const out = { note: 'headless Chromium, software GL', set: 20, scenes: {} };
try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(URL_).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch();
  for (const scene of process.argv[2] === 'panels' ? [] : SCENES) {
    const shots = [];
    for (const phase of PHASES) {
      const f = await picture(browser, scene, phase);
      writeFileSync(path.join(HERE, `${scene.name}-${label(phase)}.png`), encodePng(f.width, f.height, f.rgb));
      shots.push({ phase, sha: sha(f.rgb), season: f.season, errors: f.errors, rgb: f.rgb });
      console.log(scene.name, label(phase), f.width, f.height, shots.at(-1).sha, JSON.stringify(f.season), `errors ${f.errors}`);
    }
    const off = shots[0].rgb;
    out.scenes[scene.name] = shots.map(({ rgb, ...s }) => {
      let moved = 0;
      for (let i = 0; i < rgb.length; i += 3)
        if (Math.max(Math.abs(rgb[i] - off[i]), Math.abs(rgb[i + 1] - off[i + 1]), Math.abs(rgb[i + 2] - off[i + 2])) > 8) moved += 1;
      return { ...s, pixelsChangedFromOff: Number(((300 * moved) / rgb.length).toFixed(2)) };
    });
  }
  out.panels = await panels(browser).catch((e) => ({ error: String(e).slice(0, 400) }));
  await browser.close();
} finally {
  process.kill(-server.pid);
}
if (process.argv[2] !== 'panels') writeFileSync(path.join(HERE, 'capture.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
for (const [name, shots] of Object.entries(out.scenes))
  for (const s of shots) if (typeof s.phase === 'number' && Math.abs(s.season.phase - s.phase) > 0.002) throw new Error(`${name}: asked ${s.phase}, stood at ${s.season.phase}`);
