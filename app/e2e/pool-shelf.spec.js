// The pool is the player's own shelf (Matt, 2026-12-22, asset library plan steps 1 and 2): it opens on USER, the marks
// that come with KC1 sit behind STARTERS, and there are three short ways to a mark of your own.
import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';
import { bootFactory } from './helpers/boot.js';

const SVG = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#000"/></svg>';
const own = (page) =>
  page.evaluate(() => {
    const s = window.__kcStore.getState();
    return s.customAssets.map((a) => ({ id: a.id, on: !!s.enabledAssets[a.id] }));
  });

async function boot(page) {
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    window.__KC_GOVERNOR_OFF = true;
    localStorage.setItem('kc:first-run-seen', '1');
  });
  await bootFactory(page);
  await page.getByRole('tab', { name: /assets/i }).click();
  await expect(page.locator('.panel-pool')).toBeVisible();
}

test('it opens on your marks, honestly counted; STARTERS brings the premade ones and their categories back', async ({
  page,
}) => {
  await boot(page);
  await expect(page.locator('.cat-chip', { hasText: /^USER/ })).toHaveClass(/active/);
  await expect(page.locator('.cat-chip', { hasText: /^USER/ })).toHaveText(/^USER 0$/);
  await expect(page.locator('.asset-grid .tile')).toHaveCount(2); // the two make-your-own tiles
  await expect(page.locator('.pool-empty')).toContainText('nothing of yours yet');
  await expect(page.locator('.cat-chip')).toHaveCount(2);
  await page.getByTestId('pool-starters').click();
  expect(await page.locator('.asset-grid .tile').count()).toBeGreaterThan(200);
  await expect(page.locator('.cat-chip', { hasText: /^radial/ })).toBeVisible();
  // a search on USER says how many starters match, and shows them
  await page.locator('.cat-chip', { hasText: /^USER/ }).click();
  await page.getByPlaceholder(/filter/i).fill('org_blob');
  const more = page.getByRole('button', { name: /more from the starters/ });
  await expect(more).toBeVisible();
  await more.click();
  await expect(page.locator('.tile-id').first()).toContainText('org_blob');
});

test('IMPORT: the mark lands on USER, switched on and selected', async ({ page }) => {
  await boot(page);
  await page.getByTestId('pool-starters').click();
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'moon.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.getByTestId('asset-inspector')).toBeVisible();
  await expect(page.locator('.cat-chip', { hasText: /^USER/ })).toHaveText(/^USER 1$/);
  expect(await own(page)).toEqual([{ id: 'user:moon', on: true }]);
  await expect(page.locator('.tile.picked .tile-id')).toHaveText('user:moon');
});

test('BUILD opens the wet lab on SHAPE; START FROM THIS ONE copies a starter and opens it there', async ({ page }) => {
  await boot(page);
  await page.getByTestId('open-wetlab-empty').click();
  await expect(page.getByTestId('wet-lab')).toBeVisible();
  await expect(page.getByTestId('shape-strip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('wet-lab')).toHaveCount(0);
  await page.getByTestId('pool-starters').click();
  await page.getByPlaceholder(/filter/i).fill('org_blob_01');
  await page.getByRole('button', { name: 'Inspect org_blob_01' }).click();
  await page.getByRole('button', { name: 'start from this one' }).click();
  await expect(page.getByTestId('wet-lab')).toBeVisible();
  const made = await own(page);
  expect(made).toHaveLength(1);
  expect(made[0].id).toMatch(/^user:org_blob_01/);
  expect(made[0].on).toBe(true);
});
