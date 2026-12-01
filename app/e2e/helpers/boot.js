// #2627 — the one boot for e2e specs that open the factory scene.
//
// Under software GL (SwiftShader, every CI runner) the factory stage draws at ~1-2 rAF/s, and every frame is main-thread
// time. A spec that is not about the stage still has to share that thread with it, so its locator waits, clicks and
// timers starve and it fails at random (wetlab-construct, topbar-expand, voice-personas, recipe-roundtrip, asset-inspector
// ...) on diffs that cannot touch it. The rule: a spec boots through `bootFactory`, and the stage is PAUSED unless the
// spec says it tests the stage (`stage: 'live'`) — a stage spec keeps the loop running and gives its own waits the
// timeout its software-GL cost needs, with a comment saying why.
//
//   await bootFactory(page);                    // paused: the store and the DOM work, the stage does not draw
//   await bootFactory(page, { stage: 'live' }); // the spec drives or watches the loop (fps, frames, drawn pixels)
//
// A page.reload() boots a new page with the loop running again — `await pauseStage(page)` after it (or use `reloadFactory`).
import { expect } from '@playwright/test';

const APP_TIMEOUT = 30_000;

/** Wait for the store handle the init script exposes. */
async function storeReady(page) {
  await expect.poll(() => page.evaluate(() => !!window.__kcStore), { timeout: APP_TIMEOUT }).toBe(true);
}

/**
 * Pause the live loop (the RUN toggle) and wait until the store says so. Safe to call twice. A deliberate pause is
 * never overridden by the loop (only the FPS watchdog and the stills resume it), so one call holds for the page's life.
 */
export async function pauseStage(page) {
  await storeReady(page);
  await page.evaluate(() => window.__kcStore.getState().setRunning(false));
  await expect.poll(() => page.evaluate(() => window.__kcStore.getState().running)).toBe(false);
}

/**
 * Boot the factory scene.
 *
 * @param {import('@playwright/test').Page} page
 * @param {object} [o]
 * @param {'paused'|'live'} [o.stage='paused'] 'paused' stops the live loop once the app is up; 'live' leaves it running.
 * @param {string} [o.url='/?boot=factory']
 * @param {(page: import('@playwright/test').Page) => Promise<void>} [o.afterGoto] runs right after navigation,
 *   before the app is awaited (a spec that must touch the page while it boots).
 */
export async function bootFactory(page, { stage = 'paused', url = '/?boot=factory', afterGoto } = {}) {
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    try {
      localStorage.setItem('kc:first-run-seen', '1');
    } catch {
      /* ignore */
    }
  });
  await page.goto(url);
  if (afterGoto) await afterGoto(page);
  await expect(page.locator('.app')).toBeVisible({ timeout: APP_TIMEOUT });
  await storeReady(page);
  if (stage === 'paused') await pauseStage(page);
}

/** page.reload() that lands in the same stage state `bootFactory` gave the first load. */
export async function reloadFactory(page, { stage = 'paused' } = {}) {
  await page.reload();
  await expect(page.locator('.app')).toBeVisible({ timeout: APP_TIMEOUT });
  await storeReady(page);
  if (stage === 'paused') await pauseStage(page);
}
