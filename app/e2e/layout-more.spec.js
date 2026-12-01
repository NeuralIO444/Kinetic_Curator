// #2608 — MORE ▸ opens the layout modes that have no tile, and lights when the stage's mode is one of them.
// Drives the running instrument: the tile click, the second matrix, the store's committed mode, the NODES pill.
import { test, expect } from '@playwright/test';
import { MORE_MODES } from '../src/panels/layout/moreModes.mjs';

test('MORE ▸ opens the hidden layout modes, loads one by hand and lights for a hidden mode', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    try {
      localStorage.setItem('kc:first-run-seen', '1');
    } catch {
      /* ignore */
    }
  });
  await page.goto('/?boot=factory');
  await expect(page.locator('.app')).toBeVisible({ timeout: 30_000 });
  const nodes = page.locator('.panel-canvas .meter-pill', { hasText: /NODES/i }).first();
  await expect(nodes).toContainText(/[1-9]/, { timeout: 30_000 });

  const tiles = page.locator('[aria-label="Layout mode"]');
  const more = tiles.locator('button', { hasText: /MORE/ });
  await expect(more).toHaveCount(1);
  await expect(page.locator('[aria-label="More layout modes"]')).toHaveCount(0);
  await more.evaluate((b) => b.click());
  const matrix = page.locator('[aria-label="More layout modes"]');
  await expect(matrix.locator('button')).toHaveCount(MORE_MODES.length);

  // a hand click on a hidden mode loads it and MORE ▸ lights
  await matrix.locator('button', { hasText: 'poisson' }).evaluate((b) => b.click());
  await expect
    .poll(() => page.evaluate(() => window.__kcStore.getState().layoutParams.mode), { timeout: 20_000 })
    .toBe('poisson');
  await expect(more).toHaveAttribute('aria-pressed', 'true');
  await expect(matrix.locator('button', { hasText: 'poisson' })).toHaveAttribute('aria-pressed', 'true');

  // a Look-style write of a hidden mode (phyllotaxis) lights MORE ▸ and wakes DIVERGENCE (gated to phyllotaxis)
  await page.evaluate(() => {
    const st = window.__kcStore.getState();
    if (st.voiceMix) st.cancelVoiceMix();
    st.setLayoutParam('mode', 'phyllotaxis');
  });
  await expect(more).toHaveAttribute('aria-pressed', 'true');
  await expect(matrix.locator('button', { hasText: 'phyllotaxis' })).toHaveAttribute('aria-pressed', 'true');
  const divergence = page.locator('.te-value', { hasText: 'DIVERGENCE' }).first();
  await expect(divergence).toBeVisible();
  await expect(divergence).not.toHaveClass(/is-disabled/);
  await expect(nodes, 'phyllotaxis draws').toContainText(/[1-9]/, { timeout: 30_000 });

  // back on a tile mode, MORE ▸ goes dark
  await tiles
    .locator('button', { hasText: /grid/i })
    .first()
    .evaluate((b) => b.click());
  await expect
    .poll(() => page.evaluate(() => window.__kcStore.getState().layoutParams.mode), { timeout: 20_000 })
    .toBe('grid');
  await expect(more).toHaveAttribute('aria-pressed', 'false');
});
