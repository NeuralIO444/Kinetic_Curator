// scenePage.mjs — the bench's scene-loading machinery, shared: one fresh browser page
// booted on the factory scene, a pinned recipe applied through the agent-UI bridge in
// its two phases, and the fixed-step still. The bench (bench/run.mjs) times what this
// loads; the capture rig (rig/run.mjs, #2781) photographs it. Why each step exists —
// the pause, the paused settle, the forces in the same task as the still — is in the
// pinnedScene.mjs header; every one fixed a measured divergence.
//
// Page-side state this module relies on (all test hooks, inert in production):
// window.__KC_EXPOSE_STORE (the still / frame-0 / presented-frame hooks) and
// window.__KC_GOVERNOR_OFF (#655: no wall-clock sheds).

import { applyPinnedInPage, readPinnedInPage, verifyPinned } from '../pinnedScene.mjs';

/** A fresh context + page on the factory boot. Resolves { ctx, page, errors } once the
 *  bridge, the still hook and the app shell are up. */
export async function openScenePage(browser, baseUrl, { viewport, query = '', consoleFlags = {} } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String((e && e.message) || e)));
  await page.addInitScript(`window.__kcBenchApply = ${applyPinnedInPage.toString()};`);
  await page.addInitScript((flags) => {
    window.__KC_EXPOSE_STORE = true; // the still / frame-0 / presented-frame test hooks
    window.__KC_GOVERNOR_OFF = true; // #655 hook: no wall-clock sheds (pinnedScene.mjs header)
    for (const [k, val] of Object.entries(flags)) window[k] = val;
    try {
      localStorage.setItem('kc:first-run-seen', '1');
    } catch {
      /* ignore */
    }
  }, consoleFlags);
  try {
    await page.goto(`${baseUrl}?boot=factory${query ? `&${query}` : ''}`);
    await page.waitForFunction(() => !!window.__KC_UI__ && !!window.__kcStill && !!window.__kcFrame0Hash, null, {
      timeout: 90_000,
    });
    await page.locator('.app').waitFor({ state: 'visible', timeout: 60_000 });
  } catch (e) {
    await ctx.close();
    throw e;
  }
  return { ctx, page, errors };
}

/**
 * Apply `recipe` (scene phase → paused settle → forces phase + still, in one task) and
 * run the fixed-step still for warmup + frames. Resolves { acts, done, wallMs, gaps,
 * timedMs } — `gaps` are the last `frames` presented-frame gaps (+1 for the dropped
 * first). `done` is 'ok' or 'TIMEOUT'.
 */
export async function loadAndStill(
  page,
  recipe,
  { settleMs = 5000, warmup = 0, frames = 30, timeoutMs = 600_000 } = {},
) {
  const sceneActs = await page.evaluate((r) => window.__kcBenchApply(r, 'scene'), recipe);
  await page.waitForTimeout(settleMs);
  const timed = await page.evaluate(
    async ({ recipe: r, frames: f, warmup: w, timeoutMs: t }) => {
      const gaps = [];
      let last = performance.now();
      let on = true;
      const tick = (now) => {
        gaps.push(now - last);
        last = now;
        if (on) requestAnimationFrame(tick);
      };
      const acts = await window.__kcBenchApply(r, 'forces'); // no await inside: resolves before the next frame
      requestAnimationFrame(tick);
      const t0 = performance.now();
      const done = await Promise.race([
        window.__kcStill(w + f).then(() => 'ok'),
        new Promise((res) => setTimeout(() => res('TIMEOUT'), t)),
      ]);
      const wallMs = performance.now() - t0; // warmup included
      on = false;
      const timedGaps = gaps.slice(-(f + 1));
      return { acts, done, wallMs, gaps: timedGaps, timedMs: timedGaps.slice(1).reduce((a, b) => a + b, 0) };
    },
    { recipe, frames, warmup, timeoutMs },
  );
  return { ...timed, acts: [...sceneActs, ...timed.acts] };
}

/** The scene as loaded: the readback, its mismatches against the recipe, the frame-0 hash. */
export async function readScene(page, recipe) {
  const loaded = await page.evaluate(readPinnedInPage);
  return {
    loaded,
    mismatches: verifyPinned(loaded, recipe),
    frame0: await page.evaluate(() => window.__kcFrame0Hash()),
  };
}

/** The last PRESENTED frame as a mean-colour grid (window.__kcPresentedGrid), or null. */
export async function presentedGrid(page, cells) {
  const g = await page.evaluate((c) => window.__kcPresentedGrid(c), cells);
  return g && Array.isArray(g.grid) ? g : null;
}

/**
 * The last PRESENTED frame at full resolution, read through the app's own presented-frame
 * path (window.__kcPresentedGrid — the loop's readback, never a canvas scrape). Asked for
 * one cell per pixel along the longer side, every cell is a single source pixel (the
 * grid samples each cell's first pixel and every second one after it, so a 1-pixel cell
 * holds exactly its pixel); this maps each output pixel to its cell. Resolves
 * { width, height, n, rgb: Uint8Array(width*height*3) } or null when nothing has been
 * presented.
 */
export async function presentedFrame(page) {
  const g = await page.evaluate(() => {
    const probe = window.__kcPresentedGrid(1);
    if (!probe) return null;
    const cells = Math.max(probe.width, probe.height);
    const full = window.__kcPresentedGrid(cells);
    if (!full) return null;
    // Send as bytes, not a 3-million-number JSON array.
    const bytes = new Uint8Array(full.grid.length);
    for (let i = 0; i < full.grid.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(full.grid[i])));
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { width: full.width, height: full.height, n: full.n, cells, b64: btoa(s) };
  });
  if (!g) return null;
  const rgb = gridToFrame(Buffer.from(g.b64, 'base64'), g.width, g.height, g.cells);
  return rgb ? { width: g.width, height: g.height, n: g.n, rgb } : null;
}

/**
 * Invert a one-cell-per-pixel __kcPresentedGrid (RGB bytes, cells × cells, row-major) back
 * into the W×H frame: cell (cx, cy) starts at pixel (floor(cx·W/cells), floor(cy·H/cells)),
 * and with cells ≥ max(W, H) every pixel row and column starts exactly one first cell.
 * Returns null — never a guess — when some pixel has no cell (cells too small).
 * Pure; pinned against a copy of the app's grid sampler in selfcheck/rig.selfcheck.mjs.
 */
export function gridToFrame(grid, width, height, cells) {
  if (!(cells >= width && cells >= height) || grid.length !== cells * cells * 3) return null;
  const cellOfX = new Int32Array(width).fill(-1);
  const cellOfY = new Int32Array(height).fill(-1);
  for (let c = 0; c < cells; c++) {
    const x0 = Math.floor((c * width) / cells);
    const y0 = Math.floor((c * height) / cells);
    if (x0 < width && cellOfX[x0] < 0) cellOfX[x0] = c;
    if (y0 < height && cellOfY[y0] < 0) cellOfY[y0] = c;
  }
  if (cellOfX.includes(-1) || cellOfY.includes(-1)) return null;
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = cellOfY[y] * cells;
    for (let x = 0; x < width; x++) {
      const src = (row + cellOfX[x]) * 3;
      const dst = (y * width + x) * 3;
      rgb[dst] = grid[src];
      rgb[dst + 1] = grid[src + 1];
      rgb[dst + 2] = grid[src + 2];
    }
  }
  return rgb;
}
