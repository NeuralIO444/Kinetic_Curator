// #2607 — the between-layer rows hide until their layer exists, then stand beside the layer stack in ② CAST.
import { test, expect } from '@playwright/test';

test('GROUND · EDGE · SHADOW · SNAP appear with a PATTERN layer below, and not before', async ({ page }) => {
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
  await page.evaluate(() => window.__kcStore.getState().setRunning(false)); // the stage is not under test
  const rows = page.getByTestId('layer-rows');
  await expect(rows).toHaveCount(1);
  const label = (text) => rows.locator('.te-value-label', { hasText: new RegExp(`^${text}$`) });
  const hasPattern = await page.evaluate(() =>
    (window.__kcStore.getState().layers || []).some((l) => l && l.type === 'pattern'),
  );
  if (!hasPattern) {
    await expect(label('GROUND')).toHaveCount(0);
    await expect(page.getByTestId('layer-rows-hint')).toContainText('with a PATTERN layer below');
    await page.evaluate(() => {
      const st = window.__kcStore.getState();
      const content = st.activeLayerId;
      st.addPatternLayer();
      const now = window.__kcStore.getState();
      // GROUND reads the content layer: keep it the active layer (pattern layers sit at the bottom, below it)
      if (now.activeLayerId !== content) now.setActiveLayer(content);
      return { layers: now.layers.map((l) => l.type), active: window.__kcStore.getState().activeLayerId };
    });
  }
  // A cold boot can still be settling its tracks when the pattern lands: keep the content track the active one (the
  // rows read the layer below the ACTIVE track) until the rows have answered.
  await expect
    .poll(
      async () => {
        await page.evaluate(() => {
          const st = window.__kcStore.getState();
          const content = (st.layers || []).find((l) => l && l.type === 'content');
          if (content && st.activeLayerId !== content.id) st.setActiveLayer(content.id);
        });
        return label('GROUND').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  for (const l of ['EDGE', 'SHADOW', 'SNAP']) await expect(label(l)).toHaveCount(1);
  await expect(page.getByTestId('layer-rows-hint')).not.toContainText('PATTERN');
  // ① LAYOUT no longer carries them: the one GROUND row on the page is the one in the layer rows
  await expect(page.locator('.te-value-label', { hasText: /^GROUND$/ })).toHaveCount(1);
});
