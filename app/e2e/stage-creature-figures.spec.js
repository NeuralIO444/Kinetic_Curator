// #2612 — a creature the stage deal lands draws as a FIGURE, not as its flat body tile.
// Audit: docs/design/stage-reachability-audit-2026-11-30.md §1 R1. The resolver placed stage-dealt creature tiles from
// the stage pool, but the scene contract was handed the overlay alone, so the rig expansion never saw a stage birth and
// every dealt creature drew as one library mark. This drives the running instrument: a CHAOS roll on a factory stage,
// then reads what the live loop's own contract carried (`window.__kcContractCreatures`, a test hook inert in prod).
import { test, expect } from '@playwright/test';

test('a CHAOS roll lands creatures that draw as figures (body + parts)', async ({ page }) => {
  test.setTimeout(120_000);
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

  // Roll until a placed creature tile reaches the contract (a dealt creature can miss a sparse layout's few slots).
  let counts = null;
  for (let i = 0; i < 6; i++) {
    const births = await page.evaluate(() => {
      window.__kcStore.getState().kineticRoll();
      return (window.__kcStore.getState().stageBirths || []).length;
    });
    expect(births, 'the CHAOS roll deals creatures onto the stage').toBeGreaterThan(0);
    await expect
      .poll(() => page.evaluate(() => window.__kcContractCreatures || null), { timeout: 15_000 })
      .not.toBeNull();
    await page.waitForTimeout(500);
    counts = await page.evaluate(() => window.__kcContractCreatures);
    if (counts.creatureTiles > 0) break;
  }
  expect(counts.creatureTiles, 'a dealt creature tile is placed in the contract').toBeGreaterThan(0);
  expect(counts.creatureParts, 'and it expands into its figure parts').toBeGreaterThan(0);
});
