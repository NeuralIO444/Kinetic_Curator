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

  // The quality governor withholds figure parts from a slow stage (software GL on a busy runner), and then a creature rightly draws as its
  // body tile alone. That is a different promise from this one, so the governor stands down here.
  await page.evaluate(() => window.__kcStore.getState().setAutoQuality(false));

  // Roll until a placed creature tile reaches the contract (a dealt creature can miss a sparse layout's few slots).
  let counts = null;
  for (let i = 0; i < 8; i++) {
    const births = await page.evaluate(() => {
      window.__kcStore.getState().kineticRoll();
      return (window.__kcStore.getState().stageBirths || []).length;
    });
    expect(births, 'the CHAOS roll deals creatures onto the stage').toBeGreaterThan(0);
    // The figure stands once its art has loaded and a frame has been drawn, however long that takes here; a roll that places no
    // creature in five seconds gives way to the next roll.
    for (let wait = 0; wait < 20; wait++) {
      await page.waitForTimeout(250);
      counts = (await page.evaluate(() => window.__kcContractCreatures)) || counts;
      if (counts?.creatureParts > 0) break;
    }
    if (counts?.creatureTiles > 0) break; // a creature stands: it must have its parts by now
  }
  expect(counts, 'the live loop published its contract').not.toBeNull();
  expect(counts.creatureTiles, 'a dealt creature tile is placed in the contract').toBeGreaterThan(0);
  expect(counts.creatureParts, 'and it expands into its figure parts').toBeGreaterThan(0);
});
