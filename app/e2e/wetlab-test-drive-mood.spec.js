// TEST DRIVE T2 (issue 2343) — moods from DRIVE genes: with the test drive on, a mood row (as bred, then each drive
// pushed high) sits under the gait buttons, "as bred" pressed first; each mood changes the pose at the same moment;
// reduced motion keeps the rest pose in every mood; no page or console errors. The clock is Playwright's, paused and
// stepped. Set DRIVE_SHOTS=<dir> to save each mood state (the full frame and the stage card).
/* global process: readonly */
import { test, expect } from '@playwright/test';

const shot = async (page, name) => {
  if (process.env.DRIVE_SHOTS) await page.screenshot({ path: `${process.env.DRIVE_SHOTS}/${name}.png` });
};

async function boot(page, size) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.clock.install();
  await page.setViewportSize(size);
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    try {
      if (!sessionStorage.getItem('kc:e2e-booted')) localStorage.clear();
      sessionStorage.setItem('kc:e2e-booted', '1');
      localStorage.setItem('kc:first-run-seen', '1');
      localStorage.setItem(
        'kc.wetLabLadder.v1',
        JSON.stringify({ v: 1, kept: {}, open: { shape: true, construct: true, creature: true, rig: true } }),
      );
    } catch {
      /* ignore */
    }
  });
  await page.goto('/?boot=factory');
  await expect(page.locator('.app')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('tab', { name: /assets/i }).click();
  await expect(page.locator('.panel-pool')).toBeVisible();
  // the empty lab, KIN lands a creature on the stage card
  await page.locator('.cat-chip', { hasText: /^USER/ }).click();
  await page.getByTestId('open-wetlab-empty').click();
  await expect(page.getByTestId('wet-lab')).toBeVisible();
  await page.getByTestId('rung-creature').click();
  await page.getByTestId('kin-press').click();
  await expect(page.getByTestId('creature-miniature')).toBeVisible();
  return errors;
}

// the sketch's parts, as the miniature draws them this frame
const pose = (page) =>
  page
    .getByTestId('creature-miniature')
    .locator(':scope > g')
    .evaluateAll((gs) => gs.map((g) => g.getAttribute('transform')).join(' | '));

const MOODS = ['bred', 'approval', 'crowding', 'strain', 'boredom'];

test('test drive moods: as bred first; each mood changes the pose at the same moment', async ({ page }) => {
  const errors = await boot(page, { width: 1280, height: 900 });
  await expect(page.getByTestId('test-drive-moods')).toHaveCount(0); // off: no mood row
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-moods')).toBeVisible();
  await expect(page.getByTestId('test-drive-mood-bred')).toHaveText('as bred');
  for (const m of MOODS) await expect(page.getByTestId(`test-drive-mood-${m}`)).toBeVisible();
  await expect(page.getByTestId('test-drive-mood-bred')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('creature-miniature')).toHaveAttribute('data-test-drive-mood', 'bred');

  // the gait that moves most, held at one moment: every read below is the same beat
  await page.getByTestId('test-drive-performing').click();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(800);
  const poses = {};
  for (const m of MOODS) {
    await page.getByTestId(`test-drive-mood-${m}`).click();
    await expect(page.getByTestId(`test-drive-mood-${m}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('creature-miniature')).toHaveAttribute('data-test-drive-mood', m);
    poses[m] = await pose(page);
    if (process.env.DRIVE_SHOTS) {
      await shot(page, `mood-${m}`);
      await page.getByTestId('creature-stage').screenshot({ path: `${process.env.DRIVE_SHOTS}/card-${m}.png` });
    }
  }
  expect(new Set(Object.values(poses)).size).toBe(MOODS.length); // every mood poses differently at this beat

  // a gait switch keeps the mood; turning the drive off and on starts as bred again
  await page.getByTestId('test-drive-idle').click();
  await expect(page.getByTestId('test-drive-mood-boredom')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('test-drive-toggle').click();
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-mood-bred')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('reduced motion: the rest pose wins in every mood', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page, { width: 1280, height: 900 });
  await page.getByTestId('test-drive-toggle').click();
  await page.getByTestId('test-drive-performing').click();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(200);
  const rest = await pose(page);
  for (const m of MOODS) {
    await page.getByTestId(`test-drive-mood-${m}`).click();
    await page.clock.runFor(200);
    expect(await pose(page)).toEqual(rest);
  }
  expect(errors).toEqual([]);
});
